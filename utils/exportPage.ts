import {finishPictures,releasePictures} from './pictureOutput';
/* 匯出頁（ios/App/App/ABAIExportPage.swift）：按「儲存」後整頁滑上來，選畫質、選要匯出到哪裡。
   這裡管流程：預覽圖、同一組設定只算一次成品、存相簿、開 Instagram、系統分享。畫面全部在原生。 */
import { nativePlugin, nativePathOf } from './nativeBridge';
import { isNative } from './isNative';
import { blobToNativeFile, nativeImage } from './nativeImage';
import { nativePhotos } from './nativePhotos';
import { prepareFiles, shareSheet } from './shareAll';
import { withBackgroundTask } from './nativeImage';
import { glassTip } from './nativeGlass';
import { haptic } from './haptics';

export type ExportSection = { key: string; title: string; options: { label: string; value: string; on: boolean; enabled?: boolean }[] };
export type ExportOptions = { label: string; sections: ExportSection[] };
export type ExportMade = { urls: string[]; kinds: ('image' | 'video')[] };
export interface ExportPageJob {
  count: number; ratio: number;
  options(): ExportOptions; setOption(key: string, value: string): void;
  /** 複製範本：去掉照片、影片的版面檔 */
  template?(): File;
  preview(signal: AbortSignal, onPage: (i: number, url: string) => void): Promise<unknown>;
  render(): Promise<ExportMade | null>; cancel(): void;
  onSaved(): void; onClose(): void; onNext?(): void | Promise<void>; onHome?(savedToPhotos: boolean): boolean | Promise<boolean>;
}
interface PageApi {
  exportPage?(o: Record<string, unknown>): Promise<{ ok: boolean } & Record<string, any>>;
  addListener(ev: 'exportPage', cb: (d: { type: string; id?: string; key?: string; value?: string; next?: boolean }) => void): Promise<{ remove: () => void }>;
}
const DESTS = () => [{ id: 'camera', title: '相機膠卷' }, { id: 'instagram', title: 'Instagram' }, { id: 'threads', title: 'Threads' }, { id: 'tiktok', title: 'TikTok' }, { id: 'template', title: '複製範本' }, { id: 'more', title: '更多' }];
let live: { progress: (v: number | null) => void; refresh: () => void } | null = null;
/** 影片做到第幾成（0～1），沒有影片是 null */
export const exportPageProgress = (v: number | null) => live?.progress(v);
/** 設定換了：把選單上的勾勾和左邊的字更新 */
export const exportPageRefresh = () => live?.refresh();

/** 打開匯出頁。回傳 false＝沒有原生（電腦測試、舊版 App），呼叫端照舊 */
export async function openExportPage(job: ExportPageJob): Promise<boolean> {
  if (!isNative() || live) return !!live;
  const p = await nativePlugin<PageApi>('NativeGlass'), img = await nativeImage(); if (!p?.exportPage || !img || live) return !!live;
  const call = (o: Record<string, unknown>) => p.exportPage!(o).catch(() => ({ ok: false } as { ok: boolean } & Record<string, any>));
  const temps: string[] = [], stop = new AbortController(); let closed = false, busy = '', shown = false, tipY = 142, savedToPhotos = false;
  /** 這組設定做好的成品；存進相簿的那幾張也記著，換到別的 App 分享不會重複存 */
  let made: (ExportMade & { key: string; files: File[]; ids: string[] }) | null = null;
  const keep = async (blob: Blob, ext: string) => { const path = await blobToNativeFile(blob, ext); if (closed) void img.remove({ path }).catch(() => {}); else temps.push(path); return path; };
  const dispose = (urls:string[]) => urls.forEach(u=>URL.revokeObjectURL(u));
  let inUse: Promise<unknown> | undefined;
  const drop = () => {
    if (!made) return;
    const { urls, files } = made;
    made = null;
    dispose(urls);
    // Only own converted files. A new format must not keep all old DNGs until exit.
    void Promise.resolve(inUse).catch(()=>{}).then(()=>releasePictures(files));
  };
  const tip = (text: string) => void glassTip(text, { x: innerWidth / 2, y: tipY });
  live = {
    progress: v => { if (busy && v !== null) void call({ do: 'work', id: busy, state: 'busy', progress: v }); },
    refresh: () => { if (!closed) void call({ do: 'options', ...job.options() }); },
  };
  const sub = await p.addListener('exportPage', e => {
    if (closed) return;
    if (e.type === 'close') { finish(); if (e.next) window.setTimeout(() => void job.onNext?.(), 350); return; }
    if (e.type === 'home') {
      /* 正在匯出時不回主頁，但一定要回話：原生按下去就先擋住手指等答案，沒回話整頁會點不動 */
      if (busy) { void call({ do: 'resumeHome' }); return; }
      void (async () => {
        let ok = false;
        try { ok = !!await job.onHome?.(savedToPhotos); } catch { /* 仍保留匯出畫面 */ }
        await call({ do: ok ? 'finishHome' : 'resumeHome' });
        if (ok) finish();
      })();
      return;
    }
    if (e.type === 'option' && e.key) { job.setOption(e.key, e.value ?? ''); return; }
    if (e.type === 'pick' && e.id && !busy) void pick(e.id);
  }).catch(() => null);
  if (!sub) { live = null; return false; }
  const finish = () => {
    if (closed) return; closed = true; stop.abort(); if (busy) job.cancel(); live = null; sub.remove(); drop();
    /* 頁面還在往下滑：影片、圖片等它走完才刪 */
    window.setTimeout(() => temps.forEach(path => void img.remove({ path }).catch(() => {})), 1500); job.onClose();
  };
  const ready = async () => {
    const sections = job.options().sections;
    const key = JSON.stringify(sections.map(s => [s.key, s.options.find(o => o.on)?.value])); if (made?.key === key) return made;
    drop(); void call({ do: 'still' }); const r = await job.render(); if (!r) return null;
    if (closed) { dispose(r.urls); return null; }
    let files: File[];
    try {
      const base = await prepareFiles(r.urls, 'abai');
      if (!base.length || base.length !== job.count || base.length !== r.urls.length || r.kinds.length !== base.length) {
        throw Error('圖片準備不完整');
      }
      const dng = sections.find(s=>s.key==='image')?.options.some(o=>o.on && o.value==='dng');
      files = dng ? await finishPictures(base,{format:'dng',width:0}) : base;
    } catch (error) {
      dispose(r.urls);
      throw error;
    }
    if (closed) { dispose(r.urls); void releasePictures(files); return null; }
    const mine = { ...r, key, files, ids: [] as string[] }; made = mine; if ((window as any).__abaiQAExpose) (window as any).__abaiQAExpose.exportMade = mine;
    for (let i = 0; i < mine.files.length; i++) if (mine.kinds[i] === 'video') { const f = mine.files[i], own = nativePathOf(f), path = own || await keep(f, f.name.split('.').pop()!); if (closed) return null; void call({ do: 'shot', index: i, path, video: true }); }
    return mine;
  };
  const save = async (m: NonNullable<typeof made>) => {
    if (m.ids.length === m.files.length) return;
    const ph = await nativePhotos(); if (!ph) throw Error('沒有相簿');
    await withBackgroundTask('abai-save', async () => {
      /* 存相簿：「自動」轉成最高品質 HEIC（有透明的留 PNG）。分享到別的 App 照舊給無損原檔，哪裡都打得開 */
      const auto = job.options().sections.find(s => s.key === 'image')?.options.some(o => o.on && o.value === 'auto');
      const album = auto ? await finishPictures(m.files, { format: 'auto', width: 0 }) : m.files;
      try {
      for (let i = m.ids.length; i < m.files.length; i++) {
        const f = album[i], own = nativePathOf(f), path = own || await blobToNativeFile(f, f.name.split('.').pop()!);
        try { const r = await ph.save({ path, kind: f.type.startsWith('video') ? 'video' : 'photo' }); if (!r.saved) throw Error('相簿未確認儲存成功'); m.ids.push(r.assetId || '-'); } finally { if (!own) void img.remove({ path }).catch(() => {}); }
      }
      } finally { if (album !== m.files) void releasePictures(album.filter(f => !m.files.includes(f))); }
    });
    savedToPhotos = true; // 只有所有成品真正儲存成功後才跳過草稿詢問。
    job.onSaved();
  };
  const pick = async (id: string) => {
    if (id === 'template') {
      if (busy || closed || !job.template) return;
      busy = id; void call({ do: 'work', id, state: 'busy', progress: -1 });
      try {
        const file = job.template(), qa = (window as any).__abaiQAExpose;
        if (qa) qa.template = await file.text();   // 測試只看內容，不打開系統分享（會擋住後面的測試）
        else if (await (inUse = shareSheet([file])) === 'failed') tip('無法分享');
      } catch (e) { console.error(e); haptic('error'); tip('範本製作失敗'); }
      finally { inUse = undefined; if (busy === id) { busy = ''; if (!closed) void call({ do: 'work', id, state: 'idle' }); } }
      return;
    }
    if (id === 'instagram' || id === 'threads') { const ok = (await call({ do: 'installed', scheme: id === 'threads' ? 'barcelona' : 'instagram' })).ok; if (!ok) { tip(id === 'threads' ? '尚未安裝 Threads' : '尚未安裝 Instagram'); return; } }
    if (id === 'tiktok') {
      // TikTok 官方文件列出的兩個安裝檢查 scheme；未註冊 Share Kit 時走系統分享，
      // 不假裝開啟已帶圖片的 TikTok 發文頁，也不自動儲存到相簿。
      const ok = (await call({ do: 'installed', scheme: 'snssdk1233' })).ok || (await call({ do: 'installed', scheme: 'snssdk1180' })).ok;
      if (!ok) { tip('尚未安裝 TikTok'); return; }
    }
    if (busy || closed) return; busy = id; let done = false; void call({ do: 'work', id, state: 'busy', progress: -1 });
    try {
      const m = await ready(); if (!m || closed) return;
      if (id === 'camera' || id === 'instagram') { void call({ do: 'work', id, state: 'busy', progress: -1 }); await (inUse = save(m)); if (closed) return; if (id === 'camera') haptic('success'); done = true; }
      if (id === 'instagram' && !(await call({ do: 'launch', asset: m.ids[0] })).ok) tip('無法打開 Instagram');
      if (id === 'threads' || id === 'tiktok' || id === 'more') { const r = await (inUse = shareSheet(m.files)); if (r === 'failed') tip('無法分享'); }
    } catch (e) { console.error(e); if (!closed) { haptic('error'); tip(id === 'camera' || id === 'instagram' ? '儲存失敗' : '匯出失敗'); } done = false; }
    finally { inUse = undefined; if (busy === id) { busy = ''; if (!closed) void call({ do: 'work', id, state: done ? 'done' : 'idle' }); } }
  };
  /* 第一頁的預覽多半很快就好：最多等 0.25 秒再滑上來，打開就看得到圖；沒趕上的先滑、好了淡入 */
  const early: [number, string][] = [], put = (i: number, path: string) => { if (shown) void call({ do: 'shot', index: i, path }); else early.push([i, path]); };
  let first: () => void = () => {}; const got = new Promise<void>(r => { first = r; });
  const work = job.preview(stop.signal, (i, url) => { void fetch(url).then(r => r.blob()).then(b => keep(b, 'jpg')).then(path => { if (!closed) put(i, path); if (i === 0) first(); }).catch(() => {}).finally(() => URL.revokeObjectURL(url)); }).catch(() => {});
  await Promise.race([got, new Promise(r => setTimeout(r, 250))]);
  const opened = await call({ do: 'open', count: job.count, ratio: job.ratio, title: '儲存', words: { home: '返回主頁', edit: '繼續編輯', next: '拼下一組' }, dests: DESTS(), ...job.options() }); if (!opened.ok) { finish(); void work; return false; }
  tipY = Number(opened.tipY) || tipY; shown = true; for (const [i, path] of early) void call({ do: 'shot', index: i, path });
  void work; return true;
}

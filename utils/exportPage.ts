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
  preview(signal: AbortSignal, onPage: (i: number, url: string) => void): Promise<unknown>;
  render(): Promise<ExportMade | null>; cancel(): void;
  onSaved(): void; onClose(): void;
}
interface PageApi {
  exportPage?(o: Record<string, unknown>): Promise<{ ok: boolean } & Record<string, any>>;
  addListener(ev: 'exportPage', cb: (d: { type: string; id?: string; key?: string; value?: string }) => void): Promise<{ remove: () => void }>;
}
const DESTS = () => [{ id: 'camera', title: '相機膠卷' }, { id: 'instagram', title: 'Instagram' }, { id: 'threads', title: 'Threads' }, { id: 'template', title: '複製範本' }, { id: 'more', title: '更多' }];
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
  const temps: string[] = [], stop = new AbortController(); let closed = false, busy = '', shown = false, tipY = 142;
  /** 這組設定做好的成品；存進相簿的那幾張也記著，換到別的 App 分享不會重複存 */
  let made: (ExportMade & { key: string; files: File[]; ids: string[] }) | null = null;
  const keep = async (blob: Blob, ext: string) => { const path = await blobToNativeFile(blob, ext); if (closed) void img.remove({ path }).catch(() => {}); else temps.push(path); return path; };
  const drop = () => { made?.urls.forEach(u => URL.revokeObjectURL(u)); made = null; };
  const tip = (text: string) => void glassTip(text, { x: innerWidth / 2, y: tipY });
  live = {
    progress: v => { if (busy && v !== null) void call({ do: 'work', id: busy, state: 'busy', progress: v }); },
    refresh: () => { if (!closed) void call({ do: 'options', ...job.options() }); },
  };
  const sub = await p.addListener('exportPage', e => {
    if (e.type === 'close') { finish(); return; }
    if (e.type === 'option' && e.key) { job.setOption(e.key, e.value ?? ''); return; }
    if (e.type === 'pick' && e.id && !busy) void pick(e.id);
  });
  const finish = () => {
    if (closed) return; closed = true; stop.abort(); if (busy) job.cancel(); live = null; sub.remove(); drop();
    /* 頁面還在往下滑：影片、圖片等它走完才刪 */
    window.setTimeout(() => temps.forEach(path => void img.remove({ path }).catch(() => {})), 1500); job.onClose();
  };
  const ready = async () => {
    const key = JSON.stringify(job.options().sections.map(s => [s.key, s.options.find(o => o.on)?.value])); if (made?.key === key) return made;
    drop(); void call({ do: 'still' }); const r = await job.render(); if (!r) return null;
    if (closed) { r.urls.forEach(u => URL.revokeObjectURL(u)); return null; }
    const mine = { ...r, key, files: await prepareFiles(r.urls, 'abai'), ids: [] as string[] }; made = mine; if ((window as any).__abaiQAExpose) (window as any).__abaiQAExpose.exportMade = mine;
    for (let i = 0; i < mine.files.length; i++) if (mine.kinds[i] === 'video') { const f = mine.files[i], own = nativePathOf(f), path = own || await keep(f, f.name.split('.').pop()!); if (closed) return null; void call({ do: 'shot', index: i, path, video: true }); }
    return mine;
  };
  const save = async (m: NonNullable<typeof made>) => {
    const ph = await nativePhotos(); if (!ph) throw Error('沒有相簿');
    await withBackgroundTask('abai-save', async () => {
      for (let i = m.ids.length; i < m.files.length; i++) {
        const f = m.files[i], own = nativePathOf(f), path = own || await blobToNativeFile(f, f.name.split('.').pop()!);
        try { const r = await ph.save({ path, kind: f.type.startsWith('video') ? 'video' : 'photo' }); if (!r.saved) throw Error('相簿未確認儲存成功'); m.ids.push(r.assetId || '-'); } finally { if (!own) void img.remove({ path }).catch(() => {}); }
      }
    });
    job.onSaved();
  };
  const pick = async (id: string) => {
    if (id === 'template') { tip('敬請期待'); return; }
    if (id === 'instagram' || id === 'threads') { const ok = (await call({ do: 'installed', scheme: id === 'threads' ? 'barcelona' : 'instagram' })).ok; if (!ok) { tip(id === 'threads' ? '尚未安裝 Threads' : '尚未安裝 Instagram'); return; } }
    if (busy || closed) return; busy = id; let done = false; void call({ do: 'work', id, state: 'busy', progress: -1 });
    try {
      const m = await ready(); if (!m || closed) return;
      if (id === 'camera' || id === 'instagram') { const fresh = m.ids.length < m.files.length; void call({ do: 'work', id, state: 'busy', progress: -1 }); await save(m); if (closed) return; if (id === 'camera') { haptic('success'); tip(fresh ? '已存到相簿' : '這一份已經存過了'); } done = true; }
      if (id === 'instagram' && !(await call({ do: 'launch', asset: m.ids[0] })).ok) tip('無法打開 Instagram');
      if (id === 'threads' || id === 'more') { busy = ''; void call({ do: 'work', id, state: 'idle' }); const r = await shareSheet(m.files); if (r === 'failed') tip('無法分享'); }
    } catch (e) { console.error(e); if (!closed) { haptic('error'); tip(id === 'camera' || id === 'instagram' ? '儲存失敗' : '匯出失敗'); } done = false; }
    finally { if (busy === id) { busy = ''; if (!closed) void call({ do: 'work', id, state: done ? 'done' : 'idle' }); } }
  };
  /* 第一頁的預覽多半很快就好：最多等 0.25 秒再滑上來，打開就看得到圖；沒趕上的先滑、好了淡入 */
  const early: [number, string][] = [], put = (i: number, path: string) => { if (shown) void call({ do: 'shot', index: i, path }); else early.push([i, path]); };
  let first: () => void = () => {}; const got = new Promise<void>(r => { first = r; });
  const work = job.preview(stop.signal, (i, url) => { void fetch(url).then(r => r.blob()).then(b => keep(b, 'jpg')).then(path => { if (!closed) put(i, path); if (i === 0) first(); }).catch(() => {}).finally(() => URL.revokeObjectURL(url)); }).catch(() => {});
  await Promise.race([got, new Promise(r => setTimeout(r, 250))]);
  const opened = await call({ do: 'open', count: job.count, ratio: job.ratio, title: '匯出', dests: DESTS(), ...job.options() }); tipY = Number(opened.tipY) || tipY; shown = true; for (const [i, path] of early) void call({ do: 'shot', index: i, path });
  void work; return true;
}

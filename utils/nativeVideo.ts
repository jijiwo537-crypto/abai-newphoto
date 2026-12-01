/* 原生影片輸出（對應 ios/App/App/VideoWriterPlugin.swift）：硬體 HEVC、切到背景也能編完。
 * 網頁版回 null，呼叫端照舊用 WebCodecs。 */
import { nativePlugin, fileSrc, blobToBase64 } from './nativeBridge';
import { writeNativeFileFast, nativeImage, pixelsToNativeFile } from './nativeImage';

interface VideoWriterApi {
  begin(o: { width: number; height: number; fps: number; bitrate: number; codec: 'hevc' | 'h264' }): Promise<{ id: number }>;
  append(o: { id: number; index: number; data?: string; path?: string }): Promise<void>;
  finish(o: { id: number; audio?: string[] }): Promise<{ path: string; audio?: boolean }>;
  cancel(o: { id: number }): Promise<void>;
}

/** 原生呼叫限時：超過就當失敗，交給網頁的編碼器重做，不會一直卡在同一個百分比 */
const within = <T,>(p: Promise<T>, ms: number, what: string) => new Promise<T>((res, rej) => {
  const t = setTimeout(() => rej(new Error(`${what} 逾時`)), ms);
  p.then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); });
});

/** 逐格把畫布編成影片。回傳 null＝不是 App 或原生端做不到（呼叫端改走網頁的編碼） */
export async function encodeCanvasFramesNative(o: {
  canvas: HTMLCanvasElement; fps: number; frames: number; bitrate: number;
  draw: (index: number, time: number) => Promise<void> | void;
  onProgress?: (fraction: number) => void;
  aborted?: () => boolean;
  audioSources?: HTMLVideoElement[];
}): Promise<Blob | null> {
  const p = await nativePlugin<VideoWriterApi>('VideoWriter');
  if (!p) return null;
  const fps = Math.max(1, Math.min(120, o.fps));
  let id: number;
  try { id = (await within(p.begin({ width: o.canvas.width, height: o.canvas.height, fps, bitrate: Math.max(1_000_000, o.bitrate || 10_000_000), codec: 'hevc' }), 8000, '開始編碼')).id; }
  catch { return null; }
  /* 流水線：畫第 i+1 格的同時，第 i 格在做 JPEG、轉碼、過橋、硬體編碼。
     以前每一格都要等上一格全部走完才開始畫，手機大部分時間在等。
     toBlob 在呼叫的當下就把畫面拍下來（之後畫布再改也不影響），所以可以馬上畫下一格。
     最多同時 3 格在路上：記憶體有上限（4K 一格 JPEG 約 2～4MB），不會越積越多。
     送進原生端的順序仍然一格接一格（串成一條），時間戳不會亂。 */
  const MAX_INFLIGHT = 3;
  /* 每一格走二進位通道：JPEG 原封不動寫成原生暫存檔、只把路徑交過去。
     以前是 JPEG → base64 字串（大 1.33 倍，網頁記憶體裡還要再多一份字串）→ 過橋 → 原生再解 base64，
     4K 影片一格要多搬好幾 MB。通道不能用、或原生端不認得路徑的送法，就退回 base64（同一份 JPEG，畫面完全一樣） */
  let viaFile = true;
  const sendFrame = async (blob: Blob, index: number) => {
    if (viaFile) {
      const path = await writeNativeFileFast([blob], 'jpg').catch(() => null);
      if (path) {
        try { await within(p.append({ id, path, index }), 15000, '寫入畫面'); return; }
        catch (e) {
          void nativeImage().then(n => n?.remove({ path })).catch(() => {});
          /* 原生端已經在編（只是這一格失敗）就照常往外丟；不認得 path 的舊版才改走 base64 */
          if (!/沒有畫面資料/.test(String((e as Error)?.message || e))) throw e;
        }
      }
      viaFile = false;
    }
    await within(p.append({ id, data: await blobToBase64(blob), index }), 15000, '寫入畫面');
  };
  /* 量測（寫進穩定性紀錄）：每格畫、擷取（JPEG）、傳給原生各花多久、每格多大 —— 決定要不要改成直接傳原始像素 */
  const t0 = performance.now();
  let drawMs = 0, shotMs = 0, sendMs = 0, bytes = 0, rawFrames = 0;
  /* 太大的畫面（每格超過約 370 萬像素＝15MB，最多 3 格同時在路上）不試原始像素：記憶體會一下子多出上百 MB */
  let rawMode = (o.frames >= 20 && o.canvas.width * o.canvas.height <= 2560 * 1440 ? 'probe' : 'off') as 'probe' | 'on' | 'off';
  const probe = { raw: [] as number[], jpeg: [] as number[], choice: '' };
  let chain: Promise<void> = Promise.resolve();
  const pending: Promise<void>[] = [];
  let failure: unknown = null;
  try {
    for (let i = 0; i < o.frames; i++) {
      if (o.aborted?.()) { await chain.catch(() => {}); await p.cancel({ id }); return null; }
      if (failure) throw failure;
      { const td = performance.now(); await o.draw(i, i / fps); drawMs += performance.now() - td; }
      /* iOS 的 toBlob 偶爾永遠不回來（見 utils/blobUrl）：15 秒沒回來就當這一格失敗（整段交給網頁編碼器重做），不會永遠卡住 */
      const ts = performance.now();
      const index = i;
      /* 原始像素（沒有 JPEG 的有損壓縮，畫質比較好）：前 10 格兩種各試 5 格，原始像素每格的「擷取＋傳原生」
         不比 JPEG 慢超過 15% 就全程用它，不然照舊用 JPEG。讀不到像素（例如有透明）的那一格自動改用 JPEG */
      const tryRaw = rawMode === 'on' || (rawMode === 'probe' && i >= 5 && i < 10);
      let rawPath: Promise<string | null> | null = null;
      if (tryRaw) {
        try {
          const ctx = o.canvas.getContext('2d') as CanvasRenderingContext2D | null;
          if (ctx) {
            const px = ctx.getImageData(0, 0, o.canvas.width, o.canvas.height, { colorSpace: 'srgb' } as any).data;
            rawPath = pixelsToNativeFile(px, o.canvas.width, o.canvas.height, false).catch(() => null);
          }
        } catch { rawPath = null; }
      }
      const shot: Promise<Blob | null> = rawPath ? Promise.resolve(null)
        : within(new Promise<Blob | null>(r => o.canvas.toBlob(r, 'image/jpeg', 0.92)), 15000, '擷取畫面');
      chain = chain.then(async () => {
        if (failure) return;
        const path = rawPath ? await rawPath : null;
        if (path) {
          shotMs += performance.now() - ts;
          const tt = performance.now();
          await within(p.append({ id, path, index }), 15000, '寫入畫面');
          sendMs += performance.now() - tt; rawFrames++;
          if (index >= 5 && index < 10) probe.raw.push(performance.now() - ts);
        } else {
          const blob = rawPath ? await within(new Promise<Blob | null>(r => o.canvas.toBlob(r, 'image/jpeg', 0.92)), 15000, '擷取畫面') : await shot;
          if (!blob) throw new Error('frame encode failed');
          shotMs += performance.now() - ts; bytes += blob.size;
          const tt = performance.now(); await sendFrame(blob, index); sendMs += performance.now() - tt;
          if (index < 5) probe.jpeg.push(performance.now() - ts);
        }
        if (rawMode === 'probe' && index === 9) {
          const avg = (a: number[]) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : Infinity;
          rawMode = probe.raw.length >= 3 && avg(probe.raw) <= avg(probe.jpeg) * 1.15 ? 'on' : 'off';
          probe.choice = `原始像素每格 ${avg(probe.raw).toFixed(0)}ms vs JPEG ${avg(probe.jpeg).toFixed(0)}ms → ${rawMode === 'on' ? '用原始像素' : '用 JPEG'}`;
        }
        o.onProgress?.((index + 1) / o.frames);
      }).catch(e => { failure = failure || e; });
      pending.push(chain);
      if (pending.length >= MAX_INFLIGHT) await pending.shift();
    }
    await chain;
    if (failure) throw failure;
    /* 聲音：原始影片在原生的檔案路徑（找不到路徑的那段就沒有聲音）。原生混聲音失敗也會交出無聲的那支，不會整個失敗 */
    const audio: string[] = [];
    if (o.audioSources?.length) {
      const { nativePathOf } = await import('./nativeBridge');
      const nativeFilePath = (src: string): string | undefined => {
        const known = nativePathOf(src); if (known) return known;
        const i = src.indexOf('/_capacitor_file_');
        if (i >= 0) { try { return decodeURIComponent(src.slice(i + '/_capacitor_file_'.length)); } catch { return undefined; } }
        return src.startsWith('file://') ? src : undefined;
      };
      for (const v of o.audioSources) { const path = nativeFilePath(v.currentSrc || v.src); if (path && !audio.includes(path)) audio.push(path); }
    }
    const tf = performance.now();
    const fin = await within(p.finish({ id, audio }), 180000, '完成影片');
    const { path } = fin;
    try {
      const n = Math.max(1, o.frames), { stabilityLog } = await import('./stability');
      stabilityLog(`ℹ️ 影片匯出：${o.canvas.width}×${o.canvas.height}、${o.frames} 格、共 ${((performance.now() - t0) / 1000).toFixed(1)} 秒（每格 畫 ${(drawMs / n).toFixed(0)}ms、擷取 ${(shotMs / n).toFixed(0)}ms、傳原生 ${(sendMs / n).toFixed(0)}ms、JPEG 平均 ${(bytes / Math.max(1, n - rawFrames) / 1024).toFixed(0)}KB）；原始像素 ${rawFrames} 格${probe.choice ? `（${probe.choice}）` : ''}；收尾 ${((performance.now() - tf) / 1000).toFixed(1)} 秒；聲音 ${fin.audio ? '有' : audio.length ? '沒成功' : '原始影片沒有可用的'}`);
    } catch { /* 紀錄失敗不影響存檔 */ }
    return await (await fetch(fileSrc(path))).blob().then(b => new Blob([b], { type: 'video/mp4' }));
  } catch (e) {
    p.cancel({ id }).catch(() => {});
    throw e;
  }
}

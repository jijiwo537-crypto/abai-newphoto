/* 原生影片輸出（對應 ios/App/App/VideoWriterPlugin.swift）：硬體 HEVC、切到背景也能編完。
 * 網頁版回 null，呼叫端照舊用 WebCodecs。 */
import { nativePlugin, fileSrc, blobToBase64, nativePathOf } from './nativeBridge';
import { writeNativeFileFast, nativeImage, pixelsToNativeFile } from './nativeImage';

interface VideoWriterApi {
  available(): Promise<{ composition?: boolean; repeatFrames?: boolean; compositionCycle?: boolean; compositionCycleStream?: boolean }>;
  canComposeSDR(o: { source: string }): Promise<{ eligible: boolean }>;
  appendCycle(o: { id: number; low: string; high: string; total?: number }): Promise<{ count: number; bytes: number }>;
  prepareComposition(o: { id: number; source: string; sourceWidth: number; sourceHeight: number; references: string[]; legacyJPEG?: boolean }): Promise<void>;
  appendComposition(o: { id: number; index: number }): Promise<void>;
  begin(o: { width: number; height: number; fps: number; bitrate: number; codec: 'hevc' | 'h264'; rawAudit?: 'baseline' | 'jpeg' | 'repeat'; repeatPrevious?: boolean }): Promise<{ id: number }>;
  repeatFrame(o: { id: number; index: number }): Promise<void>;
  append(o: { id: number; index: number; data?: string; path?: string }): Promise<void>;
  finish(o: { id: number; audio?: string[] }): Promise<{ path: string; audio?: boolean }>;
  cancel(o: { id: number }): Promise<void>;
}

/** 原生呼叫限時：超過就當失敗，交給網頁的編碼器重做，不會一直卡在同一個百分比 */
const within = <T,>(p: Promise<T>, ms: number, what: string) => new Promise<T>((res, rej) => {
  const t = setTimeout(() => rej(new Error(`${what} 逾時`)), ms);
  p.then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); });
});

function nativeVideoPath(src: string): string | undefined {
  const known = nativePathOf(src);
  if (known) return known;
  const prefix = '/_capacitor_file_';
  const start = src.indexOf(prefix);
  if (start >= 0) {
    try { return decodeURIComponent(src.slice(start + prefix.length)); }
    catch { return undefined; }
  }
  return src.startsWith('file://') ? src : undefined;
}

function rawCompositionAudit(label: 'baseline' | 'jpeg' | 'repeat') {
  const audit = (window as typeof window & { __abaiNativeCompositionQA?: { mode: string; capture?: boolean } }).__abaiNativeCompositionQA;
  if (audit?.capture && audit.mode === (label === 'baseline' ? 'product-baseline' : label === 'repeat' ? 'product-repeat' : 'product-jpeg')) return label;
  return undefined;
}

async function keepCompositionAudit(path: string, mode: 'baseline' | 'native') {
  const audit = (window as typeof window & { __abaiNativeCompositionQA?: { mode: string; capture?: boolean } }).__abaiNativeCompositionQA;
  const expected = mode === 'baseline' ? ['baseline', 'product-baseline', 'product-repeat'] : ['native', 'product', 'product-jpeg'];
  if (!audit || !expected.includes(audit.mode)) return;
  const qa = await nativePlugin<{ keepFile(o: { path: string; name: string }): Promise<unknown> }>('ABAIQA');
  await qa?.keepFile({ path, name: `compositor-${audit.capture ? 'short-' : ''}${audit.mode === 'product-repeat' ? 'repeat' : audit.mode === 'product-jpeg' ? 'jpeg' : mode}.mp4` });
}

/** 逐格把畫布編成影片。回傳 null＝不是 App 或原生端做不到（呼叫端改走網頁的編碼） */
export async function encodeCanvasFramesNative(o: {
  canvas: HTMLCanvasElement; fps: number; frames: number; bitrate: number;
  draw: (index: number, time: number, allowRepeat?: boolean) => Promise<boolean | void> | boolean | void;
  repeatStaticFrames?: boolean;
  onReuseResult?: (status: string) => void;
  onProgress?: (fraction: number) => void;
  aborted?: () => boolean;
  audioSources?: HTMLVideoElement[];
}): Promise<Blob | null> {
  const p = await nativePlugin<VideoWriterApi>('VideoWriter');
  if (!p) {
    o.onReuseResult?.('未使用（原生編碼外掛無法使用）');
    return null;
  }
  const fps = Math.max(1, Math.min(120, o.fps));
  const video = o.repeatStaticFrames && o.audioSources?.length === 1 ? o.audioSources[0] : null;
  const source = video && nativeVideoPath(video.currentSrc || video.src);
  const reuseDisabledReason = source
    ? await within(p.available().then(async info => {
      if (!info.repeatFrames) return '原生外掛不支援重用';
      if (!(await p.canComposeSDR({ source })).eligible) return '來源色彩或素材規格不支援（需標準 BT.709）';
      return null;
    }), 3000, '確認可重用的影片影格').catch(() => '無法確認原生影格重用資格')
    : !o.repeatStaticFrames ? '作品或輸出規格不符合重用條件'
      : !video ? '沒有單一影片來源' : '找不到原生影片來源';
  const canRepeat = reuseDisabledReason === null;
  let id: number;
  try { id = (await within(p.begin({ width: o.canvas.width, height: o.canvas.height, fps, bitrate: Math.max(1_000_000, o.bitrate || 10_000_000), codec: 'hevc', rawAudit: rawCompositionAudit('repeat') ?? rawCompositionAudit('baseline'), repeatPrevious: canRepeat }), 8000, '開始編碼')).id; }
  catch {
    o.onReuseResult?.('未使用（原生編碼啟動失敗，改走一般匯出）');
    return null;
  }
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
  let drawMs = 0, shotMs = 0, sendMs = 0, bytes = 0, rawFrames = 0, repeated = 0, jpegFrames = 0;
  /* 太大的畫面（每格超過約 370 萬像素＝15MB，最多 3 格同時在路上）不試原始像素：記憶體會一下子多出上百 MB */
  const repeatAudit = (window as typeof window & {
    __abaiNativeCompositionQA?: { capture?: boolean; compareRepeat?: boolean };
  }).__abaiNativeCompositionQA;
  const forceAuditRaw = repeatAudit?.capture && repeatAudit.compareRepeat;
  let rawMode = (forceAuditRaw ? 'on' : o.frames >= 20 && o.canvas.width * o.canvas.height <= 2560 * 1440 ? 'probe' : 'off') as 'probe' | 'on' | 'off';
  const probe = { raw: [] as number[], jpeg: [] as number[], choice: '' };
  let chain: Promise<void> = Promise.resolve();
  const pending: Promise<void>[] = [];
  let failure: unknown = null;
  let previousRaw = false;
  let foundRepeatedSource = false;
  try {
    for (let i = 0; i < o.frames; i++) {
      if (o.aborted?.()) { await chain.catch(() => {}); await p.cancel({ id }); return null; }
      if (failure) throw failure;
      const mayRepeat = canRepeat && rawMode === 'on';
      const td = performance.now();
      const unchanged = await o.draw(i, i / fps, mayRepeat);
      drawMs += performance.now() - td;
      // Submission stays ordered. Only reuse when the previous frame used
      // raw pixels, so a JPEG fallback can never alter a repeated raw frame.
      if (mayRepeat && unchanged) {
        foundRepeatedSource = true;
        await chain;
        if (failure) throw failure;
      }
      if (mayRepeat && unchanged && previousRaw) {
        const index = i;
        chain = chain.then(async () => {
          if (failure) return;
          await within(p.repeatFrame({ id, index }), 15000, '重用畫面');
          repeated++;
          o.onProgress?.((index + 1) / o.frames);
        }).catch(e => { failure = failure || e; });
        pending.push(chain);
        if (pending.length >= MAX_INFLIGHT) await pending.shift();
        continue;
      }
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
          previousRaw = true;
          if (index >= 5 && index < 10) probe.raw.push(performance.now() - ts);
        } else {
          const blob = rawPath ? await within(new Promise<Blob | null>(r => o.canvas.toBlob(r, 'image/jpeg', 0.92)), 15000, '擷取畫面') : await shot;
          if (!blob) throw new Error('frame encode failed');
          shotMs += performance.now() - ts; bytes += blob.size; jpegFrames++;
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
      for (const v of o.audioSources) {
        const path = nativeVideoPath(v.currentSrc || v.src);
        if (path && !audio.includes(path)) audio.push(path);
      }
    }
    const tf = performance.now();
    const fin = await within(p.finish({ id, audio }), 180000, '完成影片');
    const { path } = fin;
    await keepCompositionAudit(path, 'baseline').catch(() => {});
    try {
      const n = Math.max(1, o.frames), { stabilityLog } = await import('./stability');
      stabilityLog(`ℹ️ 影片匯出：${o.canvas.width}×${o.canvas.height}、${o.frames} 格、共 ${((performance.now() - t0) / 1000).toFixed(1)} 秒（每格 畫 ${(drawMs / n).toFixed(0)}ms、擷取 ${(shotMs / n).toFixed(0)}ms、傳原生 ${(sendMs / n).toFixed(0)}ms、JPEG 平均 ${(bytes / Math.max(1, jpegFrames) / 1024).toFixed(0)}KB）；原始像素 ${rawFrames} 格、重用 ${repeated} 格${probe.choice ? `（${probe.choice}）` : ''}；收尾 ${((performance.now() - tf) / 1000).toFixed(1)} 秒；聲音 ${fin.audio ? '有' : audio.length ? '沒成功' : '原始影片沒有可用的'}`);
    } catch { /* 紀錄失敗不影響存檔 */ }
    const movie = await (await fetch(fileSrc(path))).blob();
    const noRepeat = reuseDisabledReason ?? (rawMode !== 'on' ? '此次未採用原始像素編碼'
      : foundRepeatedSource ? '相同來源影格缺少上一格的原始像素' : '沒有可重用的相同來源影格');
    o.onReuseResult?.(repeated ? `已使用（${repeated}/${o.frames} 格）` : `未使用（${noRepeat}）`);
    return new Blob([movie], { type: 'video/mp4' });
  } catch (e) {
    o.onReuseResult?.('未使用（原生編碼失敗，改走一般匯出）');
    p.cancel({ id }).catch(() => {});
    throw e;
  }
}


/** The renderer is called five times total, before AVFoundation decodes the movie.
 * On unsupported projects, cancellation or failure, the caller retains the existing exporter. */
export async function encodeNativeComposition(o: {
  video: HTMLVideoElement;
  canvas: HTMLCanvasElement;
  /** 畫參考圖；variant＝第幾組（動畫作品有 2 組，見 referenceVariants） */
  renderReference: (variant?: number) => void;
  /** 參考圖組數（預設 1；動畫作品 2：蓋在影片上的全拿掉＋當窗戶的洞放大，兩組合併才量得到每一點） */
  referenceVariants?: number;
  /** 動畫作品（12/7）：一個動畫循環 frames 格，render(i) 把第 i 格的動畫狀態畫上畫布（影片那一格由這裡換成全黑／全白）。
      第 n 格影片用第 n % frames 格的動畫 —— 呼叫端要保證動畫正好以 frames 格循環 */
  cycle?: { frames: number; render: (i: number) => void };
  sdrOnly?: boolean;
  legacyJPEG?: boolean;
  fps: number;
  frames: number;
  bitrate: number;
  aborted: () => boolean;
  onProgress: (fraction: number) => void;
}): Promise<Blob | null> {
  const W = o.canvas.width, H = o.canvas.height;
  const vw = o.video.videoWidth, vh = o.video.videoHeight;
  const cap = 2_100_000;
  const { stabilityLog } = await import('./stability');
  const reject = (reason: string) => {
    stabilityLog('影片原生合成回退：' + reason); (globalThis as any).__abaiVideoFallback = reason;
    return null;
  };
  if (!W || !H || W % 2 || H % 2 || W * H > cap || !vw || !vh || Math.max(vw, vh) > 4096) return reject(`輸入尺寸 ${W}×${H}、素材 ${vw}×${vh}`);
  const source = nativeVideoPath(o.video.currentSrc || o.video.src);
  if (!source) return reject('找不到原生素材');
  const p = await nativePlugin<VideoWriterApi>('VideoWriter');
  const avail = p ? await within(p.available(), 3000, '確認影片合成').catch(() => null) : null;
  if (!p || !avail?.composition) return reject('裝置沒有原生合成功能');
  if (o.cycle && !avail.compositionCycle) return reject('這版 App 的原生合成還不支援動畫');
  if (o.sdrOnly && !(await within(p.canComposeSDR({ source }), 3000, '確認影片色彩').catch(() => null))?.eligible) {
    return reject('素材不是目前支援的標準 BT.709 影片');
  }
  const { setVideoFrameOverride, videoFrameSize } = await import('./videoSource');
  const { videoReferenceKinds, videoReferenceFrame } = await import('./videoSplit');
  const references: string[] = [];
  let id: number | undefined;
  const start = performance.now();
  try {
    for (let variant = 0; variant < (o.referenceVariants ?? 1); variant++) for (const kind of videoReferenceKinds) {
      if (o.aborted()) return null;
      const frame = videoReferenceFrame(vw, vh, kind);
      try {
        setVideoFrameOverride(o.video, { tok: 3_000_000_000 + references.length, src: frame, w: vw, h: vh });
        o.renderReference(variant);
        if (o.canvas.width !== W || o.canvas.height !== H) return reject('參考畫面尺寸變更');
        const ctx = o.canvas.getContext('2d');
        if (!ctx) return null;
        const rgba = ctx.getImageData(0, 0, W, H, { colorSpace: 'srgb' }).data;
        const path = await pixelsToNativeFile(rgba, W, H);
        if (!path) return reject('參考畫面有透明像素或無法寫入');
        references.push(path);
      } finally {
        setVideoFrameOverride(o.video, null);
        frame.width = frame.height = 1;
      }
    }
    const mid = videoFrameSize(o.video);
    if (!mid) return reject('找不到影片取樣尺寸');
    if (o.aborted()) return null;
    id = (await within(p.begin({ width: W, height: H, fps: o.fps, bitrate: o.bitrate, codec: 'hevc', rawAudit: rawCompositionAudit('jpeg') }), 8000, '開始影片合成')).id;
    await within(p.prepareComposition({ id, source, sourceWidth: mid.w, sourceHeight: mid.h, references, legacyJPEG: o.legacyJPEG }), 30000, '準備影片合成');
    /* 動畫：每一格動畫畫兩次（影片全黑、全白），交給原生壓縮存著。
       12/7：以前先把整段動畫（19 秒影片約 580 格 × 2 張）全部畫完才開始合成，第 0 格才發現對不上又退回網頁 → 白做好幾分鐘
       （實機 377～607 秒）。原生支援的話改成「交一格動畫、合成一格」：第 0 格有問題一秒內就退回，總時間也不會多 */
    let cycleInfo = '';
    const stream = !!o.cycle && !!avail.compositionCycleStream;
    const ends = o.cycle ? [videoReferenceFrame(vw, vh, 'black'), videoReferenceFrame(vw, vh, 'white')] : [];
    let bytes = 0;
    const cycleFrame = async (i: number) => {
      const pair: string[] = [];
      for (let k = 0; k < 2; k++) {
        setVideoFrameOverride(o.video, { tok: 3_100_000_000 + i * 2 + k, src: ends[k], w: vw, h: vh });
        try { o.cycle!.render(i); } finally { setVideoFrameOverride(o.video, null); }
        if (o.canvas.width !== W || o.canvas.height !== H) throw new Error('動畫畫面尺寸變更');
        const rgba = o.canvas.getContext('2d')!.getImageData(0, 0, W, H, { colorSpace: 'srgb' }).data;
        const path = await pixelsToNativeFile(rgba, W, H);
        if (!path) throw new Error('動畫畫面有透明像素或無法寫入');
        pair.push(path);
      }
      bytes = (await within(p.appendCycle({ id: id!, low: pair[0], high: pair[1], ...(stream && i === 0 ? { total: o.cycle!.frames } : {}) }), 15000, '動畫畫面')).bytes;
    };
    try {
      if (o.cycle && !stream) {
        for (let i = 0; i < o.cycle.frames; i++) {
          if (o.aborted()) return null;
          await cycleFrame(i);
          o.onProgress(0.5 * (i + 1) / o.cycle.frames);
        }
      }
      if (o.cycle) cycleInfo = `；動畫 ${o.cycle.frames} 格${stream ? '（邊畫邊合成）' : ''}`;
      const base = o.cycle && !stream ? 0.5 : 0;
      for (let index = 0; index < o.frames; index++) {
        if (o.aborted()) return null;
        if (stream && index < o.cycle!.frames) await cycleFrame(index);
        await within(p.appendComposition({ id, index }), 15000, '合成畫面');
        o.onProgress(base + (1 - base) * (index + 1) / o.frames);
      }
    } finally { for (const c of ends) c.width = c.height = 1; }
    if (o.cycle) cycleInfo += `（壓縮後 ${(bytes / 1048576).toFixed(0)}MB）`;
    const result = await within(p.finish({ id, audio: [source] }), 180000, '完成影片');
    id = undefined;
    await keepCompositionAudit(result.path, 'native').catch(() => {});
    const output = await (await fetch(fileSrc(result.path))).blob().finally(() => {
      void nativeImage().then(n => n?.remove({ path: result.path })).catch(() => {});
    });
    stabilityLog(`ℹ️ 原生影片合成：${W}×${H}、${o.frames} 格、${((performance.now()-start)/1000).toFixed(2)} 秒；聲音 ${result.audio ? '有' : '無'}；每格沒有暫存檔${cycleInfo}`);
    return output.size ? new Blob([output], { type: 'video/mp4' }) : null;
  } catch (error) {
    stabilityLog(`影片原生合成回退：${String(error).slice(0, 150)}`); (globalThis as any).__abaiVideoFallback = String(error).slice(0, 150);
    return null;
  } finally {
    if (id !== undefined) void p.cancel({ id }).catch(() => {});
    const files = await nativeImage().catch(() => null);
    for (const path of references) await files?.remove({ path }).catch(() => {});
  }
}

/* 圖片轉點陣文字（點字 Braille U+2800～U+28FF）
 *
 * 一格點字是 2×4 個點：照片縮成「字數×2」寬、「行數×4」高，每一格 8 個像素各自決定點亮或不亮。
 * 前處理（「自動」模式）：
 *   1. 依照片自己的明暗分布拉開對比（只看最暗、最亮那一小撮之外的範圍）。
 *   2. 用線稿模型畫出輪廓線，把輪廓線以「色彩增值」疊在拉好對比的照片上（疊越多次線越重）。
 *   3a. 線稿版：用一個明暗門檻轉成純黑白，再把黑色擴張幾次讓線變粗。
 *   3b. 陰影版：用 Atkinson 誤差擴散（在線性光空間）抖動成黑白點，保留灰階層次。
 *   4. 每一版各出三種大小（設定值的 0.6 倍、1 倍、1.3 倍）。
 * 全部是自己寫的實作；線稿模型是 Informative Drawings（Caroline Chan, MIT License）。 */

export interface DotArtSettings {
  /** 字數（寬度），1～200 */
  width: number;
  /** 明暗（0.01～0.99）：越大越亮 */
  threshold: number;
  /** 線條多寡：輪廓線疊幾次（0～20） */
  lines: number;
  /** 線條粗細：黑色擴張幾次（0～10） */
  thicken: number;
}
export const DOT_ART_DEFAULTS: DotArtSettings = { width: 50, threshold: 0.8, lines: 9, thicken: 2 };
/** 開啟陰影時明暗的預設值（粗細不適用） */
export const DOT_ART_SHADE_THRESHOLD = 0.65;

export interface DotArtResult { kind: 'line' | 'shade'; width: number; text: string; chars: number }

const MAX_INPUT_W = 768;

import { isNative } from './isNative';
import { nativeLineArt, releaseNativeLineArt } from './nativeLineArt';
import { BLANK, canvas, ctx2d, scratchCanvas, stretchContrast, overlayLines, erodedLuma, thresholdEroded, thresholdAndThicken, ditherAt, toBraille, trimAt, trim, fillOf, curveT, CURVE_N, type Cvs, type Eroded } from './dotArtCore';
export { curveT, CURVE_N } from './dotArtCore';

/* ── 1. 讀圖：寬度最多 768，寬高裁成 4 的倍數（一格點字 4 列高） ── */
export async function prepareDotArtImage(file: Blob): Promise<HTMLCanvasElement> {
  /* 先只讀尺寸（<img> 讀檔頭就知道寬高，不會整張解碼）：4800 萬像素的照片整張解碼要將近 200MB，
     iPhone 上會讓分頁直接崩潰。寬度超過 768 就直接解碼成縮小後的尺寸（跟原本同一個縮圖呼叫，結果一樣）。 */
  const natW = await new Promise<number>(res => {
    const url = URL.createObjectURL(file), im = new Image();
    /* 12/14 re77：iPhone 上 <img> 載完就整張解碼（4032×3024 佔 47MB），量完尺寸馬上放掉，不然回主頁後還留著 */
    im.onload = () => { res(im.naturalWidth); URL.revokeObjectURL(url); im.removeAttribute('src'); };
    im.onerror = () => { res(0); URL.revokeObjectURL(url); im.removeAttribute('src'); };
    im.src = url;
  });
  const bmp = natW > MAX_INPUT_W
    ? await createImageBitmap(file, { resizeWidth: MAX_INPUT_W })
    : await createImageBitmap(file);
  if (bmp.width > MAX_INPUT_W) {   // 讀不到尺寸的特殊格式：照舊縮
    const small = await createImageBitmap(file, { resizeWidth: MAX_INPUT_W }); bmp.close();
    return finishPrepared(small);
  }
  return finishPrepared(bmp);
}
function finishPrepared(bmp: ImageBitmap): HTMLCanvasElement {
  let w = bmp.width, h = bmp.height;
  if (w > 20) { w -= w % 4; h -= h % 4; }
  const c = canvas(w, h) as HTMLCanvasElement;
  ctx2d(c).drawImage(bmp, 0, 0);
  bmp.close();
  return c;
}


/* ── 3. 線稿模型（背景執行緒） ── */
/* 只用 CPU（單執行緒 WebAssembly）那支 worker。
   試過 WebGPU：iPhone 上要多載一份較大的執行檔、模型要兩份（GPU 自我檢查用），
   768px 的中間結果在 GPU 上又要好幾百 MB —— Safari 會直接把整個分頁關掉（導入圖片就崩潰），所以拿掉。 */
let worker: Worker | null = null, seq = 0;
// ONNX 一次只處理一張。等到前張跑完再讀像素，期間被換掉的照片就不用送進模型。
let preparing: Promise<Cvs> | null = null;
let modelGeneration = 0;
type Request = { owner: Worker; res: (v: any) => void; rej: (e: any) => void };
const pending = new Map<number, Request>();
function rejectWorker(requests: Map<number, Request>, owner: Worker, error: unknown) {
  for (const [id, p] of requests) {
    if (p.owner !== owner) continue;
    requests.delete(id);
    p.rej(error);
  }
}
const modelUrl = () => new URL(`${(import.meta as any).env?.BASE_URL || '/'}models/line-art.onnx`, location.href).href;
function lineWorker() {
  if (!worker) {
    const w = worker = new Worker(new URL('./lineArt.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = e => { const p = pending.get(e.data.id); if (!p) return; pending.delete(e.data.id); e.data.ok ? p.res(e.data) : p.rej(new Error(e.data.error)); };
    w.onerror = e => {
      rejectWorker(pending, w, e);
      w.terminate();
      if (worker === w) worker = null;
    };
  }
  return worker;
}
const call = (msg: any) => new Promise<any>((res, rej) => {
  const w = lineWorker(), id = ++seq;
  pending.set(id, { owner: w, res, rej });
  try { w.postMessage({ ...msg, id, modelUrl: modelUrl() }, msg.data ? [(msg.data as Float32Array).buffer] : []); }
  catch (e) { pending.delete(id); rej(e); }
});
/** 離開點陣工具時呼叫：線稿模型（ONNX，載入後連同中間結果可佔數百 MB）跟線稿那條背景執行緒都關掉，
 *  記憶體立刻還給系統。不關的話它們一直留著，接著打開藝術效果之類吃記憶體的工具，iPhone 會直接把 App 收掉重開。
 *  下次再打開點陣工具會自動重新建立。 */
export function releaseDotArtWorkers() {
  if (isNative()) releaseNativeLineArt();
  const w = worker, ls = lineStage;
  modelGeneration++; preparing = null;
  worker = null; lineStage = undefined; lsOwner = null;
  /* 不在運算中途硬關：手上的工作做完、模型先自己釋放，再結束執行緒。
     結果已經沒人要了，回來的訊息直接丟掉 */
  // 線稿那支是一個接一個處理訊息：「釋放」排在手上的運算後面，回報了才結束它（最多等 60 秒）
  const mineLs = [...lsPending].filter(([, p]) => p.owner === ls).map(([id]) => id);
  void (async () => {
    if (w) {
      await new Promise<void>(res => {
        const t = setTimeout(res, 60000);
        const prev = w.onmessage;
        w.onmessage = e => { if (e.data?.id === -1) { clearTimeout(t); res(); } else prev?.call(w, e); };
        try { w.postMessage({ type: 'dispose', id: -1 }); } catch { clearTimeout(t); res(); }
      });
      rejectWorker(pending, w, new Error("line worker closed"));
      try { w.terminate(); } catch { /* */ }
    }
    if (ls) {
      const t0 = Date.now();
      while (mineLs.some(id => lsPending.has(id)) && Date.now() - t0 < 20000) await new Promise(r => setTimeout(r, 200));
      rejectWorker(lsPending, ls, new Error("line stage closed"));
      try { ls.terminate(); } catch { /* */ }
    }
  })();
}
/** 先把模型載好（打開工具就開始下載，按「產生」時就不用等）。App 裡是顯示卡算（nativeLineArt），不用先載網頁那支 */
export const warmLineArtModel = () => isNative() ? Promise.resolve() : call({ type: 'warm' }).catch(() => {});

const MODEL_MAX_PIXELS = 1_300_000;
interface LineOut { data: Uint8Array | Uint8ClampedArray; width: number; height: number; waitMs: number; runMs: number; ep: string }
/** 兩種算法：App 裡用顯示卡（失敗回 null），其他用網頁的背景執行緒。分開放是為了讓實機測試能拿同一張照片比對 */
export const lineArtEngines = {
  native: async (px: Uint8ClampedArray, w: number, h: number): Promise<LineOut | null> => {
    if (!isNative()) return null;
    const r = await nativeLineArt(px, w, h);
    return r && { data: r.data, width: w, height: h, waitMs: 0, runMs: r.ms, ep: 'native' };
  },
  web: async (px: Uint8ClampedArray, w: number, h: number): Promise<LineOut> => {
    const plane = w * h, input = new Float32Array(plane * 3);
    for (let i = 0, p = 0; p < plane; i += 4, p++) { input[p] = px[i] / 255; input[plane + p] = px[i + 1] / 255; input[2 * plane + p] = px[i + 2] / 255; }
    const out = await call({ type: 'run', data: input, width: w, height: h }), v = out.data as Float32Array, data = new Uint8ClampedArray(v.length);
    for (let p = 0; p < v.length; p++) data[p] = 255 * v[p];
    return { ...out, data };
  },
};
const lineArtCache = new WeakMap<Cvs, Cvs>();
async function lineArt(src: Cvs, signal?: AbortSignal): Promise<Cvs> {
  const hit = lineArtCache.get(src); if (hit) return hit;
  /* 很長的截圖：模型的中間結果跟面積成正比，太大會被系統收掉 → 縮小算完再放大回來 */
  const k = Math.min(1, Math.sqrt(MODEL_MAX_PIXELS / (src.width * src.height)));
  const w = k < 1 ? Math.floor(src.width * k / 4) * 4 : src.width, h = k < 1 ? Math.floor(src.height * k / 4) * 4 : src.height;
  const from = k < 1 ? canvas(w, h) : src;
  if (from !== src) { const g = ctx2d(from); g.imageSmoothingQuality = 'high'; g.drawImage(src as any, 0, 0, w, h); }
  const px = ctx2d(from).getImageData(0, 0, w, h).data;
  if (from !== src) from.width = from.height = 0;
  const out = await lineArtEngines.native(px, w, h) ?? await lineArtEngines.web(px, w, h);
  // 換圖後即使模型才回來，也不再把浮點陣列轉成主畫面的像素。
  if (signal?.aborted) throw new DOMException('dot art closed', 'AbortError');
  (globalThis as any).__dotArtTiming = { wait: out.waitMs, run: out.runMs, ep: out.ep, w, h };
  const ow = out.width, oh = out.height, v = out.data;
  let c = canvas(ow, oh); const g = ctx2d(c), img = g.createImageData(ow, oh), d = img.data;
  for (let p = 0, i = 0; p < v.length; p++, i += 4) { d[i] = d[i + 1] = d[i + 2] = v[p]; d[i + 3] = 255; }
  g.putImageData(img, 0, 0);
  if (k < 1) { const big = canvas(src.width, src.height), b = ctx2d(big); b.imageSmoothingQuality = 'high'; b.drawImage(c as any, 0, 0, src.width, src.height); c.width = c.height = 0; c = big; }
  lineArtCache.set(src, c);
  return c;
}

/** 拉好對比的照片 × 輪廓線（色彩增值疊 lines 次） */
async function preprocess(src: Cvs, base: Cvs, lines: number): Promise<Cvs> {
  return overlayLines(base, lines > 0 ? await lineArt(src) : null, lines);
}

/* ── 4a. 線稿版：明暗門檻 → 黑色擴張 ──
   門檻 f(L)=clamp(256·L − 255·level) 對亮度 L 是單調遞增的，所以「先門檻再取 3×3 最暗」＝「先取最暗再門檻」。
   拖明暗滑桿時只重做最便宜的門檻那一步；擴張（最花時間）每組「線條／粗細」只做一次。結果逐像素相同。 */

/** 反轉：每一格的 8 個點亮暗互換 */
export const invertDotArt = (text: string) =>
  Array.from(text, ch => { const c = ch.charCodeAt(0); return c >= 0x2800 && c <= 0x28ff ? String.fromCharCode(0x2800 + (0xff ^ (c - 0x2800))) : ch; }).join('');

/** 一張圖的全部結果：陰影版在前、線稿版在後，各三種大小 */
export async function generateDotArt(src: Cvs, s: DotArtSettings, onStep?: (label: string) => void): Promise<{ preview: Cvs; results: DotArtResult[] }> {
  const pre = await preprocess(src, stretchContrast(src), s.lines);
  const sizes = [Math.round(0.6 * s.width), s.width, Math.round(1.3 * s.width)];
  const groups: DotArtResult[][] = [];
  // 線稿版
  const thr = s.threshold || 0.5;
  const line = thresholdAndThicken(pre, Math.round(255 * (1 - thr)), s.thicken);
  const lineRes: DotArtResult[] = [];
  for (const w of sizes) {
    onStep?.(`線稿 ${w} 字`);
    await new Promise(r => setTimeout(r, 0));
    const t = trim(toBraille(line, 128, w));
    if (t) { const text = t.join('\n'); lineRes.push({ kind: 'line', width: w, text, chars: text.length }); }
  }
  groups.push(lineRes);
  // 陰影版
  const shadeRes: DotArtResult[] = [];
  for (const w of sizes) {
    onStep?.(`陰影 ${w} 字`);
    await new Promise(r => setTimeout(r, 0));
    const t = trim(toBraille(ditherAt(pre, w, 2 * s.threshold), 128, w));
    if (t) { const text = t.join('\n'); shadeRes.push({ kind: 'shade', width: w, text, chars: text.length }); }
  }
  groups.unshift(shadeRes);
  return { preview: pre, results: groups.flat() };
}

/* ── 即時預覽用：同一張圖的各階段各留一份，拖滑桿時只重算變了的那一段 ──
   線稿模型只跑一次；「線條多寡」變了才重疊；「粗細」變了才重做擴張；「明暗」只重做門檻；「大小」只重排點字。 */
/** 主要成品：收邊後的文字，加上它在「整張照片的點陣」裡的位置（預覽用固定的框，拖滑桿時才不會跳） */
export interface DotArtFrame { text: string; left: number; top: number; cols: number; rows: number }
/** 一次算圖的結果：成品（整張空白時是 null） */
export interface DotArtRender { frame: DotArtFrame | null }
/** 明暗滑桿的對照表算好時通知：key＝「線稿/陰影|輪廓|字數」，curve[k]＝明暗 curveT(k) 時點亮的比例 */
export type CurveListener = (key: string, curve: Float32Array) => void;
/* 線稿版在背景執行緒算（見 dotArtLine.worker）：主畫面不卡，閒下來時先算好輪廓的前後幾格。
   不支援 OffscreenCanvas 的瀏覽器，或背景執行緒出錯時，自動改回在主畫面算（結果一樣）。 */
let lineStage: Worker | null | undefined, lsSeq = 0, lsOwner: object | null = null;
const lsPending = new Map<number, Request>();
let stageRevision = 0;
function lineStageWorker(): Worker | null {
  if (lineStage !== undefined) return lineStage;
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return (lineStage = null);
  try {
    const w = new Worker(new URL('./dotArtLine.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = e => {
      if (e.data.type === 'curve') {
        if (lineStage === w && e.data.revision === stageRevision) (lsOwner as DotArtSession | null)?.workerCurve(e.data);
        return;
      }
      const p = lsPending.get(e.data.id);
      if (!p || p.owner !== w) return;
      lsPending.delete(e.data.id);
      e.data.ok ? p.res(e.data) : p.rej(new Error(e.data.error));
    };
    w.onerror = e => {
      e.preventDefault?.();
      rejectWorker(lsPending, w, new Error('line stage worker failed'));
      w.terminate();
      if (lineStage === w) lineStage = null;
    };
    lineStage = w;
  } catch { lineStage = null; }
  return lineStage;
}
const lsCall = (msg: any, transfer: Transferable[] = []) => new Promise<any>((res, rej) => {
  const w = lineStageWorker(); if (!w) { rej(new Error('no worker')); return; }
  const id = ++lsSeq;
  lsPending.set(id, { owner: w, res, rej });
  try { w.postMessage({ ...msg, id, revision: stageRevision }, transfer); }
  catch (e) { lsPending.delete(id); rej(e); }
});

export class DotArtSession {
  private pre = new Map<number, Cvs>();
  private eroded = new Map<string, Eroded>();
  private line = new Map<string, Cvs>();
  /** 線稿模型跑完了沒（跑完之前先用「不疊線」的版本頂著，不用乾等） */
  modelReady = false;
  private base: Cvs | null = null;   // 對比拉開的照片：跟輪廓無關，只算一次
  private useWorker = true;
  private sentBase: Promise<void> | null = null;
  private sentLa: Promise<void> | null = null;
  private readonly lifetime = new AbortController();
  constructor(readonly src: Cvs) {}
  /** 換圖立刻作廢，不必等下一張解碼和模型完成才轉交 Worker。 */
  dispose() {
    this.lifetime.abort();
    if (lsOwner === this) lsOwner = null;
    if (this.curveRun) this.curveRun.cancel = true;
    this.onCurve = null;
    this.freeWhenIdle();
  }
  /** 還在用這張照片畫布的工作數。換圖、離開時手上的先做完再釋放，不會畫到一半畫布變成 0×0 */
  private jobs = 0;
  private async hold<T>(work: () => Promise<T>): Promise<T> {
    this.jobs++;
    try { return await work(); } finally { this.jobs--; this.freeWhenIdle(); }
  }
  /** 作廢而且沒有工作在用了：照片、對比圖、線稿、疊好的圖、擴張陣列全部放掉。
   *  以前等系統自己回收，很長的直圖一張就留著 30MB 的畫布（12/25） */
  private freeWhenIdle() {
    if (!this.lifetime.signal.aborted || this.jobs) return;
    const la = lineArtCache.get(this.src); lineArtCache.delete(this.src);
    for (const c of [this.src, this.base, la, ...this.pre.values(), ...this.line.values()]) if (c) c.width = c.height = 0;
    this.base = null; this.pre.clear(); this.line.clear(); this.eroded.clear(); this.frames.clear();
  }
  /** 背景跑線稿模型（第一次比較久） */
  prepare() { return this.hold(() => this.runModel()); }
  private async runModel() {
    const { signal } = this.lifetime;
    const generation = modelGeneration;
    const current = () => !signal.aborted && generation === modelGeneration;
    while (preparing && current()) {
      try { await preparing; } catch { /* 前張失敗不影響這張 */ }
    }
    if (!current()) return;
    const job = preparing = lineArt(this.src, signal);
    try {
      await job;
      if (current()) this.modelReady = true;
    } catch (error) {
      if (current()) throw error;
    } finally {
      if (preparing === job) preparing = null;
    }
  }
  private baseCanvas() { if (!this.base) this.base = stretchContrast(this.src); return this.base; }
  private async preFor(lines: number) {
    let c = this.pre.get(lines);
    if (!c) {
      c = await preprocess(this.src, this.baseCanvas(), lines);
      if (this.pre.size >= 4) { const [k, old] = this.pre.entries().next().value as [number, Cvs]; old.width = old.height = 0; this.pre.delete(k); }
      this.pre.set(lines, c);
    } else { this.pre.delete(lines); this.pre.set(lines, c); }   // 最近用的排到最後
    return c;
  }
  /** 明暗對照表算好時叫這個（畫面拿去換算滑桿位置） */
  onCurve: CurveListener | null = null;
  private curveKeys = new Set<string>();
  private curveRun: { key: string; cancel: boolean } | null = null;
  /** 背景執行緒算好線稿版的對照表 */
  workerCurve(m: { lines: number; thicken: number; width: number; curve: Float32Array }) {
    const key = `line|${m.lines}|${m.width}`;
    this.curveKeys.add(key); this.onCurve?.(key, m.curve);
  }
  /** 在主畫面一格一格算對照表（陰影版，或背景執行緒不能用時的線稿版）：每格算完讓出一下，不卡畫面 */
  private sampleCurve(kind: 'line' | 'shade', s: DotArtSettings) {
    const key = `${kind}|${s.lines}|${s.width}`;
    if (this.curveKeys.has(key) || this.curveRun?.key === key) return;
    if (this.curveRun) this.curveRun.cancel = true;
    const run = { key, cancel: false }; this.curveRun = run;
    const fills = new Float32Array(CURVE_N);
    let k = 0;
    const step = async () => {
      if (run.cancel) return;
      try {
        const t = curveT(k);
        let full: string[];
        if (kind === 'line') {
          const ek = `${s.lines}|${s.thicken}`;
          let e = this.eroded.get(ek);
          if (!e) { e = erodedLuma(await this.preFor(s.lines), s.thicken); if (this.eroded.size > 4) this.eroded.clear(); this.eroded.set(ek, e); }
          const c = thresholdEroded(e, Math.round(255 * (1 - t))); full = toBraille(c, 128, s.width); c.width = c.height = 0;
        } else full = toBraille(ditherAt(await this.preFor(s.lines), s.width, 2 * t), 128, s.width);
        fills[k++] = fillOf(full);
      } catch { if (this.curveRun === run) this.curveRun = null; return; }
      if (k < CURVE_N) setTimeout(step, 0);
      else { if (this.curveRun === run) this.curveRun = null; this.curveKeys.add(key); this.onCurve?.(key, fills); }
    };
    setTimeout(step, 500);   // 停手一下才開始（拖數量、輪廓時每一格都會換一份，邊拖邊算會卡）
  }
  /** null 才需要主執行緒接手。失效的工作連空白結果都不應該寫進快取。 */
  private async lineInWorker(s: DotArtSettings, level: number): Promise<{ full: string[] } | 'stale' | null> {
    if (!this.useWorker || !lineStageWorker()) return null;
    if (lsOwner !== this) { stageRevision++; lsOwner = this; this.sentBase = null; this.sentLa = null; }
    const revision = stageRevision;
    const current = () => lsOwner === this && revision === stageRevision;
    try {
      // 換圖或離開時，舊的 createImageBitmap 可能還在解碼。絕不能用它重設下一張的工作區。
      const send = (bitmap: ImageBitmap, base: boolean) => {
        if (!current()) { bitmap.close(); return; }
        return lsCall(base ? { type: 'init', base: bitmap } : { type: 'lineArt', la: bitmap }, [bitmap]);
      };
      if (!this.sentBase) this.sentBase = createImageBitmap(this.baseCanvas()).then(b => send(b, true));
      await this.sentBase;
      if (!current()) return 'stale';
      if (s.lines > 0) {
        if (!this.sentLa) this.sentLa = lineArt(this.src).then(la => createImageBitmap(la)).then(b => send(b, false));
        await this.sentLa;
      }
      if (!current()) return 'stale';
      const r = await lsCall({ type: 'render', lines: s.lines, thicken: s.thicken, level, width: s.width });
      return !current() || r.skipped ? 'stale' : { full: r.full };
    } catch (e) {
      if (!current()) return 'stale';
      console.warn('dot art worker → main thread', e);
      this.useWorker = false;
      return null;
    }
  }
  async render(kind: 'line' | 'shade', s0: DotArtSettings): Promise<DotArtFrame | null> { return (await this.renderWithCurve(kind, s0)).frame; }
  /** 算好的成品（同一張照片、同樣設定）：線稿／陰影來回切、滑桿拖回原處時直接拿，不重算 */
  private frames = new Map<string, DotArtRender>();
  /** prewarm＝閒下來時先算好另一種（不去動明暗對照表的排程） */
  async renderWithCurve(kind: 'line' | 'shade', s0: DotArtSettings, prewarm = false): Promise<DotArtRender> {
    if (this.lifetime.signal.aborted) return { frame: null };
    const s = this.modelReady ? s0 : { ...s0, lines: 0 };
    const fk = `${kind}|${s.lines}|${s.thicken}|${s.width}|${kind === 'line' ? Math.round(255 * (1 - (s.threshold || 0.5))) : s.threshold}`;
    const hit = this.frames.get(fk);
    if (hit) { this.frames.delete(fk); this.frames.set(fk, hit); return hit; }
    const r = await this.hold(() => this.compute(kind, s, prewarm));
    if (!r || this.lifetime.signal.aborted) return { frame: null };
    this.frames.set(fk, r);
    while (this.frames.size > 64) this.frames.delete(this.frames.keys().next().value as string);
    return r;
  }
  private async compute(kind: 'line' | 'shade', s: DotArtSettings, prewarm: boolean): Promise<DotArtRender | null> {
    let full: string[] | null = null;
    if (kind === 'line') {
      const level = Math.round(255 * (1 - (s.threshold || 0.5))), ek = `${s.lines}|${s.thicken}`, key = `${ek}|${level}`;
      const w = await this.lineInWorker(s, level);
      if (w === 'stale' || this.lifetime.signal.aborted) return null;
      if (w) full = w.full;
      if (!full) {
        const pre = await this.preFor(s.lines);
        if (this.lifetime.signal.aborted) return null;
        let c = this.line.get(key);
        if (!c) {
          let e = this.eroded.get(ek);
          if (!e) { e = erodedLuma(pre, s.thicken); if (this.eroded.size > 4) this.eroded.clear(); this.eroded.set(ek, e); }
          c = thresholdEroded(e, level);
          if (this.line.size >= 8) { const [k, old] = this.line.entries().next().value as [string, Cvs]; old.width = old.height = 0; this.line.delete(k); }
          this.line.set(key, c);
        }
        full = toBraille(c, 128, s.width);
        if (!prewarm) this.sampleCurve('line', s);
      }
    } else {
      const pre = await this.preFor(s.lines);
      if (this.lifetime.signal.aborted) return null;
      full = toBraille(ditherAt(pre, s.width, 2 * s.threshold), 128, s.width);
      if (!prewarm) this.sampleCurve('shade', s);
    }
    const t = trimAt(full);
    return { frame: t ? { text: t.lines.join('\n'), left: t.left, top: t.top, cols: full[0]?.length || s.width, rows: full.length } : null };
  }
  /** 測試用：強制在主畫面算 */
  set workerEnabled(v: boolean) { this.useWorker = v; }
}

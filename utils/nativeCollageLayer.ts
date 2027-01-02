/* 拼圖的原生照片層（對應 ios/App/App/NativeCollageLayerPlugin.swift，12/6 總計畫 P3 第一段）。
 *
 * 開著時：主畫面畫拼圖，畫到照片格子那一步不畫照片，改成把那一格挖成透明，並記下「格子在畫面上的範圍」和
 * 「整張照片在畫面上的位置」交給原生；原生用 Core Image 從原圖直接畫到螢幕解析度（放大、捏合每格都最清楚）。
 * 背景、邊框、貼圖、文字照舊是網頁畫、疊在上面。
 *
 * 第一段只接「完全沒有調整」的作品（見 CollageTool 的 nativeLayerEligible）；預設關閉，
 * 打開方式：localStorage 'abaiNativeCollage' = '1'（實機驗收過才改成預設打開）。
 * 網頁先等原生真的畫出第一格才開始挖空（不會閃一下黑）。 */
import type { Grip } from './objectGrip';
import { isGeoIdentity, type GeoParams } from './compose';
import { isNative, nativeFlag, nativeOnFlag } from './isNative';
import { nativePlugin, nativePathOf } from './nativeBridge';
import { punchThrough } from './nativePreview';
import { CollagePositions } from './collagePositions';
import { scenePixelEdge } from './scenePixelGrid';
import { regionRects, seamlessPhotoBase, type RegionPhoto, type PhotoRegion } from './creativePhotoLayout';
import { seamGeometry, seamImageTransform } from './seamGeometry';
import { ADJUST_KEYS, bakePhotoFxLut, bakePhotoFxLutAsync, getLoadedLut, hasPhotoFx, type PhotoFx } from './photoFx';
import { supportsSceneColour } from './photoSceneColour';
import { FX_DEFS, hasActiveFx } from './glEffects';
import { GLOW_FX_IDS } from './glowFx';

/* 12/15 捏合同步偵錯（使用者：創意拼圖放大縮小時照片跟網頁那層對不上，很嚴重但難重現）。
   移動中每次送原生都記「第幾版、何時、畫布框」，原生回報每版真正上屏的時間；手勢停 0.6 秒後對帳：
   原生上屏那一刻，網頁那層已經在哪一版（取上屏前 8ms 以前送出的最新一版），兩版的框差幾點、差幾版。
   差超過 2 點就寫進穩定性紀錄（使用者看到時把紀錄貼過來就有數據），也留給專業測試讀 */
/* 12/15 re86/87：開著對帳時導入 4 張照片沒一次全好 → 先關掉排除原因 */
const SYNC_AUDIT = true;
/* 12/16 真錄影 re106：手勢中「晚一格才送原生」加上傳過去 15～30ms，大跳動第一格原生晚兩格 → 關掉延後（合成器同一格就跟上） */
const DEFER_MOVE = false;   // 12/16：查過不是它，打開（sync 也是原生合成器跟手的開關）
type SyncSend = { g: number; u: number; l: number; t: number; w: number; h: number };
let syncSends: SyncSend[] = [], syncTimer = 0;
export type PinchSync = { frames: number; badFrames: number; maxPt: number; maxLag: number; worst: string; at: number };
function noteSyncSend(api: LayerApi, g: number, r: DOMRect | { left: number; top: number; width: number; height: number }) {
  syncSends.push({ g, u: performance.timeOrigin + performance.now(), l: r.left, t: r.top, w: r.width, h: r.height });
  if (syncSends.length > 800) syncSends.splice(0, syncSends.length - 800);
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = window.setTimeout(() => { syncTimer = 0; void auditSync(api); }, 600);
}
async function auditSync(api: LayerApi) {
  const sends = syncSends; syncSends = [];
  let log: number[][] = [];
  let lat: number[][] = [];
  try { const r = await api.syncLog?.(); log = r?.log ?? []; lat = r?.lat ?? []; } catch { return; }
  const pct = (a: number[], q: number) => { if (!a.length) return -1; const b = [...a].sort((x, y) => x - y); return Math.round(b[Math.min(b.length - 1, Math.floor(b.length * q))]); };
  const latTxt = lat.length ? `；送到原生 收到中位 ${pct(lat.map(x => x[0]), .5)}ms／最慢 ${pct(lat.map(x => x[0]), 1)}ms、套用中位 ${pct(lat.map(x => x[1]), .5)}ms／最慢 ${pct(lat.map(x => x[1]), 1)}ms` : '';
  const g0 = globalThis as any;
  if (!sends.length || !log.length) { (g0.__abaiPinchSyncs ||= []).push({ frames: -1, badFrames: 0, maxPt: 0, maxLag: 0, worst: `沒資料：網頁送 ${sends.length} 次、原生上屏紀錄 ${log.length} 筆${api.syncLog ? '' : '（沒有 syncLog）'}`, at: Date.now() }); return; }
  let est = 0; log = log.map(([gg, P]) => { if (gg < 0) { est++; return [-gg, P]; } return [gg, P]; });
  const byG = new Map(sends.map(x => [x.g, x]));
  let bad = 0, maxPt = 0, maxLag = 0, worst = '', frames = 0;
  let miss = 0;
  for (const [g, P] of log) {
    const mine = byG.get(g); if (!mine) { miss++; continue; }
    let web: SyncSend | null = null;
    for (const x of sends) { if (x.u <= P - 8) web = x; else break; }
    if (!web) continue;
    frames++;
    const pt = Math.max(Math.abs(web.l - mine.l), Math.abs(web.t - mine.t), Math.abs(web.l + web.w - mine.l - mine.w), Math.abs(web.t + web.h - mine.t - mine.h));
    const lag = sends.indexOf(web) - sends.indexOf(mine);
    if (pt > 2) bad++;
    if (pt > maxPt) { maxPt = pt; worst = `原生第${g}版 vs 網頁第${web.g}版（落後${lag}版；寬 ${mine.w.toFixed(0)}→${web.w.toFixed(0)}）`; }
    maxLag = Math.max(maxLag, lag);
  }
  const res: PinchSync = { frames, badFrames: bad, maxPt: Math.round(maxPt * 10) / 10, maxLag, worst: worst + `（網頁送 ${sends.length}、原生上屏 ${log.length}、對不上版號 ${miss}、上屏時間用估的 ${est}）${latTxt}`, at: Date.now() };
  const g = globalThis as any; (g.__abaiPinchSyncs ||= []).push(res); if (g.__abaiPinchSyncs.length > 20) g.__abaiPinchSyncs.shift();
  if (maxPt > 2) { try { const { stabilityLog } = await import('./stability'); stabilityLog(`拼圖捏合不同步：${frames} 格裡 ${bad} 格照片跟網頁那層差超過 2 點，最多差 ${res.maxPt} 點、落後 ${maxLag} 版；最差：${worst}`); } catch { /* 記不了就算了 */ } }
}
/** 12/21 第十二輪：鏡頭狀態（給原生自己接兩指捏合）。on＝這張可以原生接手勢；rest＝鏡頭靜止（原生拿這版校正基準） */
export type LayerCam = { on: boolean; rest: boolean; k: number; tx: number; ty: number; cx: number; cy: number; w: number; h: number; maxK: number; fit?: boolean; ov?: number;
  /** 兩指是要縮放整張（沒有選中任何東西）；false＝網頁在調選中的那一個，原生不能動 */
  pinch?: boolean };
/* 12/21 第十四輪：一張圖模式下原生自己接捏合、彈回後把最後的鏡頭交回網頁（網頁照它更新 viewT，點選位置才對） */
let camSetter: ((k: number, tx: number, ty: number) => void) | null = null;
export function setLayerCamSetter(fn: ((k: number, tx: number, ty: number) => void) | null) { camSetter = fn; }
/** 原生回報這次兩指有沒有接到（沒接到網頁要立刻自己接手） */
/** 選中的物件由原生移動、縮放、旋轉完的結果（作品座標）：mode＝tap（沒動）／drag／pinch */
export type LiftEnd = { id: string; gen: number; mode: 'tap' | 'drag' | 'pinch' | 'corner' | 'side'; cx: number; cy: number; k: number; rot: number; /** 放手時的寬高 */ w: number; h: number };
/** 縮放途中：請照這個倍率重畫物件（k＝從這次縮放開始算，grown＝交回時標上的倍率） */
export type LiftRedraw = { id: string; k: number; grown: number; rot: number; stretch?: { cx: number; cy: number; w: number; h: number; sx: number; sy: number } };
let liftSetter: ((d: LiftEnd) => void) | null = null, liftRedrawer: ((d: LiftRedraw) => void) | null = null;
export function setLayerLiftSetter(fn: ((d: LiftEnd) => void) | null, redraw: ((d: LiftRedraw) => void) | null = null) { liftSetter = fn; liftRedrawer = redraw; }
let fitSetter: ((ok: boolean, why: string) => void) | null = null;
export function setLayerFitSetter(fn: ((ok: boolean, why: string) => void) | null) { fitSetter = fn; }
/* 12/21 第十八輪：創意拼圖的上層（圖案、文字、遮罩）由網頁顯示還是原生顯示，兩邊要在同一格換。
   主題色跟網頁畫面走同一次更新交給 App，原生一收到就切換（NativeCollageLayerPlugin 的 watchTheme）。#010203＝原生顯示、#000000＝網頁顯示 */
/* 12/29（使用者影片：切換比例時圖片出現兩張、照片從色塊後面超出來）：網頁自己畫整張的時候，原生那張照片還在底下跟著走，
   位置早晚差一格就從邊緣露出來（量到最多 41 像素）。#010204＝網頁這張已經是完整的一整張 → 原生用背景色把自己的照片蓋住。
   跟網頁畫面同一次送出，所以蓋上、掀開都不會差格 */
let themeNative = false, themeVeil = false;
export function overlayTheme(native: boolean) { themeNative = native; writeTheme(); }
function writeTheme() {
  const m = document.querySelector('meta[name="theme-color"]'); if (!m) return;
  const c = themeNative ? '#010203' : themeVeil ? '#010204' : '#000000'; if (m.getAttribute('content') !== c) m.setAttribute('content', c);
}
let pngWorker: Worker | null = null, pngBroken = false, pngSeq = 0;
const pngWaits = new Map<number, { ok: (b: Blob) => void; no: (e: unknown) => void }>();
/** 畫布轉 PNG 放到背景執行緒做（主執行緒只複製一次畫面），每次編輯停手後不會卡一下。做不到就丟錯，呼叫端退回 toBlob */
export async function canvasPngOffMain(cv: HTMLCanvasElement): Promise<Blob> {
  if (pngBroken || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') throw new Error('不支援');
  const colorSpace = (cv.getContext('2d') as CanvasRenderingContext2D | null)?.getContextAttributes?.()?.colorSpace ?? 'srgb';
  const bmp = await createImageBitmap(cv);
  if (!pngWorker) {
    pngWorker = new Worker(new URL('./canvasPng.worker.ts', import.meta.url), { type: 'module' });
    const fail = (e: unknown) => { pngBroken = true; pngWorker?.terminate(); pngWorker = null; for (const w of pngWaits.values()) w.no(e); pngWaits.clear(); };
    pngWorker.onerror = fail;
    pngWorker.onmessage = (e: MessageEvent<{ id: number; blob?: Blob; error?: string }>) => {
      const w = pngWaits.get(e.data.id); if (!w) return; pngWaits.delete(e.data.id);
      if (e.data.blob) w.ok(e.data.blob); else { pngBroken = true; w.no(new Error(e.data.error || '轉圖失敗')); }
    };
  }
  const id = ++pngSeq;
  return new Promise<Blob>((ok, no) => { pngWaits.set(id, { ok, no }); pngWorker!.postMessage({ id, bmp, colorSpace }, [bmp]); });
}
/** 畫布的原始像素（RGBA）：不壓縮，讀回放在背景執行緒，主執行緒只複製一次畫面 */
export async function canvasRawOffMain(cv: HTMLCanvasElement): Promise<Blob> {
  const w = cv.width, h = cv.height;
  try {
    if (rawBroken || typeof OffscreenCanvas === 'undefined') throw new Error('不支援');
    const bmp = await createImageBitmap(cv);
    rawWorker ||= new Worker(new URL('./canvasRaw.worker.ts', import.meta.url), { type: 'module' });
    const worker = rawWorker;
    return await new Promise<Blob>((ok, no) => {
      const id = ++pngSeq, done = () => { worker.removeEventListener('message', hear); worker.removeEventListener('error', fail); };
      const hear = (e: MessageEvent<{ id: number; blob?: Blob }>) => { if (e.data.id !== id) return; done(); if (e.data.blob) ok(e.data.blob); else no(new Error('讀不到')); };
      const fail = () => { done(); rawBroken = true; rawWorker = null; no(new Error('背景執行緒壞了')); };
      worker.addEventListener('message', hear); worker.addEventListener('error', fail); worker.postMessage({ id, bmp }, [bmp]);
    });
  } catch { return new Blob([cv.getContext('2d')!.getImageData(0, 0, w, h).data]); }
}
let rawWorker: Worker | null = null, rawBroken = false;
let camProvider: (() => LayerCam | null) | null = null;
/** CollageTool 登記：送原生時問現在的鏡頭（倍率、平移、舞台中心與大小、上限、能不能原生接手勢） */
export function setLayerCamProvider(fn: (() => LayerCam | null) | null) { camProvider = fn; }
interface LayerApi {
  show(): Promise<void>;
  /** series＝原生的特效引擎開得起來：「全部照片」的一般特效／漏光／噪點／暗角由原生直接算在拼好的整張上 */
  available(): Promise<{ available: boolean; anim?: boolean; colour?: boolean; slide?: boolean; morph?: boolean; series?: boolean }>;
  /** 12/13：跟網頁同一個系統時鐘做位移縮放動畫（m＝從「最後位置」到「起點」的變換，WebView 的 CSS 點；start＝開始時間，Unix 毫秒） */
  animate(o: { a: number; d: number; tx: number; ty: number; start: number; delay?: number; dur: number; x1: number; y1: number; x2: number; y2: number }): Promise<void>;
  update(o: { cells: LayerCell[]; generation: number; slide?: SlideMsg; maskedMargin?: number; backs?: Back[]; solid?: Fill; fills?: Fill[]; bleed?: Bleed; whole?: boolean; cubes?: { key: string; size: number; data?: string; own?: Record<string, unknown>; glob?: Record<string, unknown> }[];
    spatial?: SpatialMsg; spatialOff?: boolean; workspace?: { l: number; t: number; r: number; b: number }; view?: { l: number; t: number; r: number; b: number }; qaNoCube?: boolean; moving?: boolean; sync?: boolean; sentAt?: number; scene?: { l: number; t: number; w: number; h: number }; canvas?: { l: number; t: number; r: number; b: number }; cam?: LayerCam }): Promise<{ missing?: string[]; colourFail?: string[]; needWork?: boolean } | void>;
  hide(): Promise<void>;
  overlay?(o: { path: string; gen: number; l: number; t: number; w: number; h: number; k: number; tx: number; ty: number; cx: number; cy: number }): Promise<{ ok: boolean; busy?: boolean }>;
  overlayShow?(o: { on: boolean; seq: number }): Promise<void>;
  fitCancel?(): Promise<void>;
  morph?(o: MorphMsg): Promise<any>;
  lift?(o: Record<string, unknown>): Promise<{ ok: boolean; why?: string }>;
  liftGrab?(o: { id: string; gen: number; grip?: Grip }): Promise<{ ok: boolean }>;
  liftDrop?(): Promise<void>;
  syncLog?(): Promise<{ log: number[][]; lat?: number[][] }>;
  /** 專業測試專用：模擬記憶體警告（放掉原生解好的照片並重畫）；qaPurgeStat 拿之後上屏缺照片的格數與多久畫齊 */
  qaPurge?(o: { qa: string }): Promise<{ view: boolean }>;
  qaPurgeStat?(o: { end?: boolean }): Promise<{ missFrames: number; recoveredMs?: number }>;
  addListener(ev: 'drawn' | 'placed', cb: (d: { generation: number }) => void): Promise<{ remove(): void }>;
  addListener(ev: 'drawError', cb: (d: { generation: number; error: string }) => void): Promise<{ remove(): void }>;
  addListener(ev: 'cam', cb: (d: { k: number; tx: number; ty: number }) => void): Promise<{ remove(): void }>;
  addListener(ev: 'liftRedraw', cb: (d: LiftRedraw) => void): Promise<{ remove(): void }>;
  addListener(ev: 'lift', cb: (d: LiftEnd) => void): Promise<{ remove(): void }>;
  addListener(ev: 'fit', cb: (d: { ok: boolean; why: string }) => void): Promise<{ remove(): void }>;
  addListener(ev: 'slideBegin', cb: (d: { id: number; at?: number }) => void): Promise<{ remove(): void }>;
  addListener(ev: 'slideEnd', cb: (d: { id: number; why: string }) => void): Promise<{ remove(): void }>;
}
/** 進出動畫頁的過場：整張拼圖從 l/t/w/h 這個框（CSS 點）移到這一版的新位置，dur 毫秒，曲線同 cubic-bezier */
type SlideMsg = { id: number; now?: boolean; l: number; t: number; w: number; h: number; dur: number; x1: number; y1: number; x2: number; y2: number };
/** 都是 WebView 的 CSS 點 */
/** 單一畫面模式的底色塊／照片可以多畫的範圍（CSS 點） */
type Fill = { l: number; t: number; r: number; b: number; cr: number; cg: number; cb: number };
type Bleed = { l: number; t: number; r: number; b: number; fl: number; ft: number; fr: number; fb: number; pt: number; over?: boolean };
export type LayerCell = { part?: 0 | 1 | 2; gcube?: string; dim?: boolean; path: string; l: number; t: number; r: number; b: number; ix: number; iy: number; iw: number; ih: number; cube?: string; optics?: Record<string, number>; seam?: { g: number; ex: number; ey: number; ew: number; eh: number; el: number; et: number; er: number; eb: number } };
/** 挖透明那幾層原本的底色（CSS 點、sRGB 0～255），外層在前 */
type Back = { l: number; t: number; r: number; b: number; cr: number; cg: number; cb: number; ca: number };
/** 整體特效（P3 第四段）送給原生的：work＝工作複本的鍵；data 只在這個鍵第一次送；l/t/r/b＝整張拼圖在畫面上的範圍（CSS 點） */
type SpatialMsg = { work: string; fxKey: string; fx: Record<string, number>; l: number; t: number; r: number; b: number; w?: number; h?: number; data?: string; hybrid?: boolean; series?: boolean };
/** 呼叫端交來的整體特效：rect＝整張拼圖在主畫布上的範圍（主畫布像素，放大時會超出畫布）；working＝要的時候才做工作複本（長邊 ≤800、已套整體顏色、sRGB） */
/* series＝原生自己把照片拼好、在螢幕解析度上算這個特效（VHS、低保真、漏光、噪點、暗角…）：不用工作複本，網頁只交參數 */
export type LayerSpatial = { work: string; fx: Record<string, number>; rect: { l: number; t: number; r: number; b: number }; hybrid?: boolean; hybridWork?: string; series?: boolean;
  working: (hybrid: boolean) => { w: number; h: number; data: Uint8ClampedArray } | null };
/** 只換色表／特效參數時的「全部照片」設定：colour＝逐點顏色、spatial＝柔光類、series＝原生直接算在整張上的特效 */
export type LayerGlobal = { colour: PhotoFx | null; spatial: Record<string, number> | null; series?: Record<string, number> | null };
/** 主畫布像素座標（還沒換成畫面座標） */
type CanvasCell = { part?: 0 | 1 | 2; gcube?: string; dim?: boolean; gk?: string; src?: string; path: string; l: number; t: number; r: number; b: number; ix: number; iy: number; iw: number; ih: number; cube?: string; optics?: Record<string, number>; seam?: { g: number; ex: number; ey: number; ew: number; eh: number; el: number; et: number; er: number; eb: number } };

/* 單張照片的濾鏡＋調節（P3 第二段）：烤成 33³ 色表（跟網頁照片同一份 bakePhotoFxLut）交給原生，原生從原圖畫時套上。
   只接「逐點的顏色」：特效（柔光、模糊、暗角…）、構圖、還沒下載好的濾鏡照舊由網頁畫那一格 */
const CUBE_N = 33;
const cubes = new Map<string, { n: number; data: string }>();   // 鍵 → 大小＋base64（RGBA 位元組，紅色變化最快；原生依長度認格式）
/** 拖滑桿中先用 17 格的粗色表（算得快約 7 倍），放手那一格換回 33 格（12/7 實機：拖曝光每格做色表 10ms） */
let coarseCube = false;
const lutBakes = new Map<string, ReturnType<typeof bakePhotoFxLut>>();
/* 12/8：拖滑桿時色表交給背景執行緒烤（主執行緒一格省 10～21ms）。還沒烤好的那幾格先沿用這張照片上一格的色表，烤好再重畫 */
const PENDING = '\u0000pending';
const lutAsync = new Set<string>();
let asyncBroken = false;
(globalThis as any).__abaiCubeDbg = () => ({ async: lutAsync.size, want: lutWant.size, broken: asyncBroken, stale: diag.stale, cubeNull: diag.cubeNull, last: [...lastCube.entries()].map(([k, v]) => `${k.slice(-12)}=${(v ?? "-").slice(0, 40)}`) });   /* 測試用 */
let bakeRepaintFn: (() => void) | null = null, bakeRaf = 0;
/* 烤好的色表併到下一格畫面才重畫（同一格好幾張照片烤好只畫一次，不會一格畫兩次，原生 GPU 不加倍） */
const bakeRepaint = () => { if (bakeRaf) return; bakeRaf = requestAnimationFrame(() => { bakeRaf = 0; bakeRepaintFn?.(); }); };
const lastCube = new Map<string, string | undefined>();
/* 12/14 實機：拖調節時照片固定有一段 380～420ms 不跟（背景執行緒剛啟動／前面排著預熱工作時，烤好的都太舊）。
   保險：從「第一次要不到」算起超過 100ms 還沒有任何一張烤好，就在主執行緒直接烤現在這個值一次（一格多 10～20ms，換來照片不停住） */
let pendingSince = 0;
function putLut(k: string, v: ReturnType<typeof bakePhotoFxLut>) { lutBakes.delete(k); lutBakes.set(k, v); while (lutBakes.size > 16) lutBakes.delete(lutBakes.keys().next().value as string); }
function lutFor(fx: PhotoFx, N: number, allowAsync: boolean): ReturnType<typeof bakePhotoFxLut> | typeof PENDING {
  const k = JSON.stringify(fx) + '|' + N;
  if (lutBakes.has(k)) { const v = lutBakes.get(k)!; putLut(k, v); return v; }
  if (peekOnly) return PENDING;   // 退回找舊值時只看已經烤好的，不為過時的值再排烤
  if (allowAsync && !asyncBroken && N === 33) {
    /* 12/9 逐格錄影：拖滑桿每格都丟一個新值給背景，排隊越來越長，烤好時早就過時（放大後照片 0.4～1 秒不動）。
       改成「最新優先」：同時最多 2 個在烤，其餘只記住最新要的那幾個，舊的直接丟掉 */
    { const now = performance.now();
      if (!pendingSince) pendingSince = now;
      else if (now - pendingSince > 100) { diag.syncRescue++; pendingSince = 0; const r = bakePhotoFxLut(fx, N); putLut(k, r); return r; } }
    if (!lutAsync.has(k) && lutAsync.size >= 2) { lutWant.delete(k); lutWant.set(k, fx); while (lutWant.size > 4) lutWant.delete(lutWant.keys().next().value as string); return PENDING; }
    if (!lutAsync.has(k)) {
      lutWant.delete(k); lutAsync.add(k); const t0 = performance.now();
      void bakePhotoFxLutAsync(fx).then(r => {
        lutAsync.delete(k);
        if (!r) { asyncBroken = true; bakeRepaint(); return; }   // 背景執行緒用不了：之後都在主執行緒烤
        putLut(k, r); pendingSince = 0;   // 新烤好一張：重新計時
        (((globalThis as any).__sceneColourStats ||= { frames: 0, bakes: [] }).layerBakeAsync ||= []).push(performance.now() - t0);
        bakeRepaint(); startWanted();
      });
    }
    return PENDING;
  }
  const r = bakePhotoFxLut(fx, N); putLut(k, r); return r;
}
/* 還沒輪到的：只留最新的幾個，空出位子就先烤最新的那個 */
const lutWant = new Map<string, PhotoFx>();
function startWanted() {
  if (!lutWant.size || lutAsync.size >= 2) return;
  const ks = [...lutWant.keys()], k = ks[ks.length - 1], fx = lutWant.get(k)!; lutWant.clear();
  lutFor(fx, 33, true); void k;
}
export function setCoarseCube(on: boolean) { coarseCube = on; }
/** 原生能自己算顏色（App 回報 available().colour）；'abaiNativeColour'='0' 可關回網頁烤色表 */
let nativeColour = false;
/** 「全部照片」的特效能不能交給原生直接算在拼好的整張上。原生說開不起來、或真的畫失敗過 → 這次開 App 都改回網頁畫；
    測試開關 abaiNativeCollageSeries = '0' 可以關掉 */
let seriesBroken = false;
export const nativeSeriesOk = () => { if (seriesBroken) return false; try { return localStorage.getItem('abaiNativeCollageSeries') !== '0'; } catch { return true; } };
const nativeColourOn = () => { try { return localStorage.getItem('abaiNativeColour') !== '0'; } catch { return true; } };
const specFail = new Set<string>();
/** 只留逐點顏色的參數（鍵排序）：同一組調整同一個鍵 */
const colourOnly = (fx: PhotoFx) => { const o: Record<string, unknown> = {}; for (const k of Object.keys(fx).sort()) { const v = (fx as any)[k]; if (COLOUR_KEYS.has(k) && v !== undefined && v !== null) o[k] = v; } return o; };
const specKey = (own: PhotoFx | null, glob: PhotoFx | null) => 'n' + JSON.stringify([own ? colourOnly(own) : null, glob ? colourOnly(glob) : null]);
/** 參數鍵 → 送給原生的內容（鍵本身就是參數，不用另外存，不會被清掉） */
function specMsg(key: string): { own?: Record<string, unknown>; glob?: Record<string, unknown> } | null {
  if (!key.startsWith('n[')) return null;
  try { const [own, glob] = JSON.parse(key.slice(1)); return { ...(own ? { own } : {}), ...(glob ? { glob } : {}) }; } catch { return null; }
}
/** 整體那一層（第三段：只有逐點顏色時）。簡易拼圖的整體設定只套在照片上（邊框、底色不變），
 *  所以照片的色表＝「自己的色表」之後再接「整體色表」，合成一張交給原生 */
let globalFx: PhotoFx | null = null;
/** 三線性查表（RGBA8、紅色變化最快）：輸入 0～255 → 輸出 0～255 */
function lookup(tex: Uint8Array, n: number, r: number, g: number, b: number, out: number[]) {
  const f = (v: number) => Math.min(n - 1, Math.max(0, v / 255 * (n - 1)));
  const x = f(r), y = f(g), z = f(b), x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z);
  const x1 = Math.min(n - 1, x0 + 1), y1 = Math.min(n - 1, y0 + 1), z1 = Math.min(n - 1, z0 + 1), ax = x - x0, ay = y - y0, az = z - z0;
  for (let c = 0; c < 3; c++) {
    const at = (xx: number, yy: number, zz: number) => tex[((zz * n + yy) * n + xx) * 4 + c];
    const c00 = at(x0, y0, z0) * (1 - ax) + at(x1, y0, z0) * ax, c10 = at(x0, y1, z0) * (1 - ax) + at(x1, y1, z0) * ax;
    const c01 = at(x0, y0, z1) * (1 - ax) + at(x1, y0, z1) * ax, c11 = at(x0, y1, z1) * (1 - ax) + at(x1, y1, z1) * ax;
    out[c] = (c00 * (1 - ay) + c10 * ay) * (1 - az) + (c01 * (1 - ay) + c11 * ay) * az;
  }
}
const identityTex = (n: number) => {
  const t = new Uint8Array(n * n * n * 4);
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = ((z * n + y) * n + x) * 4; t[i] = Math.round(x / (n - 1) * 255); t[i + 1] = Math.round(y / (n - 1) * 255); t[i + 2] = Math.round(z / (n - 1) * 255); t[i + 3] = 255;
  }
  return t;
};
const COLOUR_KEYS = new Set(['lut', 'lutAmount', ...ADJUST_KEYS.map(([k]) => k as string)]);
const FX_PARAM_KEYS = new Set(FX_DEFS.flatMap(d => d.params.map(q => q.id)));   // 一般特效的細項（不含開關本身）
const FX_PARAM_KEYS_SKIP = true;
const OPTIC_KEYS = new Set(['soft', 'softThreshold', 'softRadius', 'softColor', 'fringeIntensity', 'fringeSize', 'fringeFeather', 'fringeHue', 'blur', 'leakOpacity', 'leakAngle', 'leakHue', 'colorNoise', 'vignette']);
/** 這幾個大於 0 才算真的開了；其餘（柔光範圍、漏光角度…）只是細項，沒開的時候有值也不影響畫面 */
const OPTIC_SWITCHES = new Set(['soft', 'fringeIntensity', 'blur', 'leakOpacity', 'colorNoise', 'vignette']);
/** 單張照片的特效交給原生（P3 第四段之二，開關同整體特效 abaiNativeCollageSpatial）：柔光／光暈／朦朧剛好一種＋逐點顏色。
 *  回傳 { colour（給色表）, optics（給原生算光暈層） }；接不了回 null */
export function splitPhotoOptics(fx: PhotoFx | undefined): { colour: PhotoFx; optics: Record<string, number> } | null {
  if (!fx) return null;
  if (!nativeOnFlag('abaiNativeCollageSpatial')) return null;
  /* 12/8 深夜：一般特效（fx 系列）也交給原生特效引擎 ABAIFx（跟網頁 glEffects 同一套著色器、實機逐 pass 比對過；
     著色器用「基準像素」，跟解析度無關，原生在螢幕需要的解析度算）。參數一起放在 optics 裡（鍵以 fx 開頭），
     所以「有單張特效就存檔走網頁、不進無縫、不走合成模式」那些規則照舊適用。低保真（fxLowfi）的色階圖原生從 App 裡的 public/native/lowfi-lut.png 載入（12/8 接上） */
  if (hasActiveFx(fx)) {
    const colour: Record<string, unknown> = {}, params: Record<string, number> = {};
    const fxKeys = new Set(FX_DEFS.flatMap(d => [d.id, ...d.params.map(q => q.id)]));
    for (const [k, v] of Object.entries(fx)) {
      if (fxKeys.has(k)) continue;
      /* 12/24 手機實測：點 VHS、低保真、暗角會連柔光範圍、漏光角度這些細項的預設值一起寫進設定，以前誤判成「混了好幾種特效」整組退回網頁畫 */
      if (OPTIC_KEYS.has(k) && !OPTIC_SWITCHES.has(k)) continue;
      if (COLOUR_KEYS.has(k) || !v) colour[k] = v; else return null;   // 柔光等光學特效＋一般特效一起：網頁畫
    }
    for (const d of FX_DEFS) {
      const on = Number((fx as any)[d.id]) || 0;
      if (on <= 0) continue;
      params[d.id] = on;
      for (const q of d.params) { const v = (fx as any)[q.id]; params[q.id] = typeof v === 'number' ? v : q.def; }
    }
    if (!Object.keys(params).length) return null;
    if (hasPhotoFx(colour as PhotoFx) && !supportsSceneColour(colour as PhotoFx)) return null;
    /* 發光類＋別的一般特效＋調色三樣都有（只有以前的草稿才可能，現在一次只能開一種）：順序是「光 → 調色 → 其他特效」要分三段算，交回網頁 */
    const on = FX_DEFS.filter(d => params[d.id] > 0).map(d => d.id), glow = on.filter(id => GLOW_FX_IDS.includes(id)).length;
    if (glow && glow < on.length && hasPhotoFx(colour as PhotoFx)) return null;
    return { colour: colour as PhotoFx, optics: params };
  }
  const colour: Record<string, unknown> = {}, optics: Record<string, number> = {};
  for (const [k, v] of Object.entries(fx)) {
    /* 12/14 實機試過：創意拼圖點「柔光」卡片會把所有一般特效的細項預設值（fxSpillRange…）一起寫進照片設定，這裡因此退回網頁。
       試著略過這些細項讓原生接手 → 拖曝光「按著時」部分照片變黑（放手才正常，平均差 56）→ 先撤回，維持網頁畫（較慢但畫面正確）。
       要接手得先修原生「單張柔光＋創意拼圖拖色表」那一段（見交接 12/14 下午）。
       12/14 晚找到原因並修好：原生換色表時光暈層的鍵跟著換，新的算好之前那一格直接不畫照片（變黑）→ 改成沿用同一種特效上一份光暈層，重新打開 */
    if (FX_PARAM_KEYS_SKIP && FX_PARAM_KEYS.has(k)) continue;
    if (OPTIC_KEYS.has(k)) { if (typeof v === 'number') optics[k] = v; }
    else if (COLOUR_KEYS.has(k) || !v) colour[k] = v;
    else return null;
  }
  /* 跟網頁拼圖的 GPU 特效路徑同一個規則（photoFx gpuSurface）：柔光／光暈／漏光／朦朧剛好一種，或只有噪點＋暗角。
     12/8 深夜：漏光、噪點、暗角也交給原生（三個公式都只看「照片裡的相對位置」，原生直接在螢幕解析度算，跟網頁一樣、更清楚） */
  const one = ['soft', 'fringeIntensity', 'leakOpacity', 'blur'].filter(k => (optics[k] ?? 0) > 0).length, simple = (optics.colorNoise ?? 0) > 0 || (optics.vignette ?? 0) > 0;
  if (!(one === 1 && !simple || one === 0 && simple)) return null;
  if (optics.leakOpacity) { optics.leakAngle ??= 45; optics.leakHue ??= 15; }
  if (hasPhotoFx(colour as PhotoFx) && !supportsSceneColour(colour as PhotoFx)) return null;
  return { colour: colour as PhotoFx, optics };
}
/* 12/9 使用者實測「滑桿順但照片不跟」（逐格錄影：放大後拖曝光，照片連續 660～1016ms 沒變）：
   拖動中每一格都是新的值 → 新的色表交給背景烤 → 還沒好就沿用「上一格送出的」色表。
   但背景烤好時滑桿已經到下一個值，又是還沒好 → 一直沿用最早那一張，整段拖完才更新。
   改成：還沒好時，用這張照片最近要過、而且已經烤好的那一個值（最接近手指的），不是一直卡在最早那張 */
/* 12/9 第二輪：拖「全部照片」時變的是整體設定，所以記下的要是「自己＋整體」一組，不然退回時用的永遠是現在的整體值、永遠還沒好 */
let peekOnly = false;
/** 12/10：算「只有照片自己」的色表時暫時不含整體 */
let noGlobal = false;
/** 這一格的整體色表（每格只算一次，全部照片共用；begin／只換色表開始時清掉） */
let frameG: { key: string | undefined } | null = null;
function globalCube(): string | null | undefined {
  if (frameG) return frameG.key;
  const P = '\u0001global', prev = lastCube.get(P), canWait = lastCube.has(P) && (prev === undefined || cubes.has(prev));
  let k = canWait ? cubeForPath(P, {} as PhotoFx, true) : cubeFor({} as PhotoFx, false);
  if (k === PENDING) { k = prev; diag.stale++; }
  if (k === null) return null;
  lastCube.set(P, k); frameG = { key: k }; return k;
}
/** 整體設定的顏色跟照片自己的分開送：原生整張自己畫時（單一畫面模式，含還在準備的時候）、整體有特效時、存檔時。
    照片自己的特效、顏色先算完，整體的最後套（跟網頁同一個順序）→ 照片自己有特效時也接得了 */
const globalApart = () => !!globalFx && hasPhotoFx(globalFx) && !!(exportSink || sink?.solo || sink?.want || sink?.spatial);
const ownOptics = (photo: RegionPhoto, apart: boolean) => !globalFx || apart ? splitPhotoOptics(photo.fx as PhotoFx) : null;
const OWN = '\u0002own';
const recentAsk = new Map<string, { fx: PhotoFx; g: PhotoFx | null; seq: number }[]>();
let askSeq = 0;
/** 每張照片現在顯示的色表是第幾次要求的（只准換成更晚要求的） */
const shownAsk = new Map<string, number>();
function cubeForPath(path: string, fx: PhotoFx, allowAsync: boolean): string | null | undefined | typeof PENDING {
  const seq = ++askSeq;
  const c = cubeFor(fx, allowAsync);
  if (c !== PENDING) { recentAsk.delete(path); shownAsk.set(path, seq); return c; }
  const list = recentAsk.get(path) ?? []; list.push({ fx, g: noGlobal ? null : globalFx, seq }); while (list.length > 8) list.shift(); recentAsk.set(path, list);
  for (let i = list.length - 2; i >= 0; i--) {
    peekOnly = true; let k: ReturnType<typeof cubeFor> | typeof PENDING;
    try { k = cubeFor(list[i].fx, true, list[i].g); } finally { peekOnly = false; }
    if (k !== PENDING && k !== null) {
      /* 12/10 實機抓到：退回找舊值時找到比「這張現在顯示的」還舊的（41→18、甚至沒色表＝原圖），畫面就在新舊之間來回跳。
         只准往前：比現在顯示的舊就不用，維持現在這張（回 PENDING＝沿用上一格） */
      /* 12/14 實機：以前用「顯示過的先後」判斷新舊 —— 滑桿來回拖時，回到以前顯示過的值會被當成「比現在舊」拒用（沿用舊色表 74 次、照片 450ms 不動）。
         改用「要求的先後」：比現在顯示的那張「更晚要求」的才換上 */
      const cur = shownAsk.get(path);
      if (cur !== undefined && list[i].seq < cur) { diag.staleBack++; return PENDING; }
      shownAsk.set(path, list[i].seq); list.splice(0, i); return k;
    }
  }
  diag.staleNone++; if (lutAsync.size >= 2) diag.staleBusy++;   // 12/14 實機：拖曝光沿用舊色表 96 次 → 分清是「找到的比現在舊」「一張都還沒烤好」「背景兩個都在忙」
  return PENDING;
}
function cubeFor(fx: PhotoFx, allowAsync = false, gFx: PhotoFx | null = noGlobal ? null : globalFx): string | null | undefined {
  const photoOn = !!fx && hasPhotoFx(fx), globalOn = !!gFx && hasPhotoFx(gFx);
  if (!photoOn && !globalOn) return undefined;                  // 沒有顏色調整：不用色表
  if (photoOn && !supportsSceneColour(fx)) return null;         // 有特效：網頁畫
  if (photoOn && fx.lut && !getLoadedLut(fx.lut)) return null;  // 濾鏡還沒好：網頁畫（好了會重畫）
  if (globalOn && gFx!.lut && !getLoadedLut(gFx!.lut)) return null;
  /* 12/14 架構改正第 1 項：原生自己算顏色。這裡只回「參數」當鍵（不在網頁烤、不排背景、不用沿用舊色表），
     原生收到時當場用同一套算法烤（ABAIColorCore.bake33，逐位元對過），跟這一版格子同一格生效。
     存檔（exportSink）照舊網頁烤好整顆送；原生烤不出來（濾鏡檔載不到）的鍵記在 specFail，改回網頁烤 */
  if (nativeColour && !exportSink && nativeColourOn()) {
    const key = specKey(photoOn ? fx : null, globalOn ? gFx : null);
    if (!specFail.has(key)) { diag.nativeColour++; return key; }
  }
  const N = coarseCube ? 17 : CUBE_N;
  const key = JSON.stringify(photoOn ? fx : null) + '|' + JSON.stringify(globalOn ? gFx : null) + (N === CUBE_N ? '' : '|' + N);
  if (cubes.has(key)) return key;
  const t0 = performance.now();
  /* 自己的、整體的色表各自算一次存起來（12/8：拖單張調節時整體沒變，每格重算 10ms 白做）；可以的話交給背景執行緒 */
  const ownL = photoOn ? lutFor(fx, N, allowAsync) : null;
  const globL = globalOn ? lutFor(gFx!, N, allowAsync) : null;
  if (ownL === PENDING || globL === PENDING) return PENDING;
  const own = ownL, glob = globL;
  let tex: Uint8Array;
  if (own && glob) {
    // 先自己的、再整體的：在每個格點上把自己的結果再查一次整體色表
    tex = new Uint8Array(own.tex.length); const o = [0, 0, 0];
    for (let i = 0; i < own.tex.length; i += 4) { lookup(glob.tex, glob.size, own.tex[i], own.tex[i + 1], own.tex[i + 2], o); tex[i] = Math.round(o[0]); tex[i + 1] = Math.round(o[1]); tex[i + 2] = Math.round(o[2]); tex[i + 3] = 255; }
  } else tex = (own || glob)?.tex ?? identityTex(N);
  const baked = { tex, size: N };
  /* 12/7：色表本來就是 0～255 整數，直接送 RGBA 位元組（原生換成浮點），比送 Float32 小四倍、結果完全一樣 */
  const bytes = baked.tex; let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  if (cubes.size > 24) cubes.delete(cubes.keys().next().value as string);
  cubes.set(key, { n: N, data: btoa(bin) });
  (((globalThis as any).__sceneColourStats ||= { frames: 0, bakes: [] }).layerBake ||= []).push(performance.now() - t0);
  return key;
}

export function nativeCollageLayerWanted(): boolean {
  if (fakeLayer()) return true;
  if (!isNative()) return false;
  /* 12/10：使用者同意打開親手試（整張拼圖原生畫）。'0' 可關回網頁畫法 */
  try { if (localStorage.getItem('abaiNativeCollage') === '0') return false; } catch { /* 無痕 */ }
  return true;
}

/** 開發模式的比對測試（tests/native-parity/scene/solo.cjs）：瀏覽器裡沒有原生層，塞一個假的進來，
    把網頁交出去的底色、照片位置照原生的順序拼起來，跟「網頁自己畫整張」逐像素比。正式版沒有這條 */
const fakeLayer = (): LayerApi | null => (import.meta.env?.DEV ? (globalThis as any).__abaiFakeLayer ?? null : null);

/** 畫照片格子時的接收者：paintPhotoRegion 對這張畫布畫照片前先問它，收下就只挖空 */
/** punch＝原生已經接手（挖空、不畫照片）；false＝原生還沒畫出第一格，照片網頁照畫，只記下格子先交給原生畫 */
type Sink = { spatial?: boolean; solo?: boolean; /** 打算整張由原生畫（原生還沒畫好第一格時網頁照畫，位置先交代清楚） */ want?: boolean; soloWeb?: boolean; canvas: HTMLCanvasElement; cells: CanvasCell[]; punch: boolean; web?: Map<string, string>; known?: CollagePositions; rect?: DOMRect;
  /** 現在畫的是哪一份照片：0＝中間那張、1＝墊在遮罩底下的、2＝四周包圍疊在遮罩上面的中間那張（網頁那層要挖空才看得到） */
  part?: 0 | 1 | 2; ground?: LayerGround | null; keep?: boolean };
let sink: Sink | null = null;
/** 12/21 第十九輪（創意拼圖也是整張一張圖）：單一畫面模式除了照片，原生還要畫的東西（主畫布像素）。
    fills＝底色塊（先畫的在前，跟網頁鋪的底色同一套：空格子、遮罩底下看到的就是它）；
    bleed＝中間那張照片往外多畫一點：f*＝圖片區、l/t/r/b＝可以多畫到哪裡、pt＝最多幾點。多畫的地方上面一定有網頁不透明的遮罩蓋著 ——
    遮罩邊在網頁的像素格、照片邊在螢幕的像素格，差不到一個像素時露出的是照片的延伸，不會是一條縫；
    拉佔比時網頁先動、原生慢一格也一樣。over＝中間那張疊在遮罩上面（四周包圍） */
type Box = { l: number; t: number; r: number; b: number };
export type LayerGround = { fills: (Box & { c: string })[]; bleed?: { frame: Box; limit: Box; pt: number; over?: boolean } | null };
/** 場景鋪底色的那一刻呼叫（只有單一畫面模式） */
(globalThis as { __abaiLayerGround?: unknown }).__abaiLayerGround = (c: HTMLCanvasElement, g: LayerGround) => { if (sink && sink.canvas === c) sink.ground = g; };
(globalThis as { __abaiLayerPart?: unknown }).__abaiLayerPart = (c: HTMLCanvasElement, part: 0 | 1 | 2) => { if (sink && sink.canvas === c) sink.part = part; };
/** 這一格場景貼的是「已經畫好的底」（拖貼圖、拉貼圖滑桿時）：照片沒重畫、也沒變，原生維持手上那份格子。
    以前這種格子送的是「0 張照片」，超過 0.3 秒原生就把照片清掉 */
(globalThis as { __abaiLayerKeep?: unknown }).__abaiLayerKeep = (c: HTMLCanvasElement) => { if (sink && sink.canvas === c) sink.keep = true; };
/** 這張畫布現在照片由誰畫（給「已經畫好的底」當鑰匙：畫法換了，舊的底就不能再貼） */
(globalThis as { __abaiLayerMode?: unknown }).__abaiLayerMode = (c: HTMLCanvasElement) => !sink || sink.canvas !== c ? '' : !sink.punch ? 'web' : sink.solo ? (sink.soloWeb ? 'soloWeb' : 'solo') : webMotion ? 'motion' : 'punch';
const rgbOf = (c: string): [number, number, number] => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim()); if (!m) return [26, 26, 26];
  const h = m[1].length === 3 ? m[1].replace(/./g, x => x + x) : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
/** 給專業測試看的狀態：收到幾格、幾格沒有原生路徑、挖空幾格、送幾次、原生畫好第幾版 */
const cubeSeen = new Set<string>();
const keyOrder = new Map<string, number>(), lastOrd = new Map<string, number>();
let frameStale = 0, frameFresh = 0;
/** 這一格色表是新算好的照片；上一次真的送出去的各照片色表；上一次全部照片一起換新的時間 */
const framePaths = new Set<string>(), sentCube = new Map<string, string | undefined>();
let lastSyncAt = 0;
const diag = { workAsk: 0, cubeBack: 0, cubeBackWhy: '', unsync: 0, cubeDistinct: 0, cells: 0, noPath: 0, punched: 0, sent: 0, gen: 0, drawn: -1, ready: false, cubeGlobal: 0, cubeOwn: 0, cubeNull: 0, optics: 0, global: '', spatial: '', errors: 0, lastError: '', hybrid: 0, plain: 0, waitNew: 0, waitMove: 0, waitWhy: '', solo: 0, hides: 0, hideWhy: '', notReady: 0, workSent: 0, workWhy: '', stale: 0, syncRescue: 0, staleBack: 0, staleNone: 0, staleBusy: 0, recolour: 0, recolourWeb: 0, spatialRect: '', nativeColour: 0, nativeColourFail: 0, waitMoveSkip: 0, missKeys: '', webMotion: 0, wmNoImg: 0, kept: 0 };
(globalThis as unknown as { __abaiLayerState?: typeof diag }).__abaiLayerState = diag;

const geoed = (photo: RegionPhoto) => {
  const geo = (photo as { geo?: GeoParams }).geo;
  return !!geo && !isGeoIdentity(geo);
};
/** 原生要畫的檔案：構圖過（旋轉、翻轉、梯形、裁切）就用網頁烤好的那張（CollageTool 烤完會寫成原生檔），不然用原圖 */
export function nativeCellPath(photo: RegionPhoto): string | undefined { return cellPath(photo); }
function cellPath(photo: RegionPhoto): string | undefined {
  if (geoed(photo)) return photo.src !== photo.origSrc ? nativePathOf(photo.src) : undefined;
  return nativePathOf(photo.origSrc || photo.src);
}

/** 12/8：做整體特效的工作複本時，照片格子挖空不畫（原生自己把照片合成進工作複本），網頁只出「照片以外」那一層 */
export function punchWorking(canvas: HTMLCanvasElement, fn: () => void): number {
  const keep = sink, mine: Sink = { canvas, cells: [], punch: true }; sink = mine;
  try { fn(); } finally { sink = keep; }
  return mine.cells.length;   // 挖了幾格（0＝照片不是畫在這張畫布上，合成模式不能用）
}

/** paintPhotoRegion 透過 globalThis.__abaiPhotoCellSink 呼叫：回傳 true＝已挖空，呼叫端不要畫照片 */
/** 照片在這張畫布上的位置記號（畫布寬＋格子＋照片擺放，四捨五入到像素）：原生畫過這個位置，網頁才挖洞 */
/** 網頁這一格因為「原生還沒畫過這個位置」自己畫了照片、在等原生的位置記號（原生畫好才需要叫網頁重畫） */
const waitingGeom = new Set<string>();
/** 12/13 測試：這次送原生是從哪條路徑來的（查捏合放手那一格照片變小） */
let sendWhy = '';
/* 12/9 晚：捏合／平移中，原生跟上新位置後不另外叫網頁重畫（那次重畫就是「捏合重畫 3 次」多出來的一次、會掉格）；
   網頁這段時間自己畫著照片（不會黑），手勢自然的下一次重畫（停 90ms／放手）就會挖洞交給原生 */
/* 12/20 手勢中由網頁一人畫照片（創意拼圖）：實機捏合時原生照片比網頁那層慢 2～3 版、最多差 223 點、閃黑。
   兩層靠傳話同步一定會慢一拍，所以動的時候改成同一層：網頁不挖洞、自己畫照片，跟框線、圖案、底色同一個畫面一起動；
   原生照樣收到每一格的位置、在底下跟著畫（網頁沒畫到的邊緣露出的是原生照片，不是黑）。
   放手後照舊：原生畫好新位置（drawn）才挖洞交回原生。整體特效／照片光學特效網頁畫太慢，不走這條；單一畫面模式另案 */
/** 切換排版時蓋住舊畫面、備好才換（ABAICollageMorph.swift）。四個數字的框＝[左, 上, 寬, 高]（畫面座標） */
type MorphMsg = { do: 'hold' | 'go' | 'drop' | 'stat'; after?: boolean; nodes?: unknown[]; sheet?: string; at?: number[][]; ms?: number; more?: number; curve?: readonly number[]; id?: number; stage?: number[]; rect?: number[]; whole?: boolean; reset?: boolean };
let morphOk = false, morphApi: Promise<LayerApi | null> | null = null;
/** 沒有原生（或舊版）回 null，呼叫端直接切換 */
export async function collageMorph(o: MorphMsg): Promise<any> {
  morphApi ??= nativePlugin<LayerApi>('NativeCollageLayer').then(async a => { morphOk = !!a && !!(await a.available().catch(() => null))?.morph; return morphOk ? a : null; }, () => null);
  const a = await morphApi; if (!a?.morph) return null;
  try { return await a.morph(o); } catch { return null; }
}
let webMotion = false;
/** 網頁最近一次重畫是不是自己畫了整張（一個洞都沒有）；畫之前記下計數，畫完比一次 */
let whole = false, wholeAt = { p: 0, n: 0, w: 0 };
/** 網頁剛畫完主畫面：want＝這段時間整張由網頁顯示 → 把底下的原生照片蓋住；有洞（照片還沒解好）就不蓋 */
export function veilNative(want: boolean) {
  if (diag.punched !== wholeAt.p || diag.wmNoImg !== wholeAt.n) whole = false; else if (diag.webMotion !== wholeAt.w) whole = true;
  wholeAt = { p: diag.punched, n: diag.wmNoImg, w: diag.webMotion };
  const on = want && webMotion && whole; if (on !== themeVeil) { themeVeil = on; writeTheme(); }
}
export function setWebMotion(on: boolean) { webMotion = on; (globalThis as any).__abaiWebMotionNow = on; if (!on) { whole = false; if (themeVeil) { themeVeil = false; writeTheme(); } } }   // 測試用：現在是不是同一層畫
export function isWebMotion() { return webMotion; }
const gestureNow = () => { try { return !!(globalThis as any).__abaiViewMoving?.(); } catch { return false; } };
const geomKey = (path: string, cw: number, v: number[]) => '#' + path + '|' + cw + '|' + v.map(x => Math.round(x * 2)).join(',');   // 螢幕座標，半點為單位
/** 畫布像素 → 相對位置（x 類 ÷ 寬、y 類 ÷ 高；順序 l,t,r,b,ix,iy,iw,ih） */
const relGeom = (v: number[], cw: number, ch: number) => v.map((x, i) => x / Math.max(1, i % 2 ? ch : cw));
export function takePhotoCell(ctx: CanvasRenderingContext2D, photo: RegionPhoto, crop: { sx: number; sy: number; sw: number; sh: number },
  dx: number, dy: number, dw: number, dh: number, clip?: number[], dim = false): boolean {
  if (exportSink) return dim ? false : takeExportCell(ctx, photo, crop, dx, dy, dw, dh, clip);
  if (!sink || sink.canvas !== ctx.canvas) return false;
  if (dim && !sink.solo) return false;   // 變暗的那張：只有單一畫面模式交給原生，其他照舊網頁畫
  const path = cellPath(photo);
  const m = ctx.getTransform();
  if (!path) diag.noPath++;
  if (!path || m.b || m.c || m.a <= 0 || m.d <= 0 || crop.sw <= 0 || crop.sh <= 0) return false;
  /* 照片自己有特效（柔光等一種）：交給原生。整體有顏色時要分開送才行（整體顏色在照片特效之後） */
  const splitG = globalApart(), op = ownOptics(photo, splitG);
  /* 這張照片上一格有畫過（色表還在）：這一格的色表可以交給背景執行緒烤，還沒好先沿用上一格的 */
  /* 12/10（拖「全部照片」時每張不同步）：單一畫面模式有整體顏色時，整體那張色表另外送（全部照片共用、每格只算一次），
     照片自己的色表只含自己的調整；原生依序套「自己的 → 整體的」 */
  let gcube: string | undefined;
  if (splitG) { const g = globalCube(); if (g === null) { diag.cubeNull++; return false; } gcube = g; }
  const ck = splitG ? path + OWN : path;
  const prev = lastCube.get(ck), canWait = lastCube.has(ck) && (prev === undefined || cubes.has(prev));
  noGlobal = splitG;
  let cube: ReturnType<typeof cubeForPath>;
  try { cube = canWait ? cubeForPath(ck, op ? op.colour : photo.fx as PhotoFx, true) : cubeFor(op ? op.colour : photo.fx as PhotoFx, false); } finally { noGlobal = false; }
  const stale = cube === PENDING;
  if (cube === PENDING) { cube = prev; diag.stale++; frameStale++; } else frameFresh++;
  /* 12/10：單一畫面模式網頁不畫照片 —— 濾鏡檔還在載入（色表 null）時先沿用上一次的，不交回網頁 */
  if (cube === null && sink.solo && lastCube.has(ck)) { cube = prev; diag.stale++; frameStale++; }
  /* 12/10 使用者回報「拖滑桿時畫面在原圖和修改後之間來回跳」：明明有調整（新的還沒算好），送出去的卻是原圖 */
  if (cube === undefined && stale && lastOrd.get(path) !== undefined && lastOrd.get(path)! >= 0) { diag.cubeBack++; if (diag.cubeBackWhy.length < 120) diag.cubeBackWhy += '原圖 '; }
  if (cube !== null) { lastOrd.set(path, cube === undefined ? -1 : (keyOrder.get(cube) ?? (keyOrder.set(cube, keyOrder.size), keyOrder.size - 1))); if (!stale) framePaths.add(path); }
  if (cube === null) { diag.cubeNull++; return false; }
  lastCube.set(ck, cube);
  if (cube) { cubeSeen.add(cube); diag.cubeDistinct = cubeSeen.size; }   // 測試：拖滑桿時送出的色表到底有沒有在變
  if (op) diag.optics++;
  if (cube) { if (globalFx && hasPhotoFx(globalFx)) diag.cubeGlobal++; else diag.cubeOwn++; }
  diag.global = globalFx ? JSON.stringify(globalFx).slice(0, 80) : '';
  const x = m.a * dx + m.e, y = m.d * dy + m.f, w = m.a * dw, h = m.d * dh;
  let l = scenePixelEdge(x), t = scenePixelEdge(y), r = scenePixelEdge(x + w), b = scenePixelEdge(y + h);
  /* 呼叫端另外有裁切（單張底圖：整張照片的位置可能超出圖片那一塊，網頁只畫在裁切範圍內）：原生也只畫這一塊 */
  if (clip && clip.length === 4) {
    l = Math.max(l, scenePixelEdge(m.a * clip[0] + m.e)); t = Math.max(t, scenePixelEdge(m.d * clip[1] + m.f));
    r = Math.min(r, scenePixelEdge(m.a * (clip[0] + clip[2]) + m.e)); b = Math.min(b, scenePixelEdge(m.d * (clip[1] + clip[3]) + m.f));
  }
  if (r <= l || b <= t) return sink.punch;
  const kx = w / crop.sw, ky = h / crop.sh;
  const cellIx = x - crop.sx * kx, cellIy = y - crop.sy * ky, cellIw = photo.width * kx, cellIh = photo.height * ky;
  /* 位置記號用「螢幕上的位置」（捏合放手後照新倍率重畫：畫布像素全變，但螢幕上照片沒動，不能當成位置變了） */
  /* 12/9 第二版：用「在畫布裡的相對位置」（÷畫布寬高）：畫布在螢幕上的位置要重畫後段才更新，拿來比會一直對不上 */
  /* 第三版：還是用螢幕位置（放大時畫布只畫看得到的那一塊，換倍率時相對位置本來就會變），
     但畫布在螢幕上的位置要在「開始畫照片這一刻」才量（這時畫布尺寸、位置都已經換好），容許 1 點誤差（CollagePositions.covers） */
  const R = (sink.rect ??= ctx.canvas.getBoundingClientRect()), sxk = R.width / Math.max(1, ctx.canvas.width), syk = R.height / Math.max(1, ctx.canvas.height);
  const gk = geomKey(path, 1, [R.left + l * sxk, R.top + t * syk, R.left + r * sxk, R.top + b * syk, R.left + cellIx * sxk, R.top + cellIy * syk, cellIw * sxk, cellIh * syk]);
  sink.cells.push({ gk, src: photo.origSrc || photo.src, path, l, t, r, b, ix: cellIx, iy: cellIy, iw: cellIw, ih: cellIh, cube: cube || undefined, ...(gcube ? { gcube } : {}), optics: op?.optics, ...(dim ? { dim: true } : {}), ...(sink.part ? { part: sink.part } : {}) });
  diag.cells++;
  if (!sink.punch) return false;
  if (sink.soloWeb) { diag.webMotion++; return false; }   // 單一畫面模式手勢中：網頁那層不透明、照片自己畫（見 begin）
  if (webMotion && !sink.solo && !sink.spatial && !op?.optics) { diag.webMotion++; return false; }
  /* 單一畫面模式：網頁那層是透明的（底色也沒畫），照片不用挖洞、不用等位置；只有原生還沒解好的新照片網頁先自己畫 */
  if (sink.solo) {
    if (sink.known && !sink.known.has(path)) { diag.waitNew++; return false; }
    diag.punched++;
    /* 四周包圍：中間那張疊在遮罩上面，網頁那層的遮罩已經畫好了 → 照片這一格挖空，才看得到底下的原生照片 */
    if (sink.part === 2) {
      /* 跟網頁自己把照片疊上去時同一條規則（見 utils/coveredPhoto）：照片自己的邊取整，
         超出圖片區的部分由呼叫端的裁切決定（邊緣的柔化才會一樣）；差不到幾個像素就補到圖片區的邊 */
      const near = (v: number, c: number) => Math.abs(v - c) <= 3 ? c : v;
      const px = scenePixelEdge(x), py = scenePixelEdge(y), pr = scenePixelEdge(x + w), pb = scenePixelEdge(y + h);
      const cl = clip ? scenePixelEdge(m.a * clip[0] + m.e) : px, ct = clip ? scenePixelEdge(m.d * clip[1] + m.f) : py;
      const cr = clip ? scenePixelEdge(m.a * (clip[0] + clip[2]) + m.e) : pr, cb = clip ? scenePixelEdge(m.d * (clip[1] + clip[3]) + m.f) : pb;
      punchRect(ctx, px > cl ? near(px, cl) : px, py > ct ? near(py, ct) : py, pr < cr ? near(pr, cr) : pr, pb < cb ? near(pb, cb) : pb);
    }
    return true;
  }
  /* 12/8 導入照片陸續出現：原生還沒真的畫出這張（剛導入、還在解碼）就先不挖，網頁照畫；原生畫好會再叫網頁重畫一次才挖 */
  if (sink.known && !sink.known.has(path)) { diag.waitNew++; return false; }
  /* 12/9 逐格存圖：網頁重畫時照片位置變了（手勢、版面改變），洞馬上移走、原生晚一格才畫到新位置 → 露出黑一格。
     這個位置原生還沒真的畫過：這一格網頁自己畫，原生畫好（回報 drawn）會叫網頁再重畫一次才挖 */
  /* 12/14 re77（創意拼圖＋整體柔光，捏合中途重畫一次卡 477ms）：原生還沒畫過這個新位置時網頁會自己畫照片，
     但有整體特效時網頁畫照片要連光暈一起算（幾百 ms）。捏合中原生每格都跟著鏡頭畫（移動中還往外多畫一圈），
     這張照片原生也畫過了 → 直接挖洞交給原生，不讓網頁算 */
  /* 12/15 re78／re79 同一項還是卡 453／470ms：照片「自己」帶柔光等特效（不是整體特效）時 sink.spatial 是空的，沒走上面那條 →
     網頁照樣自己連特效一起畫。照片自己有特效也一樣：捏合中原生已經畫過這張就直接交給原生 */
  const waiting = sink.known && !sink.known.covers(gk);
  if (waiting && (sink.spatial || !!op?.optics) && gestureNow()) { diag.waitMoveSkip++; }
  else if (waiting && sink.known) { diag.waitMove++; waitingGeom.add(gk); if (!diag.waitWhy) { const head = gk.slice(0, gk.lastIndexOf('|') + 1); diag.waitWhy = gk.slice(head.length) + ' vs ' + ([...sink.known].filter(k => k.startsWith(head)).slice(-2).map(k => k.slice(head.length)).join(' / ') || '（原生沒畫過這張）') + ' rect ' + [R.left, R.top, R.width, R.height].map(v => v.toFixed(1)).join(','); } return false; }
  diag.punched++;
  punchRect(ctx, l, t, r, b);
  return true;
}
/** 網頁那層挖空一塊（畫布像素） */
function punchRect(ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number) {
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000'; ctx.fillRect(l, t, r - l, b - t); ctx.restore();
}

/** 無縫（P4，12/7）：照片區開無縫時，collageScene 畫照片前先問這裡。收下＝整塊挖空，原生照網頁的無縫公式
    （每張照片在自己的範圍外擴一條融合帶、帶內權重 smoothstep 漸變，所有照片加權平均）從原圖畫。
    照片自己有特效（柔光等）或沒有原生路徑就不收，照舊網頁畫 */
let seamGroup = 0;
export type SeamInfo = { g: number; ex: number; ey: number; ew: number; eh: number; el: number; et: number; er: number; eb: number };
export function takeSeamRegion(ctx: CanvasRenderingContext2D, region: PhotoRegion, x: number, y: number, w: number, h: number, clip?: number[] | null): boolean {
  const ex = exportSink && exportSink.canvas === ctx.canvas ? exportSink : null;
  if (!ex && (!sink || sink.canvas !== ctx.canvas)) return false;
  const base = region.seamless ? seamlessPhotoBase(region) : null;
  if (!base || base.photos.length < 2 || base.photos.length > 9 || !(w > 0 && h > 0)) return false;
  const m = ctx.getTransform();
  if (m.b || m.c || m.a <= 0 || m.d <= 0) return false;
  const rects = regionRects(base, w, h), group = ++seamGroup, out: CanvasCell[] = [];
  /* 整體顏色分開送：原生先把照片融合好、最後才套整體顏色（跟網頁一樣） */
  const apart = globalApart(), gcube = apart ? cubeFor({} as PhotoFx) : undefined;
  let l = scenePixelEdge(m.a * x + m.e), t = scenePixelEdge(m.d * y + m.f), r = scenePixelEdge(m.a * (x + w) + m.e), b = scenePixelEdge(m.d * (y + h) + m.f);
  if (clip && clip.length === 4) {
    l = Math.max(l, scenePixelEdge(m.a * clip[0] + m.e)); t = Math.max(t, scenePixelEdge(m.d * clip[1] + m.f));
    r = Math.min(r, scenePixelEdge(m.a * (clip[0] + clip[2]) + m.e)); b = Math.min(b, scenePixelEdge(m.d * (clip[1] + clip[3]) + m.f));
  }
  for (let i = 0; i < base.photos.length; i++) {
    const photo = base.photos[i], path = cellPath(photo);
    const no = (why: string) => { if (ex && ex.refused.length < 8) ex.refused.push(why); return false; };
    if (!path || !photo.width || !photo.height) { diag.noPath++; return no('無縫：沒有原生路徑'); }
    /* 12/8：單張特效＋無縫也交給原生（預覽與存檔都先套照片特效、再加權進無縫，跟網頁一樣） */
    const op = ownOptics(photo, apart);
    noGlobal = apart;
    let cube: ReturnType<typeof cubeFor>;
    try { cube = cubeFor(op ? op.colour : photo.fx as PhotoFx); } finally { noGlobal = false; }
    if (cube === null || gcube === null) { diag.cubeNull++; return no('無縫：濾鏡還沒好'); }
    const g = seamGeometry(rects, i, w, h, base.seamlessAmount || 0);
    const c = seamImageTransform({ zoom: photo.zoom || 1, offsetX: photo.offsetX || 0, offsetY: photo.offsetY || 0, rotation: 0 }, photo.width, photo.height, g);
    const sw = c.scale * photo.width, sh = c.scale * photo.height, cx = x + c.cx + c.tx, cy = y + c.cy + c.ty;
    out.push({ src: photo.origSrc || photo.src, path, l, t, r, b, ix: m.a * (cx - sw / 2) + m.e, iy: m.d * (cy - sh / 2) + m.f, iw: m.a * sw, ih: m.d * sh, cube: cube || undefined, ...(gcube ? { gcube } : {}), ...(op ? { optics: op.optics } : {}),
      seam: { g: group, ex: m.a * (x + g.ex) + m.e, ey: m.d * (y + g.ey) + m.f, ew: m.a * g.ew, eh: m.d * g.eh, el: m.a * g.left, et: m.d * g.top, er: m.a * g.right, eb: m.d * g.bottom } });
  }
  if (ex) {
    if (r > l && b > t) {
      ex.cells.push(...out);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = '#000'; ctx.fillRect(l, t, r - l, b - t); ctx.restore();
    }
    return true;
  }
  if (!sink) return false;
  if (r <= l || b <= t) return sink.punch;
  if (sink.part) for (const c of out) c.part = sink.part;
  sink.cells.push(...out); diag.cells += out.length;
  if (!sink.punch) return false;
  if (sink.soloWeb) { diag.webMotion++; return false; }   // 網頁這一格自己畫整張（跟一般照片同一條規則）：無縫也自己畫，不挖洞
  if (sink.known && out.some(c => !sink!.known!.has(c.path))) { diag.waitNew++; return false; }
  diag.punched += out.length;
  if (sink.solo && sink.part === 2) {   // 四周包圍的中間那張：邊緣的柔化跟網頁畫無縫時一樣（兩層同樣的裁切，見 utils/creativeSeamless）
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); punchRect(ctx, l - 1, t - 1, r + 1, b + 1); ctx.restore();
  } else punchRect(ctx, l, t, r, b);
  return true;
}
(globalThis as { __abaiPhotoSeamSink?: typeof takeSeamRegion }).__abaiPhotoSeamSink = takeSeamRegion;

/* ── 存檔交給原生合成（12/7 總計畫 P5）────────────────────────────────────────
   分塊存檔時，每一塊照樣網頁畫（背景、邊框、貼圖、文字），照片格子挖成透明、記下「格子範圍＋整張照片的位置」（成品像素）；
   原生拼塊時從原圖直接畫照片（套同一份色表）、再把每一塊疊上去。網頁不用把照片補到成品解析度
   （3 張 4800 萬像素存 6048 見方：網頁要補到長邊 6144，近 2 秒讀回 143MB —— 閃退的那一段就不見了）。
   只要有一格網頁沒辦法交出去（沒有原生路徑、構圖過、有特效、畫在別張中間畫布上…），整次就不算，呼叫端改走原本的存法 */
/* cube＝照片自己的顏色、gcube＝「全部照片」的顏色（每一格都一樣）：跟預覽分開套的順序一樣，見 globalApart */
export type ExportCell = { path: string; l: number; t: number; r: number; b: number; ix: number; iy: number; iw: number; ih: number; cube?: string; gcube?: string; optics?: Record<string, number>; seam?: SeamInfo };
let exportSink: { canvas: HTMLCanvasElement; cells: ExportCell[]; refused: string[] } | null = null;
/** 開始收這一塊（canvas＝這一塊的畫布）。global＝整體設定（只有逐點顏色；照片色表接整體色表，跟預覽一樣只套照片） */
export function beginExportCells(canvas: HTMLCanvasElement, global: PhotoFx | null = null) { exportSink = { canvas, cells: [], refused: [] }; globalFx = global; coarseCube = false; }
/** 收完這一塊：格子（這一塊畫布的像素座標）＋網頁自己畫了的原因 */
export function endExportCells(): { cells: ExportCell[]; refused: string[] } {
  const s = exportSink; exportSink = null;
  return s ? { cells: s.cells, refused: s.refused } : { cells: [], refused: ['沒有開始收'] };
}
/** 色表本身（base64，Float32 RGBA 33³）：原生拼塊時要 */
export function exportCube(key: string): { key: string; size: number; data: string } | null {
  const c = cubes.get(key); return c ? { key, size: c.n, data: c.data } : null;
}
function takeExportCell(ctx: CanvasRenderingContext2D, photo: RegionPhoto, crop: { sx: number; sy: number; sw: number; sh: number },
  dx: number, dy: number, dw: number, dh: number, clip?: number[]): boolean {
  const s = exportSink!;
  const refuse = (why: string) => { if (s.refused.length < 8) s.refused.push(why); return false; };
  if (ctx.canvas !== s.canvas) return refuse('畫在中間畫布');
  const path = cellPath(photo);
  if (!path) return refuse(geoed(photo) ? '構圖過（烤好的圖還沒寫成原生檔）' : '沒有原生路徑');
  const m = ctx.getTransform();
  if (m.b || m.c || m.a <= 0 || m.d <= 0 || crop.sw <= 0 || crop.sh <= 0) return refuse('有旋轉或翻轉');
  if (ctx.globalAlpha !== 1 || ctx.globalCompositeOperation !== 'source-over' || (ctx.filter && ctx.filter !== 'none')) return refuse('有透明度或混合');
  /* 12/8 深夜：照片自己的特效（光學、漏光／噪點／暗角、一般特效）也交給原生合成（跟預覽同一套）；整體的顏色分開送，最後才套 */
  const { op, cube, gcube } = ownCube(photo, path);
  if (cube === null || gcube === null) return refuse('有特效或濾鏡還沒好');
  const x = m.a * dx + m.e, y = m.d * dy + m.f, w = m.a * dw, h = m.d * dh;
  /* 一般特效原生超過長邊 4096 分條算（12/8），上限 8192：成品裡這張照片比這更大就照舊網頁畫，清晰度不變 */
  if (op && Object.keys(op.optics).some(k => k.startsWith('fx')) && Math.max(photo.width * w / crop.sw, photo.height * h / crop.sh) > 8192) return refuse('特效照片在成品裡超過 8196');
  let l = scenePixelEdge(x), t = scenePixelEdge(y), r = scenePixelEdge(x + w), b = scenePixelEdge(y + h);
  if (clip && clip.length === 4) {
    l = Math.max(l, scenePixelEdge(m.a * clip[0] + m.e)); t = Math.max(t, scenePixelEdge(m.d * clip[1] + m.f));
    r = Math.min(r, scenePixelEdge(m.a * (clip[0] + clip[2]) + m.e)); b = Math.min(b, scenePixelEdge(m.d * (clip[1] + clip[3]) + m.f));
  }
  if (r <= l || b <= t) return true;
  const kx = w / crop.sw, ky = h / crop.sh;
  s.cells.push({ path, l, t, r, b, ix: x - crop.sx * kx, iy: y - crop.sy * ky, iw: photo.width * kx, ih: photo.height * ky, cube: cube || undefined, ...(gcube ? { gcube } : {}), ...(op ? { optics: op.optics } : {}) });
  /* 挖空：照目前的裁切（圓角等）挖，邊緣的半透明留給原生疊的時候混 */
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000'; ctx.fillRect(l, t, r - l, b - t); ctx.restore();
  return true;
}

// 上一個畫面關閉後才收到的事件不能命中新頁的版號。
let layerGeneration = 0;

/** 一個拼圖畫面一份 */
export class NativeCollageLayer {
  private api: LayerApi | null = null;
  private shown = false;
  private drawnGen = -1;
  /** 12/21：原生回報「照片已經在新位置」（高解析度可能還在解）的最新一版 */
  private placedGen = -1;
  /** 12/21：照片位置最後一次變動的那一版、那一版的位置 */
  private posGen = 0;
  private lastGeo = '';
  private gen = 0;
  private restore: (() => void) | null = null;
  private listeners: { remove(): void }[] = [];
  private session = 0;
  private resend = () => { if (this.shown && this.last) this.send(this.last.canvas, this.last.cells); };
  private repaintColour = () => {
    if (this.disposed || !this.shown) return;
    const q = this.lastRecolour;
    if (!q || !this.recolour(q.region, q.global)) this.onReady();
  };
  private starting: Promise<boolean> | null = null;
  private ready = false;
  /** 12/8：原生已經真的畫出來過的照片；每一版送出去的照片（版號 → 路徑），原生回報畫好時收進來 */
  private known = new CollagePositions();
  private genPaths = new Map<number, string[]>();
  disposed = false;

  constructor(private stage: () => HTMLElement | null, private onReady: () => void,
    private loadApi = (): Promise<LayerApi | null> => { const f = fakeLayer(); return f ? Promise.resolve(f) : nativePlugin<LayerApi>('NativeCollageLayer'); }) {}

  private start(): Promise<boolean> {
    return this.starting ??= (async () => {
      const api = await this.loadApi().catch(() => null);
      if (!api || this.disposed) return false;
      const retain = async (registration: Promise<{ remove(): void }>) => {
        const handle = await registration.catch(() => null);
        if (!handle) return false;
        if (this.disposed) { handle.remove(); return false; }
        this.listeners.push(handle);
        return true;
      };
      void api.available().then(r => { if (this.disposed) return; this.canAnim = !!r?.anim; this.slideOk = !!r?.slide; morphOk = !!r?.morph; nativeColour = !!r?.colour;
        if (!r?.series && !seriesBroken) { seriesBroken = true; if (this.spatial?.series) this.onReady(); } }).catch(() => {});
      /* 12/9 晚：原生照片已經畫在新位置（只是高解析度還在解）→ 先回報「位置到了」：只記位置記號，網頁在等的位置就能挖洞。
         以前要等高解析度也好了才回報「畫好」，放手那次重畫一定等不到，網頁自己多畫一次照片＋再重畫一次（捏合重畫 3 次的來源） */
      void retain(api.addListener('liftRedraw', d => { if (this.shown) liftRedrawer?.(d); }));
      void retain(api.addListener('lift', d => { if (this.shown) liftSetter?.(d); }));
      void retain(api.addListener('fit', d => { if (this.shown) fitSetter?.(!!d.ok, String(d.why || '')); }));
      void retain(api.addListener('cam', d => { if (!this.shown) return; const g = globalThis as any; g.__abaiNativeCamN = (g.__abaiNativeCamN || 0) + 1; camSetter?.(d.k, d.tx, d.ty); }));
      void retain(api.addListener('slideBegin', d => { if (d.id === this.slideId) { const f = this.slideBegun; this.slideBegun = null; f?.(d.at ? Date.now() - d.at : 0); } }));
      void retain(api.addListener('slideEnd', d => { if (d.id === this.slideId) this.slideWait?.(String(d.why || '')); }));
      const placed = retain(api.addListener('placed', d => {
        if (!this.shown || !this.genPaths.has(d.generation)) return;
        this.placedGen = Math.max(this.placedGen, d.generation);
        for (const [g, paths] of this.genPaths) if (g <= d.generation) for (const p of paths) if (p.startsWith('#')) this.known.add(p);
        if ((this.known.consumeCovered(waitingGeom, gestureNow()) || this.soloDue()) && this.ready && this.shown) this.onReady();
      }));
      const drawn = retain(api.addListener('drawn', d => {
        if (!this.shown || !this.genPaths.has(d.generation)) return;
        this.drawnGen = Math.max(this.drawnGen, d.generation); diag.drawn = this.drawnGen;
        let newPhoto = false;
        for (const [generation, paths] of this.genPaths) {
          if (generation > d.generation) continue;
          for (const path of paths) {
            if (this.known.has(path)) continue;
            this.known.add(path);
            if (!path.startsWith('#')) newPhoto = true;
          }
          this.genPaths.delete(generation);
        }
        // A geometry-only acknowledgement during pinch is already covered by
        // the web fallback. The final view commit repaints at full resolution.
        const geometryReady = this.known.consumeCovered(waitingGeom, gestureNow());
        if (waitingGeom.size > 200) waitingGeom.clear();
        /* 位置記號（# 開頭）會一直累積：太多就丟掉最舊的位置記號（照片路徑本身留著） */
        if (this.known.size > 600) { let n = this.known.size - 400; for (const k of this.known) { if (n <= 0) break; if (k.startsWith('#')) { this.known.delete(k); n--; } } }
        /* 新照片原生畫好了：重畫一次，網頁才挖空交給原生（之前網頁自己畫著，不會空一格） */
        if ((newPhoto || geometryReady || this.soloDue()) && this.ready && this.shown) this.onReady();
        /* 原生第一次真的畫出來了：網頁才開始挖空（重畫一次） */
        if (!this.ready && this.shown) { this.ready = true; diag.ready = true; this.onReady(); }
      }));
      /* 原生畫失敗（合成或 GPU 錯誤）：記下來給專業測試看（不算畫好） */
      void retain(api.addListener('drawError', d => { if (!this.shown || !this.genPaths.has(d.generation)) return; diag.errors++; diag.lastError = `第 ${d.generation} 版：${d.error}`;
        /* 整體特效那一趟失敗：畫面停在上一格（不會變黑），改回網頁畫 */
        if (String(d.error).startsWith('整體特效') && !seriesBroken) { seriesBroken = true; this.onReady(); } }));
      const [canDraw] = await Promise.all([drawn, placed]);
      if (this.disposed || !canDraw) return false;
      this.api = api;
      if (this.lastBeginEligible) this.onReady();
      return true;
    })();
  }

  /** 原生照片層現在正在畫面上（網頁的整體濾鏡快速路線要讓開：照片顏色由原生的色表負責） */
  get active() { return this.shown; }
  /** 第十四輪：網頁那層照 1 倍畫好的圖交給原生（手勢中原生疊在照片上一起縮放） */
  async sendOverlay(o: { path: string; gen: number; l: number; t: number; w: number; h: number; k: number; tx: number; ty: number; cx: number; cy: number }) {
    if (!this.api?.overlay || !this.shown) return false;
    try { return !!(await this.api.overlay(o)).ok; } catch { return false; }
  }
  private lastUpdate: Promise<unknown> | null = null;
  /** 12/22 實機（51c35fe9 創意拼圖捏合 0/10 接到）：上層圖交到原生時畫面是靜止的、位置沒變，track() 不會送 →
      原生手上的鏡頭一直寫著「沒有可用的上層圖」，每次捏合都不接。這裡不管位置有沒有變都把現在的鏡頭送一次，
      原生真的收下才回 true（網頁等到這時候才算「原生接得住」，兩邊的判斷不會不一樣） */
  async syncCam(): Promise<boolean> {
    if (!this.shown || !this.last || this.disposed || this.endPending || this.pendingAnim || this.pinned || performance.now() < this.animUntil) return false;
    const before = this.gen; sendWhy = 'cam'; this.send(this.last.canvas, this.last.cells);
    if (this.gen === before) return false;
    const generation = this.gen;
    if (this.showing) await this.showing; else await this.lastUpdate;
    return this.shown && !this.disposed && this.gen === generation;
  }
  /** 上層圖換成原生顯示／網頁顯示的保險（主要走主題色，見 NativeCollageLayerPlugin 的 watchTheme）。舊版原生沒有這個方法 → 回 false，網頁照舊自己顯示 */
  get canHoldOverlay() { return this.shown && !!this.api?.overlayShow; }
  overlayShow(on: boolean, seq: number) { try { void this.api?.overlayShow?.({ on, seq })?.catch?.(() => {}); } catch { /* 舊版沒有 */ } }
  /** 選中的物件自己一個圖層：把三層（或只有設定）交給原生 */
  get canLift() { return this.canHoldOverlay && !!this.api?.lift && !!this.api?.liftGrab; }
  async lift(o: Record<string, unknown>) { if (!this.api?.lift || !this.shown) return { ok: false, why: 'off' }; try { return await this.api.lift(o); } catch (e: any) { return { ok: false, why: String(e?.message ?? e) }; } }
  async liftGrab(id: string, gen: number, grip?: Grip) { try { return !!(await this.api?.liftGrab?.({ id, gen, ...(grip ? { grip } : null) }))?.ok; } catch { return false; } }
  /** 按著不動變成長按互換照片：原生放開這個物件，不跟著縮圖一起動 */
  liftDrop() { try { void this.api?.liftDrop?.()?.catch?.(() => {}); } catch { /* 舊版沒有 */ } }
  /** 這次兩指是在調選中的東西：原生如果已經開始縮放整張，立刻回到原樣 */
  fitCancel() { try { void this.api?.fitCancel?.()?.catch?.(() => {}); } catch { /* 舊版沒有 */ } }
  /** 12/14 re77（導入 4 張 4800 萬像素：讀取中收掉那一刻整片黑）：等原生真的把這些照片畫出來（或逾時）。
      原生照片層還沒開（第一格還沒送）也一起等；從頭到尾都沒開＝網頁自己畫，不用等 */
  async whenDrawn(paths: string[], ms: number): Promise<boolean> {
    const t0 = performance.now(), end = t0 + ms;
    while (performance.now() < end) {
      if (this.disposed) return false;
      /* 12/15 re80：4800 萬像素還在解碼時原生層 1.5 秒內還沒開，以前就當成「網頁自己畫」放行 → 讀取中收掉時照片整片黑。
         改成：只有這段時間裡正式畫過、而且確定不交給原生（begin eligible=false）才放行 */
      if (!this.shown && this.lastBeginAt > t0 && !this.lastBeginEligible) return false;
      /* 12/15 re90：「從點進去到畫面出現 0.8 秒」照片全黑 —— known 裡是之前畫過的同一批路徑，馬上放行。
         還要原生回報畫好的那一版 ≥ 現在送出的最新一版（這次的照片真的畫上去了） */
      if (this.shown && this.ready && paths.every(p => this.known.has(p)) && this.drawnGen >= this.gen && this.gen > 0) return true;
      await new Promise(r => setTimeout(r, 40));
    }
    return false;
  }

  /** 畫主畫面之前：開著且條件符合就收下照片格子 */
  private spatial: LayerSpatial | null = null;
  private sentWork = '';
  private spatialSent = false;
  /** 12/9 單一畫面模式（頂尖 App 的做法：整張拼圖只有一個原生畫面）：畫布底色＋照片全由原生畫，網頁那層透明、只畫選取框等介面。
      不再挖洞、不用等原生跟上位置（沒有兩層要對齊 → 不會閃黑、不會有縫）。solo＝呼叫端確認這張拼圖只有照片＋底色（沒有文字、貼圖、遮罩、圖案） */
  private solo = false;
  /** 12/22：第一次把「底色塊＋照片可以多畫的範圍」交給原生的那一版。原生畫到這一版，網頁那層才變透明 ——
      從別的模式換過來時（離開動畫頁、拿掉毛玻璃遮罩），原生早就在畫照片了，可是還沒有底色；網頁先透明的話會閃一格黑 */
  private groundGen = 0;
  private get groundDrawn() { return this.groundGen > 0 && Math.max(this.drawnGen, this.placedGen) >= this.groundGen; }
  /** 原生的底色剛畫好、網頁還沒換成透明：該重畫一次了 */
  private soloDue() { return this.solo && !this.lastSolo && this.groundDrawn; }
  /** 上一次正式畫是不是單一畫面模式（網頁沒鋪底色 → 原生要鋪） */
  private lastSolo = false;
  /** 上一次正式畫交來的底色塊、照片可以多畫的範圍（只有單一畫面模式有） */
  private lastGround: LayerGround | null = null;
  /** 現在這張拼圖是不是整張由原生畫（測試、縮放上限用） */
  get isSolo() { return this.shown && this.ready && this.lastSolo; }
  private lastBeginAt = 0;
  private lastBeginEligible = false;
  begin(canvas: HTMLCanvasElement, eligible: boolean, global: PhotoFx | null = null, spatial: LayerSpatial | null = null, solo = false) {
    if (this.disposed) return;
    this.lastBeginAt = performance.now(); this.lastBeginEligible = eligible;
    this.solo = eligible && solo;
    sink = null; frameStale = 0; frameFresh = 0; framePaths.clear(); frameG = null;
    bakeRepaintFn = this.onReady; this.lastRecolour = null;
    globalFx = global;
    this.spatial = eligible ? spatial : null;
    if (!eligible) { if (this.shown) { diag.hides++; diag.hideWhy = String((globalThis as any).__abaiLayerWhy || '').slice(0, 80); void this.hide(); } return; }
    if (!this.api) { void this.start(); return; }
    if (!this.ready) diag.notReady++;
    if (!this.solo) this.groundGen = 0;
    sink = { canvas, cells: [], punch: this.ready, known: this.known, solo: this.ready && this.solo && this.groundDrawn, want: this.solo, spatial: !!this.spatial };
    /* 12/21 第三輪（編輯裡的拼圖捏合，實機原生落後 1～3 版、最多差 478 點）：單一畫面模式手勢中也改同一層畫 ——
       原生照樣收單一畫面的每一格（底色、照片都在底下跟著畫），網頁那層這段時間不透明、底色和照片自己畫（跟手、沒有兩層要對齊）；
       放手等原生靜下來（CollageTool 的 settle）再把網頁那層清透明交回。呼叫端（CollageTool）只在照片都只有顏色調整、
       沒有整體特效時才在單一畫面模式打開 webMotion（光學特效網頁畫太慢） */
    sink.soloWeb = !!sink.solo && webMotion && !this.spatial && !(global && hasPhotoFx(global));
    if (sink.solo) diag.solo++;
  }

  private last: { canvas: HTMLCanvasElement; cells: CanvasCell[]; key: string; cw: number; ch: number; win?: string } | null = null;
  /** 已經送給原生的色表（原生收起來重開時清空） */
  private sentCubes = new Set<string>();
  /** 原生層剛顯示、第一則更新還沒送完：之後的更新照順序排在它後面 */
  private showing: Promise<unknown> | null = null;
  private raf = 0;
  private stillTimer = 0;
  private emptyTimer = 0;
  private pendingEmpty: HTMLCanvasElement | null = null;
  /* 12/16 真螢幕錄影（re96）：原生改成合成器跟手後，原生反而比網頁那層早 1～2 格（網頁 CSS 變形要等下一次排版送出才上屏）。
     手勢中改成：這一格量到的位置，下一格才送原生 —— 原生套用跟網頁真正上屏同一格。網頁卡住（長工作）時下一格也不會來，原生一起等 */
  private queued: { l: number; t: number; w: number; h: number; at: number } | null = null;
  private qRaf = 0;
  private queuedKey = '';
  private directSendAt = 0;
  private rectOverride: { left: number; top: number; width: number; height: number; right: number; bottom: number } | null = null;
  private queueMove(r: DOMRect) {
    const key = `${r.left},${r.top},${r.width},${r.height}`;
    if (key === this.queuedKey) return;
    this.queuedKey = key; this.queued = { l: r.left, t: r.top, w: r.width, h: r.height, at: performance.now() };
    const fire = () => {
      const q = this.queued;
      if (q && performance.now() - q.at < 8) { this.qRaf = requestAnimationFrame(fire); return; }   // 同一格量到的：等下一格
      this.qRaf = 0; this.queued = null;
      if (!q || !this.last || !this.shown) return;
      if (this.directSendAt > q.at) return;   // 這中間已經正式重畫送過更新的位置：舊的排隊位置丟掉（不然原生會跳回上一格的大小）
      this.rectOverride = { left: q.l, top: q.t, width: q.w, height: q.h, right: q.l + q.w, bottom: q.t + q.h };
      try { sendWhy = 'track'; this.send(this.last.canvas, this.last.cells, true); } finally { this.rectOverride = null; }
    };
    if (!this.qRaf) this.qRaf = requestAnimationFrame(fire);
  }
  /** 主畫布在螢幕上的位置（只用 CSS 移動、沒重畫時：捏合、平移）一變就重送，原生照片跟著走 */
  private endTok = 0;
  private endPending = false;
  private follow = () => {
    this.raf = 0;
    if (!this.shown || !this.last) return;
    if (performance.now() < this.animUntil || this.pinned) { this.raf = requestAnimationFrame(this.follow); return; }   // 原生自己在做過場動畫：不跟網頁量到的（變形中的）位置
    const r = this.last.canvas.getBoundingClientRect();
    const key = `${r.left},${r.top},${r.width},${r.height}`;
    if (key !== this.last.key && !this.endPending) { if (gestureNow() && DEFER_MOVE) this.queueMove(r); else { sendWhy = 'follow'; this.send(this.last.canvas, this.last.cells, true, r); } }
    this.raf = requestAnimationFrame(this.follow);
  };

  /** 12/21 實機（9f4aaba2 快速放大放手後第 183ms）：放手後網頁挖洞交回原生，原生卻還在收放手後陸續送的新位置，
      洞已經在網頁那層上屏、原生又換了一次位置 → 一格對不上。交回原生前先確認原生「靜下來了」：
      沒有延後一格要送的、沒有排隊的位置、最新送出的那一版原生已經畫在位置上 */
  quiet() {
    if (!this.shown) return true;
    return !this.endPending && !this.queued && !this.qRaf && Math.max(this.drawnGen, this.placedGen) >= this.posGen;
  }

  /** 12/8 捏合只動鏡頭：網頁那層用 CSS 縮放後馬上呼叫，原生照片同一格就跟上（不用等下一個 rAF 才發現位置變了） */
  track() {
    if (!this.shown || !this.last) return;
    if (performance.now() < this.animUntil || this.endPending || this.pinned) return;   // 整張重畫延後送的那一格：由那次送出帶新位置，不用舊格子配新位置
    const r = this.last.canvas.getBoundingClientRect();
    if (`${r.left},${r.top},${r.width},${r.height}` !== this.last.key) { if (gestureNow() && DEFER_MOVE) this.queueMove(r); else { sendWhy = 'track'; this.send(this.last.canvas, this.last.cells, true, r); } }
  }

  /** 畫完主畫面：把收下的格子換成畫面座標送給原生 */
  end(canvas: HTMLCanvasElement) {
    const s = sink; sink = null;
    if (!s || s.canvas !== canvas || !this.api) return;
    /* 場景這一格貼的是「已經畫好的底」（拖貼圖、拉貼圖滑桿）：照片沒重畫也沒變，原生維持手上那份 */
    if (s.keep && !s.cells.length && this.last?.cells.length && this.shown) {
      if (this.emptyTimer) { clearTimeout(this.emptyTimer); this.emptyTimer = 0; }
      this.pendingEmpty = null; diag.kept++; return;
    }
    this.lastWeb = s.web ?? null; this.paintGlobal = JSON.stringify(globalFx ?? null);
    /* 12/9 逐格存圖：手勢開始／結束那一次重畫沒經過照片格子（網頁也沒畫照片），卻送「0 張」→ 原生清空 → 整片黑一格。
       忽然變 0 張、網頁也沒自己畫任何照片時，原生先留著上一格；持續 300ms 都是 0 張才真的清空（刪光照片等） */
    if (!s.cells.length && !s.web?.size && this.last?.cells.length && this.shown) {
      if (!this.emptyTimer) this.emptyTimer = window.setTimeout(() => { this.emptyTimer = 0; if (this.pendingEmpty && this.shown) this.send(this.pendingEmpty, []); }, 300);
      this.pendingEmpty = canvas; return;
    }
    if (this.emptyTimer) { clearTimeout(this.emptyTimer); this.emptyTimer = 0; }
    this.pendingEmpty = null;
    const t0 = performance.now();
    this.lastSolo = !!s.solo; this.lastGround = s.want ? s.ground ?? null : null;
    /* 12/10 使用者回報「拖滑桿時每張照片變化不同步」：同一格裡有的照片新色表好了、有的還沒好 → 這一格先全部維持上一次送出的，
       全部好了再一起換。最多等 100ms（一直有照片還沒好時照常換，不讓畫面停住） */
    const now = performance.now();
    /* 「新的」只算這一格真的換了顏色的照片（拖單張時其他沒動的照片不算） */
    const moved = s.cells.filter(c => framePaths.has(c.path) && sentCube.has(c.path) && sentCube.get(c.path) !== c.cube);
    if (frameStale && moved.length && now - lastSyncAt < 100) { for (const c of moved) c.cube = sentCube.get(c.path); }
    else if (!frameStale) lastSyncAt = now;
    else if (moved.length) diag.unsync++;   // 等太久照常換：同一格新舊不同步
    for (const c of s.cells) sentCube.set(c.path, c.cube);
    /* 12/16 真錄影 re108：手勢中網頁「整張重畫」那格要多一格才上屏（鏡頭移動那格不用），原生立刻送就早一格（快速縮小時照片先縮回）→
       手勢中的整張重畫延後一格送原生；這中間又有更新的重畫就只送最新那次 */
    if (this.shown && gestureNow()) {
      const tok = ++this.endTok; this.endPending = true;
      requestAnimationFrame(() => { if (tok !== this.endTok) return; this.endPending = false; if (!this.shown) return; sendWhy = 'end'; this.send(canvas, s.cells); });
    } else { this.endTok++; this.endPending = false; sendWhy = 'end'; this.send(canvas, s.cells); }
    (((globalThis as any).__sceneColourStats ||= { frames: 0, bakes: [] }).layerSend ||= []).push(performance.now() - t0);
  }

  /** moving：畫面正在移動（捏合、平移、跟著版面位置變）→ 原生每張照片往外多畫一圈，蓋住「網頁的洞先動、原生晚一格」露出的黑 */
  private send(canvas: HTMLCanvasElement, canvasCells: CanvasCell[], moving = false, measured?: DOMRect) {
    if (!this.api || this.disposed) return;
    if (this.pinned) return;   // 釘在起點、網頁正在播收尾：原生停在原本那張，等一下整張一起移（中途送會換成別的位置）
    (globalThis as any).__abaiLayerResend = this.resend;
    /* 12/13 實機：捏合放手時畫布換解析度（寬高變了）、新的格子還沒畫出來，這時用舊格子（舊解析度的像素座標）配新寬高重送，
       原生那一格照片變小、下一格才回來 → 看起來「彈一下、被裁切」。舊格子只能配它當時的畫布大小，等正式重畫送新格子 */
    /* 12/13 晚：以前這裡直接不送 → 進動畫頁時畫布換解析度、過場中場景不重畫，原生整段卡在終點、網頁還在半路（放大錄格：上緣露出一條照片）。
       改成：舊格子照「它當時的畫布大小」換算到現在的框（照片在框裡的比例位置不變），位置照樣每格跟上 */
    const reuse = !!(this.last && canvasCells === this.last.cells);
    /* 12/14 實機逐格（快速縮小 208～236ms：網頁已回 1 倍、照片還是放大的樣子）：放大後網頁畫布只畫看得到的那一塊
       （position:absolute＋百分比位置）。縮小時畫布換了「畫哪一塊」，舊格子是舊那一塊的座標，照比例套到新框上就整個錯位放大。
       只有畫的範圍沒變（只是 CSS 變形，例如進動畫頁過場）才能沿用舊格子；範圍變了就等正式重畫送新格子 */
    const cs = canvas.style, win = cs.position === 'absolute' ? `${cs.left},${cs.top},${cs.width},${cs.height}` : 'full';
    if (reuse && this.last!.win !== undefined && win !== this.last!.win) { const g = globalThis as any; if (g.__abaiSendLog) g.__abaiSendLog.push(`${Math.round(performance.now())}${sendWhy || '?'}略`); return; }
    const CW = reuse ? this.last!.cw : canvas.width, CH = reuse ? this.last!.ch : canvas.height;
    if (!this.rectOverride) { this.directSendAt = performance.now(); this.queuedKey = ''; }
    const rect = this.rectOverride ?? measured ?? (this.animRect && performance.now() < this.animUntil ? this.animRect : canvas.getBoundingClientRect());
    const nkey =`${rect.left},${rect.top},${rect.width},${rect.height}`;
    /* 12/16 真錄影 re102：放大後網頁畫布只畫看得到的一塊（百分比定位）。原生合成器要照「整張拼圖」的位置算位移，
       不然放手重畫換了那一塊的範圍（場景沒動）原生會以為動了、照片縮一圈一格 → 從百分比反推整張拼圖的範圍一起送 */
    let scene = { l: rect.left, t: rect.top, w: rect.width, h: rect.height };
    if (cs.position === 'absolute') { const pc = (v: string) => (v.endsWith('%') ? parseFloat(v) / 100 : NaN), fw = pc(cs.width), fh = pc(cs.height), fl = pc(cs.left), ft = pc(cs.top);
      if (fw > 0 && fh > 0 && Number.isFinite(fl) && Number.isFinite(ft)) { const W = rect.width / fw, H = rect.height / fh; scene = { l: rect.left - W * fl, t: rect.top - H * ft, w: W, h: H }; } }
    /* 12/9：捏合第一格是網頁整張重畫（不是 CSS 移動），位置也變了，一樣要補邊（逐格錄影：第一格閃黑 22 塊）。
       位置一變就當「移動中」，停 200ms 沒再動才收掉補邊 */
    if (this.last && this.last.key !== nkey) moving = true;
    if (moving) {
      if (this.stillTimer) clearTimeout(this.stillTimer);
      this.stillTimer = window.setTimeout(() => { this.stillTimer = 0; if (this.last && this.shown && !this.pinned) { sendWhy = 'still'; this.send(this.last.canvas, this.last.cells); } }, 200);
    }
    this.last = { canvas, cells: canvasCells, key: nkey, cw: CW, ch: CH, win: reuse ? this.last!.win : win };
    /* 12/13：預覽畫布尺寸一變（工具列伸縮、版面改變）同一格就跟上：ResizeObserver 在排版後、畫面送出前呼叫，
       以前靠下一個 rAF 才發現 → 原生照片慢一格、跟網頁那層（遮罩、圖案）不同步 */
    if (this.roFor !== canvas && typeof ResizeObserver !== 'undefined') {
      this.ro?.disconnect(); this.roFor = canvas;
      this.ro = new ResizeObserver(() => this.track()); this.ro.observe(canvas);
    }
    const kx = rect.width / Math.max(1, CW), ky = rect.height / Math.max(1, CH);
    const cells: LayerCell[] = canvasCells.map(c => ({
      path: c.path, l: rect.left + c.l * kx, t: rect.top + c.t * ky, r: rect.left + c.r * kx, b: rect.top + c.b * ky,
      ix: rect.left + c.ix * kx, iy: rect.top + c.iy * ky, iw: c.iw * kx, ih: c.ih * ky, cube: c.cube, ...(c.gcube ? { gcube: c.gcube } : {}), optics: c.optics, ...(c.dim ? { dim: true } : {}), ...(c.part ? { part: c.part } : {}),
      seam: c.seam && { g: c.seam.g, ex: rect.left + c.seam.ex * kx, ey: rect.top + c.seam.ey * ky, ew: c.seam.ew * kx, eh: c.seam.eh * ky, el: c.seam.el * kx, et: c.seam.et * ky, er: c.seam.er * kx, eb: c.seam.eb * ky },
    }));
    /* 原生還沒拿到的色表一起送（同一個色表只送一次） */
    const newCubes = [...new Set(cells.flatMap(c => [c.cube, c.gcube]).filter((k): k is string => !!k && !this.sentCubes.has(k)))]
      .map(key => { const sp = specMsg(key); return sp ? { key, size: CUBE_N, ...sp } : { key, size: cubes.get(key)?.n ?? CUBE_N, data: cubes.get(key)?.data || '' }; })
      .filter(c => ('data' in c ? !!c.data : true));
    for (const c of newCubes) this.sentCubes.add(c.key);
    { const fl = (globalThis as any).__abaiFilmLog; if (fl) fl.push({ t: performance.now(), sig: cells.map(c => c.cube ?? (c.optics ? 'o' : '-')).join(','), ev: (moving ? 'mv' : 'st') + cells.length }); }   // 逐格錄影測試用：每次送原生的時間與各格色表
    /* 整體特效：整張拼圖的範圍換成畫面座標；工作複本只在內容（或整體顏色）變了才做、才送 */
    let spatial: SpatialMsg | undefined, spatialOff: boolean | undefined;
    const sp = this.spatial;
    if (sp?.series) {
      spatial = { work: 'series', fxKey: JSON.stringify(sp.fx), fx: sp.fx, series: true, l: rect.left + sp.rect.l * kx, t: rect.top + sp.rect.t * ky, r: rect.left + sp.rect.r * kx, b: rect.top + sp.rect.b * ky };
      this.sentWork = '';   // 之後換回柔光類：工作複本要重送
      this.spatialSent = true; diag.spatial = 'series:' + spatial.fxKey.slice(0, 60);
      diag.spatialRect = [spatial.l, spatial.t, spatial.r, spatial.b].map(v => v.toFixed(1)).join(',') + ' s';
    } else if (sp) {
      /* 12/8 合成模式：網頁的工作複本只有照片以外那一層（照片挖空），照片由原生自己合成進去 ——
         拖照片調節時網頁這層不變、不用每格重做再傳（實機每格「送原生」70～100ms）。無縫、照片自己有特效的格子不用這個模式 */
      const hybrid = !!sp.hybrid && !!sp.hybridWork && canvasCells.length > 0 && canvasCells.every(c => !c.seam && !c.optics);
      spatial = { work: hybrid ? sp.hybridWork + '|h' : sp.work, fxKey: JSON.stringify(sp.fx), fx: sp.fx, l: rect.left + sp.rect.l * kx, t: rect.top + sp.rect.t * ky, r: rect.left + sp.rect.r * kx, b: rect.top + sp.rect.b * ky, ...(hybrid ? { hybrid: true } : {}) };
      if (hybrid) diag.hybrid++; else { diag.plain++; diag.workWhy = !sp.hybrid ? '關閉' : !sp.hybridWork ? '沒有鍵' : !canvasCells.length ? '沒有格子' : '有無縫或照片特效'; }
      if (spatial.work !== this.sentWork) {
        diag.workSent++;
        const w = sp.working(hybrid);
        if (w) {
          const bytes = new Uint8Array(w.data.buffer, w.data.byteOffset, w.data.byteLength); let bin = '';
          for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          Object.assign(spatial, { w: w.w, h: w.h, data: btoa(bin) });
          this.sentWork = spatial.work;
        }
      }
      this.spatialSent = true; diag.spatial = sp.work.length + ':' + spatial.fxKey.slice(0, 60);
      diag.spatialRect = [spatial.l, spatial.t, spatial.r, spatial.b].map(v => v.toFixed(1)).join(',') + (hybrid ? ' h' : '');
    } else if (this.spatialSent) { spatialOff = true; this.spatialSent = false; diag.spatial = ''; }
    /* 預覽框（12/7 放大時頂端露出預覽）：拼圖畫面本身與外層會裁切的容器交集，原生照片只畫在這裡面 */
    /* 12/10 使用者回報「從放很大縮小時畫面被裁切」：放大時網頁畫布只畫看得到的那一塊，縮小（CSS 鏡頭）時那塊跟著變小，
       原生的可畫範圍從它開始算 → 照片被裁掉。單一畫面模式由拼圖畫面框（stage）決定範圍，不受網頁畫布大小限制 */
    /* 12/14 使用者回報「創意拼圖放大縮小很奇怪」，實機逐格（creativePinchFilm 縮小一點 234～312ms）：有貼圖（不是單一畫面）時
       照片被裁在網頁畫布那塊（放大時只畫看得到的部分），縮小中畫布跟著變小 → 四周一圈黑，放手才補滿。
       照片的位置本來就是整張拼圖的畫面座標，跟網頁畫布大小無關 → 一律只用拼圖畫面框（stage）裁 */
    const stage = this.stage(), hasStage = !!stage;
    // Permit a small extension only behind the web frame's opaque rim.
    // The clipping ancestors (including the toolbar boundary) remain unchanged.
    // Keep the resting frame ready for the first scale step, before Metal catches up.
    // A solo photo already has a native clip. A second, independently
    // composited CSS rim can replay the previous scale for one frame.
    /* 12/21 第十九輪：創意拼圖（masked）整張由原生畫時也一樣，不要網頁另外畫一圈黑邊 */
    /* 12/22：動畫頁、過場中也一樣（那時沒有 data-collage-edge）：整張拼圖自己的範圍跟外面會裁切的容器分開送，過場時才不會被裁在終點的框裡 */
    const nativeEdge = this.lastSolo && !!stage
      && !this.pendingAnim && performance.now() >= this.animUntil;
    let frameBounds: DOMRect | undefined;
    const maskedMargin = !this.lastSolo && stage?.dataset.collageEdge === 'masked'
      && stage.hasAttribute('data-abai-punch') && !this.pendingAnim && performance.now() >= this.animUntil ? 28 : 0;
    let vl = this.lastSolo || hasStage ? -Infinity : rect.left, vt = this.lastSolo || hasStage ? -Infinity : rect.top, vr = this.lastSolo || hasStage ? Infinity : rect.right, vb = this.lastSolo || hasStage ? Infinity : rect.bottom;
    for (let n: HTMLElement | null = stage ?? canvas.parentElement; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (n === stage || cs.overflow !== 'visible' || cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
        const q = n.getBoundingClientRect();
        // Retain the stationary ancestor clip separately from the moving frame.
        if (nativeEdge && n === stage) { frameBounds = q; continue; }
        const margin = n === stage ? maskedMargin : 0;
        vl = Math.max(vl, q.left - margin); vt = Math.max(vt, q.top - margin);
        vr = Math.min(vr, q.right + margin); vb = Math.min(vb, q.bottom + margin);
      }
    }
    /* 12/14 實機逐格（快速縮小 135ms）：網頁那層已縮回去、原生照片慢一格還是放大的，照片溢出到拼圖外框外、蓋住黑邊。
       捏合／滾輪縮放中再跟「拼圖外框現在的位置（含鏡頭縮放）」取交集：慢一格也不會畫到拼圖外面。只在畫面縮放中套用（動畫過場不受影響） */
    if (!maskedMargin && hasStage && !this.lastSolo && performance.now() >= this.animUntil && !this.pendingAnim) {   // 放手那一格原生也可能還慢一格 → 不只捏合中，動畫過場以外都裁
      const fr = canvas.parentElement?.getBoundingClientRect();
      if (fr && fr.width > 0 && fr.height > 0) { vl = Math.max(vl, fr.left); vt = Math.max(vt, fr.top); vr = Math.min(vr, fr.right); vb = Math.min(vb, fr.bottom); }
    }
    vl = Math.max(vl, 0); vt = Math.max(vt, 0); vr = Math.min(vr, window.innerWidth); vb = Math.min(vb, window.innerHeight);
    const workspace = frameBounds && vr > vl && vb > vt ? { l: vl, t: vt, r: vr, b: vb } : undefined;
    if (frameBounds) {
      vl = Math.max(vl, frameBounds.left); vt = Math.max(vt, frameBounds.top);
      vr = Math.min(vr, frameBounds.right); vb = Math.min(vb, frameBounds.bottom);
    }
    if (stage && stage.hasAttribute('data-native-collage-edge') !== !!workspace)
      stage.toggleAttribute('data-native-collage-edge', !!workspace);
    const view = vr > vl && vb > vt ? { l: vl, t: vt, r: vr, b: vb } : { l: 0, t: 0, r: 0, b: 0 };
    (globalThis as any).__abaiLayerView = view;   // 測試用：原生可畫範圍
    { const g = globalThis as any; g.__abaiSendN = (g.__abaiSendN || 0) + 1;   // 12/14 測試用：送給原生幾次＋時間線（何時、為什麼、框多寬、是不是沿用舊格子）
      if (g.__abaiSendLog) g.__abaiSendLog.push(`${Math.round(performance.now())}${sendWhy || '?'}${reuse ? '舊' : '新'}${Math.round(rect.width)}`); }
    if (cells.length) { const g = globalThis as any; g.__abaiLayerBox = { l: Math.min(...cells.map(c => c.l)), t: Math.min(...cells.map(c => c.t)), r: Math.max(...cells.map(c => c.r)), b: Math.max(...cells.map(c => c.b)), at: performance.now(), why: `${sendWhy || '?'} 畫布${canvas.width}×${canvas.height} 框${Math.round(rect.left)},${Math.round(rect.top)},${Math.round(rect.width)}×${Math.round(rect.height)} 捏${(globalThis as any).__abaiPinching?.() ? 1 : 0}` }; sendWhy = ''; (g.__abaiLayerBoxLog as unknown[] | undefined)?.push(g.__abaiLayerBox); }   // 測試用：照片在螢幕上的範圍
    const api = this.api, generation = ++layerGeneration;
    this.gen = generation; diag.sent++; diag.gen = generation;
    if (this.lastGround && !this.groundGen) this.groundGen = generation;
    /* 12/21：照片位置真的變了的那一版（只換色表、移動中多畫一圈這類重送不算）：交回原生前只要原生畫到這一版的位置 */
    { const geo = cells.map(c => `${c.path}|${[c.l, c.t, c.r, c.b, c.ix, c.iy, c.iw, c.ih].map(v => Math.round(v * 2)).join(',')}`).join(';');
      if (geo !== this.lastGeo) { this.lastGeo = geo; this.posGen = generation; } }
    if (moving && SYNC_AUDIT) noteSyncSend(api, generation, rect);
    /* 原生這一版畫的位置（螢幕座標，跟 takePhotoCell 同一個算法）：捏合只動鏡頭時也會更新，放手正式重畫就不會被當成新位置 */
    this.genPaths.set(generation, [...new Set([...canvasCells.map(c => c.path), ...cells.map(c => geomKey(c.path, 1, [c.l, c.t, c.r, c.b, c.ix, c.iy, c.iw, c.ih]))])]);
    if (this.genPaths.size > 64) this.genPaths.delete(this.genPaths.keys().next().value!);
    const session = this.session;
    const current = () => this.shown && !this.disposed && this.session === session;
    const payload = {
      cells, generation, cubes: newCubes, spatial, spatialOff, view, workspace, maskedMargin, moving: moving && !this.lastSolo,
      canvas: { l: rect.left, t: rect.top, r: rect.right, b: rect.bottom }, scene,
      ...(() => { let c: LayerCam | null = null; try { c = camProvider?.() ?? null; } catch { c = null; }
        /* 過場動畫中、或量的是代用框（不是畫布真正的位置）：不算靜止，原生不拿來校正 */
        return c ? { cam: { ...c, rest: c.rest && !this.rectOverride && !(this.animRect && performance.now() < this.animUntil) } } : {}; })(),
      ...(this.lastSolo ? { solid: { l: rect.left, t: rect.top, r: rect.right, b: rect.bottom, cr: 10, cg: 10, cb: 10 } } : {}),
      ...(this.lastGround ? this.groundMsg(this.lastGround, rect, kx, ky) : {}),
      /* 網頁這一版送的是整張拼圖的每一格（不是只畫看得到的那一塊）：放大中換照片、加照片，原生也可以整份換上 */
      ...(win === 'full' ? { whole: true } : {}),
    };
    const update = async (extra: Partial<Parameters<LayerApi['update']>[0]>) => {
      if (!current()) return;
      const result = await api.update({ ...payload, ...extra,
        ...(moving && SYNC_AUDIT ? { sync: true, sentAt: performance.timeOrigin + performance.now() } : {}),
      });
      if (current()) this.gotMissing(result);
    };
    const enqueue = (p: Promise<unknown>) => {
      this.showing = p;
      void p.finally(() => { if (this.showing === p) this.showing = null; });
    };
    if (!this.shown) {
      this.shown = true;
      const el = stage;
      /* 挖透明之前先記下每一層原本的底色和範圍（外層先），交給原生畫在照片底下：拼圖外圍的深灰底不會變黑 */
      const backs: Back[] = [], seen: string[] = [];
      for (let n: HTMLElement | null = el; n; n = n.parentElement) {
        const bg = getComputedStyle(n).backgroundColor;
        const m = /rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?/.exec(bg);
        seen.push(`${n.tagName.toLowerCase()}${n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}=${bg}`);
        const ca = m?.[4] === undefined ? 1 : +m[4] / (m[5] ? 100 : 1);
        if (!m || !(ca > 0)) continue;
        /* html／body 的底色鋪滿整個畫面（它們量出來的範圍可能只有 0 高） */
        const page = n === document.body || n === document.documentElement;
        const r = page ? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight } : n.getBoundingClientRect();
        backs.unshift({ l: r.left, t: r.top, r: r.right, b: r.bottom, cr: +m[1], cg: +m[2], cb: +m[3], ca });
      }
      /* 給專業測試看：讓出透明的每一層原本是什麼底色、送了哪些（外圍顏色對不上時用） */
      (window as { __abaiLayerBacks?: string }).__abaiLayerBacks = `${seen.join(' > ')}；送出 ${backs.length} 層`;
      if (el) this.restore = punchThrough(el, []);
      { const fl = (globalThis as any).__abaiFilmLog; if (fl) fl.push({ t: performance.now(), sig: '', ev: 'show' }); }
      this.hideSoon?.();   // 上一次的還沒收：先收完再開
      // 首則含背景與色表，後續更新必須等它。舊頁失敗不得收掉新頁。
      enqueue(api.show().then(() => update({ backs })).catch(() => { if (current()) return this.hide(); }));
      if (!this.raf) this.raf = requestAnimationFrame(this.follow);
    } else {
      /* 專業測試：暫時不套色表，量色表在原生 GPU 上的成本 */
      const qa = (globalThis as any).__abaiQANoCube;
      const anim = this.pendingAnim; this.pendingAnim = null;
      const slide = this.pendingSlide; this.pendingSlide = null;
      const go = () => update({ ...(anim ? { anim } : {}), ...(slide ? { slide } : {}), ...(qa !== undefined ? { qaNoCube: !!qa } : {}) }).catch(() => {});
      if (this.showing) enqueue(this.showing.then(go, go));
      else this.lastUpdate = go();
    }
  }

  /** 底色塊、多畫的範圍：主畫布像素 → 畫面座標（CSS 點） */
  private groundMsg(g: LayerGround, rect: { left: number; top: number }, kx: number, ky: number): { fills: Fill[]; bleed?: Bleed } {
    const X = (v: number) => rect.left + v * kx, Y = (v: number) => rect.top + v * ky, b = g.bleed;
    return {
      fills: g.fills.map(f => { const [cr, cg, cb] = rgbOf(f.c); return { l: X(f.l), t: Y(f.t), r: X(f.r), b: Y(f.b), cr, cg, cb }; }),
      ...(b ? { bleed: { l: X(b.limit.l), t: Y(b.limit.t), r: X(b.limit.r), b: Y(b.limit.b), fl: X(b.frame.l), ft: Y(b.frame.t), fr: X(b.frame.r), fb: Y(b.frame.b), pt: b.pt, ...(b.over ? { over: true } : {}) } } : {}),
    };
  }

  /** 12/10：原生為了省記憶體會丟掉舊色表，網頁卻以為還在 → 不再送 → 原生一直缺色表、照片停在舊顏色（柔光＋拖全部照片時照片 1 秒多不跟）。
      原生回報這一版缺哪些色表：從「送過」裡拿掉，下一格補送 */
  private workAsk = 0;
  private gotMissing(r: { missing?: string[]; colourFail?: string[]; needWork?: boolean } | void) {
    const session = this.session;
    /* 12/24：原生沒收到這一版的工作複本（這次沒做出來，例如合成模式挖不到照片格子、要改回整張）→ 補做補送。
       以前沒有這一步：畫面不再有變化就永遠等不到，「全部照片」的柔光停在沒套的樣子。連續要不到 5 次就停，等下一次畫面變化 */
    if (r && r.needWork) {
      if (this.spatial && !this.spatial.series && this.workAsk++ < 5) requestAnimationFrame(() => {
        if (session !== this.session || !this.last || !this.shown || !this.spatial || this.spatial.series) return;
        this.sentWork = ''; diag.workAsk++; sendWhy = 'work'; this.send(this.last.canvas, this.last.cells);
      });
    } else this.workAsk = 0;
    const fail = (r && r.colourFail) || [];
    if (fail.length) {
      /* 原生烤不出來（濾鏡檔載不到）：這些參數改回網頁烤，整張重畫一次換上網頁的色表 */
      for (const k of fail) specFail.add(k);
      diag.nativeColourFail += fail.length;
      requestAnimationFrame(() => { if (session === this.session) this.onReady(); });
    }
    const miss = ((r && r.missing) || []).filter(k => !specFail.has(k));
    if (miss.length && diag.missKeys.length < 300) diag.missKeys += miss.map(k => k.slice(0, 60)).join('｜') + ' ‖ ';   // 測試用：原生缺哪個色表
    if (!miss.length) return;
    for (const k of miss) this.sentCubes.delete(k);
    (diag as any).resend = ((diag as any).resend || 0) + miss.length;
    requestAnimationFrame(() => { if (session === this.session && this.last && this.shown) { sendWhy = 'raf'; this.send(this.last.canvas, this.last.cells); } });
  }

  /** 12/8 重新設計（場景／參數分開）：拖照片調節時只有照片顏色在變，網頁那層（照片挖空）完全沒變 ——
      不重畫網頁，只把上一格送過的格子換上新色表再送一次（頂尖 App 的做法：手勢中只傳參數）。
      有任何一格接不了（照片自己有特效、同一張照片用兩次、色表還沒好又沒有上一格）就回 false，呼叫端照舊整張重畫 */
  /** 上一次正式畫時網頁自己畫的照片（鍵 → 當時的調整）、當時的整體顏色 */
  private lastWeb: Map<string, string> | null = null;
  private paintGlobal = 'null';
  private lastRecolour: { region: { photos: RegionPhoto[] }; global: LayerGlobal } | null = null;
  recolour(region: { photos: RegionPhoto[] }, global: LayerGlobal): boolean {
    const why = (w: string) => { (globalThis as any).__abaiRecolourWhy = w; return false; };
    if (!this.shown || !this.ready || !this.last || !this.api) return why(`層沒好（shown=${this.shown} ready=${this.ready} last=${!!this.last}）`);
    /* 整體特效（柔光…）：只有合成模式（網頁那層不含照片、不含整體顏色）而且特效本身沒變才能不重畫網頁 */
    const sp = this.spatial;
    if (!!sp?.series !== !!global.series) return why('整體特效變了');
    if (!sp?.series) {
      if (JSON.stringify(sp?.fx ?? null) !== JSON.stringify(global.spatial ?? null)) return why('整體特效變了');
      if (sp && !(sp.hybrid && sp.hybridWork && this.sentWork === sp.hybridWork + '|h')) return why('整體特效不是合成模式');
    }
    if (this.last.cells.some(c => c.seam)) return why('無縫');
    /* 網頁自己畫的照片：它的調整（或整體顏色）變了就得重畫網頁 */
    if (this.lastWeb?.size) {
      if (JSON.stringify(global.colour ?? null) !== this.paintGlobal) { diag.recolourWeb++; return why('改到網頁自己畫的照片'); }
      for (const p of region.photos) { const k = p.origSrc || p.src; if (k && this.lastWeb.has(k) && this.lastWeb.get(k) !== JSON.stringify(p.fx ?? null)) { diag.recolourWeb++; return why('改到網頁自己畫的照片'); } }
    }
    const bySrc = new Map<string, RegionPhoto>();
    for (const p of region.photos) { const k = p.origSrc || p.src; if (!k) continue; if (bySrc.has(k)) return why('同一張照片用兩次'); bySrc.set(k, p); }
    const prevGlobal = globalFx;
    globalFx = global.colour;
    const next: CanvasCell[] = [];
    frameStale = 0; frameFresh = 0; framePaths.clear(); frameG = null;
    const no = (w = '格子接不了') => { globalFx = prevGlobal; return why(w); };
    for (const c of this.last.cells) {
      if (!c.src) return no('格子沒有來源');
      const photo = bySrc.get(c.src); if (!photo) return no('格子找不到照片');
      /* 12/8（②單張調整 GPU 即時）：照片自己有特效（柔光／漏光／VHS…）時也不重畫網頁 —— 跟正式畫（takeCell）同一套拆法：
         顏色部分換色表、特效參數直接交給原生（原生算新的那張時照樣畫上一張，不會閃） */
      const splitG = (this.lastSolo || this.solo || !!this.spatial) && !!global.colour && hasPhotoFx(global.colour);   // 同 takePhotoCell：整體色表另外送
      const op = ownOptics(photo, splitG);
      let gcube: string | undefined;
      if (splitG) { const g = globalCube(); if (g === null) return no('整體色表接不了'); gcube = g; }
      const ck = splitG ? c.path + OWN : c.path;
      const prev = lastCube.get(ck), canWait = lastCube.has(ck) && (prev === undefined || cubes.has(prev));
      noGlobal = splitG;
      let cube: ReturnType<typeof cubeForPath>;
      try { cube = canWait ? cubeForPath(ck, op ? op.colour : photo.fx as PhotoFx, true) : cubeFor(op ? op.colour : photo.fx as PhotoFx, false); } finally { noGlobal = false; }
      const stale = cube === PENDING;
      if (cube === PENDING) { cube = prev; diag.stale++; frameStale++; } else frameFresh++;
      if (cube === undefined && stale && (lastOrd.get(c.path) ?? -1) >= 0) { diag.cubeBack++; if (diag.cubeBackWhy.length < 120) diag.cubeBackWhy += '原圖 '; }
      if (cube !== null) { lastOrd.set(c.path, cube === undefined ? -1 : (keyOrder.get(cube) ?? (keyOrder.set(cube, keyOrder.size), keyOrder.size - 1))); if (!stale) framePaths.add(c.path); }
      if (cube === null) return no('色表接不了');
      const { optics: _old, ...rest } = c;
      const { gcube: _g, ...rest2 } = rest; void _g;
      next.push({ ...rest2, cube: cube || undefined, ...(gcube ? { gcube } : {}), ...(op ? { optics: op.optics } : {}), ck } as CanvasCell & { ck: string });
    }
    for (const c of next) { const k = (c as CanvasCell & { ck?: string }).ck ?? c.path; lastCube.set(k, c.cube); delete (c as { ck?: string }).ck; }
    /* 同一格照片一起換新（跟正式畫 end() 同一套；最多等 100ms） */
    { const now = performance.now();
      const moved = next.filter(c => framePaths.has(c.path) && sentCube.has(c.path) && sentCube.get(c.path) !== c.cube);
      if (frameStale && moved.length && now - lastSyncAt < 100) { for (const c of moved) c.cube = sentCube.get(c.path); }
      else if (!frameStale) lastSyncAt = now;
      else if (moved.length) diag.unsync++;
      for (const c of next) sentCube.set(c.path, c.cube); }
    /* 色表在背景烤好時：再換一次色表就好，不整張重畫（下一次正式重畫 begin 會換回原本的） */
    this.lastRecolour = { region, global };
    bakeRepaintFn = this.repaintColour;
    (globalThis as any).__abaiRecolourWhy = '';
    const t0 = performance.now();
    if (sp?.series && global.series) this.spatial = { ...sp, fx: global.series };   // 拖特效的滑桿：網頁不重畫，只把新的參數交給原生
    sendWhy = 'recolour'; this.send(this.last.canvas, next);
    const st = ((globalThis as any).__sceneColourStats ||= { frames: 0, bakes: [] });
    st.frames++; (st.recolour ||= []).push(performance.now() - t0); diag.recolour++;
    return true;
  }

  async hide() {
    { const fl = (globalThis as any).__abaiFilmLog; if (fl) fl.push({ t: performance.now(), sig: '', ev: 'hide' }); }
    sink = null;
    const session = ++this.session;
    this.endTok++; this.endPending = false;
    cancelAnimationFrame(this.qRaf); this.qRaf = 0; this.queued = null; this.queuedKey = '';
    clearTimeout(this.stillTimer); clearTimeout(this.emptyTimer); clearTimeout(this.animTimer);
    this.stillTimer = this.emptyTimer = this.animTimer = this.animUntil = 0;
    this.pendingEmpty = null; this.pendingAnim = null; this.animRect = null; this.pendingSlide = null; this.slideWait?.('hide');
    this.lastRecolour = null; this.lastWeb = null; this.spatial = null;
    this.ro?.disconnect(); this.ro = null; this.roFor = null;
    const g = globalThis as any;
    if (g.__abaiLayerResend === this.resend) delete g.__abaiLayerResend;
    if (bakeRepaintFn === this.onReady || bakeRepaintFn === this.repaintColour) {
      bakeRepaintFn = null; waitingGeom.clear(); sentCube.clear(); lastSyncAt = 0;
    }
    const was = this.shown || this.ready;
    this.shown = false; this.ready = false; this.drawnGen = -1; this.placedGen = -1; this.posGen = 0; this.groundGen = 0; this.lastSolo = false; this.lastGround = null; this.lastGeo = ''; this.last = null; this.known.clear(); this.genPaths.clear(); this.sentCubes.clear(); this.sentWork = ''; this.spatialSent = false; this.showing = null;
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    this.stage()?.removeAttribute('data-native-collage-edge');
    this.restore?.(); this.restore = null;
    if (was) { await this.hideNative(); if (!this.disposed && session === this.session && !this.shown) this.onReady(); }
  }
  /** 等著要收的原生那一層（網頁還沒把整張畫到螢幕上） */
  private hideSoon: (() => void) | null = null;
  /* 12/22：收起原生層的訊息比網頁這一輪的重畫先到 → 照片先不見、網頁還沒上屏，中間黑幾格（例：第一次加毛玻璃、馬賽克遮罩，整張改由網頁畫）。
     改成網頁畫完、上屏了（兩次 rAF）才真的收：原生在網頁底下，多留一下看不到。
     這中間又要用原生層，或離開拼圖，就立刻收完（送給原生的順序跟以前一樣：先收、再開） */
  private hideNative() {
    if (this.disposed) return Promise.resolve(this.api?.hide()).catch(() => {});
    return new Promise<void>(done => {
      let ran = false;
      const run = () => { if (ran) return; ran = true; clearTimeout(t); if (this.hideSoon === run) this.hideSoon = null; void Promise.resolve(this.api?.hide()).catch(() => {}).then(() => done()); };
      const t = setTimeout(run, 400);
      this.hideSoon = run;
      requestAnimationFrame(() => requestAnimationFrame(run));
    });
  }

  /** 12/13 使用者回報「進出動畫頁時遮罩跟底圖時機不同」：原生跟網頁位置以前靠每格量了再送，慢一格。
      改成兩邊各自用系統的動畫（同一個時鐘、同一條曲線、同一個開始時間）—— iOS 的網頁動畫本來就交給系統合成器跑 */
  private canAnim = false;
  /* 12/22（使用者：進出動畫頁，預覽裡每個物件錯位、時機不同）：整張拼圖（照片＋上層圖）由原生當一張圖移動，見 NativeCollageLayerPlugin 的 Slide */
  private slideOk = false;
  /** 過場還在等上層圖：網頁那層暫時釘在起點，這時量到的框不是新版面的位置 → 先不跟 */
  pinned = false;
  private pendingSlide: SlideMsg | null = null;
  private slideId = 0;
  private slideWait: ((why: string) => void) | null = null;
  private slideBegun: ((late: number) => void) | null = null;
  /** 切換比例、排版可以整張變形過去：整張（照片＋上層圖）都在原生那一層 */
  get canMorph() { return morphOk && this.isSolo; }
  get canSlide() {
    try { if (localStorage.getItem('abaiMotionOnePiece') === '0' || localStorage.getItem('abaiNativeGesture') === '0') return false; } catch { /* 無痕 */ }
    return this.isSolo && this.slideOk && !this.spatial && !!this.api?.overlayShow;
  }
  /** 從 from 這個框（現在螢幕上的位置）移到新版面。paint＝照新版面畫一次，新位置和過場在同一則訊息送出。
      原生到定位時完成（沒接到、收掉、逾時也會完成，附原因） */
  slide(from: { l: number; t: number; w: number; h: number }, dur: number, c: [number, number, number, number], paint: () => void, begun?: (late: number) => void, now = false): Promise<string> {
    const id = ++this.slideId; this.slideBegun = begun ?? null;
    this.pinned = false;
    this.slideWait?.('next');
    const done = new Promise<string>(resolve => {
      const fin = (why: string) => { clearTimeout(timer); if (this.slideWait === fin) this.slideWait = null; resolve(why); };
      const timer = window.setTimeout(() => fin('timeout'), dur + 1600);
      this.slideWait = fin;
    });
    this.pendingSlide = { id, ...from, dur, x1: c[0], y1: c[1], x2: c[2], y2: c[3], ...(now ? { now } : {}) };
    paint();
    if (this.pendingSlide && this.last && this.shown) { sendWhy = 'slide'; this.send(this.last.canvas, this.last.cells); }
    if (this.pendingSlide) { this.pendingSlide = null; this.slideWait?.('notSent'); }
    return done;
  }
  private pendingAnim: { a: number; d: number; tx: number; ty: number; start: number; delay: number; dur: number; x1: number; y1: number; x2: number; y2: number } | null = null;
  private animUntil = 0;
  private animRect: DOMRect | null = null;
  private animTimer = 0;
  /** 呼叫時畫布已經在最後位置（還沒套起點變換）。回傳 false＝原生不支援，呼叫端照舊逐格跟 */
  animateFrom(m: { a: number; d: number; tx: number; ty: number }, startPerf: number, dur: number, curve: [number, number, number, number]): boolean {
    if (!this.canAnim || !this.api || !this.shown || !this.last || this.spatial) return false;
    const now = performance.now();
    this.animRect = this.last.canvas.getBoundingClientRect();
    this.animUntil = startPerf + dur + 40;
    /* 原生換到最後位置＋套起點變換放在「同一則訊息」：分兩則的話可能落在不同格，中間那一格照片先跳到終點（實機：進動畫頁第 89ms 閃一下）。
       delay＝從現在起幾毫秒後開始（不用牆上時鐘換算：網頁的 timeOrigin 跟系統時間會漂移） */
    this.pendingAnim = { ...m, start: performance.timeOrigin + startPerf, delay: startPerf - performance.now(), dur, x1: curve[0], y1: curve[1], x2: curve[2], y2: curve[3] };
    sendWhy = 'anim'; this.send(this.last.canvas, this.last.cells, true);
    if (this.pendingAnim) { void this.api.animate(this.pendingAnim).catch(() => {}); this.pendingAnim = null; }   // 這次沒送出（例如畫布大小不符）：單獨送
    if (this.animTimer) clearTimeout(this.animTimer);
    this.animTimer = window.setTimeout(() => { this.animTimer = 0; this.animUntil = 0; this.animRect = null; this.track(); }, Math.max(0, startPerf + dur + 40 - now));
    { const fl = (globalThis as any).__abaiFilmLog; if (fl) fl.push({ t: now, sig: '', ev: 'anim' }); }
    return true;
  }
  /** 過場被打斷（又切頁）：原生動畫停在最後位置，回到逐格跟 */
  cancelAnim() {
    if (!this.animUntil) return;
    this.animUntil = 0; this.animRect = null;
    if (this.animTimer) { clearTimeout(this.animTimer); this.animTimer = 0; }
    /* 12/14：停掉動畫跟目前位置放同一則訊息（以前分兩則：中間一格原生跳到終點，進動畫頁 143ms 上緣露一條照片） */
    if (this.shown && this.last && this.api) {
      this.pendingAnim = { a: 1, d: 1, tx: 0, ty: 0, start: 0, delay: 0, dur: 0, x1: 0, y1: 0, x2: 1, y2: 1 };
      sendWhy = 'animStop'; this.send(this.last.canvas, this.last.cells, true);
      if (this.pendingAnim) { void this.api.animate(this.pendingAnim).catch(() => {}); this.pendingAnim = null; this.track(); }
    }
  }

  private ro: ResizeObserver | null = null;
  private roFor: HTMLCanvasElement | null = null;
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.hideSoon?.();   // 還等著收的那次：現在就收（api 馬上要放掉）
    void this.hide();
    for (const listener of this.listeners.splice(0)) listener.remove();
    this.api = null;
  }
}

/* 12/8：原生沒收、網頁自己畫的照片記下來（連同當時的調整）。拖滑桿只換原生色表時，改到的若是網頁自己畫的那張就不能走快路
   （實機抓到：沒放大時那張照片由網頁畫，快路沒重畫網頁 → 按著時顏色沒變） */
const takePhotoCellNoted: typeof takePhotoCell = (ctx, photo, crop, dx, dy, dw, dh, clip, dim) => {
  const ok = takePhotoCell(ctx, photo, crop, dx, dy, dw, dh, clip, dim);
  if (!ok && !exportSink && sink && sink.canvas === ctx.canvas) (sink.web ||= new Map()).set(photo.origSrc || photo.src, JSON.stringify(photo.fx ?? null));
  /* 12/13 測試：網頁自己畫照片（原生沒收）的原因，連同時間記下來（進動畫頁那幾格原生收到 0 張） */
  { const g = globalThis as any;
    if (!ok && !exportSink && Array.isArray(g.__abaiCellMiss) && g.__abaiCellMiss.length < 40) {
      const m = ctx.getTransform();
      const why = !sink ? '沒sink' : sink.canvas !== ctx.canvas ? '別張畫布' : !cellPath(photo) ? '沒路徑' : (m.b || m.c || m.a <= 0 || m.d <= 0) ? `變形${m.a.toFixed(2)}/${m.d.toFixed(2)}` : (crop.sw <= 0 || crop.sh <= 0) ? '裁切0' : (dim && !sink.solo) ? '變暗' : '色表null';
      g.__abaiCellMiss.push(`${Math.round(performance.now())}:${why}`);
    } }
  return ok;
};
(globalThis as { __abaiPhotoCellSink?: typeof takePhotoCell }).__abaiPhotoCellSink = takePhotoCellNoted;
/** 單一畫面模式：這張畫布現在由原生畫底色＋照片 → collageScene 不鋪底色（留透明） */
/* 12/21 第三輪：手勢中同一層畫照片，網頁這一格偏偏還沒有解好的照片（以前直接塗黑 → 實機「放大一點」突然黑一塊 1 格）：
   這張原生這一格有收到（底下照樣在畫）就挖洞讓原生那張露出來，不塗黑 */
(globalThis as { __abaiWmPunch?: unknown }).__abaiWmPunch = (ctx: CanvasRenderingContext2D, photo: RegionPhoto, dx: number, dy: number, dw: number, dh: number): boolean => {
  if (!webMotion || !sink || sink.canvas !== ctx.canvas) return false;
  const path = cellPath(photo); if (!path || !sink.cells.some(c => c.path === path)) return false;
  ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000'; ctx.fillRect(dx, dy, dw, dh); ctx.restore();
  diag.wmNoImg++; return true;
};
(globalThis as { __abaiLayerSoloWanted?: (c: HTMLCanvasElement) => boolean }).__abaiLayerSoloWanted = (c: HTMLCanvasElement) => !!sink && sink.canvas === c && !!sink.want;
(globalThis as { __abaiLayerSolo?: (c: HTMLCanvasElement) => boolean }).__abaiLayerSolo = (c: HTMLCanvasElement) => !!sink && sink.canvas === c && !!sink.solo && !sink.soloWeb;
/** 這張照片自己的特效、自己的色表、整體的色表（要分開送的時候才有）。色表是 null＝接不了 */
function ownCube(photo: RegionPhoto, path: string): { op: ReturnType<typeof splitPhotoOptics>; cube: ReturnType<typeof cubeFor>; gcube: ReturnType<typeof cubeFor>; ck: string } {
  const apart = globalApart(), op = ownOptics(photo, apart), ck = apart ? path + OWN : path;
  const gcube = apart ? (exportSink ? cubeFor({} as PhotoFx) : globalCube()) : undefined;
  noGlobal = apart;
  try { return { op, gcube, ck, cube: cubeFor(op ? op.colour : photo.fx as PhotoFx, !exportSink && lastCube.has(ck)) }; } finally { noGlobal = false; }
}
/** 12/8：照片調節要不要先算 —— 這一格會被原生收下（挖空、原生從原圖套色表畫）就不用。
    只是預告：真的收不收還是 takePhotoCell 決定，沒收時呼叫端當場補算（見 collageScene 的 lazyImg） */
export function photoCellWillTake(canvas: HTMLCanvasElement, photo: RegionPhoto): boolean {
  const path = cellPath(photo);
  if (!path) return false;
  /* 存檔：原生合成會收的格子也先不算（以前每張有特效的照片都先在成品解析度用網頁算一次，那正是存檔的記憶體高峰） */
  if (exportSink) { if (exportSink.canvas !== canvas) return false; const q = ownCube(photo, path); return q.cube !== null && q.gcube !== null; }
  if (!sink || sink.canvas !== canvas || !sink.punch) return false;
  if (sink.known && !sink.known.has(path)) return false;   // 原生還沒畫過這張：網頁照畫
  const { cube: c, gcube, ck } = ownCube(photo, path);
  if (gcube === null) return false;
  /* 12/10 使用者實測：換新濾鏡那一刻濾鏡檔還在載入（色表 null）→ 判成原生不收 → 網頁舊的單張顏色層蓋上來、之後不再更新，畫面卡在第一個濾鏡。
     單一畫面模式：照片一律原生畫，色表還沒好就先沿用這張上一次的（takePhotoCell 同樣處理），載好會重畫 */
  if (c === null && sink.solo && lastCube.has(ck)) return true;
  return c !== null;
}
(globalThis as { __abaiPhotoCellWillTake?: typeof photoCellWillTake }).__abaiPhotoCellWillTake = photoCellWillTake;
/** 專業測試：原生為什麼不收這一格（網頁當場算特效的原因） */
(globalThis as any).__abaiPhotoCellWillTakeWhy = (canvas: HTMLCanvasElement, photo: RegionPhoto): string => {
  const path = cellPath(photo);
  if (!path) return '沒路徑';
  if (exportSink) return '存檔中';
  if (!sink) return '沒sink'; if (sink.canvas !== canvas) return '別張畫布'; if (!sink.punch) return '未就緒';
  if (sink.known && !sink.known.has(path)) return '原生沒畫過';
  const { cube: c, gcube, op } = ownCube(photo, path);
  return c === null || gcube === null ? `色表null(op=${!!op})` : '會收';
};
/** 這張畫布現在由原生照片層接手照片（場景就不能貼「含照片的預存圖塊」，不然會蓋掉原生畫的照片） */
(globalThis as { __abaiPhotoLayerOn?: (c: HTMLCanvasElement) => boolean }).__abaiPhotoLayerOn = (c: HTMLCanvasElement) => (!!sink && sink.canvas === c) || (!!exportSink && exportSink.canvas === c);

/** 專業測試專用（12/20）：模擬記憶體警告、讀恢復紀錄。只給 nativeQA 用，正式流程不會呼叫 */
(globalThis as { __abaiQAPurge?: unknown }).__abaiQAPurge = {
  purge: async () => { const api = await nativePlugin<LayerApi>('NativeCollageLayer').catch(() => null); return api?.qaPurge ? api.qaPurge({ qa: 'abai-pro-qa' }) : null; },
  stat: async (end = false) => { const api = await nativePlugin<LayerApi>('NativeCollageLayer').catch(() => null); return api?.qaPurgeStat ? api.qaPurgeStat({ end }) : null; },
};

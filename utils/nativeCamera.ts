/* 原生相機（專業模式，對應 ios/App/App/NativeCameraPlugin.swift）。
 * 4800 萬像素、ProRAW、零快門延遲、相機控制按鈕。網頁版每一支都回 null。 */
import { nativePlugin, fileSrc, rememberNativePath } from './nativeBridge';
import { nativeImage } from './nativeImage';

export type CameraMenuItem =
  | { id: string; type: 'toggle'; title: string; symbol: string; value: boolean }
  | { id: string; type: 'choice'; title: string; symbol: string; value: string; options: { label: string; value: string }[] };

/** 待沖洗的一張（ios 的 abai-camera-pending 資料夾裡）。plan＝拍的時候記下的設定（見 utils/shotLine 的 ShotPlan） */
export interface PendingShot {
  id: string; path: string; rawPath?: string;
  /** RAW 要留下來給使用者（false＝只拿來沖成品，沖完就刪） */
  keepRaw: boolean;
  zoomApplied?: number; location?: { lat: number; lon: number; alt?: number };
  plan?: string; width?: number; height?: number;
}

export interface NativeCameraApi {
  available(): Promise<{ available: boolean; proRAW: boolean; raw?: boolean }>;
  /** 開著 RAW：每一張都完整多張合成（關掉為了速度降品質的選項） */
  setRawMode?(o: { on: boolean }): Promise<void>;
  start(o: { position: 'back' | 'front'; x: number; y: number; w: number; h: number; radius?: number; lut?: string; amount?: number; proRAW?: boolean; /** 直接用 RAW 的設定開（開好之後不用再重新設定一次） */ rawMode?: boolean; /** 開起來就在這個倍率（介面倍率，1＝主鏡頭） */ uiZoom?: number }): Promise<{ proRAW: boolean; raw?: boolean; turns?: number; minZoom?: number; maxZoom?: number; maxWidth: number; maxHeight: number; flash?: boolean; screenFlash?: boolean }>;
  stop(): Promise<void>;
  setRect(o: { x: number; y: number; w: number; h: number; radius?: number }): Promise<void>;
  /** 拍一張。拒絕的代碼：camera_busy（相機還沒空）、camera_not_ready、disk_full（手機空間不夠）、capture_failed */
  capture(o: { flash: 'off' | 'on' | 'auto'; raw?: boolean; turns?: number; opticalZoom?: number;
    /** 帶了 plan（這一張要怎麼沖）＝照片檔直接寫進「待沖洗」資料夾，一落地就回來；App 被關掉也還在 */ id?: string; plan?: string }): Promise<Partial<PendingShot> & { path: string; width: number; height: number; rawPath?: string; unsharpened?: boolean; zoomApplied?: number; location?: { lat: number; lon: number; alt?: number; time?: number } }>;
  /** 照片檔 → 不銳化的成品底圖（有 RAW 就從 RAW 沖）。拒絕的代碼：gone（檔案不見了）、background（App 在背景） */
  develop?(o: { path: string; rawPath?: string }): Promise<{ path: string; unsharpened: boolean }>;
  /** 還沒做完後製的照片，照拍的順序 */
  pendingShots?(): Promise<{ shots: PendingShot[] }>;
  /** 這一張做完了：待沖洗的檔案刪掉 */
  shotDone?(o: { id: string }): Promise<void>;
  /** 日期戳記（null＝不印），觀景窗右下角；zoom＝小框構圖的倍率（字印在框的右下角、照框的大小） */
  setDate(o: { date: string | null; zoom?: number }): Promise<void>;
  /** 觀景窗整個藏起來（相簿、RAW 沖洗蓋在上面時） */
  setPreviewHidden?(o: { hidden: boolean }): Promise<void>;
  /** 暫停／恢復鏡頭（觀景窗、設定都留著） */
  setSessionPaused?(o: { paused: boolean }): Promise<{ running: boolean }>;
  /** 觀景窗現在這一格（離開相機的過場用）。帶 turns＝拍完先放在左下角的小圖：構圖、方向跟成品一樣 */
  snapshot(o?: { max?: number; turns?: number; zoom?: number }): Promise<{ path: string }>;
  /** 水平儀：開著時送 level 事件 { roll（度）, flat } */
  setLevel(o: { on: boolean }): Promise<void>;
  /** 位置：開著時拍照會帶 location，寫進照片的 GPS */
  setLocation(o: { on: boolean }): Promise<{ authorized?: boolean; denied?: boolean }>;
  /** 原生設定選單（iOS 26 起是液態玻璃）。改了送 menu { id, value }，關掉送 menuClosed */
  showMenu(o: { anchor: { x: number; y: number; w: number; h: number }; bounds?: { x: number; y: number; w: number; h: number }; items: CameraMenuItem[] }): Promise<void>;
  /** glide：約 0.25 秒平順推過去（按鈕）；不帶＝立刻到（跟著手指） */
  setZoom(o: { uiZoom?: number; factor?: number; glide?: boolean }): Promise<{ factor: number }>;
  /** 點一下對焦測光，畫面換了會自己恢復自動；lock（長按）＝一直鎖著，直到再點一下 */
  focus(o: { x: number; y: number; lock?: boolean }): Promise<void>;
  setExposureBias(o: { ev: number }): Promise<void>;
  setWhiteBalance(o: { kelvin?: number; auto?: boolean }): Promise<void>;
  setFx(o: { soft: number; blur: number; lowfi: number }): Promise<void>;
  setLut(o: { lut: string; amount?: number }): Promise<void>;
  /** shutter 實體按鈕；ready { ready } 現在按快門會不會立刻拍；state { state, reason } 被別的 App 搶走、太熱、恢復；
   *  zoom { ui }／bias { ev } 相機控制鍵改的；orientation、level、menu、menuClosed */
  addListener(event: 'shutter' | 'ready' | 'state' | 'zoom' | 'bias' | 'orientation' | 'level' | 'menu' | 'menuClosed', cb: (data: any) => void): Promise<{ remove: () => void }>;
  /** 專業測試用（正式版沒有）：模擬「畫面換了」「相機被打斷」，並回報相機現在的狀態 */
  rehearse?(o?: { event?: 'scene' | 'stall' }): Promise<Record<string, any>>;
}

export const nativeCamera = () => nativePlugin<NativeCameraApi>('NativeCamera');

/** './luts/f3.webp' → 'f3.webp'（原生端用 App 內建的同一份檔案）；原始＝'' */
export const lutFileName = (url: string | undefined | null) => (url ? url.split('/').pop()!.split('?')[0] : '');

/** 編輯完的圖重新印上日期（日期是「光加上去」的：畫面變暗，字自然更清楚）。沒有原生或失敗回 null */
export async function stampDateOnto(url: string, date: string): Promise<string | null> {
  const img = await nativeImage();
  if (!img) return null;
  let tmp = '', out = '';
  try {
    const blob = await (await fetch(url)).blob();
    const b64 = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.onerror = rej; r.readAsDataURL(blob); });
    tmp = (await img.writeTemp({ data: b64, ext: blob.type.includes('png') ? 'png' : 'jpg' })).path;
    out = (await img.render({ path: tmp, date, format: 'jpeg', quality: 0.95 })).path;
    const b = await (await fetch(fileSrc(out))).blob();
    return URL.createObjectURL(new Blob([b], { type: 'image/jpeg' }));
  } catch { return null; }
  finally { for (const p of [tmp, out]) if (p) img.remove({ path: p }).catch(() => {}); }
}

/** RAW 拍攝時刻意少曝光幾格保護亮部。ProRAW 用品質優先時多張合成本身就保護了亮部，再少曝光只會讓暗部多雜訊：跟原相機一樣正常曝光 */
export const RAW_PROTECT_EV = 0;

export interface RawDevelop {
  /** 曝光（EV）；色溫（K）、色調：不給＝拍攝當下的白平衡 */
  exposure: number; temperature?: number; tint?: number;
}

/** 拍照當下的「樣子」：重新沖洗時照樣套上（濾鏡、特效、裁切、日期），沖出來跟相機拍的一致 */
export interface RawLook {
  lut: string; amount: number; aspect: number; zoom: number;
  fx?: { soft: number; blur: number; lowfi: number };
  date?: string | null;
  /** 拍照時 Apple 處理好的那張（還沒套濾鏡）：編輯時讓 RAW 的預設成像對齊它（見 ABAIRawDevelop.buildMatchCube） */
  match?: string;
}

/** 相機拍的 RAW（DNG 檔路徑）→ 沖成一張圖：iOS 內建的 RAW 解碼（從感光元件的原始資料算，亮部、暗部留得比一般照片多），
 *  再套上拍照當下的濾鏡、特效、裁切、日期（跟拍照同一支原生程式）。
 *  preview：沖洗時的即時預覽（長邊 1400、快速模式）。回傳網址與拍攝當下的白平衡；沒有原生解碼或失敗回 null */
export async function developRaw(rawPath: string, dev: RawDevelop = { exposure: 0 }, look: RawLook | null = null, preview = false):
  Promise<{ url: string; asShotTemperature?: number; asShotTint?: number } | null> {
  const dec = await nativePlugin<{ decodeFile(o: Record<string, unknown>): Promise<{ path: string; asShotTemperature?: number; asShotTint?: number }> }>('RawDecode');
  const img = await nativeImage();
  if (!dec || !img) return null;
  let decoded = '', rendered = '';
  try {
    const r = await dec.decodeFile({
      path: rawPath, exposure: dev.exposure, temperature: dev.temperature, tint: dev.tint,
      maxPixel: preview ? 1400 : 0, draft: preview,
    });
    decoded = r.path;
    let out = r.path;
    if (look) {
      const o = await img.render({
        path: r.path, lut: look.lut || undefined, amount: look.amount, aspect: look.aspect, zoom: look.zoom,
        fx: look.fx, date: look.date || undefined, format: 'jpeg', quality: preview ? 0.85 : 0.95,
      });
      rendered = o.path; out = o.path;
    }
    const blob = await (await fetch(fileSrc(out))).blob();
    return { url: URL.createObjectURL(new Blob([blob], { type: 'image/jpeg' })), asShotTemperature: r.asShotTemperature, asShotTint: r.asShotTint };
  } catch { return null; }
  finally {
    for (const p of [decoded, rendered]) if (p) img.remove({ path: p }).catch(() => {});
  }
}


/* ── 即時 RAW 沖洗（ios/App/App/ABAIRawDevelop.swift）────────────────────
 * 原生預覽疊在網頁一塊透明的位置底下（punchThrough），拖滑桿時每一格送參數，原生端在 GPU 上即時重畫。 */
export interface RawEditParams {
  exposure: number; temperature?: number; tint?: number;
  contrast: number; highlights: number; shadows: number; whites: number; blacks: number;
  /** 清晰度（中間調的局部對比）-1～1 */
  clarity: number;
  vibrance: number; saturation: number;
  /** 細節（-1～1，0＝RAW 引擎對這台相機的預設）：銳化、明度降噪、色彩降噪 */
  sharpen: number; lumaNR: number; colorNR: number;
  /** 八個色相 × [色相, 飽和度, 明度]，各 -1～1 */
  hsl: number[];
  /** 256 格 × RGB，null＝直線 */
  curve: number[] | null;
}
interface RawEditorApi {
  /** params：第一格用的參數（原生先畫好第一格才回來，網頁收到再挖空） */
  openEditor(o: { path: string; x: number; y: number; w: number; h: number; look: RawLook | null; params?: Partial<RawEditParams> }): Promise<{ asShotTemperature: number; asShotTint: number }>;
  updateEditor(o: { params: RawEditParams; final: boolean }): Promise<void>;
  setEditorRect(o: { x: number; y: number; w: number; h: number }): Promise<void>;
  exportEditor(o: { params: RawEditParams }): Promise<{ path: string }>;
  closeEditor(): Promise<void>;
  dismissEditor(): Promise<void>;
  /** 畫面上那一格存成 JPEG（舊版原生沒有這支） */
  snapshotEditor?(): Promise<{ path?: string }>;
}
export const rawEditor = () => nativePlugin<RawEditorApi & { openEditor?: unknown }>('RawDecode')
  .then(p => (p && typeof (p as any).openEditor === 'function' ? p as RawEditorApi : null));
/* ── 一般編輯直接編 RAW（ios/App/App/RawDecodePlugin.swift 的 developPreview／developFull）──
 * 原生從 RAW 沖出一張圖（曝光、白平衡、高光、陰影都在 RAW 的資料上做），給編輯頁當底圖；其他調整照舊疊在上面。 */
export interface RawBaseParams { exposure: number; temperature?: number; tint?: number; highlights: number; shadows: number }
type RawDevApi = {
  developPreview?(o: { path: string; params: Partial<RawEditParams>; look: RawLook | null; maxPixel: number; final: boolean }): Promise<{ path: string; asShotTemperature: number; asShotTint: number }>;
  developFull?(o: { path: string; params: Partial<RawEditParams>; look: RawLook | null; format?: 'jpeg' | 'tiff16' }): Promise<{ path: string }>;
  developLinear?(o: { path: string; look: RawLook | null; w: number; h: number; bw: number; bh: number }): Promise<{ gpu: boolean; path?: string; basePath?: string; cubePath?: string; cubeSize?: number; lutAmount?: number; fx?: { soft: number; blur: number; lowfi: number }; lowfiCubePath?: string; lowfiCubeSize?: number; matchCubePath?: string; matchCubeSize?: number; asShotTemperature: number; asShotTint: number }>;
  developPixels?(o: { path: string; params: Partial<RawEditParams>; look: RawLook | null; w: number; h: number; fw: number; fh: number }):
    Promise<{ path: string; fastPath: string; asShotTemperature: number; asShotTint: number }>;
  developSize?(o: { path: string; params: Partial<RawEditParams>; look: RawLook | null }): Promise<{ width: number; height: number }>;
  developRender?(o: Record<string, unknown>): Promise<{ path: string; width: number; height: number; previewPath?: string }>;
};
const rawDev = () => nativePlugin<RawDevApi>('RawDecode');
const rawParams = (b: RawBaseParams): Partial<RawEditParams> => ({
  exposure: b.exposure, temperature: b.temperature, tint: b.tint, highlights: b.highlights, shadows: b.shadows,
  contrast: 0, whites: 0, blacks: 0, clarity: 0, vibrance: 0, saturation: 0, sharpen: 0, lumaNR: 0, colorNR: 0, hsl: Array(24).fill(0), curve: null,
});
/** 預覽大小（長邊 maxPixel）的沖洗結果：檔案網址＋拍攝當下的白平衡。沒有原生或失敗回 null */
export async function rawDevelopPreview(path: string, b: RawBaseParams, look: RawLook | null, maxPixel: number, final: boolean):
  Promise<{ url: string; path: string; asShotTemperature: number; asShotTint: number } | null> {
  const p = await rawDev();
  if (!p?.developPreview) return null;
  try { const r = await p.developPreview({ path, params: rawParams(b), look, maxPixel, final }); return { ...r, url: fileSrc(r.path) }; }
  catch { return null; }
}
/** 編輯頁的預覽（w×h）和拖曳代理（fw×fh）兩份未壓縮像素（RGBA8 sRGB，由上往下）。讀完就把暫存檔刪掉。失敗回 null */
export async function rawDevelopPixels(path: string, b: RawBaseParams, look: RawLook | null, w: number, h: number, fw: number, fh: number):
  Promise<{ pixels: Uint8ClampedArray; fast: Uint8ClampedArray | null; asShotTemperature: number; asShotTint: number } | null> {
  const p = await rawDev(), img = await nativeImage();
  if (!p?.developPixels) return null;
  let r: { path: string; fastPath: string; asShotTemperature: number; asShotTint: number } | null = null;
  try {
    r = await p.developPixels({ path, params: rawParams(b), look, w, h, fw, fh });
    const read = async (f: string) => new Uint8ClampedArray(await (await fetch(fileSrc(f))).arrayBuffer());
    const [pixels, fast] = await Promise.all([read(r.path), r.fastPath ? read(r.fastPath) : Promise.resolve(null)]);
    if (pixels.length !== w * h * 4 || (fast && fast.length !== fw * fh * 4)) return null;
    return { pixels, fast, asShotTemperature: r.asShotTemperature, asShotTint: r.asShotTint };
  } catch { return null; }
  finally { if (r) for (const f of [r.path, r.fastPath]) if (f) img?.remove({ path: f }).catch(() => {}); }
}
/** 網頁 GPU 即時沖洗用的線性資料（線性 Display P3 半精度浮點）。gpu＝false：拍照時套了濾鏡、特效，網頁算不了。失敗回 null */
export async function rawDevelopLinear(path: string, look: RawLook | null, w: number, h: number, bw: number, bh: number):
  Promise<{ gpu: false; asShotTemperature: number; asShotTint: number } | { gpu: true; lin: Uint16Array; base: Uint16Array; cube: { data: Float32Array; size: number; amount: number } | null; fx: { soft: number; blur: number; lowfi: number; lowfiCube: { data: Float32Array; size: number } | null } | null; match: { data: Float32Array; size: number } | null; asShotTemperature: number; asShotTint: number } | null> {
  const p = await rawDev(), img = await nativeImage();
  if (!p?.developLinear) return null;
  let r: { gpu: boolean; path?: string; basePath?: string; cubePath?: string; cubeSize?: number; lutAmount?: number; fx?: { soft: number; blur: number; lowfi: number }; lowfiCubePath?: string; lowfiCubeSize?: number; matchCubePath?: string; matchCubeSize?: number; asShotTemperature: number; asShotTint: number } | null = null;
  try {
    r = await p.developLinear({ path, look, w, h, bw, bh });
    if (!r.gpu || !r.path || !r.basePath) return { gpu: false, asShotTemperature: r.asShotTemperature, asShotTint: r.asShotTint };
    const buf = async (f: string) => (await fetch(fileSrc(f))).arrayBuffer();
    const [lb, bb, cb, fb, mb] = await Promise.all([buf(r.path), buf(r.basePath), r.cubePath ? buf(r.cubePath) : Promise.resolve(null), r.lowfiCubePath ? buf(r.lowfiCubePath) : Promise.resolve(null), r.matchCubePath ? buf(r.matchCubePath) : Promise.resolve(null)]);
    const lin = new Uint16Array(lb), base = new Uint16Array(bb);
    if (lin.length !== w * h * 4 || base.length !== bw * bh * 4) return null;
    /* 拍照時套的濾鏡色彩表（size³ 個 RGBA Float32）：GPU 照原生同一份表查 */
    let cube: { data: Float32Array; size: number; amount: number } | null = null;
    if (cb && r.cubeSize) {
      const data = new Float32Array(cb);
      if (data.length !== r.cubeSize ** 3 * 4) return null;
      cube = { data, size: r.cubeSize, amount: r.lutAmount ?? 1 };
    }
    /* 拍照時開的相機特效（柔光、模糊、低保真），低保真另外帶它的色彩表 */
    let fx: { soft: number; blur: number; lowfi: number; lowfiCube: { data: Float32Array; size: number } | null } | null = null;
    if (r.fx) {
      let lowfiCube: { data: Float32Array; size: number } | null = null;
      if (fb && r.lowfiCubeSize) { const d = new Float32Array(fb); if (d.length !== r.lowfiCubeSize ** 3 * 4) return null; lowfiCube = { data: d, size: r.lowfiCubeSize }; }
      fx = { ...r.fx, lowfiCube };
    }
    /* 跟 Apple 成像對齊的對應表（相機拍的 RAW 才有） */
    let match: { data: Float32Array; size: number } | null = null;
    if (mb && r.matchCubeSize) { const d = new Float32Array(mb); if (d.length !== r.matchCubeSize ** 3 * 4) return null; match = { data: d, size: r.matchCubeSize }; }
    return { gpu: true, lin, base, cube, fx, match, asShotTemperature: r.asShotTemperature, asShotTint: r.asShotTint };
  } catch { return null; }
  finally { if (r) for (const f of [r.path, r.basePath, r.cubePath, r.lowfiCubePath, r.matchCubePath]) if (f) img?.remove({ path: f }).catch(() => {}); }
}
/** 原尺寸、完整品質（存檔用）：檔案網址。失敗回 null */
export async function rawDevelopFull(path: string, b: RawBaseParams, look: RawLook | null, format: 'jpeg' | 'tiff16' = 'jpeg'): Promise<string | null> {
  const p = await rawDev();
  if (!p?.developFull) return null;
  try { const r = await p.developFull({ path, params: rawParams(b), look, format }); const u = fileSrc(r.path); rememberNativePath(u, r.path); return u; }
  catch { return null; }
}

/** 原尺寸沖出來多大（不解碼；舊版 App 沒有這支回 null） */
export async function rawDevelopSize(path: string, b: RawBaseParams, look: RawLook | null): Promise<{ width: number; height: number } | null> {
  const p = await rawDev();
  if (!p?.developSize) return null;
  try { const r = await p.developSize({ path, params: rawParams(b), look }); return r.width > 0 && r.height > 0 ? r : null; }
  catch { return null; }
}
/** 編輯器存 RAW：沖洗、構圖、調色（或網頁成品補色）、日期、編碼、拍攝資訊一次在原生做完。
 *  回傳原生成品檔（呼叫端負責刪）；舊版 App 沒有這支、任何一步失敗都回 null */
export async function rawDevelopRender(path: string, b: RawBaseParams, look: RawLook | null, o: {
  srcW: number; srcH: number; format: 'jpeg' | 'heic' | 'heic10' | 'png'; quality?: number; keepGamut?: boolean;
  cubePath?: string; cubeSize?: number; basePath?: string; homography?: number[]; outW?: number; outH?: number; date?: string; preview?: number;
  /** 12/12：銳化、顆粒、彩噪 II、陰影／亮部（localBase…）、遮色片（masks）—— 要原生 capabilities().rawExtras */
  extras?: Record<string, unknown>;
}): Promise<{ path: string; width: number; height: number; previewPath?: string } | null> {
  const p = await rawDev();
  if (!p?.developRender) return null;
  try { const { extras, ...rest } = o; return await p.developRender({ path, params: rawParams(b), look, quality: 1, keepGamut: true, ...rest, ...(extras || {}) }); }
  catch { return null; }
}

/** 沖洗畫面目前那一格 → 網頁用的網址（退場時當定格圖）；拿不到回 null */
export async function rawEditorSnapshot(): Promise<string | null> {
  const p = await rawEditor(); const img = await nativeImage();
  if (!p?.snapshotEditor) return null;
  try {
    const r = await p.snapshotEditor();
    if (!r?.path) return null;
    const blob = await (await fetch(fileSrc(r.path))).blob();
    img?.remove({ path: r.path }).catch(() => {});
    return URL.createObjectURL(new Blob([blob], { type: 'image/jpeg' }));
  } catch { return null; }
}
/** 輸出的檔案 → 網頁用的網址（讀完就把暫存檔刪掉） */
export async function rawEditorExport(params: RawEditParams): Promise<string | null> {
  const p = await rawEditor(); const img = await nativeImage();
  if (!p) return null;
  try {
    const r = await p.exportEditor({ params });
    const blob = await (await fetch(fileSrc(r.path))).blob();
    img?.remove({ path: r.path }).catch(() => {});
    return URL.createObjectURL(new Blob([blob], { type: 'image/jpeg' }));
  } catch { return null; }
}

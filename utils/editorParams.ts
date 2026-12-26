/* 從 utils/editorLogic.ts 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { freshGrade, isGradeIdentity, type ColorGrade } from './colorGrade';
import { FX_DEFAULTS } from './glEffects';
import { type MaskSnap, type MaskType } from './masks';
/** RAW 照片：這幾個工具改調 raw* 欄位（由原生在 RAW 上做），網頁的那一份維持 0 */
export const RAW_TOOL: Record<string, keyof EditorParams> = { exposure: 'rawExposure', temp: 'rawTemp', tint: 'rawTint', highlights: 'rawHighlights', shadows: 'rawShadows' };
export const rawKeyOf = (p: EditorParams) => [p.rawExposure || 0, p.rawTemp || 0, p.rawTint || 0, p.rawHighlights || 0, p.rawShadows || 0].join(',');
export interface Point { x: number; y: number; }

export interface Curves {
  rgb: Point[];
  r: Point[];
  g: Point[];
  b: Point[];
}

export interface EditorParams {
  /** RAW 照片：曝光、色溫、色調、高光、陰影由原生在 RAW 上做（見 raw prop）。一般照片永遠是 0 */
  rawExposure?: number; rawTemp?: number; rawTint?: number; rawHighlights?: number; rawShadows?: number;
  brightness: number;
  exposure: number; contrast: number; highlights: number; shadows: number;
  /** Lightroom 白色／黑色 */
  whites: number; blacks: number;
  temp: number; tint: number; sat: number; vib: number;
  sharpen: number; grain: number; soft: number; softThreshold: number;
  softRadius: number; softColor: number; lutAmount: number;
  vignette: number; blur: number; colorNoise: number; colorNoise2: number;
  leakOpacity: number; leakAngle: number; leakHue: number;
  fringeIntensity: number; fringeHue: number; fringeSize: number; fringeFeather: number;
  curves: Curves;
  hsl: HslAdjust;
  /** 色輪（Log／一級調色／HDR），見 utils/colorGrade */
  grade?: ColorGrade;
  maskExposure: number;
  maskBrightness: number;
  maskContrast: number;
  maskHighlights: number;
  maskWhites: number;
  maskBlacks: number;
  maskShadows: number;
  maskTemp: number;
  maskTint: number;
  maskSat: number;
  maskVib: number;
  maskCreated: boolean;
  /* GLSL 特效的參數（強度 + 各自的細項），由 utils/glEffects.ts 的 FX_DEFS 定義。
     用樣板字面值的索引簽章只收 fx 開頭的鍵 —— 其他欄位打錯字照樣會被抓出來。 */
  [fxKey: `fx${string}`]: number;
  maskCx: number;
  maskCy: number;
  maskAngle: number;
  maskD: number;
  maskShowOverlay: boolean;
  /* ── 多個遮色片（見 utils/masks）：上面那組 mask* 是「目前選中的那一個」，masks 存全部 ── */
  maskId?: string;
  maskAutoV?: number;
  maskType?: MaskType;
  maskInvert?: boolean;
  maskRx?: number; maskRy?: number; maskFeather?: number;
  maskStrokes?: MaskSnap['maskStrokes']; maskBrushSize?: number; maskBrushFeather?: number; maskBrushFlow?: number; maskBrushErase?: boolean;
  maskColors?: MaskSnap['maskColors']; maskColorRange?: number; maskColorSmooth?: number;
  maskLumLo?: number; maskLumHi?: number; maskLumSmooth?: number;
  /** 明度範圍：點了照片、還沒讀到亮度的那一點（下一次重畫時換成上下限） */
  maskLumSample?: { x: number; y: number } | null;
  maskHsl?: HslAdjust | null;
  maskGrade?: any | null;
  masks?: MaskSnap[];
  maskActive?: number;
}

/* ---------------------------------------------------------------------------
   HSL（色相／飽和度／明度）

   八個色帶的中心，跟 Lightroom、Camera Raw、Capture One 用的是同一組
   （HSL 色相角）。八個中心的間距刻意不平均 —— 紅橙黃擠在 0～60 度，
   是因為膚色、夕陽、樹葉這些最常被單獨調的東西都落在那一段。

   權重用「相鄰兩個中心之間內插」算，所以任何色相的八個權重加起來一定是 1
   （partition of unity），不會有某個色相被重複調到或漏掉。內插用 smoothstep
   而不是線性 —— 在中心點上斜率是 0，色相漸層掃過去時不會出現折角。

   另外彩度接近 0 的像素色相是雜訊（atan/max-min 會亂跳），所以低彩度時
   權重整個淡出，不然灰牆、白紙上會冒出隨機的色斑。                        */
export type HslBand = { h: number; s: number; l: number };
export type HslAdjust = HslBand[];

export const HSL_BANDS = [
  { id: 'red', label: '紅', hue: 0, swatch: '#ff3b30' },
  { id: 'orange', label: '橙', hue: 30, swatch: '#ff9500' },
  { id: 'yellow', label: '黃', hue: 60, swatch: '#ffd60a' },
  { id: 'green', label: '綠', hue: 120, swatch: '#34c759' },
  { id: 'aqua', label: '青', hue: 180, swatch: '#32ade6' },
  { id: 'blue', label: '藍', hue: 240, swatch: '#0a84ff' },
  { id: 'purple', label: '紫', hue: 270, swatch: '#af52de' },
  { id: 'magenta', label: '洋紅', hue: 300, swatch: '#ff2d70' },
] as const;

/* 三根滑桿推到底時各自最多能動多少。刻意做得保守 ——
   HSL 只要一過頭就會出現色塊與斷階，寧可讓使用者多推一點。 */
/** 色相滑桿推到底時，色相最多轉幾度 */
export const HSL_MAX_HUE_SHIFT = 15;
/** 飽和度滑桿推到底時，彩度最多乘／除多少 */
export const HSL_MAX_SAT = 0.5;
/** 明度滑桿推到底時，最多往黑或白靠多少 */
export const HSL_MAX_LUM = 0.1;
export const HSL_CENTERS = Float32Array.from(HSL_BANDS.map(b => b.hue));
export const HSL_SLIDERS = [
  { key: 'h' as const, label: '色相' },
  { key: 's' as const, label: '飽和度' },
  { key: 'l' as const, label: '明度' },
];

export const DEFAULT_HSL: HslAdjust = HSL_BANDS.map(() => ({ h: 0, s: 0, l: 0 }));

export const isHslIdentity = (x: HslAdjust | undefined): boolean =>
  !x || x.every(b => b.h === 0 && b.s === 0 && b.l === 0);

export const DEFAULT_CURVES: Curves = {
  rgb: [{x:0,y:0}, {x:255,y:255}],
  r: [{x:0,y:0}, {x:255,y:255}],
  g: [{x:0,y:0}, {x:255,y:255}],
  b: [{x:0,y:0}, {x:255,y:255}]
};

/** 曲線與 HSL 的變更簽章。兩者都不是單一數字，快取要靠這個字串判斷有沒有變 */
export const toneSig = (p: EditorParams): string =>
  `${p.whites || 0},${p.blacks || 0}#` + JSON.stringify(p.curves) + '#' + JSON.stringify(p.hsl ?? DEFAULT_HSL) + '#' + (isGradeIdentity(p.grade) ? '' : JSON.stringify(p.grade));

export const DEFAULT_PARAMS: EditorParams = {
  rawExposure: 0, rawTemp: 0, rawTint: 0, rawHighlights: 0, rawShadows: 0,
  brightness: 0,
  exposure: 0, contrast: 0, highlights: 0, shadows: 0,
  whites: 0, blacks: 0,
  temp: 0, tint: 0, sat: 0, vib: 0,
  sharpen: 0, grain: 0, soft: 0, softThreshold: 80,
  softRadius: 100, softColor: 0, lutAmount: 100,
  vignette: 0, blur: 0, colorNoise: 0, colorNoise2: 0,
  leakOpacity: 0, leakAngle: 45, leakHue: 15,
  fringeIntensity: 0, fringeHue: 8, fringeSize: 10, fringeFeather: 100,
  curves: JSON.parse(JSON.stringify(DEFAULT_CURVES)),
  hsl: JSON.parse(JSON.stringify(DEFAULT_HSL)),
  grade: freshGrade(),
  maskExposure: 0,
  maskBrightness: 0,
  maskContrast: 0,
  maskHighlights: 0,
  maskWhites: 0,
  maskBlacks: 0,
  maskShadows: 0,
  maskTemp: 0,
  maskTint: 0,
  maskSat: 0,
  maskVib: 0,
  maskCreated: false,
  maskCx: 0.5,
  maskCy: 0.5,
  maskAngle: 0,
  maskD: 0.25,
  maskShowOverlay: true,
  ...FX_DEFAULTS,
};
/** 讀舊草稿、舊復原紀錄、舊預設集：補上後來才有的欄位。
 *  銳化 12/26 換了新算法：舊的已經用了銳化就維持原本的樣子；沒用到的換成新的，之後再拉就是新的。 */
export const withDefaults = (p: Partial<EditorParams>): EditorParams => {
  const out = { ...DEFAULT_PARAMS, ...p } as EditorParams;
  if (!((p as any).fxSharpen > 0)) (out as any).fxSharpenSpread = (DEFAULT_PARAMS as any).fxSharpenSpread;
  else if ((p as any).fxSharpenSpread === undefined) (out as any).fxSharpenSpread = 1;
  return out;
};

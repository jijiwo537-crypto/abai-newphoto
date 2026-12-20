/* 從 components/ImageEditor.tsx 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { freshGrade, isGradeIdentity, makeGrade, applyGrade, type ColorGrade } from './colorGrade';
import { isNative } from './native';
import { type RawLook } from './nativeCamera';
import { pickGlow } from './glowFx';
import { loadCachedLut, saveCachedLut } from './lutStore';
import { repairLutAtlas, needsLutAtlasRepair, LUT_ATLAS_REPAIR_REVISION } from './lutAtlasRepair';
import { type BakedLut } from './lutBake';
import { FX_DEFS, FX_DEFAULTS, type FxDef } from './glEffects';
import { isPhotoInteractionBusy } from './photoInteractionIdle';
import { orderEffectCards } from './effectDisplayOrder';
import { effectDetailIcon } from './effectDetailIcons';
import { makeHslFast } from './maskColour';
import { type MaskSnap, type MaskType } from './masks';
import { GeoParams } from './compose';
import type { RequestExit } from '../types';
import { processPixels, sharpenDetailRows } from './photoPixelCore';
import { makeToneStage, applyToneStage, applySaturation, makeToneFast, vibranceGain } from './photoToneMath';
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

/* iPhone 的照片選擇器關掉之後，Safari 偶爾會把整頁捲動一點點（朝著那個看不見的檔案輸入框）。
   人像／仿色的照片是照「之前量好的螢幕位置」擺的，頁面一捲就整張錯位 —— 選完圖馬上捲回原位，
   選擇器收起的動畫結束後再確認一次 */
export const resetPageScroll = () => {
  const fix = () => {
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    const se = document.scrollingElement as HTMLElement | null;
    if (se && (se.scrollTop || se.scrollLeft)) { se.scrollTop = 0; se.scrollLeft = 0; }
  };
  fix(); requestAnimationFrame(fix); setTimeout(fix, 350);
};

export type Category = 'filter' | 'adjust' | 'effects' | 'leak' | 'soft' | 'grain' | 'halation' | 'mask' | 'compose' | 'fx'
  | 'template' | 'beauty' | 'match';
/** 自己整頁接管的分頁（美顏、仿色直接用那兩個工具本身） */
export const STUDIO_CATS: Category[] = ['beauty', 'match'];
/** 已經在這一頁時再點一次不做事的分頁（舊的幾頁照舊：再點一次會回到該頁第一個工具） */
export const SELF_CONTAINED_TABS = ['template', 'beauty', 'match', 'compose'];
export type MaskDragType = 'center' | 'start' | 'end' | 'rotate' | 'create' | 'rcreate' | 'rcenter' | 'rx' | 'ry' | 'rrot' | 'paint' | 'sample' | 'pinch';
export type CurveChannel = 'rgb' | 'r' | 'g' | 'b';
export type LegacyKind = 'soft' | 'halation' | 'leak' | 'blur' | 'simple';

export interface ToolDef {
  id: string; 
  label: string;
  icon: string;
  min: number;
  max: number;
  step?: number;
}

export const MASK_TOOLS: ToolDef[] = [
  { id: 'maskBrightness', label: '亮度', icon: 'light_mode', min: -100, max: 100 },
  { id: 'maskExposure', label: '曝光', icon: 'brightness_6', min: -100, max: 100 },
  { id: 'maskContrast', label: '對比', icon: 'contrast', min: -100, max: 100 },
  { id: 'maskHighlights', label: '高光', icon: 'tone_highlights', min: -100, max: 100 },
  { id: 'maskShadows', label: '陰影', icon: 'tone_shadows', min: -100, max: 100 },
  { id: 'maskWhites', label: '白色', icon: 'tone_whites', min: -100, max: 100 },
  { id: 'maskBlacks', label: '黑色', icon: 'tone_blacks', min: -100, max: 100 },
  { id: 'maskTemp', label: '色溫', icon: 'device_thermostat', min: -100, max: 100 },
  { id: 'maskTint', label: '色調', icon: 'colorize', min: -100, max: 100 },
  { id: 'maskSat', label: '飽和度', icon: 'palette', min: -100, max: 100 },
  { id: 'maskVib', label: '自然飽和度', icon: 'color_lens', min: -100, max: 100 },
  /* 跟全圖同一個 HSL／色輪面板，只是讀寫這個遮色片自己的 maskHsl／maskGrade（Lightroom 的局部調整也有色彩分級） */
  { id: 'maskHsl', label: 'HSL', icon: 'invert_colors', min: 0, max: 0 },
  { id: 'maskGrade', label: '色輪', icon: 'grade_wheels', min: 0, max: 0 },
];

/** 五種遮色片（新增時選的那一排）與各自的參數工具（滑桿跟調整用同一根） */
export const MASK_TYPES: [MaskType, string][] = [['linear', '線性漸層'], ['radial', '放射漸層'], ['subject', '主體'], ['person', '人物'], ['color', '顏色範圍'], ['luma', '明度範圍'], ['brush', '筆刷']];
/** 自動選取要用 iOS 的影像分析：只有 App 裡有（網頁版不顯示） */
export const autoMaskSupported = () => isNative();
export const MASK_TYPE_TOOLS: Record<MaskType, ToolDef[]> = {
  linear: [],
  subject: [],
  person: [],
  radial: [{ id: 'maskFeather', label: '羽化', icon: 'feather', min: 0, max: 100 }],
  brush: [
    { id: 'maskBrushSize', label: '大小', icon: 'size', min: 1, max: 100 },
    { id: 'maskBrushFeather', label: '羽化', icon: 'feather', min: 0, max: 100 },
    { id: 'maskBrushFlow', label: '濃度', icon: 'flow', min: 1, max: 100 },
  ],
  color: [{ id: 'maskColorRange', label: '範圍', icon: 'range', min: 0, max: 100 }, { id: 'maskColorSmooth', label: '柔化', icon: 'feather', min: 0, max: 100 }],
  luma: [
    { id: 'maskLumLo', label: '下限', icon: 'lumlo', min: 0, max: 100 },
    { id: 'maskLumHi', label: '上限', icon: 'lumhi', min: 0, max: 100 },
    { id: 'maskLumSmooth', label: '平滑', icon: 'feather', min: 0, max: 100 },
  ],
};
export const MASK_TYPE_TOOL_LIST = Object.values(MASK_TYPE_TOOLS).flat();

/** 遮色片的九個調整套在一段 RGBA 像素上（跟全圖的調節同一套公式：utils/photoToneMath）。
    整張圖（CPU）跟烤 GPU 查色表（33³ 個格點）都用這一支，兩邊的顏色一模一樣。 */
export const MASK_TONE8 = new Float32Array(256);
/* 寫回 8 位元前加 ±0.375 階的固定抖動（跟 photoPixelCore 同一種）：遮色片把對比、曝光拉大時，
   平滑的天空、牆面不會出現一圈一圈的色階。表是固定的，同一張圖每次算出來都一樣。 */
export const MASK_DITHER = Float32Array.from({ length: 4096 }, (_, i) => { const x = Math.sin(i * 12.9898) * 43758.5453; return (x - Math.floor(x) - 0.5) * 0.75; });
export function maskTonePixels(data: Uint8ClampedArray, m: MaskSnap) {
  const len = data.length;
  const stage = makeToneStage({ exposure: m.maskExposure, brightness: m.maskBrightness, contrast: m.maskContrast,
    shadows: m.maskShadows, highlights: m.maskHighlights, whites: m.maskWhites || 0, blacks: m.maskBlacks || 0, temp: m.maskTemp, tint: m.maskTint, sat: m.maskSat });
  const vibVal = (m.maskVib * 0.5 * 2.5) / 100;
  const hasVib = vibVal !== 0, satK = stage.sat;
  const c3 = new Float32Array(3);
  /* 這個遮色片自己的 HSL → 色輪：接在九個調整之後，順序跟全圖一樣（HSL 在前、調色在後） */
  const hslF = makeHslFast(m.maskHsl), gradeF = makeGrade(m.maskGrade);
  // 只有曝光（線性光裡乘一個倍率）時三個色版各自獨立，可以用一張 256 格的表；
  // 色調曲線與高光肩部是保色相的（photoToneMath.hueTone），要整個顏色一起算。
  if (!stage.wb && satK === 1 && !hasVib && !stage.tone && stage.peak <= 1 && !hslF && !gradeF) {
    const t8 = MASK_TONE8;
    for (let i = 0; i < 256; i++) { applyToneStage(stage, i, i, i, c3); t8[i] = c3[0]; }
    for (let i = 0; i < len; i += 4) { const d = MASK_DITHER[(i >>> 2) & 4095]; data[i] = t8[data[i]] + d; data[i + 1] = t8[data[i + 1]] + d; data[i + 2] = t8[data[i + 2]] + d; }
    return;
  }
  const tone = makeToneFast(stage);
  for (let i = 0; i < len; i += 4) {
    tone(data[i], data[i + 1], data[i + 2], c3);
    if (satK !== 1) applySaturation(satK, c3);
    let r = c3[0], gg = c3[1], b = c3[2];
    if (hasVib) {
      const avg = (r + gg + b) * 0.33333;
      const b1 = vibranceGain(vibVal, r, gg, b);
      r = avg + (r - avg) * b1; gg = avg + (gg - avg) * b1; b = avg + (b - avg) * b1;
    }
    if (hslF || gradeF) {
      c3[0] = r < 0 ? 0 : r > 255 ? 255 : r; c3[1] = gg < 0 ? 0 : gg > 255 ? 255 : gg; c3[2] = b < 0 ? 0 : b > 255 ? 255 : b;
      if (hslF) hslF(c3);
      if (gradeF) applyGrade(gradeF, c3);
      r = c3[0]; gg = c3[1]; b = c3[2];
    }
    const d = MASK_DITHER[(i >>> 2) & 4095];
    data[i] = r + d; data[i + 1] = gg + d; data[i + 2] = b + d;
  }
}

/** 在 CPU 上逐點查一張烤好的 3D 表（三線性內插，跟 GPU 的 sampler3D 同一件事），寫回前加固定抖動 */
export function applyBakedCpu(data: Uint8ClampedArray, lut: BakedLut) {
  const N = lut.size, M = N - 1, T = lut.data, k = M / 255, N2 = N * N;
  for (let i = 0; i < data.length; i += 4) {
    const fr = data[i] * k, fg = data[i + 1] * k, fb = data[i + 2] * k;
    const r0 = fr < M ? fr | 0 : M - 1, g0 = fg < M ? fg | 0 : M - 1, b0 = fb < M ? fb | 0 : M - 1;
    const dr = fr - r0, dg = fg - g0, db = fb - b0;
    const o000 = (b0 * N2 + g0 * N + r0) * 3, o100 = o000 + 3, o010 = o000 + N * 3, o110 = o010 + 3;
    const o001 = o000 + N2 * 3, o101 = o001 + 3, o011 = o001 + N * 3, o111 = o011 + 3;
    const d = MASK_DITHER[(i >>> 2) & 4095];
    for (let c = 0; c < 3; c++) {
      const x00 = T[o000 + c] + (T[o100 + c] - T[o000 + c]) * dr, x10 = T[o010 + c] + (T[o110 + c] - T[o010 + c]) * dr;
      const x01 = T[o001 + c] + (T[o101 + c] - T[o001 + c]) * dr, x11 = T[o011 + c] + (T[o111 + c] - T[o011 + c]) * dr;
      const y0 = x00 + (x10 - x00) * dg, y1 = x01 + (x11 - x01) * dg;
      data[i + c] = y0 + (y1 - y0) * db + d;
    }
  }
}

/** 遮色片介面用的線條圖示（專案的 Material 圖示是子集，這幾顆自己畫）。
    畫法跟 Icon 的內嵌圖示一樣：SVG 只當「形狀」（遮罩），顏色用 currentColor 整塊填一次。
    直接用半透明的顏色畫線的話，線跟線交會、線跟實心塊重疊的地方會疊兩層變白；
    當遮罩用就只有一層，整顆圖示是均勻、不透明的線條。 */
export const MASK_GLYPH_BODY: Record<string, string> = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  linear: '<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M4 9.5h16"/><path d="M4 14.5h16" stroke-dasharray="2 2.2"/>',
  radial: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4" stroke-dasharray="2 2"/>',
  /* 主體：四個角的取景框圍著一個形狀；人物：頭與肩 */
  subject: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><path d="M8.5 16.5c0-3 1.6-5 3.5-5s3.5 2 3.5 5z"/><circle cx="12" cy="8.6" r="1.9"/>',
  person: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20.5c.6-4.2 3.6-6.6 7.5-6.6s6.9 2.4 7.5 6.6"/>',
  brush: '<path d="M14.5 4.5l5 5-7.5 7.5-5-5z"/><path d="M7 12.5c-2 0-3 1.5-3 3.2 0 1.6-.7 2.8-1.5 3.3 3.2.6 6.9-.3 7.5-3.5"/>',
  color: '<path d="M14.5 5.5l4 4-8.5 8.5H6v-4z"/><path d="M13 4l7 7"/><path d="M4 20l2-2"/>',
  luma: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="#fff" stroke="none"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M2.5 12S6 5.5 12 5.5c1.6 0 3 .4 4.2 1M21.5 12s-3.5 6.5-9.5 6.5c-1.6 0-3-.4-4.2-1"/><path d="M4 20L20 4"/>',
  invert: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="#fff" stroke="none"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5"/><path d="M10 11v5M14 11v5"/>',
  feather: '<circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="8" stroke-dasharray="1.5 2.5"/>',
  size: '<circle cx="9" cy="15" r="4"/><circle cx="15.5" cy="8.5" r="2"/>',
  flow: '<path d="M12 3.5s6 6.5 6 10.5a6 6 0 0 1-12 0c0-4 6-10.5 6-10.5z"/>',
  erase: '<path d="M8.5 19.5h11"/><path d="M5 15.5l8.5-8.5 5 5-6.5 6.5H8z"/><path d="M9.5 11l5 5"/>',
  range: '<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>',
  /* 下限／上限是一對：一條界線＋指向範圍那一側的箭頭（下限在底、往上；上限在頂、往下） */
  lumlo: '<rect x="4.5" y="4.5" width="15" height="15" rx="2.5"/><path d="M4.5 12h15v5a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 17z" fill="#fff" stroke="none"/>',
  lumhi: '<rect x="4.5" y="4.5" width="15" height="15" rx="2.5"/><path d="M4.5 12h15V7A2.5 2.5 0 0 0 17 4.5H7A2.5 2.5 0 0 0 4.5 7z" fill="#fff" stroke="none"/>',
  clearsamples: '<path d="M14.5 5.5l4 4-8.5 8.5H6v-4z"/><path d="M16 17l4 4M20 17l-4 4"/>',
  /* 收起／展開右邊那一欄 */
  fold: '<path d="M7 14.5l5-5 5 5"/>',
  unfold: '<path d="M7 9.5l5 5 5-5"/>',
  layers: '<path d="M12 4l8.5 4.5L12 13 3.5 8.5z"/><path d="M3.5 12.5L12 17l8.5-4.5"/><path d="M3.5 16.5L12 21l8.5-4.5"/>',
};
export const MASK_GLYPH_URL: Record<string, string> = Object.fromEntries(Object.entries(MASK_GLYPH_BODY).map(([k, body]) => [k,
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><g fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`)}")`]));
/* 筆刷、顏色範圍用跟其他頁一樣的圖示：筆刷＝人像的「修容」，顏色範圍＝調節的「色調」 */
export const MASK_GLYPH_ICON: Record<string, string> = { brush: 'brush', color: 'colorize' };

/** 共用「HSL 那個面板外框」的工具：同一個外框、同一個高度，彼此切換時圖片完全不動 */
export const COLOUR_PANEL_TOOLS = ['hsl', 'grade', 'maskHsl', 'maskGrade'];
export const isColourPanelTool = (id: string) => COLOUR_PANEL_TOOLS.includes(id);

export const ADJUST_TOOLS: ToolDef[] = [
  { id: 'brightness', label: '亮度', icon: 'light_mode', min: -100, max: 100 },
  { id: 'exposure', label: '曝光', icon: 'brightness_6', min: -100, max: 100 },
  { id: 'contrast', label: '對比', icon: 'contrast', min: -100, max: 100 },
  { id: 'highlights', label: '高光', icon: 'tone_highlights', min: -100, max: 100 },
  { id: 'shadows', label: '陰影', icon: 'tone_shadows', min: -100, max: 100 },
  // Lightroom 的白色／黑色：調整最亮、最暗那一端（見 utils/photoToneMath 的 endPoints）
  { id: 'whites', label: '白色', icon: 'tone_whites', min: -100, max: 100 },
  { id: 'blacks', label: '黑色', icon: 'tone_blacks', min: -100, max: 100 },
  { id: 'temp', label: '色溫', icon: 'device_thermostat', min: -100, max: 100 },
  { id: 'tint', label: '色調', icon: 'colorize', min: -100, max: 100 },
  { id: 'sat', label: '飽和度', icon: 'palette', min: -100, max: 100 },
  { id: 'vib', label: '自然飽和度', icon: 'color_lens', min: -100, max: 100 },
  { id: 'curves', label: '曲線', icon: 'show_chart', min: 0, max: 0 }, // Curves tool
  // 不能再用 gradient —— 那是下面「遮色片」分頁在用的圖標，兩個長一樣會混淆
  { id: 'hsl', label: 'HSL', icon: 'invert_colors', min: 0, max: 0 },   // HSL tool
  // 色輪：Log／一級調色／HDR 三種（達芬奇的色輪調色板）
  { id: 'grade', label: '色輪', icon: 'grade_wheels', min: 0, max: 0 },
  /* 銳化本來在特效那一排，搬過來排最後。它底層還是 GLSL 那一層算的
     （params.fxSharpen），只是入口移到調節，圖標用空心三角形。 */
  { id: 'fxSharpen', label: '銳化', icon: 'change_history', min: 0, max: 100 },
];

export const SOFT_LIGHT_TOOLS: ToolDef[] = [
  { id: 'soft', label: '強度', icon: 'blur_on', min: 0, max: 100 },
  { id: 'softThreshold', label: '範圍', icon: 'tonality', min: 0, max: 100, step: 1 },
  { id: 'softRadius', label: '擴散', icon: 'flare', min: 20, max: 100 },
  { id: 'softColor', label: '色相', icon: 'palette', min: 0, max: 100 },
];

export const HALATION_TOOLS: ToolDef[] = [
  { id: 'fringeIntensity', label: '強度', icon: 'flare', min: 0, max: 100 },
  { id: 'fringeSize', label: '擴散', icon: 'blur_on', min: 0, max: 100 },
  { id: 'fringeFeather', label: '範圍', icon: 'tonality', min: 0, max: 100 },
  { id: 'fringeHue', label: '色相', icon: 'palette', min: 0, max: 360 },
];

export const GRAIN_TOOLS: ToolDef[] = [
  { id: 'grain', label: '顆粒', icon: 'grain', min: 0, max: 100 },
  { id: 'colorNoise', label: '彩噪I', icon: 'texture', min: 0, max: 100 },
  { id: 'colorNoise2', label: '彩噪II', icon: 'texture', min: 0, max: 100 },
];

/* 特效的排列順序：
     先是原本就有的基本款（柔光→光暈→漏光→模糊→噪點→暗角→亮角），
     再依性質分組往後接：模糊動態 → 光學 → 復古質感 → 故障 → 圖形化。
   有多個參數的特效（含新加的）點下去會像柔光那樣展開自己的參數列。 */
/** 把所有特效都關掉的一組覆寫值 —— 算特效縮圖時用，讓每一格只有自己那一個效果 */
export const NO_EFFECT_PARAMS: Record<string, number> = {
  soft: 0, fringeIntensity: 0, leakOpacity: 0, blur: 0, colorNoise: 0, colorNoise2: 0,
  grain: 0, vignette: 0,
  ...Object.fromEntries(FX_DEFS.map(d => [d.id, 0])),
};

export const EFFECT_TOOLS: ToolDef[] = orderEffectCards<ToolDef>([
  /* 這三顆的強度各自對應到自己的參數（見 EFFECT_AMOUNT），範圍就是 0～100 */
  { id: 'softLight', label: '柔光', icon: 'blur_on', min: 0, max: 100 },
  { id: 'halation', label: '光暈', icon: 'flare', min: 0, max: 100 },
  { id: 'lightLeak', label: '漏光', icon: 'leak_add', min: 0, max: 100 },
  { id: 'colorNoise', label: '噪點', icon: 'grain', min: 0, max: 100 },
  /* 朦朧（原本叫「模糊」）跟後面那一組模糊類排在一起 */
  { id: 'blur', label: '朦朧', icon: 'blur_linear', min: 0, max: 100 },
  /* 暗角搬到下面跟亮角放一起了（fxVignette），這裡不再放單滑桿那顆。
     舊作品裡的 params.vignette 仍然照樣算得出來，只是不再從介面調整。 */
  /* 銳化已經搬到「調節」的最後面了，這一排不再列它 */
  /* 與拼圖圖片編輯共用完整特效清單；銳化仍只在調節中。 */
  ...FX_DEFS.filter(d => d.id !== 'fxSharpen')
    .map(d => ({ id: d.id, label: d.label, icon: d.icon, min: 0, max: 100 })),
], item => item.id);

/* 特效卡片按下去之後，上面那根滑桿要調的是「這個特效的強度」。
   柔光／光暈／漏光的強度不是卡片 id 本身，各自對應到自己的參數 ——
   沒有對到的話那根滑桿的範圍會是 0～0，看起來就是「拖不動」。 */
export const EFFECT_AMOUNT: Record<string, string> = {
  softLight: 'soft',
  halation: 'fringeIntensity',
  lightLeak: 'leakOpacity',
};
export const effectAmountId = (id: string) => EFFECT_AMOUNT[id] || id;

/** 每一張特效卡片「自己的」參數鍵 —— 一次只能套一個，切到別顆時其餘的都要歸零 */
export const EFFECT_OWN_KEYS: Record<string, string[]> = {
  softLight: ['soft'],
  halation: ['fringeIntensity'],
  lightLeak: ['leakOpacity'],
  colorNoise: ['colorNoise', 'grain', 'colorNoise2'],
  blur: ['blur'],
  ...Object.fromEntries(FX_DEFS.map(d => [d.id, [d.id]])),
};

/** 現在畫面上還有沒有「還沒合併」的特效（合併過的參數是 0，所以自然不算） */
export const hasLiveEffect = (p: any) => Object.keys(NO_EFFECT_PARAMS).some(k => (p?.[k] || 0) !== 0);

/* 發光類特效在原圖上算：定義見 utils/glowFx.ts */
/** 只留發光類、其餘（含所有顏色）都是預設：在原圖上算光用 */
export const glowOnly = (p: EditorParams): EditorParams => ({
  ...DEFAULT_PARAMS, ...NO_EFFECT_PARAMS,
  ...pickGlow(p),
} as EditorParams);

/**
 * 特效牽涉到的「所有」參數鍵 —— 強度之外，連細項也算進來
 * （柔光的門檻／半徑／色調、光暈的色相／大小／羽化、漏光的角度／色相，
 *  以及每一個新特效自己那幾根）。
 *
 * 點一張特效卡片＝從頭來過：整組回到預設值，而不是只把強度歸位 ——
 * 不能只重設強度，不然上一次在細項面板裡調過的東西會留著，
 * 於是「同一顆特效點兩次」得到的結果不一樣。
 */
export const EFFECT_ALL_KEYS: string[] = Array.from(new Set([
  ...Object.keys(NO_EFFECT_PARAMS),
  'softThreshold', 'softRadius', 'softColor',
  'leakAngle', 'leakHue',
  'fringeHue', 'fringeSize', 'fringeFeather',
  ...FX_DEFS.flatMap(d => d.params.map(p => p.id)),
]));

/** 把所有特效參數（含細項）整組打回預設值 */
export const resetAllEffectParams = (base: any) => {
  const out = { ...base };
  for (const k of EFFECT_ALL_KEYS) out[k] = (DEFAULT_PARAMS as any)[k] ?? 0;
  return out;
};

/** 卡片 → 它的細項面板是哪一個分頁（沒有的就是沒有細項可調） */
export const EFFECT_DETAIL_CAT: Record<string, 'soft' | 'leak' | 'halation' | 'fx'> = {
  softLight: 'soft',
  lightLeak: 'leak',
  halation: 'halation',
};

/** 任何一個 fx 鍵 → 它屬於哪個特效（強度鍵本身也對應到自己） */
export const FX_OWNER: Record<string, FxDef> = (() => {
  const m: Record<string, FxDef> = {};
  for (const d of FX_DEFS) {
    m[d.id] = d;
    for (const p of d.params) m[p.id] = d;
  }
  return m;
})();

/** 新特效自己的參數列（強度 + 細項），對應 FX_DEFS */
export const FX_TOOLS: Record<string, ToolDef[]> = Object.fromEntries(
  FX_DEFS.map(d => {
    // 設了 rootParam 的特效沒有「強度」（固定 100）：第一根改成它的那個參數。
    const root = d.rootParam ? d.params.find(x => x.id === d.rootParam) : null;
    return [d.id, [
    root ? { id: root.id, label: d.rootLabel ?? root.label, icon: effectDetailIcon(root.label, root.icon), min: root.min, max: root.max, step: root.step }
      : { id: d.id, label: '強度', icon: effectDetailIcon('強度', d.icon), min: 0, max: 100 },
    // hidden 的那幾根不給調整（值永遠是預設），介面上就不要出現
    ...d.params.filter(p => !p.hidden)
      .map(p => ({ id: p.id, label: p.label, icon: effectDetailIcon(p.label, p.icon), min: p.min, max: p.max, step: p.step })),
  ] as ToolDef[]];
  }),
);

/** 最外層那根滑桿要改調哪一個參數（沒設就是調「強度」）。
    來源是 FX_DEFS 的 rootParam，跟拼圖那邊讀同一份定義。 */
export const FX_ROOT_PARAM: Record<string, ToolDef> = Object.fromEntries(
  FX_DEFS.filter(d => d.rootParam).map(d => {
    const p = d.params.find(x => x.id === d.rootParam)!;
    return [d.id, { id: p.id, label: d.rootLabel ?? p.label, icon: effectDetailIcon(p.label, p.icon), min: p.min, max: p.max, step: p.step } as ToolDef];
  }),
);

export const LEAK_TOOLS: ToolDef[] = [
  { id: 'leakOpacity', label: '強度', icon: 'opacity', min: 0, max: 100 },
  { id: 'leakAngle', label: '角度', icon: 'rotate_right', min: 0, max: 360 },
  { id: 'leakHue', label: '色相', icon: 'palette', min: 0, max: 360 },
];

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  let r, g, b;
  if (s === 0) {
      r = g = b = l; 
  } else {
      const hue2rgb = (p: number, q: number, t: number) => {
          if (t < 0) t += 1;
          if (t > 1) t -= 1;
          if (t < 1 / 6) return p + (q - p) * 6 * t;
          if (t < 1 / 2) return q;
          if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
          return p;
      };
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue2rgb(p, q, h + 1 / 3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1 / 3);
  }
  return [(r * 255 + 0.5) | 0, (g * 255 + 0.5) | 0, (b * 255 + 0.5) | 0];
}
/* 快取鍵用短 id 代表照片，不用來源字串：data: 網址有好幾 MB，每格滑桿都把它串進鍵裡，一格就要多花約 15ms */
export const SRC_IDS = new Map<string, number>();
export const IDENTITY_BASE_LUT = Uint8Array.from({ length: 256 }, (_, i) => i);
export const IDENTITY_CURVE_LUTS = { rgb: IDENTITY_BASE_LUT, r: IDENTITY_BASE_LUT, g: IDENTITY_BASE_LUT, b: IDENTITY_BASE_LUT };
/** 濾鏡（強度 100）烤色表用的那條管線：點濾鏡時整顆一次烤（filmTex）、空檔時分段預先烤，兩邊一定是同一條 */
export const filmBakeRun = (film: Uint8ClampedArray, filmSize: number) => {
  const pFilm = { ...DEFAULT_PARAMS, lutAmount: 100, curves: DEFAULT_CURVES, hsl: DEFAULT_PARAMS.hsl } as EditorParams;
  return (bs: Uint8ClampedArray, bd: Uint8ClampedArray, bw: number, bh: number) => processPixels(bs, bd, bw, bh, pFilm, film, filmSize, IDENTITY_BASE_LUT, null, false, IDENTITY_CURVE_LUTS);
};

/* 銳化細節：跟存檔的多執行緒那條（utils/pixelParallel）用同一支，整張一次算 */
export function precomputeSharpenDetail(sourceData: Uint8ClampedArray, w: number, h: number): Int8Array {
  return sharpenDetailRows(sourceData, w, 0, 0, h, h);
}

export const patternIds = new WeakMap<object, number>();
export function generateNoisePattern(type: 'grain' | 'color', size: number = 512): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const imgData = ctx.createImageData(size, size);
    const data = imgData.data;
    const len = data.length;
    
    for (let i = 0; i < len; i += 4) {
        if (type === 'grain') {
            const v = (Math.random() * 255) | 0;
            data[i] = v; data[i+1] = v; data[i+2] = v;
        } else {
            data[i] = (Math.random() * 255) | 0;
            data[i+1] = (Math.random() * 255) | 0;
            data[i+2] = (Math.random() * 255) | 0;
        }
        data[i+3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas;
}

/**
 * 每一顆濾鏡點下去時的預設強度。
 *
 * 這件事本來是靠比對檔名決定的（url.includes('IMG_9026') 之類）。
 * 濾鏡檔改名成 f1…f23 之後那些比對就通通對不上，所有濾鏡都變成 100 ——
 * 看起來就是「每一顆都比較濃」。改成直接用濾鏡 id 對照，
 * 以後換檔名、換圖床都不會再影響到強度。
 *
 * 沒列在這裡的就是 100。
 */
/* 這份表搬到 utils/photoFx 共用了 —— 拼圖那邊挑同一顆濾鏡要有同樣的濃淡。
   這裡沿用同一份（見檔頭的 import），行為一個字都沒有變。 */


export interface ImageEditorProps {
  /** 從歷史紀錄點開來的那一筆的 key。再記一次的時候沿用它＝更新同一筆 */
  histKey?: string | null;
  imageSrc: string;
  /** 批量編輯：這次匯入的所有照片。沒給或只有一張時，就是一般的單張介面。 */
  batchSrcs?: string[];
  /** 批量編輯裡按「新增」：再挑照片接進來 */
  onAddPhotos?: () => void;
  lutList: { id: string, name: string, url: string }[];
  onSave: (newSrc: string) => void;
  onCancel: (keepDraft?: boolean) => void;
  onHome?: () => void;
  onRequestExit?: RequestExit;
  onImportNew?: () => void;
  originalFile?: File | null;
  /** 接續上次時把存下來的參數餵回來（跳出應用再回來用的） */
  initialState?: { params?: EditorParams; geo?: GeoParams; selectedLutIdx?: number; fx?: any; history?: { items: any[]; idx: number }; batch?: any; __histKey?: string | null } | null;
  /** 只有主頁直接進入的獨立編輯器使用：縮短底部分頁列的空白，但保留完整圖標與文字。 */
  compactBottomBar?: boolean;
  /** 主頁進來的編輯：分類列可以左右滑，多了模板、人像、仿色、文字、圖形、符號、圖片 */
  fullTabs?: boolean;
  /** 開機預熱用的隱形編輯器：完全不碰草稿（以前它每秒自動存檔，會用預熱小圖蓋掉使用者真正的草稿、
      還把「有草稿」的標記刪掉 —— 首頁問了「繼續編輯」，按下去卻什麼都讀不到） */
  prewarm?: boolean;
  /** 這張有 RAW（相機底片模式拍的）：曝光、色溫、色調、高光、陰影改由原生在 RAW 的資料上做（16 位元、保留亮部），
      沖出來的圖當底圖，其他調整照舊疊在上面；存檔時由原生從 RAW 原尺寸重新沖 */
  raw?: { path: string; protectEV: number; look: RawLook | null; editLut?: number } | null;
  /** 批量裡的 RAW：照片網址 → 它的 RAW 檔。這幾張的曝光、色溫、色調、高光、陰影一樣在 RAW 上做 */
  rawMap?: Record<string, { path: string; protectEV: number; look: RawLook | null; editLut?: number }>;
  /** 存檔時印上的日期戳記（相機拍的有日期的照片：編輯的是沒印日期的那張） */
  stampDate?: string;
}

/** 草稿裡留幾步復原紀錄（太多步、每步都是整份參數，存起來沒必要） */
export const DRAFT_HISTORY_MAX = 60;
/* ── 接續草稿時的資料檢查 ──
   草稿是存在手機裡的資料，可能是舊版存的、也可能存到一半被打斷。任何一項格式不對就當作沒有（不套用），
   絕不能讓它在畫面繪製時出錯（那會整個白畫面）。 */
export const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
export const safeClone = <T,>(v: T, fallback: T): T => { try { return v == null ? fallback : JSON.parse(JSON.stringify(v)); } catch { return fallback; } };
/** 一份「某張照片的調整」看起來是完整的：要有參數與構圖 */
export const validSnap = (v: unknown) => isObj(v) && isObj(v.params) && isObj(v.geo) && typeof v.selectedLutIdx === 'number';
/** 只留下格式正確、而且是這一批裡的（第幾張在範圍內）那些 */
export const cleanIndexed = (v: unknown, n: number, ok: (x: unknown) => boolean): Record<number, any> => {
  const out: Record<number, any> = {};
  if (!isObj(v)) return out;
  for (const [k, x] of Object.entries(v)) { const i = Number(k); if (Number.isInteger(i) && i >= 0 && i < n && ok(x)) out[i] = safeClone(x, null); }
  return out;
};
export const validHistoryItem = (v: unknown) => isObj(v) && isObj(v.params) && typeof v.selectedLutIdx === 'number';
/* ── 每張照片各自的復原紀錄（批量編輯）──
   切走時把這張的紀錄存起來、切回來還原。以前切一次就清空，批量裡只有「剛切過去、又動過」的那一張能復原。
   每張最多留 HIST_STASH_MAX 步（一步是一整份參數，二十張全留 500 步會白白吃記憶體）；存進草稿的更少。 */
export const HIST_STASH_MAX = 100;
export const DRAFT_OTHER_HISTORY_MAX = 30;
export type HistStash = { items: HistoryItem[]; idx: number };
/** 取一段長度不超過 max、一定包含目前那一步（idx）的連續區段，盡量靠近最新 */
export const windowOf = <T,>(items: T[], idx: number, max: number): { items: T[]; idx: number } => {
  const s = Math.min(Math.max(0, items.length - max), Math.max(0, idx));
  return { items: items.slice(s, s + max), idx: idx - s };
};
/** 還原時只留「來源清單跟現在一樣」的那一段（中間有人加照片、刪照片、合併過，更早的那幾步要退回舊清單，不能亂套） */
export const fitHistoryToList = (st: HistStash, list: string[]): HistStash | null => {
  if (!st || !Array.isArray(st.items) || !st.items.length || !st.items.every(validHistoryItem)) return null;
  const key = list.join('\n');
  let from = 0;
  for (let k = st.items.length - 1; k >= 0; k--) {
    const sr = st.items[k].srcs;
    if (sr && sr.join('\n') !== key) { from = k + 1; break; }
  }
  const idx = Math.max(0, Math.min(st.items.length - 1, Number(st.idx) || 0));
  if (idx < from) return null;
  return { items: st.items.slice(from).map(it => ({ ...it, params: { ...DEFAULT_PARAMS, ...it.params } as EditorParams, srcs: [...list] })), idx: idx - from };
};
export interface HistoryItem {
  params: EditorParams;
  selectedLutIdx: number;
  /** 構圖是幾何操作，跟色彩參數分開存，撤銷時才不會只回復一半 */
  geo?: GeoParams;
  /** 這一步當下的來源圖清單。合併會把烤好的圖換成新來源，
      撤銷時要連來源一起換回去，不然只回復參數＝那一層永遠留在圖上。 */
  srcs?: string[];
  isSoftActive: boolean;
  isBlurActive: boolean;
  isGrainActive: boolean;
  isHalationActive: boolean;
  softManuallyAdjusted: boolean;
  blurManuallyAdjusted: boolean;
  grainManuallyAdjusted: boolean;
  halationManuallyAdjusted: boolean;
}

export interface BufferSet {
    /** 交給顏色那一段的像素：沒有發光類特效時就是原圖；有的話是「原圖＋光」
        （見 syncGlowSource）。 */
    source: Uint8ClampedArray | null;
    /** 原圖本身（第一次需要時從 source 記下來） */
    original?: Uint8ClampedArray | null;
    /** source 目前是哪一組發光參數算出來的（'' ＝ 原圖） */
    glowKey?: string;
    dest: Uint8ClampedArray | null;
    shared: Uint8ClampedArray | null;
    lutted: Uint8ClampedArray | null;
    lut0: Uint8ClampedArray | null;
    lut100: Uint8ClampedArray | null;
    temp: Uint8ClampedArray | null;
    sharpenDetail: Int8Array | null;
    w: number;
    h: number;
}

export interface FastSliderProps {
    value: number; min: number; max: number; step: number; 
    toolId: string; label: string; snapZero: boolean;
    onUpdate: (id: string, val: number) => void;
    onInteractStart: () => void;
    onInteractEnd: () => void;
    onReset: (e: any, id: string) => void;
    onValueClick?: (id: string) => void;
    disabled?: boolean;
    softActive?: boolean;
    onToggleSoft?: () => void;
    blurActive?: boolean;
    onToggleBlur?: () => void;
    grainActive?: boolean;
    onToggleGrain?: () => void;
    halationActive?: boolean;
    onToggleHalation?: () => void;
    maskShowOverlay?: boolean;
    onToggleMaskOverlay?: () => void;
    onClearMask?: () => void;
    isMaskCategory?: boolean;
    /** 遮色片還沒建立：按鈕照樣顯示，但不能按 */
    maskLocked?: boolean;
    /** 排得緊一點：HSL 一次要放三根，用原本的間距會把下面的工具列擠出畫面 */
    compact?: boolean;
    /** 有細項可以調的話，數值右邊會多一顆編輯鍵，按了展開那個特效的全部滑桿 */
    onEdit?: () => void;
    /** 更緊：特效細項一次要排到四排、而且兩根並排。
        除了字級與軌道高度再收一點，最重要的是左右不外擴 ——
        一般的滑桿刻意向外多長 32px 讓手指可以按到螢幕邊緣，
        兩根並排時那個外擴會互相重疊，中間就會按錯根。 */
    dense?: boolean;
}

export const formatExifDate = (rawDateStr: string): string => {
  if (!rawDateStr || rawDateStr === '未知' || rawDateStr === '-') return '-';
  // 標準 EXIF 日期格式是 YYYY:MM:DD HH:MM:SS 或類似格式
  const regex = /^(\d{4})[-:](\d{2})[-:](\d{2})\s+(\d{2}):(\d{2})/;
  const match = rawDateStr.trim().match(regex);
  if (match) {
    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    const day = parseInt(match[3], 10);
    const hour = parseInt(match[4], 10);
    const minute = match[5];
    
    let period = '';
    let displayHour = hour;
    if (hour === 0) {
      period = '凌晨';
      displayHour = 12;
    } else if (hour < 5) {
      period = '凌晨';
      displayHour = hour;
    } else if (hour < 8) {
      period = '早上';
      displayHour = hour;
    } else if (hour < 11) {
      period = '上午';
      displayHour = hour;
    } else if (hour < 13) {
      period = '中午';
      displayHour = hour;
    } else if (hour < 18) {
      period = '下午';
      displayHour = hour - 12;
    } else {
      period = '晚上';
      displayHour = hour - 12;
    }
    
    return `${year}年${month}月${day}日 ${period}${displayHour}:${minute}`;
  }
  
  try {
    const date = new Date(rawDateStr.replace(/:/g, (match, offset) => offset < 10 ? '-' : ':'));
    if (!isNaN(date.getTime())) {
      const year = date.getFullYear();
      const month = date.getMonth() + 1;
      const day = date.getDate();
      const hour = date.getHours();
      const minute = String(date.getMinutes()).padStart(2, '0');
      
      let period = '';
      let displayHour = hour;
      if (hour === 0) {
        period = '凌晨';
        displayHour = 12;
      } else if (hour < 5) {
        period = '凌晨';
        displayHour = hour;
      } else if (hour < 8) {
        period = '早上';
        displayHour = hour;
      } else if (hour < 11) {
        period = '上午';
        displayHour = hour;
      } else if (hour < 13) {
        period = '中午';
        displayHour = hour;
      } else if (hour < 18) {
        period = '下午';
        displayHour = hour - 12;
      } else {
        period = '晚上';
        displayHour = hour - 12;
      }
      return `${year}年${month}月${day}日 ${period}${displayHour}:${minute}`;
    }
  } catch (e) {}

  return rawDateStr;
};

/**
 * 濾鏡解好的立方體資料，以及正在下載中的那幾顆。
 *
 * 一定要放在模組層、不能放在元件的 useRef 裡：編輯器每次開關都是一個新的元件實體，
 * 放在裡面等於「每進一次編輯器就把 24 顆濾鏡重新下載＋重新解一次」。
 * 內容只跟濾鏡檔本身有關，跟哪一張照片、哪一次編輯都無關，所以整個 App 共用一份就好。
 */
export const LUT_CACHE: Record<string, { data: Uint8ClampedArray; size: number }> = {};
export const LUT_LOADING: Record<string, Promise<void>> = {};
/** 真的還在下載／解碼中的濾鏡（失敗或完成就拿掉）：重畫只在這段期間等它 */
export const LUT_IN_FLIGHT = new Set<string>();

/* ---- 按鈕縮圖 -------------------------------------------------------------
   縮圖不走 data URL，直接把畫布畫到畫布上：
     - 少一次 PNG 編碼（量到 25 張 128×152 要 22ms）
     - 更重要的是少一次解碼 —— <img> 換 src 之後要等瀏覽器把新圖解好才會換上去，
       中間那一下就是「縮圖突然抖一下」。畫布是同一個節點改內容，不會有這個空檔。
   省下來的成本全部拿去提高解析度。                                          */

/** 縮圖的倍率：跟著螢幕的實際像素密度走，最多 3 倍（手機幾乎都是 2 或 3） */
export const THUMB_DPR = (() => {
  const d = typeof window !== 'undefined' ? (window.devicePixelRatio || 2) : 2;
  return Math.min(3, Math.max(2, Math.round(d)));
})();

/** sig：這一格是照哪一組條件算出來的，一樣就不用重算 */
export type ThumbEntry = { cvs: HTMLCanvasElement; pixels?: ImageData; v: number; sig: string; pending?: number };

/* 前後對比用的原圖（以像素陣列為鑰匙：換照片、合併後陣列換成新的，自然對不上、重做；舊的跟著陣列一起被回收） */
export const compareBitmaps = new WeakMap<Uint8ClampedArray, ImageBitmap>();
export const comparePending = new WeakSet<Uint8ClampedArray>();
export const compareOrder: { px: WeakRef<Uint8ClampedArray>; bmp: ImageBitmap }[] = [];
export function prepareCompareBitmap(px: Uint8ClampedArray | null | undefined, w: number, h: number): void {
  if (!px || !w || !h || px.length !== w * h * 4 || compareBitmaps.has(px) || comparePending.has(px) || typeof createImageBitmap !== 'function') return;
  comparePending.add(px);
  let data: ImageData;
  try { data = new ImageData(px, w, h); } catch { comparePending.delete(px); return; }
  /* 不預乘透明度、不做色彩轉換：貼出來的每個像素跟 putImageData 那條一模一樣 */
  createImageBitmap(data, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    .then(bmp => {
      compareBitmaps.set(px, bmp);
      /* 只留最近兩張：舊的像素陣列若還被別處留著，點陣圖也會一起留著（12/12 連存每次多 9MB）。
         關掉的點陣圖寬高變 0，使用處會自動改回當場貼，畫面一樣 */
      compareOrder.push({ px: new WeakRef(px), bmp });
      while (compareOrder.length > 2) { const o = compareOrder.shift()!; const k = o.px.deref(); if (k && compareBitmaps.get(k) === o.bmp) compareBitmaps.delete(k); try { o.bmp.close(); } catch { /* 已關 */ } }
    }, () => { /* 做不出來就照舊當場貼 */ })
    .finally(() => comparePending.delete(px));
}

/** 12/15 re80：前後對比點陣圖放在模組層，離開修圖後還留著（19MB），疊上下一個工具被 iOS 關掉 → 離開時全部關掉 */
export function dropCompareBitmaps(): void { for (const o of compareOrder.splice(0)) { const k = o.px.deref(); if (k) compareBitmaps.delete(k); try { o.bmp.close(); } catch { /* 已關 */ } } }
export const thumbWorkerLuts = new Set<string>();
/* 系統說記憶體不夠、而且沒有開著的編輯器時：主執行緒那份也只留縮圖列最前面 8 顆（導入時預先算縮圖要用），其他的之後用到再讀
   （讀回來走本機快取，不用重新下載）。編輯器開著時一顆都不動：畫面上正在用 */
/* 專業測試「滑桿不夠順」時要知道慢在哪一段：每一格整條繪製、GLSL 特效各花多少（只留最近 2000 筆） */
export const qaStat = (k: string, ms: number) => {
  const g = ((globalThis as any).__globalCompStats ||= { render: [], fx: [] }) as Record<string, number[]>;
  const a = (g[k] ||= []); a.push(ms); if (a.length > 2000) a.splice(0, a.length - 2000);
};
export type PreThumbs = { at: number; W: number; H: number; px: Map<string, Uint8ClampedArray> };
/** 已經先放上去的預先縮圖（鍵＝縮圖倉庫的鍵）：真正的縮圖算好時拿來比對 */
export const preThumbPx = new Map<string, Uint8ClampedArray>();
/** 兩張縮圖像素幾乎一樣（平均每個顏色差不到 1 階）：肉眼不可能分辨 */
export function thumbsAlike(a: Uint8ClampedArray, b: Uint8ClampedArray): boolean {
  if (a.length !== b.length) return false;
  let sum = 0, n = 0;
  for (let i = 0; i < a.length; i += 4) { sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); n += 3; }
  return sum / n < 1;
}

/** 把一顆濾鏡的查色表準備好（先問本機快取，沒有才下載＋解碼），放進 LUT_CACHE。
 *  模組層：編輯器還沒打開（主頁在選照片）時就能先載，見 warmFilterThumbLuts */
export function loadLutIntoCache(lut: { id: string; url: string }): Promise<void> {
  if (!lut.url || LUT_CACHE[lut.id]) return Promise.resolve();
  if (LUT_LOADING[lut.id]) return LUT_LOADING[lut.id];
  LUT_IN_FLIGHT.add(lut.id);
  const p = (async () => {
    const cacheUrl = needsLutAtlasRepair(lut.url) ? lut.url + '#' + LUT_ATLAS_REPAIR_REVISION : lut.url;
    const cached = await loadCachedLut(lut.id, cacheUrl);
    if (cached) { LUT_CACHE[lut.id] = cached; return; }
    await new Promise<void>((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const size = img.width === img.height ? img.width / 8 : 64;
          const size2 = size * size;
          const c = document.createElement('canvas');
          c.width = img.width; c.height = img.height;
          const ctx = c.getContext('2d', { willReadFrequently: true })!;
          ctx.drawImage(img, 0, 0);
          const originalData = ctx.getImageData(0, 0, img.width, img.height).data;
          c.width = c.height = 0;
          const data = needsLutAtlasRepair(lut.url) ? repairLutAtlas(originalData, img.width, img.height).data : originalData;
          const lutData = new Uint8ClampedArray(size * size * size * 3);
          for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
            const blockX = (b % 8) * size, blockY = (b / 8 | 0) * size;
            const pxIdx = ((blockY + g) * img.width + (blockX + r)) * 4, lutIdx = (b * size2 + g * size + r) * 3;
            lutData[lutIdx] = data[pxIdx]; lutData[lutIdx + 1] = data[pxIdx + 1]; lutData[lutIdx + 2] = data[pxIdx + 2];
          }
          LUT_CACHE[lut.id] = { data: lutData, size };
          saveCachedLut(lut.id, cacheUrl, lutData, size);
        } catch { /* 解不出來：下次再試 */ }
        resolve();
      };
      img.onerror = () => resolve();
      img.src = lut.url;
    });
  })().finally(() => { LUT_IN_FLIGHT.delete(lut.id); if (!LUT_CACHE[lut.id]) delete LUT_LOADING[lut.id]; });
  LUT_LOADING[lut.id] = p;
  return p;
}

/** 等這一幀畫出來之後才開始（再加 delay）：切分頁時先讓新分頁出現，縮圖再慢慢補。
 *  回傳取消函式。 */
export function afterPaint(fn: () => void, delay = 0): () => void {
  let t = 0, dead = false;
  const r = requestAnimationFrame(() => { if (!dead) t = window.setTimeout(fn, delay); });
  return () => { dead = true; cancelAnimationFrame(r); window.clearTimeout(t); };
}

/**
 * 一格一格把縮圖算出來，每做滿約 14ms 就讓瀏覽器喘一口氣，整排算完才呼叫 done。
 * make 回傳 false 代表這一格這輪先跳過（例如濾鏡檔還沒下載完）。
 * emit 是「把已經算好的貼上畫面」，一批做完就叫一次（很便宜，只是幾個 drawImage）。
 */
export function runThumbChunks<T>(
  items: T[],
  make: (item: T) => boolean,
  emit: () => void,
  cancelled: () => boolean,
  done: () => void,
): void {
  let i = 0;
  let dirty = false;
  const flush = () => { if (dirty) { emit(); dirty = false; } };
  const step = () => {
    if (cancelled()) return;
    /* 介面進場動畫中：縮圖照樣馬上開始算（不會晚出現），但每一段只算 4ms 就讓出來，
       不會有一段長時間佔住主執行緒、讓動畫掉格；平常一段 14ms */
    const deadline = performance.now() + (isPhotoInteractionBusy() ? 4 : 14);
    while (i < items.length) {
      if (make(items[i])) dirty = true;
      i++;
      if (performance.now() >= deadline) break;
    }
    flush();
    if (i >= items.length) { done(); return; }
    setTimeout(step, 0);
  };
  step();
}

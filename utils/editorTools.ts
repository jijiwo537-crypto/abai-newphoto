/* 從 utils/editorLogic.ts 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { isNative } from './native';
import { pickGlow } from './glowFx';
import { FX_DEFS, type FxDef } from './glEffects';
import { orderEffectCards } from './effectDisplayOrder';
import { effectDetailIcon } from './effectDetailIcons';
import { type MaskType } from './masks';
import { type EditorParams, DEFAULT_PARAMS } from './editorParams';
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

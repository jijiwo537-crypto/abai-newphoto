/* 由 components/GridLayoutTool.tsx 搬出（scripts 搬移工具）：純繪圖／幾何，不碰 React，網頁與原生共用 */
import { FX_DEFS } from './glEffects';
import { orderEffectCards } from './effectDisplayOrder';


/* 特效清單跟「編輯」完全一致（順序、名稱、圖標、預設強度都是同一份），
   後面 16 顆直接從 FX_DEFS 長出來，不再自己維護第二份表。
   銳化在編輯那邊是「調節」的最後一顆，拼圖這裡的調節沒有它，所以也不列。 */
export const FX_ROOT_TOOLS: [string, string, string][] = orderEffectCards<[string, string, string]>([
  ['softLight', '柔光', 'blur_on'],
  ['halation', '光暈', 'flare'],
  ['lightLeak', '漏光', 'leak_add'],
  ['colorNoise', '噪點', 'grain'],
  ['blur', '朦朧', 'blur_linear'],
  ...FX_DEFS.filter(d => d.id !== 'fxSharpen').map(d => [d.id, d.label, d.icon] as [string, string, string]),
], item => item[0]);

/* 「每一顆卡片自己的參數鍵」改由下面的 FX_CARD_KEYS 提供 ——
   它連細項（門檻／擴散／色相…）都算進去，原本這裡只列強度。 */
/** 所有特效的強度鍵，歸零時用 */
export const FX_ALL_AMOUNTS = ['soft', 'fringeIntensity', 'leakOpacity', 'colorNoise', 'blur', 'vignette',
  ...FX_DEFS.map(d => d.id)];

/** 這一顆卡片的細項滑桿（第一根是強度，hidden 的不出現），跟編輯同一套 */
export const FX_DETAIL: Record<string, [string, string, number, number, number][]> = {
  ...Object.fromEntries(FX_DEFS.map(d => [d.id, [
    [d.id, '強度', 0, 100, 0] as [string, string, number, number, number],
    ...d.params.filter(p => !p.hidden).map(p =>
      [p.id, p.label, p.min, p.max, p.def] as [string, string, number, number, number]),
  ]])),
};

export const FX_SUB_TOOLS: Record<string, [string, string, string, number, number, number][]> = {
  softLight: [
    ['soft', '強度', 'blur_on', 0, 100, 0],
    ['softThreshold', '範圍', 'tonality', 0, 100, 80],
    ['softRadius', '擴散', 'flare', 20, 100, 100],
    ['softColor', '色相', 'palette', 0, 100, 0],
  ],
  halation: [
    ['fringeIntensity', '強度', 'flare', 0, 100, 0],
    ['fringeSize', '擴散', 'blur_on', 0, 100, 10],
    ['fringeFeather', '範圍', 'tonality', 0, 100, 100],
    ['fringeHue', '色相', 'palette', 0, 360, 8],
  ],
  lightLeak: [
    ['leakOpacity', '強度', 'opacity', 0, 100, 0],
    ['leakAngle', '角度', 'rotate_right', 0, 360, 45],
    ['leakHue', '色相', 'palette', 0, 360, 15],
  ],
};

/**
 * 所有特效參數的預設值 —— 強度歸零，細項回到出廠值。
 *
 * 跟「編輯」那邊是同一份（見 ImageEditor 的 EFFECT_ALL_KEYS／resetAllEffectParams，
 * 數字也就是 DEFAULT_PARAMS 裡的那些：柔光門檻 70、擴散 100、光暈擴散 10、
 * 羽化 100、色相 8、漏光角度 45、色相 15…）。
 *
 * 點特效卡片不能只把「別顆的強度」歸零、細項一律留著 —— 不然先在柔光的細項
 * 面板把門檻拉到 20，再去點別顆、回頭再點柔光，門檻還是 20；同一顆特效打開
 * 兩次得到不一樣的結果，跟編輯頁也對不起來。
 */
export const FX_PARAM_DEFAULTS: Record<string, number> = {
  ...Object.fromEntries(FX_ALL_AMOUNTS.map(k => [k, 0])),
  ...Object.fromEntries(FX_ROOT_TOOLS.flatMap(([id]) => (
    FX_DETAIL[id] ? FX_DETAIL[id].map(t => [t[0], t[4]] as [string, number])
      : (FX_SUB_TOOLS[id] || []).map(t => [t[0], t[5]] as [string, number])
  ))),
};

/* 從 utils/layoutLogic.ts 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { FX_DEFS } from './glEffects';
import { FX_ROOT_TOOLS, FX_DETAIL, FX_SUB_TOOLS } from './fxParamDefaults';
/* 圖片呼吸的實際參數是幅度 50～100、速度 70～250；面板仍顯示 0～100。 */
export const imageBreathAmpToUi = (amp: number) => Math.round(Math.max(0, Math.min(100, (amp - 50) * 2)));
export const imageBreathAmpFromUi = (ui: number) => 50 + Math.max(0, Math.min(100, ui)) * .5;
export const imageBreathSpeedToUi = (speed: number) => Math.round(Math.max(0, Math.min(100, (speed * 100 - 70) / 1.8)));
export const imageBreathSpeedFromUi = (ui: number) => (70 + Math.max(0, Math.min(100, ui)) * 1.8) / 100;
/* 每個浮動圖片算特效用的那張畫布（GPU context 掛在它身上）。放在依圖層編號查得到的表裡，
   面板打開特效頁時才能在「同一張」畫布上預熱 —— iPhone 上每個 GPU context 都要各自第一次真的畫過，
   管線才建好；在別張畫布預熱沒有用，第一次點那個特效還是會卡幾百毫秒。 */
export const classicFxInputs = new Map<string, HTMLCanvasElement>();
/** 已經預熱過的（圖層編號｜特效）：同一張圖同一個特效只預熱一次 */
export const warmedFx = new Set<string>();
export const classicFxInput = (id: string) => {
  let c = classicFxInputs.get(id);
  if (!c) { c = document.createElement('canvas'); classicFxInputs.set(id, c); }
  return c;
};

/* 「圖片調整」的工具清單：id / 名稱 / Material 圖標 / 範圍 / 預設值，跟「編輯」同一組 */
export const TUNE_TOOLS: [string, string, string, number, number, number][] = [
  ['brightness', '亮度', 'light_mode', -100, 100, 0],
  ['exposure', '曝光', 'brightness_6', -100, 100, 0],
  ['contrast', '對比', 'contrast', -100, 100, 0],
  ['highlights', '高光', 'tone_highlights', -100, 100, 0],
  ['shadows', '陰影', 'tone_shadows', -100, 100, 0],
  ['whites', '白色', 'tone_whites', -100, 100, 0],
  ['blacks', '黑色', 'tone_blacks', -100, 100, 0],
  ['temp', '色溫', 'device_thermostat', -100, 100, 0],
  ['tint', '色調', 'colorize', -100, 100, 0],
  ['sat', '飽和度', 'palette', -100, 100, 0],
  ['vib', '自然飽和度', 'color_lens', -100, 100, 0],
  ['opacity', '透明度', 'opacity', 0, 100, 100],
];

/** 卡片 → 外層那根「強度」滑桿實際調的參數（柔光／光暈／漏光的強度不是卡片 id 本身） */
export const FX_AMOUNT: Record<string, string> = {
  softLight: 'soft', halation: 'fringeIntensity', lightLeak: 'leakOpacity',
};
export const fxAmountId = (id: string) => FX_AMOUNT[id] || id;
/** 這顆特效卡片最外層那根滑桿是不是「強度」（0～100）：是的話回傳它調的鍵；外層是別的參數（例如馬賽克格數）回傳 null */
export const effectStrengthKey = (card: string | null | undefined): string | null =>
  !card || FX_ROOT_PARAM_IDS.has(card) ? null : fxAmountId(card);

/** 點下卡片時要套的強度，跟編輯同一組 */
export const FX_ON_AMOUNT: Record<string, number> = {
  softLight: 100, halation: 100, lightLeak: 100, colorNoise: 40, blur: 40,
  ...Object.fromEntries(FX_DEFS.map(d => [d.id, d.onAmount ?? 100])),
};

/** 最外層那根滑桿要改調哪一個參數（沒設就是調「強度」）。
    來源是 FX_DEFS 裡的 rootParam —— 兩個工具讀同一份，不會各自走味。 */
export const FX_ROOT_PARAM_IDS = new Set(FX_DEFS.filter(d => d.rootParam).map(d => d.id));
export const FX_ROOT_PARAM: Record<string, { id: string; label: string; min: number; max: number; def: number }> =
  Object.fromEntries(
    FX_DEFS.filter(d => d.rootParam).map(d => {
      const p = d.params.find(x => x.id === d.rootParam)!;
      return [d.id, { id: p.id, label: d.rootLabel ?? p.label, min: p.min, max: p.max, def: p.def }];
    }),
  );

/** 一張特效卡片「連細項在內」的所有參數鍵（第一個一定是強度） */
export const FX_CARD_KEYS: Record<string, string[]> = Object.fromEntries(
  FX_ROOT_TOOLS.map(([id]) => [
    id,
    FX_DETAIL[id] ? FX_DETAIL[id].map(t => t[0])
      : (FX_SUB_TOOLS[id] ? FX_SUB_TOOLS[id].map(t => t[0]) : [fxAmountId(id)]),
  ]),
);

export const FX_DIRECT_RANGE: Record<string, [number, number]> = {
  blur: [0, 100], colorNoise: [0, 100], vignette: [0, 200],
};

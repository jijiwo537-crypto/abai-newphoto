/* 創意拼圖的操作（純計算：目前狀態 → 要改成什麼）：網頁 CollageTool 與原生拼圖畫面呼叫同一份，
   按同一個按鈕，兩邊的結果一模一樣。呼叫端負責把結果套上去（網頁 setState、原生改作品狀態）與記復原。 */
import { AROUND, FULL, aroundK, aroundB } from './collageGeometry';
import { creativePatternCountForLayout } from './creativePhotoLayout';

const AROUND_SCALE = aroundK(1 / 3);   // 跟 CollageTool 一樣
const DEFAULT_MASK_SCALE = 0.5;        // 跟 CollageTool 一樣

export type LayoutSwitchInput = {
  layout: string; target: string; canvasRatio: string; canvasRatioBeforeFull: string | null;
  holeCount: number; holeSize: number; maskScale: number;
  /** 滿版與其他排版各記各的圖案數量 */
  fullCount: number; otherCount: number;
};
export type LayoutSwitchResult = {
  layout: string; canvasRatio: string; canvasRatioBeforeFull: string | null;
  holeCount: number; holeSize: number; maskScale: number; fullCount: number; otherCount: number;
  /** 數量沒變（含已到上限）時要在這裡重新灑一次圖案：用這組參數；數量變了則由「數量改變」那條路重新灑 */
  regenerate: { layout: string; count: number; canvasRatio?: string } | null;
  /** 什麼都不用改（點的是目前的排版，而且不是滿版） */
  unchanged: boolean;
};

/** 點了排版按鈕 target（跟 CollageTool 排版那排按鈕同一段邏輯） */
export function switchLayout(s: LayoutSwitchInput): LayoutSwitchResult {
  const t = s.target, layout = s.layout;
  let canvasRatio = s.canvasRatio, canvasRatioBeforeFull = s.canvasRatioBeforeFull;
  if (t === FULL) {
    if (layout !== FULL || canvasRatioBeforeFull === null) canvasRatioBeforeFull = s.canvasRatio;
    canvasRatio = '3:4';
  }
  const base = { layout, canvasRatio, canvasRatioBeforeFull, holeCount: s.holeCount, holeSize: s.holeSize, maskScale: s.maskScale, fullCount: s.fullCount, otherCount: s.otherCount };
  if (t === layout) return { ...base, regenerate: null, unchanged: true };
  const leavingFull = layout === FULL && t !== FULL;
  const restoredRatio = canvasRatioBeforeFull || canvasRatio;
  let fullCount = s.fullCount, otherCount = s.otherCount;
  // 滿版與其他排版各記各的數量
  if (layout === FULL) fullCount = s.holeCount;
  else if (t === FULL) otherCount = s.holeCount;
  const desiredCount = creativePatternCountForLayout(t === FULL ? fullCount : layout === FULL ? otherCount : s.holeCount, layout, t);
  if (leavingFull) { canvasRatio = restoredRatio; canvasRatioBeforeFull = null; }
  let maskScale = s.maskScale, holeSize = s.holeSize;
  if (t === AROUND) maskScale = AROUND_SCALE;
  /* 從四周包圍切回四邊那幾種時，比例回到預設的 1/2（包圍用的是自己那套刻度）；四邊之間互相切換則不動 */
  else if (layout === AROUND) maskScale = DEFAULT_MASK_SCALE;
  /* 包圍排版的圖案會再乘固定倍率縮小：進來時大小補 +10、離開時退回去（來回切換不會愈疊愈大） */
  if (t === AROUND && layout !== AROUND) holeSize = Math.min(100, holeSize + 10);
  else if (t !== AROUND && layout === AROUND) holeSize = Math.max(0, holeSize - 10);
  const regenerate = s.holeCount === desiredCount
    ? { layout: t, count: desiredCount, ...(t === FULL ? { canvasRatio: '3:4' } : leavingFull ? { canvasRatio: restoredRatio } : {}) }
    : null;
  return { layout: t, canvasRatio, canvasRatioBeforeFull, holeCount: desiredCount, holeSize, maskScale, fullCount, otherCount, regenerate, unchanged: false };
}

/* ── 佔比滑桿（遮罩佔圖片多少）：並排四種 0＝1/1、100＝1/5（分母 1＋值×0.04）；
      四周包圍 1/N＝單邊邊框佔圖片的比例，滑到最後就是邊框 0（滿版） ── */
export const AROUND_STEPS = 125;   // 跟 CollageTool 一樣
const occNum = (v: number) => v.toFixed(1).replace(/\.0$/, '');
/** 佔比的顯示文字 */
export function occupancyLabel(layout: string, maskScale: number): string {
  if (layout === AROUND) { const b = aroundB(maskScale); return b < 0.004 ? '滿版' : `1/${occNum(1 / b)}`; }
  return `1/${occNum(1 / maskScale)}`;
}
/** 滑桿目前的位置與最大值 */
export function occupancySlider(layout: string, maskScale: number): { value: number; max: number; label: string; disabled: boolean } {
  const around = layout === AROUND, max = around ? AROUND_STEPS : 100;
  const value = around
    ? Math.round(Math.max(0, Math.min(max, (1 - aroundB(maskScale)) * AROUND_STEPS)))
    : Math.round(Math.max(0, Math.min(100, (1 / maskScale - 1) * 25)));
  return { value, max, label: occupancyLabel(layout, maskScale), disabled: layout === FULL };
}
/** 滑桿值 → 佔比（maskScale） */
export function occupancyFromSlider(layout: string, v: number): number {
  return layout === AROUND ? aroundK((AROUND_STEPS - v) / AROUND_STEPS) : 1 / (1 + v * 0.04);
}

/* ── 遮罩紋理面板（跟 CollageTool 紋理那一格同一組規則）：顯示什麼、值多少、改了之後作品要改什麼 ── */
import { TEX_OPTIONS, isStripeLikeTex, gingAngleUi, gingDirOf, STRIPE_DIRS, STRIPE_N_MAX, GINGHAM_N_MAX, GINGHAM_N_DEFAULT, STRIPE_N_DEFAULT } from './pattern';
import { maskTextureSizeFromUi, maskTextureSizeToUi, maskTextureSquashFromUi, maskTextureSquashToUi } from './maskTexture';
import { maskTextureGapFromUi, maskTextureGapToUi } from './textureSpacing';
import { texDotColorFor } from './texColor';

export type TextureState = { patternType?: string; maskColor?: string; dotColor?: string | null; dotSize?: number; dotGap?: number; dotSquash?: number;
  stripeN?: number; stripeDir?: string; stripeA?: string | null; stripeB?: string | null; maskImageState?: any; layout?: string };
type TexSlider = { key: 'stripeN' | 'gingAngle' | 'dotSize' | 'dotGap' | 'dotSquash'; label: string; value: number; min: number; max: number; full?: boolean };

/** 紋理面板要畫什麼（預設值跟 CollageTool／collageSceneEnv 一樣） */
export function textureModel(st: TextureState) {
  const type = st.patternType ?? 'none', mc = st.maskColor ?? '#A8C3E6';
  const stripeLike = isStripeLikeTex(type);
  const sliders: TexSlider[] = stripeLike
    ? [{ key: 'stripeN', label: '數量', value: st.stripeN ?? STRIPE_N_DEFAULT, min: 0, max: type === 'gingham' ? GINGHAM_N_MAX : STRIPE_N_MAX },
       ...(type === 'gingham' ? [{ key: 'gingAngle' as const, label: '角度', value: gingAngleUi(st.stripeDir), min: 0, max: 100 }] : [])]
    : type === 'none' ? []
    : [{ key: 'dotSize', label: '大小', value: maskTextureSizeToUi(st.dotSize ?? maskTextureSizeFromUi(10)), min: 0, max: 100 },
       { key: 'dotGap', label: '間距', value: maskTextureGapToUi(st.dotGap ?? maskTextureGapFromUi(20)), min: 0, max: 100 },
       { key: 'dotSquash', label: '擠壓', value: maskTextureSquashToUi(st.dotSquash ?? 50), min: 0, max: 100, full: true }];
  return {
    // 自訂遮罩圖、滿版時整格藏起來
    hidden: !!st.maskImageState || st.layout === 'image-full',
    options: TEX_OPTIONS.map(([id, label]) => ({ id, label })), type, stripeLike,
    // 顏色：條紋類兩塊（一：白色、二：跟遮罩色），其他一塊（沒手動挑過就照遮罩色自動算）
    colors: stripeLike
      ? [{ key: 'stripeA', title: '條紋顏色一', color: st.stripeA || '#FFFFFF' }, { key: 'stripeB', title: '條紋顏色二', color: st.stripeB || mc }]
      : [{ key: 'dotColor', title: '紋理顏色', color: st.dotColor || texDotColorFor(mc) }],
    sliders,
    // 條紋有方向（直式／橫式）；格紋用角度取代方向
    directions: type === 'stripe' ? STRIPE_DIRS.map(([id, label]) => ({ id, label, active: (st.stripeDir ?? 'v') === id })) : null,
  };
}
/** 選了紋理種類：要改的欄位（切到格紋時條數回到格紋預設） */
export function selectTexture(st: TextureState, t: string): Partial<TextureState> {
  return { patternType: t, ...(t === 'gingham' && st.patternType !== 'gingham' ? { stripeN: GINGHAM_N_DEFAULT } : {}) };
}
/** 拖了紋理滑桿（面板上的值）：要改的欄位 */
export function textureSlider(key: TexSlider['key'], raw: number): Partial<TextureState> {
  // 網頁：擠壓連續；其他滑桿一格一格（step 1）
  const v = key === 'dotSquash' ? raw : Math.round(raw);
  switch (key) {
    case 'stripeN': return { stripeN: v };
    case 'gingAngle': return { stripeDir: gingDirOf(v) };
    case 'dotSize': return { dotSize: maskTextureSizeFromUi(v) };
    case 'dotGap': return { dotGap: maskTextureGapFromUi(v) };
    case 'dotSquash': return { dotSquash: maskTextureSquashFromUi(v) };
  }
}

/* ── 畫布比例（版面右上那排）：直式／橫式成對，按已選中的那一顆就直橫互換 ── */
export const CANVAS_RATIO_BUTTONS = [
  ['1:1', '1:1', '1:1'],
  ['3:4', '3:4', '4:3'],
  ['2:3', '2:3', '3:2'],
  ['4:5', '4:5', '5:4'],
  ['9:16', '9:16', '16:9'],
] as const;
export const ratioButtonActive = (ratio: string, portrait: string, landscape: string) => ratio === portrait || ratio === landscape;
/** 按了比例按鈕：沒選中→照照片區直橫選一個；已選中→直橫互換（1:1 不變） */
export function nextCanvasRatio(current: string, portrait: string, landscape: string, regionLandscape = false): string {
  if (!ratioButtonActive(current, portrait, landscape)) return regionLandscape ? landscape : portrait;
  return portrait === landscape ? portrait : current === portrait ? landscape : portrait;
}
/** 比例那排要畫什麼 */
export const ratioButtons = (current: string) => CANVAS_RATIO_BUTTONS.map(([label, portrait, landscape]) => ({ label, portrait, landscape, active: ratioButtonActive(current, portrait, landscape) }));

/* ── 自訂遮罩圖：上傳後的初始擺放（跟 CollageTool.handleMaskImageUpload 一樣：鋪滿遮罩那一塊） ── */
import { layoutGeometry, resolveMaskPhotoTransform } from './collageGeometry';
export function customMaskTransform(layout: string, baseW: number, baseH: number, maskScale: number, canvasRatio: any, imgW: number, imgH: number) {
  const geo = layoutGeometry(layout, baseW, baseH, maskScale, canvasRatio);
  return resolveMaskPhotoTransform(null, imgW, imgH, geo.mw, geo.mh);
}

/* ── 放底圖（匯入或更換圖片）：工作尺寸、排版／比例／圖案數量的切換、底圖在版面裡的位置
      跟 CollageTool.handleImageUpload 裡的 place 一樣 ── */
export type BasePlaceInput = {
  layout: string; canvasRatio: string; canvasRatioBeforeFull: string | null; maskScale: number;
  holeCount: number; fullCount: number; otherCount: number;
  /** 更換圖片：排版不動；第一次匯入：簡易拼圖滿版，其他右側遮罩 */
  preserveLayout: boolean; simple?: boolean;
  /** 好幾張照片排成照片區：底圖鋪滿圖片那一塊（不照單張比例） */
  grouped?: boolean;
};
export function placeBasePhoto(s: BasePlaceInput, w0: number, h0: number) {
  let bw = w0, bh = h0;
  // 為了穩定，工作解析度最多 1080px
  if (Math.max(bw, bh) > 1080) { const k = 1080 / Math.max(bw, bh); bw *= k; bh *= k; }
  bw = Math.round(bw); bh = Math.round(bh);
  const gs = Math.max(bw, bh) / 1080;
  const layout = s.layout, nextLayout = s.preserveLayout ? layout : s.simple ? FULL : 'mask-right';
  let canvasRatio = s.canvasRatio, canvasRatioBeforeFull = s.canvasRatioBeforeFull, holeCount = s.holeCount, fullCount = s.fullCount, otherCount = s.otherCount;
  if (!s.preserveLayout && nextLayout === FULL && layout !== FULL) {
    canvasRatioBeforeFull = s.canvasRatio; canvasRatio = '3:4'; otherCount = s.holeCount; holeCount = s.fullCount;
  } else if (!s.preserveLayout && nextLayout !== FULL && layout === FULL) {
    canvasRatio = s.canvasRatioBeforeFull || s.canvasRatio; canvasRatioBeforeFull = null; fullCount = s.holeCount; holeCount = s.otherCount;
  }
  const geo = layoutGeometry(nextLayout, bw, bh, s.maskScale,
    nextLayout === FULL ? '3:4' : layout === FULL && !s.preserveLayout ? (s.canvasRatioBeforeFull || s.canvasRatio) : s.canvasRatio);
  const kk = nextLayout === AROUND ? Math.max(geo.iw / Math.max(1, bw), geo.ih / Math.max(1, bh)) : 1;
  const cover = Math.max(1, geo.iw / Math.max(1, bw * kk), geo.ih / Math.max(1, bh * kk));
  const w = s.grouped ? geo.iw / kk : bw * cover, h = s.grouped ? geo.ih / kk : bh * cover;
  return {
    imageState: { baseW: bw, baseH: bh, originalW: w0, originalH: h0, globalScale: gs },
    imageTransform: { x: (geo.iw - w * kk) / (2 * kk), y: (geo.ih - h * kk) / (2 * kk), w, h },
    layout: nextLayout, canvasRatio, canvasRatioBeforeFull, holeCount, fullCount, otherCount,
  };
}

/* ── 圖案分頁（沒選中單顆圖案時：改的是整組）：跟 CollageTool 圖案那一頁同一組規則 ── */
import { patternDefaultSize } from './patternDefaults';
import { linkableType } from './collagePatternPaint';
import { PATTERN_ORDER } from './pickerOrder';
export type PatternState = { layout?: string; holeType?: string; holeSize?: number; holeCount?: number; sizeJitter?: number; holeAngle?: number;
  holeGlow?: number; holeGlowColor?: string; linkMode?: string; linkColor?: string | null; maskColor?: string; customText?: string };
/** 圖案頁要畫什麼（預設值跟 CollageTool 一樣） */
export function patternModel(st: PatternState) {
  const type = st.holeType ?? 'star', mc = st.maskColor ?? '#A8C3E6';
  return {
    patterns: PATTERN_ORDER, type, customText: st.customText ?? 'Abai', showText: type === 'text',
    sliders: [
      { key: 'holeSize', label: '大小', value: Math.round(st.holeSize ?? 25), min: 0, max: 100, step: 0 },
      { key: 'holeCount', label: '數量', value: st.holeCount ?? 15, min: 0, max: 30, step: 1 },
      { key: 'sizeJitter', label: '變化', value: st.sizeJitter ?? 0, min: 0, max: 50, step: 0 },
      { key: 'holeAngle', label: '角度', value: st.holeAngle ?? 0, min: 0, max: 360, step: 1 },
    ],
    glow: { value: st.holeGlow ?? 0, color: st.holeGlowColor || mc },
    // 連線：不支援的圖案三顆按鈕都停用；顏色沒挑過就顯示遮罩色（線在圖片上本來就是那個顏色）
    link: { supported: linkableType(type), mode: st.linkMode ?? 'none', color: st.linkColor || mc,
      modes: [{ id: 'none', label: '關閉' }, { id: 'solid', label: '實線' }, { id: 'dash', label: '虛線' }] },
  };
}
/** 選了圖案：每種圖案有自己的起始大小；四周包圍補 +10（跟排版按鈕一樣） */
export function pickPattern(layout: string, id: string, patternSizes: Record<string, number> | null = null) {
  return { holeType: id, holeSize: Math.min(100, patternDefaultSize(id, patternSizes) + (layout === AROUND ? 10 : 0)) };
}
/** 轉整組的角度：每顆有自己角度的跟著轉同樣的量 */
export function rotateAllHoles(holes: any[], oldAngle: number, newAngle: number) {
  const delta = newAngle - oldAngle;
  return holes.map(h => h.angle === undefined ? h : { ...h, angle: ((h.angle + delta) % 360 + 360) % 360 });
}

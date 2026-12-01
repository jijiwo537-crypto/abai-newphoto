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

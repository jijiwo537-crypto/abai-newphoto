/* 跨頁拼圖的操作介面（選取框的把手、白色按鈕列）永遠是固定的螢幕大小。
   頁面倍率寫在 --cross-ui（＝1／倍率），大小由 CSS 直接換算，倍率一變就跟著對，不必等 React 重畫。
   以前是畫的當下用 1／倍率 算死：開著欄位（頁面縮小）時算過一次，關掉後頁面放大回來沒人重算 → 整組變得很大（12/30 使用者）。 */
export const uiPx = (px: number) => `calc(var(--cross-ui, 1) * ${Math.round(px * 1e4) / 1e4}px)`;
export const uiBox = (px: number) => ({ width: uiPx(px), height: uiPx(px) });

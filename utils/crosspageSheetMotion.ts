/* 跨頁拼圖欄位升降的唯一時鐘：網頁面板（CSS）、預覽縮放（JS）、原生按鈕（Swift）都讀這裡。
   320 毫秒、先快後慢：一半時間就走完八成，跟系統面板的手感一致；不拖、也不會一閃就到。
   兩個控制點的 x 固定 1/3、2/3，所以進度可以直接用時間算，不必解方程式。 */
export const CROSS_SHEET_MS = 320;
export const CROSS_SHEET_CURVE = [1 / 3, .8, 2 / 3, 1] as const;
export const crossEase = (t: number) => {
  const x = Math.max(0, Math.min(1, t)), r = 1 - x;
  return 3 * r * r * x * CROSS_SHEET_CURVE[1] + 3 * r * x * x + x * x * x;
};
/** 給 CSS 用的同一條曲線 */
export const CROSS_SHEET_EASE = `cubic-bezier(.333333,${CROSS_SHEET_CURVE[1]},.666667,1)`;
/** 底部工具列（原生）進出：面板降下去的後半段就從下面滑上來；面板升起時馬上滑走。只有位移，沒有透明度 */
export const CROSS_DOCK_ENTER = { delay: 90, duration: 230, dy: 110 };
export const CROSS_DOCK_EXIT = { duration: 150, dy: 110 };

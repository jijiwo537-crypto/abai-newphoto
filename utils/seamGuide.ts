/* 跨頁拼圖：直的對齊線剛好在兩頁的分割線上時，不能疊在分割線上（看不清楚），要整條移到旁邊完整露出來。
   物件的中心在分割線哪一邊就放哪一邊；中心正好對齊分割線時，虛線就畫在分割線正中間、疊在它上面。原生 ABAIObjectLift 的 guidePlace 是同一條算式。
   所有數字同一個單位：at＝對齊線、seams＝各條分割線、center＝物件中心、seam／line＝兩條線的粗細、gap＝中間留的一個實體像素 */
export function guideBeside(at: number, seams: number[], center: number, seam: number, line: number, gap: number, near = .75): number {
  const s = seams.find(x => Math.abs(x - at) <= near); if (s === undefined) return at;
  return s + (center > s + near ? 1 : center < s - near ? -1 : 0) * (seam / 2 + gap + line / 2);
}

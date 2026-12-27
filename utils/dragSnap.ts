/** 拖動時的吸附（跨頁、創意拼圖共用）。
    規則：只移動、絕不改大小；永遠貼最近的那一條；貼住之後要拖遠一點才放開（手指微微抖動不會一下貼一下放）；
    兩條線差不多近時留在原本那一條，不會來回跳。 */
export type SnapCandidate = { d: number; line: number; key: string };
/** 放開的距離是吸住距離的幾倍 */
export const SNAP_RELEASE = 1.75;
/** 另一條線要近多少（占吸住距離的比例）才換過去 */
export const SNAP_SWITCH = .25;
export const snapCandidate = (edge: string, line: number, at: number): SnapCandidate => ({ d: line - at, line, key: `${edge}|${line.toFixed(2)}` });
export function chooseSnap(cands: SnapCandidate[], reach: number, held?: string | null): SnapCandidate | null {
  let best: SnapCandidate | null = null, keep: SnapCandidate | null = null;
  for (const c of cands) {
    const a = Math.abs(c.d);
    // 一樣近時先列的優先（中線 → 畫布邊 → 其他物件）
    if (a < reach && (!best || a < Math.abs(best.d) - 1e-6)) best = c;
    if (held && c.key === held && a < reach * SNAP_RELEASE) keep = c;
  }
  if (keep && (!best || Math.abs(keep.d) - Math.abs(best.d) <= reach * SNAP_SWITCH)) return keep;
  return best;
}

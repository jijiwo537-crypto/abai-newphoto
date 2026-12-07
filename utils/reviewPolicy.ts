/** 評分視窗的開口時機（見 utils/nativePhotos 的說明） */
export type ReviewState = { days: string[]; lastAsk: number; savesAtAsk: number };
const DAY = 86_400_000;
/** 這一次（第 n 次儲存成功）要不要開口 */
export function shouldAskReview(n: number, st: ReviewState, now: number): boolean {
  if (st.lastAsk === 0) return n >= 3;   // 使用者 12/7 指定：存檔成功 3 次就問（不限天數）
  return now - st.lastAsk >= 120 * DAY && n - st.savesAtAsk >= 10;
}

/* 手機自動測試要拍「平常很難遇到」的畫面時，從這裡直接切到那個狀態（見 nativeQARare.ts）。
   沒有在測試時 __abaiQAExpose 不存在，這裡什麼都不做 */
export const qaExpose = (setters: Record<string, unknown>) => { const w = window as any; if (w.__abaiQAExpose) Object.assign(w.__abaiQAExpose, setters); };

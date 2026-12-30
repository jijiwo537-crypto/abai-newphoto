/* 字體的樣式表還沒到時，document.fonts.check 會回假的「可以」：根本還沒有這個字體的宣告，瀏覽器認為用系統字頂替就算可用。
   那時候問到的答案、量到的大小、畫好存起來的字都是系統字的；以前整段使用期間都不作廢 → 剛開 App 就用的文字，匯出會跟之後的差幾個像素。
   樣式表真的到了（utils/fonts.ts 的 cssReady）就通知各處把那個字體存過的全部丟掉、重新問一次。
   獨立一支、不引入其他程式：fonts.ts 每一頁都會載 */
type Forget = (inKey: (key: string) => boolean) => void;
const listeners = new Set<Forget>();
/** 有存「照字體算出來的東西」的地方都來登記；inKey 判斷一把鑰匙（裡面有 "字體名"）是不是這個字體的 */
export const onFontForgotten = (f: Forget) => { listeners.add(f); };
export const forgetFont = (family: string) => { const q = `"${family}"`; listeners.forEach(f => f(k => k.includes(q))); };

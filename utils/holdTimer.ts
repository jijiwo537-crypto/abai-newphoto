/** 長按計時。時間到了，先確認不是主執行緒剛好卡住才輪到它：卡住的時候手指的移動還排在後面沒處理，
    直接當成長按的話，使用者明明在拖照片，卻變成「拿起照片」。晚到就讓一次（兩格），排著的移動會先處理、把計時取消；
    準時到的照原本的時間，手感不變。keep＝把最新的計時編號交給呼叫端（取消用） */
export function holdTimeout(ms: number, fire: () => void, keep: (id: number) => void) {
  const due = performance.now() + ms;
  keep(window.setTimeout(() => { if (performance.now() - due > 40) keep(window.setTimeout(fire, 34)); else fire(); }, ms));
}

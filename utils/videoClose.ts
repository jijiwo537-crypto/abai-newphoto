/* 畫面上的 <video> 拿掉之後，蘋果核心不會馬上關掉它：解碼器、聲音通道要等不確定的回收才還。
 * 實機（12/25）：跨頁拼圖存完影片、離開，再開創意拼圖放三支影片，每十格就有一格慢到 55 毫秒；單獨開就完全順。
 * 所以一離開畫面就自己關。晚一拍再看：元件只是搬位置（或 React 重掛）的話還在畫面上，不能關。 */
export const closeWhenGone = (el: HTMLVideoElement) => { setTimeout(() => {
  if (el.isConnected) return;
  try { el.pause(); el.removeAttribute('src'); el.load(); } catch { /* 已經不能用了 */ }
}, 0); };
/** 直接寫在 JSX 裡的 <video ref={closeOnLeave}>：離開畫面就關 */
export const closeOnLeave = (el: HTMLVideoElement | null) => el ? () => closeWhenGone(el) : undefined;

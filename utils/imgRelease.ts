/** 12/8 深夜：<img> 離開畫面（React 卸載）時把解好的像素放掉。
 *  WebKit 的 <img> 從畫面拿掉後，解好的像素要等垃圾回收才放，而垃圾回收感覺不到這份壓力（實機：成品頁幾張 2560 大圖回主頁後還佔 188MB）。
 *  用法：<img ref={dropImgOnUnmount} …/>。放在模組層，函式永遠是同一個，React 19 只在卸載時呼叫收尾（不會每次重畫都放掉）。
 *  晚一拍、確認真的不在畫面上才放：開發模式 StrictMode 會先假裝卸載再掛回同一個元素（CI 用開發模式，直接放會讓成品頁變空白） */
export const dropImgOnUnmount = (el: HTMLImageElement | null) => el ? () => { setTimeout(() => { if (!el.isConnected) el.removeAttribute('src'); }, 0); } : undefined;

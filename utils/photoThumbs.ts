/* 相機膠卷用的小 JPEG 縮圖。快門預覽和相簿格子如果直接用 <img src={原圖}> 顯示每張 1200 萬像素的照片，
   每張都會以全尺寸解碼（iPhone 上約 50MB 像素），只為了填一個 56px 的方塊；拍幾張加上拍照暫存，
   iOS 就會關掉網頁（白畫面後重新載入）。縮圖一張一張做一次，原圖只有在編輯器打開時才解碼 */
/* 長邊 720：相簿一格在手機上約 390 個實際像素寬、又要裁成正方形（用的是短邊），360 會糊 */
export const THUMB_EDGE = 720;

const encode = (canvas: HTMLCanvasElement) => new Promise<string | null>(resolve => {
  try { canvas.toBlob(b => resolve(b ? URL.createObjectURL(b) : null), 'image/jpeg', 0.82); }
  catch { resolve(null); }
});

/** 記憶體裡已經有的畫布做縮圖（不用另外解碼） */
export const thumbFromCanvas = async (source: CanvasImageSource, w: number, h: number) => {
  if (!w || !h) return null;
  const k = Math.min(1, THUMB_EDGE / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d', { alpha: false });
  if (!g) return null;
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(source, 0, 0, c.width, c.height);
  const url = await encode(c);
  c.width = c.height = 1;
  return url;
};

/** 網頁自己解碼縮小（沒有原生檔案的照片才用；相機拍的由原生縮，見 utils/cameraRoll 的 fillThumbs） */
export const thumbFromUrlWeb = (src: string) => new Promise<string | null>(resolve => {
  const img = new Image();
  img.decoding = 'async';
  img.onload = async () => {
    const url = await thumbFromCanvas(img, img.naturalWidth, img.naturalHeight);
    img.removeAttribute('src');
    resolve(url);
  };
  img.onerror = () => resolve(null);
  img.src = src;
});

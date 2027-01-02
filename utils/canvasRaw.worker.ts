/* 把一張畫面讀成原始像素（RGBA）。見 utils/nativeCollageLayer 的 canvasRawOffMain */
self.onmessage = (e: MessageEvent<{ id: number; bmp: ImageBitmap }>) => {
  const { id, bmp } = e.data;
  try {
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(bmp, 0, 0); bmp.close();
    const px = g.getImageData(0, 0, c.width, c.height).data; c.width = c.height = 1;
    (self as unknown as Worker).postMessage({ id, blob: new Blob([px]) });
  } catch { (self as unknown as Worker).postMessage({ id }); }
};

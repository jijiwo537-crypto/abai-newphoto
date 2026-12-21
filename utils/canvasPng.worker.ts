/* 畫布 → PNG（背景執行緒）。色域跟主畫布一樣，存出來的 PNG 才會帶對的色彩描述 */
self.onmessage = async (e: MessageEvent<{ id: number; bmp: ImageBitmap; colorSpace: PredefinedColorSpace }>) => {
  const { id, bmp, colorSpace } = e.data;
  try {
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const g = c.getContext('2d', { colorSpace }) as OffscreenCanvasRenderingContext2D | null;
    if (!g) throw new Error('沒有 2d');
    const got = (g as unknown as { getContextAttributes?: () => { colorSpace?: string } }).getContextAttributes?.().colorSpace;
    if (got !== undefined && got !== colorSpace) throw new Error('色域不同');
    g.drawImage(bmp, 0, 0); bmp.close();
    const blob = await c.convertToBlob({ type: 'image/png' });
    c.width = c.height = 1;
    (self as unknown as Worker).postMessage({ id, blob });
  } catch (err) { try { bmp.close(); } catch { /* 已經關了 */ } (self as unknown as Worker).postMessage({ id, error: String((err as Error)?.message ?? err) }); }
};

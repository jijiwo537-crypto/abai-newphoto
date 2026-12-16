/** 原尺寸畫布輸出。以讀回的實際色域標記檔案，避免把轉成 sRGB 的數值誤標為 P3。 */
export function readCanvasPixels(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const colorSpace = ctx.getContextAttributes?.().colorSpace ?? 'srgb';
  const pixels = ctx.getImageData(x, y, w, h, { colorSpace });
  return { data: pixels.data, p3: (pixels.colorSpace ?? colorSpace) === 'display-p3' };
}

interface PixelWriter {
  append(bytes: Uint8Array): Promise<boolean>;
  finish(width: number, height: number, p3: boolean): Promise<string | null>;
  abort(): void;
}

/** 呼叫端擁有不可變的成品畫布。一次只讀一條完整的列，原生寫完再讀下一條。 */
export async function writeOpaqueCanvas(ctx: CanvasRenderingContext2D, writer: PixelWriter): Promise<string | null> {
  const { width, height } = ctx.canvas;
  let finished = false;
  try {
    if (!width || !height) return null;
    const rows = Math.max(1, Math.floor(8 * 1024 * 1024 / (4 * width)));
    let wide = false;
    for (let y = 0; y < height; y += rows) {
      if (ctx.canvas.width !== width || ctx.canvas.height !== height) return null;
      const { data, p3 } = readCanvasPixels(ctx, 0, y, width, Math.min(rows, height - y));
      if (y && wide !== p3) return null;
      wide = p3;
      // 有透明像素時沿用支援透明度的編碼流程，不能直接丟掉 alpha。
      for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return null;
      if (!await writer.append(new Uint8Array(data.buffer, data.byteOffset, data.byteLength))) return null;
    }
    const path = await writer.finish(width, height, wide);
    finished = !!path;
    return path;
  } finally {
    if (!finished) writer.abort();
  }
}

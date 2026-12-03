/* 背景執行緒：烤色彩表（33³）。跟主執行緒 photoFx 的 surfaceColourImage 烤的是同一支 processPixels、
 * 同一張抖色表、同一組參數，結果逐位元一樣 —— 只是不佔主執行緒，好幾張照片可以同時烤（見 photoFx 的 prebakeColours）。 */
import { processPixels, setPixelDither } from './photoPixelCore';
import { makeIdentityGrid } from './lutBake';

const grid = makeIdentityGrid(33);
const gridPoints = grid.length / 4;
// processPixels retains this legacy argument but no longer uses its table.
const unusedBaseCorrection = new Uint8Array(0);

self.onmessage = (event: MessageEvent) => {
  const d = event.data;
  if (d.dither) { setPixelDither(d.dither); return; }
  const { id, params, film, filmSize, curves, reuseTonePermutations } = d;
  try {
    const rgba = new Uint8ClampedArray(grid.length);
    processPixels(grid, rgba, gridPoints, 1, params, film, filmSize, unusedBaseCorrection, null, false, curves, null, null, reuseTonePermutations === true);
    // processPixels writes opaque RGBA8. Transfer those bytes directly to
    // WebGL instead of packing RGB then expanding it to RGBA again.
    const tex = new Uint8Array(rgba.buffer);
    (self as unknown as Worker).postMessage({ id, tex }, [tex.buffer]);
  } catch (error) {
    (self as unknown as Worker).postMessage({ id, error: String(error) });
  }
};

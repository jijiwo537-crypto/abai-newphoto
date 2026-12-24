/* 從 utils/editorLogic.ts 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { processPixels, sharpenDetailRows } from './photoPixelCore';
import { type EditorParams, DEFAULT_CURVES, DEFAULT_PARAMS } from './editorParams';
export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  let r, g, b;
  if (s === 0) {
      r = g = b = l; 
  } else {
      const hue2rgb = (p: number, q: number, t: number) => {
          if (t < 0) t += 1;
          if (t > 1) t -= 1;
          if (t < 1 / 6) return p + (q - p) * 6 * t;
          if (t < 1 / 2) return q;
          if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
          return p;
      };
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue2rgb(p, q, h + 1 / 3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1 / 3);
  }
  return [(r * 255 + 0.5) | 0, (g * 255 + 0.5) | 0, (b * 255 + 0.5) | 0];
}
/* 快取鍵用短 id 代表照片，不用來源字串：data: 網址有好幾 MB，每格滑桿都把它串進鍵裡，一格就要多花約 15ms */
export const SRC_IDS = new Map<string, number>();
export const IDENTITY_BASE_LUT = Uint8Array.from({ length: 256 }, (_, i) => i);
export const IDENTITY_CURVE_LUTS = { rgb: IDENTITY_BASE_LUT, r: IDENTITY_BASE_LUT, g: IDENTITY_BASE_LUT, b: IDENTITY_BASE_LUT };
/** 濾鏡（強度 100）烤色表用的那條管線：點濾鏡時整顆一次烤（filmTex）、空檔時分段預先烤，兩邊一定是同一條 */
export const filmBakeParams = () => ({ ...DEFAULT_PARAMS, lutAmount: 100, curves: DEFAULT_CURVES, hsl: DEFAULT_PARAMS.hsl }) as EditorParams;
export const filmBakeRun = (film: Uint8ClampedArray, filmSize: number) => {
  const pFilm = filmBakeParams();
  return (bs: Uint8ClampedArray, bd: Uint8ClampedArray, bw: number, bh: number) => processPixels(bs, bd, bw, bh, pFilm, film, filmSize, IDENTITY_BASE_LUT, null, false, IDENTITY_CURVE_LUTS);
};

/* 銳化細節：跟存檔的多執行緒那條（utils/pixelParallel）用同一支，整張一次算 */
export function precomputeSharpenDetail(sourceData: Uint8ClampedArray, w: number, h: number): Int8Array {
  return sharpenDetailRows(sourceData, w, 0, 0, h, h);
}

export const patternIds = new WeakMap<object, number>();
export function generateNoisePattern(type: 'grain' | 'color', size: number = 512): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const imgData = ctx.createImageData(size, size);
    const data = imgData.data;
    const len = data.length;
    
    for (let i = 0; i < len; i += 4) {
        if (type === 'grain') {
            const v = (Math.random() * 255) | 0;
            data[i] = v; data[i+1] = v; data[i+2] = v;
        } else {
            data[i] = (Math.random() * 255) | 0;
            data[i+1] = (Math.random() * 255) | 0;
            data[i+2] = (Math.random() * 255) | 0;
        }
        data[i+3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas;
}

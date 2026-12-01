import { writeFileSync } from 'node:fs';
import { freshMask, maskAlpha } from '../../../utils/masks';
import { makeHslFast } from '../../../utils/maskColour';
import { bakeColorLut, sampleBaked } from '../../../utils/lutBake';
import { applyGrade, makeGrade } from '../../../utils/colorGrade';

const width = 12, height = 9;
const rgba = Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) =>
  i % 4 === 3 ? 255 : (i * 71 + Math.floor(i / 11)) % 256);
const hsl = [{ h: 50, s: -40, l: 36 }, { h: -30, s: 35, l: -12 }, ...Array.from({ length: 6 }, () => ({ h: 0, s: 0, l: 0 }))];
const grade = { lift: { r: .04, g: -.025, b: .015 }, gamma: { r: .02, g: -.05, b: .07 } };
const fixtures = [
  { name: 'HSL', bands: hsl, grade: null },
  { name: '色輪', bands: null, grade },
  { name: 'HSL 與色輪', bands: hsl, grade },
];
const weights = Uint8Array.from({ length: width * height }, (_, i) => (i * 7) % 256);
const cases = fixtures.map(f => {
  const adjust = makeHslFast(f.bands);
  const wheels = makeGrade(f.grade);
  const rgb = new Float32Array(3);
  const baked = bakeColorLut((src, dst) => {
    dst.set(src);
    for (let i = 0; i < src.length; i += 4) {
      for (let c = 0; c < 3; c++) rgb[c] = src[i + c];
      adjust?.(rgb);
      if (wheels) applyGrade(wheels, rgb);
      dst.set(rgb, i);
    }
  }, 33);
  const sampled = { r: 0, g: 0, b: 0 };
  const preview = new Uint8ClampedArray(rgba.length);
  const dst = new Uint8ClampedArray(rgba.length);
  const adjusted = new Uint8ClampedArray(3);
  for (let i = 0; i < weights.length; i++) {
    const k = 4 * i;
    for (let c = 0; c < 3; c++) rgb[c] = rgba[k + c];
    adjust?.(rgb);
    if (wheels) applyGrade(wheels, rgb);
    adjusted.set(rgb);
    for (let c = 0; c < 3; c++) dst[k + c] = rgba[k + c] + (adjusted[c] - rgba[k + c]) * (weights[i] / 255);
    dst[k + 3] = 255;
    sampleBaked(baked, rgba[k], rgba[k + 1], rgba[k + 2], sampled);
    for (const [c, value] of [sampled.r, sampled.g, sampled.b].entries()) {
      preview[k + c] = rgba[k + c] + (value - rgba[k + c]) * (weights[i] / 255);
    }
    preview[k + 3] = 255;
  }
  return { ...f, pixels: Array.from(dst), preview: Array.from(preview) };
});
// The web selection code uses same-size raster copies. Supply those operations
// in Node so the reference is the production selection algorithm.
class Canvas {
  width = width;
  height = height;
  data = new Uint8ClampedArray(width * height * 4);
  globalCompositeOperation = 'source-over';
  getContext() { return this; }
  setTransform() {}
  fillRect() { this.data.fill(0); }
  drawImage(source: Canvas) { this.data.set(source.data); }
  createImageData(w: number, h: number) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }
  getImageData() { return { data: this.data.slice(), width: this.width, height: this.height }; }
  putImageData(img: { data: Uint8ClampedArray }) { this.data.set(img.data); }
}
Object.defineProperty(globalThis, 'document', { value: { createElement: () => new Canvas() } });
const input = new Canvas();
input.data.set(rgba);
const rangeCases = [
  { ...freshMask('luma'), maskLumLo: 72, maskLumHi: 25, maskLumSmooth: 63 },
  { ...freshMask('luma'), maskLumLo: 40, maskLumHi: 40, maskLumSmooth: 0 },
  { ...freshMask('color'), maskColorRange: 39, maskColorSmooth: 76,
    maskColors: [{ r: 200, g: 34, b: 70, x: 0, y: 0 }, { r: 56, g: 115, b: 184, x: 0, y: 0 }] },
].map((settings, i) => {
  const output = new Canvas();
  maskAlpha(output as unknown as HTMLCanvasElement, String(i), settings, width, height,
    input as unknown as HTMLCanvasElement, 'reference');
  return { settings, alpha: Array.from(output.data.filter((_, index) => index % 4 === 3)) };
});
writeFileSync(process.argv[2], JSON.stringify({ width, height, rgba: Array.from(rgba), weights: Array.from(weights), cases, rangeCases }));

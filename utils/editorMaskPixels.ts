/* 從 utils/editorLogic.ts 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { makeGrade, applyGrade } from './colorGrade';
import { type BakedLut } from './lutBake';
import { makeHslFast } from './maskColour';
import { type MaskSnap } from './masks';
import { makeToneStage, applyToneStage, applySaturation, makeToneFast, vibranceGain } from './photoToneMath';
/** 遮色片的九個調整套在一段 RGBA 像素上（跟全圖的調節同一套公式：utils/photoToneMath）。
    整張圖（CPU）跟烤 GPU 查色表（33³ 個格點）都用這一支，兩邊的顏色一模一樣。 */
export const MASK_TONE8 = new Float32Array(256);
/* 寫回 8 位元前加 ±0.375 階的固定抖動（跟 photoPixelCore 同一種）：遮色片把對比、曝光拉大時，
   平滑的天空、牆面不會出現一圈一圈的色階。表是固定的，同一張圖每次算出來都一樣。 */
export const MASK_DITHER = Float32Array.from({ length: 4096 }, (_, i) => { const x = Math.sin(i * 12.9898) * 43758.5453; return (x - Math.floor(x) - 0.5) * 0.75; });
export function maskTonePixels(data: Uint8ClampedArray, m: MaskSnap) {
  const len = data.length;
  const stage = makeToneStage({ exposure: m.maskExposure, brightness: m.maskBrightness, contrast: m.maskContrast,
    shadows: m.maskShadows, highlights: m.maskHighlights, whites: m.maskWhites || 0, blacks: m.maskBlacks || 0, temp: m.maskTemp, tint: m.maskTint, sat: m.maskSat });
  const vibVal = (m.maskVib * 0.5 * 2.5) / 100;
  const hasVib = vibVal !== 0, satK = stage.sat;
  const c3 = new Float32Array(3);
  /* 這個遮色片自己的 HSL → 色輪：接在九個調整之後，順序跟全圖一樣（HSL 在前、調色在後） */
  const hslF = makeHslFast(m.maskHsl), gradeF = makeGrade(m.maskGrade);
  // 只有曝光（線性光裡乘一個倍率）時三個色版各自獨立，可以用一張 256 格的表；
  // 色調曲線與高光肩部是保色相的（photoToneMath.hueTone），要整個顏色一起算。
  if (!stage.wb && satK === 1 && !hasVib && !stage.tone && stage.peak <= 1 && !hslF && !gradeF) {
    const t8 = MASK_TONE8;
    for (let i = 0; i < 256; i++) { applyToneStage(stage, i, i, i, c3); t8[i] = c3[0]; }
    for (let i = 0; i < len; i += 4) { const d = MASK_DITHER[(i >>> 2) & 4095]; data[i] = t8[data[i]] + d; data[i + 1] = t8[data[i + 1]] + d; data[i + 2] = t8[data[i + 2]] + d; }
    return;
  }
  const tone = makeToneFast(stage);
  for (let i = 0; i < len; i += 4) {
    tone(data[i], data[i + 1], data[i + 2], c3);
    if (satK !== 1) applySaturation(satK, c3);
    let r = c3[0], gg = c3[1], b = c3[2];
    if (hasVib) {
      const avg = (r + gg + b) * 0.33333;
      const b1 = vibranceGain(vibVal, r, gg, b);
      r = avg + (r - avg) * b1; gg = avg + (gg - avg) * b1; b = avg + (b - avg) * b1;
    }
    if (hslF || gradeF) {
      c3[0] = r < 0 ? 0 : r > 255 ? 255 : r; c3[1] = gg < 0 ? 0 : gg > 255 ? 255 : gg; c3[2] = b < 0 ? 0 : b > 255 ? 255 : b;
      if (hslF) hslF(c3);
      if (gradeF) applyGrade(gradeF, c3);
      r = c3[0]; gg = c3[1]; b = c3[2];
    }
    const d = MASK_DITHER[(i >>> 2) & 4095];
    data[i] = r + d; data[i + 1] = gg + d; data[i + 2] = b + d;
  }
}

/** 12/26：把上面那支先跑熱。第一次拖遮色片的滑桿，引擎還是冷的，33³ 個格點要算幾十毫秒（實機量到停 67ms）。
    一次只算 4096 點、輪流用「只有曝光」和「好幾項」兩條路；分 MASK_WARM_PARTS 次、每次佔一小格，不會自己造成停頓 */
export const MASK_WARM_PARTS = 12;
export function warmMaskTone(m: MaskSnap, part: number) {
  const px = new Uint8ClampedArray(4096 * 4); for (let i = 0; i < px.length; i++) px[i] = (i * 37 + part * 11) & 255;
  maskTonePixels(px, part % 4 === 0 ? { ...m, maskExposure: 20 } : { ...m, maskExposure: 20, maskContrast: 10, maskTemp: 10 + part, maskSat: 5, maskVib: 5 });
}

/** 在 CPU 上逐點查一張烤好的 3D 表（三線性內插，跟 GPU 的 sampler3D 同一件事），寫回前加固定抖動 */
export function applyBakedCpu(data: Uint8ClampedArray, lut: BakedLut) {
  const N = lut.size, M = N - 1, T = lut.data, k = M / 255, N2 = N * N;
  for (let i = 0; i < data.length; i += 4) {
    const fr = data[i] * k, fg = data[i + 1] * k, fb = data[i + 2] * k;
    const r0 = fr < M ? fr | 0 : M - 1, g0 = fg < M ? fg | 0 : M - 1, b0 = fb < M ? fb | 0 : M - 1;
    const dr = fr - r0, dg = fg - g0, db = fb - b0;
    const o000 = (b0 * N2 + g0 * N + r0) * 3, o100 = o000 + 3, o010 = o000 + N * 3, o110 = o010 + 3;
    const o001 = o000 + N2 * 3, o101 = o001 + 3, o011 = o001 + N * 3, o111 = o011 + 3;
    const d = MASK_DITHER[(i >>> 2) & 4095];
    for (let c = 0; c < 3; c++) {
      const x00 = T[o000 + c] + (T[o100 + c] - T[o000 + c]) * dr, x10 = T[o010 + c] + (T[o110 + c] - T[o010 + c]) * dr;
      const x01 = T[o001 + c] + (T[o101 + c] - T[o001 + c]) * dr, x11 = T[o011 + c] + (T[o111 + c] - T[o011 + c]) * dr;
      const y0 = x00 + (x10 - x00) * dg, y1 = x01 + (x11 - x01) * dg;
      data[i + c] = y0 + (y1 - y0) * db + d;
    }
  }
}

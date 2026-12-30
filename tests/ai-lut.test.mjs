/* 仿色的顏色對照表：12/26 改寫成快的寫法（手機上這一步原本會讓畫面停半秒）。結果要跟原本的寫法逐位元相同 —— 下面這份就是原本的寫法 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformSync } from 'esbuild';
const src = fs.readFileSync(new URL('../utils/aiColorMatch.ts', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('const near = '), src.indexOf('/* AI 偶爾會把明暗')), mod = { exports: {} };
new Function('module', 'exports', transformSync(body, { loader: 'ts', format: 'cjs' }).code)(mod, mod.exports);
const { distillLut } = mod.exports;
function original(src, dst, n, N, skip) {
  const M = N - 1, cells = N * N * N, acc = new Float64Array(cells * 3), wsum = new Float64Array(cells);
  for (let i = 0; i < n; i++) { if (skip?.(i)) continue;
    const r = src[i * 4] / 255, g = src[i * 4 + 1] / 255, b = src[i * 4 + 2] / 255, dr = dst[i] - r, dg = dst[n + i] - g, db = dst[2 * n + i] - b, x = r * M, y = g * M, z = b * M;
    const x0 = Math.min(M - 1, Math.floor(x)), y0 = Math.min(M - 1, Math.floor(y)), z0 = Math.min(M - 1, Math.floor(z)), fx = x - x0, fy = y - y0, fz = z - z0;
    for (let k = 0; k < 8; k++) { const ox = k & 1, oy = (k >> 1) & 1, oz = (k >> 2) & 1, wt = (ox ? fx : 1 - fx) * (oy ? fy : 1 - fy) * (oz ? fz : 1 - fz); if (wt <= 0) continue;
      const c = ((z0 + oz) * N + (y0 + oy)) * N + (x0 + ox); acc[c * 3] += dr * wt; acc[c * 3 + 1] += dg * wt; acc[c * 3 + 2] += db * wt; wsum[c] += wt; } }
  const disp = new Float64Array(cells * 3), conf = new Float64Array(cells);
  for (let c = 0; c < cells; c++) { if (wsum[c] > 1e-9) for (let k = 0; k < 3; k++) disp[c * 3 + k] = acc[c * 3 + k] / wsum[c]; conf[c] = Math.min(1, wsum[c] / 4); }
  let D = new Float64Array(cells * 3), Cc = new Float64Array(cells);
  for (let c = 0; c < cells; c++) { for (let k = 0; k < 3; k++) D[c * 3 + k] = disp[c * 3 + k] * conf[c]; Cc[c] = conf[c]; }
  const nb = (x, y, z, f) => { f((z * N + y) * N + Math.max(0, x - 1)); f((z * N + y) * N + Math.min(M, x + 1)); f((z * N + Math.max(0, y - 1)) * N + x); f((z * N + Math.min(M, y + 1)) * N + x); f((Math.max(0, z - 1) * N + y) * N + x); f((Math.min(M, z + 1) * N + y) * N + x); };
  for (let it = 0; it < 80; it++) { const D2 = new Float64Array(cells * 3), C2 = new Float64Array(cells);
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const c = (z * N + y) * N + x; let a = 0, b = 0, d = 0, w = 0;
      nb(x, y, z, k => { a += D[k * 3]; b += D[k * 3 + 1]; d += D[k * 3 + 2]; w += Cc[k]; }); const q = conf[c], p = 1 - q;
      D2[c * 3] = q * disp[c * 3] * q + p * a / 6; D2[c * 3 + 1] = q * disp[c * 3 + 1] * q + p * b / 6; D2[c * 3 + 2] = q * disp[c * 3 + 2] * q + p * d / 6; C2[c] = q + p * w / 6; }
    D = D2; Cc = C2; }
  let F = new Float64Array(cells * 3); for (let c = 0; c < cells; c++) { const k = Math.max(1e-9, Cc[c]); for (let j = 0; j < 3; j++) F[c * 3 + j] = D[c * 3 + j] / k; }
  for (let it = 0; it < 2; it++) { const G = new Float64Array(cells * 3);
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const c = (z * N + y) * N + x; let a = 2 * F[c * 3], b = 2 * F[c * 3 + 1], d = 2 * F[c * 3 + 2];
      nb(x, y, z, k => { a += F[k * 3]; b += F[k * 3 + 1]; d += F[k * 3 + 2]; }); G[c * 3] = a / 8; G[c * 3 + 1] = b / 8; G[c * 3 + 2] = d / 8; }
    F = G; }
  const data = new Float32Array(cells * 3), one = v => Math.min(1, Math.max(0, v));
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const c = (z * N + y) * N + x; data[c * 3] = one(x / M + F[c * 3]); data[c * 3 + 1] = one(y / M + F[c * 3 + 1]); data[c * 3 + 2] = one(z / M + F[c * 3 + 2]); }
  return data;
}
test('顏色對照表：快的寫法跟原本逐位元相同（有、沒有避開皮膚都一樣）', () => {
  const n = 4000, px = new Uint8ClampedArray(n * 4), dst = new Float32Array(n * 3); let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) { const t = i / n; for (let k = 0; k < 3; k++) { px[i * 4 + k] = 40 + 170 * Math.abs(Math.sin(t * 9 + k)) + r() * 30; dst[k * n + i] = Math.min(1, px[i * 4 + k] / 255 * (.7 + .2 * k) + .05 * r()); } px[i * 4 + 3] = 255; }
  for (const N of [9, 17]) for (const skip of [undefined, i => i % 5 === 0]) assert.deepEqual(Buffer.from(distillLut(px, dst, n, N, skip).data.buffer), Buffer.from(original(px, dst, n, N, skip).buffer));
});

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { reconstruct } from '../../../utils/videoSplit';

const dir = process.argv[2];
mkdirSync(dir, { recursive: true });
for (const [w, h, vw, vh] of [[256, 164, 258, 166], [244, 132, 511, 299], [180, 266, 117, 203]]) {
  const refs = Array.from({ length: 5 }, () => new Uint8ClampedArray(w * h * 4));
  const wave = (x: number) => 1 - Math.abs(2 * (x - Math.floor(x)) - 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const u = .08 + .83 * (x + .5) / w, v = .07 + .84 * (y + .5) / h;
    const opacity = Math.min(1, Math.max(0, (Math.min(x - 11, y - 9, w - 19 - x, h - 15 - y)) / 9));
    const signal = [0, 1, [u,v,u], [wave(u*16),wave(v*16),wave(u*16)], [wave(u*16+.25),wave(v*16+.25),wave(u*16+.25)]];
    for (let layer = 0; layer < 5; layer++) {
      for (let c = 0; c < 3; c++) {
        const fg = Array.isArray(signal[layer]) ? (signal[layer] as number[])[c] : signal[layer] as number;
        refs[layer][i+c] = (38 + c * 44) * (1 - opacity) + 255 * fg * opacity;
      }
      refs[layer][i+3] = 255;
    }
  }
  const frame = new Uint8ClampedArray(vw * vh * 4);
  for (let y = 0; y < vh; y++) for (let x = 0; x < vw; x++) {
    const i = (y * vw + x) * 4;
    const line = (x + 2 * y) % 33 < 2;
    frame[i] = line ? 180 : (x / vw) * 200;
    frame[i+1] = line ? 205 : (y / vh) * 130;
    frame[i+2] = line ? 245 : 90 + 60 * Math.sin((x - y) / 80);
    frame[i+3] = 255;
  }
  const expected = reconstruct(refs[0], refs[1], refs[2], refs[3], refs[4], w, h, frame, vw, vh);
  /* 影片縮小時（1/2 起）成品用 Lanczos-2。標準答案不抄著色器：照定義把範圍內每一個來源像素都算進去 */
  const kx = vw * .83 / w, ky = vh * .84 / h;
  if (Math.max(kx, ky) > 1.02) {
    const sinc = (x: number) => x ? Math.sin(Math.PI * x) / (Math.PI * x) : 1, lanczos = (x: number) => Math.abs(x) < 2 ? sinc(x) * sinc(x / 2) : 0;
    const taps = (at: number, k: number, size: number) => { const out: [number, number][] = []; let sum = 0; for (let i = Math.floor(at - 2 * k); i <= at + 2 * k; i++) { const q = lanczos((i + .5 - at) / k); sum += q; out.push([Math.min(size - 1, Math.max(0, i)), q]); } return out.map(([i, q]) => [i, q / sum] as const); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const opacity = Math.min(1, Math.max(0, (Math.min(x - 11, y - 9, w - 19 - x, h - 15 - y)) / 9)); if (!opacity) continue;
      const tx = taps((.08 + .83 * (x + .5) / w) * vw, kx, vw), ty = taps((.07 + .84 * (y + .5) / h) * vh, ky, vh), i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) { let v = 0; for (const [sy, qy] of ty) for (const [sx, qx] of tx) v += frame[(sy * vw + sx) * 4 + c] * qx * qy; expected[i + c] = (38 + c * 44) * (1 - opacity) + Math.min(255, Math.max(0, v)) * opacity; }
    }
  }
  const key = `${w}-${h}-${vw}-${vh}`;
  refs.forEach((r, index) => writeFileSync(join(dir, `${key}.${index}.rgba`), r));
  writeFileSync(join(dir, key + '.source.rgba'), frame);
  writeFileSync(join(dir, key + '.expected.rgba'), expected);
}

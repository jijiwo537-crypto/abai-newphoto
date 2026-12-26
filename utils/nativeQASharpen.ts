import { applyGlEffects } from './glEffects';
import { withDefaults } from './editorParams';

/* 專業測試：銳化（12/26 換算法）。畫布寬 4000 ＝ 1200 萬像素的照片，只畫一條窄的，粗細跟真的存檔一樣 */
type Px = Uint8ClampedArray;
const run = (W: number, H: number, at: (x: number, y: number) => number[], params: any): { src: Px; out: Px } => {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!, im = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = at(x, y), i = (y * W + x) * 4; im.data[i] = v[0]; im.data[i + 1] = v[1]; im.data[i + 2] = v[2]; im.data[i + 3] = 255; }
  g.putImageData(im, 0, 0); applyGlEffects(g, W, H, params, undefined, undefined, true);
  const out = g.getImageData(0, 0, W, H).data; c.width = c.height = 0; return { src: im.data, out };
};
const std = (d: Px, W: number, H: number, ch = 1) => { let n = 0, s = 0, q = 0; for (let y = 20; y < H - 20; y++) for (let x = 40; x < W - 40; x++) { const v = d[(y * W + x) * 4 + ch]; n++; s += v; q += v * v; } return Math.sqrt(q / n - (s / n) ** 2); };
const NEW = { fxSharpen: 100, fxSharpenSpread: 0 }, OLD = { fxSharpen: 100, fxSharpenSpread: 1 };
const noise = () => { let s = 7; return () => { let v = 0; for (let k = 0; k < 6; k++) { s = (s * 48271) % 2147483647; v += s / 2147483647; } return (v - 3) * 1.414 * 2; }; };

export function sharpenReport(): { ok: boolean; text: string }[] {
  const W = 4000, H = 80, out: { ok: boolean; text: string }[] = [], say = (ok: boolean, text: string) => out.push({ ok, text });
  { const r = noise(), g = (x: number, y: number) => { void x; void y; return [128 + r(), 128 + r(), 128 + r()]; };
    const a = run(W, H, g, NEW), base = std(a.src, W, H), n = std(a.out, W, H), o = std(run(W, H, g, OLD).out, W, H);
    say(n / base < 1.8 && o / base > 4, `雜點：原本 ${base.toFixed(1)}，新 ${n.toFixed(1)}（×${(n / base).toFixed(1)}），舊 ${o.toFixed(1)}（×${(o / base).toFixed(1)}）`); }
  { const gain = (per: number, p: any) => { const g = (x: number) => { const v = 128 + 15 * Math.cos(2 * Math.PI * x / per + .3); return [v, v, v]; }; const r = run(W, H, g, p); return std(r.out, W, H) / std(r.src, W, H); };
    const per = [3, 4, 5, 6, 8], n = per.map(p => gain(p, NEW)), o = per.map(p => gain(p, OLD)), f = (v: number[]) => v.map(x => x.toFixed(1)).join('、');
    say(Math.min(...n) > 1.6 && Math.max(...n) / Math.min(...n) < 1.6, `細節（每 3、4、5、6、8 個像素一條線）放大：新 ${f(n)}；舊 ${f(o)}`); }
  { const g = (x: number, y: number) => { void y; const k = Math.max(0, Math.min(1, (x - 2000) / 4 + .5)); return [60 + 110 * k, 90 + 40 * k, 150 - 60 * k]; }, r = run(W, H, g, NEW);
    let shift = 0, over = 0; for (let x = 1900; x < 2100; x++) { const i = (40 * W + x) * 4, d = [0, 1, 2].map(c => r.out[i + c] - r.src[i + c]); shift = Math.max(shift, Math.max(...d) - Math.min(...d)); over = Math.max(over, r.out[i] - 170); }
    say(shift <= 2, `紅藍交界：三個顏色一起變，最多差 ${shift} 階；亮邊超出 ${over} 階`); }
  /* 舊草稿（存著 1）：要跟以前的公式一模一樣：中間 ×5 減上下左右（隔寬度的千分之一） */
  { const g = (x: number, y: number) => { const v = 128 + 40 * Math.sin(x / 5) * Math.cos(y / 7); return [v, v * .8, v * .6]; }, r = run(1000, 400, g, OLD); let far = 0;
    for (let y = 20; y < 380; y += 3) for (let x = 20; x < 980; x += 3) { const at = (X: number, Y: number) => r.src[(Y * 1000 + X) * 4]; const want = Math.max(0, Math.min(255, at(x, y) * 5 - at(x - 1, y) - at(x + 1, y) - at(x, y - 1) - at(x, y + 1))); far = Math.max(far, Math.abs(want - r.out[(y * 1000 + x) * 4])); }
    say(far <= 1, `舊草稿的銳化跟以前的公式最多差 ${far} 階`); }
  { const used = withDefaults({ fxSharpen: 40, fxSharpenSpread: 1 } as any) as any, idle = withDefaults({ fxSharpen: 0, fxSharpenSpread: 1 } as any) as any;
    say(used.fxSharpenSpread === 1 && idle.fxSharpenSpread === 0, '讀舊草稿：用過銳化的維持舊樣子，沒用過的之後拉就是新的'); }
  return out;
}

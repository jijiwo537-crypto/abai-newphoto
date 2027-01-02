/* 離開動畫頁：動畫快速播到結尾、常駐動作收回原位（utils/motionOutro）；按鈕與播放列一起升降（utils/motionLift） */
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const load = async f => { const r = await build({ entryPoints: [f], bundle: true, format: 'esm', write: false, platform: 'browser', define: { 'import.meta.env.DEV': 'false' }, loader: { '.jpg': 'empty', '.wasm': 'empty', '.css': 'empty', '.png': 'empty', '.webp': 'empty', '.svg': 'dataurl' }}); return import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64')); };
const { fancyMotionTag, fancyMotionUnitsTag, ctxOf, IDLES } = await load('utils/fancyMotion.ts');
const { planOutro, settleAnim, settleFrame, settleTag, atRest } = await load('utils/motionOutro.ts'), { MotionLift, LIFT_RISE, LIFT_MS } = await load('utils/motionLift.ts'), { buildCollageAnim } = await load('utils/collageAnim.ts');
const holes = Array.from({ length: 12 }, (_, i) => ({ id: `h${i}`, x: i * 20, y: i * 7 }));
const anim = (inn, idle, t, glow = 'none') => buildCollageAnim({ holes, moShape: { in: inn, idle, delay: .2, dur: 1.6, amp: 80, speed: 1 }, moLink: { ease: 'ease', delay: 0, dur: 1 }, hasLink: true, glowIdle: glow, glowAmp: 100, glowSpeed: 100, glowMoImg: null, glowMoText: null }, t);

test('時鐘只往前、一開始是原本的速度、最後剛好到出場結束', () => {
  for (const [t, end] of [[0, 1.8], [.3, 3], [1.7, 1.8], [0, 9]]) {
    const p = planOutro(t, end); assert.ok(p.ms >= 320 && p.ms <= 640); let was = t;
    for (let i = 0; i <= 200; i++) { const n = p.at(i / 200).t; assert.ok(n >= was - 1e-9 && n <= end + 1e-9, `${t}→${end} 第 ${i}`); was = n; }
    assert.ok(Math.abs(was - end) < 1e-9); const v = (p.at(1e-4).t - t) / (1e-4 * p.ms / 1000); assert.ok(v > .5 && v <= 3.1, `起步速度 ${v}`);
  }
  const p = planOutro(5, 2); assert.equal(p.ms, 320); assert.ok(Math.abs(p.at(1).t - 5.32) < 1e-9);
});
test('收尾的每一格都接得上：起點＝播放中那一格、終點＝靜止，中間沒有突然跳一大步', () => {
  for (const [inn, idle] of [['pop', 'spin'], ['rise', 'float'], ['spin', 'breathe'], ['fade', 'image-breathe'], ['none', 'jitter'], ['bounce', 'wobble'], ['drop', 'none']]) for (const t of [.1, .7, 1.79, 2.4, 6.3]) {
    const p = planOutro(t, 1.8), N = Math.round(p.ms / 16.7), at = q => { const f = p.at(q); return holes.map((h, i) => settleAnim(anim(inn, idle, f.t), f.settle).hole(h, i)); };
    const start = at(0), now = holes.map((h, i) => anim(inn, idle, t).hole(h, i)); start.forEach((f, i) => { for (const k of ['k', 'dx', 'dy', 'rot', 'a']) assert.ok(Math.abs(f[k] - now[i][k]) < 1e-9, `${inn}/${idle}@${t} 起點 ${k}`); });
    at(1).forEach(f => { assert.ok(Math.abs(f.k - 1) < 1e-6 && Math.abs(f.dx) < 1e-6 && Math.abs(f.dy) < 1e-6 && Math.abs(f.a - 1) < 1e-6 && Math.abs(f.rot / 360 - Math.round(f.rot / 360)) < 1e-6, `${inn}/${idle}@${t} 終點`); });
    let was = start; for (let n = 1; n <= N; n++) { const f = at(n / N); f.forEach((x, i) => was[i].a > .02 /* 還沒出場的看不見 */ && assert.ok(Math.abs(x.dy - was[i].dy) < .8 && Math.abs(x.rot - was[i].rot) < 95, `${inn}/${idle}@${t} 第 ${n} 格 ${x.dy - was[i].dy} ${x.rot - was[i].rot}`)); was = f; }
  }
});
test('發光、散落圖形、實驗動畫都收得回來；沒有在動的就不用等', () => {
  const g = settleAnim(anim('none', 'none', 3.1, 'breath'), 1); holes.forEach(h => { assert.equal(g.glow(h), 1); assert.equal(g.glowLink(h), 1); });
  assert.equal(settleFrame({ k: 1, dx: 0, dy: 0, rot: 0, a: 1, lab: { id: 'lab-A-L01', amount: .8 } }, 1).lab.amount, 0); assert.equal(settleFrame({ k: 1, dx: 0, dy: 0, rot: 0, a: 1, lab: { id: 'lab-A-E01', amount: .8 } }, 1).lab.amount, .8);
  const s = settleFrame({ k: 1, dx: 0, dy: 0, rot: 0, a: 1, scatterItem: () => ({ k: 1.4, dx: .2, dy: 0, rot: 0, a: 1, idleT: 2 }) }, 1).scatterItem(0, 1, 0); assert.equal(s.k, 1); assert.equal(s.dx, 0);
  assert.ok(atRest(anim('pop', 'none', 3), 1.8, holes, [])); assert.ok(!atRest(anim('pop', 'none', 1), 1.8, holes, [])); assert.ok(!atRest(anim('pop', 'float', 3.3), 1.8, holes, [])); assert.ok(!atRest(anim('pop', 'none', 3.1, 'breath'), 1.8, holes, []));
});
test('畫的時候才算的常駐動作也收得回來：波浪、縮放II、訊號、花式排列、圖案呼吸', () => {
  const base = { k: 1, dx: 0, dy: 0, rot: 0, a: 1, idleT: 3 };
  assert.equal(settleFrame({ ...base, waveMix: 1, gridWave: 2.3 }, 1).waveMix, 0); assert.equal(settleFrame({ k: 1, dx: 0, dy: 0, rot: 0, a: 1, waveMix: 1, gridWave: 2.3 }, .5).waveMix, .5);
  assert.equal(settleFrame({ ...base, ringReveal: .2 }, 1).ringReveal, 1); assert.equal(settleFrame(base, .4).calm, .4); assert.equal(settleFrame({ ...base, lab: { id: 'lab-P-L02', amount: 1 } }, 1).calm, 1);
  assert.equal(settleTag('fx-in-flip:0.5000;fx-idle-wave:1.2000,0.800,2.0000,pop', .5), 'fx-in-flip:0.5000;fx-idle-wave:1.2000,0.4000,2.0000,pop'); assert.equal(settleFrame({ ...base, scoreAnim: .4 }, 1).scoreAnim, .4);
  const stars = Array.from({ length: 9 }, (_, i) => ({ x: 10 + i * 9, y: 20 + (i * 17) % 50, r: 5 })), c = ctxOf(stars, 100, 100, 'fancy-ring');
  for (const { id } of IDLES) { const tag = fancyMotionTag({ in: 'none', idle: id, delay: 0, dur: 1, speed: 1, amp: 70 }, 4.37), us = fancyMotionUnitsTag(settleTag(tag, 1), c); us?.forEach(u => assert.ok(Math.abs(u.dx) < 1e-9 && Math.abs(u.dy) < 1e-9 && Math.abs(u.rot) < 1e-9 && Math.abs(u.s - 1) < 1e-9 && Math.abs(u.a - 1) < 1e-9 && Math.abs((u.sx ?? 1) - 1) < 1e-9, id)); }
  assert.ok(!atRest(anim('pop', 'pattern-breathe', 9), 1.8, holes, [], 'pattern-breathe')); assert.ok(atRest(anim('pop', 'none', 9), 1.8, holes, [], 'none')); assert.ok(!atRest(anim('pop', 'none', 9), 1.8, holes, [{ id: 'o', type: 'text', mo: { in: 'none', idle: 'symbol-breathe2', delay: 0, dur: 1, amp: 50, speed: 1 } }], 'none'));
});
test('按鈕和播放列的距離從頭到尾一樣；反覆快速切換高度不會跳', () => {
  let now = 1000; const real = performance.now; performance.now = () => now;
  try {
    const el = () => ({ style: {}, runs: [], animate(k, o) { const a = { k, o, currentTime: 0, cancel() {} }; this.runs.push(a); return a; } }), num = s => +/translateY\((-?[\d.e-]+)px\)/.exec(s)[1];
    const L = new MotionLift(), btn = el(), bar = el(); L.hold('btn', btn, 0); L.hold('bar', bar, LIFT_RISE); assert.equal(num(btn.style.transform), 0); assert.equal(num(bar.style.transform), LIFT_RISE);
    let was = 0; const flips = new Set([3, 14, 22, 25, 60, 71, 90]); let up = false;
    for (let i = 0; i < 160; i++) { now += 1000 / 120; if (flips.has(i)) { up = !up; const before = L.height(now); L.go(up, 0); assert.ok(Math.abs(L.height(now) - before) < 1e-9); const a = btn.runs.at(-1), b = bar.runs.at(-1); assert.equal(a.o.easing, b.o.easing); assert.equal(a.o.duration, b.o.duration); for (const n of [0, 1]) assert.ok(Math.abs(num(b.k[n].transform) - num(a.k[n].transform) - LIFT_RISE) < 1e-9); }
      const h = L.height(now); assert.ok(Math.abs(h - was) < 5, `第 ${i} 格跳了 ${h - was}`); was = h; }
    now += LIFT_MS; assert.equal(L.height(now), up ? LIFT_RISE : 0); assert.equal(L.go(up), 0);
    /* 走到一半才掛上來的，接在同一個進度 */
    L.go(!up); now += 200; const late = el(); L.hold('late', late, 0); assert.equal(late.runs.at(-1).currentTime, 200);
  } finally { performance.now = real; }
});

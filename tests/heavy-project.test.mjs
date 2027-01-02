import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const load = async (entry) => { const out = await build({ entryPoints: [entry], bundle: true, write: false, format: 'esm', platform: 'neutral', define: { 'import.meta.env.DEV': 'false' } }); return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64')); };

test('符號的墨水範圍：快的找法跟逐點找的結果完全一樣', async () => {
  const { inkBounds } = await load('utils/inkBounds.ts');
  const slow = (d, w, h) => { let x0 = w, y0 = h, x1 = -1, y1 = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 0) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x0, y0, x1, y1 }; };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 400; k++) {
    const w = 1 + Math.floor(rnd() * 40), h = 1 + Math.floor(rnd() * 40), d = new Uint8ClampedArray(w * h * 4), dots = k % 5 === 0 ? 0 : Math.ceil(rnd() * 6);
    for (let i = 0; i < dots; i++) { const o = (Math.floor(rnd() * h) * w + Math.floor(rnd() * w)) * 4; d[o] = 255; d[o + 3] = 1 + Math.floor(rnd() * 255); }
    assert.deepEqual(inkBounds(d, w, h), slow(d, w, h));
  }
});

test('留著的照片：一定比畫面需要的大、不超過原圖', async () => {
  const { pinLong } = await load('utils/pinnedPhotos.ts');
  for (let need = 10; need < 3000; need += 7) for (const long of [300, 1280, 2048, 4032]) { const v = pinLong(need, long); assert.ok(v <= long); assert.ok(v >= Math.min(long, need * 1.1), `${need}/${long}→${v}`); }
});

test('膠囊外形：直邊接圓頭時方向、彎曲程度都連續，上下左右對稱，不會兩頭打架', async () => {
  const { capsulePath } = await load('utils/capsulePath.ts');
  for (const w of [44, 48, 52, 60, 71.33]) for (const inset of [0, .5]) {
    const n = capsulePath(w, 36, inset).match(/-?\d+(\.\d+)?/g).map(Number);
    const [mx, my, lx, ly, c1x, c1y, c2x, c2y, qx, qy] = n;
    assert.ok(mx <= w / 2 + .01 && lx >= w / 2 - .01, `${w}：兩頭的過渡不重疊`);
    assert.ok(my === inset && ly === inset && c1y === inset && c2y === inset);
    assert.ok(Math.abs((mx - 0) - (w - lx)) < .01, '左右對稱');
    const r = (36 - inset * 2) / 2, cx = w - inset - r, cy = 18;
    assert.ok(Math.abs(Math.hypot(qx - cx, qy - cy) - r) < .01, '接點在圓上');
    const a = [qx - c2x, qy - c2y], b = [c2x - c1x, c2y - c1y], d = Math.hypot(...a), k = (2 / 3) * Math.abs(a[0] * b[1] - a[1] * b[0]) / d ** 3;
    if (d > .01) assert.ok(Math.abs(k * r - 1) < .03, `彎曲程度接得上（${(k * r).toFixed(3)}）`);
  }
});

test('滑桿白點：換頁、被蓋住、切到背景、放手通知沒送到，都不會留在畫面上', async () => {
  const out = await build({ entryPoints: ['utils/sliderKnob.ts'], bundle: true, write: false, format: 'esm', platform: 'neutral', plugins: [{ name: 'stub', setup(b) {
    b.onLoad({ filter: /isNative\.ts$/ }, () => ({ contents: 'export const isNative=()=>true;' }));
    b.onLoad({ filter: /nativeGlass\.ts$/ }, () => ({ contents: 'export const nativeGlass=async()=>globalThis.__glass;' }));
  } }] });
  const { holdKnob, releaseKnob, warmSliderKnob, dropStaleKnob } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
  let calls = [], t = 1000, frames = [], over = null, rest = null;
  const real = { performance: globalThis.performance, setTimeout: globalThis.setTimeout };
  const set = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  set('performance', { now: () => t }); set('innerWidth', 390); set('innerHeight', 844); set('requestAnimationFrame', f => frames.push(f));
  set('getComputedStyle', () => ({ getPropertyValue: () => '13.5' }));
  set('document', { hidden: false, elementFromPoint: () => over });
  const slider = () => ({ dataset: {}, min: '0', max: '100', value: '50', isConnected: true, shown: true, getBoundingClientRect() { return { left: 20, top: 700, width: this.shown ? 300 : 0, height: 20 }; }, checkVisibility() { return true; }, contains: () => false, closest: () => null });
  const beat = async (ms = 16) => { t += ms; for (const f of frames.splice(0)) f(t); await new Promise(r => real.setTimeout.call(globalThis, r, 0)); };
  globalThis.__glass = { sliderKnob: async o => { calls.push(o.phase); if (o.phase === 'up') await new Promise(r => { rest = r; }); return { shown: true }; } };
  try {
    await warmSliderKnob();
    const hold = async () => { const el = slider(); over = { contains: x => x === el, closest: () => null }; calls = []; holdKnob(el); await beat(); assert.equal(el.dataset.held, 'native'); return el; };
    let el = await hold(); for (let i = 0; i < 20; i++) await beat(); assert.ok(!calls.includes('hide'), '按著的時候不會自己收掉');
    over = { contains: () => false, closest: () => null }; for (let i = 0; i < 8; i++) await beat(); assert.ok(calls.includes('hide') && !el.dataset.held, '被別的畫面蓋住就收');
    el = await hold(); el.isConnected = false; await beat(); assert.ok(calls.includes('hide'), '滑桿不見就收');
    el = await hold(); document.hidden = true; await beat(); assert.ok(calls.includes('hide'), '切到背景就收'); document.hidden = false;
    el = await hold(); dropStaleKnob(); assert.ok(!calls.includes('hide'), '剛按下的不算殘留'); t += 200; dropStaleKnob(); assert.ok(calls.includes('hide'), '新的手指按下＝舊的是殘留');
    el = await hold(); releaseKnob(el); await beat(); rest(); await beat(); assert.ok(!el.dataset.held); holdKnob(el); await beat(); await new Promise(r => real.setTimeout.call(globalThis, r, 90)); assert.equal(el.dataset.held, 'native', '放手後馬上再按：不會被上一次的收尾弄亂');
  } finally { set('performance', real.performance); delete globalThis.document; }
});

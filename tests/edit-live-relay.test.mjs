/* 12/26：修圖拖滑桿，照片要跟手（以前一秒只更新 15 次）。跑 utils/nativeEditPreview.ts 原文，背景烤色表、原生畫好的時間照實機的量級放 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const FILE = process.env.EDIT_PREVIEW || new URL('../utils/nativeEditPreview.ts', import.meta.url).pathname;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rig = async bakeMs => {
  globalThis.requestAnimationFrame = f => setTimeout(f, 16); globalThis.cancelAnimationFrame = clearTimeout;
  globalThis.window = { setTimeout, clearTimeout, addEventListener() {}, removeEventListener() {}, devicePixelRatio: 3 }; globalThis.innerWidth = 390; globalThis.innerHeight = 844;
  globalThis.document = { body: null }; globalThis.DOMRect = class { constructor(x, y, w, h) { Object.assign(this, { left: x, top: y, width: w, height: h, right: x + w, bottom: y + h }); } };
  globalThis.getComputedStyle = () => ({ transform: 'none', transformOrigin: '', borderTopLeftRadius: '0' });
  const shown = []; let cb;
  globalThis.__fake = { useEffect: f => { f(); }, useRef: v => ({ current: v }), useState: v => [v, () => {}], isNative: () => true, nativeOnFlag: () => true, punchThrough: () => () => {},
    nativePlugin: async () => ({ hide: async () => {}, addListener: async (_, f) => { cb = f; return { remove() {} }; }, show: async o => { if (o.cube) shown.push(Buffer.from(o.cube, 'base64')[0]); setTimeout(() => cb({ seq: o.seq }), 45); await sleep(4); return {}; } }) };
  const names = Object.keys(globalThis.__fake), code = (await build({ stdin: { contents: `export * from ${JSON.stringify(FILE)};`, resolveDir: '/' }, bundle: true, write: false, format: 'esm', platform: 'browser', external: [],
    plugins: [{ name: 'fake', setup(b) { b.onResolve({ filter: /^(react|\.\/(isNative|native|nativeBridge|nativePreview))$/ }, a => ({ path: a.path, namespace: 'fake' })); b.onLoad({ filter: /.*/, namespace: 'fake' }, () => ({ contents: names.map(n => `export const ${n}=(...a)=>globalThis.__fake.${n}(...a);`).join('') })); } }] })).outputFiles[0].text;
  const m = await import('data:text/javascript;base64,' + Buffer.from(code + `\n//${Math.random()}`).toString('base64'));
  let p = { v: 1 }; const out = { peak: 0 }; let busy = 0; const cv = { parentElement: null, offsetWidth: 300, getContext: () => ({ getContextAttributes: () => ({}) }), getBoundingClientRect: () => new DOMRect(10, 100, 300, 400) };
  m.useNativeEditPreview({ eligible: true, path: '/a.jpg', sig: '1', canvas: () => cv, hide: () => [], bake: () => new Uint8Array([p.v]), live: { params: () => p, sig: () => String(p.v), ok: () => true },
    bakeAsync: () => { const v = p.v; out.peak = Math.max(out.peak, ++busy); return sleep(bakeMs(v)).then(() => { busy--; return new Uint8Array([v]); }); } });
  await sleep(450); assert.equal(globalThis.__abaiEditNativeState.shown, true); shown.length = 0;
  for (let i = 2; i <= 41; i++) { p = { v: i }; await sleep(16); }
  await sleep(400); globalThis.requestAnimationFrame = () => 0; await sleep(40);   // 停掉每格看參數的迴圈，測試才結束得了
  return { shown, ...out };
};
test('拖 40 步：照片至少更新 30 次、只會往前、最後停在放手的值', async () => {
  const r = await rig(() => 18); assert.ok(r.shown.length >= 30, `只更新 ${r.shown.length} 次`); assert.ok(r.shown.every((v, i) => !i || v > r.shown[i - 1])); assert.equal(r.shown.at(-1), 41); assert.ok(r.peak <= 3);
});
test('難算的顏色（一顆 45 毫秒）：三顆接力，一樣更新 32 次以上', async () => {
  const r = await rig(() => 45); assert.ok(r.shown.length >= 32, `只更新 ${r.shown.length} 次`); assert.equal(r.shown.at(-1), 41); assert.ok(r.peak <= 3);
});
test('烤的時間忽快忽慢：不會跳回舊顏色，最後一樣停在放手的值', async () => {
  const r = await rig(v => v % 3 ? 8 : 60); assert.ok(r.shown.every((v, i) => !i || v > r.shown[i - 1]), r.shown.join(',')); assert.equal(r.shown.at(-1), 41); assert.ok(r.peak <= 3);
});
test('遮色片算調整先跑熱：分 12 小塊、每塊只算 4096 點，不影響之後算出來的顏色', async () => {
  const code = (await build({ entryPoints: [new URL('../utils/editorMaskPixels.ts', import.meta.url).pathname], bundle: true, write: false, format: 'esm', platform: 'browser' })).outputFiles[0].text;
  const m = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64')), snap = Object.fromEntries(['Brightness', 'Exposure', 'Contrast', 'Highlights', 'Shadows', 'Whites', 'Blacks', 'Temp', 'Tint', 'Sat', 'Vib'].map(k => ['mask' + k, 0]));
  const run = () => { const d = Uint8ClampedArray.from({ length: 4000 }, (_, i) => i * 7 & 255); m.maskTonePixels(d, { ...snap, maskExposure: 33, maskTemp: 12 }); return Buffer.from(d).toString('hex'); };
  const before = run(); for (let i = 0; i < m.MASK_WARM_PARTS; i++) m.warmMaskTone(snap, i); assert.equal(run(), before); assert.equal(m.MASK_WARM_PARTS, 12); assert.equal(snap.maskExposure, 0);
});

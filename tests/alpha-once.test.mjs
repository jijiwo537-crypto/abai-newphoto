import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const out = await build({ entryPoints: ['utils/alphaOnce.ts'], bundle: true, write: false, format: 'esm', platform: 'neutral' });
const { alphaOnce } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const made = []; globalThis.Image = class { constructor() { made.push(this); this.complete = false; this.naturalWidth = 0; } removeAttribute() { this.gone = true; } decode() { return Promise.resolve(); } };
const rest = () => new Promise(r => setTimeout(r, 5));
test('判斷照片有沒有透明：同一張問很多次也只解開一次，看完就放掉', async () => {
  made.length = 0; const known = new Map(), ask = alphaOnce(known, () => true);
  for (let i = 0; i < 60; i++) assert.equal(ask('a'), false);
  assert.equal(made.length, 1); made[0].onload(); await rest();
  assert.equal(made[0].gone, true); assert.equal(ask('a'), true); assert.equal(made.length, 1);
});
test('讀不到、看的時候出錯：下次可以再試，不會卡住', async () => {
  made.length = 0; let bad = true; const ask = alphaOnce(new Map(), () => { if (bad) throw Error('x'); return true; });
  ask('b'); made[0].onerror(); ask('b'); assert.equal(made.length, 2); made[1].onload(); await rest(); bad = false; ask('b'); assert.equal(made.length, 3); made[2].onload(); await rest(); assert.equal(ask('b'), true);
});
test('已經在快取的照片當場就有答案', () => { const was = globalThis.Image; globalThis.Image = class extends was { constructor() { super(); this.complete = true; this.naturalWidth = 9; } }; assert.equal(alphaOnce(new Map(), () => true)('c'), true); globalThis.Image = was; });

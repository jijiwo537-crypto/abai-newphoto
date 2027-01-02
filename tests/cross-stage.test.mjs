import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const out = await build({ entryPoints: ['utils/crossStage.ts'], bundle: true, write: false, format: 'esm', platform: 'neutral', external: ['./nativeCollageLayer', './nativeImage', './nativeBridge', './isNative'].map(s => s), plugins: [{ name: 'stub', setup(b) { b.onResolve({ filter: /native|isNative/ }, a => a.kind === 'entry-point' ? null : { path: a.path, namespace: 'stub' }); b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const isNative=()=>false;export const nativePlugin=async()=>null;export const canvasPngOffMain=0,blobToNativeFile=0;' })); } }] });
const { stagePages, stageClose, stageHex, sortPieces, pixelHash, nearlySame, changedBox, patchGrid, boxUnion } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const base = { ids: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], pw: 300, w: 390, min: .4, max: 3 };

test('正中央那一頁用最高密度，旁邊的只要夠用；放到任何倍率，看得到的頁都有夠清楚的圖', () => {
  for (const anchorC of [10, 150, 299, 450, 900, 1234, 2390]) {
    const got = new Map(stagePages({ ...base, anchorC }).map(p => [p.page, p.zoom]));
    for (let z = .4; z <= 3; z += .05) for (let i = 0; i < 8; i++) {
      const left = (i * 300 - anchorC) * z + 195, right = left + 300 * z;
      if (right > .5 && left < 389.5) assert.ok((got.get(i) ?? 0) >= Math.max(1, Math.min(2, z)) - 1e-6, `anchor ${anchorC} zoom ${z.toFixed(2)} page ${i}`);
    }
    assert.ok([...got.values()].filter(z => z === 2).length <= 3);
  }
});
test('只有幾頁時不會要不存在的頁', () => { assert.deepEqual(stagePages({ ...base, ids: ['a'], anchorC: 150 }), [{ page: 0, zoom: 2 }]); });
test('畫面差一個像素就看得出來', () => { const a = new Uint8ClampedArray(400), b = a.slice(); b[201] = 1; assert.notEqual(pixelHash(a), pixelHash(b)); assert.equal(pixelHash(a), pixelHash(a.slice())); });
test('放到兩倍以上時，看得到的範圍都在特寫裡', () => {
  const v = { ids: ['a', 'b'], pw: 300, ph: 400, w: 390, h: 640, t: 60, cy: 350, anchorC: 170 }, q = stageClose(v);
  for (let z = 2; z <= 3.3; z += .05) {
    assert.ok(q.x <= Math.max(0, v.anchorC - v.w / 2 / z) && q.x + q.w >= v.anchorC + v.w / 2 / z);
    assert.ok(q.y <= Math.max(0, v.ph / 2 - (v.cy - v.t) / z) + 1e-6 && q.y + q.h >= Math.min(v.ph, v.ph / 2 + (v.t + v.h - v.cy) / z) - 1e-6);
  }
});
test('交給原生的顏色一定是 #RRGGBB', () => {
  assert.equal(stageHex('rgb(6, 6, 6)'), '#060606'); assert.equal(stageHex('rgba(255, 0, 16, .5)'), '#ff0010'); assert.equal(stageHex('#2C2C2C'), '#2C2C2C');
});
test('排頁面怎麼拆：沒有跨頁就整頁一張；跨頁的東西跟著自己那一頁、前後順序不變；拆不了就說原因', () => {
  const t = (id, page, z, l, r, more = {}) => ({ id, page, z, mixes: false, box: { l, r, t: 10, b: 90 }, ...more });
  assert.deepEqual(sortPieces([t('a', 0, 1, 10, 90), t('b', 1, 2, 110, 190)], 3, 100, 100), { pages: [null, null, null], order: [0, 1, 2] });
  const got = sortPieces([t('a', 0, 5, 60, 130), t('b', 1, 2, 120, 180), t('c', 1, 9, 105, 125), t('d', 2, 1, 210, 290)], 3, 100, 100);
  assert.deepEqual(got.pages[0].above, ['a']); assert.deepEqual([got.pages[1].below, got.pages[1].above], [['b'], ['c']]); assert.equal(got.pages[2], null);
  assert.ok(got.order.indexOf(1) > got.order.indexOf(0)); assert.deepEqual(got.pages[0].box, { x: 59, y: 0, w: 72, h: 100 });
  assert.equal(typeof sortPieces([t('a', 0, 5, 60, 130, { mixes: true })], 2, 100, 100), 'string');
  assert.equal(typeof sortPieces([t('a', 0, 5, 60, 130), t('b', 1, 4, 90, 140), t('c', 1, 6, 105, 125), t('e', 0, 7, 100, 120), ], 2, 100, 100), 'string');
});

test('照片換成清楚一點的那份算同一張；多一條線、少一塊、整片變色都不算', () => {
  const W = 160, H = 212, a = new Uint8ClampedArray(W * H * 4).fill(120), soft = a.slice(); for (let i = 0; i < soft.length; i += 4) soft[i] += i % 112 === 0 ? 40 : 1;
  assert.ok(nearlySame(a, soft)); assert.ok(!nearlySame(undefined, a)); assert.ok(!nearlySame(a, a.slice(4)));
  const line = a.slice(); for (let x = 0; x < W; x++) line[(50 * W + x) * 4] = 255; assert.ok(!nearlySame(a, line), '多一條線');
  const block = a.slice(); for (let y = 20; y < 32; y++) for (let x = 20; x < 32; x++) block[(y * W + x) * 4 + 1] = 0; assert.ok(!nearlySame(a, block), '少一塊');
  assert.ok(!nearlySame(a, a.map(v => v + 6)), '整片變色');
});

test('1/2 改一個東西：找得到是哪一塊，四周多留三點，不超出邊', () => {
  const w = 40, h = 50, a = new Uint8ClampedArray(w * h * 4), b = a.slice(); b[(20 * w + 10) * 4] = 1; b[(25 * w + 14) * 4 + 3] = 9;
  assert.deepEqual(changedBox(a, b, w), { x: 7 / 40, y: 17 / 50, w: 11 / 40, h: 12 / 50 });
  const c = a.slice(); c[0] = 5; assert.deepEqual(changedBox(a, c, w), { x: 0, y: 0, w: 4 / 40, h: 4 / 50 });
  assert.equal(changedBox(a, a.slice(), w), null); assert.equal(changedBox(undefined, a, w), null); assert.equal(changedBox(a, a.map(() => 9), w), null, '整張都變＝整張重畫');
});
test('1/2 補的那一塊：落在大圖的整數像素上，蓋住要補的範圍', () => {
  const full = { x: 390, y: 0, w: 381, h: 508 }, W = 2286, H = 3048;
  for (const part of [{ x: 400.3, y: 11.7, w: 50.2, h: 33.1 }, { x: 380, y: -5, w: 40, h: 40 }, { x: 760, y: 500, w: 90, h: 90 }]) {
    const g = patchGrid(part, full, W, H); for (const k of ['px', 'py', 'pw', 'ph']) assert.ok(Number.isInteger(g[k])); assert.ok(g.px >= 0 && g.py >= 0 && g.px + g.pw <= W && g.py + g.ph <= H);
    assert.ok(g.box.x <= Math.max(full.x, part.x) + 1e-6 && g.box.x + g.box.w >= Math.min(full.x + full.w, part.x + part.w) - 1e-6); assert.equal(Math.round(g.box.w * g.density), g.pw); assert.equal(Math.round(g.box.h * g.density), g.ph);
  }
  assert.equal(patchGrid({ x: 0, y: 0, w: 10, h: 10 }, full, W, H), null, '碰不到就不用補'); assert.deepEqual(boxUnion({ x: 0, y: 0, w: 2, h: 2 }, { x: 5, y: 5, w: 1, h: 1 }), { x: 0, y: 0, w: 6, h: 6 });
});

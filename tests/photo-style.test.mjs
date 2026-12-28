import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transformWithEsbuild } from 'vite';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const load = async p => import('data:text/javascript;base64,' + Buffer.from((await transformWithEsbuild(read(p), p, { loader: 'ts' })).code).toString('base64'));

test('陰影：沒開就完全沒有；距離、模糊跟著照片短邊等比例；照片轉了角度，影子還是落在畫面上的同一邊', async () => {
  const { photoShadow, shadowReach } = await load('utils/photoStyle.ts');
  assert.equal(photoShadow({}, 100), null); assert.equal(photoShadow({ imgShadow: 0, imgShadowBlur: 80 }, 100), null);
  const a = photoShadow({ imgShadow: 50 }, 100), b = photoShadow({ imgShadow: 50 }, 300);
  for (const k of ['sigma', 'dy', 'pad']) assert.ok(Math.abs(b[k] - a[k] * 3) < 1e-9, k);
  assert.ok(Math.abs(a.dx) < 1e-9 && a.dy > 0, '預設往正下方');
  for (const rotation of [0, 37, 90, 215]) {
    const s = photoShadow({ imgShadow: 50, imgShadowAngle: 30, rotation }, 200), r = rotation * Math.PI / 180;
    const x = s.dx * Math.cos(r) - s.dy * Math.sin(r), y = s.dx * Math.sin(r) + s.dy * Math.cos(r);
    assert.ok(Math.abs(Math.atan2(y, x) * 180 / Math.PI - 30) < 1e-6);
  }
  assert.equal(shadowReach(null), 0);
});
test('陰影的圖：越模糊算得越小張（省記憶體），不模糊時照原本清晰度，最長不超過 2048', async () => {
  const { shadowRaster } = await load('utils/photoStyle.ts');
  assert.equal(shadowRaster(1000, 800, 0, 4).k, 1);
  const r = shadowRaster(4000, 3000, 120, 372); assert.ok(r.width < 200 && r.height < 200);
  assert.ok(Math.max(...Object.values(shadowRaster(9000, 3000, 0, 0)).slice(0, 2)) <= 2048);
});
test('混合：十六種、名稱跟 CSS 與畫布一致；正常和不認得的都當成沒有', async () => {
  const { PHOTO_BLENDS, photoBlend } = await load('utils/photoStyle.ts');
  assert.equal(PHOTO_BLENDS.length, 16); assert.equal(new Set(PHOTO_BLENDS.map(b => b[0])).size, 16);
  assert.equal(photoBlend({}), null); assert.equal(photoBlend({ imgBlend: 'normal' }), null); assert.equal(photoBlend({ imgBlend: 'nope' }), null);
  assert.equal(photoBlend({ imgBlend: 'multiply' }), 'multiply');
  const tsv = read('locales/copy.tsv').split('\n').map(l => l.split('\t')[0]);
  for (const [, label] of PHOTO_BLENDS) assert.ok(tsv.includes(label), '缺翻譯：' + label);
});
test('有陰影或混合的照片不參與貼縫（混合的那張透得到下面，不能把別人的邊藏在它底下）', async () => {
  const { isSeamRaster } = await load('utils/photoSeams.ts');
  const o = { id: 'a', x: 0, y: 0, width: 10, height: 10, scale: 1 };
  assert.ok(isSeamRaster(o)); assert.ok(isSeamRaster({ ...o, imgBlend: 'normal', imgShadow: 0 }));
  assert.ok(!isSeamRaster({ ...o, imgBlend: 'multiply' })); assert.ok(!isSeamRaster({ ...o, imgShadow: 20 }));
});
test('造型只從跨頁拼圖的編輯拿掉：創意拼圖、修圖的面板沒有傳 styleMoved', () => {
  assert.match(read('components/GridLayoutTool.tsx'), /styleMoved styleOnly=\{photoStyleOpen/);
  assert.doesNotMatch(read('components/CollageTool.tsx'), /styleMoved|styleOnly/);
});

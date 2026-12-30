import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const load = async f => {
  const out = await build({ entryPoints: [new URL(f, import.meta.url).pathname], bundle: true, format: 'esm', write: false, platform: 'node', logLevel: 'silent', loader: { '.css': 'empty' },
    plugins: [{ name: 'stub', setup(b) {
      b.onResolve({ filter: /^@capacitor\/|\?url$/ }, a => ({ path: a.path, namespace: 'stub' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const Capacitor={isNativePlatform:()=>false,getPlatform:()=>"web"};export const registerPlugin=()=>({});export default "";', loader: 'js' }));
    } }] });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
};
const { switchLayout } = await load('../utils/collageActions.ts');
const { randomHoles } = await load('../utils/collageHoleGen.ts');
const base = { canvasRatio: '4:5', canvasRatioBeforeFull: null, holeCount: 8, holeSize: 40, maskScale: 0.5, fullCount: 8, otherCount: 8 };

test('排版：切到滿版記下原比例、改 3:4；切回來還原', () => {
  const a = switchLayout({ ...base, layout: 'mask-bottom', target: 'image-full' });
  assert.equal(a.layout, 'image-full'); assert.equal(a.canvasRatio, '3:4'); assert.equal(a.canvasRatioBeforeFull, '4:5');
  const b = switchLayout({ ...base, ...a, target: 'mask-left' });
  assert.equal(b.canvasRatio, '4:5'); assert.equal(b.canvasRatioBeforeFull, null);
});
test('排版：進出四周包圍，比例與大小來回不累加', () => {
  const a = switchLayout({ ...base, layout: 'mask-bottom', target: 'mask-around' });
  assert.equal(a.holeSize, 50); assert.notEqual(a.maskScale, 0.5);
  const b = switchLayout({ ...base, ...a, target: 'mask-top' });
  assert.equal(b.holeSize, 40); assert.equal(b.maskScale, 0.5);
});
test('排版：點目前的排版什麼都不改', () => {
  const r = switchLayout({ ...base, layout: 'mask-left', target: 'mask-left' });
  assert.equal(r.unchanged, true); assert.equal(r.regenerate, null);
});
test('灑圖案：固定亂數結果固定、最多 30 顆、滿版全部在底圖', () => {
  const seed = () => { let x = 42; return () => (x = (x * 16807) % 2147483647) / 2147483647; };
  const inp = { imageState: { baseW: 1080, baseH: 810, globalScale: 1 }, holeSize: 40, layout: 'image-full', maskScale: 0.5, canvasRatio: '3:4', count: 99 };
  const a = randomHoles(inp, seed()), b = randomHoles(inp, seed());
  assert.equal(a.length, 30); assert.deepEqual(a, b);
  assert.ok(a.every(h => h.side === 'image' && h.canvasX === undefined));
});

const occ = await load('../utils/collageActions.ts');
test('佔比：並排 0＝1/1、50＝1/3、100＝1/5；來回換算一致；滿版停用', () => {
  assert.equal(occ.occupancyLabel('mask-bottom', occ.occupancyFromSlider('mask-bottom', 0)), '1/1');
  assert.equal(occ.occupancyLabel('mask-bottom', occ.occupancyFromSlider('mask-bottom', 50)), '1/3');
  assert.equal(occ.occupancyLabel('mask-bottom', occ.occupancyFromSlider('mask-bottom', 100)), '1/5');
  for (const v of [0, 13, 50, 87, 100]) assert.equal(occ.occupancySlider('mask-left', occ.occupancyFromSlider('mask-left', v)).value, v);
  assert.equal(occ.occupancySlider('image-full', 0.5).disabled, true);
});
test('佔比：四周包圍滑到最後是滿版', () => {
  const s = occ.occupancySlider('mask-around', occ.occupancyFromSlider('mask-around', occ.AROUND_STEPS));
  assert.equal(s.label, '滿版'); assert.equal(s.max, 125);
});

test('紋理面板：條紋兩個顏色＋數量＋方向、格紋換成角度、點點三根滑桿、自訂遮罩時藏起來', () => {
  const st = occ.textureModel({ patternType: 'stripe', maskColor: '#112233' });
  assert.deepEqual(st.colors.map(c => c.color), ['#FFFFFF', '#112233']);
  assert.deepEqual(st.sliders.map(s => s.key), ['stripeN']); assert.equal(st.directions.length, 2);
  const g = occ.textureModel({ patternType: 'gingham' });
  assert.deepEqual(g.sliders.map(s => s.key), ['stripeN', 'gingAngle']); assert.equal(g.directions, null);
  assert.deepEqual(occ.textureModel({ patternType: 'dot' }).sliders.map(s => s.key), ['dotSize', 'dotGap', 'dotSquash']);
  assert.equal(occ.textureModel({ patternType: 'dot', maskImageState: { src: 'x' } }).hidden, true);
  assert.deepEqual(occ.selectTexture({ patternType: 'dot' }, 'gingham'), { patternType: 'gingham', stripeN: 10 });
  for (const k of ['dotSize', 'dotGap', 'dotSquash']) {
    const m = occ.textureModel({ patternType: 'dot', ...occ.textureSlider(k, 37) });
    assert.equal(m.sliders.find(s => s.key === k).value, 37);
  }
});

test('比例：沒選中→直式（照片區橫式時→橫式）；按選中的那顆→直橫互換；1:1 不變', () => {
  assert.equal(occ.nextCanvasRatio('4:5', '3:4', '4:3'), '3:4');
  assert.equal(occ.nextCanvasRatio('4:5', '3:4', '4:3', true), '4:3');
  assert.equal(occ.nextCanvasRatio('3:4', '3:4', '4:3'), '4:3');
  assert.equal(occ.nextCanvasRatio('4:3', '3:4', '4:3'), '3:4');
  assert.equal(occ.nextCanvasRatio('1:1', '1:1', '1:1'), '1:1');
  assert.deepEqual(occ.ratioButtons('16:9').filter(b => b.active).map(b => b.label), ['9:16']);
});

test('放底圖：長邊 1080、更換圖片排版不動；第一次匯入預設右側遮罩、從滿版切出來比例還原', () => {
  const base = { layout: 'mask-bottom', canvasRatio: '4:5', canvasRatioBeforeFull: null, maskScale: 0.5, holeCount: 8, fullCount: 8, otherCount: 8 };
  const a = occ.placeBasePhoto({ ...base, preserveLayout: true }, 4032, 3024);
  assert.deepEqual(a.imageState, { baseW: 1080, baseH: 810, originalW: 4032, originalH: 3024, globalScale: 1 });
  assert.equal(a.layout, 'mask-bottom');
  assert.ok(a.imageTransform.w >= 1080 - 1e-9 && Number.isFinite(a.imageTransform.x));
  const b = occ.placeBasePhoto({ ...base, layout: 'image-full', canvasRatio: '3:4', canvasRatioBeforeFull: '9:16', holeCount: 5, otherCount: 12, preserveLayout: false }, 800, 600);
  assert.equal(b.layout, 'mask-right'); assert.equal(b.canvasRatio, '9:16'); assert.equal(b.canvasRatioBeforeFull, null);
  assert.equal(b.holeCount, 12); assert.equal(b.fullCount, 5);
});

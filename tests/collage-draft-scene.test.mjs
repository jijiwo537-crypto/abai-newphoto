import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const out = await build({ entryPoints: [new URL('../utils/collageDraftScene.ts', import.meta.url).pathname], bundle: true, format: 'esm', write: false, platform: 'node', logLevel: 'silent', loader: { '.css': 'empty' },
  // 網頁專用的套件與素材：這裡用不到，換成空模組
  plugins: [{ name: 'stub', setup(b) {
    b.onResolve({ filter: /^@capacitor\/|\?url$/ }, a => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const Capacitor={isNativePlatform:()=>false,getPlatform:()=>"web"};export const registerPlugin=()=>({});export default "";', loader: 'js' }));
  } }] });
const {draftToSceneJSON, draftImageNeeds, baseImageState} = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);

test('底圖工作尺寸跟網頁匯入一樣（長邊 1080、四捨五入）', () => {
  assert.deepEqual(baseImageState(4032, 3024), {baseW: 1080, baseH: 810, originalW: 4032, originalH: 3024, globalScale: 1});
  assert.deepEqual(baseImageState(800, 600), {baseW: 800, baseH: 600, originalW: 800, originalH: 600, globalScale: 800 / 1080});
});

test('草稿 → 作品狀態：舊版成對圖案拆開、自動紋理色、條紋白色、舊發光開關、照片換成代號', () => {
  const draft = {__completeDraft: 1, __histKey: 'k', simple: 0, layout: 'mask-bottom', maskScale: 1, canvasRatio: '4:5', maskColor: '#A8C3E6',
    dotColor: '#728C86', stripeA: '#A8C3E6', stripeB: '#ffffff', glowMode: 'image', maskImageState: {src: 'file:///m.png'},
    holes: [{id: 'a', x: 1, y: 2}, {id: 'b', side: 'mask'}],
    objects: [{id: 'o1', type: 'image', src: 'file:///o.jpg'}, {id: 't', type: 'text', text: 'hi'}, {id: 'v', type: 'image', src: 'x.mov', vid: true}]};
  const s = JSON.parse(draftToSceneJSON(JSON.stringify(draft), 2000, 1000));
  assert.deepEqual(s.holes.map(h => [h.id, h.side]), [['a_img', 'image'], ['a_msk', 'mask'], ['b', 'mask']]);
  assert.equal(s.dotColor, null); assert.equal(s.stripeA, null); assert.equal(s.stripeB, null);
  assert.equal(s.holeGlow, 50);
  assert.deepEqual(s.maskImageState, {src: 'file:///m.png', img: {__img: 'mask'}});
  assert.deepEqual(s.objects[0].img, {__img: 'obj:o1'}); assert.equal(s.objects[1].img, undefined); assert.equal(s.objects[2].img, undefined);
  assert.deepEqual(s.imageState, {img: {__img: 'base'}, baseW: 1080, baseH: 540, originalW: 2000, originalH: 1000, globalScale: 1, vid: false});
  assert.equal(s.__completeDraft, undefined); assert.equal(s.__histKey, undefined);
  assert.deepEqual(JSON.parse(draftImageNeeds(JSON.stringify(draft), 'file:///b.jpg')), {base: 'file:///b.jpg', mask: 'file:///m.png', 'obj:o1': 'file:///o.jpg'});
});

test('全版／環繞排版的圖案不拆', () => {
  const s = JSON.parse(draftToSceneJSON(JSON.stringify({layout: 'mask-around', holes: [{id: 'a'}]}), 100, 100));
  assert.deepEqual(s.holes, [{id: 'a'}]);
});

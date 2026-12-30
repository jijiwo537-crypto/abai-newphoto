/* 影片的顏色要照存檔那一套：三種換算跟存檔第一格比，選最像的（utils/videoFrameGL.ts 的 pickWay 原文） */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformSync } from 'esbuild';
const src = fs.readFileSync(new URL('../utils/videoFrameGL.ts', import.meta.url), 'utf8'), line = src.split('\n').find(l => l.startsWith('export const pickWay'));
const pickWay = new Function(transformSync(line.replace('export ', ''), { loader: 'ts' }).code + ';return pickWay')();
test('明顯最像的那一種才用', () => { assert.equal(pickWay([.5, 7.8, 8.2]), 0); assert.equal(pickWay([8.8, .6, 16]), 1); assert.equal(pickWay([8.8, 16, .6]), 2); });
test('影片已經走了一兩格、三種都多差一點：還是選得對', () => assert.equal(pickWay([9.5, 2.1, 17]), 1));
test('分不出來（畫面太暗太白、或三種都不像）就不猜', () => { assert.equal(pickWay([.2, .3, .3]), undefined); assert.equal(pickWay([12, 20, 25]), undefined); });

/* 12/26：HDR 的預覽檔，手機忙、開播 0.25 秒後才第一次畫時，也要用對的換算（以前退回跟 2D 畫布比，整支偏 7～8 階）。跑 videoFrameGL.ts 原文，顯示卡和畫布用假的 */
const { build } = await import('esbuild');
const load = async light => {   // light(curve)：顯示卡用這種換算畫出來的亮度；'2d'、'guide' 是另外兩個來源
  let curve = 0;
  const gl = new Proxy({}, { get: (_, k) => k === 'getError' ? () => 0 : k === 'isContextLost' ? () => false : k === 'getUniformLocation' ? (p, n) => n : k === 'uniform1i' ? (at, v) => { if (at === 'curve') curve = v; } : typeof k === 'string' && /^[A-Z_0-9]+$/.test(k) ? 1 : () => ({}) });
  globalThis.window = { setTimeout: () => 1 }; globalThis.__abaiVideoGL = true;
  globalThis.document = { createElement: () => { let v = 0; const cv = { addEventListener() {}, getContext: t => t === 'webgl2' ? gl : { drawImage: s => { v = s.naturalWidth ? light('guide') : s.is2d ? light('2d') : light(curve); }, getImageData: () => ({ data: new Uint8ClampedArray(6400).fill(v) }) } }; return cv; } };
  const out = (await build({ entryPoints: [new URL('../utils/videoFrameGL.ts', import.meta.url).pathname], bundle: true, write: false, format: 'esm', platform: 'browser', plugins: [{ name: 'fake', setup(b) { b.onResolve({ filter: /(isNative|glRetire)$/ }, a => ({ path: a.path, namespace: 'fake' })); b.onLoad({ filter: /.*/, namespace: 'fake' }, () => ({ contents: 'export const isNative=()=>true,retireGl=()=>{};' })); } }] })).outputFiles[0].text;
  const m = await import('data:text/javascript;base64,' + Buffer.from(out + `\n//${Math.random()}`).toString('base64'));
  const video = t => ({ videoWidth: 1080, videoHeight: 1920, currentTime: t, paused: false, seeking: false }), draw = el => m.drawVideoCell(el, { width: 300, height: 500, is2d: true }, { drawImage() {} }, () => {});
  return { m, video, draw, first: { naturalWidth: 1080, naturalHeight: 1920 } };
};
const hdr = k => ({ guide: 100, '2d': 92, 0: 92, 1: 100, 2: 116 })[k];
test('HDR 預覽檔：趕上第一格照存檔選，沒趕上也用同一種換算', async () => {
  const { m, video, draw, first } = await load(hdr);
  for (const t of [.05, 1.2]) { const el = video(t); m.markPreviewCopy(el, true); m.guideVideo(el, first); draw(el); assert.equal(m.videoPathOf(el), 1, `第 ${t} 秒才第一次畫`); }
  const none = video(3); m.markPreviewCopy(none, true); draw(none); assert.equal(m.videoPathOf(none), 1, '沒有第一格可以比');
});
test('一般影片、退回播原檔的：照舊跟 2D 畫布比', async () => {
  const { m, video, draw } = await load(hdr), el = video(2); draw(el); assert.equal(m.videoPathOf(el), 0);
  const back = video(2); m.markPreviewCopy(back, true); draw(back); m.markPreviewCopy(back, false); draw(back); assert.equal(m.videoPathOf(back), 0);
});
test('兩種載入方式都有標記是不是預覽檔', () => { const v = fs.readFileSync(new URL('../utils/videoSource.ts', import.meta.url), 'utf8'); assert.match(v, /markPreviewCopy\(el, !!loop\)/); assert.match(v, /markPreviewCopy\(el, !!\(await first\)\?\.hdr\)/); });

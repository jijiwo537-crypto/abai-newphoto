/* 兩指縮放整張拼圖：網頁接手勢（影片底、原生還沒就緒）和原生接手勢，彈性要是同一組數字 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rubberK, rubber, panLimit, settleTarget, settleAt, settled, SETTLE_MS } from '../utils/viewElastic.ts';

const swift = readFileSync(new URL('../ios/App/App/NativeCollageLayerPlugin.swift', import.meta.url), 'utf8');
const tool = readFileSync(new URL('../components/CollageTool.tsx', import.meta.url), 'utf8');

test('elastic pinch uses the same numbers as the native gesture', () => {
  assert.match(swift, /func rubberK\(_ raw: CGFloat, _ m: CGFloat\) -> CGFloat \{ raw < 1 \? 1 - \(1 - raw\) \* 0\.35 : raw > m \? m \+ \(raw - m\) \* 0\.25 : raw \}/);
  assert.match(swift, /func rubber\(_ v: CGFloat, _ l: CGFloat\) -> CGFloat \{ v > l \? l \+ \(v - l\) \* 0\.35 : v < -l \? -l \+ \(v \+ l\) \* 0\.35 : v \}/);
  assert.match(swift, /let t0 = CACurrentMediaTime\(\), dur = 0\.32/); assert.equal(SETTLE_MS, 320);
  assert.match(swift, /let e = CGFloat\(1 - pow\(1 - u, 3\)\)/);
  assert.equal(rubberK(.5, 6), .825); assert.equal(rubberK(2, 6), 2); assert.equal(rubberK(8, 6), 6.5);
  assert.equal(rubber(110, 100), 103.5); assert.equal(rubber(-110, 100), -103.5); assert.equal(rubber(40, 100), 40);
});

test('release settles back inside the legal range around the fingers', () => {
  const w = 390, h = 600;
  const small = settleTarget({ k: .8, tx: 12, ty: -7 }, { x: 30, y: 40 }, 6, w, h);
  assert.deepEqual(small, { k: 1, tx: 0, ty: 0 });
  const big = settleTarget({ k: 6.5, tx: 100, ty: 50 }, { x: 20, y: -10 }, 6, w, h);
  assert.equal(big.k, 6);
  /* 兩指中點底下的內容不動 */
  assert.ok(Math.abs((20 - 100) / 6.5 - (20 - big.tx) / 6) < 1e-9);
  const l = panLimit(3, w, h), far = settleTarget({ k: 3, tx: 9999, ty: -9999 }, { x: 0, y: 0 }, 6, w, h);
  assert.deepEqual(far, { k: 3, tx: l.x, ty: -l.y });
});

test('settling is monotonic and ends exactly on the target', () => {
  const a = { k: .7, tx: 20, ty: -30 }, b = { k: 1, tx: 0, ty: 0 }; let last = a.k;
  for (let ms = 0; ms <= SETTLE_MS; ms += 8) { const q = settleAt(a, b, ms); assert.ok(q.k >= last - 1e-12 && q.k <= 1); last = q.k; }
  assert.equal(settleAt(a, b, SETTLE_MS), b); assert.ok(settled(b, { k: 1.0001, tx: .1, ty: 0 })); assert.ok(!settled(a, b));
});

test('every collage zooms as one image: content density never follows the zoom', () => {
  /* 內容照幾倍畫只能問 contentZoom()；直接拿鏡頭倍率去決定畫布解析度＝按著糊、放手才清楚 */
  const fit = tool.slice(tool.indexOf('const fitDensity = () => {'), tool.indexOf('const contentZoom = () =>'));
  assert.ok(!/nativeLayerRef/.test(fit), 'one-image zoom must not depend on the native layer being ready');
  for (const bad of ['mainLike && viewTRef.current.k > 1', '!previewCapture && viewTRef.current.k', 'const zoomed = viewTRef.current.k']) assert.ok(!tool.includes(bad), bad);
  /* 縮放途中和放手後用同一個 placeFrame：版面固定 1 倍、只寫矩陣，才不會放手時整張圖移 1～2 個像素 */
  const live = tool.slice(tool.indexOf('liveViewPaintRef.current = baseCss && imageState ?'), tool.indexOf('let camOk='));
  assert.match(live, /if\(fitDensity\(\)\)\{[\s\S]*placeFrame\(next,true\)[\s\S]*return;\s*\}/);
  assert.match(tool, /if\(!motionUiOn\)placeFrame\(viewT\);/);
  assert.match(tool, /const fit = fitDensity\(\), k = fit \? 1 : v\.k;/);
  /* 選取框不在會被放大的那層裡 */
  const frame = tool.slice(tool.indexOf('<div ref={motionFrameRef}'), tool.indexOf('data-collage-chrome'));
  assert.ok(!/data-frame-snap|snapFrame|data-region-selection-frame/.test(frame));
});

test('lifting a finger without guides does not repaint the scene', () => {
  assert.match(tool, /const setGuides = useCallback\(\(next: any\[\]\) => setGuidesState\(prev => !prev\.length && !next\.length \? prev : next\), \[\]\);/);
});

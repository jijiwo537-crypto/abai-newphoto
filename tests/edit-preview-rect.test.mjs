import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
/* 修圖預覽：原生要放在「網頁畫布真正畫出來的位置」，不是版面算的位置（WebKit 把軟體畫布四個邊各自收到整數點，再套放大）。
   真的 WebKit 量出來的對照在 tests/webkit/canvas-snap.sh；這裡守住公式 */
const src = fs.readFileSync(new URL('../utils/nativeEditPreview.ts', import.meta.url), 'utf8'), a = src.indexOf('export function screenRectOf'), b = src.indexOf('\n}', a) + 2;
const screenRectOf = new Function(`${ts.transpileModule(src.slice(a, b).replace('export ', ''), { compilerOptions: { target: 'ES2022' } }).outputText};return screenRectOf`)();
const near = (g, w) => { for (const k of ['left', 'top', 'width', 'height']) assert.ok(Math.abs(g[k] - w[k]) < 0.02, `${k} ${g[k]} 應該是 ${w[k]}`); };
test('直式照片版面 88.5 點，真正畫在 89 點', () => near(screenRectOf({ left: 16, top: 88.5, width: 358, height: 477.328 }, null), { left: 16, top: 89, width: 358, height: 477 }));
test('四個邊各自收整，不是收寬高', () => near(screenRectOf({ left: 10.4, top: 0, width: 20.2, height: 10 }, null), { left: 10, top: 0, width: 21, height: 10 }));
test('放大時先在沒放大的版面收整，再照放大矩陣換算', () => {
  const k = 3, tx = -400, ty = -684, host = { left: 16 + tx, top: 72 + ty, k, tx, ty }, r = { left: host.left, top: host.top + 16.5 * k, width: 358 * k, height: 477 * k };
  near(screenRectOf(r, host), { left: host.left, top: host.top + 17 * k, width: 358 * k, height: 477 * k });
});
test('自己一層的畫布（單位＝實體像素）只收到三分之一點', () => near(screenRectOf({ left: 0, top: 79.25, width: 390, height: 447.5 }, null, 1 / 3), { left: 0, top: 79 + 1 / 3, width: 390, height: 447 + 1 / 3 }));
test('原生收到的是畫布真正的位置與整張照片的框', () => { assert.match(src, /photo: \[r\.left, r\.top, r\.width, r\.height\]/); const sw = fs.readFileSync(new URL('../ios/App/App/NativePreviewPlugin.swift', import.meta.url), 'utf8'); assert.match(sw, /onPixels\(r, photo: p/); assert.match(sw, /v\.likeWeb = photo != nil/); });

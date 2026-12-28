/* 快速移動不吸附、慢下來才吸（utils/dragSpeed） */
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import ts from 'typescript';
const js = ts.transpileModule(fs.readFileSync(new URL('../utils/dragSpeed.ts', import.meta.url), 'utf8'), { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText;
const { DragSpeed, FAST_ON, FAST_OFF, SPEED_WINDOW } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
/** 用固定速度走 ms 毫秒，每 hz 分之一秒一筆 */
const walk = (s, from, v, ms, hz = 60, wobble = 0) => { const out = []; let { t, x } = from; const step = 1000 / hz; for (let e = t + ms; t < e;) { t += step; x += v * step / 1000; out.push(s.add(t, [{ id: 1, x: x + (Math.sin(t) * wobble), y: 0 }])); } from.t = t; from.x = x; return out; };
test('慢慢移動一直會吸，快速移動不會', () => {
  for (const hz of [60, 120]) { const s = new DragSpeed(), p = { t: 0, x: 0 }; assert.ok(walk(s, p, 120, 600, hz).every(f => !f)); s.reset(); const f = walk(s, { t: 0, x: 0 }, 1200, 400, hz); assert.ok(f.slice(4).every(Boolean), `${hz} 每秒`); }
});
test('慢下來之後很快就能吸', () => {
  const s = new DragSpeed(), p = { t: 0, x: 0 }; walk(s, p, 1500, 400); const f = walk(s, p, 60, 400); const at = f.findIndex(v => !v); assert.ok(at >= 0 && at * 1000 / 60 <= SPEED_WINDOW + 34, `慢下來 ${(at * 16.7).toFixed(0)} 毫秒後`); assert.ok(f.slice(at).every(v => !v));
});
test('速度剛好在邊緣、加上手抖，不會一下快一下慢', () => {
  const s = new DragSpeed(), p = { t: 0, x: 0 }, f = walk(s, p, (FAST_ON + FAST_OFF) / 2, 2000, 60, 1.5); let flips = 0; f.forEach((v, i) => { if (i && v !== f[i - 1]) flips++; }); assert.ok(flips <= 1, `變了 ${flips} 次`);
});
test('兩指只有一指在動也算；手指數改變時重新量', () => {
  const s = new DragSpeed(); for (let i = 0; i < 20; i++) s.add(i * 16, [{ id: 1, x: 0, y: 0 }, { id: 2, x: i * 20, y: 0 }]); assert.equal(s.fast, true);
  const t = new DragSpeed(); for (let i = 0; i < 10; i++) t.add(i * 16, [{ id: 1, x: 0, y: 0 }]); t.add(176, [{ id: 2, x: 400, y: 0 }]); assert.equal(t.fast, false);
});
test('兩個拼圖的吸附都有接上', () => {
  for (const f of ['GridLayoutTool', 'CollageTool']) { const src = fs.readFileSync(new URL(`../components/${f}.tsx`, import.meta.url), 'utf8'); assert.match(src, /useEffect\(watchDragSpeed, \[\]\)/); assert.ok(src.match(/movingFast\(\)/g).length >= (f === 'CollageTool' ? 3 : 2)); }
  const grid = fs.readFileSync(new URL('../components/GridLayoutTool.tsx', import.meta.url), 'utf8'); assert.doesNotMatch(grid, /if \(enableSnappingRef\.current\) \{/); assert.ok(grid.match(/snapNow\(\)/g).length >= 7);
});

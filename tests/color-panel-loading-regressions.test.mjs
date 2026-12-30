import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const grid = fs.readFileSync('components/GridLayoutTool.tsx', 'utf8');
const match = fs.readFileSync('components/ColorMatchStudio.tsx', 'utf8');

test('background color controller uses the shared crosspage panel height', () => {
  assert.match(grid, /data-classic-controller data-cross-panel[^\n]+\n\s+style=\{\{ height:crossHeight,minHeight:crossHeight,maxHeight:crossHeight/);
  assert.doesNotMatch(grid, /activeTab === 'color' \? 'max\(45dvh/);
});

test('color panel always has a real scroll area (V18 panels are only as tall as needed)', () => {
  assert.match(grid, /data-texture-active=\{patternType !== 'none'\}/);
  assert.match(grid, /data-classic-background-panel[^\n]*edge-scroll overflow-y-auto overflow-x-hidden overscroll-contain/);
  assert.match(grid, /flex-1 min-h-0 no-scrollbar/);
});

test('color match progress is centered over a translucent dim (never opaque, never in a corner)', () => {
  const status = match.match(/\{\(busy \|\| referenceLoading\) && \(([\s\S]*?)\n        \)\}/)?.[1];
  assert.ok(status);
  assert.match(status, /absolute inset-0 flex items-center justify-center/);
  // 加載時照片稍微變暗（半透明），看得出正在算；不能是整片不透明，也不能跑到角落
  assert.match(status, /bg-black\/55/);
  assert.doesNotMatch(status, /bg-(?!black\/55)|top-3|right-3/);
});

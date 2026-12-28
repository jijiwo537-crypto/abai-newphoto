import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const grid = readFileSync(new URL('../components/GridLayoutTool.tsx', import.meta.url), 'utf8');
const creative = readFileSync(new URL('../components/CollageTool.tsx',import.meta.url),'utf8');

test('classic media uses a shared affine preview transform, not per-child CSS zoom layout', () => {
  const block = grid.slice(grid.indexOf('// CSS zoom 會重排每個子元素'), grid.indexOf('// CSS zoom 會重排每個子元素') + 469);
  assert.match(block, /zoom = ''/);
  assert.match(grid,/col.style.transform=`translate\(\$\{x\}px, \$\{y\}px\) scale\(\$\{kx\}, \$\{ky\}\)`/);
  // 停著的時候四邊對齊螢幕像素；動的時候不能對齊（會抖）
  assert.match(grid,/if\(!stripLiveRef\.current\)\{/);
  assert.match(grid,/stripLayoutFractionRef.current=\{x:m-layoutX,y:stripTopRef.current-layoutY\}/);
  assert.doesNotMatch(block, /zoom = String/);
});

test('video decoder box stays fixed while its wrapper performs object scaling', () => {
  assert.match(grid, /stableVectorTransform = !!image\.isVideo/);
  assert.match(grid, /<VideoLayer\s+image=\{image\}\s+boxW=\{videoPlain \? image\.width \* image\.scale : image\.width\}\s+boxH=\{videoPlain \? image\.height \* image\.scale : image\.height\}/);
  assert.match(grid, /\}, \[on, fxKey, lutRevision, dpr, videoRef\]\)/);
});

test('creative animation retains transient flashes but hides persistent selection chrome', () => {
  assert.match(creative, /activeTab !== 'motion' && selectedPattern/);
  assert.match(creative, /activeTab !== 'motion' && !composeState/);
  assert.match(creative, /activeTab !== 'motion' && imageState && selectedObj/);
  assert.match(creative, /const pola = !motionLockRef\.current && polaPhoto/);
});

test('grid line width uses the same object-relative unit in both editors', () => {
  assert.match(grid, /1\.5 \* \(lineBase \/ 160\) \* Math\.max/);
  assert.match(creative, /const unit = \(\(o as any\)\.lineBase \|\| Math\.max\(o\.w, o\.h\)\) \* s \/ 160/);
  assert.match(creative, /1\.5 \* unit \* Math\.max/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const grid = readFileSync(new URL('../components/GridLayoutTool.tsx', import.meta.url), 'utf8');
const creative = readFileSync(new URL('../components/CollageTool.tsx', import.meta.url), 'utf8');

test('shape glow uses the same display→strength mapping in both editors', () => {
  for (const code of [grid, creative]) {
    assert.match(code, /const glowFlag = outlineShape \|\| isLine/);
    assert.match(code, /isLine \? LINE_GLOW_CAP : isGrid(?:Shape)? \? GRID_GLOW_CAP : isScoreKind\([^)]+\) \? 0\.1 : isFancyKind\([^)]+\) \? 0\.1 : 1/);
  }
  assert.match(grid, /shapeGlow: shapeGlowFromUi\(v \* cap, glowFlag\)/);
  assert.match(creative, /const g = shapeGlowFromUi\(v \* glowCap, glowFlag\);[\s\S]*?\? \{ glow: g, glowColor:[^}]+\}\s*: \{ glow: g \}/);
});

test('empty cell chrome updates in the same geometry frame, not a following frame', () => {
  const start = grid.indexOf('const LayoutEmptyPromptLayer');
  const prompt = grid.slice(start, grid.indexOf('export const ColorPick:', start));
  assert.doesNotMatch(prompt, /\.offsetWidth|\.offsetHeight/);
  assert.doesNotMatch(prompt, /<text/);   // 使用者 12/28：空格只留一個置中的加號，不要文字
  assert.match(prompt, /viewBox=\{`0 0 \$\{width\} \$\{height\}`\}/);
  assert.match(prompt, /data-layout-empty-plus="1" d="M[^"]*Z"/);
  assert.doesNotMatch(prompt, /requestAnimationFrame|previewScale|setTransform/);
});

test('plain layout cells use shared SVG geometry while filters and seamless rendering remain separate', () => {
  assert.match(grid, /const nativeInset = insetLayout && layout\.images\.every\(c => !hasPhotoFx\(c\.fx\)\)/);
  // 一般與無縫共用同一個 GPU 畫面（切換無縫只換著色器參數）
  assert.match(grid, /const nativeLayout = !insetLayout;/);
  // 一般格子的照片改由共用的 GPU 畫面（LayoutPhotoSurface）畫，內嵌版型仍用 SVG 裁切
  assert.match(grid, /<LayoutPhotoSurface cells=\{layout\.images\} rects=\{pageActiveTemplate\.rects\} width=\{lw\} height=\{lh\}/);
  assert.match(grid, /nativeInset && <svg data-inset-photo-layer="1" width=\{lw\} height=\{lh\}/);
  assert.match(grid, /<clipPath id=\{clip\}>/);
  assert.match(grid, /display:nativeInset \|\| nativeLayout \? 'none' : 'contents'/);
});

test('selection bounds use scene stroke scale rather than legacy DOM compensation', () => {
  assert.match(grid, /shapeStroke\.lw \* renderScale \* sc/);
  assert.match(grid, /shapeStroke\.outer \* renderScale \* sc/);
});

test('normal photos share the strip clip rather than multiplying fractional edge coverage', () => {
  assert.match(grid, /clip: photoClip,/);
  assert.doesNotMatch(grid, /clip: photoClip \|\| \(!sortPage/);
  assert.match(grid, /pageDragIdx !== null \|\| dragSettle \? '' : 'overflow-hidden'/);
});

test('scene style and opacity read the current slider draft at paint time', () => {
  assert.match(grid, /paint: \(ctx, density\) => \{[\s\S]*?const image = \{ \.\.\.committedImage, \.\.\.classicVectorDraft\(committedImage.id\) \}/);
  assert.match(grid, /return subscribeClassicVectorDraft\(committedImage.id, \(\) => scene.flush\(\)\)/);
  assert.match(grid, /if \(vectorTuningIdRef.current === id\) return;/);
});

test('shape slider owns its interaction lifecycle rather than unrelated panel cancellation', () => {
  const panel=grid.slice(grid.indexOf('export const ShapeEditorPanel'),grid.indexOf('export const ShapeEditorPanel')+18000);
  assert.match(panel,/onInteractionChange=\{setTuning\}/);
  assert.doesNotMatch(panel,/onPointer(?:Up|Cancel)Capture=\{\(\) => setTuning\(false\)\}/);
  const range=grid.slice(grid.indexOf('export const SmoothRange'),grid.indexOf('export const CrossStarIcon'));
  assert.match(range,/onValueRef.current\(next\);[\s\S]*?onInteractionRef.current\?\.\(false\)/);
});

test('sorting hides selection ink before the deferred selection reset', () => {
  assert.match(grid,/ref=\{setChromeLayerNode\}[\s\S]*?display: pagesMode \|\| pagesVisual \? 'none' : undefined/);
});

test('transition UI lifetime follows the actual pose, including equal-size mode changes', () => {
  assert.doesNotMatch(grid, /pagesVisualTimerRef/);
  const settled = grid.slice(grid.indexOf('if (!pageMorphRef.current && Math.abs(kRef.current - pagesScale)'), grid.indexOf('kAnimRef.current = {', grid.indexOf('if (!pageMorphRef.current && Math.abs(kRef.current - pagesScale)')));
  assert.match(settled, /kAnimRef.current = null/);
  assert.match(settled, /setPagesVisual\(pagesMode\)/);
  const pinch = grid.slice(grid.indexOf('canvasZoomRef.current = { startDist:'), grid.indexOf('canvasZoomRef.current = { startDist:') + 650);
  assert.match(pinch, /kAnimRef.current = null/);
  assert.match(pinch, /setPagesVisual\(false\)/);
});

test('alignment guides animate dashes in a separate slightly thinner scene entry above seams', () => {
  const guide = grid.slice(grid.indexOf("vectorScene.set('__alignment-guides'"), grid.indexOf('// 動態量容器大小', grid.indexOf("vectorScene.set('__alignment-guides'")));
  assert.match(guide, /z: 475000/);
  assert.match(guide, /const width = 1.6 \/ k/);
  assert.match(guide, /ctx.setLineDash\(\[6\/k,5\/k\]\)/);
  assert.match(guide, /animateUntil: Infinity/);
  assert.match(guide, /ctx.stroke\(\)/);
  assert.doesNotMatch(grid, /return activeGuidelines.map/);
});

test('oversized sorting objects are clipped once until the strip clip is suspended', () => {
  assert.match(grid, /if \(sortPage.clipContents && !containedPhoto\)/);
  assert.match(grid, /sortPage\?\.clipContents \? \{ clipPath:/);
  assert.match(grid, /clipLeft: 0, clipContents: pageDragIdx !== null \|\| !!dragSettle/);
  assert.match(grid, /a.sortPage\?\.clipContents === b.sortPage\?\.clipContents/);
});

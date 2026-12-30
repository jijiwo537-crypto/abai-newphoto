import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const scope = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync('utils/effectDisplayOrder.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, scope);
const { orderEffectCards } = scope.exports;

test('new effects follow requested anchors without changing source or other card order', () => {
  const ids = ['softLight','halation','blur','fxLowfi','fxExposureSpill','fxMotion','fxZoom','fxSpin','fxMist'];
  const cards = ids.map(id => ({ id }));
  const ordered = orderEffectCards(cards, item => item.id);
  assert.deepEqual(Array.from(ordered, item => item.id),
    ['softLight','fxExposureSpill','halation','blur','fxMotion','fxZoom','fxSpin','fxLowfi','fxMist']);
  assert.deepEqual(cards.map(item => item.id), ids);
  assert.deepEqual(Array.from(orderEffectCards(ordered, item => item.id)), Array.from(ordered));
  const tuples = cards.map(({id}) => [id,id,'icon']);
  assert.deepEqual(Array.from(orderEffectCards(tuples, item => item[0]), item => item[0]), Array.from(ordered,item=>item.id));
});

test('saved IDs and chosen lowfi defaults are retained with the new names', () => {
  const source = fs.readFileSync('utils/glEffects.ts','utf8');
  assert.match(source, /id:'fxLowfi',label:'低保真',icon:'grain',onAmount:50/);
  assert.match(source, /id:'fxExposureSpill',label:'柔光ll'/);
  for (const [id,value] of [['Grain',50],['Aberration',50],['Filter',80],['Contrast',10],['Halo',50]]) {
    assert.match(source,new RegExp(`id:'fxLowfi${id}'[^\\n]+def:${value}`));
  }
  const lowfi = source.slice(source.indexOf("id:'fxLowfi'"), source.indexOf("id:'fxExposureSpill'"));
  assert.match(lowfi, /id:'fxLowfiGrain'[^\n]*\n\s*\{id:'fxLowfiFilter'/);
  assert.match(lowfi, /c=\(\(c-\.5\)\*\(1\.\+fxLowfiContrast\*\.004\)\+\.5\)\*exp2/);
  for (const file of ['components/ImageEditor.tsx','utils/fxParamDefaults.ts'] /* 拼圖特效清單已移到 fxParamDefaults.ts */) {
    assert.match(fs.readFileSync(file,'utf8'), /orderEffectCards</);
  }
});

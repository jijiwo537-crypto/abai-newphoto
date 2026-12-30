/* 12/26 銳化換算法：舊草稿用過銳化的維持原本的樣子；沒用過的、新的都用新算法 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from 'esbuild';
const r = await build({ stdin: { contents: "export { withDefaults, DEFAULT_PARAMS } from './utils/editorParams'; export { FX_DEFS } from './utils/glEffects';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', write: false, platform: 'node', loader: { '.jpg': 'empty', '.png': 'empty' }, define: { 'import.meta.env.DEV': 'false' }, logLevel: 'error' });
const { withDefaults, DEFAULT_PARAMS, FX_DEFS } = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
test('新的編輯用新算法', () => assert.equal(DEFAULT_PARAMS.fxSharpenSpread, 0));
test('舊草稿用過銳化：維持 1（舊算法）', () => assert.equal(withDefaults({ ...DEFAULT_PARAMS, fxSharpen: 30, fxSharpenSpread: 1 }).fxSharpenSpread, 1));
test('更早的草稿沒有這個欄位、但用過銳化：也是舊的', () => assert.equal(withDefaults({ fxSharpen: 30 }).fxSharpenSpread, 1));
test('舊草稿沒用過銳化：換成新的，而且跟預設值完全一樣（不會被當成「改過」）', () => assert.equal(JSON.stringify(withDefaults({ ...DEFAULT_PARAMS, fxSharpenSpread: 1 })), JSON.stringify(DEFAULT_PARAMS)));
test('新草稿存 0：讀回來還是新的', () => assert.equal(withDefaults({ ...DEFAULT_PARAMS, fxSharpen: 30 }).fxSharpenSpread, 0));
test('舊公式一字沒動', () => { const b = FX_DEFS.find(d => d.id === 'fxSharpen').passes[0].body; assert.match(b, /vec2 t = uTexel \* fxSharpenSpread;/); assert.match(b, /clamp\(c \* 5\.0 - n, 0\.0, 1\.0\)/); });
test('草稿、復原紀錄、預設集都經過 withDefaults', () => {
  const e = fs.readFileSync('components/ImageEditor.tsx', 'utf8'); assert.ok((e.match(/withDefaults\(/g) || []).length >= 5);
  assert.match(fs.readFileSync('utils/editorHistory.ts', 'utf8'), /withDefaults\(it\.params\)/);
});

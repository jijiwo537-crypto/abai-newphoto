import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const out = await build({ entryPoints: [fileURLToPath(new URL('../utils/homeTemplates.ts', import.meta.url))], bundle: true, write: false, format: 'esm' });
const { HOME_TEMPLATES, homeTemplateRects } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].contents).toString('base64'));

test('首頁模板：沒有 16:9／9:16、拼圖最多 3 張、多頁至少 5 頁、編號不重複', () => {
  assert.equal(new Set(HOME_TEMPLATES.map(x => x.id)).size, HOME_TEMPLATES.length);
  for (const x of HOME_TEMPLATES) {
    assert.ok(!['16:9', '9:16'].includes(x.ratio), x.id);
    if (x.kind === 'collage') { assert.ok(x.count <= 3, x.id); assert.equal(homeTemplateRects(x).length, x.count); }
    if (x.kind === 'pages') assert.ok(x.count >= 5, x.id);
  }
});

test('首頁模板：左右兩欄的封面總高度相等（底部對齊、間距一致）', () => {
  const height = col => HOME_TEMPLATES.filter((_, i) => i % 2 === col)
    .reduce((sum, x) => { const [w, h] = x.ratio.split(':').map(Number); return sum + h / w; }, 0);
  assert.ok(Math.abs(height(0) - height(1)) < 1e-9);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

test('原生場景程式是用現在的程式與翻譯產生的（改了翻譯或共用的畫法要重跑 scripts/build-native-core.mjs）', () => {
  const r = spawnSync(process.execPath, ['scripts/build-native-core.mjs', '--check'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

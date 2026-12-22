import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

test('點陣舊工作階段失敗不會關閉新圖的模型或結束新圖的等待', async t => {
  const origWorker = globalThis.Worker, origLocation = globalThis.location;
  t.after(() => { globalThis.Worker = origWorker; globalThis.location = origLocation; });
  const workers = [];
  globalThis.location = { href: 'https://localhost/' };
  globalThis.Worker = class {
    constructor() { workers.push(this); }
    postMessage(m) { if (m.type === 'warm') this.id = m.id; }
    terminate() { this.stopped = true; }
    finish(id) { this.onmessage({ data: { id, ok: true } }); }
  };
  const {outputFiles} = await build({
    entryPoints: ['utils/dotArt.ts'], bundle: true, write: false, platform: 'node', format: 'esm',
    define: { 'import.meta.url': JSON.stringify(new URL('../utils/dotArt.ts', import.meta.url).href) },
  });
  const {warmLineArtModel, releaseDotArtWorkers} = await import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
  );
  const old = warmLineArtModel();
  releaseDotArtWorkers();
  const fresh = warmLineArtModel();
  const [a, b] = workers;
  a.onerror(new Error('old'));
  a.finish(-1);
  await old;
  assert.equal(a.stopped, true);
  assert.ok(!b.stopped);
  b.finish(b.id);
  assert.equal((await fresh).ok, true);
  releaseDotArtWorkers();
  b.finish(-1);
});

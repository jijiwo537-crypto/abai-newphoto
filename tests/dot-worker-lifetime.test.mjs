import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

async function loadDotArt() {
  const {outputFiles} = await build({
    entryPoints: ['utils/dotArt.ts'], bundle: true, write: false, platform: 'node', format: 'esm',
    define: { 'import.meta.url': JSON.stringify(new URL('../utils/dotArt.ts', import.meta.url).href) },
  });
  return import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
  );
}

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
  const {warmLineArtModel, releaseDotArtWorkers} = await loadDotArt();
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

test('舊圖過期或離開後不重算，只有目前圖片的背景運算失敗才走主畫面', async t => {
  const saved = [globalThis.Worker, globalThis.OffscreenCanvas, globalThis.createImageBitmap];
  const workers = [];
  t.after(() => { [globalThis.Worker, globalThis.OffscreenCanvas, globalThis.createImageBitmap] = saved; });
  globalThis.OffscreenCanvas = class {};
  globalThis.Worker = class {
    constructor() { workers.push(this); }
    postMessage(m) {
      if (m.type === 'render') this.renderId = m.id;
      else queueMicrotask(() => this.finish(m.id));
    }
    terminate() {}
    finish(id, data = {}) { this.onmessage({ data: { id, ok: true, ...data } }); }
  };
  const { DotArtSession, DOT_ART_DEFAULTS, releaseDotArtWorkers } = await loadDotArt();
  const calls = [];
  const make = name => {
    const session = new DotArtSession({});
    session.baseCanvas = () => ({ name });
    session.preFor = () => { calls.push(name); throw new Error('fallback'); };
    return session;
  };
  const run = s => s.render('line', DOT_ART_DEFAULTS);
  let finishOld;
  let closed = 0;
  globalThis.createImageBitmap = source => source.name === 'old'
    ? new Promise(done => { finishOld = () => done({ close() { closed++; } }); })
    : Promise.resolve({ close() {} });
  const old = make('old'), fresh = make('fresh');
  const stale = run(old);
  const first = run(fresh);
  finishOld();
  assert.equal(await stale, null);
  assert.equal(closed, 1);
  const [w] = workers;
  await new Promise(resolve => setImmediate(resolve));
  w.finish(w.renderId, { skipped: true });
  assert.equal(await first, null);
  const retry = run(fresh);
  await new Promise(resolve => setImmediate(resolve));
  w.finish(w.renderId, { full: ['⣿'] });
  assert.equal((await retry)?.text, '⣿');
  const leaving = run(make('leaving'));
  await new Promise(resolve => setImmediate(resolve));
  releaseDotArtWorkers();
  w.finish(w.renderId, { ok: false, error: 'closed' });
  assert.equal(await leaving, null);
  assert.deepEqual(calls, []);
  const closing = make('closing');
  const waiting = run(closing);
  closing.dispose();
  assert.equal(await waiting, null);
  assert.equal(await run(closing), null);
  const warn = t.mock.method(console, 'warn', () => {});
  const current = run(make('current'));
  await new Promise(resolve => setImmediate(resolve));
  workers[1].finish(workers[1].renderId, { ok: false, error: 'unsupported' });
  await assert.rejects(current, /fallback/);
  assert.deepEqual(calls, ['current']);
  assert.equal(warn.mock.callCount(), 1);
  releaseDotArtWorkers();
});

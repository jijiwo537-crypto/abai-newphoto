/* 拍照後製排隊（utils/shotLine）＋相機相簿（utils/cameraRoll）。
   每一種意外都演一次：照片一定不能少、不能多、順序不能亂，也不能變成「一進相機就當掉」。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const root = new URL('..', import.meta.url).pathname;
let n = 0;
const load = async (file, stubs = {}) => {
  const out = await build({
    entryPoints: [root + file], bundle: true, write: false, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], logLevel: 'silent',
    plugins: [{ name: 'stub', setup(b) {
      b.onResolve({ filter: /^\.\// }, a => (stubs[a.path] ? { path: a.path, namespace: 'stub' } : undefined));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: stubs[a.path], loader: 'js' }));
    } }],
  });
  return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text + `\n//${++n}`).toString('base64'));
};
const { createShotLine, developShot, MAX_WAITING } = await load('utils/shotLine.ts');

const tick = () => new Promise(r => setTimeout(r, 0));
const idle = async line => { for (let i = 0; i < 400 && (line.busy() || i < 3); i++) await tick(); assert.equal(line.busy(), false, '排隊應該停下來了'); };
const err = (code, message = code || '出錯') => Object.assign(new Error(message), code ? { code } : {});
const PLAN = { look: { lut: 'f3.webp', amount: 0.7, aspect: 2 / 3, zoom: 1, fx: { soft: 0, blur: 0, lowfi: 0 }, date: null }, kelvin: 5500, develop: 0, protectEV: 0, keepOriginal: false, label: 'F3' };
const shot = (id, o = {}) => ({ id, path: `/pending/${id}/photo.heic`, rawPath: `/pending/${id}/raw.dng`, keepRaw: true, plan: JSON.stringify(PLAN), ...o });

/** 假的原生、假的相簿：記下每一步，檔案在不在也記著 */
function rig(over = {}) {
  const log = [], files = new Set(), roll = [], album = [], told = [], notes = { now: {} }, pending = [];
  let seq = 0;
  const make = (dir, ext) => { const p = `${dir}/${++seq}.${ext}`; files.add(p); return p; };
  const tools = {
    develop: async o => { log.push(['develop', o]); return { path: make('/tmp', 'heic') }; },
    render: async o => { log.push(['render', o]); assert.ok(files.has(o.path) || o.path.startsWith('/pending/'), `要有這個檔 ${o.path}`); return { path: make('/tmp', 'jpg'), ...(o.preview ? { previewPath: make('/tmp', 'thumb.jpg') } : {}) }; },
    persist: async o => { log.push(['persist', o]); if (o.path.startsWith('/tmp/')) files.delete(o.path); return { path: make('/keep', o.path.split('.').pop()) }; },
    remove: async o => { files.delete(o.path); },
    exists: async p => files.has(p),
    pendingShots: async () => ({ shots: pending.slice() }),
    shotDone: async o => { log.push(['shotDone', o.id]); const i = pending.findIndex(s => s.id === o.id); if (i >= 0) pending.splice(i, 1); },
    ...over.tools,
  };
  const deps = {
    tools: async () => tools, thumbEdge: 720, log() {},
    notes: { read: () => JSON.parse(JSON.stringify(notes.now)), write: v => { notes.now = JSON.parse(JSON.stringify(v)); } },
    ready: async () => {}, preload: async () => {},
    add: f => { if (!roll.some(r => r.path === f.path)) roll.unshift(f); return `file://${f.path}`; },
    album: async p => { album.push(p); }, tell: w => told.push(w), ...over.deps,
  };
  const line = createShotLine(deps);
  const land = (id, o) => { const s = shot(id, o); if (!pending.some(p => p.id === id)) pending.push(s); line.landed(id, s); };
  return { line, land, tools, deps, log, files, roll, album, told, notes, pending, steps: k => log.filter(l => l[0] === k) };
}

test('照拍的順序做：後拍的先落地也要等前一張；做完才放掉待沖洗的檔案', async () => {
  const r = rig();
  r.line.expect('a'); r.line.expect('b');
  r.land('b');
  await idle(r.line);
  assert.equal(r.log.length, 0, '前一張還在曝光，不能先做後面的');
  r.land('a');
  await idle(r.line);
  assert.deepEqual(r.roll.map(f => f.id), ['b', 'a'], '相機相簿最新的在最前面');
  assert.deepEqual(r.steps('shotDone').map(l => l[1]), ['a', 'b']);
  assert.deepEqual(r.album, r.roll.slice().reverse().map(f => f.path), '手機相簿照拍的順序');
  assert.equal(r.line.state().items.length, 0);
  assert.deepEqual(r.notes.now, {}, '做完不留記事');
  assert.equal(r.line.state().last.id, 'b');
});

test('成品的參數跟以前一樣：濾鏡、比例、色溫、只在最後一次出縮圖；拍了 RAW 就留 RAW 和對齊用的那張', async () => {
  const r = rig();
  const f = await developShot(shot('a', { location: { lat: 25, lon: 121 } }), PLAN, r.tools, 720);
  const [, o] = r.steps('render')[0];
  assert.equal(r.steps('render').length, 1);
  assert.deepEqual({ lut: o.lut, amount: o.amount, aspect: o.aspect, zoom: o.zoom, kelvin: o.kelvin, gps: o.gps, format: o.format, quality: o.quality, preview: o.preview, fg: o.foregroundOnly },
    { lut: 'f3.webp', amount: 0.7, aspect: 2 / 3, zoom: 1, kelvin: 5500, gps: { lat: 25, lon: 121 }, format: 'jpeg', quality: 0.95, preview: 720, fg: true });
  assert.equal(o.develop, undefined);
  assert.ok(f.raw.path && f.raw.look.match && f.raw.path !== f.raw.look.match);
  assert.equal(f.raw.look.lut, 'f3.webp');
  assert.equal(f.label, 'F3'); assert.equal(f.original, undefined); assert.ok(f.thumb);
});

test('日期：先出一張沒印的（編輯用），再從它印出成品，縮圖用印好的那張', async () => {
  const r = rig(), plan = { ...PLAN, look: { ...PLAN.look, date: "'26 12 22" } };
  const f = await developShot(shot('a'), plan, r.tools, 720);
  const [a, b] = r.steps('render').map(l => l[1]);
  assert.equal(a.date, undefined); assert.equal(a.preview, 0);
  assert.equal(b.date, "'26 12 22"); assert.equal(b.preview, 720); assert.equal(b.lut, undefined);
  assert.equal(f.clean.date, "'26 12 22"); assert.notEqual(f.clean.path, f.path);
});

test('小框構圖：鏡頭變焦到得了的部分不裁，只補剩下的；完全沒變焦就全部用裁的', async () => {
  const r = rig(), plan = { ...PLAN, look: { ...PLAN.look, zoom: 2 }, optical: 6 };
  let f = await developShot(shot('a', { zoomApplied: 4 }), plan, r.tools, 720);
  assert.equal(r.steps('render')[0][1].zoom, 1.5); assert.equal(f.raw.look.zoom, 1.5);
  f = await developShot(shot('b', { zoomApplied: 6 }), plan, r.tools, 720);
  assert.equal(r.steps('render')[1][1].zoom, 1);
  f = await developShot(shot('c'), plan, r.tools, 720);
  assert.equal(r.steps('render')[2][1].zoom, 2);
});

test('保留原始圖片：有 RAW 存 RAW；沒有 RAW 存沒套濾鏡的那張，存完就刪。原始的先存、成品後存', async () => {
  const keep = JSON.stringify({ ...PLAN, keepOriginal: true });
  const r = rig();
  r.land('a', { plan: keep });
  await idle(r.line);
  assert.deepEqual(r.album, [r.roll[0].raw.path, r.roll[0].path]);
  const q = rig();
  q.land('b', { plan: keep, keepRaw: false });
  await idle(q.line);
  assert.equal(q.roll[0].raw, undefined);
  assert.equal(q.album.length, 2); assert.match(q.album[0], /^\/tmp\//); assert.equal(q.album[1], q.roll[0].path);
  assert.ok(!q.files.has(q.album[0]), '沒套濾鏡的那張存完就刪');
});

test('App 在背景：停下來，回前景把那一張重做，不算失敗', async () => {
  let blocked = 5, waits = 0;
  const r = rig({ deps: { ready: async () => { waits++; } } });
  const real = r.tools.render;
  r.tools.render = async o => { if (blocked-- > 0) throw err('background'); return real(o); };
  r.land('a');
  await idle(r.line);
  assert.equal(r.roll.length, 1); assert.deepEqual(r.told, []);
  assert.equal(waits, 6, '每次重做前都先等回到前景');
  assert.equal(r.steps('render').length, 1);
});

test('同一張三次都沒做完：直接收原本那張（不沖、不套），照片一定在', async () => {
  const r = rig();
  r.tools.render = async () => { throw err('', '圖形處理器出錯'); };
  r.land('a');
  await idle(r.line);
  assert.equal(r.steps('develop').length, 3);
  assert.deepEqual(r.told, ['plain']);
  assert.equal(r.roll.length, 1); assert.ok(r.roll[0].raw, 'RAW 也要留著，之後編輯照樣套同一顆濾鏡');
  assert.deepEqual(r.steps('persist').map(l => l[1].path).slice(-2), ['/pending/a/photo.heic', '/pending/a/raw.dng']);
  assert.equal([...r.files].filter(p => p.startsWith('/tmp/')).length, 0, '失敗的中途檔要收掉');
  assert.equal(r.pending.length, 0);
});

test('做到一半 App 被關掉三次：下次不再沖洗，直接收原本那張（不會一進相機就當掉）', async () => {
  const r = rig();
  r.notes.now = { a: { tries: 3 } }; r.pending.push(shot('a'));
  await r.line.resume(); await idle(r.line);
  assert.equal(r.steps('develop').length, 0);
  assert.equal(r.roll.length, 1); assert.deepEqual(r.told, ['plain']);
});

test('做到一半切到背景再被系統收掉：不算照片的問題，次數要還回去', async () => {
  let go; const gate = new Promise(r => { go = r; });
  const r = rig();
  r.tools.develop = async () => { await gate; return { path: '/pending/a/photo.heic' }; };
  r.land('a'); await tick(); await tick();
  assert.equal(r.notes.now.a.tries, 1);
  r.line.background(true); assert.equal(r.notes.now.a.tries, 0);
  r.line.background(false); assert.equal(r.notes.now.a.tries, 1);
  go(); await idle(r.line);
  assert.equal(r.roll.length, 1);
});

test('手機空間不夠：照片留著、告訴使用者、停下來；有空間之後接著做', async () => {
  let full = true;
  const r = rig(), real = r.tools.persist;
  r.tools.persist = async o => { if (full && o.path.endsWith('.jpg')) throw err('disk_full'); return real(o); };
  r.land('a'); r.land('b');
  await idle(r.line);
  assert.deepEqual(r.told, ['full']); assert.equal(r.roll.length, 0);
  assert.equal(r.pending.length, 2, '待沖洗的檔案不能刪'); assert.equal(r.line.state().items.length, 2);
  assert.equal([...r.files].length, 0, '這次做到一半的檔案要收掉，不能讓空間更少');
  assert.equal(r.notes.now.a.tries, 0, '空間不夠不算照片的問題');
  full = false;
  await r.line.resume(); await idle(r.line);
  assert.deepEqual(r.roll.map(f => f.id), ['b', 'a']); assert.equal(r.pending.length, 0);
});

test('檔案都做好、還沒存進手機相簿就被關掉：接著存，不重做；使用者已經刪掉的不會復活', async () => {
  const done = { id: 'a', path: '/keep/9.jpg', original: '/keep/8.dng' };
  const r = rig();
  r.files.add('/keep/9.jpg'); r.pending.push(shot('a')); r.notes.now = { a: { tries: 1, done, saved: ['original'] } };
  await r.line.resume(); await idle(r.line);
  assert.equal(r.log.filter(l => l[0] !== 'shotDone').length, 0);
  assert.deepEqual(r.roll.map(f => f.path), ['/keep/9.jpg']); assert.deepEqual(r.album, ['/keep/9.jpg'], '原始那張上次存過了');
  assert.equal(r.pending.length, 0); assert.deepEqual(r.notes.now, {});
  const q = rig();
  q.pending.push(shot('a')); q.notes.now = { a: { tries: 1, done } };
  await q.line.resume(); await idle(q.line);
  assert.equal(q.roll.length, 0); assert.deepEqual(q.album, []); assert.deepEqual(q.told, []); assert.equal(q.pending.length, 0);
});

test('手機相簿存不進去：各試兩次、說一次，照片在相機相簿，後面的照做', async () => {
  let calls = 0;
  const r = rig({ deps: { album: async () => { calls++; throw err('', '沒有權限'); } } });
  r.land('a'); r.land('b');
  await idle(r.line);
  assert.equal(calls, 4); assert.deepEqual(r.told, ['album', 'album']);
  assert.equal(r.roll.length, 2); assert.equal(r.pending.length, 0);
});

test('排太多張：快門先不給按，消化掉就恢復', async () => {
  let go; const gate = new Promise(r => { go = r; });
  const r = rig({ deps: { ready: () => gate } });
  for (let i = 0; i < MAX_WAITING; i++) { assert.equal(r.line.state().full, false); r.line.expect(`s${i}`); r.land(`s${i}`); }
  assert.equal(r.line.state().full, true);
  go(); await idle(r.line);
  assert.equal(r.line.state().full, false); assert.equal(r.roll.length, MAX_WAITING);
});

test('重新進相機：上次的排在這次前面、已經在做或做完的不重複、沒用的記事清掉', async () => {
  let go; const gate = new Promise(r => { go = r; });
  const r = rig({ deps: { ready: () => gate } });
  r.notes.now = { 早就沒了: { tries: 1 } };
  r.line.expect('new'); r.pending.push(shot('old1'), shot('old2')); r.land('new');
  await r.line.resume(); await r.line.resume();
  assert.deepEqual(r.line.state().items.map(i => i.id), ['old1', 'old2', 'new']);
  assert.equal(r.notes.now['早就沒了'], undefined);
  go(); await idle(r.line);
  assert.deepEqual([...r.roll.map(f => f.id)].sort(), ['new', 'old1', 'old2']);
  await r.line.resume(); await idle(r.line);
  assert.equal(r.roll.length, 3);
});

test('編輯照片時先不做，回來接著做；沒拍成的不會卡住後面；檔案不見的略過', async () => {
  const r = rig();
  r.line.hold(true);
  r.land('a'); await idle(r.line);
  assert.equal(r.roll.length, 0);
  r.line.hold(false); await idle(r.line);
  assert.equal(r.roll.length, 1);
  r.line.expect('x'); r.line.expect('b'); r.land('b'); await idle(r.line);
  assert.equal(r.roll.length, 1, '前一張還沒落地');
  r.line.lost('x'); await idle(r.line);
  assert.deepEqual(r.roll.map(f => f.id), ['b', 'a']);
  r.tools.develop = async () => { throw err('gone'); };
  r.land('c'); await idle(r.line);
  assert.equal(r.roll.length, 2); assert.equal(r.line.state().items.length, 0); assert.deepEqual(r.told, []);
});

test('放進相機相簿那一步出錯：檔案已經做好，不會重做成兩張，手機相簿照存', async () => {
  let first = true;
  const r = rig(); const real = r.deps.add;
  r.deps.add = f => { if (first) { first = false; throw err('', '存不進清單'); } return real(f); };
  r.land('a'); await idle(r.line);
  assert.equal(r.steps('develop').length, 1); assert.equal(r.album.length, 1); assert.equal(r.pending.length, 0);
});

/* ── 相機相簿 ── */
const roll = async (store = {}, native = null) => {
  globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  globalThis.__img = native; globalThis.URL.revokeObjectURL ||= () => {};
  const m = await load('utils/cameraRoll.ts', {
    './nativeBridge': `const m=new Map();export const fileSrc=p=>'cap://'+p;export const nativePathOf=u=>m.get(u);export const rememberNativePath=(u,p)=>{m.set(u,p)};`,
    './nativeImage': `export const nativeImage=async()=>globalThis.__img;export const nativeDownsample=async p=>({url:'thumb:'+p});`,
    './photoThumbs': `export const THUMB_EDGE=720;export const thumbFromUrlWeb=async()=>null;`,
  });
  return { m, store };
};
const KEY = 'abai-camera-roll-v1';

test('相機相簿：改了就存、就通知；刪掉的照片連檔案一起刪', async () => {
  const removed = [];
  const { m, store } = await roll({ 'abai-keep-dir': '/app1/abai-camera-roll', [KEY]: JSON.stringify([
    { path: '/app1/abai-camera-roll/1.jpg', raw: { path: '/app1/abai-camera-roll/1.dng', protectEV: 0, look: { lut: '', amount: 1, aspect: 1, zoom: 1, match: '/app1/abai-camera-roll/1m.heic' } }, clean: { path: '/app1/abai-camera-roll/1c.jpg', date: 'D' }, fav: true, label: 'F3' },
    { path: '/app1/abai-camera-roll/2.jpg' }]) }, { remove: async o => { removed.push(o.path); } });
  m.loadCamRoll();
  let told = 0; m.onRoll(() => { told++; });
  const [a, b] = m.camRoll.photos;
  assert.ok(m.camRoll.rawShots.has(a) && m.camRoll.favorites.has(a)); assert.equal(m.camRoll.labels.get(a), 'F3');
  const before = m.rollVersion(), set = m.camRoll.rawShots;
  m.changeRoll(() => { m.forgetShot(a, true); m.camRoll.photos = m.camRoll.photos.filter(u => u !== a); });
  await tick();
  assert.equal(told, 1); assert.ok(m.rollVersion() > before); assert.notEqual(m.camRoll.rawShots, set, '要換成新的物件，畫面才知道變了');
  assert.deepEqual(m.camRoll.photos, [b]); assert.equal(m.camRoll.favorites.has(a), false);
  assert.deepEqual(removed.sort(), ['1.dng', '1.jpg', '1c.jpg', '1m.heic'].map(x => '/app1/abai-camera-roll/' + x).sort());
  assert.deepEqual(JSON.parse(store[KEY]).map(e => e.path), ['/app1/abai-camera-roll/2.jpg']);
});

test('App 更新後資料夾搬家：路徑接到新位置；檔案不在的拿掉；等的時候新拍的不會被洗掉', async () => {
  let release; const wait = new Promise(r => { release = r; });
  const native = { keepDir: async o => { if (!o?.paths) return { path: '/app2/abai-camera-roll' }; await wait; return { path: '/app2/abai-camera-roll', missing: o.paths.filter(p => p.endsWith('/2.jpg')) }; } };
  const { m, store } = await roll({ 'abai-keep-dir': '/app1/abai-camera-roll', [KEY]: JSON.stringify([{ path: '/app1/abai-camera-roll/1.jpg' }, { path: '/app1/abai-camera-roll/2.jpg' }]) }, native);
  m.loadCamRoll();
  const done = m.refreshKeepDir(); await tick();
  const list = JSON.parse(store[KEY]); list.unshift({ path: '/app2/abai-camera-roll/3.jpg' }); store[KEY] = JSON.stringify(list);
  release(); await done;
  assert.deepEqual(m.camRoll.photos, ['cap:///app2/abai-camera-roll/3.jpg', 'cap:///app2/abai-camera-roll/1.jpg']);
  assert.equal(m.remapKeep('/app1/abai-camera-roll/9.jpg'), '/app2/abai-camera-roll/9.jpg');
});

test('縮圖：缺的一張一張補，刪掉的照片縮圖跟著丟', async () => {
  const { m } = await roll({ [KEY]: JSON.stringify([{ path: '/k/1.jpg' }, { path: '/k/2.jpg' }]) });
  m.loadCamRoll();
  m.onRoll(() => m.fillThumbs());
  m.fillThumbs(); m.fillThumbs();
  for (let i = 0; i < 20; i++) await tick();
  assert.deepEqual(Object.values(m.camRoll.thumbs), ['thumb:/k/1.jpg', 'thumb:/k/2.jpg']);
  m.changeRoll(() => { m.camRoll.photos = m.camRoll.photos.slice(1); });
  assert.deepEqual(Object.keys(m.camRoll.thumbs), ['cap:///k/2.jpg']);
});

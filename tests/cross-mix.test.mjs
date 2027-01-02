/* 跨頁拼圖：會透出底下東西的物件（玻璃、馬賽克、混合模式）拆成一層一層交給原生。
   逐像素比對（原生合成 vs 網頁）在 tests/native-parity/mix/run.cjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
const out = await build({ entryPoints: ['utils/crossStage.ts'], bundle: true, write: false, format: 'esm', platform: 'neutral', external: ['./nativeCollageLayer', './nativeImage', './nativeBridge', './isNative'].map(s => s), plugins: [{ name: 'stub', setup(b) { b.onResolve({ filter: /native|isNative/ }, a => a.kind === 'entry-point' ? null : { path: a.path, namespace: 'stub' }); b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const isNative=()=>false;export const nativePlugin=async()=>null;export const canvasPngOffMain=0,blobToNativeFile=0;' })); } }] });
const { CrossStage } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const FROST = [2, 0, 1, 15, 20, 1, .06, 0, 1], TILES = [0, 0, 1, 10, 20, 1, 0, 0, 1];
const view = mix => ({ id: 'X', key: '', k: 1, wide: false, box: [0, 0, 390, 500], strip: [45, 50, 600, 400], config: { cx: 100, cy: 100, w: 100, h: 100, rot: 0 }, mix });
const rig = (empty = []) => { const asked = [], canvas = (w, h, d) => ({ width: Math.round(w * d), height: Math.round(h * d) }); const host = { between: (own, a, b, x, y, w, h, d) => { asked.push(`${a ?? own}~${b ?? '最上面'}`); return empty.includes(b ?? '最上面') ? null : canvas(w, h, d); }, part: (id, side, x, y, w, h, d) => { asked.push(`${side}:${id}`); return canvas(w, h, d); } }; return { stage: new CrossStage(host), asked }; };

test('上面的東西照順序拆：一般的併成一張、玻璃只交參數、混合的各自一張', () => {
  const { stage, asked } = rig(['m']), v = view({ above: [{ id: 'g', glass: FROST, pose: [150, 160, 80, 60, 12], wide: false }, { id: 'm', blend: 'multiply', pose: [200, 200, 50, 50, 0], wide: false }] }), q = stage.region(v, 1, 10), l = stage.stack(v, q, 1);
  assert.deepEqual(asked, ['X~g', 'g~m', 'object:m', 'm~最上面']); assert.deepEqual(l.map(o => o.glass ? '玻璃' : o.blend ?? '一般'), ['一般', '玻璃', 'multiply', '一般']);
  assert.deepEqual(l[1].pose, [150 - q.px[0], 160 - q.px[1], 80, 60, 12]); assert.equal(q.px[0], -10);
});
test('層數或記憶體太多就交給網頁，不硬撐', () => {
  const { stage } = rig(), v = view({ above: Array.from({ length: 20 }, (_, i) => ({ id: 'g' + i, glass: FROST, pose: [100, 100, 50, 50, 0], wide: false })) }); assert.equal(stage.stack(v, stage.region(v, 1), 1), '上面疊了太多層');
});
test('四周多畫的寬度：模糊多遠就多畫多遠（最多 64 點），沒有玻璃不多畫', () => {
  const { stage } = rig(), at = mix => stage.skirt(view(mix), 3); assert.equal(stage.skirt(view(undefined), 3), 0); assert.equal(at({ blend: 'multiply', above: [] }), 0);
  assert.equal(at({ glass: FROST, above: [] }), 112); assert.equal(at({ glass: TILES, above: [] }), 49); assert.equal(at({ glass: [...FROST.slice(0, 6), .12, 0, 1], above: [{ glass: FROST, pose: [0, 0, 900, 900, 0] }] }), 192);
});
test('原生、網頁的混合模式名稱同一份、同一個順序', () => {
  const names = s => [...s.matchAll(/['"]([a-z-]+)['"]/g)].map(m => m[1]), swift = names(/static let blends = \[(.*?)\]/s.exec(readFileSync('ios/App/App/ABAIMixStage.swift', 'utf8'))[1]), web = [...(/PHOTO_BLENDS = \[(.*?)\] as const/s.exec(readFileSync('utils/photoStyle.ts', 'utf8'))[1]).matchAll(/\['([a-z-]+)'/g)].map(m => m[1]); assert.deepEqual(swift, web); assert.equal(web.length, 16);
});
test('依序畫進同一張時，疊在上面的玻璃一定重新看底圖', () => {
  const s = readFileSync('components/ClassicVectorScene.ts', 'utf8'); assert.match(s, /if\(this\.capturingBackdrop \|\| !this\.host\)\{this\.backdropCacheStamp=undefined;return target\.canvas;\}/); assert.match(s, /this\.replay\(g,jobs\);this\.backdropCacheStamp=slot\.stamp;/);
});
test('創意拼圖：長按互換成立時，原生放開選中的貼圖（不然縮圖和貼圖會一起動）', () => {
  const s = readFileSync('components/CollageTool.tsx', 'utf8'), at = s.indexOf('holdTimeout(PHOTO_SWAP_HOLD_MS'), body = s.slice(at, s.indexOf('hold.lift=liftPhoto', at));
  assert.ok(at > 0); assert.match(body, /if\(liftOwn\.current\)\{liftOwn\.current=null;liftAwait\.current=false;nativeLayerRef\.current\?\.liftDrop\(\);\}/); assert.ok(body.indexOf('liftDrop') < body.indexOf('hold.active=true'));
  assert.match(readFileSync('ios/App/App/NativeCollageLayerPlugin.swift', 'utf8'), /func liftDrop\(_ call: CAPPluginCall\) \{ DispatchQueue\.main\.async \{ self\.lift\.cancel\(\)/);
});
const order = await build({ entryPoints: ['utils/qaProtect.ts'], bundle: true, write: false, format: 'esm', logLevel: 'error' });
const { protectOrder } = await import('data:text/javascript;base64,' + Buffer.from(order.outputFiles[0].text).toString('base64'));
test('實機測試：備份一定最先、還原一定最後，沒點名也會加上', () => {
  const s = id => ({ id }), all = ['a', 'qaBackupUserData', 'qaRestoreUserData', 'b', 'crossX'].map(s), ids = l => protectOrder(all, l.map(id => all.find(x => x.id === id))).map(x => x.id);
  assert.deepEqual(ids(['a', 'crossX']), ['qaBackupUserData', 'a', 'crossX', 'qaRestoreUserData']); assert.deepEqual(ids(['a', 'qaBackupUserData', 'qaRestoreUserData', 'crossX']), ['qaBackupUserData', 'a', 'crossX', 'qaRestoreUserData']);
  assert.deepEqual(ids(['qaRestoreUserData']), ['qaRestoreUserData']); assert.throws(() => protectOrder([s('a')], [s('a')]), /不跑測試/);
  const qa = readFileSync('utils/nativeQA.ts', 'utf8'); assert.match(qa, /step\.id === QA_BACKUP && !r\.ok\) \{[^}]*st\.idx = total - 1/); assert.ok(qa.indexOf('...protectOrder(steps') > qa.indexOf('...crosspageSteps({'));
});
test('拖玻璃沒有物件圖，準備完不能因此當成沒準備好', () => {
  const s = readFileSync('utils/crossStage.ts', 'utf8'); assert.doesNotMatch(s, /cs\[1\]!/); assert.match(s, /size: `\$\{object\?\.pw \?\? 0\}`/);
});
test('合成圖層在主執行緒建立；背景準備貼圖時不能碰到它', () => {
  const s = readFileSync('ios/App/App/ABAIMixLayer.swift', 'utf8'); assert.match(s, /lazy var metal: CAMetalLayer = \{\s+dispatchPrecondition\(condition: \.onQueue\(\.main\)\)/); assert.doesNotMatch(s.split('init?()')[1].split('\n    }')[0], /metal/);
  const c = readFileSync('ios/App/App/ABAICrossStage.swift', 'utf8').split('private static func stack(')[1].split('\n    }')[0]; assert.doesNotMatch(c, /\.metal\b|\.set\(/);
});

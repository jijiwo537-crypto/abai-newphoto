/* 獨立測試 App 與固定入口：不碰使用者的 ABAI、不碰相簿、不能塞任意指令 */
import test from 'node:test'; import assert from 'node:assert/strict'; import fs, { readFileSync, readdirSync } from 'node:fs'; import os from 'node:os'; import { join } from 'node:path'; import { execFileSync } from 'node:child_process'; import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import * as R from '../scripts/qa-app/rules.mjs'; import { main } from '../scripts/qa-app/runner.mjs';
const SHA = 'a'.repeat(40), OLD = 'com.abai.photo.quality', read = f => readFileSync(f, 'utf8');
const plist = f => { const s = read(f), keys = [...s.matchAll(/^\t?\s*<key>([^<]+)<\/key>/gm)].map(m => m[1]); return { s, keys }; };

/* 假的電腦：記下每一個要執行的指令，不真的執行 */
function fake(over = {}) {
  const root = fs.mkdtempSync(join(os.tmpdir(), 'abai-qa-')), calls = [], said = []; let clock = 1_800_000_000_000;
  const io = { repo: '/repo', root, fs, pid: 4242, alive: () => false, now: () => clock, sleep: async ms => { clock += ms; }, say: t => said.push(t),
    exec: async (cmd, args) => { calls.push([cmd, ...args]); const out = over.exec?.(cmd, args, { root }) ?? (cmd === 'git' && args[0] === 'rev-parse' ? SHA + '\n' : ''); return typeof out === 'string' ? { code: 0, out } : out; }, ...over.io };
  return { io, root, calls, said, go: (...a) => main(a, io), phone: () => calls.filter(c => c[0] === 'xcrun') };
}
const json = (args, value) => fs.writeFileSync(args[args.indexOf('--json-output') + 1], JSON.stringify(value));

test('對原本 ABAI 的請求，在任何手機動作之前就拒絕', async () => {
  for (const argv of [['run', OLD], ['install', OLD], ['install', 'com.abai.photo'], ['run', 'crossMixLift', OLD], ['run', '--bundle', OLD, 'crossMixLift'], ['check', '--bundle=' + OLD], ['build', 'ABAI_BUNDLE_ID=' + OLD], ['uninstall', OLD], ['results', OLD]]) {
    const f = fake(); assert.equal(await f.go(...argv), 2, argv.join(' ')); assert.deepEqual(f.calls, [], '一個指令都不能執行：' + argv.join(' ')); assert.match(f.said.join(), /拒絕/); assert.deepEqual(fs.readdirSync(f.root), []);
  }
  for (const id of [OLD, 'com.abai.photo', 'COM.ABAI.PHOTO.QUALITY', '/x/' + OLD + '/App.app']) assert.throws(() => R.deviceArgs('install', 'U', id), R.Refused);
  assert.throws(() => R.deviceArgs('log', 'U', '/tmp/' + OLD), R.Refused);
});
test('編好的 App 代號是原本的 ABAI：核對時就拒絕，安裝不會送到手機', async () => {
  const f = fake({ exec: (cmd, args) => cmd === 'git' ? (args[0] === 'rev-parse' ? SHA : '') : cmd === 'plutil' ? JSON.stringify({ CFBundleIdentifier: OLD, ABAIBuildCommit: SHA }) : '' });
  fs.writeFileSync(join(f.root, 'built.json'), JSON.stringify({ commit: SHA }));
  assert.equal(await f.go('install'), 2); assert.deepEqual(f.phone(), []); assert.match(f.said.join(), /代號不對/);
});
test('只有固定幾個動作；任意指令、覆蓋參數、移除、清空、名單外的測項都拒絕', () => {
  for (const a of [[], ['sh'], ['uninstall'], ['run'], ['run', 'crossMixLift-over'], ['run', '--force'], ['run', 'crossMixLift;rm'], ['run', 'crossMixLift', 'crossMixLift'], ['run', 'qaRestoreUserData'], ['run', 'toString'], ['install', '--remove-existing-content'], ['check', '-v'], ['run', ...Object.keys(R.ITEMS).slice(0, 9)]]) assert.throws(() => R.parse(a), R.Refused, a.join(' '));
  assert.deepEqual(R.parse(['run', 'crossMixLift', 'collageLift120']).items, ['crossMixLift', 'collageLift120']);
  for (const k of ['uninstall', 'erase', 'constructor']) assert.throws(() => R.deviceArgs(k, 'U'), R.Refused);
  assert.throws(() => R.deviceArgs('start', 'U', 'pro-1-qa12345678-over-nat:crossMixLift', SHA), R.Refused); assert.throws(() => R.deviceArgs('start', 'U', R.scenarioFor('1800000000000', ['photosDiff']), SHA), R.Refused);
  for (const k of ['install', 'start', 'normal', 'log']) { const a = R.deviceArgs(k, 'U', k === 'start' ? R.scenarioFor('1800000000000', ['crossMixLift']) : '/x/App.app', SHA); assert.ok(k === 'install' || a.includes(R.QA_ID)); assert.doesNotMatch(a.join(' '), /uninstall|remove-existing/); }
});
test('測試名單：每一項真的存在，而且前綴不會順便帶到名單外的測試', async () => {
  const out = await build({ entryPoints: ['utils/qaProtect.ts'], bundle: true, write: false, format: 'esm' });
  const { selectsStep } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
  assert.match(read('utils/nativeQA.ts'), /only\.some\(o => selectsStep\(x\.id, o\)\)/);
  assert.equal(selectsStep('crossMenuFilm', 'crossMenu'), false);
  assert.equal(selectsStep('crossMenuFilm', 'crossMenuFilm'), true);
  assert.equal(selectsStep('crossMenu', 'crossMenu'), true);
  const src = ['nativeQA', 'nativeQACrosspage', 'nativeQAZoom', 'nativeQAShell'].map(f => read(`utils/${f}.ts`)).join('\n'), ids = new Set([...src.matchAll(/\bid: ['`]([A-Za-z0-9]+)['`]/g)].map(m => m[1]));
  for (const i of Object.keys(R.ITEMS)) { assert.ok(ids.has(i), `沒有這一項：${i}`); for (const x of ids) if (x !== i && selectsStep(x, i)) assert.ok(Object.hasOwn(R.ITEMS, x), `${i} 會順便跑到名單外的 ${x}`); }
  const rec = new RegExp(/REC_ITEMS = \/(.+?)\/;/.exec(src)[1]); for (const [i, v] of Object.entries(R.ITEMS)) assert.equal(!!v.tap, rec.test(i), i + ' 要不要有人按錄影');
});
test('手機：序號、真機、用線接著都要對', () => {
  const dev = (udid, o = {}) => ({ result: { devices: [{ hardwareProperties: { udid, reality: 'physical' }, connectionProperties: { transportType: 'wired' }, ...o }] } });
  assert.throws(() => R.pickDevice(dev('other')), /找不到指定/); assert.throws(() => R.pickDevice({}), /找不到指定/); assert.match(R.DEVICE_SHA256, /^[0-9a-f]{64}$/);
  assert.notEqual(createHash('sha256').update('').digest('hex'), R.DEVICE_SHA256);
});
test('核對 App：版本、登入回跳、相簿說明、共用權限', () => {
  const ok = { CFBundleIdentifier: R.QA_ID, ABAIBuildCommit: SHA }, id = 'ABCDE12345.com.abai.photo.qa', ent = { 'application-identifier': id, 'get-task-allow': true, 'com.apple.developer.team-identifier': 'ABCDE12345', 'keychain-access-groups': [id] };
  R.checkApp(ok, ent, SHA, true); R.checkApp(ok, null, SHA, false);
  for (const [i, e] of [[{ ...ok, ABAIBuildCommit: 'b'.repeat(40) }, ent], [{ ...ok, CFBundleURLTypes: [] }, ent], [{ ...ok, NSPhotoLibraryUsageDescription: 'x' }, ent], [ok, {}], [ok, { ...ent, 'application-identifier': 'ABCDE12345.' + OLD }],
    [ok, { ...ent, 'com.apple.security.application-groups': ['group.x'] }], [ok, { ...ent, 'keychain-access-groups': [id, 'ABCDE12345.' + OLD] }], [ok, { ...ent, 'keychain-access-groups': ['ABCDE12345.*'] }], [ok, { ...ent, 'com.apple.developer.associated-domains': ['x'] }]]) assert.throws(() => R.checkApp(i, e, SHA, true), R.Refused);
});
test('同時只能跑一個；上一個已經結束才接手；結束後放開', async () => {
  const f = fake({ io: { alive: () => true } }); fs.writeFileSync(join(f.root, 'lock'), '77'); assert.equal(await f.go('check'), 2); assert.deepEqual(f.calls, []); assert.equal(read(join(f.root, 'lock')), '77', '別人的鎖不能刪');
  const g = fake(); fs.writeFileSync(join(g.root, 'lock'), '77'); await g.go('check'); assert.ok(g.calls.length > 0); assert.ok(!fs.existsSync(join(g.root, 'lock')));
});
test('有沒提交的改動、裝的版本不對：不碰手機', async () => {
  const f = fake({ exec: (c, a) => a[0] === 'status' ? ' M a.ts' : SHA }); for (const a of [['compile'], ['build'], ['install'], ['run', 'crossMixLift']]) assert.equal(await f.go(...a), 2); assert.ok(f.calls.every(c => c[0] === 'git'));
  const g = fake({ exec: (c, a) => a[0] === 'status' ? '' : SHA }); fs.writeFileSync(join(g.root, 'installed.json'), JSON.stringify({ commit: 'b'.repeat(40) })); assert.equal(await g.go('run', 'crossMixLift'), 2); assert.deepEqual(g.phone(), []);
});
/* 假手機完整跑一輪：log＝手機上的紀錄（照送進去的測試名稱產生）、alive＝App 還在不在 */
function phoneRun({ log, alive = () => true, locked = false }) {
  let sc = '', n = 0; const f = fake({ io: { testDevice: createHash('sha256').update('U').digest('hex') }, exec: (c, a) => {
    if (c === 'git') return a[0] === 'status' ? '' : SHA;
    if (a.includes('list')) json(a, { result: { devices: [{ hardwareProperties: { udid: 'U', reality: 'physical' }, connectionProperties: { transportType: 'wired' } }] } });
    if (a.includes('lockState')) json(a, { result: { passcodeRequired: locked } });
    if (a.includes('launch')) { if (a.includes('-abaiQA')) { sc = a[a.indexOf('-abaiQA') + 1]; n++; } json(a, { result: { process: { processIdentifier: 100 + n } } }); }
    if (a.includes('processes')) json(a, { result: { runningProcesses: alive(n) ? [{ processIdentifier: 100 + n }] : [] } });
    if (a.includes('copy')) fs.writeFileSync(a.at(-1), log(sc, n));
    return ''; } });
  fs.writeFileSync(join(f.root, 'installed.json'), JSON.stringify({ commit: SHA })); return { ...f, launches: () => f.phone().filter(c => c.includes('launch')) };
}
const good = (s, extra = {}) => `1 QA IDENTITY bundle=${R.QA_ID} commit=${SHA} scenario=${s}\n2 ABAIQA-SUMMARY ${JSON.stringify({ run: s, crashes: 0, results: [{ id: 'crossMixLift', ok: true }], ...extra })}`;
test('完整跑一輪：只對測試 App 動作，結束一定回正常模式；鎖著不跑', async () => {
  const f = phoneRun({ log: s => good(s) }); assert.equal(await f.go('run', 'crossMixLift'), 0, f.said.join()); assert.ok(!fs.existsSync(join(f.root, 'lock')));
  for (const c of f.phone()) { const ids = c.join(' ').match(/com\.abai\.photo[.a-z]*/g) ?? []; assert.ok(ids.every(x => x === R.QA_ID), c.join(' ')); assert.doesNotMatch(c.join(' '), /uninstall|remove-existing|erase/); }
  assert.ok(!f.launches().at(-1).includes('-abaiQA')); assert.equal(f.launches().length, 2);
  const l = phoneRun({ log: good, locked: true }); assert.equal(await l.go('run', 'crossMixLift'), 2); assert.equal(l.launches().length, 0);
});
test('沒過、超過時間、App 一直被關掉：都算失敗，也都回正常模式', async () => {
  for (const o of [{ log: s => good(s, { results: [{ id: 'crossMixLift', ok: false }] }) }, { log: s => good(s).split('\n')[0] }, { log: () => '' }, { log: s => good(s).split('\n')[0], alive: () => false }]) {
    const f = phoneRun(o); assert.equal(await f.go('run', 'crossMixLift'), 1); assert.ok(!f.launches().at(-1).includes('-abaiQA')); assert.ok(f.launches().length <= 5); assert.ok(!fs.existsSync(join(f.root, 'lock')));
  }
  const back = phoneRun({ log: (s, n) => n > 1 ? good(s, { crashes: 1 }) : good(s).split('\n')[0], alive: n => n > 1 }); assert.equal(await back.go('run', 'crossMixLift'), 1); assert.match(back.said.join(), /重新打開/);
  assert.doesNotMatch(read('scripts/qa-app/cli.mjs'), /testDevice/);
});
test('不是指定的手機：讀完清單就停，不安裝、不啟動', async () => {
  const f = fake({ exec: (c, a) => { if (c === 'git') return a[0] === 'status' ? '' : SHA; if (a.includes('list')) json(a, { result: { devices: [{ hardwareProperties: { udid: 'other', reality: 'physical' }, connectionProperties: { transportType: 'wired' } }] } }); return ''; } });
  fs.writeFileSync(join(f.root, 'installed.json'), JSON.stringify({ commit: SHA })); assert.equal(await f.go('run', 'crossMixLift'), 2); assert.equal(f.phone().length, 1); assert.deepEqual(f.phone()[0].slice(-2), ['list', 'devices']);
});
test('結果：身分、版本、這一輪都對才認；少跑、略過、閃退、沒過都不算通過', () => {
  const s = R.scenarioFor('1800000000000', ['crossMixLift']), id = (b, c) => `1.0 QA IDENTITY bundle=${b} commit=${c} scenario=${s}`, sum = o => '2.0 ABAIQA-SUMMARY ' + JSON.stringify({ run: s, crashes: 0, results: [{ id: 'crossMixLift', ok: true }], ...o });
  assert.ok(R.readRun([id(R.QA_ID, SHA), sum()].join('\n'), s, SHA).summary); assert.equal(R.readRun([id(OLD, SHA), sum()].join('\n'), s, SHA).summary, null); assert.equal(R.readRun([id(R.QA_ID, 'b'.repeat(40)), sum()].join('\n'), s, SHA).summary, null);
  assert.equal(R.readRun([sum(), id(R.QA_ID, SHA)].join('\n'), s, SHA).summary, null, '這一輪開始之前的結果不能算'); assert.throws(() => R.readRun(`1 QA REFUSED scenario=${s} commit=x`, s, SHA), R.Refused);
  const v = (o, i = ['crossMixLift']) => R.verdict({ crashes: 0, results: [{ id: 'crossMixLift', ok: true }], ...o }, i).ok;
  assert.equal(v({}), true); assert.equal(v({ crashes: 1 }), false); assert.equal(v({}, ['crossMixLift', 'crossLift']), false); assert.equal(v({ results: [{ id: 'crossMixLift', ok: true, skipped: true }] }), false); assert.equal(v({ results: [{ id: 'crossMixLift', ok: false }] }), false);
  assert.ok(R.limitMs(Object.keys(R.ITEMS)) <= 3_600_000);
});
test('測試 App 的清單：跟正式的一樣，只差名稱、版本、沒有回跳、沒有相簿', () => {
  const a = plist('ios/App/App/Info.plist'), b = plist('ios/App/App/Info-QA.plist'), drop = [/* 測試 App 不接收別人傳來的範本檔 */ 'LSSupportsOpeningDocumentsInPlace', 'CFBundleDocumentTypes', 'CFBundleTypeName', 'CFBundleTypeRole', 'LSHandlerRank', 'LSItemContentTypes', 'UTExportedTypeDeclarations', 'UTTypeIdentifier', 'UTTypeDescription', 'UTTypeConformsTo', 'UTTypeTagSpecification', 'public.filename-extension', 'CFBundleURLTypes', 'CFBundleURLName', 'CFBundleURLSchemes', 'NSPhotoLibraryUsageDescription', 'NSPhotoLibraryAddUsageDescription', 'PHPhotoLibraryPreventAutomaticLimitedAccessAlert'];
  assert.deepEqual(b.keys.filter(k => k !== 'ABAIBuildCommit'), a.keys.filter(k => !drop.includes(k))); assert.match(b.s, /<string>ABAI 測試<\/string>/); assert.doesNotMatch(b.s, /com\.abai\.photo/);
  const p = read('ios/App/App.xcodeproj/project.pbxproj'); assert.equal(p.split('ABAI_BUNDLE_ID:default=com.abai.photo)').length, 3, '正式版的代號不變'); assert.equal(p.split('ABAI_INFOPLIST:default=App/Info.plist)').length, 3, '正式版的清單不變');
  assert.doesNotMatch(p, /CODE_SIGN_ENTITLEMENTS/); assert.equal(execFileSync('git', ['ls-files', '*.entitlements'], { encoding: 'utf8' }).trim(), '');
});
test('原生程式：沒有共用容器與鑰匙圈；碰相簿的每個入口在測試 App 都先擋下', () => {
  const dir = 'ios/App/App/', files = readdirSync(dir).filter(f => f.endsWith('.swift'));
  for (const f of files) assert.doesNotMatch(read(dir + f), /forSecurityApplicationGroup|UserDefaults\(suiteName|SecItem(Add|Copy|Update|Delete)|NSUbiquitous/, f);
  const touch = /PHPhotoLibrary\.|PHPhotoLibrary\.shared|PHAsset\.fetch|PHAssetCollection\.fetch|PHPickerViewController\(|requestContentEditingInput/;
  for (const f of files.filter(f => touch.test(read(dir + f)))) { assert.ok(['PhotoLibraryPlugin.swift', 'NativePhotosPlugin.swift', 'ABAICollageView.swift'].includes(f), `新的檔案會碰相簿，要先擋：${f}`); }
  for (const [f, open] of [['PhotoLibraryPlugin.swift', ['available', 'openSettings']], ['NativePhotosPlugin.swift', []]]) {
    for (const part of read(dir + f).split(/(?=    @objc func )/).slice(1)) { const name = /func (\w+)/.exec(part)[1], body = part.split(/\n    \}\n/)[0]; if (open.includes(name) || !touch.test(body) && f !== 'PhotoLibraryPlugin.swift') continue;
      const g = body.search(/ABAIVariant\.(photos|isQA)/), t = body.search(touch); assert.ok(g >= 0 && (t < 0 || g < t), `${f} ${name} 沒有先擋`); }
  }
  for (const f of ['createNew', 'editOriginal']) assert.match(read(dir + 'NativePhotosPlugin.swift').split(`private func ${f}(`)[1].slice(0, 420), /guard ABAIVariant\.photos/);
  assert.match(read(dir + 'ABAICollageView.swift'), /func pickPhoto\(for t: PickTarget\) \{\n\s+guard ABAIVariant\.photos/);
});
test('網頁程式：測試 App 不登入、不用原本的回跳；沒帶編譯設定時跟以前一樣', () => {
  assert.match(read('utils/supabase.ts'), /isAuthReady = !IS_QA_APP && /); assert.match(read('utils/native.ts'), /IS_QA_APP \? 'com\.abai\.photo\.qa' : 'com\.abai\.photo'/);
  assert.match(read('utils/appVariant.ts'), /VITE_ABAI_APP \?\? ''\) === 'qa'/); for (const f of execFileSync('git', ['ls-files', '.env*', 'vite.config.*', '.github'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean)) assert.doesNotMatch(read(f), /VITE_ABAI_APP|com\.abai\.photo\.qa/, f);
});
test('上架版：正式程式不能用到只有測試版才編進去的東西', () => {
  const dir = 'ios/App/App/'; for (const f of readdirSync(dir).filter(f => f.endsWith('.swift') && f !== 'QAPlugin.swift')) assert.doesNotMatch(read(dir + f).replace(/^#if DEBUG[\s\S]*?^#endif/gm, ''), /\bQAPlugin\./, f);
});
test('給 App 的參數不會被 devicectl 當成自己的選項（短選項會連在一起解析：-abaiCommit 被當成 -t）', () => {
  const a = R.deviceArgs('start', 'U', R.scenarioFor('1800000000000', ['crossMixLift']), SHA), mine = a.slice(a.indexOf(R.QA_ID) + 1).filter(x => x.startsWith('-'));
  assert.deepEqual(mine, ['-abaiQA', '-abaiSHA']); for (const x of mine) assert.doesNotMatch(x, /[tqvjdh]/); assert.ok(read('ios/App/App/QAPlugin.swift').includes('"-abaiSHA"'));
  assert.match(read('scripts/qa-app/runner.mjs'), /'devicectl', '--json-output', json, \.\.\.args/);
});

test('含刪除字樣只放行 crossDelete120 這一個測試代號，別的位置、別的寫法照樣擋', () => {
  const go = s => R.deviceArgs('start', 'U', s, SHA), ok = R.scenarioFor('1800000000000', ['crossSort120', 'crossDelete120']);
  assert.ok(go(ok).includes(ok));
  for (const s of ['crossDelete120', 'delete', ok + ',delete', ok.replace('crossDelete120', 'crossdelete120'), ok.replace('crossDelete120', 'crossDelete1200'), ok + ' --remove-existing-content']) assert.throws(() => go(s), R.Refused);
  for (const [k, ...v] of [['install', 'U', '/x/crossDelete120'], ['log', 'U', '/x/crossDelete120'], ['pictures', 'U', '/x/crossDelete120'], ['normal', 'crossDelete120'], ['start', 'crossDelete120', ok, SHA]]) assert.throws(() => R.deviceArgs(k, ...v), R.Refused);
});

/* 「ABAI 測試」固定入口的規則：只認這一個 App、這一支手機、這幾個動作、這些測試項。
   這裡沒有任何可以從外面改的參數；要改規則就改這個檔、走提交紀錄。 */
import { createHash } from 'node:crypto';

export const QA_ID = 'com.abai.photo.qa';
/* 手機序號只存雜湊，不把序號寫進專案 */
export const DEVICE_SHA256 = '749ef7ada8797a0ca1eb02e7b8e224a57f80d21f40ae08a89d6bfa4173285697';
export const ACTIONS = ['check', 'compile', 'build', 'install', 'run', 'results'];
/* 全部只用現場產生的合成照片；不開相簿、相機、檔案選擇器。tap＝要錄真螢幕，手機上需要有人按一次「錄製螢幕」 */
export const ITEMS = {
  collageLift120: {}, collageHandleOnly: {}, collageSwapLift: {}, collageHoldThrough: {}, collageMotionToggle: {},
  collageMotionLeave: { tap: true }, collageSwitch: { tap: true }, collageOneLayer: { tap: true },
  crossMixLift: {}, crossLift: {}, crossLayoutLift: {}, crossSwapLift: {}, crossGrip: {}, crossHandleOnly: {}, crossParts: {}, crossCellParts: {}, crossCellLift: {},
  crossMotion: {}, crossRatioRide: { tap: true }, crossRatioEdge: {}, crossStageZoom: {}, crossZoomLayout: {}, crossZoomJitter: {}, crossZoomCenter: {}, crossPanelZoom: {},
  crossPan120: {}, crossDelete120: {}, crossSort120: {}, crossGlide120: {}, crossShuffle: {}, crossTidy: {}, crossMenu: {}, crossSeam: {}, crossSeamGuide: {},
  crossFastNoSnap: {}, crossPageCopy: {}, crossManyPages: {}, crossStyleMove: {}, crossGlass: {}, crossStagePicture: {}, crossKeepPick: {},
  zoomRing: {}, editFluency: {}, nativeParity: {},
};
export const MAX_ITEMS = 8;
export class Refused extends Error {}
const refuse = why => { throw new Refused(why); };

/** 把使用者打的字變成動作。多一個字、任何「-」開頭的參數、不在名單上的項目都直接拒絕 */
export function parse(argv) {
  const [action, ...rest] = argv;
  if (!ACTIONS.includes(action)) refuse(`沒有這個動作：${action ?? '（空白）'}。只有 ${ACTIONS.join('、')}`);
  if (action !== 'run') { if (rest.length) refuse(`${action} 不接受任何參數`); return { action, items: [] }; }
  if (!rest.length) refuse('要指定測試項目');
  for (const x of rest) if (!Object.hasOwn(ITEMS, x)) refuse(`不在測試名單上：${x}`);
  if (new Set(rest).size !== rest.length) refuse('測試項目重複');
  if (rest.length > MAX_ITEMS) refuse(`一次最多 ${MAX_ITEMS} 項`);
  return { action, items: rest };
}

/* 能對手機做的事只有這幾種，而且長相固定 */
const SHAPES = {
  list: () => ['list', 'devices'],
  lock: u => ['device', 'info', 'lockState', '--device', u],
  processes: u => ['device', 'info', 'processes', '--device', u],
  install: (u, app) => ['device', 'install', 'app', '--device', u, app],
  start: (u, scenario, commit) => ['device', 'process', 'launch', '--device', u, '--terminate-existing', QA_ID, '-abaiQA', scenario, '-abaiSHA', commit],
  normal: u => ['device', 'process', 'launch', '--device', u, '--terminate-existing', QA_ID],
  /* 測試自己截的對照圖（合成素材），只在沒過時拿 */
  pictures: (u, to) => ['device', 'copy', 'from', '--device', u, '--domain-type', 'appDataContainer', '--domain-identifier', QA_ID, '--source', 'Documents/qa-held', '--destination', to],
  log: (u, to) => ['device', 'copy', 'from', '--device', u, '--domain-type', 'appDataContainer', '--domain-identifier', QA_ID, '--source', 'Documents/abaiqa.log', '--destination', to],
};
/** 組出要給 devicectl 的參數；最後再整串檢查一次，出現別的 ABAI 代號、移除或清空的字眼就拒絕 */
export function deviceArgs(kind, ...values) {
  if (!Object.hasOwn(SHAPES, kind)) refuse(`不允許的手機動作：${kind}`);
  const args = SHAPES[kind](...values);
  for (const [i, a] of args.entries()) {
    if (typeof a !== 'string' || !a) refuse('手機動作的參數不完整');
    if (/com\.abai\.photo/i.test(a) && a !== QA_ID) refuse(`只能操作 ${QA_ID}，不能碰 ${a}`);
    /* 使用者 12/30 同意的唯一例外：開測試時，測試清單裡剛好叫 crossDelete120 的那一項（只刪測試臨時建的頁面） */
    const checked = kind === 'start' && args[i - 1] === '-abaiQA' && scenarioOK(a) ? a.split(':')[1].split(',').filter(x => x !== 'crossDelete120').join(',') : a;
    if (/uninstall|remove-existing|erase|reset|delete/i.test(checked)) refuse(`不允許移除或清空：${a}`);
  }
  if (kind === 'start' && (!scenarioOK(values[1]) || !/^[0-9a-f]{40}$/.test(values[2]))) refuse('測試名稱或版本編號格式不對');
  return args;
}
export const scenarioFor = (stamp, items) => `pro-1-qa${stamp}-nat:${items.join(',')}`;
const scenarioOK = s => { const m = /^pro-1-qa\d{8,16}-nat:([A-Za-z0-9,]+)$/.exec(s); return !!m && m[1].split(',').every(x => Object.hasOwn(ITEMS, x)); };

/** 從 devicectl 的清單挑出那一支手機：序號要對、要是真手機、要用線接著 */
export function pickDevice(list, want = DEVICE_SHA256) {
  const all = list?.result?.devices ?? [], d = all.find(x => createHash('sha256').update(String(x.hardwareProperties?.udid ?? '')).digest('hex') === want);
  if (!d) refuse('找不到指定的手機');
  if (d.hardwareProperties.reality !== 'physical') refuse('不是真的手機');
  if (d.connectionProperties?.transportType !== 'wired') refuse('手機沒有用線接著');
  return d.hardwareProperties.udid;
}

/** 核對編好的 App：代號、版本、沒有登入回跳、沒有相簿用途說明；簽過章的再核對權限只有自己的 */
export function checkApp(info, entitlements, commit, signed) {
  if (info.CFBundleIdentifier !== QA_ID) refuse(`App 代號不對：${info.CFBundleIdentifier}`);
  if (info.ABAIBuildCommit !== commit) refuse(`App 版本不對：${info.ABAIBuildCommit}，應該是 ${commit}`);
  if (info.CFBundleURLTypes) refuse('測試 App 不能有登入回跳網址');
  for (const k of Object.keys(info)) if (/^NSPhotoLibrary/.test(k)) refuse('測試 App 不能要求相簿權限');
  if (!signed) return;
  const id = entitlements?.['application-identifier'], own = /^[A-Z0-9]{10}\.com\.abai\.photo\.qa$/;
  if (!own.test(id ?? '')) refuse(`簽章的 App 代號不對：${id}`);
  for (const [k, v] of Object.entries(entitlements)) {
    if (['application-identifier', 'com.apple.developer.team-identifier', 'get-task-allow'].includes(k)) continue;
    if (k === 'keychain-access-groups' && Array.isArray(v) && v.every(g => g === id)) continue;
    refuse(`不允許的共用權限：${k}`);
  }
}

/** 從手機紀錄找出這一輪：身分（代號、版本）要對，才認結果 */
export function readRun(log, scenario, commit) {
  const lines = log.split('\n'), mine = lines.findIndex(l => l.endsWith(`QA IDENTITY bundle=${QA_ID} commit=${commit} scenario=${scenario}`));
  if (lines.some(l => l.includes('QA REFUSED scenario=' + scenario))) refuse('手機上的 App 拒絕這一輪（版本或名稱不符）');
  if (mine < 0) return { started: false, summary: null };
  const hit = lines.slice(mine).map(l => l.split('ABAIQA-SUMMARY ')[1]).filter(Boolean).map(x => { try { return JSON.parse(x); } catch { return null; } }).find(x => x?.run === scenario);
  return { started: true, summary: hit ?? null };
}
/** 每一項都要真的跑過而且過了才算過；略過的、少跑的、閃退的都不算 */
export function verdict(summary, items) {
  const rows = summary.results ?? [], missing = items.filter(i => !rows.some(r => r.id === i)), bad = rows.filter(r => !r.ok), skipped = rows.filter(r => r.skipped);
  return { ok: !missing.length && !bad.length && !skipped.length && !(summary.crashes > 0), missing, failed: bad.map(r => r.id), skipped: skipped.map(r => r.id), crashes: summary.crashes ?? 0 };
}
export const limitMs = items => Math.min(60, 5 + items.reduce((n, i) => n + (ITEMS[i].tap ? 8 : 6), 0)) * 60_000;

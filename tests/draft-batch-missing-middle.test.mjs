/* R15：批量草稿 A/B/C 缺中間 B 時，直接執行真正的 internalizeBatch（從 utils/toolDraft.ts 原文取出、去型別），
   C 必須保留、帶著自己的調整，不能套到 A 的；目前這張是 B 時不能把 B 的參數套給別張；讀取故障要整份退回 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformSync } from 'esbuild';
const src = fs.readFileSync(new URL('../utils/toolDraft.ts', import.meta.url), 'utf8');
const pick = (start, end) => { const a = src.indexOf(start); const b = src.indexOf(end, a); assert.ok(a >= 0 && b > a, start); return src.slice(a, b); };
const code = [pick('const isObj =', 'async function internalizeBatch'), pick('async function internalizeBatch', '/** 這份參數裡用到的附加照片')].join('\n');
const js = transformSync(code, { loader: 'ts' }).code;
const make = (env) => new Function(...Object.keys(env), js + '\nreturn internalizeBatch;')(...Object.values(env));
const FP = 'file:';
const env = (missing, readFail = false) => ({
  isFileRef: v => typeof v === 'string' && v.startsWith(FP), missingFiles: new Set(missing),
  fileRefUrl: async id => 'url-' + id, readAsset: async () => { if (readFail) throw new Error('draft-read-failed'); return null; },
  blobToUrl: async () => 'blob', storedAssets: new Map(), verifiedAt: new Map(),
});
const state = (idx) => ({ params: { exposure: idx === 0 ? 10 : idx === 1 ? 20 : 30 }, geo: { r: idx }, history: ['top'],
  batch: { idx, list: ['A', 'B', 'C'].map(n => ({ src: 'idbtool:' + FP + n })),
    solo: { 0: { params: { exposure: 10 }, geo: { r: 0 } }, 1: { params: { exposure: 20 }, geo: { r: 1 } }, 2: { params: { exposure: 30 }, geo: { r: 2 } } },
    hist: { 0: { items: ['hA'], idx: 0 }, 1: { items: ['hB'], idx: 0 }, 2: { items: ['hC'], idx: 0 } }, ownGeo: { 2: { g: 'C' } }, ownMask: { 1: { m: 'B' } }, linked: [true, false, true] } });

test('缺中間 B：保留 A、C，C 帶著自己的設定', async () => {
  const r = await make(env([FP + 'B']))(state(0), new Map());
  assert.equal(r.lost, 1);
  const b = r.state.batch;
  assert.deepEqual(b.list.map(x => x.src), ['url-' + FP + 'A', 'url-' + FP + 'C']);
  assert.equal(b.solo[1].params.exposure, 30); assert.deepEqual(b.hist[1].items, ['hC']);
  assert.deepEqual(b.ownGeo, { 1: { g: 'C' } }); assert.deepEqual(b.ownMask, {}); assert.deepEqual(b.linked, [true, true]);
  assert.equal(b.idx, 0); assert.equal(r.state.params.exposure, 10);
});
test('目前這張正是缺的 B：最上層換成 C 自己的那份，不把 B 的套給別張', async () => {
  const r = await make(env([FP + 'B']))(state(1), new Map());
  assert.equal(r.state.batch.idx, 0);
  assert.equal(r.state.params.exposure, 10); assert.deepEqual(r.state.history.items, ['hA']);
  assert.equal(r.state.batch.solo[0], undefined);
});
test('目前這張是 C：C 移到第 2 位仍是目前這張、參數不變', async () => {
  const r = await make(env([FP + 'B']))(state(2), new Map());
  assert.equal(r.state.batch.idx, 1); assert.equal(r.state.params.exposure, 30);
});
test('只剩 1 張：變回單張編輯；全缺：整份退回', async () => {
  const one = await make(env([FP + 'A', FP + 'B']))(state(2), new Map());
  assert.equal(one.state.batch, undefined); assert.equal(one.state.params.exposure, 30);
  const dead = await make(env([FP + 'A', FP + 'B', FP + 'C']))(state(0), new Map());
  assert.deepEqual(dead, { dead: true });
});
test('資料庫讀取故障：丟出錯誤（上游 loadDraft 整份回 null、草稿保留），不會變成缺圖單張', async () => {
  const s = state(0); s.batch.list[1].src = 'idbtool:asset:B';
  await assert.rejects(make(env([], true))(s, new Map()), /draft-read-failed/);
});
test('真機測項用的「模擬缺檔」只在測試設定時有作用，且接在原生回報之後', () => {
  const at = src.indexOf('const miss = new Set(r.missing);');
  const hook = src.indexOf('__abaiQAMissing', at);
  assert.ok(at > 0 && hook > at && hook - at < 300);
  assert.match(src.slice(at, hook + 120), /Array\.isArray\(qaMiss\)/);
});
test('真機用「第幾張讀不回來」模擬：跟真的缺 B 結果一樣', async () => {
  globalThis.__abaiQAMissingIdx = [1];
  try { const r = await make(env([]))(state(0), new Map());
    assert.equal(r.lost, 1); assert.equal(r.state.batch.solo[1].params.exposure, 30); }
  finally { delete globalThis.__abaiQAMissingIdx; }
});

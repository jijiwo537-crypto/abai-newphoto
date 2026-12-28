import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../utils/selectHaptic.ts', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('export function selectionFeels'), src.indexOf('/** key：'));
const feels = new Function(body.replace('export ', '').replace(/\(o: \{[^}]*\}\)/, '(o)') + ';return selectionFeels;')();
const base = { prev: null, next: 'f:a', last: null, clearedAt: -1e9, touchDownAt: 990, touchedAt: 1000, now: 1010 };
test('點選物件會震、換另一個物件也會震', () => { assert.equal(feels(base), true); assert.equal(feels({ ...base, prev: 'f:b' }), true); });
test('取消選取、沒有變化不震', () => { assert.equal(feels({ ...base, prev: 'f:a', next: null }), false); assert.equal(feels({ ...base, prev: 'f:a' }), false); });
test('不是手指在畫面上點的（新增、復原）不震', () => assert.equal(feels({ ...base, touchedAt: 100 }), false));
test('同一下手指裡先取消又選回同一個不震，隔一下再點就會震', () => {
  assert.equal(feels({ ...base, last: 'f:a', clearedAt: 995 }), false);
  assert.equal(feels({ ...base, last: 'f:a', clearedAt: 500 }), true); });
test('從某一格退回整個佈局不震，從佈局點進某一格會震', () => {
  assert.equal(feels({ ...base, prev: 'l:x:2', next: 'l:x:' }), false); assert.equal(feels({ ...base, prev: 'l:x:', next: 'l:x:2' }), true); });

import test from 'node:test';
import assert from 'node:assert/strict';
import {loadUtility} from './support/load-utility.mjs';
const { recoveryMessage } = await loadUtility('shellRecovery');
for (const [action, error, expectation] of [
  ['gallery', new Error('iCloud network'), /下載/],
  ['gallery', {name:'NotAllowedError'}, /設定/],
  ['gallery', 'Denied', /設定/],
  ['gallery', 'PHPhotosErrorDomain Code=3311', /設定/],
  ['access', null, /設定/],
  ['save', { code: 'ENOSPC' }, /空間不足/],
  ['save', { name: 'QuotaExceededError' }, /空間不足/],
  ['save', null, /留在編輯頁/],
  ['draft', null, /稍後再試/],
  ['import', new Error('/private/path.jpg'), /格式/],
]) test(`復原訊息 ${action} ${expectation}`, () => {
  const message = recoveryMessage(error, action);
  assert.match(message, expectation);
  assert.ok(!message.includes('/private/'));
});

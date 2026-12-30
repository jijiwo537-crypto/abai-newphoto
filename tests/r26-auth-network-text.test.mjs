/* R26／R18：斷網時登入、寄驗證碼的錯誤要說「連不上伺服器」，不能是籠統的「出了點問題」。
   取 utils/auth.ts 真正的 authErrText 原文、去型別來驗 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformSync } from 'esbuild';
const src = fs.readFileSync(new URL('../utils/auth.ts', import.meta.url), 'utf8');
const a = src.indexOf('export const authErrText ='); const b = src.indexOf('\n};', a) + 3;
const authErrText = new Function(transformSync(src.slice(a, b).replace('export const', 'const') + '\nreturn authErrText;', { loader: 'ts' }).code)();
const NET = '連不上伺服器，檢查一下網路';
const retry = (message, status) => Object.assign(new Error(message), { name: 'AuthRetryableFetchError', status });
test('iPhone 斷網（Load failed，Supabase 包成 status 0）→ 說網路', () => { assert.equal(authErrText(retry('Load failed', 0)), NET); });
test('原生網路層的離線訊息 → 說網路', () => {
  assert.equal(authErrText(new Error('The Internet connection appears to be offline.')), NET);
  assert.equal(authErrText(new Error('The network connection was lost.')), NET);
  assert.equal(authErrText(new Error('The request timed out.')), NET);
});
test('桌面瀏覽器的 Failed to fetch 照舊說網路', () => { assert.equal(authErrText(retry('Failed to fetch', 0)), NET); });
test('伺服器 5xx（有狀態碼）不誤報成斷網', () => { assert.notEqual(authErrText(retry('HTTP 503', 503)), NET); });
test('其他既有訊息不受影響', () => {
  assert.equal(authErrText(new Error('Invalid login credentials')), '帳號或密碼不對');
  assert.equal(authErrText(Object.assign(new Error('Email rate limit exceeded'), { status: 429 })), '太頻繁了，等一下再試');
  assert.equal(authErrText(new Error('Token has expired or is invalid')), '驗證碼過期了，請重新取得');
});

/* R18：登出以手機上實際登入狀態為準。取 utils/auth.ts 真正的 signOut 原文、去型別，用假的登入套件驗三種情況 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformSync } from 'esbuild';
const src = fs.readFileSync(new URL('../utils/auth.ts', import.meta.url), 'utf8');
const a = src.indexOf('export const signOut = async'); const b = src.indexOf('\n};', a) + 3;
const js = transformSync(src.slice(a, b).replace('export const', 'const') + '\nreturn signOut;', { loader: 'ts' }).code;
const mk = (err, session, sessionThrows = false) => new Function('supabase', js)({ auth: {
  signOut: async () => ({ error: err }),
  getSession: async () => { if (sessionThrows) throw new Error('x'); return { data: { session } }; } } });
const E = new Error('network');
test('網路正常：成功', async () => { await mk(null, null)(); });
test('網路失敗但手機上已登出：當作成功，不跳失敗', async () => { await mk(E, null)(); });
test('網路失敗且手機上還在登入：回報失敗', async () => { await assert.rejects(mk(E, { u: 1 })(), /network/); });
test('連查狀態都失敗：保守回報失敗', async () => { await assert.rejects(mk(E, null, true)(), /network/); });

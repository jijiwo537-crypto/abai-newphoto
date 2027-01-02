#!/usr/bin/env node
/* 「ABAI 測試」固定入口：node scripts/qa-app/cli.mjs <check|compile|build|install|run 項目…|results>
   位置、手機、App 代號都寫死在 rules.mjs，不接受其他參數 */
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { main } from './runner.mjs';

const exec = (cmd, args, { cwd, env, timeout, stdoutOnly } = {}) => new Promise(done => execFile(cmd, args, { cwd, env: { ...process.env, ...env }, timeout, killSignal: 'SIGKILL', maxBuffer: 64e6 },
  (e, out, err) => done({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out: stdoutOnly && !e ? out : out + err + (e?.killed ? '（超過時間）' : '') })));
process.exitCode = await main(process.argv.slice(2), {
  repo: resolve(dirname(fileURLToPath(import.meta.url)), '../..'), root: join(homedir(), 'Library/Application Support/ABAI-QA-App'),
  exec, fs, pid: process.pid, alive: p => { try { process.kill(p, 0); return true; } catch (e) { return e.code === 'EPERM'; } },
  now: () => Date.now(), sleep: ms => new Promise(r => setTimeout(r, ms)), say: t => console.log(t),
});

/* 影片離開畫面就要真的關掉（utils/videoClose.ts）；只是搬位置的不能關 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformSync } from 'esbuild';
const js = transformSync(fs.readFileSync(new URL('../utils/videoClose.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'cjs' }).code;
const mod = { exports: {} }; new Function('module', 'exports', js)(mod, mod.exports);
const { closeOnLeave } = mod.exports, wait = () => new Promise(r => setTimeout(r, 5));
const video = () => ({ isConnected: true, did: [], pause() { this.did.push('pause'); }, removeAttribute(k) { this.did.push(k); }, load() { this.did.push('load'); } });
test('離開畫面：暫停、拿掉檔案、關掉', async () => { const v = video(), off = closeOnLeave(v); v.isConnected = false; off(); await wait(); assert.deepEqual(v.did, ['pause', 'src', 'load']); });
test('只是搬到別的位置：不動它', async () => { const v = video(), off = closeOnLeave(v); off(); await wait(); assert.deepEqual(v.did, []); });
test('成品頁、IG 預覽的影片都有接上', () => {
  for (const [f, n] of [['CollageTool', 1], ['GridLayoutTool', 1], ['IgPreview', 2]]) assert.equal(fs.readFileSync(new URL(`../components/${f}.tsx`, import.meta.url), 'utf8').split('ref={closeOnLeave}').length - 1, n, f);
});

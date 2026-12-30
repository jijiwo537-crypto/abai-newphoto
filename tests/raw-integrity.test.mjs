/* R20：截斷的 RAW 要被認出來（不能拿內嵌小預覽頂替），完整的 CC0 RAW 一律不能誤判 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformSync } from 'esbuild';
const js = transformSync(fs.readFileSync(new URL('../utils/rawIntegrity.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'cjs' }).code;
const m = { exports: {} }; new Function('module', 'exports', js)(m, m.exports);
const { rawLooksTruncated } = m.exports;
const dir = '/Users/abai/Library/Caches/claude-v134-run/assets-ready/';
const ab = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const has = fs.existsSync(dir);
for (const n of ['CC0-iPhoneXS.dng', 'CC0-iPhone12Pro-ProRAW.dng', 'CC0-Pixel6Pro.dng', 'CC0-AdobeConverter-lossy.dng'])
  test(`完整檔不誤判：${n}`, { skip: !has }, () => assert.equal(rawLooksTruncated(ab(fs.readFileSync(dir + n))), false));
test('截斷檔（XS 只留前 120KB）認得出來', { skip: !has }, () => assert.equal(rawLooksTruncated(ab(fs.readFileSync(dir + 'BAD-truncated.dng'))), true));
test('四個完整檔各截一半、各少最後 10%（影像資料缺了），全都認得出來', { skip: !has }, () => {
  for (const n of ['CC0-iPhoneXS.dng', 'CC0-iPhone12Pro-ProRAW.dng', 'CC0-Pixel6Pro.dng', 'CC0-AdobeConverter-lossy.dng']) {
    const b = fs.readFileSync(dir + n);
    assert.equal(rawLooksTruncated(ab(b.subarray(0, b.length >> 1))), true, n + ' 一半');
    assert.equal(rawLooksTruncated(ab(b.subarray(0, Math.floor(b.length * 0.9)))), true, n + ' 少 10%');
  }
});
test('不是 TIFF 架構的不判斷（亂碼、文字檔交給後面的解碼去失敗）', () => {
  assert.equal(rawLooksTruncated(new TextEncoder().encode('hello this is not a raw file').buffer), false);
  assert.equal(rawLooksTruncated(new Uint8Array([1, 2, 3]).buffer), true);
});
test('只讀開頭 4MB 時：完整檔不誤判、截一半的照樣認得出來', { skip: !has }, () => {
  for (const n of ['CC0-iPhoneXS.dng', 'CC0-iPhone12Pro-ProRAW.dng', 'CC0-Pixel6Pro.dng', 'CC0-AdobeConverter-lossy.dng']) {
    const b = fs.readFileSync(dir + n), head = l => ab(b.subarray(0, Math.min(l, 4 << 20)));
    assert.equal(rawLooksTruncated(head(b.length), b.length), false, n + ' 完整');
    const half = b.length >> 1;
    assert.equal(rawLooksTruncated(head(half), half), true, n + ' 一半');
  }
});

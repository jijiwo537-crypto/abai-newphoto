import test from 'node:test';
import assert from 'node:assert/strict';
import {loadUtility} from './support/load-utility.mjs';

const {collectRecording, videoReachesEnd} = await loadUtility('videoCompletion');
const {requireFullSize} = await loadUtility('fullResExport');

test('錄影片段依序合併，等待最後一次 dataavailable 和 stop', async () => {
  const rec = {};
  const finish = collectRecording(rec, 'video/mp4');
  rec.ondataavailable({data: new Blob(['abc'])});
  const result = finish();
  rec.ondataavailable({data: new Blob(['def'])});
  rec.onstop();
  const file = await result;
  assert.equal(await file.text(), 'abcdef');
  assert.equal(file.type, 'video/mp4');
  assert.equal(rec.onstop, null);
});

test('停止逾時或編碼錯誤都不能把已收到的片段當成成品', async () => {
  for (const mode of ['timeout', 'error', 'empty']) {
    const rec = {};
    const finish = collectRecording(rec, 'video/mp4');
    if (mode !== 'empty') rec.ondataavailable({data: new Blob(['partial'])});
    if (mode === 'error') rec.onerror();
    if (mode !== 'timeout') rec.onstop();
    await assert.rejects(finish(10), /影片/);
    assert.equal(rec.ondataavailable, null);
    assert.equal(rec.onerror, null);
  }
});

test('空影片、無效片長直接拒絕，不配置解碼器', async () => {
  assert.equal(await videoReachesEnd(new Blob(), 2), false);
  for (const t of [0, -1, NaN, Infinity]) assert.equal(await videoReachesEnd(new Blob(['abc']), t), false);
});

test('原尺寸重算缺失或畫布編碼回空，結果不能冒充有效網址', () => {
  for (const url of [null, '', 'data:,']) assert.throws(() => requireFullSize(url), /原尺寸/);
  assert.equal(requireFullSize('blob:test'), 'blob:test');
});

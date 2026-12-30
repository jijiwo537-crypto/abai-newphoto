import { loadUtility } from './support/load-utility.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const {resolveSource} = await loadUtility('fullResolutionSource');
const {writeOpaqueCanvas} = await loadUtility('canvasPixels');
const {drawCoveredPhoto} = await loadUtility('coveredPhoto');

test('合併失敗不可輸出原圖，下次重試可共用正確的完整結果', async () => {
  const steps = { beauty: {input:'original'}, merge: {input:'beauty'} };
  let count = 0;
  const render = async (_, input) => ++count === 2 ? null : input + '+';
  const resolve = () => resolveSource('merge', steps, render);
  await assert.rejects(resolve(), /原尺寸/);
  assert.deepEqual(await Promise.all([resolve(),resolve()]), ['original++','original++']);
  assert.equal(count, 3);
});

function fixture(mode) {
  const canvas = {width:4096,height:1025};
  const reads = [], writes = [];
  const ctx = {
    canvas, getContextAttributes:()=>({colorSpace:'display-p3'}),
    getImageData(x,y,w,h,options) {
      assert.equal(options.colorSpace,'display-p3');
      assert.equal(x,0);
      reads.push([y,h]);
      const data = new Uint8ClampedArray(w*h*4).fill(255);
      if (mode==='alpha' && y) data[3]=254;
      return {data, colorSpace:mode==='srgb'?'srgb':'display-p3'};
    }
  };
  const writer = {
    async append(bytes){writes.push(bytes.length);return mode!=='failure';},
    async finish(w,h,p3){assert.deepEqual([w,h],[canvas.width,canvas.height]);return p3?'wide':'srgb';},
    abort(){writes.push('abort');}
  };
  return {ctx,writer,reads,writes};
}
test('分段輸出維持原尺寸、正確色域及最後不足一段的像素', async () => {
  for (const mode of ['wide','srgb']) {
    const {ctx,writer,reads,writes} = fixture(mode);
    assert.equal(await writeOpaqueCanvas(ctx,writer),mode);
    assert.deepEqual(reads,[[0,512],[512,512],[1024,1]]);
    assert.deepEqual(writes,[8388608,8388608,16384]);
  }
});
test('有透明像素或傳送中斷，清掉未完成的原生暫存檔', async () => {
  for (const mode of ['alpha','failure']) {
    const {ctx,writer,writes} = fixture(mode);
    assert.equal(await writeOpaqueCanvas(ctx,writer),null);
    assert.deepEqual(writes,[8388608,'abort']);
  }
});
test('整格已蓋滿只畫一次，少一列時仍要補邊', () => {
  const calls = [];
  const ctx = { getTransform:()=>({a:1,b:0,c:0,d:1,e:0,f:0}),globalCompositeOperation:'source-over',
    save(){},restore(){},setTransform(){},beginPath(){},rect(){},clip(){},drawImage(...args){calls.push(args);} };
  const image = {width:4000,height:3000};
  drawCoveredPhoto(ctx,image,0,0,4000,3000,0,0,1000,750);
  assert.equal(calls.length,1);
  drawCoveredPhoto(ctx,image,0,0,4000,3000,0,0,1000,750,[0,0,1000,751]);
  assert.ok(calls.some(c=>c[2]===2999 && c[4]===1));
});

test('草稿兼容舊照片、檔案參照和 iPhone 無法寫入 Blob 時的備援位元組', async () => {
  const {decodePhoto} = await loadUtility('draftDatabase');
  const bytes = Uint8Array.of(0, 255, 128, 23);
  const blob = new Blob([bytes], {type:'image/heic'});
  assert.equal(decodePhoto(blob),blob);
  assert.equal(decodePhoto('file:original.heic'),'file:original.heic');
  const restored=decodePhoto({type:blob.type, bytes:bytes.buffer});
  assert.equal(restored.type,blob.type);
  assert.deepEqual(new Uint8Array(await restored.arrayBuffer()),bytes);
  assert.equal(decodePhoto({bytes:'broken',type:blob.type}),null);
});

test('拼圖錄影碼率隨解析度及幀率上升，格式不受支援時不冒用其他副檔名', async () => {
  const {videoBitrateFor,videoScaleFor,collageVideoMime} = await loadUtility('collageVideoFormat');
  assert.equal(videoScaleFor(1080,720,1280),1.5);
  assert.equal(videoScaleFor(1080,1280,720),1.5);
  const hd = videoBitrateFor(1920,1080,30);
  assert.ok(hd > videoBitrateFor(1280,720,30));
  assert.ok(videoBitrateFor(1920,1080,60) > hd);
  assert.equal(videoBitrateFor(3840,2160,120),60000000);
  const supported = type => type==='video/mp4';
  assert.equal(collageVideoMime('mov',supported),'');
  assert.equal(collageVideoMime('auto',supported),'video/mp4');
});

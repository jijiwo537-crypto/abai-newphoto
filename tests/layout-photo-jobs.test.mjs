import assert from 'node:assert/strict';
import test from 'node:test';
import {loadUtility} from './support/load-utility.mjs';
const {LayoutPhotoJobs,prepareLayoutPhoto}=await loadUtility('layoutPhotoJobs');
const delayed=()=>{
  let finish;
  const wait=new Promise(resolve=>{finish=resolve;});
  return {finish, idle:()=>wait};
};
const image={naturalWidth:4032,naturalHeight:3024,decode:async()=>{}};

test('放大解碼、尺寸或貼圖失敗都保留舊圖，同網址仍可再嘗試',async()=>{
  const jobs=new LayoutPhotoJobs();
  let swaps=0;
  const change=(im,ready=true)=>jobs.changeSource('small','full',signal=>
    prepareLayoutPhoto(im,signal,async()=>ready,()=>swaps++));
  await change({...image,decode:async()=>{throw Error('decode');}});
  await change({...image,naturalHeight:0});
  await change(image,false);
  assert.equal(swaps,0);
  await change(image);
  assert.equal(swaps,1);
});

test('縮放來回時相同網址的舊工作不能覆蓋新圖，離開後不切圖',async()=>{
  const jobs=new LayoutPhotoJobs(),swaps=[];
  const start=(tag,gate)=>jobs.changeSource('small','full',signal=>
    prepareLayoutPhoto(image,signal,gate.idle,()=>swaps.push(tag)));
  const a=delayed(),b=delayed(),c=delayed();
  const first=start(1,a);
  await Promise.resolve();
  assert.equal(start(0,a),undefined);
  jobs.changeSource('small','small',assert.fail);
  const second=start(2,b);
  b.finish(true);await second;
  a.finish(true);await first;
  const third=start(3,c);
  jobs.dispose();c.finish(true);await third;
  assert.deepEqual(swaps,[2]);
});

test('復原到快取值後不准補算過期效果，重按同值後可以再算一次',async()=>{
  const jobs=new LayoutPhotoJobs(),done=[];
  for(const [key,live] of [['cached',false],['changed',true]]){
    const a=delayed(),b=delayed();
    const first=jobs.afterIdle('changed',a.idle,()=>done.push(1));
    jobs.select(key,live);
    const last=jobs.afterIdle('changed',b.idle,()=>done.push(2));
    a.finish();await first;
    await jobs.afterIdle('changed',assert.fail,assert.fail);
    b.finish();await last;
  }
  assert.deepEqual(done,[2,2]);
});

test('原尺寸工作失敗後可重試，換圖同步作廢未結束的重算',async()=>{
  const jobs=new LayoutPhotoJobs(),a=delayed();
  await assert.rejects(jobs.afterIdle('a',async()=>{},()=>{throw Error('gpu');}),/gpu/);
  let applied=false;
  await jobs.afterIdle('a',async()=>{},()=>{applied=true;});
  assert.ok(applied);
  const late=jobs.afterIdle('b',a.idle,assert.fail);
  jobs.dispose();a.finish();await late;
});

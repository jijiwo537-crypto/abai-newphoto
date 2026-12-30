import assert from 'node:assert/strict';
import test from 'node:test';
import {loadUtility} from './support/load-utility.mjs';
const {CollagePositions}=await loadUtility('collagePositions');
const key=(v,path='photo|one',width=1)=>'#'+path+'|'+width+'|'+v.join(',');
const pose=[0,0,800,640,-100,0,1000,640];

test('相同照片容許一點誤差及裁小，不能挖到其他照片或不同倍率的位置',()=>{
  const positions=new CollagePositions();
  positions.add('photo|one');
  assert.equal(positions.covers(key(pose)),false);
  positions.add(key(pose));
  assert.ok(positions.covers(key([70,10,798,630,-98,-2,998,642])));
  assert.equal(positions.covers(key(pose,'other')),false);
  assert.equal(positions.covers(key(pose,'photo|one',2)),false);
  for(let i=0;i<8;i++){
    const shifted=pose.slice();
    shifted[i]+=i<2?-3:3;
    assert.equal(positions.covers(key(shifted)),false);
  }
});

test('同圖多個位置依原有順序淘汰，不留下能命中的舊位置',()=>{
  const entries=new CollagePositions(),a=key(pose),b=key([...pose.slice(0,7),800]);
  entries.add(a).add(b).add(a);
  assert.deepEqual([...entries],[a,b]);
  assert.ok(entries.delete(a));
  assert.equal(entries.covers(key([1,...pose.slice(1)])),false);
  assert.ok(entries.covers(b));
  entries.clear();
  assert.equal(entries.covers(key([...pose.slice(0,7),801])),false);
});

test('捏合中的精確和容差位置回報都清理等待，不重畫，靜止時才通知', () => {
  const known = new CollagePositions();
  const exact = key(pose);
  const near = key(pose.map(x => x + 1));
  const other = key(pose, 'two');
  known.add(exact);
  for (const moving of [true, false]) {
    const pending = new Set([exact, near, other]);
    assert.equal(known.consumeCovered(pending, moving), !moving);
    assert.deepEqual([...pending], [other]);
    assert.equal(known.consumeCovered(pending, false), false);
  }
});

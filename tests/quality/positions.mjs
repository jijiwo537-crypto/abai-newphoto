// node tests/quality/positions.mjs。只檢查判斷是否一致，耗時用於同台機器對照，不是 FPS。
import assert from 'node:assert/strict';
import {loadUtility} from '../support/load-utility.mjs';
const {CollagePositions}=await loadUtility('collagePositions');

// 以 a40eeb25 逐筆解析的規則為參照。
function scan(known,key){
  if(known.has(key))return true;
  const end=key.lastIndexOf('|')+1, head=key.slice(0,end);
  const v=key.slice(end).split(',').map(Number);
  for(const k of known){
    if(!k.startsWith(head)||k.length-end>v.length*6)continue;
    const w=k.slice(end).split(',').map(Number);
    if(w.length!==v.length)continue;
    if(w.every((x,i)=>i<4?(i<2?v[i]>=x-2:v[i]<=x+2):Math.abs(x-v[i])<=2))return true;
  }
  return false;
}
const a=new Set(),b=new CollagePositions();
const key=(n,delta)=>'#/sample|p'+(n%5)+'|1|'+[n,n+1,n+100,n+100,n+2,n-5,n+1000+delta,n+1300];
let hits=0;
for(let i=0;i<10000;i++){
  if(i%10===0){a.add(key(i,0));b.add(key(i,0));}
  if(a.size>500){const k=a.values().next().value;a.delete(k);b.delete(k);}
  const check=key(i-i%10,i%7);
  const legacy=scan(a,check);
  assert.equal(b.covers(check),legacy);
  if(legacy)hits++;
}
assert.equal(hits,4287);

function measure(fn,items){
  for(let i=0;i<550;i++)items.add('#/Image/sample_photo_'+(i%5)+'.heic|1|'+[i,i+5,i+1100,i+1200,i+3,i+7,i+1350,i+1430]);
  const waiting=Array.from({length:30},(_,i)=>'#/Image/sample_photo_'+(i%5)+'.heic|1|'+[i,i+5,i+1100,i+1200,i+3,i+7,i+3350,i+1430]);
  const times=[];
  for(let i=0;i<70;i++){
    const t=performance.now();
    for(const k of waiting)assert.equal(fn(items,k),false);
    times.push(performance.now()-t);
  }
  times.sort((a,b)=>a-b);
  return {medianMs:times[35],p95Ms:times[66]};
}
console.log(JSON.stringify({parity:10000,hits,scan:measure(scan,new Set()),indexed:measure((p,k)=>p.covers(k),new CollagePositions())}));

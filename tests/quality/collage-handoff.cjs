const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const mod = {};
const timers = new Map();
let id = 0;
const clock = {
  setTimeout(fn){timers.set(++id,fn);return id;},
  clearTimeout(key){timers.delete(key);}
};
Function('exports','window',ts.transpile(fs.readFileSync('utils/collageHandoff.ts','utf8'),{module:ts.ModuleKind.CommonJS}))(mod,clock);
const base = {src:'img',width:300,height:500,zoom:1,offsetX:0,offsetY:0,fx:{exposure:10}};
const crops = Array.from({length:32},(_,i)=>({...base,zoom:1+i/32,offsetX:i/500,offsetY:-i/600}));
const keys = native=>new Set(crops.map(p=>JSON.stringify(mod.aperturePhoto(p,native))));
assert.equal(keys(true).size,1);
assert.equal(keys(false).size,32);
for (const change of [{src:'new'},{width:301},{height:501},{geo:{rotation:90}}]) {
  assert.notDeepEqual(mod.aperturePhoto(base,true),mod.aperturePhoto({...base,...change},true));
}
assert.equal(base.fx.exposure,10);
const q = mod.releaseQueue(), touches = new Set([7]);
q.enqueue(()=>touches.delete(7));
q.enqueue(()=>touches.clear());
const late = [...timers.values()];
assert.equal(touches.size,1);
q.flush();
touches.add(7);
late.forEach(f=>f());
assert.equal(touches.size,1);
q.enqueue(()=>touches.delete(7));
[...timers.values()].forEach(f=>f());
assert.equal(touches.size,0);
q.enqueue(()=>assert.fail('ran after unmount'));
q.cancel();
q.flush();
console.log('32 native crops → 1 aperture key, 32 fallback keys. Reused pointer, normal release and unmount passed.');

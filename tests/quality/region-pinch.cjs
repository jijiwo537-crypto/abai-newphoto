const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const mod = {};
Function('exports', ts.transpile(fs.readFileSync('utils/regionPinch.ts','utf8'), {module:ts.ModuleKind.CommonJS}))(mod);
const axis = mod.regionPinchAxis;
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-10, a+' vs '+b);
let n=0;
for (const size of [120,300,4032]) for (const offset of [-.1,0,.1])
for (const start of [-.3,0,.25]) for (const ratio of [.5,1,2,4]) {
  const centre=123, a=centre+start*size, b=a+.03*size;
  const after=axis(offset,a,b,centre,size,ratio,5);
  near((b-centre-after*size)/ratio,a-centre-offset*size);
  near(axis(after,b,a,centre,size,1/ratio,5),offset);
  n++;
}
near(axis(0,225,225,150,300,2,.5),-.25);
near(axis(0,225,225,150,300,2,.05),-.05);
near(axis(0,225,50,150,300,1,0),0);
console.log(n+' centroid/round trips + off-centre, clamp, cover passed');

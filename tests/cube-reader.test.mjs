import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
const box={exports:{},TextDecoder,Uint8Array,Uint8ClampedArray,Float64Array,Error,Math,Number,Array};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../utils/cubeReader.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,box);
const {CubeReader}=box.exports,curve=(r,g,b)=>[r**1.3*.9+.03,g*.8+b*.1+.05,Math.sqrt(b)*.7+r*.2];
const cube=(n,head='')=>{const L=['TITLE "t"',`LUT_3D_SIZE ${n}`,head,'# x'];for(let b=0;b<n;b++)for(let g=0;g<n;g++)for(let r=0;r<n;r++)L.push(curve(r/(n-1),g/(n-1),b/(n-1)).map(v=>v.toFixed(8)).join(' '));return Buffer.from(L.join('\r\n'));};
const read=(buf,step)=>{const c=new CubeReader();for(let i=0;i<buf.length;i+=step)c.push(new Uint8Array(buf.subarray(i,i+step)));return c.finish();};
test('64 階以下照原樣收下，怎麼切段都一樣',()=>{
 for(const n of [2,17,33]){const f=cube(n),a=read(f,f.length),b=read(f,997);assert.equal(a.size,n);assert.deepEqual([...a.data],[...b.data]);
  let i=0;for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++)for(const v of curve(x/(n-1),y/(n-1),z/(n-1)))assert.equal(a.data[i++],Math.round(Math.min(1,+v.toFixed(8))*255));}
});
test('超過 64 階換成 64 階，跟真正的顏色差不到 1 階（255 之中）',()=>{
 const {data,size}=read(cube(129),1<<20);assert.equal(size,64);let worst=0,i=0;
 for(let z=0;z<64;z++)for(let y=0;y<64;y++)for(let x=0;x<64;x++)for(const [c,v] of curve(x/63,y/63,z/63).entries()){if(z>3||c<2)worst=Math.max(worst,Math.abs(data[i]-Math.min(1,v)*255));i++;}
 assert.ok(worst<1,String(worst));
});
test('不完整、太大、一維的都會講清楚',()=>{
 const f=cube(9);assert.throws(()=>read(f.subarray(0,f.length-60),500),/256 階|不完整/);assert.throws(()=>read(Buffer.from('LUT_3D_SIZE 300\n0 0 0\n'),99),/256 階/);assert.throws(()=>read(Buffer.from('LUT_1D_SIZE 32\n'),99),/3D/);
});
test('新增的內建濾鏡：清單有登記、圖檔是 512×512',()=>{
 assert.match(readFileSync(new URL('../App.tsx',import.meta.url),'utf8'),/id: 'f24', name: 'F23', url: '\.\/luts\/f24\.png[^}]*\},\s*\{ id: 'f25', name: 'F24', url: '\.\/luts\/f25\.png/);
 assert.match(readFileSync(new URL('../ios/App/App/ABAIPipeline.swift',import.meta.url),'utf8'),/withExtension: "png"/);for(const id of ['f24','f25']){const p=readFileSync(new URL(`../public/luts/${id}.png`,import.meta.url));assert.equal(p.readUInt32BE(16),512);assert.equal(p.readUInt32BE(20),512);}
});
const hist={exports:{},require:()=>({}),structuredClone};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../utils/editorHistory.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText+';this.S=()=>({__histKey:null,selectedLutIdx:24,params:{},geo:{},history:{items:[{selectedLutIdx:23,params:{}},{selectedLutIdx:5,params:{}}],idx:1},batch:{solo:{0:{selectedLutIdx:23,params:{},geo:{}}}}});this.O=x=>JSON.parse(x)',hist);
test('舊草稿用過的自訂濾鏡不會因為多一顆內建的而錯號',()=>{
 const {fixLutNumbers}=hist.exports,built=['none',...Array.from({length:17},(_,i)=>'f'+(i+1)),'f19','f20','f21','f22','f23','f24'],now=[...built,'user-lut-a','user-lut-b'];
 const o=fixLutNumbers(hist.S(),now);assert.equal(now[o.selectedLutIdx],'user-lut-b');assert.equal(now[o.history.items[0].selectedLutIdx],'user-lut-a');assert.equal(o.history.items[1].selectedLutIdx,5);assert.equal(now[o.batch.solo[0].selectedLutIdx],'user-lut-a');
 const named=hist.O(JSON.stringify({__histKey:'x',lutIds:now,selectedLutIdx:25,params:{},geo:{}}));assert.equal(fixLutNumbers(named,[...built,'user-lut-b']).selectedLutIdx,24);assert.equal(fixLutNumbers(named,built).selectedLutIdx,0);assert.equal(fixLutNumbers(named,now),named);
 const camera=hist.O('{"params":{},"selectedLutIdx":23}');assert.equal(fixLutNumbers(camera,now),camera);
});

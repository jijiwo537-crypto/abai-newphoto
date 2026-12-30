/* 12/26 第六十三輪：背景烤色表派給「手上最少的那個」，不再輪流派。真的 photoFx 配假的背景執行緒：
   每顆花的時間不一樣時，不會派給還在忙的、旁邊的卻閒著；最後一顆一樣要回來。 */
import test from 'node:test';import assert from 'node:assert/strict';import esbuild from 'esbuild';
const stub={name:'stub',setup(b){b.onResolve({filter:/^@capacitor\/|\?url$|\.(jpg|png|wasm)$/},a=>({path:a.path,namespace:'stub'}));b.onLoad({filter:/.*/,namespace:'stub'},()=>({contents:'export default "";export const Capacitor={isNativePlatform:()=>false,getPlatform:()=>"web"};export const registerPlugin=()=>({});export const CapacitorHttp={};export const WebPlugin=class{};',loader:'js'}));}};
const workers=[];let queuedBehind=0;
globalThis.Worker=class{constructor(){this.q=[];this.jobs=[];workers.push(this);}
  postMessage(m){if(m.dither)return;const id=m.id,idle=workers.some(w=>w!==this&&!w.q.length);if(this.q.length&&idle)queuedBehind++;this.jobs.push(m);this.q.push(m);if(this.q.length===1)this.run();}
  run(){const m=this.q[0];setTimeout(()=>{this.q.shift();this.onmessage({data:{id:m.id,tex:new Uint8Array(4)}});if(this.q.length)this.run();},m.params.__ms??1);}
  terminate(){this.q.length=0;}};
const out=await esbuild.build({stdin:{contents:`export * from './utils/photoFx';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,format:'esm',write:false,platform:'browser',logLevel:'silent',loader:{'.css':'empty'},plugins:[stub],define:{'import.meta.env':'{}','import.meta.url':'"http://localhost/"'}});
const M=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
const ask=ms=>M.bakeEditorCubeAsync({__ms:ms},null,0,{});
test('有人閒著就不會排在忙的後面',async()=>{
  /* 第一顆特別久，其他很快：輪流派的話第 n+1 顆一定排在第一顆後面 */
  const slow=ask(120);let last;for(let i=0;i<8;i++){last=ask(4);assert.ok(await last);}
  assert.ok(await slow);assert.ok(workers.length>=2);assert.equal(queuedBehind,0);
});
test('預熱也會跑到 HSL，而且收掉再開照樣能用',async()=>{
  for(const w of workers)w.jobs.length=0;M.warmColourBakers();
  for(const w of workers)assert.ok(w.jobs.some(m=>m.params.hsl?.some(h=>h.h||h.s||h.l)),'有一個執行緒沒預熱到 HSL');
  M.releaseColourBakers();assert.ok(await ask(1));
});

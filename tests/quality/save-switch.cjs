// node tests/quality/save-switch.cjs [基準提交]。使用真實 React 更新順序，模擬檔案準備與相簿端。
const {chromium} = require('playwright');
const {build} = require('esbuild');
const {execFileSync} = require('node:child_process');
const assert = require('node:assert/strict');

async function bundle(ref) {
  const mocks = {
    haptics: 'export function haptic() {}',
    native: 'export const isNative=()=>true',
    BusyLayer: `export const BusyLayer=()=> <div id="cover"/>, HeldBusy=BusyLayer;
      export const heldBusyShowing=()=>false, afterBusyGone=fn=>fn(), finishHeldBusy=()=>{};`,
    nativePhotos: `export function noteExportForReview(){}
      export async function saveToPhotos(files,buzz,commit){
        window.writes.push(files[0].name); commit?.(); return {status:'saved'}
      }`,
    shareAll: `export const shareFiles=()=>{},shareSheet=()=>{};
      export async function prepareFiles([url]){
        if(url==='bad')throw Error('failed');
        if(url==='B')await new Promise(r=>setTimeout(r,75));
        return [new File(['ok'],url,{type:'image/png'})]
      }`
  };
  const result = await build({stdin: {contents: `
    import {createRoot} from 'react-dom/client';
    import {flushSync} from 'react-dom';
    import {SaveButton} from './components/SaveButton';
    const root=createRoot(document.body.appendChild(document.createElement('div')));
    window.writes=[];
    window.show=url=>flushSync(()=>root.render(<SaveButton urls={[url]}/>));
  `, loader:'tsx', resolveDir:process.cwd()}, jsx:'automatic', bundle:true, write:false,
  plugins:[{name:'mock-io',setup(b){
    if(ref) b.onLoad({filter:/SaveButton\.tsx$/},()=>({loader:'tsx',
      contents:execFileSync('git',['show',ref+':components/SaveButton.tsx'],{encoding:'utf8'})}));
    b.onLoad({filter:/\/(BusyLayer|haptics|native|nativePhotos|shareAll)\.tsx?$/},({path})=>({
      contents:mocks[path.split('/').pop().split('.')[0]],loader:'tsx'
    }));
  }}]});
  return result.outputFiles[0].text;
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try {
    for (const ref of [process.argv[2],null].filter(r=>r!==undefined)) {
      const page=await browser.newPage();
      await page.addScriptTag({content:await bundle(ref)});
      await page.evaluate(()=>window.show('bad'));
      await page.waitForTimeout(200);
      const initial=await page.evaluate(()=>({cover:!!document.querySelector('#cover'),
        disabled:document.querySelector('[data-save-btn]').disabled}));
      console.log(ref||'current','first load',JSON.stringify(initial));
      if(!ref) assert.deepEqual(initial,{cover:false,disabled:false});
      for (const name of ['A','B','bad']) {
        await page.evaluate(u=>window.show(u),name);
        if(name==='A') await page.waitForFunction(()=>window.writes.length===1);
        else await page.waitForTimeout(200);
      }
      const data=await page.evaluate(()=>({writes:window.writes,cover:!!document.querySelector('#cover'),
        disabled:document.querySelector('[data-save-btn]').disabled}));
      console.log(ref||'current', JSON.stringify(data));
      if(!ref) assert.deepEqual(data,{writes:['A','B'],cover:false,disabled:false});
      await page.close();
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});

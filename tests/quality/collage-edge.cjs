// Exercise the live punch-through stylesheet over a simulated native photo layer.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {chromium} = require('playwright');
const source = readFileSync(require.resolve('../../utils/nativePreview.ts'), 'utf8');
const style = source.slice(source.indexOf('const PUNCH_ATTR'), source.indexOf('const bump ='));
(async () => {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage({viewport:{width:400,height:400}});
    await page.setContent('<body style="margin:0;background:black"><div id="photo" style="position:absolute;background:red"></div><div id="frame" data-abai-punch="1" data-collage-edge="masked" style="position:absolute;left:100px;top:100px;width:200px;height:200px"></div>');
    await page.addScriptTag({content:style+'\ninstallPunchStyle();'});
    for (const mode of ['frame','masked']) for (const scale of [.34,1,1.5]) {
      await page.evaluate(mode=>document.querySelector('#frame').dataset.collageEdge=mode,mode);
      await page.evaluate(k=>{
        const frame=document.querySelector('#frame');
        frame.style.transform='scale('+k+')';
        const r=frame.getBoundingClientRect();
        Object.assign(document.querySelector('#photo').style,{left:r.x-28+'px',top:r.y-28+'px',width:r.width+56+'px',height:r.height+56+'px'});
      },scale);
      const png=await page.screenshot();
      const actual=await page.evaluate(async src=>{
        const im=new Image();im.src=src;await im.decode();
        const c=document.createElement('canvas');c.width=c.height=400;
        const g=c.getContext('2d');g.drawImage(im,0,0);
        const r=document.querySelector('#frame').getBoundingClientRect();
        const pixel=(x,y)=>[...g.getImageData(x,y,1,1).data].slice(0,3);
        return [[r.left,200,1,0],[r.right,200,-1,0],[200,r.top,0,1],[200,r.bottom,0,-1]].map(([x,y,dx,dy])=>
          [pixel(x+dx*2,y+dy*2),pixel(x-dx*20,y-dy*20),pixel(x-dx*44,y-dy*44),document.elementFromPoint(x-dx*20,y-dy*20).id]);
      },'data:image/png;base64,'+png.toString('base64'));
      for(const edge of actual)assert.deepEqual(edge,[[255,0,0],[10,10,10],[10,10,10],'photo']);
    }
    // Replay a native frame advancing while WebKit still has an older rim.
    const widths = await page.evaluate(() => {
      const frame=document.querySelector('#frame'), photo=document.querySelector('#photo');
      frame.dataset.collageEdge='frame';
      const sample=native=>{
        frame.toggleAttribute('data-native-collage-edge',native);
        return [172,202,216,216].map((width,i)=>{
          frame.style.transform='scale('+[172,202,184,216][i]/200+')';
          photo.style.width=width+'px';
          const rim=getComputedStyle(frame,'::before').content!=='none';
          return Math.round(Math.min(photo.getBoundingClientRect().width,rim?frame.getBoundingClientRect().width:Infinity));
        });
      };
      return [sample(false),sample(true),sample(false)];
    });
    assert.deepEqual(widths,[[172,202,184,216],[172,202,216,216],[172,202,184,216]]);
    await page.evaluate(()=>document.querySelector('#frame').removeAttribute('data-abai-punch'));
    assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('#frame'),'::before').content),'none');
    console.log('Verified 24 inside/outside edge pairs, native-only clip, fallback, input passthrough and teardown');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

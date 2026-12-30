import { webkit } from '@playwright/test';
import assert from 'node:assert/strict';

const browser = await webkit.launch();
const url = process.env.ABAI_TEST_URL || 'http://127.0.0.1:46809/';
const baseline = process.env.ABAI_COLD_BASELINE;
async function coldScroll(address){
  const p = await browser.newPage({isMobile:true, hasTouch:true, viewport:{width:390,height:844}});
  await p.route('**/*', route => new URL(route.request().url()).origin === new URL(address).origin ? route.continue() : route.abort());
  await p.addInitScript(()=>{
    window.cold = new Promise((resolve,reject)=>{
      const find = new MutationObserver(()=>{
        const section=document.querySelector('[data-home-template-section]');
        const cover=section?.querySelector('.template-compare');
        if (!cover) return;
        find.disconnect();
        const scroller=section.parentElement;
        let start, prev, firstReady, late=0, maxGap=0, count=0;
        let extent, initialScroll;
        const sweepAnimations=()=>cover.getAnimations({subtree:true}).filter(a=>a.animationName?.startsWith('template-preview-'));
        function tick(t){
          start ??=t; prev ??=t;
          const elapsed=t-start;
          const delta=Math.min(1,elapsed/360);
          initialScroll ??=scroller.scrollTop;
          extent ??=cover.getBoundingClientRect().top-scroller.getBoundingClientRect().top-62;
          if (elapsed<380) scroller.scrollTop=initialScroll+extent*(1-Math.pow(1-delta,3));
          if(cover.hasAttribute('data-compare-running')) firstReady??=t;
          if (firstReady!=null && t-firstReady<1000){
            const gap=t-prev;
            if(gap>25) late++;
            maxGap=Math.max(maxGap,gap);count++;
          }
          prev=t;
          if(firstReady!=null && t-firstReady>=1050){
            const animations=sweepAnimations();
            const moving=animations.some(a=>a.playState==='running' && a.currentTime>300);
            resolve({late,maxGap:Math.round(maxGap),count,moving,layers:animations.length,readyMs:Math.round(firstReady-start)});
          } else if(elapsed<4600) requestAnimationFrame(tick);
          else reject(new Error('Cold visibility did not start the real compare animation'));
        }
        requestAnimationFrame(tick);
      });
      find.observe(document,{childList:true,subtree:true});
    });
  });
  await p.goto(address,{waitUntil:'domcontentloaded'});
  const result = await p.evaluate(()=>window.cold);
  await p.close();
  assert.ok(result.moving);
  return result;
}
try{
  for(let n=0;n<3;n++){
    if(baseline) console.log('before',n,JSON.stringify(await coldScroll(baseline)));
    const after = await coldScroll(url);
    assert.equal(after.layers, 2);
    console.log('after',n,JSON.stringify(after));
  }
}finally{await browser.close();}

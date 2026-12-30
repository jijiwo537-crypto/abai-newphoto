import assert from 'node:assert/strict';
import { chromium, webkit } from '@playwright/test';

// ABAI_BROWSER=chrome：這台沒裝測試用 WebKit 時改用系統的 Chrome
const browser = process.env.ABAI_BROWSER === 'chrome' ? await chromium.launch({channel:'chrome'}) : await webkit.launch();
const withSamples = process.env.ABAI_TEMPLATE_SAMPLES === '1';
const url = new URL(process.env.ABAI_TEST_URL || 'http://127.0.0.1:46809/');
const makePage = async () => {
  const p = await browser.newPage({ viewport: {width:390,height:844}, isMobile:true, hasTouch:true, reducedMotion:'reduce' });
  p.on('pageerror', e => console.error(e.stack));
  await p.route('**/*', route => new URL(route.request().url()).origin === url.origin ? route.continue() : route.abort());
  await p.goto(url.href);
  const recommendations = p.locator('.home-recommendation-tile');
  await recommendations.first().waitFor({ state: 'attached' });
  assert.equal(await recommendations.count(),5);
  assert.ok(await recommendations.evaluateAll(nodes => nodes.every(node => {
    const css=getComputedStyle(node);
    return css.borderRadius==='4px' && css.borderTopWidth==='0px' && css.boxShadow==='none';
  })));
  await openTemplates(p);
  return p;
};
async function openTemplates(p) {
  await p.getByRole('navigation',{name:'主導覽'}).getByRole('button',{name:'模板',exact:true}).click();
}
const card = (p,id) => p.locator(`[data-home-template="${id}"]`);
async function choose(p, button, ...files) {
  const chooser = p.waitForEvent('filechooser');
  await button.click();
  await (await chooser).setFiles(files);
}
async function demoFile(p) {
  const base64 = await p.evaluate(() => {
    const c=document.createElement('canvas'); c.width=380;c.height=640;
    const g=c.getContext('2d');
    g.fillStyle='#da7650';g.fillRect(0,0,380,640);g.fillStyle='#2084c8';g.fillRect(0,0,195,210);
    return c.toDataURL('image/jpeg').split(',')[1];
  });
  return {name:'synthetic-preview.jpg',mimeType:'image/jpeg',buffer:Buffer.from(base64,'base64')};
}
try {
  const p = await makePage();
  assert.equal(await p.getByRole('searchbox').count(), 0);
  assert.notEqual(await p.locator('.template-library-header').evaluate(el => getComputedStyle(el).position), 'sticky');
  const profileShade = await p.locator('[data-profile-page] .home-edge-shade--top').evaluate(node => {
    const base = document.createElement('span');
    base.className = node.className;
    document.body.append(base);
    const profile = getComputedStyle(node), shared = getComputedStyle(base);
    const value = {depth:parseFloat(profile.height)-parseFloat(shared.height),
      profile:profile.maskImage || profile.webkitMaskImage, shared:shared.maskImage || shared.webkitMaskImage, pointer:profile.pointerEvents};
    base.remove();
    return value;
  });
  assert.equal(profileShade.depth,66);
  assert.match(profileShade.profile,/profile-top-fade-mask/);
  assert.match(profileShade.shared,/home-top-fade-mask/);
  assert.equal(profileShade.pointer,'none');
  // Check the rendered ramp over the actual profile-card color, averaging out subpixel dither.
  await p.evaluate(() => {
    const strip=document.createElement('div');
    strip.id='profile-gradient-test-strip';
    strip.setAttribute('data-profile-page','');
    strip.style.cssText='position:fixed;top:0;left:0;width:192px;height:112px;background:#1a1a1a;z-index:99999;pointer-events:none';
    const shade=document.createElement('span');
    shade.className='home-edge-shade home-edge-shade--top';
    strip.append(shade);
    document.body.append(strip);
  });
  const strip=p.locator('#profile-gradient-test-strip');
  const renderedRamp=await strip.screenshot();
  await strip.evaluate(node=>node.remove());
  const ramp=await p.evaluate(async png=>{
    const im=new Image();
    im.src='data:image/png;base64,'+png;
    await im.decode();
    const c=document.createElement('canvas');c.width=im.width;c.height=im.height;
    const g=c.getContext('2d');g.drawImage(im,0,0);
    const a=g.getImageData(0,0,c.width,c.height).data;
    return Array.from({length:c.height},(_,row)=>{
      let total=0;
      for(let x=0;x<c.width;x++) total+=a[(row*c.width+x)*4];
      return total/c.width;
    });
  },renderedRamp.toString('base64'));
  assert.ok(ramp[0]<11);
  assert.ok(ramp[60]>ramp[40] && ramp[80]>ramp[60]);
  assert.ok(ramp.slice(-18).every((v,i,last)=>i===0||Math.abs(v-last[i-1])<=0.65));
  assert.ok(ramp.slice(-9).every(v=>v>=25.75));
  const shelf = p.locator('.template-library');
  const cards = shelf.locator('[data-home-template]');
  assert.equal(await cards.count(),24);
  assert.equal(new Set(await cards.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-home-template')))).size,24);
  assert.equal(await cards.locator('.template-collage-cover').count(),14);
  assert.equal(await cards.locator('.template-compare').count(),6);
  assert.equal(await cards.locator('.template-page-cover').count(),4);
  if (withSamples) {
    // Offscreen thumbnails are intentionally lazy; validate every distinct resource
    // without requiring the app to eagerly decode the whole list.
    await p.evaluate(async () => {
      const urls = new Set(Array.from(document.querySelectorAll('.template-library img'), img=>img.src));
      await Promise.all(Array.from(urls, url => { const image=new Image();image.src=url;return image.decode(); }));
    });
    assert.ok(await cards.evaluateAll(nodes => nodes.every(card =>
      Array.from(card.querySelectorAll('[data-template-sample]')).every(button => button.querySelector('img')) && card.querySelector('img'))));
    assert.equal(new Set(await shelf.locator('img').evaluateAll(nodes => nodes.map(img => img.src))).size,10);
  } else {
    assert.equal(await shelf.locator('img').count(),0);
  }
  assert.equal(await shelf.getByRole('heading',{level:3}).count(),0);
  const still = card(p,'slow-morning'), edit = card(p,'edit-contrast'), pages = card(p,'sequence-six');
  const coverA=await still.locator('.template-library-cover').boundingBox(), coverB=await edit.locator('.template-library-cover').boundingBox();
  assert.ok(coverA && coverB && Math.abs(coverA.y-coverB.y)<1 && coverB.height-coverA.height>50);
  const action = still.getByRole('button',{name:'使用',exact:true});
  assert.equal(await action.locator('svg').count(),0);
  const box = await action.evaluate(el => {
    const style = getComputedStyle(el,'::before');
    const rect = el.getBoundingClientRect();
    const text = el.firstElementChild.getBoundingClientRect();
    const left = parseFloat(style.left), right = parseFloat(style.right);
    return { hit: rect.height, hitWidth: rect.width, face: el.clientHeight - parseFloat(style.top) - parseFloat(style.bottom),
      left, right, centered: Math.abs(text.x + text.width / 2 - (rect.x + left + (rect.width - left - right) / 2)) < .1 };
  });
  assert.deepEqual(box,{hit:44,hitWidth:46,face:28,left:6,right:0,centered:true});
  assert.equal(await action.evaluate(el => getComputedStyle(el,'::before').borderRadius),'3px');
  assert.equal(await shelf.getByRole('heading',{name:'模板',exact:true}).count(),1);
  assert.equal(await shelf.locator('.template-library-card').getByRole('heading').count(),0);
  assert.ok(await shelf.locator('.template-library-filters button').evaluateAll(nodes =>
    nodes.every(node => getComputedStyle(node).borderRadius === '0px')));
  const header = await shelf.locator('.template-library-header').boundingBox();
  assert.equal(header.x,20);
  assert.equal(header.width,350);
  assert.ok(await shelf.locator('.template-library-cover').evaluateAll(nodes =>
    nodes.every(node => getComputedStyle(node).borderTopLeftRadius === '4px')));
  assert.ok(await shelf.locator('.template-library-cover, .template-library-cover-cell, .template-library-actions').evaluateAll(nodes =>
    nodes.every(node => getComputedStyle(node).borderTopWidth === '0px' && getComputedStyle(node).boxShadow === 'none')));
  const layout = await shelf.evaluate(node => {
    const frame=node.getBoundingClientRect();
    const [left,right]=node.querySelectorAll('.template-library-column');
    const a=left.children[0].getBoundingClientRect(), b=right.children[0].getBoundingClientRect();
    const next=left.children[1].getBoundingClientRect();
    return {left:a.left-frame.left,right:frame.right-b.right,between:b.left-a.right,vertical:next.top-a.bottom,
      bottomDelta:Math.abs(left.lastElementChild.getBoundingClientRect().bottom-right.lastElementChild.getBoundingClientRect().bottom)};
  });
  assert.deepEqual([layout.left,layout.right,layout.between],[10,10,9]);
  assert.ok(layout.vertical>=10 && layout.vertical<11);
  assert.ok(layout.bottomDelta<=0.1);
  assert.equal(await shelf.locator('.template-library-caption, .template-page-count').count(),0);
  const photo = await demoFile(p);

  console.log('Testing personal previews');
  await choose(p, still.locator('[data-template-sample]').first(),photo);
  // 第一張上傳的照片要鋪滿所有格子
  await still.locator('img[src^="data:"]').first().waitFor();
  assert.equal(await still.locator('img[src^="data:"]').count(),2);
  const star = still.getByRole('button',{name:'收藏模板'});
  assert.equal(await star.getAttribute('data-haptic'),'tick');
  await star.scrollIntoViewIfNeeded();
  const starRect = await star.boundingBox();
  await p.mouse.move(starRect.x + starRect.width/2,starRect.y + starRect.height/2);
  await p.mouse.down();
  assert.deepEqual(await star.evaluate(node => ({
    before: getComputedStyle(node,'::before').content,
    fill: getComputedStyle(node).backgroundColor,
    tap: getComputedStyle(node).webkitTapHighlightColor
  })), {before:'none',fill:'rgba(0, 0, 0, 0)',tap:'rgba(0, 0, 0, 0)'});
  await p.mouse.up();
  assert.equal(await star.getAttribute('aria-pressed'),'true');
  assert.equal(await star.locator('svg').getAttribute('fill'),'currentColor');
  assert.equal(await star.evaluate(node => getComputedStyle(node).color),'rgb(255, 255, 255)');
  await shelf.getByRole('button',{name:'收藏',exact:true}).click();
  assert.equal(await cards.count(),1);
  await p.reload();
  await openTemplates(p);
  await still.locator('img[src^="data:"]').first().waitFor();
  assert.equal(await still.locator('img[src^="data:"]').count(),2);
  assert.equal(await star.getAttribute('aria-pressed'),'true');

  // Content from page 2 is separate, and native scroll position updates the page indicator.
  await pages.scrollIntoViewIfNeeded();
  await pages.locator('[data-template-page-track]').evaluate(el => { el.scrollLeft=el.clientWidth; });
  await pages.locator('button[aria-label="第 2 頁"][aria-current=page]').waitFor();
  assert.ok(await pages.locator('.template-page-dots span').evaluateAll(nodes => nodes.every(node => {
    const css = getComputedStyle(node);
    return css.width === css.height && css.borderRadius === '50%';
  })));
  const three = card(p,'sequence-seven');
  const pointSizes = () => three.locator('.template-page-dots span').evaluateAll(nodes =>
    nodes.map(el => { const r=el.getBoundingClientRect();return [r.width,r.height,r.x+r.width/2]; }));
  for (const selected of [0,3,6]) {
    await three.locator('[data-template-page-track]').evaluate((el,i) => { el.scrollLeft=(el.clientWidth+2)*i; },selected);
    await three.locator('.template-page-dots button').nth(selected).and(three.locator('[aria-current=page]')).waitFor();
    const points = await pointSizes();
    assert.equal(points.length,7);
    assert.ok(points.every(([w,h])=>w===h));
    assert.equal(points[selected][0],5.5);
    for (let i=0;i<7;i++) {
      for (let j=0;j<7;j++)
        if (Math.abs(i-selected)<Math.abs(j-selected)) assert.ok(points[i][0]>=points[j][0]);
      if (i>0) assert.ok(Math.abs(points[i][2]-points[i-1][2]-10)<0.05);
    }
  }
  // The browser owns touch paging. Disable horizontal rubber-banding without
  // consuming the vertical scroll gesture, and reject travel beyond both ends.
  const pagingBounds = await three.locator('[data-template-page-track]').evaluate(async el => {
    const sample = (i) => el.children[i].getBoundingClientRect();
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const css = getComputedStyle(el);
    const values = { horizontal:css.overscrollBehaviorX, vertical:css.overscrollBehaviorY, snap:css.scrollSnapType };
    el.scrollTo({ left:-2*el.clientWidth, behavior:'instant' }); await frame();
    const first = {offset:el.scrollLeft, exposed:sample(0).left-el.getBoundingClientRect().left};
    el.scrollTo({ left:9*el.clientWidth, behavior:'instant' }); await frame();
    const last = {distance:el.scrollWidth-el.clientWidth-el.scrollLeft, exposed:el.getBoundingClientRect().right-sample(6).right};
    return {values,first,last};
  });
  assert.deepEqual(pagingBounds.values,{horizontal:'none',vertical:'auto',snap:'x mandatory'});
  assert.ok([pagingBounds.first.offset,pagingBounds.first.exposed,pagingBounds.last.distance,pagingBounds.last.exposed].every(v=>Math.abs(v)<1.1),JSON.stringify(pagingBounds));
  console.log('Testing page 2 preview');
  await choose(p,pages.getByRole('button',{name:'選擇預覽照片：第 2 頁'}),photo);
  await pages.locator('.template-page-slide').nth(1).locator('img[src^="data:"]').waitFor();
  // 第一張鋪滿每一頁；停在每一頁時左右邊緣都是自己這一頁的照片；停在兩頁中間時整排都有照片（不閃黑）
  assert.equal(await pages.locator('.template-page-slide img').count(),6);
  await pages.scrollIntoViewIfNeeded();
  const edges = await pages.locator('[data-template-page-track]').evaluate(async el => {
    const wait = () => new Promise(done => setTimeout(done,150));
    const hit = (x) => { const r=el.getBoundingClientRect();
      const node=document.elementsFromPoint(r.left+x,r.top+r.height/2).find(n=>n.tagName==='IMG'&&el.contains(n));
      return node ? [...el.children].indexOf(node.closest('.template-page-slide')) : -1; };
    const bad=[], step=el.clientWidth+2, width=el.getBoundingClientRect().width;
    for (let i=0;i<6;i++) {
      el.scrollTo({left:step*i,behavior:'instant'}); await wait();
      for (const x of [.2,width/2,width-.2]) if (hit(x)!==i) bad.push([i,x,hit(x)]);
    }
    el.style.scrollSnapType='none';
    for (const part of [.1,.33,.5,.77]) {
      el.scrollTo({left:step*(2+part),behavior:'instant'}); await wait();
      for (let x=.5;x<width;x+=1) if (hit(x)<0) bad.push(['gap',part,x]);
    }
    el.style.scrollSnapType='';
    return bad;
  });
  assert.deepEqual(edges,[]);
  await pages.getByRole('button',{name:'第 1 頁',exact:true}).click();
  await pages.locator('button[aria-label="第 1 頁"][aria-current=page]').waitFor();

  console.log('Testing editing comparison');
  await p.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode;
    const blocked = new Promise(resolve => { window.releaseCompareDecode = resolve; });
    HTMLImageElement.prototype.decode = function () {
      const original = decode.call(this);
      return this.matches('.template-compare-image') && this.src.startsWith('data:')
        ? Promise.all([original, blocked]).then(() => {}) : original;
    };
  });
  await choose(p,edit.getByRole('button',{name:withSamples ? '更換預覽照片' : '選擇預覽照片',exact:true}),photo);
  await edit.locator('img[src^="data:"]').first().waitFor();
  const compare=edit.locator('[data-template-compare]');
  await compare.waitFor({state:"attached"});
  assert.equal(await edit.locator('[data-compare-running]').count(),0);
  await p.evaluate(() => window.releaseCompareDecode());
  await edit.locator('.template-compare').scrollIntoViewIfNeeded();
  await edit.locator('[data-compare-ready="true"]').waitFor();
  const replace = edit.getByRole('button',{name:'更換預覽照片'});
  assert.equal(await replace.locator('svg').count(),0);
  assert.ok(await replace.evaluate(el => el.clientWidth === el.parentElement.clientWidth
    && el.clientHeight === el.parentElement.clientHeight
    && getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)'));
  await choose(p,replace,photo);
  const labels = edit.locator('.template-compare-labels span');
  assert.deepEqual(await labels.allTextContents(), ['Before','After']);
  assert.ok(await labels.evaluateAll(nodes => nodes.every(node => getComputedStyle(node).backgroundColor === 'rgba(0, 0, 0, 0)')));

  const photoSources=await edit.locator('img').evaluateAll(xs=>xs.map(img=>img.src));
  assert.notEqual(photoSources[0],photoSources[1]);
  const pixel=await edit.locator('img').first().evaluate(async img=>{
    await img.decode();const cv=document.createElement('canvas');cv.width=cv.height=1;
    const g=cv.getContext('2d');g.drawImage(img,0,0,1,1);return [...g.getImageData(0,0,1,1).data];
  });
  assert.ok(Math.max(...pixel.slice(0,3))-Math.min(...pixel.slice(0,3))<5);
  assert.equal(await edit.getByRole('slider').count(),0);
  await p.emulateMedia({reducedMotion:'no-preference'});
  await edit.scrollIntoViewIfNeeded();
  await edit.locator('[data-compare-running="true"]').waitFor();
  const sweep = await compare.evaluate(line => {
    const cover = line.closest('.template-compare');
    const mask = cover.querySelector('.template-compare-mask');
    const before = cover.querySelector('.template-compare-before');
    const animations = cover.getAnimations({subtree:true}).filter(a=>a.animationName?.startsWith('template-preview-'));
    if (animations.length !== 2 || animations.some(a=>a.effect.getKeyframes().some(k=>'clipPath' in k || 'left' in k))) throw new Error('Reveal must use transforms only');
    animations.forEach(animation => animation.pause());
    const coverRect = cover.getBoundingClientRect();
    const width = coverRect.width;
    const times = [0, 100, 450, 550, 1150, 1200, 1250, 1300, 1350, 1950, 2050, 2400, 2490, 2500, 2510, 2600, 3750, 4900, 5000];
    const samples = times.map(time => {
      animations.forEach(animation=>{animation.currentTime = time;});
      const lineRect = line.getBoundingClientRect();
      const left = lineRect.left - coverRect.left;
      const right = width - left - lineRect.width;
      const cut = mask.getBoundingClientRect().right - coverRect.left;
      const drift = before.getBoundingClientRect().left - coverRect.left;
      return [time, { x: left + lineRect.width/2, cut, left, right, width, drift }];
    });
    animations.forEach(animation=>animation.play());
    return Object.fromEntries(samples);
  });
  const memo = JSON.stringify(sweep);
  assert.ok(Object.values(sweep).every(({x,cut,left,right,drift})=>Math.abs(x+.5-cut)<.06 && Math.abs(drift)<.06 && left>=.49 && right>=.49),memo);
  const x = time => sweep[time].x;
  assert.ok(Math.abs(sweep[2500].right-.5)<.05 && Math.abs(sweep[0].left-.5)<.05,memo);
  assert.ok(x(2400)<x(2500) && x(2500)>x(2600) && x(4900)>x(5000),memo);
  assert.ok(Math.abs(x(1250)-sweep[0].width/2)<.02,memo);
  const throughCenter=x(1300)-x(1200);
  assert.ok(throughCenter>0.5 && x(550)-x(450)>throughCenter*3 && x(2050)-x(1950)>throughCenter*3,memo);
  assert.ok(Math.abs(x(1250)-x(3750))<.03 && Math.abs(x(2400)-x(2600))<.03,memo);
  await p.emulateMedia({reducedMotion:'reduce'});
  if (process.env.ABAI_SCREENSHOT) { await openTemplates(p); await p.screenshot({path:process.env.ABAI_SCREENSHOT}); }

  console.log('Testing collage use');
  await choose(p,card(p,'afterglow').getByRole('button',{name:'使用',exact:true}),photo);
  await p.locator('[data-creative-stage][data-photo-count="3"][data-photo-template-index="5"][data-canvas-ratio="3:4"]').waitFor();
  await p.locator('[data-creative-import-loading]').waitFor({state:'hidden'});
  await p.close();

  console.log('Testing multipage use');
  const p2=await makePage();
  await choose(p2,card(p2,'sequence-five').getByRole('button',{name:'使用',exact:true}),photo);
  await p2.locator('[data-page-id="page-5"] [data-layout-wrapper]').first().waitFor({state:'attached'});
  assert.ok(await p2.locator('[data-page-id="page-1"] [data-layout-wrapper]').count());
  await p2.close();

  console.log('Testing editor use');
  const p3=await makePage();
  await choose(p3,card(p3,'edit-soft-mono').getByRole('button',{name:'使用',exact:true}),photo);
  await p3.locator('[data-editor-preview-box]').last().waitFor();
  await p3.locator('[data-editor-initial-loading]').last().waitFor({state:'hidden'});
  const editorPixels=await p3.locator('[data-editor-preview-box]').last().evaluate(async box=>{
    const copy=document.createElement('canvas');copy.width=copy.height=1;const g=copy.getContext('2d');
    const deadline=Date.now()+12000;
    let seen=[];
    while(Date.now()<deadline){
      seen=Array.from(box.querySelectorAll('canvas')).filter(c=>c.width&&c.height&&getComputedStyle(c).visibility==='visible'&&getComputedStyle(c).display!=='none').map(c=>{
        g.clearRect(0,0,1,1);g.drawImage(c,0,0,1,1);
        return {rgba:[...g.getImageData(0,0,1,1).data],hidden:c.getAttribute('aria-hidden'),w:c.width,h:c.height};
      });
      if(seen.some(({rgba})=>rgba[3]>200 && rgba[0]>10 && Math.max(...rgba.slice(0,3))-Math.min(...rgba.slice(0,3))<10)) return {passed:true,seen};
      await new Promise(requestAnimationFrame);
    }
    return {passed:false,seen};
  });
  assert.ok(editorPixels.passed,JSON.stringify(editorPixels.seen));
  console.log('Empty covers, personal preview persistence, stars, multi-page swipe, actual grayscale automatic comparison, and all 3 template use paths passed');
} finally { await browser.close(); }

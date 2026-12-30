// 從 repo 根目錄執行，另開本機 Vite 伺服器。OUT 指向測試輸出目錄。
const {chromium}=require('playwright'),fs=require('fs');
const out=process.env.OUT;
(async()=>{
 const b=await chromium.launch({channel:'chrome',args:['--disable-background-timer-throttling']});
 try{
 const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true});
 p.on('pageerror',e=>console.error(e.message.slice(0,130)));
 await p.route('**/layout-tiled-qa.html',async r=>{const res=await r.fetch();await r.fulfill({response:res,body:(await res.text()).replace('native-parity/scene/layout-tiled-qa.tsx','quality/gallery.tsx')})});
 await p.goto((process.env.BASE_URL||'http://127.0.0.1:4583/')+'layout-tiled-qa.html');
 await p.waitForFunction(()=>window.templates);
 const ts=await p.evaluate(()=>window.templates);
 const rows=[], count=process.env.STRIP?3:1;
 for(const k of (process.env.SET?process.env.SET.split(',').map(Number):ts.map((_,i)=>i))){
 if(k%count)continue;
 if(count>1 && rows.length) await p.reload().then(()=>p.waitForFunction(()=>window.templates));
 const ratio=process.env.RATIO||'4:5', seam=!!process.env.SEAM;
 await p.evaluate(args=>window.show(...args),[k,ratio,seam,count]);
 const page=p.locator('#grid-preview-container[data-page-id="test'+k+'"]');
 await page.waitFor();await p.waitForTimeout(seam?1200:600);
 const box=await page.boundingBox();
 if(box.x < -0.51 || box.x+box.width>390.51)throw Error('Clipped editor page '+JSON.stringify(box));
 let shot=await p.screenshot({clip:box});
 if(process.env.TRIM){
   const first=await p.evaluate(async()=>{
    const {trimMemory}=await import('/utils/memoryPressure.ts');
    async function render(){
     const task=window.__abaiLayoutExportProbe({silent:true,stillOnly:true,previewWidth:1800});
     trimMemory('critical');
     const result=await task;
     const url=result.urls[0];
     const hash=await crypto.subtle.digest('SHA-256',await (await fetch(url)).arrayBuffer());
     URL.revokeObjectURL(url);
     return Array.from(new Uint8Array(hash)).join(',');
    }
    const reference=await render();
    for(let i=0;i<4;i++){
     trimMemory('background');
     if(await render()!==reference) return false;
    }
    return true;
   });
   if(!first)throw Error('Export changed during trim: '+k);
   await p.waitForTimeout(200);
   const after=await p.screenshot({clip:box});
   if(!shot.equals(after)){
    fs.writeFileSync(out+'/'+k+'-before.png',shot);
    fs.writeFileSync(out+'/'+k+'-after.png',after);
    console.log('Review after trim',k);
   }
 }
 if(!k)await p.screenshot({path:out+'/editor.png'});
 let previews=[],finals=[],slides=[];
 if(process.env.UI||count>1){
  await p.locator('button[title="更多"]').click();
  await p.getByText('預覽',{exact:true}).last().click();
  const media=p.locator('[data-ig-viewport] img');
  await media.first().waitFor();
  for(let j=0;j<count;j++){
   if(j){
    await p.mouse.move(320,300);await p.mouse.down();await p.mouse.move(74,300,{steps:8});await p.mouse.up();await p.waitForTimeout(750);
   }
   const rect=await media.nth(j).boundingBox();
   if(Math.abs(rect.x+rect.width/2-195)>1)throw Error('Off center: '+JSON.stringify(rect));
   if(count>1){
    const label=await p.getByText((j+1)+'/'+count,{exact:true}).boundingBox();
    if(!label || label.y<rect.y+rect.height-.5 || label.y+label.height>844)throw Error('Counter overlaps or hidden');
    slides.push(await p.screenshot({clip:rect}));
   }
   previews.push(await media.nth(j).evaluate(async el=>{await el.decode();return URL.createObjectURL(await (await fetch(el.src)).blob())}));
  }
  if([0,11,16,36].includes(k))await p.screenshot({path:out+'/'+k+'-post.png'});
  await p.locator('button[title="關閉視窗"]').first().click();
  await p.getByText('儲存',{exact:true}).first().click();
  const final=p.locator('[data-export-screen] img[alt^="Final Result"]');
  await final.first().waitFor();
  finals=await final.evaluateAll(els=>els.map(el=>el.src));
  if(finals.length!==count)throw Error('Missing export: '+finals.length);
 }
 for(let j=0;j<count;j++){
 const real=previews.length?[previews[j],finals[j]]:null;
 if(count>1)shot=slides[j];
 const record=await p.evaluate(async({src,k,real})=>{
  async function read(url){
   const im=new Image();im.src=url;await im.decode();
   const c=document.createElement('canvas');c.width=360;c.height=Math.round(360*im.height/im.width);
   const g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(im,0,0,c.width,c.height);
   URL.revokeObjectURL(url);
   return {size:[im.width,im.height],data:g.getImageData(0,0,c.width,c.height).data,img:c.toDataURL()};
  }
  const exportPage=async previewWidth=>(await window.__abaiLayoutExportProbe({silent:true,stillOnly:true,previewWidth})).urls[0];
  const a=await read(src),b=await read(real?.[0]??await exportPage(1800)),c=await read(real?.[1]??await exportPage(2400));
  function diff(x,y){
   if(x.data.length!==y.data.length)return null;
   let sum=0,big=0;
   for(let j=0;j<x.data.length;j+=4){
    const d=Math.max(...[0,1,2].map(i=>Math.abs(x.data[j+i]-y.data[j+i])));
    sum+=d;if(d>40)big++;
   }
   return [sum*4/x.data.length,big*400/x.data.length].map(v=>+v.toFixed(3));
  }
  return {sizes:[a.size,b.size,c.size],editor:diff(a,c),preview:diff(b,c),imgs:[a.img,b.img,c.img]};
 },{src:'data:image/png;base64,'+shot.toString('base64'),k,real});
 const {imgs,...details}=record;
 imgs.forEach((img,i)=>fs.writeFileSync(out+'/'+(k+j)+'-'+i+'.png',Buffer.from(img.split(',')[1],'base64')));
 rows.push({k:(k+j)%ts.length,...ts[(k+j)%ts.length],page:j+1,ratio,seam,box,...details});fs.writeFileSync(out+'/results.json',JSON.stringify(rows,null,2));
 console.log(k+j,ts[(k+j)%ts.length].name,details.editor,details.preview);
 }
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
    args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage();
    await page.goto(new URL('/@vite/client', process.env.BASE_URL || 'http://127.0.0.1:4321/').href);
    const results = await page.evaluate(async () => {
      const { default: refresh } = await import('/@react-refresh');
      refresh.injectIntoGlobalHook(window);
      window.$RefreshReg$ = () => {};
      window.$RefreshSig$ = () => type => type;
      window.__vite_plugin_react_preamble_installed__ = true;
      const { drawSeamPreview, copySeamPreviewPixels, disposeSeamPreview } = await import('/utils/seamlessPreview.ts');
      const results = [];
      for (const junction of [false, true]) for (const band of [1, 5.5, 6]) {
        const colors = ['#ff0000', '#0000ff', '#00ff00'];
        const rects = (junction ? [[0,0,64,24],[0,24,32,24],[32,24,32,24]] : [[0,0,32,48],[32,0,32,48]])
          .map(([x,y,w,h]) => ({x:x/64,y:y/48,w:w/64,h:h/48}));
        const sources = rects.map((_,i) => {
          const image = document.createElement('canvas'); image.width = image.height = 8;
          const ctx = image.getContext('2d'); ctx.fillStyle = colors[i]; ctx.fillRect(0,0,8,8);
          return {image,width:8,height:8};
        });
        const amount = Math.min(100,(band/(junction?24:32)-.012)/.238*100);
        if (band/(junction?24:32) > .25) continue;
        const view = {width:64,height:48,xx:64,xy:0,x0:0,yx:0,yy:48,y0:0};
        const surface = document.createElement('canvas'); surface.width=64;surface.height=48;
        const output = document.createElement('canvas'); output.width=64;output.height=48;
        const ctx = output.getContext('2d');
        drawSeamPreview(surface, sources.map((_,i)=>({url:String(i),zoom:1,offsetX:0,offsetY:0,rotation:0})),
          rects,sources,amount,view,false,true,true);
        copySeamPreviewPixels(surface,ctx);
        const feed = ctx.getImageData(0,0,64,48).data;
        results.push({junction,band,rgba:btoa(String.fromCharCode(...feed))});
        disposeSeamPreview(surface);
      }
      return results;
    });
    const fs = require('node:fs');
    const path = require('node:path');
    const out = process.env.OUT || path.join(__dirname, 'out');
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'cases.json'), JSON.stringify(results));
    console.log('WebGL',results.length);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});

import { flushSync } from 'react-dom';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { GridLayoutTool } from '../../components/GridLayoutTool';

const api = window as any;
const root = createRoot(document.body.appendChild(document.createElement('div')));
const wait = (ms:number) => new Promise(r => setTimeout(r, ms));
const broken = 'data:image/png;base64,AAAA';
function photo(color:string) {
  const canvas = document.createElement('canvas');
  canvas.width = 960; canvas.height = 480;
  const g = canvas.getContext('2d')!;
  g.fillStyle = color;
  g.fillRect(0, 0, 960, 480);
  return canvas.toDataURL();
}
const red = photo('#ff0000'), green = photo('#00ff00');
async function mount(key:string) {
  const cells = key.startsWith('cell');
  const layout = {
    id:'pair', templateIndex:0, gap:0, radius:0, z:0, t:{ x:0,y:0,scale:1 },
    seamless:key === 'cellSeam',
    images:[red, key==='cellEmpty'?'':broken].map((url,i)=>({
      url, id:'cell'+i, zoom:1, offsetX:0, offsetY:0, rotation:0, naturalWidth:960, naturalHeight:480,
    })),
  };
  const initialState = {
    coordinateVersion:2, pageWidth:300, selectedRatio:'1:1', isLandscape:false,
    floatingImages: cells ? [] : [red, key==='broken' ? broken : green].map((src,i) => ({
      src, id:'image'+i, x:240+300*i, y:60+120*i, width:120, height:60, scale:1, rotation:0, opacity:100,
    })),
    pages: ['#000000','#ffffff','#0000ff'].map((bgColor,i) => ({ id:'p'+i, bgColor, layouts:cells && i===2 ? [layout] : [] })),
  };
  flushSync(()=>root.render(React.createElement(GridLayoutTool, { key, onHome:()=>{}, initialState } as any)));
  await wait(1100);
}
const render = (previewWidth?:number) => api.__abaiLayoutExportProbe({ silent:true, stillOnly:true, previewWidth });
async function pixels(url:string) {
  const img = new Image();
  img.src = url; await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  const g = canvas.getContext('2d')!;
  g.drawImage(img,0,0);
  URL.revokeObjectURL(url);
  const w = canvas.width, n = w/300;
  const full = g.getImageData(0,0,w,w).data;
  const data = new Uint8Array(300*300*4);
  for (let y=0;y<300;y++) for (let x=0;x<300;x++) {
    const k = ((y*n+n/2)*w + x*n+n/2)*4;
    data.set(full.subarray(k,k+4), (y*300+x)*4);
  }
  canvas.width = canvas.height = 0;
  return { size:[img.naturalWidth,img.naturalHeight], data };
}
async function run() {
  await mount('valid');
  const preview = await render(1800);
  // 換工作區大小不能搬動作品。
  const viewport = document.querySelector<HTMLElement>('[data-grid-preview-viewport]')!;
  viewport.style.width = '330px';
  viewport.style.height = '460px';
  await wait(150);
  const output = await render();
  const sizes = [], seams = [];
  let maxDelta = 0, mismatch = 0;
  for (let i=0;i<3;i++) {
    const a = await pixels(preview.urls[i]), b = await pixels(output.urls[i]);
    sizes.push([a.size,b.size]);
    for (let j=0;j<a.data.length;j++) {
      const delta = Math.abs(a.data[j] - b.data[j]);
      maxDelta = Math.max(maxDelta, delta);
      if (delta > 1) mismatch++;
    }
    for (const [x,y] of [[299,90],[0,90],[299,210],[0,210]]) {
      const k = (y*300+x)*4;
      seams.push([...a.data.slice(k,k+3)].map(v=>Math.round(v/255)).join(''));
    }
  }
  await mount('broken');
  const partial = await render(1800);
  await mount('cellBroken');
  const missingCell = await render(600);
  await mount('cellSeam');
  const missingSeam = await render(600);
  await mount('cellEmpty');
  const blank = await render(600);
  blank?.urls.forEach((url:string) => URL.revokeObjectURL(url));
  const controller = new AbortController();
  const pending = api.__abaiLayoutExportProbe({silent:true, stillOnly:true, previewWidth:600, signal:controller.signal});
  controller.abort();
  const cancelled = !(await pending);
  root.unmount();
  api.report({ maxDelta, sizes, mismatch, seams, blocked:!partial, missingCell:!missingCell,
    missingSeam:!missingSeam, blank:blank?.urls.length, cancelled });
}
void run();

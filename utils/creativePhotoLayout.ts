/**
 * 照片區域是一個場景畫布，不是一疊浮動物件。座標是連續的，繪製和換照片共用；
 * 原圖直接用要求的預覽或存檔倍率畫，縮放時不換成合成的縮圖
 */
import { TEMPLATE_MAP } from './layoutTemplates';
import {drawCoveredPhoto} from './coveredPhoto';
export const CREATIVE_PHOTO_LIMIT = 9;
export const PHOTO_SWAP_HOLD_MS = 304;
export type PhotoArrangement = 'grid' | 'horizontal' | 'vertical' | 'feature';
export type RegionPhoto = { src: string; width: number; height: number; zoom?: number; offsetX?: number; offsetY?: number; fx?: any; origSrc?: string; geo?: any };
export type PhotoRegion = { photos: RegionPhoto[]; arrangement: PhotoArrangement; landscape: boolean; templateIndex?: number; multi?: boolean; overflowPhotos?: RegionPhoto[]; seamless?: boolean; seamlessAmount?: number;
  /** 簡易拼圖的「全部照片」：整張拼圖上面的一層（濾鏡／調節／特效）。每張照片自己的調整在下面，這一層套在拼好的整張圖上 */
  globalFx?: Record<string, any> };
export type PhotoRect = { x: number; y: number; w: number; h: number; squareOverlay?:boolean; overlayAspect?:number };
/** 換版面會重新分配圖案，絕不改使用者設的數量 */
export function creativePatternCountForLayout(count:number,from:string,to:string){
  return Math.min(30,Math.max(0,Math.round(count)));
}
/** 用舊的開關格式存的草稿也要讀得懂，包含開著的最小羽化 */
export function creativeSeamlessSliderValue(region:PhotoRegion){
  const amount=Math.max(0,Math.min(100,Math.round(region.seamlessAmount||0)));
  return region.seamless?Math.max(1,amount):0;
}
export function withCreativeSeamlessAmount(region:PhotoRegion,value:number):PhotoRegion{
  const amount=Math.max(0,Math.min(100,Math.round(value)));
  return {...region,seamless:amount>=1,seamlessAmount:amount};
}

/** 只有創意拼圖新增的：存下來的跨頁範本編號不變 */
const overlayTemplate=(name:string,positions:('top'|'bottom')[],aspect:number)=>{const width=aspect===1?.32:.384;return {name,rects:[
  {x:0,y:0,w:1,h:.5},{x:0,y:.5,w:1,h:.5},
  ...positions.map(side=>({x:(1-width)/2,y:(side==='top'?.25:.75)-width/(2*aspect),w:width,h:width/aspect,overlayAspect:aspect})),
]};};
const CREATIVE_TEMPLATE_MAP:Record<number,{name:string;rects:PhotoRect[]}[]>={...TEMPLATE_MAP,
  3:[...TEMPLATE_MAP[3],overlayTemplate('上層方形',['top'],1),overlayTemplate('上層橫式',['top'],4/3),overlayTemplate('下層橫式',['bottom'],4/3)],
  4:[...TEMPLATE_MAP[4],overlayTemplate('上下雙層橫式',['top','bottom'],4/3)],
};

export function photoTemplates(count: number) {
  return CREATIVE_TEMPLATE_MAP[count] || [];
}
/** 選單裡排除單張照片的版面，但舊草稿照樣有效 */
export const PHOTO_LAYOUT_COUNTS=[2,3,4,5,6,7,8,9,10] as const;
let dimSource:CanvasImageSource|null=null,dimCanvas:HTMLCanvasElement|null=null;
/**
 * 只把 RGB 變暗、保留來源的 alpha；只快取一份原解析度的來源。尤其不透明的疊放照片要維持不透明
 */
export function dimmedPhotoSource(source:CanvasImageSource):CanvasImageSource{
  if(source===dimSource&&dimCanvas)return dimCanvas;
  const image=source as any,w=image.naturalWidth||image.videoWidth||image.width,h=image.naturalHeight||image.videoHeight||image.height;
  if(!w||!h)return source;
  const canvas=dimCanvas||(dimCanvas=document.createElement('canvas'));canvas.width=w;canvas.height=h;
  let g:CanvasRenderingContext2D|null=null;
  try{g=canvas.getContext('2d',{colorSpace:'display-p3'});}catch{}
  g ||= canvas.getContext('2d');if(!g)return source;
  g.drawImage(source,0,0,w,h);g.globalCompositeOperation='source-atop';g.fillStyle='rgba(0,0,0,.65)';g.fillRect(0,0,w,h);g.globalCompositeOperation='source-over';
  dimSource=source;return canvas;
}
export function clearPhotoDimmer(){if(dimCanvas)dimCanvas.width=dimCanvas.height=1;dimSource=null;}
/**
 * 只隔離看得到的螢幕像素。直接取樣原圖，密度和 alpha 不變，照片放大到遠超過 viewport 也一樣
 */
export function drawDimmedPhoto(ctx:CanvasRenderingContext2D,source:CanvasImageSource,sx:number,sy:number,sw:number,sh:number,dx:number,dy:number,dw:number,dh:number){
 const m=ctx.getTransform(),corners=[[dx,dy],[dx+dw,dy],[dx,dy+dh],[dx+dw,dy+dh]].map(([x,y])=>m.transformPoint({x,y}));
 const left=Math.max(0,Math.floor(Math.min(...corners.map(p=>p.x))-1)),top=Math.max(0,Math.floor(Math.min(...corners.map(p=>p.y))-1));
 const right=Math.min(ctx.canvas.width,Math.ceil(Math.max(...corners.map(p=>p.x))+1)),bottom=Math.min(ctx.canvas.height,Math.ceil(Math.max(...corners.map(p=>p.y))+1));
 const w=right-left,h=bottom-top;if(w<=0||h<=0)return;
 const canvas=dimCanvas||(dimCanvas=document.createElement('canvas')),W=Math.ceil(w/64)*64,H=Math.ceil(h/64)*64;
 if(canvas.width<W)canvas.width=W;if(canvas.height<H)canvas.height=H;dimSource=null;
 let g:CanvasRenderingContext2D|null=null;try{g=canvas.getContext('2d',{colorSpace:ctx.getContextAttributes().colorSpace});}catch{}g ||=canvas.getContext('2d');if(!g)return;
 g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';g.clearRect(0,0,canvas.width,canvas.height);
 g.setTransform(m.a,m.b,m.c,m.d,m.e-left,m.f-top);g.drawImage(source,sx,sy,sw,sh,dx,dy,dw,dh);
 g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='source-atop';g.fillStyle='rgba(0,0,0,.65)';g.fillRect(0,0,w,h);g.globalCompositeOperation='source-over';
 ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(canvas,0,0,w,h,left,top,w,h);ctx.restore();
}
/** 快速選項不改存檔的目錄編號 */
export function quickPhotoTemplateIndices(count:number){
  const templates=photoTemplates(count);
  return count===4?[0,1,2,templates.findIndex(t=>t.name==='上下雙層方形')]:[0,1,2,3];
}
export function regionRects(region: PhotoRegion, width = 1, height = 1): PhotoRect[] {
  if (region.templateIndex === undefined) return photoRegionRects(region.photos.length, region.arrangement);
  return (photoTemplates(region.photos.length)[region.templateIndex] || photoTemplates(region.photos.length)[0]).rects.map(r => {
    if (!r.squareOverlay && !r.overlayAspect) return r;
    const side = Math.min(width, height) * .3328 * (r.overlayAspect&&r.overlayAspect!==1?1.2:1), w = side / width, h = side / (r.overlayAspect||1) / height;
    return { ...r, x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
  });
}
/** 只羽化背景的兩半；前景的內嵌照片不動 */
export function seamlessPhotoBase(region:PhotoRegion):PhotoRegion|null{
  const rects=regionRects(region),overlay=rects.findIndex(r=>r.squareOverlay||r.overlayAspect);
  if(overlay===2&&rects.slice(2).every(r=>r.squareOverlay||r.overlayAspect))
    return {...region,photos:region.photos.slice(0,2),templateIndex:undefined,arrangement:'vertical'};
  return Math.abs(rects.reduce((sum,r)=>sum+r.w*r.h,0)-1)<1e-5?region:null;
}
export function changePhotoTemplate(region: PhotoRegion, count: number, templateIndex: number): PhotoRegion {
  count = Math.max(2, Math.min(10, count));
  const all = [...region.photos, ...(region.overflowPhotos || [])];
  const photos = Array.from({length: count}, (_, i) => all[i] || {src: '', width: 1, height: 1});
  return {...region, photos, overflowPhotos: all.slice(count).filter(p => p.src), templateIndex, multi: true};
}
export function photoCrop(photo: RegionPhoto, w: number, h: number) {
  const zoom = Math.max(1, Math.min(8, photo.zoom || 1));
  const scale = Math.max(w / photo.width, h / photo.height) * zoom;
  const sw = w / scale, sh = h / scale;
  const sx = Math.max(0, Math.min(photo.width - sw, (photo.width - sw) / 2 - (photo.offsetX || 0) * sw));
  const sy = Math.max(0, Math.min(photo.height - sh, (photo.height - sh) / 2 - (photo.offsetY || 0) * sh));
  return {sx, sy, sw, sh};
}

export function photoRegionRects(count: number, arrangement: PhotoArrangement = 'grid'): PhotoRect[] {
  const n = Math.min(CREATIVE_PHOTO_LIMIT, Math.max(0, Math.floor(count)));
  if (!n) return [];
  if (n === 1) return [{ x: 0, y: 0, w: 1, h: 1 }];
  if (arrangement === 'horizontal' || arrangement === 'vertical') {
    return Array.from({ length: n }, (_, i) => arrangement === 'horizontal'
      ? { x: i / n, y: 0, w: (i + 1) / n - i / n, h: 1 }
      : { x: 0, y: i / n, w: 1, h: (i + 1) / n - i / n });
  }
  if (arrangement === 'feature') {
    const tail = photoRegionRects(n - 1, 'grid');
    return [{ x: 0, y: 0, w: .6, h: 1 }, ...tail.map(r => ({ x: .6 + r.x * .4, y: r.y, w: r.w * .4, h: r.h }))];
  }
  const rows = Math.ceil(Math.sqrt(n));
  // 最後一列平均分配；導入 5、7、8 張時不會有空格
  const perRow = Math.floor(n / rows), extra = n % rows;
  return Array.from({ length: rows }, (_, row) => {
    const cols = perRow + (row < extra ? 1 : 0);
    return Array.from({ length: cols }, (_, col) => ({
      x: col / cols, y: row / rows,
      w: (col + 1) / cols - col / cols, h: (row + 1) / rows - row / rows,
    }));
  }).flat();
}

export function photoRegionHit(rects: PhotoRect[], x: number, y: number): number {
  if (x < 0 || y < 0 || x > 1 || y > 1) return -1;
  // 疊放範本最後畫，最上層的點擊也要歸它
  for(let i = rects.length - 1; i >= 0; i--){const r=rects[i];if(x >= r.x && y >= r.y && x < r.x+r.w+1e-10 && y < r.y+r.h+1e-10)return i;}
  return -1;
}

export function swapRegionPhotos(region: PhotoRegion, a: number, b: number): PhotoRegion {
  if (a === b || a < 0 || b < 0 || a >= region.photos.length || b >= region.photos.length) return region;
  const photos = [...region.photos];
  [photos[a], photos[b]] = [photos[b], photos[a]];
  return { ...region, photos };
}

export function paintPhotoRegion(ctx: CanvasRenderingContext2D, region: PhotoRegion,
  decoded: Map<string, HTMLImageElement>, x: number, y: number, w: number, h: number, dimIndex = -1, indices?:readonly number[], clip?: number[]) {
  /* clip＝呼叫端已經套在畫布上的裁切範圍（[x,y,寬,高]）：原生接手時照片也只畫這一塊。以前沒交代 →
     多張照片時「墊在遮罩底下」那份的格子超出遮罩區，原生會畫到中間照片上面 */
  const rects = regionRects(region, w, h);
  const previousComposite = ctx.globalCompositeOperation;
  // 一次畫多張圖時，每一格不能用 `copy`（會清掉前面的格子）
  if (previousComposite === 'copy') {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
  }
  /* 12/9 使用者回報：預覽照片之間有細縫、跟成品不一樣。每一格的邊落在半個像素上，兩格各自柔化邊緣 → 透出底色。
     把每一格的邊對齊到畫布的實際像素（相鄰兩格的共同邊算出來一樣，剛好接上）；只有單純縮放＋位移時才對齊（有旋轉就照舊） */
  /* 12/10：單一畫面模式（原生畫整張）不在網頁畫布像素上對齊：網頁畫布解析度會變（編輯中／放手），對齊後的邊跟著跳一下；
     原生拿精確的邊、自己在螢幕像素上對齊（相鄰格共同邊算出來一樣） */
  const soloNative = !!(globalThis as any).__abaiLayerSolo?.(ctx.canvas) || !!(globalThis as any).__abaiExactCells;   // 後者只有比對測試會開
  const m = ctx.getTransform(), snap = !soloNative && !m.b && !m.c && m.a > 0 && m.d > 0;
  const sxp = (v: number) => snap ? (Math.round(v * m.a + m.e) - m.e) / m.a : v, syp = (v: number) => snap ? (Math.round(v * m.d + m.f) - m.f) / m.d : v;
  rects.forEach((r, i) => {
    if(indices&&!indices.includes(i))return;
    const photo = region.photos[i];
    let img = decoded.get(photo.src);
    const dx = sxp(x + r.x * w), dy = syp(y + r.y * h), dw = sxp(x + (r.x + r.w) * w) - dx, dh = syp(y + (r.y + r.h) * h) - dy;
    const c=photoCrop(photo,dw,dh);
    /* 原生照片層接手時：這一格挖空、交給原生畫（見 utils/nativeCollageLayer.ts；用全域接口，這支會被打包進原生核心，不能引用 Capacitor） */
    /* 12/13：先問原生要不要接手、再看網頁有沒有解好這張（以前反過來：第一次進動畫頁時網頁那份還沒解好 → 直接塗黑、原生也沒收到，閃黑一下） */
    const sect=(globalThis as any).__abaiSceneSect as Record<string,number>|undefined,t0=performance.now();
    const took=(globalThis as any).__abaiPhotoCellSink?.(ctx,photo,c,dx,dy,dw,dh,clip,i===dimIndex);
    if(sect)sect.photoSink=(sect.photoSink||0)+performance.now()-t0;   // 12/21 佔比第一格：分清楚時間花在問原生、算調節還是畫照片
    if(took)return;
    /* 12/21 第三輪：手勢中同一層畫照片時網頁還沒有這張：原生底下有在畫就挖洞讓它露出來（見 nativeCollageLayer __abaiWmPunch），不塗黑 */
    if (!img) {if((globalThis as any).__abaiWmPunch?.(ctx,photo,dx,dy,dw,dh))return;ctx.save();ctx.fillStyle='#0c0c0c';ctx.fillRect(dx,dy,dw,dh);ctx.restore();return;}
    /* 調節延後算的照片（原生原本要收、結果沒收）：現在才算（見 collageScene 的 lazyImg） */
    const lazy=(photo as any).lazyImg as (()=>HTMLImageElement|null|undefined)|undefined;
    if(lazy){const tl=performance.now();const li=lazy();if(li)img=li;if(sect)sect.photoLazy=(sect.photoLazy||0)+performance.now()-tl;}
    /* 裁切座標是照片的邏輯尺寸（原圖尺寸）；手上這張可能是縮小過的（見 utils/photoTiers），換算到它的像素 */
    const iw=(img as any).naturalWidth||(img as any).width||photo.width,kx=iw/Math.max(1,photo.width),ky=((img as any).naturalHeight||(img as any).height||photo.height)/Math.max(1,photo.height);
    const sx=c.sx*kx,sy=c.sy*ky,sw=c.sw*kx,sh=c.sh*ky;
    // 只把看得到的取樣範圍變暗，絕不複製一份 4800 萬像素的來源
    const td=performance.now();
    if(i!==dimIndex)drawCoveredPhoto(ctx,img,sx,sy,sw,sh,dx,dy,dw,dh);
    else{
      drawDimmedPhoto(ctx,img,sx,sy,sw,sh,dx,dy,dw,dh);
    }
    if(sect){sect.photoDraw=(sect.photoDraw||0)+performance.now()-td;sect.photoN=(sect.photoN||0)+1;}
  });
  ctx.globalCompositeOperation = previousComposite;
}

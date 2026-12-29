import { retireGl } from './glRetire';
import {FX_DEFS} from './glEffects';
import {blurRGBA} from './artMaterials';
import {get2dWide} from './colorSpace';

/** 材質圖層取樣的是前面已經畫好的場景，絕不是存下來的來源照片 */
export const MASK_SHAPE_ITEMS = [
 {id:'mask-mosaic',kind:'mask-mosaic',filled:true,label:'方形馬賽克'},
 {id:'mask-bricks',kind:'mask-bricks',filled:true,label:'方形玻璃磚'},
 {id:'mask-frost',kind:'mask-frost',filled:true,label:'方形毛玻璃'},
 {id:'mask-negative',kind:'mask-negative',filled:true,label:'方形負片'},
 {id:'mask-negative-mono',kind:'mask-negative-mono',filled:true,label:'黑白負片'},
 {id:'mask-monochrome',kind:'mask-monochrome',filled:true,label:'方形黑白'},
] as const;
// 舊草稿照樣畫得出來；拿掉的材質不再出現在選單裡
export const isBackdropMask=(kind?:string)=>MASK_SHAPE_ITEMS.some(s=>s.kind===kind)||kind==='mask-thermal'||kind==='mask-frost-circle'||kind==='mask-frost-feather';
export const maskGeometry=(kind:string,settings:MaskSettings={})=>settings.maskShape||(kind.includes('circle')||kind.includes('feather')?'circle':'square');
export type MaskSettings={maskShape?:'square'|'circle'|'star';maskAmount?:number;maskCells?:number;maskRefract?:number;maskFeather?:number};
/** 玻璃磚：預設 20，最多 50（舊作品可能存到 60） */
export const GLASS_DEFAULT_CELLS=20,GLASS_MAX_CELLS=50;
export const glassCells=(settings:MaskSettings)=>Math.max(4,Math.min(GLASS_MAX_CELLS,settings.maskCells??GLASS_DEFAULT_CELLS));
export const maskDefaults=(kind:string):MaskSettings=>({maskShape:kind.includes('circle')||kind.includes('feather')?'circle':'square',maskAmount:kind.includes('frost')?50:100,maskCells:kind==='mask-mosaic'?15:GLASS_DEFAULT_CELLS,maskRefract:100,maskFeather:kind==='mask-frost-feather'?35:0});
function clipMask(ctx:CanvasRenderingContext2D,w:number,h:number,shape:string){
 ctx.beginPath();if(shape==='circle')ctx.ellipse(0,0,w/2,h/2,0,0,Math.PI*2);
 else if(shape==='star'){for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,r=i%2?.45:1,x=Math.cos(a)*w/2*r,y=Math.sin(a)*h/2*r;i?ctx.lineTo(x,y):ctx.moveTo(x,y);}ctx.closePath();}
 else ctx.rect(-w/2,-h/2,w,h);ctx.clip();
}
/**
 * 這個遮罩從一個像素往外讀多遠的下層場景，單位跟 w/h 一樣。分塊繪製的場景至少要留這麼多邊
 */
export const maskSampleReach=(kind:string,w:number,h:number,settings:MaskSettings={})=>{
 if(kind==='mask-mosaic'){const n=Math.max(1,Math.floor((settings.maskCells??15)+.5));return w/n+2;}
 if(kind==='mask-bricks'){const n=glassCells(settings),rows=Math.max(1,Math.floor(n*h/w+.001));return Math.max(w/n,h/rows)*(1-1/GLASS_MAGNIFY)/2*Math.max(0,(settings.maskRefract??100)/100)+2;}
 if(kind.includes('frost'))return Math.min(w,h)*.12*(settings.maskAmount??50)/100*3.2+2;
 return 0;
};
export const thermalRGB=(l:number)=>{const stops=[[8,4,40],[45,14,124],[190,20,101],[255,85,25],[255,222,66],[255,255,238]],p=Math.max(0,Math.min(1,l))*5,i=Math.min(4,Math.floor(p)),f=p-i;return stops[i].map((v,c)=>v+(stops[i+1][c]-v)*f);};
export function maskPhysicalBounds(m:DOMMatrix,w:number,h:number,width:number,height:number,pad=0){
 const pts=[[-w/2,-h/2],[w/2,-h/2],[-w/2,h/2],[w/2,h/2]].map(([x,y])=>({x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f}));
 const left=Math.max(0,Math.floor(Math.min(...pts.map(p=>p.x))-pad)),top=Math.max(0,Math.floor(Math.min(...pts.map(p=>p.y))-pad));
 return {left,top,width:Math.max(0,Math.min(width,Math.ceil(Math.max(...pts.map(p=>p.x))+pad))-left),height:Math.max(0,Math.min(height,Math.ceil(Math.max(...pts.map(p=>p.y))+pad))-top)};
}

const body=(id:string)=>FX_DEFS.find(d=>d.id===id)!.passes[0].body.replace(/texture2D\(uTex,\s*([^;]+?)\)\.rgb/g,'sampleBackdrop($1).rgb').replace('floor(fxGlassBlocks * uRes.y / uRes.x)','max(1., floor(fxGlassBlocks * uRes.y / uRes.x + .001))');
/* 玻璃磚的折射是每塊磚一個鏡片，大小跟著「磚」走。照片特效的位移是整張圖的比例（0.06），
   放進遮罩裡等於放大率 1 - 0.12 × 磚數：22 塊時約 -1.6（上下顛倒），60 塊時約 -6。
   顛倒又放大的畫面會以磚本身動作的 (1 - 放大率) 倍往反方向滑，所以縮放遮罩時每塊磚裡的內容都上下狂飆。
   每塊磚用 GLASS_MAGNIFY 的正向放大，保留切面的感覺，內容只滑動磚動作的 (1 - 1/GLASS_MAGNIFY)，
   大約平穩 7 倍 */
const GLASS_MAGNIFY=1.6;
const bricksBody=(()=>{const b=body('fxGlass'),from='vec2 p = uv - n * fxGlassRefract * 0.06;';if(!b.includes(from))throw Error('mask glass refraction changed');
 return b.replace(from,`vec2 p = uv - n * fxGlassRefract * ${((1-1/GLASS_MAGNIFY)/2).toFixed(4)} / grid;`);})();
/* 遮罩的馬賽克每一塊是底下照片的「平均」，不是單點取樣。在 3 倍螢幕上一塊變大之後，
   單點（一個或固定 5×5）之間相距好幾十個像素：縮放遮罩時時而打到、時而錯過照片細節，整排的格子都在閃，
   看起來像格子上下跳。另外跑一次、每塊一個片段，用跟著格子大小的密集取樣（間距約 2 個實體像素以內），
   格子的顏色就會隨幾何連續變化 */
const mosaicPoint='sampleBackdrop((cell + 0.5) / grid).rgb';
const mosaicBody=(()=>{const b=body('fxMosaic');if(!b.includes(mosaicPoint))throw Error('mask mosaic sampling changed');
 return b.replace('vec3 c = '+mosaicPoint+';','vec3 c=texture2D(cellColors,(cell+.5)/cellCount).rgb;');})();
const MOSAIC_MAX_SAMPLES=32;
const mosaicSamples=(w:number,n:number,m:{a:number;b:number;c:number;d:number})=>Math.max(5,Math.min(MOSAIC_MAX_SAMPLES,Math.ceil(w/n*Math.max(Math.hypot(m.a,m.b),Math.hypot(m.c,m.d))/2)));
/* 模糊用降低的解析度跑，並對齊到四分之一倍頻的級距：縮放毛玻璃遮罩時 sigma 每格都在變，
   中間尺寸一直變的話每格都要重新配置貼圖、取樣網格也會跟著移（看得到閃爍）。模糊強度本身照樣連續 */
const blurBandwidth=(sigma:number)=>Math.min(1,2**(Math.floor(Math.log2(6/Math.max(1,sigma))*4)/4));
const frostSigma=(kind:string,w:number,h:number,m:{a:number;b:number;c:number;d:number},settings:MaskSettings)=>kind.includes('frost')?Math.min(w*Math.hypot(m.a,m.b),h*Math.hypot(m.c,m.d))*.12*(settings.maskAmount??50)/100:0;
const blurKernel=(sigma:number)=>{const bandwidth=blurBandwidth(sigma),radius=Math.max(.25,sigma*bandwidth);return{bandwidth,radius,step:Math.max(1,radius/8)};};
/** 整張畫布（W×H）裡的一塊：左上角 x,y、大小 w×h，都是實體像素 */
export type MaskView={x:number;y:number;w:number;h:number;W:number;H:number};
const REGION_GRID=64;
/* 12/22：每一格把整張畫布搬進顯示卡、再整張搬回來，是有遮罩時拖照片／文字最貴的一步
   （Mac M1 的 WebKit 實測 1455×1455：進 7.1 毫秒、出 5.6 毫秒，一格就超過 60 格的預算）。
   遮罩只看得到自己那一塊再往外一點（模糊半徑、磚塊折射、馬賽克格子），所以只搬那一塊。
   大小對齊到 64：拖動遮罩時大小不變，不用一直重新配置。超過七成的畫布就照舊整張 */
export function maskRegion(layers:{kind:string;w:number;h:number;settings:MaskSettings;matrix:DOMMatrix}[],W:number,H:number):MaskView|null{
 let l=W,t=H,r=0,b=0;
 for(const {kind,w,h,settings,matrix:m} of layers){
  const sigma=frostSigma(kind,w,h,m,settings),k=blurKernel(sigma),scale=Math.max(Math.hypot(m.a,m.b),Math.hypot(m.c,m.d));
  const pad=sigma>.25?Math.ceil((24*k.step+3)/k.bandwidth)+2:Math.ceil(maskSampleReach(kind,w,h,settings)*scale*Math.SQRT2)+4;
  const o=maskPhysicalBounds(m,w,h,W,H,pad);if(!o.width||!o.height)continue;
  l=Math.min(l,o.left);t=Math.min(t,o.top);r=Math.max(r,o.left+o.width);b=Math.max(b,o.top+o.height);
 }
 if(r<=l||b<=t)return null;
 const size=(n:number,max:number)=>Math.min(max,Math.ceil((n+REGION_GRID)/REGION_GRID)*REGION_GRID),w=size(r-l,W),h=size(b-t,H);
 if(w*h>W*H*.7)return null;
 const at=(v:number,n:number,max:number)=>Math.max(0,Math.min(Math.floor(v/REGION_GRID)*REGION_GRID,max-n));
 return {x:at(l,w,W),y:at(t,h,H),w,h,W,H};
}
const regionSurfaces=new Map<string,HTMLCanvasElement>();
/** 把畫布的一塊原樣複製出來（同一種色域、逐像素），之後只上傳這一塊 */
function regionOf(ctx:CanvasRenderingContext2D,view:MaskView){
 const space=(ctx.getContextAttributes?.() as any)?.colorSpace==='display-p3'?'display-p3':'srgb';
 let c=regionSurfaces.get(space);if(!c)regionSurfaces.set(space,c=document.createElement('canvas'));
 if(c.width!==view.w)c.width=view.w;if(c.height!==view.h)c.height=view.h;
 const g=(space==='srgb'?c.getContext('2d'):get2dWide(c))!;
 g.globalCompositeOperation='copy';g.drawImage(ctx.canvas,view.x,view.y,view.w,view.h,0,0,view.w,view.h);return c;
}
const vertex='attribute vec2 p;varying vec2 uv;void main(){uv=(p+1.)*.5;gl_Position=vec4(p,0.,1.);}';
const header=`precision highp float;varying vec2 uv;uniform sampler2D image;uniform vec2 size;`;
// 一樣是 49 點的高斯，但權重每個遮罩只算一次，不必兩次都對每個像素算 49 次指數
const blur=header+`uniform vec4 map;uniform vec2 direction;uniform float stepSize;uniform float weights[25];void main(){vec2 at=uv*map.xy+map.zw;vec4 sum=texture2D(image,at)*weights[0];for(int i=1;i<=24;i++){vec2 d=direction*float(i)*stepSize;sum+=(texture2D(image,at+d)+texture2D(image,at-d))*weights[i];}gl_FragColor=sum;}`;
const material=header+`
 uniform sampler2D softened,cellColors;uniform vec4 softMap;uniform vec3 mapX,mapY,invX,invY;uniform vec2 uRes,sampleSize,origin,cellCount;
 uniform float mode,circle,feather,amount,edgeAA;
 uniform float fxMosaicBlocks,fxMosaicGap,fxMosaicShape,fxGlassBlocks,fxGlassRound,fxGlassRefract,fxGlassBevel;
 vec2 screenUV(vec2 p){vec3 q=vec3((p-.5)*uRes,1.);return vec2((dot(mapX,q)+origin.x)/sampleSize.x,1.-(dot(mapY,q)+origin.y)/sampleSize.y);}
 vec4 sampleBackdrop(vec2 p){return texture2D(image,screenUV(p));}
 vec4 mosaic(vec2 uv){${mosaicBody}}
 vec4 bricks(vec2 uv){${bricksBody}}
 void main(){
  vec3 screen=vec3(uv.x*size.x,(1.-uv.y)*size.y,1.);
  vec2 local=vec2(dot(invX,screen),dot(invY,screen))/uRes+.5;
  vec2 delta=local-.5;float distance=circle>.5?length(delta):max(abs(delta.x),abs(delta.y));
  float alpha=1.-smoothstep(.5-max(edgeAA,feather*.5),.5,distance);
  vec4 original=texture2D(image,vec2((uv.x*size.x+origin.x)/sampleSize.x,1.-((1.-uv.y)*size.y+origin.y)/sampleSize.y));vec3 c=original.rgb;
  if(mode<.5)c=mosaic(local).rgb;else if(mode<1.5)c=bricks(local).rgb;
  else if(mode<2.5)c=texture2D(softened,uv*softMap.xy+softMap.zw).rgb;else if(mode<3.5)c=1.-c;
  else if(mode<4.5)c=vec3(dot(c,vec3(.2126,.7152,.0722)));
  else if(mode>5.5)c=vec3(1.-dot(c,vec3(.2126,.7152,.0722)));
  else{float l=clamp(dot(c,vec3(.2126,.7152,.0722)),0.,1.)*5.;
   vec3 a=vec3(8.,4.,40.),b=vec3(45.,14.,124.);
   if(l>=4.){a=vec3(255.,222.,66.);b=vec3(255.,255.,238.);}
   else if(l>=3.){a=vec3(255.,85.,25.);b=vec3(255.,222.,66.);}
   else if(l>=2.){a=vec3(190.,20.,101.);b=vec3(255.,85.,25.);}
   else if(l>=1.){a=vec3(45.,14.,124.);b=vec3(190.,20.,101.);}
   c=mix(a,b,min(1.,l-floor(min(l,4.))))/255.;}
  if(mode<1.5||mode>2.5)c=mix(original.rgb,c,amount);
  alpha*=original.a;gl_FragColor=vec4(c*alpha,alpha);
 }`;
// 連續的背景圖層是一次 GPU 合成，不是 N 趟 GPU→Canvas→GPU 來回。邊緣在目前的實體 viewport 裡解析地算
const batchMaterial=material
 .replace('uniform float mode,circle,feather,amount,edgeAA;','uniform float mode,circle,feather,amount,edgeAA,objectOpacity;uniform vec2 starPoints[10];')
 .replace('vec4 sampleBackdrop(vec2 p){return texture2D(image,screenUV(p));}',`vec4 straight(vec4 c){return vec4(c.rgb/max(c.a,.00001),c.a);}vec4 sampleBackdrop(vec2 p){return straight(texture2D(image,screenUV(p)));}`)
 .replace('float alpha=1.-smoothstep(.5-max(edgeAA,feather*.5),.5,distance);',`float alpha=1.-smoothstep(.5-edgeAA,.5,distance);
  if(circle>1.5){bool inside=false;float nearest=2.;for(int i=0;i<10;i++){vec2 a=starPoints[i],b=starPoints[i==9?0:i+1],v=b-a;nearest=min(nearest,length(delta-a-v*clamp(dot(delta-a,v)/dot(v,v),0.,1.)));if((a.y>delta.y)!=(b.y>delta.y)&&delta.x<(b.x-a.x)*(delta.y-a.y)/(b.y-a.y)+a.x)inside=!inside;}alpha=smoothstep(-edgeAA*.5,edgeAA*.5,inside?nearest:-nearest);}`)
 .replace('vec4 original=texture2D(image,vec2((uv.x*size.x+origin.x)/sampleSize.x,1.-((1.-uv.y)*size.y+origin.y)/sampleSize.y));','vec4 original=straight(texture2D(image,vec2((uv.x*size.x+origin.x)/sampleSize.x,1.-((1.-uv.y)*size.y+origin.y)/sampleSize.y)));')
 .replace('c=texture2D(softened,uv*softMap.xy+softMap.zw).rgb','c=straight(texture2D(softened,uv*softMap.xy+softMap.zw)).rgb')
 .replace('alpha*=original.a;gl_FragColor=vec4(c*alpha,alpha);','alpha*=objectOpacity;gl_FragColor=vec4(mix(original.rgb,c,alpha)*original.a,original.a);');
const screenUVSource='vec2 screenUV(vec2 p){vec3 q=vec3((p-.5)*uRes,1.);return vec2((dot(mapX,q)+origin.x)/sampleSize.x,1.-(dot(mapY,q)+origin.y)/sampleSize.y);}';
const cellPass=(sampler:string)=>header+`uniform vec3 mapX,mapY;uniform vec2 uRes,sampleSize,origin;uniform float fxMosaicBlocks,samples;
 ${screenUVSource}${sampler}
 void main(){float n=floor(fxMosaicBlocks+.5);vec2 grid=n*vec2(1.,uRes.y/uRes.x),cell=floor(gl_FragCoord.xy);vec3 c=vec3(0.);
  for(int i=0;i<${MOSAIC_MAX_SAMPLES};i++){if(float(i)>=samples)break;for(int j=0;j<${MOSAIC_MAX_SAMPLES};j++){if(float(j)>=samples)break;c+=sampleBackdrop((cell+(vec2(float(i),float(j))+.5)/samples)/grid).rgb;}}
  gl_FragColor=vec4(c/(samples*samples),1.);}`;
const cellMaterial=cellPass('vec4 sampleBackdrop(vec2 p){return texture2D(image,screenUV(p));}');
const batchCellMaterial=cellPass('vec4 straight(vec4 c){return vec4(c.rgb/max(c.a,.00001),c.a);}vec4 sampleBackdrop(vec2 p){return straight(texture2D(image,screenUV(p)));}');
export type BackdropMaskLayer={kind:string;w:number;h:number;settings:MaskSettings;matrix:DOMMatrix;opacity:number};
export type BackdropPhotoLayer={source:HTMLCanvasElement|HTMLImageElement;key:string;rect:number[];uv:number[];clip:number[]};
class MaskGpu {
 canvas=document.createElement('canvas');
 gl:WebGLRenderingContext;program:WebGLProgram;blurProgram:WebGLProgram;copyProgram:WebGLProgram;batchCopyProgram:WebGLProgram;
 batchProgram:WebGLProgram;batchTextures:WebGLTexture[]=[];batchWidth=0;batchHeight=0;
 pieceProgram:WebGLProgram;photoProgram:WebGLProgram;photoTextures=new Map<string,{source:CanvasImageSource;texture:WebGLTexture;width:number;height:number}>();
 input:WebGLTexture;first:WebGLTexture;second:WebGLTexture;frame:WebGLFramebuffer;
 cellProgram:WebGLProgram;batchCellProgram:WebGLProgram;cells:WebGLTexture;cellsWidth=1;cellsHeight=1;
 width=0;height=0;blurWidth=0;blurHeight=0;
 inputWidth=0;inputHeight=0;
 lastSource:HTMLCanvasElement|null=null;lastStamp:unknown=null;lastBlur='';
 sources=new Map<unknown,{texture:WebGLTexture;source:HTMLCanvasElement|null;stamp:unknown;width:number;height:number}>();
 activeSource:unknown=null;
 maxTextureSize=0;positions=new Map<WebGLProgram,number>();locations=new Map<WebGLProgram,Map<string,WebGLUniformLocation|null>>();
 location=(program:WebGLProgram,name:string)=>this.locations.get(program)!.get(name)??null;
 constructor(){
  const options={alpha:true,premultipliedAlpha:true,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:true};
  const gl=(this.canvas.getContext('webgl2',options)||this.canvas.getContext('webgl',options)) as WebGLRenderingContext|null;
  if(!gl)throw Error('遮罩需要 WebGL');this.gl=gl;
  const compile=(fragment:string)=>{const p=gl.createProgram()!;for(const [type,code]of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const){const s=gl.createShader(type)!;gl.shaderSource(s,code);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s)||'mask shader');gl.attachShader(p,s);gl.deleteShader(s);}gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p)||'mask link');return p;};
  const copy=header+'void main(){vec4 c=texture2D(image,uv);gl_FragColor=vec4(c.rgb*c.a,c.a);}';
  const batchCopy=header+'void main(){gl_FragColor=texture2D(image,uv);}';
  const piece=header+'uniform vec4 map;void main(){gl_FragColor=texture2D(image,uv*map.xy+map.zw);}';this.pieceProgram=compile(piece);
  const photo=header+`uniform vec4 rect,crop,clip;void main(){vec2 p=vec2(uv.x,1.-uv.y)*size;vec2 a=(p-rect.xy)/rect.zw;if(any(lessThan(p,clip.xy))||any(greaterThan(p,clip.xy+clip.zw)))discard;vec2 q=crop.xy+a*crop.zw;gl_FragColor=texture2D(image,vec2(q.x,1.-q.y));}`;
  this.photoProgram=compile(photo);
  this.program=compile(material);this.batchProgram=compile(batchMaterial);this.blurProgram=compile(blur);this.copyProgram=compile(copy);this.batchCopyProgram=compile(batchCopy);this.cellProgram=compile(cellMaterial);this.batchCellProgram=compile(batchCellMaterial);this.maxTextureSize=gl.getParameter(gl.MAX_TEXTURE_SIZE);
  for(const [program,code]of [[this.program,material],[this.batchProgram,batchMaterial],[this.blurProgram,blur],[this.copyProgram,copy],[this.batchCopyProgram,batchCopy],[this.pieceProgram,piece],[this.photoProgram,photo],[this.cellProgram,cellMaterial],[this.batchCellProgram,batchCellMaterial]] as const){
   this.positions.set(program,gl.getAttribLocation(program,'p'));const locations=new Map<string,WebGLUniformLocation|null>();
   for(const match of code.matchAll(/uniform\s+\w+\s+([^;]+);/g))for(const variable of match[1].split(',')){const name=variable.trim().replace(/\[\d+\]/,'[0]');locations.set(name,gl.getUniformLocation(program,name));}this.locations.set(program,locations);
  }
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
  const texture=()=>{const t=gl.createTexture()!;gl.bindTexture(gl.TEXTURE_2D,t);for(const [k,v]of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);return t;};
  this.input=texture();this.first=texture();this.second=texture();this.frame=gl.createFramebuffer()!;
  this.cells=texture();gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  // 每個取樣器都要完整，就算它在執行時的分支沒用到。不然 WebKit 可能在第一次用毛玻璃之前都輸出透明黑
  for(const t of [this.input,this.first,this.second,this.cells]){gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]));}
 }
 /** 剛剛那次模糊：低解析度格子的範圍（kx,ky 起、kw×kh 個）與比例 */
 soft={kx:0,ky:0,kw:0,kh:0,ax:1,ay:1};
 seen=new Map<unknown,unknown>();
 /** 連續多個遮罩：底下那張整張畫面，沒變就一直留著（拖遮罩、調遮罩時不用每一格重搬） */
 under?:{texture:WebGLTexture;source:HTMLCanvasElement;stamp:unknown;width:number;height:number};
 holdUnder(source:HTMLCanvasElement,stamp:unknown){
  const gl=this.gl,held=this.under;
  if(held&&held.source===source&&held.stamp===stamp&&held.width===source.width&&held.height===source.height){gl.bindTexture(gl.TEXTURE_2D,held.texture);backdropMaskDiagnostics.reuses++;return;}
  const texture=held?.texture??gl.createTexture()!;gl.bindTexture(gl.TEXTURE_2D,texture);
  if(!held)for(const [k,v]of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
  if(held?.width===source.width&&held?.height===source.height)gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,source);else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
  this.under={texture,source,stamp,width:source.width,height:source.height};backdropMaskDiagnostics.uploads++;
 }
 /** 底下的畫面這一格有沒有變。變了（拖照片、拖文字）→ 只搬遮罩那一塊；沒變（在拖遮罩）→ 整張搬一次，之後每一格都不用再搬 */
 changing(key:unknown,source:HTMLCanvasElement,stamp:unknown){
  const slot=key==='#batch'?this.under:this.sources.get(key);
  if(stamp!==undefined&&slot&&slot.source===source&&slot.stamp===stamp&&slot.width===source.width&&slot.height===source.height)return false;
  const same=stamp!==undefined&&this.seen.get(key)===stamp;
  this.seen.delete(key);this.seen.set(key,stamp);if(this.seen.size>32)this.seen.delete(this.seen.keys().next().value);
  return !same;
 }
 /** 毛玻璃的兩道模糊。低解析度的格子一律以「整張畫布」為準，view 只是其中一塊 → 取樣點跟整張算時完全相同 */
 soften(input:WebGLTexture,view:MaskView,sigma:number,limit?:{w:number;h:number}){
  const gl=this.gl,p=this.blurProgram,{bandwidth,radius,step}=blurKernel(sigma),bw=Math.max(1,Math.ceil(view.W*bandwidth)),bh=Math.max(1,Math.ceil(view.H*bandwidth)),ax=bw/view.W,ay=bh/view.H;
  const whole=view.w===view.W&&view.h===view.H,kw=whole?bw:Math.min(bw,Math.ceil(view.w*ax)+1),kh=whole?bh:Math.min(bh,Math.ceil(view.h*ay)+1);
  const kx=whole?0:Math.max(0,Math.min(bw-kw,Math.floor(view.x*ax))),ky=whole?0:Math.max(0,Math.min(bh-kh,Math.floor(view.y*ay)));
  if(kw!==this.blurWidth||kh!==this.blurHeight){this.blurWidth=kw;this.blurHeight=kh;for(const t of [this.first,this.second]){gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,kw,kh,0,gl.RGBA,gl.UNSIGNED_BYTE,null);}}
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,input);gl.useProgram(p);const pos=this.positions.get(p)!;gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);gl.uniform1i(this.location(p,'image'),0);gl.viewport(0,0,kw,kh);
  const weights=new Float32Array(25);let total=0;for(let j=0;j<=24;j++){weights[j]=Math.exp(-((j*step)**2)/(2*radius*radius));total+=weights[j]*(j?2:1);}for(let j=0;j<=24;j++)weights[j]/=total;
  gl.uniform1f(this.location(p,'stepSize'),step);gl.uniform1fv(this.location(p,'weights[0]'),weights);
  // 模糊兩道只算可見那一塊再加上模糊半徑（第二道會往外取樣第一道的結果）
  if(limit){const margin=Math.ceil(24*step)+2,sw=Math.min(bw,Math.ceil(limit.w*ax)+margin),sh=Math.min(bh,Math.ceil(limit.h*ay)+margin);gl.enable(gl.SCISSOR_TEST);gl.scissor(0,bh-sh,sw,sh);}
  if(whole)gl.uniform4f(this.location(p,'map'),1,1,0,0);else gl.uniform4f(this.location(p,'map'),kw/ax/view.w,kh/ay/view.h,(kx/ax-view.x)/view.w,1-((ky+kh)/ay-view.y)/view.h);
  gl.bindFramebuffer(gl.FRAMEBUFFER,this.frame);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.first,0);gl.uniform2f(this.location(p,'direction'),whole?1/bw:1/ax/view.w,0);gl.drawArrays(gl.TRIANGLES,0,6);
  gl.uniform4f(this.location(p,'map'),1,1,0,0);
  gl.bindTexture(gl.TEXTURE_2D,this.first);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.second,0);gl.uniform2f(this.location(p,'direction'),0,1/kh);gl.drawArrays(gl.TRIANGLES,0,6);
  gl.disable(gl.SCISSOR_TEST);
  return this.soft={kx,ky,kw,kh,ax,ay};
 }
 /**
  * 馬賽克格子：每塊一個片段，各自是底下背景的面積平均。格子貼圖留在 unit 2，
  * cellColors/cellCount 的 uniform 設在材質程式上
  */
 mosaicCells(cellProgram:WebGLProgram,material:WebGLProgram,input:WebGLTexture,m:{a:number;b:number;c:number;d:number;e:number;f:number},w:number,h:number,settings:MaskSettings,sampleWidth:number,sampleHeight:number,originX:number,originY:number){
  const gl=this.gl,blocks=settings.maskCells??15,n=Math.max(1,Math.floor(blocks+.5));
  const cols=Math.min(this.maxTextureSize,n),rows=Math.min(this.maxTextureSize,Math.max(1,Math.ceil(n*h/w-1e-6)));
  gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE0);
  if(cols!==this.cellsWidth||rows!==this.cellsHeight){this.cellsWidth=cols;this.cellsHeight=rows;gl.bindTexture(gl.TEXTURE_2D,this.cells);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,cols,rows,0,gl.RGBA,gl.UNSIGNED_BYTE,null);}
  gl.bindFramebuffer(gl.FRAMEBUFFER,this.frame);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.cells,0);gl.viewport(0,0,cols,rows);
  gl.useProgram(cellProgram);const pos=this.positions.get(cellProgram)!;gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
  const at=(name:string)=>this.location(cellProgram,name);gl.uniform1i(at('image'),0);
  gl.uniform3f(at('mapX'),m.a,m.c,m.e);gl.uniform3f(at('mapY'),m.b,m.d,m.f);gl.uniform2f(at('uRes'),w,h);gl.uniform2f(at('sampleSize'),sampleWidth,sampleHeight);gl.uniform2f(at('origin'),originX,originY);
  gl.uniform1f(at('fxMosaicBlocks'),blocks);gl.uniform1f(at('samples'),mosaicSamples(w,n,m));
  gl.bindTexture(gl.TEXTURE_2D,input);gl.drawArrays(gl.TRIANGLES,0,6);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  gl.useProgram(material);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,this.cells);gl.activeTexture(gl.TEXTURE0);
  gl.uniform1i(this.location(material,'cellColors'),2);gl.uniform2f(this.location(material,'cellCount'),cols,rows);
 }
 /** view：只算整張畫布的這一塊（沒有照片時 source 就是那一塊；有照片時直接在那一塊裡畫照片） */
 renderBatch(source:HTMLCanvasElement,layers:BackdropMaskLayer[],photos?:BackdropPhotoLayer[],limit?:{w:number;h:number},view:MaskView={x:0,y:0,w:source.width,h:source.height,W:source.width,H:source.height},heldStamp?:unknown){
  const gl=this.gl,w=view.w,h=view.h,whole=w===view.W&&h===view.H;
  /* limit：畫布左上角真正有畫面的那一塊（捏合縮放時畫布會留預留空間，外面本來就清成透明）。
     遮罩只算這一塊：每一道全畫面的 pass 都用 scissor 限在裡面，結果在這一塊裡逐像素相同。 */
  const LW=Math.max(1,Math.min(w,Math.ceil(limit?.w??w))),LH=Math.max(1,Math.min(h,Math.ceil(limit?.h??h)));
  const limited=LW<w||LH<h;if(gl.isContextLost()||w>this.maxTextureSize||h>this.maxTextureSize)throw Error('mask batch unavailable');
  if(!this.batchTextures.length)for(let i=0;i<3;i++){const t=gl.createTexture()!;this.batchTextures.push(t);gl.bindTexture(gl.TEXTURE_2D,t);for(const [k,v]of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);}
  if(this.batchWidth!==w||this.batchHeight!==h){this.batchWidth=w;this.batchHeight=h;for(const t of this.batchTextures){gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);}}
  if(this.canvas.width!==w)this.canvas.width=w;if(this.canvas.height!==h)this.canvas.height=h;
  const use=(p:WebGLProgram)=>{gl.useProgram(p);const pos=this.positions.get(p)!;gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);gl.uniform1i(this.location(p,'image'),0);};
  gl.activeTexture(gl.TEXTURE0);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,1);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,1);
  if(photos?.length){
   const sourcePixels=photos.filter((p,i)=>photos.findIndex(q=>q.key===p.key)===i).reduce((n,p)=>n+(p.source instanceof HTMLImageElement?p.source.naturalWidth*p.source.naturalHeight:p.source.width*p.source.height),0);
   if(sourcePixels>64*1024*1024)throw Error('resident photo budget exceeded');
   gl.bindFramebuffer(gl.FRAMEBUFFER,this.frame);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.batchTextures[0],0);gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);use(this.photoProgram);gl.uniform2f(this.location(this.photoProgram,'size'),w,h);
   for(const photo of photos){
    let slot=this.photoTextures.get(photo.key);
    if(!slot||slot.source!==photo.source){
     if(slot)gl.deleteTexture(slot.texture);const texture=gl.createTexture()!;gl.bindTexture(gl.TEXTURE_2D,texture);for(const [k,v]of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
     const width=photo.source instanceof HTMLImageElement?photo.source.naturalWidth:photo.source.width,height=photo.source instanceof HTMLImageElement?photo.source.naturalHeight:photo.source.height;
     if(width>this.maxTextureSize||height>this.maxTextureSize)throw Error('mask photo texture too large');
     gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,photo.source);
     // 保留完整的原始像素，靜止和手勢中都用同樣的三線性取樣範圍；縮小時不能讓照片細節產生鋸齒
     if('texStorage2D' in gl||(width&(width-1))===0&&(height&(height-1))===0){gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);}
     slot={source:photo.source,texture,width,height};backdropMaskDiagnostics.uploads++;
    }else{gl.bindTexture(gl.TEXTURE_2D,slot.texture);backdropMaskDiagnostics.reuses++;}
    this.photoTextures.delete(photo.key);this.photoTextures.set(photo.key,slot);
    const shift=(r:number[])=>[r[0]-view.x,r[1]-view.y,r[2],r[3]];
    for(const [name,value]of [['rect',shift(photo.rect)],['crop',photo.uv],['clip',shift(photo.clip)]] as const)gl.uniform4fv(this.location(this.photoProgram,name),value);
    gl.drawArrays(gl.TRIANGLES,0,6);
   }
   let pixels=[...this.photoTextures.values()].reduce((n,t)=>n+t.width*t.height,0);const keep=new Set(photos.map(p=>p.key));
   for(const [key,slot]of this.photoTextures){if(this.photoTextures.size<=9&&pixels<=64*1024*1024)break;if(keep.has(key))continue;gl.deleteTexture(slot.texture);this.photoTextures.delete(key);pixels-=slot.width*slot.height;}
  }else if(heldStamp!==undefined){
   // 底下沒變：整張留在顯示卡裡，每一格只在顯示卡內把要用的那一塊（整數位移、逐像素）複製過來
   this.holdUnder(source,heldStamp);gl.disable(gl.BLEND);gl.bindFramebuffer(gl.FRAMEBUFFER,this.frame);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.batchTextures[0],0);gl.viewport(0,0,w,h);
   use(this.pieceProgram);gl.uniform4f(this.location(this.pieceProgram,'map'),w/view.W,h/view.H,view.x/view.W,1-(view.y+h)/view.H);gl.drawArrays(gl.TRIANGLES,0,6);
  }else{gl.bindTexture(gl.TEXTURE_2D,this.batchTextures[0]);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,source);backdropMaskDiagnostics.uploads++;}
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,0);
  gl.disable(gl.BLEND);let input=this.batchTextures[0];
  for(let i=0;i<layers.length;i++){
   const layer=layers[i],at=layer.matrix,m=view.x||view.y?new DOMMatrix([at.a,at.b,at.c,at.d,at.e-view.x,at.f-view.y]):at,inv=m.inverse(),settings=layer.settings,program=this.batchProgram;
   const sigma=frostSigma(layer.kind,layer.w,layer.h,m,settings),soft=sigma>.25?this.soften(input,view,sigma,limited?{w:LW,h:LH}:undefined):null;
   if(layer.kind==='mask-mosaic')this.mosaicCells(this.batchCellProgram,program,input,m,layer.w,layer.h,settings,w,h,0,0);
   use(program);gl.viewport(0,0,w,h);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,input);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,sigma>.25?this.second:input);gl.uniform1i(this.location(program,'softened'),1);gl.activeTexture(gl.TEXTURE0);
   if(soft&&!whole)gl.uniform4f(this.location(program,'softMap'),w*soft.ax/soft.kw,h*soft.ay/soft.kh,(view.x*soft.ax-soft.kx)/soft.kw,1-((view.y+h)*soft.ay-soft.ky)/soft.kh);else gl.uniform4f(this.location(program,'softMap'),1,1,0,0);
   const f=(name:string,v:number)=>gl.uniform1f(this.location(program,name),v),v3=(name:string,a:number,b:number,c:number)=>gl.uniform3f(this.location(program,name),a,b,c);
   v3('mapX',m.a,m.c,m.e);v3('mapY',m.b,m.d,m.f);v3('invX',inv.a,inv.c,inv.e);v3('invY',inv.b,inv.d,inv.f);gl.uniform2f(this.location(program,'size'),w,h);gl.uniform2f(this.location(program,'sampleSize'),w,h);gl.uniform2f(this.location(program,'origin'),0,0);gl.uniform2f(this.location(program,'uRes'),layer.w,layer.h);
   const shape=maskGeometry(layer.kind,settings);f('circle',shape==='star'?2:shape==='circle'?1:0);const points=new Float32Array(20);for(let j=0;j<10;j++){const a=-Math.PI/2+j*Math.PI/5,r=j%2?.225:.5;points[j*2]=Math.cos(a)*r;points[j*2+1]=Math.sin(a)*r;}gl.uniform2fv(this.location(program,'starPoints[0]'),points);
   f('edgeAA',1/Math.max(1,Math.min(layer.w*Math.hypot(m.a,m.b),layer.h*Math.hypot(m.c,m.d))));f('objectOpacity',layer.opacity);f('feather',0);f('mode',layer.kind==='mask-mosaic'?0:layer.kind==='mask-bricks'?1:layer.kind==='mask-negative'?3:layer.kind==='mask-negative-mono'?6:layer.kind==='mask-monochrome'?4:layer.kind==='mask-thermal'?5:2);f('amount',layer.kind.includes('frost')||layer.kind==='mask-mosaic'||layer.kind==='mask-bricks'||layer.kind==='mask-negative'||layer.kind==='mask-negative-mono'?1:(settings.maskAmount??100)/100);
   f('fxMosaicBlocks',settings.maskCells??15);f('fxMosaicGap',0);f('fxMosaicShape',0);f('fxGlassBlocks',glassCells(settings));f('fxGlassRound',0);f('fxGlassRefract',(settings.maskRefract??100)/100);f('fxGlassBevel',0);
   const last=i===layers.length-1;gl.bindFramebuffer(gl.FRAMEBUFFER,last?null:this.frame);if(!last){const output=this.batchTextures[1+i%2];gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,output,0);input=output;}
   // 遮罩外面用便宜的精確貼圖複製，只有看得到的實體範圍需要材質著色器（包含解析的邊緣）
   if(limited){gl.enable(gl.SCISSOR_TEST);gl.scissor(0,h-LH,LW,LH);}
   use(this.batchCopyProgram);gl.drawArrays(gl.TRIANGLES,0,6);gl.disable(gl.SCISSOR_TEST);use(program);
   const full=maskPhysicalBounds(m,layer.w,layer.h,w,h,2);
   const bl=full.left,bt=full.top,br=Math.min(full.left+full.width,LW),bb=Math.min(full.top+full.height,LH);
   if(br>bl&&bb>bt){gl.enable(gl.SCISSOR_TEST);gl.scissor(bl,h-bb,br-bl,bb-bt);gl.drawArrays(gl.TRIANGLES,0,6);gl.disable(gl.SCISSOR_TEST);}
  }
  this.lastBlur='';this.activeSource=null;return this.canvas;
 }
 render(source:HTMLCanvasElement,m:DOMMatrix,w:number,h:number,kind:string,settings:MaskSettings,b:{left:number;top:number;width:number;height:number},sigma:number,sourceStamp?:unknown,sourceKey:unknown='default',view:MaskView={x:0,y:0,w:source.width,h:source.height,W:source.width,H:source.height}){
  const start=performance.now(),gl=this.gl;if(gl.isContextLost())throw Error('mask context lost');
  // 容量以小區塊增加；移動遮罩絕不重新配置它的來源
  const width=Math.ceil(b.width/64)*64,height=Math.ceil(b.height/64)*64;
  if(width>this.maxTextureSize||height>this.maxTextureSize)throw Error('mask texture too large');
  const resized=width>this.width||height>this.height;
  if(resized){this.width=Math.max(width,this.width);this.height=Math.max(height,this.height);}
  // 直接上傳已經合成好的 viewport，不經過 2D 暫存或讀回；遮罩姿態是 uniform，不配置物件大小的點陣
  if(source.width>this.maxTextureSize||source.height>this.maxTextureSize)throw Error('mask source too large');
  // 每個邏輯圖層有自己常駐的下層線條貼圖。遮罩交替出現時，
  // 不能只因為兩格之間畫了別的遮罩就重新上傳整個 viewport。這個快取有上限，不跟物件大小走
  let slot=this.sources.get(sourceKey);
  if(!slot){
   const texture=this.sources.size?gl.createTexture()!:this.input;
   gl.bindTexture(gl.TEXTURE_2D,texture);
   for(const [k,v]of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
   slot={texture,source:null,stamp:null,width:0,height:0};
  }
  this.sources.delete(sourceKey);this.sources.set(sourceKey,slot);
  this.input=slot.texture;this.lastSource=slot.source;this.lastStamp=slot.stamp;this.inputWidth=slot.width;this.inputHeight=slot.height;
  if(this.activeSource!==sourceKey)this.lastBlur='';this.activeSource=sourceKey;
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.input);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,1);
  const unchanged=sourceStamp!==undefined&&this.lastSource===source&&this.lastStamp===sourceStamp&&this.inputWidth===source.width&&this.inputHeight===source.height;
  if(!unchanged){
   if(this.inputWidth!==source.width||this.inputHeight!==source.height){this.inputWidth=source.width;this.inputHeight=source.height;gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);}
   else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,source);
   this.lastSource=source;this.lastStamp=sourceStamp;this.lastBlur='';backdropMaskDiagnostics.uploads++;
  }else backdropMaskDiagnostics.reuses++;
  Object.assign(slot,{source:this.lastSource,stamp:this.lastStamp,width:this.inputWidth,height:this.inputHeight});
  let pixels=[...this.sources.values()].reduce((n,s)=>n+s.width*s.height,0);
  for(const [key,value]of this.sources){
   if(this.sources.size<=8&&pixels<=32*1024*1024)break;
   if(key===sourceKey)continue;gl.deleteTexture(value.texture);this.sources.delete(key);pixels-=value.width*value.height;
  }
  backdropMaskDiagnostics.uploadMs=performance.now()-start;
  gl.viewport(0,0,this.width,this.height);gl.disable(gl.BLEND);
  const use=(p:WebGLProgram)=>{gl.useProgram(p);const pos=this.positions.get(p)!;gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);gl.uniform1i(this.location(p,'image'),0);};
  if(kind.includes('frost')){
   const blurKey=`${sigma}|${view.W}x${view.H}|${view.x},${view.y},${view.w}x${view.h}`;
   if(unchanged&&this.lastBlur===blurKey)return this.canvas;
   // 現有的藝術材質高斯每個 sigma 取六個樣本。只有這個刻意限制頻寬的模糊用這個頻寬取樣：
   // 原本的線條、負片、馬賽克、磚塊取樣和解析的遮罩邊緣都維持原解析度
   const {kw:bw,kh:bh}=this.soften(this.input,view,sigma);
   // 只傳模糊後的頻寬，不傳原解析度的 GPU 點陣。下面由 Canvas 用原生的解析邊緣裁切、合成這個材質
   if(this.canvas.width!==bw)this.canvas.width=bw;if(this.canvas.height!==bh)this.canvas.height=bh;
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,bw,bh);use(this.copyProgram);gl.bindTexture(gl.TEXTURE_2D,this.second);gl.drawArrays(gl.TRIANGLES,0,6);this.lastBlur=blurKey;return this.canvas;
  }
  this.lastBlur='';
  if(this.canvas.width!==this.width)this.canvas.width=this.width;if(this.canvas.height!==this.height)this.canvas.height=this.height;
  const local=new DOMMatrix([m.a,m.b,m.c,m.d,m.e-b.left,m.f-b.top]),inverse=local.inverse();
  if(kind==='mask-mosaic')this.mosaicCells(this.cellProgram,this.program,this.input,local,w,h,settings,source.width,source.height,b.left-view.x,b.top-view.y);
  gl.viewport(0,0,this.width,this.height);gl.bindFramebuffer(gl.FRAMEBUFFER,null);use(this.program);
  const f=(name:string,v:number)=>gl.uniform1f(this.location(this.program,name),v),v3=(name:string,x:number,y:number,z:number)=>gl.uniform3f(this.location(this.program,name),x,y,z);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.input);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.second);gl.uniform1i(this.location(this.program,'softened'),1);gl.activeTexture(gl.TEXTURE0);
  v3('mapX',local.a,local.c,local.e);v3('mapY',local.b,local.d,local.f);v3('invX',inverse.a,inverse.c,inverse.e);v3('invY',inverse.b,inverse.d,inverse.f);
  gl.uniform2f(this.location(this.program,'size'),this.width,this.height);gl.uniform2f(this.location(this.program,'uRes'),w,h);
  gl.uniform2f(this.location(this.program,'sampleSize'),source.width,source.height);gl.uniform2f(this.location(this.program,'origin'),b.left-view.x,b.top-view.y);gl.uniform4f(this.location(this.program,'softMap'),1,1,0,0);
  f('mode',kind==='mask-mosaic'?0:kind==='mask-bricks'?1:kind==='mask-negative'?3:kind==='mask-negative-mono'?6:kind==='mask-monochrome'?4:kind==='mask-thermal'?5:2);f('circle',0);f('feather',0);f('amount',kind==='mask-mosaic'||kind==='mask-bricks'||kind==='mask-negative'||kind==='mask-negative-mono'?1:(settings.maskAmount??maskDefaults(kind).maskAmount!)/100);
  f('edgeAA',1/Math.max(1,Math.min(w*Math.hypot(m.a,m.b),h*Math.hypot(m.c,m.d))));
  f('fxMosaicBlocks',settings.maskCells??15);f('fxMosaicGap',0);f('fxMosaicShape',0);f('fxGlassBlocks',glassCells(settings));f('fxGlassRound',0);f('fxGlassRefract',(settings.maskRefract??100)/100);f('fxGlassBevel',0);
  gl.drawArrays(gl.TRIANGLES,0,6);return this.canvas;
 }
 /**
  * 目標畫布沒了：丟掉對它的所有參照，讓它能被回收。它的貼圖格位保留，下次重新上傳就好
  */
 release(canvas:HTMLCanvasElement){
  for(const slot of this.sources.values())if(slot.source===canvas){slot.source=null;slot.stamp=null;slot.width=slot.height=0;}
  if(this.under?.source===canvas){this.gl.deleteTexture(this.under.texture);this.under=undefined;}
  if(this.lastSource===canvas){this.lastSource=null;this.lastStamp=null;this.inputWidth=this.inputHeight=0;}
  for(const [key,slot]of this.photoTextures)if(slot.source===canvas){this.gl.deleteTexture(slot.texture);this.photoTextures.delete(key);}
 }
 /** 離開拼圖：貼圖和畫布全部縮到 1×1（實機量到留著 45～137MB），編譯好的程式留著，下次第一格一樣快 */
 trim(){
  const gl=this.gl;if(gl.isContextLost())return;
  for(const slot of this.sources.values())if(slot.texture!==this.input)gl.deleteTexture(slot.texture);
  if(this.under)gl.deleteTexture(this.under.texture);
  for(const slot of this.photoTextures.values())gl.deleteTexture(slot.texture);
  for(const t of this.batchTextures)gl.deleteTexture(t);
  this.sources.clear();this.seen.clear();this.under=undefined;this.photoTextures.clear();this.batchTextures=[];this.batchWidth=this.batchHeight=0;
  gl.activeTexture(gl.TEXTURE0);
  for(const t of [this.input,this.first,this.second]){gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]));}
  this.blurWidth=this.blurHeight=this.inputWidth=this.inputHeight=this.width=this.height=0;
  this.lastSource=null;this.lastStamp=null;this.lastBlur='';this.activeSource=null;this.canvas.width=this.canvas.height=1;
 }
 dispose(){this.sources.clear();this.under=undefined;this.photoTextures.clear();retireGl(this.gl);this.canvas.width=this.canvas.height=1;this.lastSource=null;this.lastStamp=null;}
}
/* 所有目標畫布共用一組 GPU 程式。
   每張畫布各一個 WebGL context 加六個編譯好的程式的話（每個預覽圖塊、前綴快取、每個經典場景畫布），
   第一格遮罩會卡在編譯著色器，iOS 大約 16 個 context 的上限也會開始收掉照片繪製的 context。
   繪製本身跟畫進哪張畫布無關：來源用身分加戳記當鍵，輸出也是同步用掉 */
const renderers={shared:undefined as MaskGpu|null|undefined,failures:0};
const maskRenderer=()=>{
 let renderer=renderers.shared;
 if(renderer===undefined||renderer?.gl.isContextLost()){
  renderer?.dispose();renderer=null;
  try{renderer=new MaskGpu();}catch(error){renderers.failures++;backdropMaskDiagnostics.lastError=String(error);}
  // 沒有可用 WebGL 的裝置保留原解析度的 CPU 備援
  renderers.shared=renderer??(renderers.failures<3?undefined:null);
 }
 return renderer;
};
const dropRenderer=(renderer:MaskGpu|null)=>{if(renderer&&renderer.gl.isContextLost()){renderer.dispose();if(renderers.shared===renderer)renderers.shared=undefined;}};
/** 第一個遮罩加進來之前，趁閒置預熱共用程式 */
export const warmBackdropMasks=()=>{try{maskRenderer();}catch{}};
export const backdropMaskDiagnostics={gpuFrames:0,cpuFrames:0,uploads:0,reuses:0,lastError:'',renderMs:0,compositeMs:0,uploadMs:0,/** 只搬一塊的次數 */regions:0,/** 測試用：一律整張 */whole:false};
const featherSurfaces=new WeakMap<HTMLCanvasElement,HTMLCanvasElement>();
export const disposeBackdropMasks=(canvas:HTMLCanvasElement)=>{renderers.shared?.release(canvas);for(const c of regionSurfaces.values())c.width=c.height=1;const native=nativeMaskSurface.get(canvas);if(native){native.width=native.height=1;nativeMaskSurface.delete(canvas);}const f=featherSurfaces.get(canvas);if(f)f.width=f.height=1;featherSurfaces.delete(canvas);};
/** 整個拼圖工具關掉時叫：還在用的畫布下一次畫會自己重新上傳，畫面不變 */
export const trimBackdropMasks=()=>{try{renderers.shared?.trim();}catch{}for(const c of regionSurfaces.values())c.width=c.height=1;};
type MaskBounds = ReturnType<typeof maskPhysicalBounds>;
const nativeMaskSurface = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
const nativePhotoSurfaces = new WeakMap<HTMLImageElement, HTMLCanvasElement>();

/** 交給原生每一格自己算材質用的設定（ios/App/App/ABAIMixStage.swift 的 Glass）：
    材質、外形、強度、格數、磚數、折射、模糊佔短邊的比例、羽化、不透明度。位置大小由原生跟著手指算 */
export function maskPlan(kind: string, settings: MaskSettings, opacity = 1): number[] {
 const row = nativeMaskLayer({kind,w:1,h:1,matrix:new DOMMatrix(),settings,opacity},{left:0,top:0,width:1,height:1},false),shape=maskGeometry(kind,settings);
 return [row[14],shape==='star'?2:shape==='circle'?1:0,row[17],row[19],row[20],row[21],row[22],row[28],opacity];
}
function nativeMaskLayer(layer: BackdropMaskLayer, bounds: MaskBounds, batch: boolean) {
 const {kind,w,h,settings,matrix:m,opacity}=layer;
 const inv=m.inverse(),shape=maskGeometry(kind,settings);
 const physicalW=w*Math.hypot(m.a,m.b),physicalH=h*Math.hypot(m.c,m.d);
 const mode=kind==='mask-mosaic'?0:kind==='mask-bricks'?1:kind==='mask-negative'?3:kind==='mask-monochrome'?4:kind==='mask-thermal'?5:kind==='mask-negative-mono'?6:2;
 const amount=mode<=3||mode===6?1:(settings.maskAmount??100)/100;
 const sigma=mode===2?Math.min(physicalW,physicalH)*.12*(settings.maskAmount??50)/100:0;
 const cells=Math.max(1,Math.floor((settings.maskCells??15)+.5));
 return [w,h,m.a,m.c,m.e,m.b,m.d,m.f,inv.a,inv.c,inv.e,inv.b,inv.d,inv.f,mode,
  batch?(shape==='star'?2:shape==='circle'?1:0):0,1/Math.max(1,Math.min(physicalW,physicalH)),
  amount,opacity,cells,glassCells(settings),(settings.maskRefract??100)/100,sigma,
  mosaicSamples(w,cells,m),bounds.left,bounds.top,bounds.width,bounds.height,
  !batch&&kind==='mask-frost-feather'?Math.max(0,(settings.maskFeather??35)/200):0];
}

function tryNativeMasks(source: HTMLCanvasElement, layers: number[][], width: number, height: number,
 batch: boolean, photos?: BackdropPhotoLayer[], limit?: {w:number;h:number}) {
 const bridge=(globalThis as any).__ncBackdropMasks,sourceId=(source as any)._id;
 if(typeof bridge!=='function'||!sourceId||width<1||height<1||Math.max(width,height)>16384||
    width*height>16_000_000||layers.length>128||layers.some(row=>row.some(n=>!Number.isFinite(n))))return;
 try{
  const photoRows:number[][]=[];
  let photoPixels=0;
  for(const photo of photos??[]){
   let canvas=photo.source as HTMLCanvasElement;
   if(!(canvas as any)._id){
    const img=photo.source as HTMLImageElement;
    if(!(img as any)._img||!img.naturalWidth||!img.naturalHeight)return;
    photoPixels+=img.naturalWidth*img.naturalHeight;
    if(photoPixels>16_000_000)return;
    const cached=nativePhotoSurfaces.get(img);
    if(cached)canvas=cached;
    else{
     canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
     const g=canvas.getContext('2d');if(!g)return;g.drawImage(img,0,0);nativePhotoSurfaces.set(img,canvas);
    }
   }
   photoRows.push([(canvas as any)._id,...photo.rect,...photo.uv,...photo.clip]);
  }
  const output=nativeMaskSurface.get(source)??document.createElement('canvas');
  nativeMaskSurface.set(source,output);
  if(output.width!==width)output.width=width;
  if(output.height!==height)output.height=height;
  return bridge(sourceId,(output as any)._id,batch,layers,photoRows,
   Math.max(1,Math.min(width,Math.ceil(limit?.w??width))),Math.max(1,Math.min(height,Math.ceil(limit?.h??height))))?output:undefined;
 }catch{return;}
}

/** underStamp：這幾個遮罩底下的畫面有沒有變（一樣＝沒變，可以不用重搬）；會一直變的不給 */
export function drawBackdropMaskBatch(ctx:CanvasRenderingContext2D,layers:BackdropMaskLayer[],photos?:BackdropPhotoLayer[],limit?:{w:number;h:number},underStamp?:unknown){
 layers=layers.filter(layer=>layer.opacity>0);
 if(!layers.length)return;let renderer:MaskGpu|null=null;const start=performance.now();
 try{
  let output:HTMLCanvasElement|undefined,view:MaskView|null=null;
  const {width,height}=ctx.canvas;
  if(typeof (globalThis as any).__ncBackdropMasks==='function'){
   output=tryNativeMasks(ctx.canvas,layers.map(layer=>nativeMaskLayer(layer,
    maskPhysicalBounds(layer.matrix,layer.w,layer.h,width,height,2),true)),width,height,true,photos,limit);
  }
  if(!output){
   renderer=maskRenderer();
   if(!renderer)throw Error('mask batch fallback');
   view=backdropMaskDiagnostics.whole?null:maskRegion(layers,width,height);
   if(view)backdropMaskDiagnostics.regions++;
   const held=!photos?.length&&underStamp!==undefined&&!backdropMaskDiagnostics.whole&&!renderer.changing('#batch',ctx.canvas,underStamp)?underStamp:undefined;
   output=view?renderer.renderBatch(photos?.length||held!==undefined?ctx.canvas:regionOf(ctx,view),layers,photos,undefined,view,held):renderer.renderBatch(ctx.canvas,layers,photos,limit,undefined,held);
  }backdropMaskDiagnostics.gpuFrames+=layers.length;backdropMaskDiagnostics.renderMs=performance.now()-start;
  const t=performance.now();ctx.save();try{
   // 材質範圍外沒動到的廣色域像素保持原樣。聯集的輪廓全部共用同一個繞行方向，就算物件被鏡像也一樣
   ctx.beginPath();for(const layer of layers){const m=layer.matrix;ctx.setTransform(m.a,m.b,m.c,m.d,m.e,m.f);const shape=maskGeometry(layer.kind,layer.settings),reverse=m.a*m.d-m.b*m.c<0;
    if(shape==='circle'){ctx.moveTo(layer.w/2,0);ctx.ellipse(0,0,layer.w/2,layer.h/2,0,0,Math.PI*2,reverse);ctx.closePath();}
    else {const points=shape==='star'?Array.from({length:10},(_,i)=>{const a=-Math.PI/2+i*Math.PI/5,r=i%2?.45:1;return[Math.cos(a)*layer.w/2*r,Math.sin(a)*layer.h/2*r];}):[[-layer.w/2,-layer.h/2],[layer.w/2,-layer.h/2],[layer.w/2,layer.h/2],[-layer.w/2,layer.h/2]];if(reverse)points.reverse();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();}
   }ctx.setTransform(1,0,0,1,0,0);ctx.clip();ctx.globalAlpha=1;ctx.globalCompositeOperation='copy';
   if(view){const w=Math.min(view.w,Math.ceil(limit?.w??width)-view.x),h=Math.min(view.h,Math.ceil(limit?.h??height)-view.y);if(w>0&&h>0)ctx.drawImage(output,0,0,w,h,view.x,view.y,w,h);}
   else if(limit){const lw=Math.max(1,Math.min(output.width,Math.ceil(limit.w))),lh=Math.max(1,Math.min(output.height,Math.ceil(limit.h)));ctx.drawImage(output,0,0,lw,lh,0,0,lw,lh);}else ctx.drawImage(output,0,0);
  }finally{ctx.restore();}backdropMaskDiagnostics.compositeMs=performance.now()-t;
 }catch(error){
  dropRenderer(renderer);backdropMaskDiagnostics.lastError=String(error);
  for(const layer of layers){ctx.save();try{const m=layer.matrix;ctx.setTransform(m.a,m.b,m.c,m.d,m.e,m.f);ctx.globalAlpha=layer.opacity;drawBackdropMask(ctx,layer.kind,layer.w,layer.h,layer.settings);}finally{ctx.restore();}}
 }
}
function fallbackMask(source:HTMLCanvasElement,m:DOMMatrix,w:number,h:number,kind:string,settings:MaskSettings,b:{left:number;top:number;width:number;height:number},sigma:number){
 const canvas=document.createElement('canvas');canvas.width=b.width;canvas.height=b.height;const g=canvas.getContext('2d',{willReadFrequently:true})!;
 g.drawImage(source,b.left,b.top,b.width,b.height,0,0,b.width,b.height);const data=g.getImageData(0,0,b.width,b.height),original=data.data.slice();
 const softened=kind.includes('frost')&&sigma>.25?blurRGBA(original,b.width,b.height,sigma):original;
 const inv=m.inverse(),circle=false,amount=kind==='mask-mosaic'||kind==='mask-bricks'||kind==='mask-negative'||kind==='mask-negative-mono'?1:Math.max(0,Math.min(100,settings.maskAmount??maskDefaults(kind).maskAmount!))/100;
 const feather=kind==='mask-frost-feather'?(settings.maskFeather??35)/200:0,aa=1/Math.max(1,Math.min(w*Math.hypot(m.a,m.b),h*Math.hypot(m.c,m.d)));
 const cells=kind==='mask-bricks'?glassCells(settings):Math.max(1,settings.maskCells??15),gy=kind==='mask-bricks'?Math.max(1,Math.floor(cells*h/w+.001)):Math.max(.001,cells*h/w);
 for(let y=0;y<b.height;y++)for(let x=0;x<b.width;x++){
  const screenX=x+b.left+.5,screenY=y+b.top+.5,u=(inv.a*screenX+inv.c*screenY+inv.e)/w+.5,v=(inv.b*screenX+inv.d*screenY+inv.f)/h+.5;
  const distance=circle?Math.hypot(u-.5,v-.5):Math.max(Math.abs(u-.5),Math.abs(v-.5));let t=Math.max(0,Math.min(1,(.5-distance)/Math.max(aa,feather)));const alpha=t*t*(3-2*t),i=(y*b.width+x)*4;
  let sample=i;
  if(kind==='mask-mosaic'||kind==='mask-bricks'){
   let a=u,c=v;if(kind==='mask-mosaic'){a=(Math.floor(u*cells)+.5)/cells;c=(Math.floor(v*gy)+.5)/gy;}else{const k=(settings.maskRefract??100)/100*(1-1/GLASS_MAGNIFY);a=Math.max(0,Math.min(1,u-((u*cells)%1-.5)*k/cells));c=Math.max(0,Math.min(1,v-((v*gy)%1-.5)*k/gy));}
   const lx=(a-.5)*w,ly=(c-.5)*h,sx=Math.max(0,Math.min(b.width-1,Math.round(m.a*lx+m.c*ly+m.e-b.left-.5))),sy=Math.max(0,Math.min(b.height-1,Math.round(m.b*lx+m.d*ly+m.f-b.top-.5)));sample=(sy*b.width+sx)*4;
  }
  const l=(original[i]*.2126+original[i+1]*.7152+original[i+2]*.0722),heat=kind==='mask-thermal'?thermalRGB(l/255):null;
  for(let ch=0;ch<3;ch++){const value=kind.includes('frost')?softened[i+ch]:kind==='mask-negative'?255-original[i+ch]:kind==='mask-negative-mono'?255-l:kind==='mask-monochrome'?l:heat?heat[ch]:original[sample+ch];data.data[i+ch]=original[i+ch]+(value-original[i+ch])*(kind.includes('frost')?1:amount);}
  data.data[i+3]=original[i+3]*alpha;
 }g.putImageData(data,0,0);return canvas;
}
/** ctx 是物件本地座標；source 跟 ctx.canvas 共用實體 viewport 座標 */
export function drawBackdropMask(ctx:CanvasRenderingContext2D,kind:string,w:number,h:number,settings:MaskSettings={},source=ctx.canvas,sourceStamp?:unknown,sourceKey?:unknown){
 if(w<=0||h<=0)return;const m=ctx.getTransform();if(![m.a,m.b,m.c,m.d,m.e,m.f].every(Number.isFinite)||Math.abs(m.a*m.d-m.b*m.c)<1e-8)return;
 const sigma=frostSigma(kind,w,h,m,settings);
 const b=maskPhysicalBounds(m,w,h,source.width,source.height,Math.max(sigma*3,kind==='mask-mosaic'||kind==='mask-bricks'?Math.max(w*Math.hypot(m.a,m.b),h*Math.hypot(m.c,m.d))*.1:0)+2);if(!b.width||!b.height)return;
 let renderer:MaskGpu|null=null,output:HTMLCanvasElement,native=false,view:MaskView|null=null;const renderStart=performance.now();
 try{
  let result:HTMLCanvasElement|undefined;
  if(typeof (globalThis as any).__ncBackdropMasks==='function'){
   const frost=kind.includes('frost'),bandwidth=blurBandwidth(sigma);
   const downsampled=frost&&!(kind==='mask-frost-feather'&&(settings.maskFeather??35)>0);
   result=tryNativeMasks(source,[nativeMaskLayer({kind,w,h,matrix:m,settings,opacity:1},b,false)],
    downsampled?Math.max(1,Math.ceil(source.width*bandwidth)):b.width,
    downsampled?Math.max(1,Math.ceil(source.height*bandwidth)):b.height,false);
  }
  native=!!result;
  if(!result)renderer=maskRenderer();
  if(renderer&&source===ctx.canvas&&!backdropMaskDiagnostics.whole&&renderer.changing(sourceKey,source,sourceStamp))view=maskRegion([{kind,w,h,settings,matrix:m}],source.width,source.height);
  if(view)backdropMaskDiagnostics.regions++;
  output=result??(renderer?view?renderer.render(regionOf(ctx,view),m,w,h,kind,settings,b,sigma,undefined,'#region',view):renderer.render(source,m,w,h,kind,settings,b,sigma,sourceStamp,sourceKey):fallbackMask(source,m,w,h,kind,settings,b,sigma));
  if(renderer||native)backdropMaskDiagnostics.gpuFrames++;else backdropMaskDiagnostics.cpuFrames++;
 }catch(error){dropRenderer(renderer);renderer=null;backdropMaskDiagnostics.lastError=String(error);backdropMaskDiagnostics.cpuFrames++;console.warn('遮罩 GPU 改用安全備援',error);output=fallbackMask(source,m,w,h,kind,settings,b,sigma);}
 backdropMaskDiagnostics.renderMs=performance.now()-renderStart;const compositeStart=performance.now();ctx.save();try{
  // 形狀交給原生的解析裁切，不是低解析度的模糊點陣
  clipMask(ctx,w,h,maskGeometry(kind,settings));
  if((renderer||native)&&kind.includes('frost')&&!(native&&kind==='mask-frost-feather'&&(settings.maskFeather??35)>0)){
   const k=view&&renderer?renderer.soft:{kx:0,ky:0,ax:output.width/source.width,ay:output.height/source.height},sx=b.left*k.ax-k.kx,sy=b.top*k.ay-k.ky,sw=b.width*k.ax,sh=b.height*k.ay;
   if(kind==='mask-frost-feather'&&(settings.maskFeather??35)>0){
    const surface=featherSurfaces.get(ctx.canvas)??document.createElement('canvas');featherSurfaces.set(ctx.canvas,surface);
    if(surface.width!==b.width)surface.width=b.width;if(surface.height!==b.height)surface.height=b.height;
    const g=surface.getContext('2d')!;g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,b.width,b.height);g.drawImage(output,sx,sy,sw,sh,0,0,b.width,b.height);
    g.save();g.globalCompositeOperation='destination-in';g.setTransform(m.a,m.b,m.c,m.d,m.e-b.left,m.f-b.top);g.scale(w,h);
    const gradient=g.createRadialGradient(0,0,Math.max(0,.5-(settings.maskFeather??35)/200),0,0,.5);gradient.addColorStop(0,'#fff');gradient.addColorStop(1,'#fff0');g.fillStyle=gradient;g.fillRect(-.5,-.5,1,1);g.restore();
    ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(surface,b.left,b.top);
   }else{ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(output,sx,sy,sw,sh,b.left,b.top,b.width,b.height);}
  }else{ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(output,0,0,b.width,b.height,b.left,b.top,b.width,b.height);}
 }finally{ctx.restore();backdropMaskDiagnostics.compositeMs=performance.now()-compositeStart;}
}

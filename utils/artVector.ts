import {paintColorGlyphs,releaseColorGlyphs} from './artGlyphGpu.ts';
import {artCharacters,needsCellFitting,fitArtGlyph} from './artCharacters.ts';
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
// DOM 裡保留解析的路徑和字型外框，絕不用放大的點陣
export class SVGContext{
 declare target:Element|null;declare cursor:number;declare parts:string[];declare path:string;declare stack:Partial<SVGContext>[];
 declare globalAlpha:number;declare strokeStyle:string;declare fillStyle:string;declare lineWidth:number;declare font:string;
 declare textAlign:string;declare textBaseline:string;declare dash:number[];
 constructor(target:Element|null=null){this.target=target;this.cursor=0;this.parts=[];this.path='';this.stack=[];this.globalAlpha=1;this.strokeStyle=this.fillStyle='white';this.lineWidth=1;this.font='12px monospace';this.textAlign='left';this.textBaseline='alphabetic';this.dash=[];}
 dom(tag:string,attrs:Record<string,unknown>,text?:string){if(!this.target)return false;let node=this.target.children[this.cursor++];if(node?.localName!==tag){const next=document.createElementNS('http://www.w3.org/2000/svg',tag);if(node)this.target.replaceChild(next,node);else this.target.appendChild(next);node=next;}for(const [name,value] of Object.entries(attrs)){const v=String(value);if(node.getAttribute(name)!==v)node.setAttribute(name,v);}if(text!==undefined&&node.textContent!==text)node.textContent=text;return true;}
 flush(){if(this.target)while(this.target.children.length>this.cursor)this.target.lastElementChild.remove();}
 save(){this.stack.push({globalAlpha:this.globalAlpha,strokeStyle:this.strokeStyle,fillStyle:this.fillStyle,lineWidth:this.lineWidth,font:this.font,textAlign:this.textAlign,textBaseline:this.textBaseline,dash:this.dash});}
 restore(){Object.assign(this,this.stack.pop());}beginPath(){this.path='';}moveTo(x,y){this.path+=`M${x} ${y}`;}lineTo(x,y){this.path+=`L${x} ${y}`;}closePath(){this.path+='Z';}
 arc(x,y,r,start=0,end=Math.PI*2,anticlockwise=false){if(Math.abs(end-start)>=Math.PI*2){this.path+=`M${x+r} ${y}a${r} ${r} 0 1 0 ${-2*r} 0a${r} ${r} 0 1 0 ${2*r} 0`;return;}const delta=anticlockwise?(start-end+Math.PI*2)%(Math.PI*2):(end-start+Math.PI*2)%(Math.PI*2);this.path+=`M${x+Math.cos(start)*r} ${y+Math.sin(start)*r}A${r} ${r} 0 ${delta>Math.PI?1:0} ${anticlockwise?0:1} ${x+Math.cos(end)*r} ${y+Math.sin(end)*r}`;}
 rect(x,y,w,h){this.path+=`M${x} ${y}h${w}v${h}h${-w}Z`;}
 stroke(){if(this.dom('path',{d:this.path,fill:'none',stroke:this.strokeStyle,'stroke-width':this.lineWidth,opacity:this.globalAlpha,'stroke-linejoin':'round','stroke-linecap':'round','stroke-dasharray':this.dash.join(' ')}))return;this.parts.push(`<path d="${this.path}" fill="none" stroke="${escape(this.strokeStyle)}" stroke-width="${this.lineWidth}" opacity="${this.globalAlpha}" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="${this.dash.join(' ')}"/>`);}
 fill(){if(this.dom('path',{d:this.path,fill:this.fillStyle,opacity:this.globalAlpha,stroke:'none'}))return;this.parts.push(`<path d="${this.path}" fill="${escape(this.fillStyle)}" opacity="${this.globalAlpha}"/>`);}
 strokeRect(x,y,w,h){this.beginPath();this.rect(x,y,w,h);this.stroke();}setLineDash(v){this.dash=v;}
 measureText(t){return{width:t.length*parseFloat(this.font)*.6};}
 fillText(t,x,y){const anchor=this.textAlign==='right'?'end':this.textAlign==='center'?'middle':'start',baseline=this.textBaseline==='top'?'hanging':this.textBaseline==='bottom'?'text-after-edge':'alphabetic';if(this.dom('text',{x,y,fill:this.fillStyle,opacity:this.globalAlpha,'font-family':'monospace','font-size':parseFloat(this.font),'text-anchor':anchor,'dominant-baseline':baseline},String(t)))return;this.parts.push(`<text x="${x}" y="${y}" fill="${escape(this.fillStyle)}" opacity="${this.globalAlpha}" font-family="monospace" font-size="${parseFloat(this.font)}" text-anchor="${anchor}" dominant-baseline="${baseline}">${escape(t)}</text>`);}
 fillRect(){}drawImage(){}clip(){}
}
let sampled=null;
/* 「主體」（metric 4）：iOS 原生選出來的主體，跟著照片走。留長邊 720、去背好的小圖（最密 180 欄，一格還有 4 個點），約 1.5MB。
   去背後再縮成格子，邊緣那幾格才只算主體自己的顏色，不會混到背景變成零星的亮字 */
let subject:{source:unknown,canvas:HTMLCanvasElement}|null=null;
export const hasArtSubject=source=>subject?.source===source;
export function setArtSubject(source,mask:CanvasImageSource&{width:number;height:number}){
 if(subject)subject.canvas.width=subject.canvas.height=0;
 const k=Math.min(1,720/Math.max(mask.width,mask.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(mask.width*k));canvas.height=Math.max(1,Math.round(mask.height*k));
 const g=canvas.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(mask,0,0,canvas.width,canvas.height);
 const px=g.getImageData(0,0,canvas.width,canvas.height);for(let i=0;i<px.data.length;i+=4)px.data[i+3]=px.data[i];
 g.putImageData(px,0,0);g.globalCompositeOperation='source-in';g.drawImage(source,0,0,canvas.width,canvas.height);
 subject={source,canvas};if(sampled)sampled.subject=null;
}
/** 縮成格子：主體佔一半以上的格子留著（不透明、只有主體的顏色），其他全透明 */
function subjectCells(source,cols,rows){
 if(subject?.source!==source)return null;
 const c=document.createElement('canvas');c.width=cols;c.height=rows;const g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(subject.canvas,0,0,cols,rows);
 const px=g.getImageData(0,0,cols,rows);for(let i=3;i<px.data.length;i+=4)px.data[i]=px.data[i]>=128?255:0;
 g.putImageData(px,0,0);return{data:px.data,canvas:c};
}
let samplingSource=null;
/** 離開藝術效果時放掉：取樣用的原解析度複本（一張跟原圖一樣大的畫布，1200 萬像素約 48MB）和小取樣圖。
 *  以前是全域快取，離開工具後一直留著，到下次再進來換照片才換掉 */
export function releaseArtSampling(){
 // 取樣工作同步完成；工具卸載後立即歸還畫布像素，避免等待 WebKit 回收。
 if(samplingSource?.canvas)samplingSource.canvas.width=samplingSource.canvas.height=0;
 if(sampled?.canvas)sampled.canvas.width=sampled.canvas.height=0;
 if(subject)subject.canvas.width=subject.canvas.height=0;
 samplingSource=null;sampled=null;subject=null;
}
function sourceForSampling(source){
 if(samplingSource?.source===source)return samplingSource.canvas;
 // 原解析度的照片只放進 CPU 可讀的畫布一次，改密度時不必每次讀回前都重新解碼、傳輸同一張圖。
 // 這是完全一樣的來源複本，不是較低解析度的互動預覽
 const canvas=document.createElement('canvas');canvas.width=source.width;canvas.height=source.height;
 const g=canvas.getContext('2d',{willReadFrequently:true});g.drawImage(source,0,0);g.getImageData(0,0,1,1);
 samplingSource={source,canvas};return canvas;
}
export function asciiLayout(source,o){
 const w=source.width,h=source.height,cols=Math.round(o.columns),rows=Math.max(1,Math.round(cols*h/w*.6)),key=`${cols}:${rows}`;
 if(sampled?.source!==source||sampled.key!==key){const c=document.createElement('canvas');c.width=cols;c.height=rows;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(sourceForSampling(source),0,0,cols,rows);sampled={source,key,data:g.getImageData(0,0,cols,rows).data,canvas:c,colors:null};}
 /* 主體：主體範圍內依明暗選字，範圍 100% 時整個主體（連黑的地方）都有字；還沒選好就先不畫字 */
 if(o.metric===4)sampled.subject??=subjectCells(source,cols,rows);
 const cut=o.metric===4?sampled.subject:null,d=(cut??sampled).data,chars=artCharacters(o.characters);if(!chars.length)chars.push('@');
 const cw=w/cols,ch=h/rows,lum=i=>(d[i]*.2126+d[i+1]*.7152+d[i+2]*.0722)/255;const lines=Array.from({length:rows},()=>({text:'',cells:[]}));
 for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){const i=(y*cols+x)*4;let v=lum(i);
 if(o.metric===4)v=cut?.data[i+3]?.01+.99*v:-1;else if(o.metric===3)v=1-v;else if(o.metric===2)v=(Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2]))/255;
 else if(o.metric===1){const a=lum((y*cols+Math.max(0,x-1))*4),b=lum((y*cols+Math.min(cols-1,x+1))*4),a2=lum((Math.max(0,y-1)*cols+x)*4),b2=lum((Math.min(rows-1,y+1)*cols+x)*4);v=Math.min(1,Math.hypot(a-b,a2-b2)*4);}
 v=Math.max(0,Math.min(1,(v-o.low/100)/Math.max(.001,1-o.low/100)));const char=v<.001?' ':chars[Math.min(chars.length-1,Math.floor(v*chars.length))];lines[y].text+=char;lines[y].cells.push(char);
 }
 return{w,h,cols,rows,cw,ch,lines,chars,cellFit:needsCellFitting(chars),colors:(cut??sampled).canvas,data:d};
}
let inkLayout;
/** 直接用目前的螢幕像素密度畫字；預覽跟存檔（paintAsciiExport）都走這一支 */
export function paintAsciiViewport(target,mask,source,o,rect,viewport,dpr,colored){
 // 直接用目前的螢幕像素密度點陣化字型外框，絕不放大圖片大小的字形點陣。暫存是看得到的 viewport，
 // 不是巨大的離屏照片；每個縮放畫格都保持銳利
 const key=JSON.stringify([o.columns,o.characters,o.metric,o.low,o.metric===4&&hasArtSubject(source)]);
 if(inkLayout?.source!==source||inkLayout.key!==key)inkLayout={source,key,layout:asciiLayout(source,o)};
 const {cw,ch,lines,colors,w,h,cols,chars,cellFit}=inkLayout.layout;
 const width=Math.round(viewport.width*dpr),height=Math.round(viewport.height*dpr);
 if((o.color||cellFit)&&colored&&paintColorGlyphs(colored,inkLayout.layout,o,rect,viewport,dpr)){colored.style.display='block';target.style.display='none';return;}
 for(const c of [target,mask])if(c.width!==width||c.height!==height){c.width=width;c.height=height;}
 const g=mask.getContext('2d'),ctx=target.getContext('2d');g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,width,height);ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,width,height);
 const sx=rect.width/w*dpr,sy=rect.height/h*dpr,x=(rect.left-viewport.left)*dpr,y=(rect.top-viewport.top)*dpr;
 g.save();g.translate(x,y);g.scale(sx,sy);g.font=`${cw*1.3}px monospace`;g.textBaseline='middle';g.fillStyle='#fff';
 const advance=g.measureText('M').width,spaced='letterSpacing' in g;if(spaced)g.letterSpacing=`${cw-advance}px`;
 const first=Math.max(0,Math.floor(-y/(sy*ch))-1),last=Math.min(lines.length,Math.ceil((height-y)/(sy*ch))+1);
 // 看得到的字不多（放很大、密度低）就一個一個放在自己的格子上，跟顯示卡那條路同一個位置；整排畫會有不到一個像素的累積誤差
 const left=Math.max(0,Math.floor(-x/(sx*cw))-2),right=Math.min(cols,Math.ceil((width-x)/(sx*cw))+2),single=(last-first)*(right-left)<=600;
 if(cellFit){if(spaced)g.letterSpacing='0px';const metrics=new Map<string,ReturnType<typeof fitArtGlyph>>(chars.map(c=>[c,fitArtGlyph(g,c,cw*1.3,cw*.82,ch*.82)]));for(let row=first;row<last;row++)for(let col=left;col<right;col++){const char=lines[row].cells[col],m=metrics.get(char);if(!m||!char.trim())continue;g.font=`${m.font}px monospace`;g.fillText(char,(col+.5)*cw+m.x,(row+.5)*ch+m.y);}}
 else if(single){if(spaced)g.letterSpacing='0px';for(let row=first;row<last;row++)for(let col=left;col<right;col++){const char=lines[row].cells[col];if(char.trim())g.fillText(char,(col+.11)*cw,(row+.5)*ch);}}
 else for(let row=first;row<last;row++){if(!lines[row].text.trim())continue;if(spaced)g.fillText(lines[row].text,cw*.11,(row+.5)*ch);else{g.textAlign='center';for(const [col,char] of lines[row].cells.entries())if(char.trim())g.fillText(char,(col+.5)*cw,(row+.5)*ch);}}
 g.restore();
 ctx.save();if(o.glow){ctx.shadowColor='#fff';ctx.shadowBlur=cw*sx*.32;}ctx.drawImage(mask,0,0);ctx.restore();
 if(o.color){
  if(colored)colored.style.display='none';target.style.display='block';ctx.save();ctx.globalCompositeOperation='source-in';ctx.imageSmoothingEnabled=false;ctx.drawImage(colors,x,y,rect.width*dpr,rect.height*dpr);ctx.restore();
 }else{if(colored)colored.style.display='none';target.style.display='block';}
}
/** 存檔：跟預覽同一支畫法，只是畫到成品的大小，字的位置、粗細、光暈才會一樣（12/25）。
 *  以前存檔另外用向量檔請系統畫一次字，基線和粗細都跟預覽不同（電腦上逐點差平均 18）。
 *  一段一段畫（上下多畫一點給跨過邊界的字和光暈），大圖不必另外開兩三張整張大小的畫布 */
export function paintAsciiExport(ctx,width,height,source,o){
 const make=()=>document.createElement('canvas'),ink=make(),mask=make(),colored=make(),band=768;
 const margin=Math.ceil(width/Math.round(o.columns)*1.3*1.6)+8;
 try{
  for(let top=0;top<height;top+=band){
   const h=Math.min(band,height-top);
   paintAsciiViewport(ink,mask,source,o,{left:0,top:0,width,height},{left:0,top:top-margin,width,height:band+margin*2},1,colored);
   ctx.drawImage(colored.style.display==='block'?colored:ink,0,margin,width,h,0,top,width,h);
  }
 }finally{releaseColorGlyphs(colored);for(const c of [ink,mask,colored])c.width=c.height=0;}
}

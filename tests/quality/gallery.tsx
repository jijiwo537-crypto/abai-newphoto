// 用 Vite 載入此測試入口，僅在隔離的測試瀏覽器內使用。
import React from 'react';
import {createRoot} from 'react-dom/client';
import '../../styles.css';
import {GridLayoutTool} from '../../components/GridLayoutTool';
import {TEMPLATE_MAP} from '../../utils/layoutTemplates';
const templates=Object.entries(TEMPLATE_MAP).flatMap(([n,list])=>list.map((t,i)=>({n:+n,i,name:t.name})));
const root=createRoot(document.getElementById('root')!);
const photos=['#e3533d','#207ec3','#f1ba40','#438c61','#9767ce','#38c0be','#ce438a','#484779','#9dc34c','#734a32'].map((color,i)=>{
  const c=document.createElement('canvas'); c.width=i%2?720:960;c.height=i%2?960:720;
  const g=c.getContext('2d')!,fill=g.createLinearGradient(0,0,c.width,c.height);
  fill.addColorStop(0,color);fill.addColorStop(1,'#1e202a');g.fillStyle=fill;g.fillRect(0,0,c.width,c.height);
  g.fillStyle=color;g.beginPath();g.arc(c.width/2,c.height/2,145,0,Math.PI*2);g.fill();
  g.textAlign='center';g.font='bold 185px sans-serif';g.fillStyle='white';g.fillText(String(i+1),c.width/2,c.height/2+64);
  g.fillRect(0,c.height*.18,c.width,6);g.fillRect(c.width*.12,0,7,c.height);
  return {url:c.toDataURL(),id:'cell'+i,naturalWidth:c.width,naturalHeight:c.height,zoom:1,rotation:0,offsetX:0,offsetY:0};
});
let seq=0;
function makeLayout(k:number,seamless:boolean){
 const t=templates[k];
 if (photos.length<t.n) throw new Error('Insufficient fixture photos');
 const layout={id:'layout'+k,images:photos.slice(0,t.n),templateIndex:t.i,gap:seamless?0:5,radius:seamless?0:9,t:{x:0,y:0,scale:1},z:0,seamless,seamlessAmount:45};
 return layout;
}
Object.assign(window,{templates,show(k:number,ratio:string,seamless=false,count=1){
 const pages=Array.from({length:count},(_,i)=>{
  const index=(k+i)%templates.length, layout=makeLayout(index,seamless);
  layout.images=layout.images.map(c=>({...c,id:i+'-'+c.id}));
  return {id:'test'+index,bgColor:'#e5e0d4',layouts:[layout]};
 });
 const floatingImages=Array.from({length:count-1},(_,i)=>({
  id:'bridge'+i,src:photos[8+i].url,x:320*(i+1)-70,y:70+i*185,width:140,height:105,
  scale:1,rotation:i?-17:13,opacity:100,z:10+i,
 }));
 const state={coordinateVersion:2,pageWidth:count>1?320:undefined,selectedRatio:ratio,isLandscape:false,floatingImages,pages};
 root.render(<GridLayoutTool key={++seq} initialState={state} onHome={()=>{}}/>);
}});

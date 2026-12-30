import React from 'react';import {createRoot} from 'react-dom/client';import '../styles.css';
import {CollageTool} from '../components/CollageTool';import {GridLayoutTool} from '../components/GridLayoutTool';import {maskDefaults} from '../utils/backdropMasks';import {installSliderTouch} from '../utils/sliderTouch';installSliderTouch();
const canvas=document.createElement('canvas');canvas.width=900;canvas.height=1200;const g=canvas.getContext('2d')!;
for(let y=0;y<1200;y+=30)for(let x=0;x<900;x+=30){g.fillStyle=(x/30+y/30)%2?'#d99caf':'#1a7b88';g.fillRect(x,y,30,30);}g.fillStyle='#fff';g.font='bold 90px sans-serif';g.fillText('ABAI',280,300);
const src=canvas.toDataURL(),file=new File([await new Promise<Blob>(r=>canvas.toBlob(b=>r(b!)))],'mask-qa.png',{type:'image/png'});
const params=new URLSearchParams(location.search),classic=params.has('classic'),kind=params.get('mask')||'mask-negative';
const huge=params.has('huge')?(Number(params.get('huge'))||30):1;
const layers=params.has('many')?['mask-mosaic','mask-bricks','mask-frost','mask-negative','mask-monochrome'].map((kind,i)=>({id:`lower-mask-${i}`,type:'shape',kind,filled:true,x:50+i*90,y:50+i*90,w:450,h:650,rot:0,opacity:100,...maskDefaults(kind)})):[];
const LUT_LIST = [
  { id: 'none', name: '原始', url: '' },
  { id: 'f1', name: 'F1', url: './luts/f1.webp?v=2' },
  { id: 'f2', name: 'F2', url: './luts/f2.webp?v=2' },
  { id: 'f3', name: 'F3', url: './luts/f3.webp?v=2' },
  { id: 'f4', name: 'F4', url: './luts/f4.webp?v=2' },
  { id: 'f5', name: 'F5', url: './luts/f5.webp?v=2' },
  { id: 'f6', name: 'F6', url: './luts/f6.webp?v=2' },
  { id: 'f7', name: 'F7', url: './luts/f7.webp?v=2' },
  { id: 'f8', name: 'F8', url: './luts/f8.webp?v=2' },
  { id: 'f9', name: 'F9', url: './luts/f9.webp?v=2' },
  { id: 'f10', name: 'F10', url: './luts/f10.webp?v=2' },
  { id: 'f11', name: 'F11', url: './luts/f11.webp?v=2' },
  { id: 'f12', name: 'F12', url: './luts/f12.webp?v=2' },
  { id: 'f13', name: 'F13', url: './luts/f13.webp?v=2' },
  { id: 'f14', name: 'F14', url: './luts/f14.webp?v=2' },
  { id: 'f15', name: 'F15', url: './luts/f15.webp?v=2' },
  { id: 'f16', name: 'F16', url: './luts/f16.webp?v=2' },
  { id: 'f17', name: 'F17', url: './luts/f17.webp?v=2' },
  /* F18 已刪除：內部編號與檔案不動（舊作品才不會套錯），只有名字往前一號 */
  { id: 'f19', name: 'F18', url: './luts/f19.webp?v=2' },
  { id: 'f20', name: 'F19', url: './luts/f20.webp?v=2' },
  { id: 'f21', name: 'F20', url: './luts/f21.webp?v=2' },
  { id: 'f22', name: 'F21', url: './luts/f22.webp?v=2' },
  { id: 'f23', name: 'F22', url: './luts/f23.webp?v=2' },
];
createRoot(document.getElementById('root')!).render(classic?<GridLayoutTool lutList={LUT_LIST} onHome={()=>{}} initialState={{coordinateVersion:2,pageWidth:300,selectedRatio:'3:4',pages:[{id:'qa-page-1',bgColor:'#18252f',layouts:[]},{id:'qa-page-2',bgColor:'#18252f',layouts:[]}],floatingImages:[{id:'qa-photo',src,x:0,y:0,width:300,height:400,scale:1,rotation:0,opacity:100},{id:'qa-mask',src:'',x:150-70*huge,y:180-90*huge,width:140*huge,height:180*huge,scale:1,rotation:0,opacity:100,shape:kind,shapeFilled:true,...maskDefaults(kind)}]}}/>:<CollageTool onHome={()=>{}} onImportNew={()=>{}} initialFile={file} initialState={{layout:params.has('side')?'mask-right':'image-full',canvasRatio:'3:4',holeCount:0,objects:[...layers,{id:'qa-mask',type:'shape',kind,filled:true,x:425-175*huge,y:550-200*huge,w:350*huge,h:400*huge,rot:0,opacity:100,...maskDefaults(kind)}]}}/>);
if(params.has('interactionAudit'))void import('./backdrop-mask-interaction-audit');
if(params.has('gestureCost'))void import('./creative-gesture-cost-audit');

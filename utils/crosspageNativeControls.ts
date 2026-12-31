import { useEffect, useState, useRef } from 'react';
import { nativePlugin } from './nativeBridge';
import { isNative } from './native';
import type {NativeButtonMenuItem} from './nativeGlass';
import {previewRect} from './crosspageGlass';
import {sheetMoving} from './sheetMove';
import {CROSS_SHEET_CURVE,CROSS_SHEET_MS} from './crosspageSheetMotion';
type Frame={id:string;x:number;y:number;w:number;h:number;hidden:boolean;opacity:number};
type ClipRect={x:number;y:number;w:number;h:number};
type PageGlass={
  show(o:{group:string;items:unknown[];animate:boolean;clip?:ClipRect;scroller?:ClipRect&{left:number}}):Promise<{system?:boolean}|void>;
  hide(o:{group:string;animate:boolean}):Promise<void>;
  reposition(o:{group:string;frames:Frame[];clip?:ClipRect;scroller?:ClipRect&{left:number};slide?:{from:Record<string,[number,number]>;duration:number;curve:readonly number[];/** 頁面這次會縮放：原生要等到看見頁面的動畫才跟著走 */page?:boolean}}):Promise<{system?:boolean}|void>;
  addListener(ev:'tap', cb:(d:{group:string;id:string})=>void):Promise<{remove:()=>void}>;
  addListener(ev:'pageDrag', cb:(d:{group:string;id:string;phase:string;x:number})=>void):Promise<{remove:()=>void}>;
};
let serial=0;
let followNow:(()=>void)|null=null;
/** 欄位升降時頁面每一格都在縮放：頁面寫好這一格的位置後馬上叫這支，原生按鈕的位置同一格就送出去，不等下一格、也不等上一次送完
    （12/30 使用者：展開欄位時右邊的加號跟頁面不同步、會抖。以前晚 1～3 格） */
export const followPageControls=()=>followNow?.();
let slideNow:((from:Map<string,[number,number]>,page:boolean)=>void)|null=null,refreshNow:(()=>void)|null=null;
/** 按鈕現在在畫面上的中心 */
export const controlCentres=(root:HTMLElement|null)=>new Map(Array.from(root?.querySelectorAll<HTMLElement>('[data-cross-native-page]')??[]).map(el=>{const r=el.getBoundingClientRect();return [el.dataset.crossNativePage!,[r.left+r.width/2,r.top+r.height/2] as [number,number]] as const;}));
/** 頁面已經擺在終點：原生按鈕也擺到終點，再由系統用同一條曲線從剛剛的位置滑過去 */
export const slidePageControls=(from:Map<string,[number,number]>,page:boolean)=>slideNow?.(from,page);
export const refreshPageControls=()=>refreshNow?.();
// Preserve the actual anchor, including negative/offscreen coordinates.
/** 頁面下方那兩顆的大小：明顯比右邊的加號（40）小；手指按得到的範圍由原生補到 44 */
export const PAGE_BUTTON = 28;
export const PLUS_BUTTON = 40;
export function crosspageCircleFrame(id:string,r:{left:number;top:number;right:number;bottom:number;width:number;height:number},visible=true,opacity=1):Frame{
  const d=id==='plus'?PLUS_BUTTON:PAGE_BUTTON;
  return {id,x:(r.left+r.right-d)/2,y:(r.top+r.bottom-d)/2,w:d,h:d,hidden:r.width<2||r.height<2||!visible,opacity};
}
/** UIKit owns the actual controls; the HTML anchors are permanently invisible on a native device
 * (incl. initial mount and exits). Only expose the web fallback after native bridge failure. */
export function useCrosspageNativeControls(active:boolean, root:React.RefObject<HTMLDivElement|null>, menuFor:(id:string)=>NativeButtonMenuItem[], onMenu:(id:string)=>void, version:string, pageButtonsVisible:boolean, plusVisible:boolean, heldPageID:string|null, onDrag:(id:string,phase:string,x:number)=>void) {
  const [nativeOwner,setNativeOwner]=useState(()=>isNative());
  const enabled=useRef(active);enabled.current=active;
  const menuRef=useRef(menuFor);menuRef.current=menuFor;
  const actionRef=useRef(onMenu);actionRef.current=onMenu;
  const dragRef=useRef(onDrag);dragRef.current=onDrag;
  const refresh=useRef<()=>void>(()=>{});
  const visibility=useRef(pageButtonsVisible);visibility.current=pageButtonsVisible;
  const plusVisibility=useRef(plusVisible);plusVisibility.current=plusVisible;
  const held=useRef(heldPageID);held.current=heldPageID;
  useEffect(()=>{refresh.current();},[version,pageButtonsVisible,plusVisible,heldPageID]);
  useEffect(()=>{
    if(!active||!isNative())return;
    let live=true, raf=0,pending=false, signature='',keys='', initialized=false;
    let sent=new Map<string,string>(),dragging='',follows=false;
    let priorVisible=visibility.current,lastClip:ClipRect|undefined,holdClipUntil=0,clipTimer:number|undefined;
    let plugin:PageGlass|null=null,sub:{remove:()=>void}|undefined, dragSub:{remove:()=>void}|undefined, observer:MutationObserver|undefined,resize:ResizeObserver|undefined;
    const group='crosspage-page-chrome-v4-'+(++serial);
    const elements=()=>Array.from(root.current?.querySelectorAll<HTMLButtonElement>('[data-cross-native-page]')||[]);
    const schedule=()=>{if(live&&enabled.current&&!raf)raf=requestAnimationFrame(tick);};
    /* 滑完再確認一次：系統如果換過捲動區塊，原生會重新找到它 */
    let checkTimer:number|undefined,node0:HTMLElement|null=null;
    const scrolled=()=>{schedule();clearTimeout(checkTimer);checkTimer=window.setTimeout(()=>{signature='';schedule();},200);};
    refresh.current=schedule;followNow=()=>measure(true);const mine=followNow;refreshNow=()=>{signature='';schedule();};
    slideNow=(from,page)=>{
      const to=controlCentres(root.current),off:Record<string,[number,number]>={};for(const [id,p] of from){const q=to.get(id);if(q&&Math.hypot(p[0]-q[0],p[1]-q[1])>.05)off[id]=[p[0]-q[0],p[1]-q[1]];}
      measure(true,{from:off,duration:CROSS_SHEET_MS,curve:CROSS_SHEET_CURVE,page});
    };
    const tick=()=>{raf=0;measure(false);};
    const measure=(now:boolean,slide?:Parameters<PageGlass['reposition']>[0]['slide'])=>{
      if(sheetMoving()&&!slide)return;   // 頁面由合成器帶著走：中途量到的不是終點，走完會再量一次
      if(!live||!enabled.current||!plugin||!root.current||(pending&&!(now&&initialized)))return;
      const viewport=root.current.querySelector<HTMLElement>('[data-grid-preview-viewport]');if(!viewport)return;
      const bounds=previewRect(viewport);
      const measured={x:bounds.left,y:bounds.top,w:bounds.width,h:bounds.height};
      if(priorVisible&&!visibility.current){holdClipUntil=performance.now()+145;clearTimeout(clipTimer);clipTimer=window.setTimeout(schedule,150);}
      if(visibility.current)holdClipUntil=0;
      priorVisible=visibility.current;
      const clip=performance.now()<holdClipUntil&&lastClip?lastClip:measured;
      lastClip=clip;
      /* x 一律加上捲動量＝在整排頁面裡的位置：純粹左右捲動時數字不會變，不用一直傳；原生自己看系統捲到哪，同一格擺好 */
      const left=viewport.scrollLeft,box=viewport.getBoundingClientRect(),scroller={x:box.left,y:box.top,w:viewport.clientWidth,h:viewport.clientHeight,left};
      const frames=elements().map(el=>{
        const id=el.dataset.crossNativePage!,rect=el.getBoundingClientRect();
        /* 離畫面一個半螢幕以上的先藏起來（玻璃不用畫），位置寫固定值＝捲動時不用一直傳。
           正在拖的那顆不能藏：藏起來系統會中斷手勢。多留一個半螢幕，甩很快時捲進來之前也已經擺好。 */
        if(id!==`drag:${held.current}`&&id!==`drag:${dragging}`&&(rect.right<bounds.left-bounds.width*1.5||rect.left>bounds.right+bounds.width*1.5)){
          const d=id==='plus'?PLUS_BUTTON:PAGE_BUTTON;return {id,x:-1000,y:-1000,w:d,h:d,hidden:true,opacity:0};
        }
        // Page controls remain mounted and retain the ongoing long-press recognizer.
        const f=crosspageCircleFrame(id,rect,getComputedStyle(el).visibility!=='hidden',id==='plus'?(plusVisibility.current?1:0):(visibility.current||id===`drag:${held.current}`?1:0));
        return {...f,x:Math.round((f.x+left)*100)/100,y:Math.round(f.y*100)/100};
      });
      const menus=frames.map(f=>f.id==='plus'||f.id.startsWith('drag:')?[]:menuRef.current(f.id));
      const sigs=new Map(frames.map(f=>[f.id,JSON.stringify(f)] as const));
      // 原生還沒跟上系統的捲動時，捲動量也要一起算進去＝一格一格送，按鈕不會留在原地
      const next=JSON.stringify([frames,clip,follows?0:left]),key=JSON.stringify([frames.map(f=>f.id),menus]);
      if(next===signature&&key===keys&&!slide)return;
      const rebuild=key!==keys||!initialized;
      /* 動畫途中：只有位置在變，照順序送出去就好（原生那邊一個一個做，不會亂） */
      if(now&&!rebuild){const frames2=frames.filter(f=>sent.get(f.id)!==sigs.get(f.id));signature=next;sent=sigs;void plugin.reposition({group,frames:frames2,clip,scroller,...(slide?{slide}:{})}).then(d=>{if(live)follows=!!d&&!!d.system;}).catch(()=>{signature='';schedule();});return;}
      pending=true;const work=rebuild?plugin.show({group,animate:false,clip,scroller,items:frames.map((f,i)=>({...f,kind:'circle',symbol:f.id==='plus'?'plus':f.id.startsWith('drag:')?'abai.pagegrip':'abai.pagedots',pointSize:f.id==='plus'?20:15,menu:menus[i]}))}):plugin.reposition({group,frames:frames.filter(f=>sent.get(f.id)!==sigs.get(f.id)),clip,scroller});
      const at=signature;void work.then(d=>{if(!live)return;follows=!!d&&!!d.system;if(signature===at){signature=next;sent=sigs;}keys=key;initialized=true;setNativeOwner(true);}).catch(async()=>{if(live){live=false;cancelAnimationFrame(raf);await plugin?.hide({group,animate:false});setNativeOwner(false);}}).finally(()=>{pending=false;if(!live)void plugin?.hide({group,animate:false});else schedule();});
    };
    void nativePlugin<PageGlass>('NativeGlass').then(async p=>{
      if(!live)return;if(!p){setNativeOwner(false);return;}plugin=p;
      sub=await p.addListener('tap',d=>{
        if(!live||!enabled.current||d.group!==group)return;
        if(d.id.startsWith('page-action:'))actionRef.current(d.id);
        else elements().find(el=>el.dataset.crossNativePage===d.id)?.click();
      });
      dragSub=await p.addListener('pageDrag',d=>{
        if(!live||d.group!==group)return;
        const done=d.phase==='end'||d.phase==='cancel';
        // 開始拖之後，就算介面剛好被關掉，結束／取消還是要送到，不然那一頁會停在拖曳中
        if(!enabled.current&&!(done&&dragging))return;
        if(d.phase==='begin')dragging=d.id.slice(5);
        dragRef.current(d.id,d.phase,d.x);
        if(done)dragging='';
      });
      if(!live){sub.remove();dragSub.remove();return;}
      const node=root.current;node0=node;
      if(node){
        observer=new MutationObserver(records=>{if(records.some(r=>r.type==='childList'||(r.target instanceof Element&&(r.target.matches('[data-cross-native-page]')||r.target.querySelector('[data-cross-native-page]')))))schedule();});
        observer.observe(node,{subtree:true,childList:true,attributes:true,attributeFilter:['style','class']});
        resize=new ResizeObserver(schedule);resize.observe(node);
        const viewport=node.querySelector('[data-grid-preview-viewport]');if(viewport)resize.observe(viewport);
        node.addEventListener('scroll',scrolled,true);
        node.addEventListener('transitionrun',schedule,true);node.addEventListener('transitionend',schedule,true);
      }
      schedule();
    }).catch(()=>{if(live)setNativeOwner(false);});
    return()=>{live=false;if(followNow===mine){followNow=null;slideNow=null;refreshNow=null;}if(dragging){const id='drag:'+dragging;dragging='';dragRef.current(id,'cancel',0);}clearTimeout(clipTimer);cancelAnimationFrame(raf);observer?.disconnect();resize?.disconnect();clearTimeout(checkTimer);node0?.removeEventListener('scroll',scrolled,true);root.current?.removeEventListener('transitionrun',schedule,true);root.current?.removeEventListener('transitionend',schedule,true);sub?.remove();dragSub?.remove();void plugin?.hide({group,animate:false});refresh.current=()=>{};};
  },[active,root]);
  return nativeOwner;
}

import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {nativePlugin} from './nativeBridge';
import {isNative} from './native';
import {CROSS_SHEET_CURVE,CROSS_SHEET_MS} from './crosspageSheetMotion';

type Box={x:number;y:number;w:number;h:number};
type Row={id:string;label:string};
type Segment=Box&{id:string;options:Row[];selected:string};
/** 面板升降：原生分段按鈕用同一條曲線跟著走（startedAt＝網頁動畫真正開始的時間） */
type SheetMotion={dir:'in'|'out';travel:number;duration:number;startedAt:number;curve:readonly number[]};
type SheetAPI={
  crosspagePanel(o:{token:string;box:Box;segments:Segment[];close?:Box;bar?:Box&Record<string,unknown>;interactive:boolean;motion?:SheetMotion}):Promise<{shown:boolean}>;
  closeCrosspagePanel(o:{token:string}):Promise<void>;
  addListener(ev:'tap'|'slide',cb:(d:{group:string;id:string;value?:number})=>void):Promise<{remove:()=>void}>;
};
let serial=0;
/** 這台沒有原生分段按鈕（系統太舊）：記住，之後都直接用網頁的，不再每次先藏再顯示 */
let unsupported=false;
/** 面板這一格被動畫推離定位多少 */
const sheetShift=(el:Element)=>{const t=getComputedStyle(el).transform;return t&&t!=='none'?new DOMMatrixReadOnly(t).m42:0;};
export function sheetMotion(footer:HTMLElement):SheetMotion|undefined{
  const run=(footer.getAnimations?.()??[]).find(a=>String((a as CSSAnimation).animationName??'').startsWith('cross-v14-'));
  if(!run||run.playState==='finished')return;
  return{dir:(run as CSSAnimation).animationName==='cross-v14-exit'?'out':'in',travel:footer.offsetHeight+(footer.dataset.crossMotionPanel==='true'?72:0),duration:CROSS_SHEET_MS,
    startedAt:Date.now()-Number(run.currentTime??0),curve:CROSS_SHEET_CURVE};
}
const frame=(el:Element):Box=>{const r=el.getBoundingClientRect();return{x:r.left,y:r.top,w:r.width,h:r.height};};
/** Only the mounted crosspage tool can create this native sheet. Live DOM content stays in place. UIKit supplies the native segmented controls and close button over their anchors.
 * The web surface is never made transparent or reparented.
 * 從面板升起的第一格到收完最後一格都是同一組原生按鈕（位置先量好「停下來」的地方，升降交給原生動畫），
 * 不再先顯示網頁版、停好才換成原生 —— 那個交換就是看得到的「材質忽然切換」。 */
export function useCrosspageNativeSheet(active:boolean,root:React.RefObject<HTMLDivElement|null>,version:string,interactive:boolean,onPick:(id:string,value?:number)=>void,
  /** 欄位還開著，只是相簿暫時蓋在上面：這段時間換網頁那顆關閉鈕頂著，相簿滑下去時它就在原位，不會空一塊再突然冒出來 */ covered=false){
  const [ready,setReady]=useState(()=>isNative()&&!unsupported);
  const pick=useRef(onPick);pick.current=onPick;
  const canTouch=useRef(interactive);canTouch.current=interactive;
  const coveredRef=useRef(covered);coveredRef.current=covered;
  const refresh=useRef<()=>void>(()=>{});
  useLayoutEffect(()=>{refresh.current();},[version,interactive]);
  useLayoutEffect(()=>{
    if(!active||!isNative()||unsupported){setReady(!coveredRef.current&&isNative()&&!unsupported);return;}
    const token='crosspage-panel-v12-'+(++serial);
    const node=root.current;
    if(!node)return;
    let live=true,raf=0,pending=false,until=0,signature='',moved='',api:SheetAPI|null=null,sub:{remove:()=>void}|undefined,slideSub:{remove:()=>void}|undefined;
    let ob:ResizeObserver|undefined,mutation:MutationObserver|undefined;
    const schedule=()=>{until=performance.now()+460;if(live&&!raf)raf=requestAnimationFrame(tick);};
    refresh.current=schedule;
    const tick=()=>{
      raf=0;if(!live||!api)return;
      const footer=node.querySelector<HTMLElement>('.cross-expanded');
      if(!footer)return;
      /* 量的是面板停好以後的位置：扣掉升降動畫現在的位移，整段動畫只要送一次 */
      const shift=sheetShift(footer),still=(b:Box):Box=>({...b,y:Math.round((b.y-shift)*8)/8});
      const box=still(frame(footer));
      const segments=Array.from(footer.querySelectorAll<HTMLElement>('[data-cross-segment]')).map(el=>{
        const buttons=Array.from(el.querySelectorAll<HTMLButtonElement>('[data-cross-segment-id]'));
        return {...still(frame(el)),id:el.dataset.crossSegment!,options:buttons.map(b=>({id:b.dataset.crossSegmentId!,label:(b.textContent||'').trim()})),selected:buttons.find(b=>b.getAttribute('aria-pressed')==='true')?.dataset.crossSegmentId??''};
      });
      /* 右上角的關閉鈕也是原生的：每一種欄位都有，跟分段按鈕放在同一層、一起升降 */
      const x=footer.querySelector<HTMLElement>('.cross-sheet-close'),close=x?still(frame(x)):undefined;
      /* 動畫頁欄位上方那一排（播放、從頭播、循環間隔）也是原生的，內容由網頁給 */
      const b=footer.querySelector<HTMLElement>('[data-cross-motion-bar]'),bar=b?{...still(frame(b)),...JSON.parse(b.dataset.crossMotionBar||'{}')}:undefined;
      if(!segments.length&&!close){if(signature){signature='';void api.crosspagePanel({token,box,segments,interactive:false});}return;}
      const payload={token,box,segments,...(close?{close}:{}),...(bar?{bar}:{}),interactive:canTouch.current};
      const next=JSON.stringify(payload);
      const motion=sheetMotion(footer),phase=motion?.dir??'';
      const start=motion&&phase!==moved?motion:undefined;
      if(!pending&&(next!==signature||start)){
        pending=true;if(start)moved=phase;
        void api.crosspagePanel({...payload,...(start?{motion:start}:{})}).then(r=>{
          if(!live)return;
          if(!r.shown){unsupported=true;live=false;setReady(false);void api?.closeCrosspagePanel({token});return;}
          signature=next;setReady(true);
        }).catch(()=>{if(live){live=false;setReady(false);void api?.closeCrosspagePanel({token});}}).finally(()=>{
          pending=false;if(live&&!raf)raf=requestAnimationFrame(tick);
        });
      }
      if(live&&performance.now()<until&&!raf)raf=requestAnimationFrame(tick);
    };
    void nativePlugin<SheetAPI>('NativeGlass').then(async p=>{
      if(!live||!p?.crosspagePanel)return;
      api=p;
      sub=await p.addListener('tap',d=>{if(live&&canTouch.current&&d.group===token)pick.current(d.id);});
      slideSub=await p.addListener('slide',d=>{if(live&&canTouch.current&&d.group===token)pick.current(d.id,d.value);});
      if(!live){sub.remove();slideSub.remove();return;}
      ob=new ResizeObserver(schedule);ob.observe(node);
      const footer=node.querySelector('.cross-expanded');if(footer)ob.observe(footer);
      // Observe only segment selection / footer geometry. Image/sticker render churn
      // doesn't keep an otherwise idle native loop alive.
      mutation=new MutationObserver(records=>{if(records.some(r=>r.target instanceof Element&&(r.target.matches('[data-cross-segment], [data-cross-segment-id], .cross-expanded, .cross-sheet-head')||r.target.closest('[data-cross-segment]'))))schedule();});
      if(footer)mutation.observe(footer,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-pressed','class','style']});
      node.addEventListener('scroll',schedule,true);node.addEventListener('animationstart',schedule,true);node.addEventListener('animationend',schedule,true);
      schedule();
    }).catch(()=>{if(live)setReady(false);});
    return()=>{live=false;cancelAnimationFrame(raf);ob?.disconnect();mutation?.disconnect();sub?.remove();slideSub?.remove();node.removeEventListener('scroll',schedule,true);node.removeEventListener('animationstart',schedule,true);node.removeEventListener('animationend',schedule,true);refresh.current=()=>{};void api?.closeCrosspagePanel({token});};
  },[active,root]);
  return ready;
}

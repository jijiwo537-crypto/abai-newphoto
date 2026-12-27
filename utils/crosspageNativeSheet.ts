import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {nativePlugin} from './nativeBridge';
import {isNative} from './native';

type Box={x:number;y:number;w:number;h:number};
type Row={id:string;label:string};
type Segment=Box&{id:string;options:Row[];selected:string};
type SheetAPI={
  crosspagePanel(o:{token:string;box:Box;segments:Segment[];interactive:boolean}):Promise<{shown:boolean}>;
  closeCrosspagePanel(o:{token:string}):Promise<void>;
  addListener(ev:'tap',cb:(d:{group:string;id:string})=>void):Promise<{remove:()=>void}>;
};
let serial=0;
const frame=(el:Element):Box=>{const r=el.getBoundingClientRect();return{x:r.left,y:r.top,w:r.width,h:r.height};};
/** Only the mounted crosspage tool can create this native sheet. Live DOM content stays in place. UIKit supplies native segmented controls over their anchors.
 * The web surface is never made transparent or reparented. */
export function useCrosspageNativeSheet(active:boolean,root:React.RefObject<HTMLDivElement|null>,version:string,interactive:boolean,onPick:(id:string)=>void){
  const [ready,setReady]=useState(false);
  const pick=useRef(onPick);pick.current=onPick;
  const canTouch=useRef(interactive);canTouch.current=interactive;
  const refresh=useRef<()=>void>(()=>{});
  useLayoutEffect(()=>{refresh.current();},[version,interactive]);
  useLayoutEffect(()=>{
    if(!active||!isNative()){setReady(false);return;}
    const token='crosspage-panel-v12-'+(++serial);
    const node=root.current;
    if(!node)return;
    let live=true,raf=0,pending=false,until=0,signature='',api:SheetAPI|null=null,sub:{remove:()=>void}|undefined;
    let ob:ResizeObserver|undefined,mutation:MutationObserver|undefined;
    const schedule=()=>{until=performance.now()+460;if(live&&!raf)raf=requestAnimationFrame(tick);};
    refresh.current=schedule;
    const tick=()=>{
      raf=0;if(!live||!api)return;
      const footer=node.querySelector<HTMLElement>('.cross-expanded');
      if(!footer)return;
      const box=frame(footer);
      const segments=Array.from(footer.querySelectorAll<HTMLElement>('[data-cross-segment]')).map(el=>{
        const buttons=Array.from(el.querySelectorAll<HTMLButtonElement>('[data-cross-segment-id]'));
        return {...frame(el),id:el.dataset.crossSegment!,options:buttons.map(b=>({id:b.dataset.crossSegmentId!,label:(b.textContent||'').trim()})),selected:buttons.find(b=>b.getAttribute('aria-pressed')==='true')?.dataset.crossSegmentId??''};
      });
      if(!segments.length){setReady(false);return;}
      const payload={token,box,segments,interactive:canTouch.current};
      const next=JSON.stringify(payload);
      if(!pending&&next!==signature){
        pending=true;
        void api.crosspagePanel(payload).then(r=>{
          if(!live)return;
          if(!r.shown){live=false;setReady(false);void api?.closeCrosspagePanel({token});return;}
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
      if(!live){sub.remove();return;}
      ob=new ResizeObserver(schedule);ob.observe(node);
      const footer=node.querySelector('.cross-expanded');if(footer)ob.observe(footer);
      // Observe only segment selection / footer geometry. Image/sticker render churn
      // doesn't keep an otherwise idle native loop alive.
      mutation=new MutationObserver(records=>{if(records.some(r=>r.target instanceof Element&&(r.target.matches('[data-cross-segment], [data-cross-segment-id], .cross-expanded')||r.target.closest('[data-cross-segment]'))))schedule();});
      if(footer)mutation.observe(footer,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-pressed','class','style']});
      node.addEventListener('scroll',schedule,true);node.addEventListener('animationstart',schedule,true);node.addEventListener('animationend',schedule,true);
      schedule();
    }).catch(()=>{if(live)setReady(false);});
    return()=>{live=false;cancelAnimationFrame(raf);ob?.disconnect();mutation?.disconnect();sub?.remove();node.removeEventListener('scroll',schedule,true);node.removeEventListener('animationstart',schedule,true);node.removeEventListener('animationend',schedule,true);refresh.current=()=>{};setReady(false);void api?.closeCrosspagePanel({token});};
  },[active,root]);
  return active&&ready;
}

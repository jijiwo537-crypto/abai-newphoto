import React from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {RegionLiveRange} from '../../components/RegionLiveRange';
import {isPhotoInteractionBusy} from '../../utils/photoInteractionIdle';

const root=createRoot(document.body.appendChild(document.createElement('div')));
const changes:number[]=[],commits:number[]=[];
let count=0;
flushSync(()=>root.render(React.createElement(RegionLiveRange,{
  value:40,onChange:v=>changes.push(v),onCommit:()=>count++,
})));
const input=document.querySelector('input')!;
function fire(...events:string[]){
  for(const type of events)input.dispatchEvent(new Event(type,{bubbles:true}));
}
function change(v:number){
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,String(v));
  fire('input');
}
fire('pointerdown');change(41);fire('pointerup','touchend','focusout');commits.push(count);
fire('pointerdown','touchend','pointerup');commits.push(count);
fire('pointerdown','pointercancel','touchend');commits.push(count);
change(42);fire('keyup','keyup');commits.push(count);
fire('pointerdown');root.unmount();
setTimeout(()=>(window as any).report({commits,changes,released:!isPhotoInteractionBusy()}),700);

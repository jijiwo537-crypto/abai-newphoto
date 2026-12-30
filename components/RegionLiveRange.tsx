import React from 'react';
import {deferHeavyWork,holdPhotoInteraction} from '../utils/photoInteractionIdle';

export const RegionLiveRange=({value,onChange,onCommit,onStart,min=0,max=100,step=1,label='融合程度'}:{value:number;onChange:(v:number)=>void;onCommit:()=>void;onStart?:()=>void;min?:number;max?:number;step?:number;label?:string})=>{
  const [shown,setShown]=React.useState(value);
  const release=React.useRef<(()=>void)|null>(null);
  // 同一次放手可能依序收到 pointerup 和 touchend。鍵盤輸入沒有 pointerdown。
  const changed=React.useRef(false);
  const finish=()=>{
    if(!release.current&&!changed.current)return;
    changed.current=false;
    release.current?.();release.current=null;
    onCommit();
  };
  React.useEffect(()=>()=>release.current?.(),[]);
  React.useEffect(()=>setShown(value),[value]);
  return <div className="slider-wrap w-full" style={{height:16}}>
    {/* 白點連續跟手（step="any"）：無縫、佔比都吃小數，不必一格一格跳 */}
    <input aria-label={label} type="range" min={min} max={max} step={step===1?"any":step} value={shown} className="premium-slider w-full"
      onChange={e=>{const v=Number(e.target.value);changed.current=true;setShown(v);deferHeavyWork();onChange(v);}}
      onPointerDown={e=>{e.stopPropagation();release.current?.();release.current=holdPhotoInteraction();onStart?.();}}
      onPointerUp={finish} onPointerCancel={finish} onTouchEnd={finish} onKeyUp={finish} onBlur={finish}/></div>;
};

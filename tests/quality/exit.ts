import * as tool from '../../utils/toolDraft';
import React from 'react';
import {createRoot} from 'react-dom/client';
import App from '../../App';
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
const until=async(fn:()=>Element|null|undefined)=>{
 for(let i=0;i<100;i++){const el=fn();if(el)return el as HTMLElement;await sleep(60);}
 throw Error('找不到 '+String(fn)+' '+document.body.innerText.slice(0,200));
};
const btn=(s:string)=>until(()=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent?.trim()===s));
async function check(){
 const c=document.createElement('canvas'); c.width=480;c.height=640;
 const g=c.getContext('2d')!;g.fillStyle='#cc7517';g.fillRect(0,0,480,640);
 const saved=await tool.saveDraft('editor',c.toDataURL(),{params:{exposure:30}});
 const root=document.createElement('div'); root.id='root';document.body.append(root);
 const app=createRoot(root);
 app.render(React.createElement(App));
 (await btn('繼續編輯')).click();
 const back=()=>until(()=>document.querySelector('button[aria-label="返回"]'));
 const choose=async(s:string)=>{
   (await back()).click();
   (await until(()=>Array.from(document.querySelectorAll('[role=dialog] button')).find(b=>b.textContent?.trim()===s))).click();
   await sleep(1050);
 };
 await back();await sleep(1500);
 await choose('取消');
 const cancelled=!!await back();
 const put=IDBObjectStore.prototype.put;
 let error='';
 window.alert=m=>{error=m};
 IDBObjectStore.prototype.put=function(value,key){
   if(key==='meta')throw new DOMException('full','QuotaExceededError');
   return put.call(this,value,key);
 };
 try {await choose('儲存');} finally {IDBObjectStore.prototype.put=put;}
 const keptAfterFailure=!!await back() && !!error;
 await choose('儲存');
 const draft=await tool.loadDraft();
 return {saved,cancelled,keptAfterFailure,stayed:!!document.querySelector('button[aria-label="返回"]'),flag:tool.hasDraft(),exp:draft?.state?.params?.exposure};
}
if (location.protocol === 'file:' && (window as any).webkit?.messageHandlers?.report) {
  check().then((v)=>(window as any).report(v));
}

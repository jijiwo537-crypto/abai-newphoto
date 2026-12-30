import React from 'react';
import { createRoot } from 'react-dom/client';
import { IgPreview } from '../../components/IgPreview';

const style = document.createElement('style');
style.textContent = '[data-ig-viewport]>div{transition:none!important}.flex{display:flex}.w-full{width:100%}.h-full{height:100%}.max-w-full{max-width:100%}.shrink-0{flex-shrink:0}.overflow-hidden{overflow:hidden} [data-ig-viewport]{width:390px;height:390px}';
document.head.append(style);
const root = createRoot(document.body.appendChild(document.createElement('div')));
const render = (pageCount: number) => root.render(React.createElement(IgPreview, {
  shots: Array(pageCount).fill('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"/>'),
  pageCount, faces: [], frame: { w:1,h:1 }, embedded:true, flow:true, onClose:()=>{},
}));
const wait = (ms:number) => new Promise(r => setTimeout(r,ms));
async function run() {
  render(3);
  await wait(250);
  const el = document.querySelector<HTMLElement>('[data-ig-viewport]')!;
  const track = el.firstElementChild as HTMLElement;
  const check = (i:number) => {
    const v = el.getBoundingClientRect();
    const rect = track.children[i].getBoundingClientRect();
    if (rect.left !== v.left || rect.right !== v.right || !v.width) throw Error(JSON.stringify({v,rect,i}));
  };
  const swipe = async (cancel=false) => {
    const send = (type:string, clientX:number, pointerId=1) => el.dispatchEvent(new PointerEvent('pointer'+type, {
      pointerId, isPrimary:pointerId===1, clientX, clientY:55, bubbles:true, pointerType:'touch',
    }));
    send('down',300); send('down',250,2); send('move',80); send(cancel?'cancel':'up',80);
    await wait(750);
  };
  check(0);
  await swipe(true); check(0);
  await swipe(); check(1);
  el.style.width='347.5px';
  await wait(100); check(1);
  await swipe(); check(2);
  render(2);
  await wait(100); check(1);
  root.unmount();
  (window as any).report({pages:3, cancel:true, resize:true, clamp:true});
}
void run();

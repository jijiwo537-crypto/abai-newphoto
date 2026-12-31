import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('creative occupancy and seamless sliders retain layout with enlarged touch zones',()=>{
 const s=read('components/CollageTool.tsx');
 for(const name of ['RegionLiveRange','RafRange']){
  const block=name==='RegionLiveRange'?read('components/RegionLiveRange.tsx'):s.slice(s.indexOf('const '+name+' =')>=0?s.indexOf('const '+name+' ='):s.indexOf('const '+name+'='));
  assert.match(block.slice(0,1600),/slider-wrap w-full/);
 }
 assert.match(read('styles.css'),/slider-wrap::before[^}]*height: 56px/);
});
test('slider ownership prevents native panel scrolling and grabs the 44px thumb zone',()=>{
 assert.match(read('styles.css'),/\.slider-wrap \{[^}]*touch-action: none/);
 assert.match(read('components/GridLayoutTool.tsx'),/\.slider-wrap \{[^}]*touch-action: none/);
 assert.match(read('components/CollageTool.tsx'),/\.slider-wrap \{[^}]*touch-action: none/);
 const s=read('utils/sliderTouch.ts');
 assert.match(s,/Math.abs\(x0-center\)<=22/);
 assert.match(s,/let live = onThumb/);
 assert.match(s,/advance\(m.clientX, m.clientY\).*m.preventDefault/);
});
test('beauty has enlarged invisible touch area; color match already has a 64px transparent thumb',()=>{
 assert.match(read('components/BeautyStudio.tsx'),/slider-wrap flex-1/);
 assert.match(read('components/BeautyStudio.tsx'),/--thumb-w: 16px/);
 assert.match(read('components/ColorMatchStudio.tsx'),/height: 64px; width: 64px/);
});
test('lowfi default and filter icon match the requested settings without card button borders',()=>{
 assert.match(read('utils/glEffects.ts'),/id:'fxLowfiGrain'[^\n]*def:50/);
 for(const p of ['components/ImageEditor.tsx','components/GridLayoutTool.tsx']){
  assert.doesNotMatch(read(p),/bg-black\/55 border border-white\/25/);
 }
});
test('全 App 的滑桿：只有一份樣子，一根都沒漏，看得到的線在原來的地方',()=>{
 const css=read('styles.css'),i=css.indexOf('全 App 的滑桿'),all=css.slice(i);
 assert.ok(i>0);assert.match(all,/input\[type=range\] \{ --thumb-w: 13\.5px !important; --thumb-h: 13\.5px/);
 assert.match(all,/::-webkit-slider-thumb \{[^}]*width: var\(--thumb-w\) !important; height: var\(--thumb-h\) !important/);
 assert.match(all,/dense \{ left: 9px !important; width: calc\(100% - 18px\)/);assert.match(all,/beauty-range \{ left: -7px !important; width: calc\(100% \+ 14px\)/);
 // 底下那條線維持原本的粗細（一般 2、顏色 6）；走過的地方變白的只有循環間隔
 assert.match(all,/--line: 2px; --line-bg: #333/);assert.match(all,/designer-color-slider \{ --line: 6px/);
 assert.equal((all.match(/linear-gradient/g)||[]).length,1);assert.match(all,/loop-slider \{[^}]*--line: 3\.6667px[^}]*linear-gradient/);
 for(const p of ['components/CollageTool.tsx','components/GridLayoutTool.tsx'])assert.match(read(p),/<CompactSlider\s+loop label="循環間隔"/);
 assert.match(read('ios/App/App/NativeGlassPlugin.swift'),/slider = ABAILoopSlider\(\)/);
assert.match(all,/data-held=native\]::-webkit-slider-thumb \{ opacity: 0/);assert.doesNotMatch(read('index.tsx'),/sliderFill/);
 const k=read('utils/sliderKnob.ts'),t=read('utils/sliderTouch.ts');assert.match(t,/holdKnob\(el\)/);assert.match(t,/releaseKnob\(el\)/);assert.match(k,/phase: 'up' \}\)\.then/);
 assert.match(read('components/Icon.tsx'),/reset_look:/);assert.match(read('components/GridLayoutTool.tsx'),/name="reset_look"/);
 // 原生面板同一組尺寸
 assert.match(read('ios/App/App/ABAICollagePanels.swift'),/loop: CGFloat = 19, plain: CGFloat = 13\.5/);assert.match(read('ios/App/App/ABAICollagePanels.swift'),/backgroundColor = ABAIUI\.iconOff; track\.layer\.cornerRadius = 1/);
 assert.match(read('ios/App/App/ABAIColorPicker.swift'),/thumb = ABAISliderKnob\(\)/);
});
test('構圖的角度、梯形只有震動沒有聲音，每顆按鈕都有震動；拼圖的照片編輯滑桿左右對稱',()=>{
 const c=read('components/ComposeStudio.tsx'),h=read('utils/haptics.ts'),g=read('components/GridLayoutTool.tsx');
 assert.doesNotMatch(c,/AudioContext|createOscillator/);assert.match(c,/useCallback\(dialHaptic, \[\]\)/);
 // 相機的曝光、白平衡跟構圖同一種：每格一小下，只有回到預設值才明顯一下
 const cam=read('components/CameraInterface.tsx');assert.match(h,/dialHaptic = \(home: boolean\) => haptic\(home \? 'detentMajor' : 'dial'\)/);assert.match(cam,/dialHaptic\(control === 'exposure' \? index === EV_MAX \* 10 : 2500 \+ index \* 100 === 5500\)/);
 assert.match(c,/data-keystone-icon/);
 assert.equal((c.match(/data-compose-pair="" data-haptic="turn"/g)||[]).length,6);assert.match(h,/case 'turn': api\.impact/);assert.match(h,/k === 'turn'/);
 const row=g.slice(g.indexOf('if (inlineSlider) return ('),g.indexOf('if (inlineSlider) return (')+1700);
 assert.equal((row.match(/style=\{\{ width: 46 \}\}/g)||[]).length,2);assert.match(g,/data-reset-look=\{kind\}/);
});
test('網頁重新開始時，原生那一側全部收掉（開頭 logo 還在，底下按鈕、＋、✕ 不能先出現）',()=>{
 const m=read('ios/App/App/MainViewController.swift'),g=read('ios/App/App/NativeGlassPlugin.swift');
 assert.match(m,/observe\(\\\.isLoading/);for(const k of ['glass.webRestarted()','run(stage.watch,','run(swap.watch,','run(zoom.off)','run(raw.closeEditor)','run(camera.stop)','run(collage.hide)','run(preview.hide)'])assert.ok(m.includes(k),k);
 const w=g.slice(g.indexOf('func webRestarted()'),g.indexOf('static var qaLeft'));for(const k of ['homeTabOverlay = nil','groups = [:]','clearCrosspagePanel()','menuPanel = nil','sheetView = nil','removePlanCTA()'])assert.ok(w.includes(k),k);
});
test('有登記按下就一定登記放手（點一下線也算）',()=>{const t=read('utils/sliderTouch.ts');assert.match(t,/valueAt\(el, cx\)\); notifyEnd\(\);/);assert.equal(t.split('releaseKnob(el)').length,2);});
test('off-center thumb drag claims immediately, updates diagonally, prevents scroll and releases',()=>{
 const listeners=new Map(),events=[];
 class Input {
  min='0';max='100';step='1';dataset={};disabled=false;_value='50';
  get value(){return this._value;}set value(v){this._value=v;}
  getBoundingClientRect(){return {left:100,right:300,top:100,bottom:116,width:200,height:16};}
  dispatchEvent(e){events.push(e.type);return true;}
 }
 class Event {constructor(type,init={}){this.type=type;Object.assign(this,init);}}
 const input=new Input();
 const wrap={classList:{contains:c=>c==='slider-wrap'},querySelector:()=>input,getBoundingClientRect:()=>input.getBoundingClientRect(),setPointerCapture:()=>events.push('capture'),releasePointerCapture:()=>events.push('release')};
 const add=(name,fn)=>listeners.set(name,fn);
 const sandbox={exports:{},require:()=>({fineSliderValue:()=>50,holdKnob(){},releaseKnob(){},warmSliderKnob(){},watchBareSliders(){},noteRangeValue(){},haptic(){}}),HTMLInputElement:Input,Event,PointerEvent:Event,MouseEvent:Event,getComputedStyle:()=>({getPropertyValue:()=>14}),document:{addEventListener:add,querySelectorAll:()=>[wrap]},window:{addEventListener:add,removeEventListener:(name)=>listeners.delete(name)}};
 vm.runInNewContext(ts.transpileModule(read('utils/sliderTouch.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,sandbox);
 sandbox.exports.installSliderTouch();
 listeners.get('pointerdown')({target:wrap,clientX:200,clientY:128,pointerId:1,pointerType:'touch'});
 assert.deepEqual(events,['pointerdown','capture']);
 let prevented=0;
 listeners.get('touchmove')({touches:[{clientX:280,clientY:145}],cancelable:true,preventDefault:()=>prevented++});
 assert.equal(prevented,1);assert.ok(Number(input.value)>80);
 listeners.get('pointerup')({pointerId:1,type:'pointerup',clientX:280,clientY:145});
 assert.ok(events.includes('pointerup'));assert.ok(events.includes('release'));assert.equal(listeners.has('touchmove'),false);
});

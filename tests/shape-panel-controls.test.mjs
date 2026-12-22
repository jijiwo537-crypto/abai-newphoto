import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('both editors remove shape opacity controls without rewriting saved alpha',()=>{
 for(const file of ['CollageTool','GridLayoutTool']){
  const s=fs.readFileSync(new URL('../components/'+file+'.tsx',import.meta.url),'utf8');
  // 經典拼圖的文字面板也有透明度，這裡只檢查圖形面板。
  if(file==='GridLayoutTool'){
   const start=s.indexOf('export const ShapeEditorPanel');
   assert.ok(start>=0);
   const panel=s.slice(start,s.indexOf('\nexport ',start+1));
   assert.match(panel,/shapeGlowFromUi/);
   assert.doesNotMatch(panel,/slider\('透明度', layer\.opacity/);
  } else {
   const controls=[...s.matchAll(/shapeSlider\('透明度'/g)];
   assert.equal(controls.length,1);
   assert.match(s.slice(0,controls[0].index).split('<div').slice(-2).join('<div'),/isMistFrame\(sel\.kind\) && <div[^]*?sel.kind !== 'mist-frame-tb' && shapeSlider\('圓角'/);
  }
 }
});

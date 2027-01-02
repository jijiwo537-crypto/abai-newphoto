const assert=require('node:assert/strict'),fs=require('node:fs');
const ts=require('typescript');
const names=['ArtStudio','BeautyStudio','CollageTool','ColorMatchStudio','ImageEditor'];
for(const name of names){
 const path='components/'+name+'.tsx',s=fs.readFileSync(path,'utf8');
 const ast=ts.createSourceFile(path,s,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 let buttons=0;
 function visit(n){
  if(ts.isJsxElement(n)&&n.openingElement.tagName.getText(ast)==='button'){
   const attrs=n.openingElement.attributes.properties;
   const label=attrs.find(a=>a.name?.getText(ast)==='aria-label')?.initializer?.getText(ast)||'';
   if(label.includes('匯出選項')){
    buttons++;
    assert(n.openingElement.getText(ast).includes('onClick'),name);
   }
  }
  ts.forEachChild(n,visit);
 }
 visit(ast);
 assert.equal(buttons,name==='BeautyStudio'||name==='ColorMatchStudio'?2:1,name);
 assert(s.includes('data-export-screen')&&s.includes('<SaveButton '));
 assert(!s.includes('<ToolSavePage ')&&!s.includes('TOOL_HEADER_SAVE_CLASS'));
}
const dot=fs.readFileSync('components/DotArtStudio.tsx','utf8');
assert(dot.includes('TOOL_HEADER_SAVE_CLASS')&&!dot.includes('aria-label="匯出選項"'));
assert.match(fs.readFileSync('components/SaveButton.tsx','utf8'),/if \(!isNative\(\) \|\| !files.length\) return;\s*void save\(true\)/);
console.log('PASS original split capsules with functional format buttons restored in five tools and embedded views; dot art remains original, legacy autosave remains.');

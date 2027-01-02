import {useState} from 'react';
import {nativePathOf,rememberNativeFile} from './nativeBridge';
import {isNative} from './isNative';
import {nativeImage,blobToNativeFile} from './nativeImage';
import {canExportHeic} from './heicExport';
import type {GlassMenuItem} from './nativeGlass';

export type PictureFormat='auto'|'jpg'|'png'|'heic'|'dng';
export type PictureOutput={format:PictureFormat;width:number};
export const pictureFormats = () => [
  {value:'auto',label:'自動'}, {value:'jpg',label:'JPG'}, {value:'png',label:'PNG'},
  {value:'heic',label:'HEIC',enabled:canExportHeic()}, {value:'dng',label:'DNG',enabled:isNative()},
];
export const pictureWidths = [{value:'0',label:'自動'},{value:'1080',label:'標準'},{value:'2160',label:'高畫質'}];

export function usePictureOutput() {
  const [format,setFormat]=useState<PictureFormat>('auto');
  const [width,setWidth]=useState(0);
  // DNG 與縮圖用無損中間檔；一般輸出沿用各工具原編碼。
  const renderFormat = format==='auto'||format==='dng'||width>0 ? 'png' : format;
  const items:GlassMenuItem[]=[
    {id:'image',type:'choice',title:'圖片格式',value:format,options:pictureFormats()},
    {id:'size',type:'choice',title:'圖片品質',value:String(width),options:pictureWidths},
  ];
  function change(id:string,v:string) {
    if(id==='image' && pictureFormats().some(o=>o.value===v && o.enabled!==false))setFormat(v as PictureFormat);
    if(id==='size' && pictureWidths.some(o=>o.value===v))setWidth(Number(v));
  }
  return {format,width,setFormat,setWidth,items,change,renderFormat};
}

// Only release files created by this converter. Inputs may belong to drafts.
const created = new WeakSet<File>();
export async function releasePictures(files: File[]) {
  const owned = files.filter(f=>created.delete(f));
  if (!owned.length) return;
  const api = await nativeImage();
  for (const f of owned) {
    const path=nativePathOf(f);
    if(path && api) await api.remove({path}).catch(()=>{});
  }
}

export async function finishPictures(files:File[], output?:PictureOutput, force=false) {
  // 自動：App 裡把無損的中間檔轉成最高品質 HEIC，有透明的才留 PNG（原生看內容決定）；電腦上沒有原生就照舊
  const auto=output?.format==='auto'&&isNative();
  if (!output || ((!force || output.format==='auto' || output.format==='png') && !output.width && output.format!=='dng' && !auto)) return files;
  const wanted=output.format==='auto'?(auto?'auto':'png'):output.format;
  const api=await nativeImage();
  if(!api)throw new Error('此輸出格式需要 iOS 版本');
  const result:File[]=[];
  try {
  for(const file of files){
    if(!file.type.startsWith('image/')||(wanted==='auto'&&!output.width&&file.type!=='image/png')){result.push(file);continue}
    const own=nativePathOf(file);
    const path=own||await blobToNativeFile(file,'png');
    try {
      const encoded=await api.pictureFile({path,format:wanted,width:output.width}), format=encoded.format??(wanted==='auto'?'png':wanted);
      const next=new File([],file.name.replace(/\.[^.]+$/,'')+'.'+format,{type:'image/'+(format==='dng'?'x-adobe-dng':format==='jpg'?'jpeg':format)});
      rememberNativeFile(next,encoded.path);
      created.add(next);
      result.push(next);
    } finally { if(!own)void api.remove({path}).catch(()=>{}); }
  }
  return result;
  } catch (error) { void releasePictures(result); throw error; }
}

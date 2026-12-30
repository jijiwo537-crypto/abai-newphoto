/** 裁的是點陣化的工作量，不是解析度；座標維持整個場景的像素 */
/** 只畫作品的一塊（分塊存檔、放大時只畫看得到的範圍）：成品座標，整數 */
export type SceneWindow = { x: number; y: number; w: number; h: number };
export function previewViewport(fullW:number, fullH:number, frame:{left:number;top:number;width:number;height:number}, stage:{left:number;top:number;right:number;bottom:number}, overscan=24) {
 const sx=fullW/Math.max(1,frame.width),sy=fullH/Math.max(1,frame.height);
 const x=Math.max(0,Math.min(fullW-1,Math.floor((stage.left-overscan-frame.left)*sx)));
 const y=Math.max(0,Math.min(fullH-1,Math.floor((stage.top-overscan-frame.top)*sy)));
 const right=Math.max(x+1,Math.min(fullW,Math.ceil((stage.right+overscan-frame.left)*sx)));
 const bottom=Math.max(y+1,Math.min(fullH,Math.ceil((stage.bottom+overscan-frame.top)*sy)));
 return {x,y,w:right-x,h:bottom-y};
}

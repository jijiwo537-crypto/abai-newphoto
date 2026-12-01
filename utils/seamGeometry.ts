/* 無縫拼接的接縫幾何（純計算）：網頁 seamlessLayout 與原生 nativeSeamless 共用。
   刻意不引入任何照片特效模組 —— 原生共用核心（JavaScriptCore）只打包需要的東西。 */
export type SeamRect = { x: number; y: number; w: number; h: number };
/** 計算只用到這幾個欄位（網頁的 SeamPhoto 是它的超集） */
export type SeamCellGeo = { zoom: number; offsetX: number; offsetY: number; rotation: number };

export function seamGeometry(rects: SeamRect[], index: number, w: number, h: number, amount: number) {
  const r = rects[index];
  const smallest = Math.min(...rects.map(r => Math.min(r.w * w, r.h * h)));
  // 負數代表同一個原圖 GPU 合成器、不做融合。介面和存檔的無縫數值維持 0..100，羽化曲線也不變
  const band = amount<0?0:smallest * (.012 + Math.max(0, Math.min(100, amount)) / 100 * .238);
  const x = r.x*w, y = r.y*h, rw = r.w*w, rh = r.h*h;
  const left = r.x > .00001 ? band : 0, top = r.y > .00001 ? band : 0;
  const right = r.x+r.w < .99999 ? band : 0, bottom = r.y+r.h < .99999 ? band : 0;
  return { rw, rh, left, top, right, bottom, ex:x-left, ey:y-top, ew:rw+left+right, eh:rh+top+bottom };
}

export function seamImageTransform(c: SeamCellGeo, iw: number, ih: number, g: ReturnType<typeof seamGeometry>) {
  const a=c.rotation*Math.PI/180, cos=Math.abs(Math.cos(a)), sin=Math.abs(Math.sin(a));
  const scale=Math.max((g.ew*cos+g.eh*sin)/iw,(g.ew*sin+g.eh*cos)/ih)*Math.max(1,c.zoom);
  const dx=c.offsetX*g.rw, dy=c.offsetY*g.rh;
  const ux=dx*Math.cos(a)+dy*Math.sin(a), uy=-dx*Math.sin(a)+dy*Math.cos(a);
  const mx=Math.max(0,(iw*scale-g.ew*cos-g.eh*sin)/2), my=Math.max(0,(ih*scale-g.ew*sin-g.eh*cos)/2);
  return { scale, tx:Math.max(-mx,Math.min(mx,ux)), ty:Math.max(-my,Math.min(my,uy)), cx:g.ex+g.ew/2, cy:g.ey+g.eh/2, angle:a };
}


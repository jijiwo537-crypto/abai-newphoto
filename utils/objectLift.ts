/* 創意拼圖：選中的物件交給原生自己一個圖層（ios/App/App/ABAIObjectLift.swift）。
   這裡是兩邊都要一樣的規則：哪些物件可以、要畫多大一塊、最小最大縮到哪、縮放旋轉後的結果怎麼寫回作品。純計算，不碰畫面 */

export type Pose = { x: number; y: number; w: number; h: number; rot: number; size: number };
export const poseOf = (o: any): Pose => ({ x: o.x, y: o.y, w: o.w || 0, h: o.h || 0, rot: o.rot || 0, size: o.size || 0 });
const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
/** 樣子一樣（大小、角度），只有位置可能不同 → 手上那張圖還能用 */
export const sameShape = (a: Pose, b: Pose) => near(a.w, b.w) && near(a.h, b.h) && near(a.rot, b.rot) && near(a.size, b.size);
export const samePose = (a: Pose, b: Pose) => near(a.x, b.x) && near(a.y, b.y) && sameShape(a, b);

/** 移動、縮放、旋轉會改到的欄位：比「其他東西有沒有變」時要拿掉 */
const MOVES = ['x', 'y', 'w', 'h', 'rot', 'size', 'textStretchBaseW', 'textStretchBaseH', 'textureBaseW', 'textureBaseH'];
export const withoutPose = (o: any) => { const r = { ...o }; for (const k of MOVES) delete r[k]; return r; };

/** 這個物件能不能自己一個圖層。不行的：看得到底下東西的玻璃、馬賽克（底下一動它就要重算）、影片、沉在圖案底下的 */
export function liftBlock(o: any, objects: any[], isBackdrop: (kind: any) => boolean, isVideo: (el: any) => boolean): string {
  if (!o) return '沒有選中';
  if (o.below) return '在圖案底下';
  if (o.type === 'shape' && isBackdrop(o.kind)) return '玻璃或馬賽克';
  const above = objects.filter(z => !z.below), at = above.findIndex(z => z.id === o.id);
  if (above.slice(at + 1).some(z => z.type === 'shape' && isBackdrop(z.kind))) return '上面有玻璃或馬賽克';
  if (objects.some(z => isVideo(z.img))) return '有影片';
  return '';
}

/** 物件要畫的範圍（畫布像素，可以超出頁面）。k＝一個作品單位幾個畫布像素；wide＝會發光或描邊散得比較開 */
export function liftWindow(o: { x: number; y: number; w: number; h: number; rot?: number }, k: number, wide: boolean) {
  const r = (o.rot || 0) * Math.PI / 180, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
  const bw = (o.w * c + o.h * s) * k, bh = (o.w * s + o.h * c) * k, pad = Math.max(o.w, o.h) * k * (wide ? .8 : .25) + 20;
  const cx = (o.x + o.w / 2) * k, cy = (o.y + o.h / 2) * k;
  const x = Math.floor(cx - bw / 2 - pad), y = Math.floor(cy - bh / 2 - pad);
  return { x, y, w: Math.ceil(cx + bw / 2 + pad) - x, h: Math.ceil(cy + bh / 2 + pad) - y };
}

/** 兩指縮放一次可以到幾倍（從 o 現在的大小算）。照片最小是畫布面積的 1/25、去背圖 1/100 而且最大剛好塞滿；
    文字最小字級是短邊的 4.3%、框最大到畫布的 1.2 倍；已經超過的不強迫改回來 */
export function pinchRange(o: any, page: { cw: number; ch: number } | null | undefined, alpha: boolean): { min: number; max: number } {
  const w = Math.max(1, o.w || 0), h = Math.max(1, o.h || 0), area = page ? Math.max(1, page.cw * page.ch) : 0;
  if (o.type === 'image') {
    if (alpha) { const min = page ? Math.min(1, Math.sqrt(area / 100 / Math.max(1, o.w * o.h))) : .15; return { min, max: page ? Math.max(min, Math.min(8, page.cw / w, page.ch / h)) : Math.max(min, 8) }; }
    const min = Math.min(1, Math.sqrt((page ? area / 25 : 1) / Math.max(1, o.w * o.h))); return { min, max: Math.max(min, 8) };
  }
  if (o.type === 'text' && page) {
    const min = o.size ? Math.min(1, Math.min(page.cw, page.ch) * .043 / Math.max(1e-6, o.size)) : .15;
    return { min, max: Math.max(min, 1, Math.min(8, page.cw * 1.2 / w, page.ch * 1.2 / h)) };
  }
  return { min: .15, max: 8 };
}

/** 從 base 縮放 k 倍、轉到 rot 之後的樣子；中心不動。文字用「放開後重新量框」的同一支量（框的固定留白不會跟著放大） */
export function pinchResult(base: any, k: number, rot: number, measure: (o: any) => { w: number; h: number } | null) {
  const plain = base.type === 'text' && !base.sym;
  const tw0 = plain ? base.textStretchBaseW || base.w : 0, th0 = plain ? base.textStretchBaseH || base.h : 0;
  let w = base.w * k, h = base.h * k, tw = tw0 * k, th = th0 * k;
  if (plain && base.size) {
    const box = measure({ ...base, size: base.size * k });
    if (box) { w = box.w * base.w / Math.max(1e-6, tw0); h = box.h * base.h / Math.max(1e-6, th0); tw = box.w; th = box.h; }
  }
  return { w, h, x: base.x + base.w / 2 - w / 2, y: base.y + base.h / 2 - h / 2, rot, ...(base.size ? { size: base.size * k } : null),
    ...(plain ? { textStretchBaseW: tw, textStretchBaseH: th } : null),
    textureBaseW: (base.textureBaseW || base.w) * k, textureBaseH: (base.textureBaseH || base.h) * k };
}

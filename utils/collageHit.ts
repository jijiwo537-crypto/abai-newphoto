/* 創意拼圖的點擊判定：點到哪一顆圖案、哪一個物件。從 CollageTool 的 checkHitHole／objectAt 原封搬出，網頁與原生（手勢）共用。 */
import { AROUND, FULL, layoutGeometry } from './collageGeometry';
import { isTextHole, holeGlyph, glyphInk } from './holeShapes';

export type HoleHitParams = { layout: any; holeType: string; customText: any; maskScale: number; canvasRatio: any; imageState: any;
  getHoleSize: (h: any) => number; isHoleFullyInsideMask: (h: any, s: number, maskW: number, maskH: number) => boolean };
/** (hx, hy) 有沒有點到圖案 h（offs：排版的照片／遮罩原點；clickedSide：點在哪一側） */
export function holeHit(hx: number, hy: number, h: any, offs: any, clickedSide: 'image' | 'mask' | undefined, p: HoleHitParams) {
  const { layout, holeType, customText, maskScale, canvasRatio, imageState, getHoleSize, isHoleFullyInsideMask } = p;
    const s = getHoleSize(h);
    const { mw, mh } = layoutGeometry(layout, imageState.baseW, imageState.baseH, maskScale, canvasRatio);

    const side = h.side || 'both';
    /* 並排排版：圖案只屬於自己那一側，但跨到另一側的那一半也要點得到 ——
       一律用它自己那一側的原點來判斷，不管手指落在哪一側。 */
    if (layout !== AROUND && layout !== FULL && side !== 'both') clickedSide = side;
    else if (clickedSide) {
      if (side !== 'both' && side !== clickedSide) {
        return false;
      }
    }

    if (isTextHole(holeType)) {
      const renderStr = holeGlyph(holeType, customText, h);
      /* 命中範圍跟著「看得見的那一塊」走，跟選取框畫的是同一個方框。
         墨水比字級小很多的字（例如 ⊹）不要縮到很難點，所以給個下限。 */
      const ink = glyphInk(holeType, renderStr, s);
      const tw = Math.max(ink.w, s * 0.55);
      const th = Math.max(ink.h, s * 0.55);

      const checkInRectImg = (ox: number, oy: number) => (hx >= ox + h.x - tw/2 && hx <= ox + h.x + tw/2 && hy >= oy + h.y - th/2 && hy <= oy + h.y + th/2);
      const checkInRectMask = (ox: number, oy: number) => (hx >= ox + h.x - tw/2 && hx <= ox + h.x + tw/2 && hy >= oy + h.y - th/2 && hy <= oy + h.y + th/2);

      if (clickedSide === 'image') {
        return checkInRectImg(offs.ix, offs.iy);
      } else if (clickedSide === 'mask') {
        return (layout === AROUND || isHoleFullyInsideMask(h, 1, mw, mh)) && checkInRectMask(offs.mx, offs.my);
      }

      const hitImg = (side === 'both' || side === 'image') && checkInRectImg(offs.ix, offs.iy);
      const hitMask = (side === 'both' || side === 'mask') && isHoleFullyInsideMask(h, 1, mw, mh) && checkInRectMask(offs.mx, offs.my);
      return hitImg || hitMask;
    } else {
      const checkInCircleImg = (ox: number, oy: number) => Math.hypot(hx - (h.x + ox), hy - (h.y + oy)) <= s / 2;
      const checkInCircleMask = (ox: number, oy: number) => Math.hypot(hx - (h.x + ox), hy - (h.y + oy)) <= s / 2;

      if (clickedSide === 'image') {
        return checkInCircleImg(offs.ix, offs.iy);
      } else if (clickedSide === 'mask') {
        return (layout === AROUND || isHoleFullyInsideMask(h, 1, mw, mh)) && checkInCircleMask(offs.mx, offs.my);
      }

      const hitImg = (side === 'both' || side === 'image') && checkInCircleImg(offs.ix, offs.iy);
      const hitMask = (side === 'both' || side === 'mask') && isHoleFullyInsideMask(h, 1, mw, mh) && checkInCircleMask(offs.mx, offs.my);
      return hitImg || hitMask;
    }
}

/** (x, y) 點到哪一個物件（後畫的在上面，先找）；anim：這一格的動畫狀態（沒播動畫時 null） */
export function objectAtIn(objects: any[], x: number, y: number, wantBelow: boolean, anim: any): any {
    const list=objects;
    for(let i=list.length-1;i>=0;i--){
      const o=list[i];
      if(!!o.below!==wantBelow)continue;
      const f:any=anim?.obj(o,i);
      if(f&&(f.k<=.002||f.a<=.004))continue;
      const kx=Math.max(.002,Math.abs((f?.k??1)*(f?.fx??1))),ky=Math.max(.002,Math.abs(f?.k??1));
      const cxo=o.x+o.w/2+(f?.dx??0)*o.w,cyo=o.y+o.h/2+(f?.dy??0)*o.h;
      const rad=-((o.rot||0)+(f?.rot??0))*Math.PI/180,dx0=x-cxo,dy0=y-cyo;
      const lx=(dx0*Math.cos(rad)-dy0*Math.sin(rad))/kx,ly=(dx0*Math.sin(rad)+dy0*Math.cos(rad))/ky;
      if(Math.abs(lx)<=o.w/2&&Math.abs(ly)<=o.h/2)return o;
    }
    return null;
}

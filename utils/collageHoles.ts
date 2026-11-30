/* 創意拼圖的圖案（挖洞）大小與「是否整顆在遮罩裡」：從 CollageTool 的 getHoleSize／isHoleFullyInsideMask 原封搬出。
   網頁（CollageTool 的 useCallback 包一層）與原生（共用核心組整張畫面）共用。 */
import { AROUND, FULL, aroundK } from './collageGeometry';
import { isTextHole, holeGlyph, glyphInk } from './holeShapes';

const AROUND_SCALE = aroundK(1 / 3);

export type HoleSizeParams = { holeSize: number; sizeJitter: number; globalScale?: number; layout: any };
export const holeSizeOf = (h: any, p: HoleSizeParams) => {
  const gs = p.globalScale || 1;
  const mappedHoleSize = 25 + (p.holeSize / 100) * 125;
  const baseSize = Math.max(25, mappedHoleSize + (h.randomFactor || 0) * p.sizeJitter);
  /* 四周包圍：中間那張照片是「等比例縮小」塞進畫布中間的，圖案要跟著一起縮。
     不跟著縮的話，同一個「大小」值在這裡會比別的排版大一大截 ——
     比例 1/3 時照片只有畫布的 0.6 倍，圖案卻照原尺寸畫，
     壓在照片上就是 1.67 倍大（主人說的「圖案異常變大」）。
     滑到滿版時這個倍率剛好是 1，跟其他排版完全一致。 */
  /* 但這個倍率要「固定」，不能跟著比例滑桿跑。
     跟著跑的話，調比例等於同時在調圖案大小 —— 滑桿一動整片圖案就一起
     脹縮，那不是這根滑桿該做的事。改成鎖在進入包圍排版時的預設比例
     （AROUND_SCALE），大小就只由「大小」滑桿決定，跟其他排版一樣。 */
  const k = p.layout === AROUND ? AROUND_SCALE : 1;
  return baseSize * gs * k * (h.localScale || 1);
};

export type HoleInsideParams = { layout: any; holeType: string; customText: any; sizeOf: (h: any) => number };
export const holeFullyInsideMask = (h: any, s: number, maskW: number, maskH: number, p: HoleInsideParams) => {
  // 自動產生的圖案照樣內縮；手動放的圖案在畫布邊緣裁掉，不會一碰到邊就整個消失
  if (h.manuallyPlaced) return true;
  /* 並排的四種（2～5）跟四周包圍一樣：圖案可以跨過遮罩的邊，跨出去的那一半由另一側畫
     （見 render 裡的 maskPlacements），所以不再因為沒完全落在遮罩裡就整顆拿掉。 */
  if (p.layout !== AROUND && p.layout !== FULL) return true;
  const sz = p.sizeOf(h) * s;
  const hx = h.x * s;
  const hy = h.y * s;

  if (isTextHole(p.holeType)) {
    const renderStr = holeGlyph(p.holeType, p.customText, h);
    // 量的是「看得見的那一塊」，跟畫出來的完全一致（不是另一支字型的前進寬度）
    const ink = glyphInk(p.holeType, renderStr, sz);
    const tw = ink.w, th = ink.h;
    return (
      hx - tw / 2 >= 0 &&
      hx + tw / 2 <= maskW &&
      hy - th / 2 >= 0 &&
      hy + th / 2 <= maskH
    );
  } else {
    const r = sz / 2;
    return (
      hx - r >= 0 &&
      hx + r <= maskW &&
      hy - r >= 0 &&
      hy + r <= maskH
    );
  }
};

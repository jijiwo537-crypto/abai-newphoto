/* 創意拼圖「隨機灑圖案」（從 CollageTool.generateRandomHoles 搬出來的純計算）：
   網頁 CollageTool 與原生拼圖畫面（共用核心）呼叫同一份，灑法一模一樣。
   rand 預設 Math.random；測試可以傳固定的亂數產生器。 */
import { AROUND, FULL, aroundK, layoutGeometry } from './collageGeometry';

const AROUND_SCALE = aroundK(1 / 3);   // 跟 CollageTool／collageHoles 一樣

export type HoleGenInput = {
  imageState: { baseW: number; baseH: number; globalScale: number };
  holeSize: number; layout: string; maskScale: number; canvasRatio: any; count: number;
};

export function randomHoles(inp: HoleGenInput, rand: () => number = Math.random): any[] {
  const { baseW, baseH, globalScale: gs } = inp.imageState;
  const mappedHoleSize = 25 + (inp.holeSize / 100) * 125;
  const s = mappedHoleSize * gs;
  /* 四周包圍時遮罩是整張畫布，圖案就單純隨機灑在整圈上 ——
     這種排版沒有「左右兩塊要對稱」的概念，所以一律 side: 'mask'。 */
  const lay = inp.layout;
  const around = lay === AROUND;
  /* 邊界安全距離。四周包圍時圖案灑在整張畫布上，只留半個圖案的話
     最外圈會有一半跑到畫面外，所以多留將近一個圖案的餘裕
     —— 但使用者自己拖出去仍然可以（那是刻意的）。
     四周包圍的圖案會跟著中間那張照片一起縮（見 getHoleSize），所以「灑得多開、離邊多遠」也要照縮過的大小算。 */
  const drawnS = around ? s * AROUND_SCALE : s;
  const p = around ? drawnS * 0.75 + 25 * gs : s / 2 + 25 * gs;
  const geo = layoutGeometry(lay, baseW, baseH, inp.maskScale, inp.canvasRatio);
  /* 並排的四種（2～5）也跟四周包圍一樣不再成對：圖案灑在整張畫布上，
     落在遮罩那一塊就是挖空、落在圖片那一塊就是實心（跨在交界上就一半一半）。 */
  const spread = lay !== FULL && !around;
  const fieldW = around ? geo.mw : spread ? geo.cw : geo.iw;
  const fieldH = around ? geo.mh : spread ? geo.ch : geo.ih;

  const newHoles: any[] = [];
  const count = Math.min(30, Math.max(0, inp.count));
  for (let i = 0; i < count; i++) {
    let att = 0, valid = false, hx = 0, hy = 0;
    while (!valid && att < 500) {
      hx = p + rand() * (fieldW - p * 2); hy = p + rand() * (fieldH - p * 2); valid = true;
      /* 並排排版：隨機灑的時候不放在交界上 —— 每一顆都完整落在自己那一塊裡、離那一塊的四邊至少 p
         （自己拖過去跨在交界上則可以）。 */
      if (spread) {
        const inImg = hx >= geo.ix && hx <= geo.ix + geo.iw && hy >= geo.iy && hy <= geo.iy + geo.ih;
        const bx = inImg ? geo.ix : geo.mx, by = inImg ? geo.iy : geo.my, bw = inImg ? geo.iw : geo.mw, bh = inImg ? geo.ih : geo.mh;
        if (hx - bx < p || bx + bw - hx < p || hy - by < p || by + bh - hy < p) { valid = false; att++; continue; }
      }
      for (const ex of newHoles) if (Math.hypot((ex.canvasX ?? ex.x) - hx, (ex.canvasY ?? ex.y) - hy) < drawnS * 1.2) { valid = false; break; }
      att++;
    }
    // 並排排版：看落在哪一塊，就換成那一塊自己的座標
    const onImage = spread && hx >= geo.ix && hx <= geo.ix + geo.iw && hy >= geo.iy && hy <= geo.iy + geo.ih;
    const ox = spread ? (onImage ? geo.ix : geo.mx) : 0, oy = spread ? (onImage ? geo.iy : geo.my) : 0;
    newHoles.push({
      id: rand().toString(36).substr(2, 9), x: hx - ox, y: hy - oy, canvasX: hx, canvasY: hy,
      randomFactor: rand() * 2 - 1, randomNumber: Math.floor(rand() * 10),
      /* 滿版沒有遮罩側，圖案全部屬於底圖；四周包圍全部在遮罩；並排看落在哪一塊 */
      side: lay === FULL ? 'image' : around ? 'mask' : onImage ? 'image' : 'mask',
    });
  }
  newHoles.forEach((h: any) => { delete h.canvasX; delete h.canvasY; });
  return newHoles;
}

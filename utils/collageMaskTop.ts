/* 創意拼圖：遮罩上方的圖案（四周包圍等排版）：從 components/CollageTool.tsx 原封搬出來。
   網頁（CollageTool）跟原生（共用核心 JavaScriptCore＋原生畫布）執行同一份，兩邊畫出來一定一樣。
   元件裡的狀態由呼叫端透過 env 傳進來；這個檔不碰 React。 */
import { isTextHole, holeGlyph, clipShapePieces } from './holeShapes';
import { AROUND } from './collageGeometry';
import { drawTextShape } from './collagePatternPaint';



/** 一點黑（擦洞用的圖樣：字符圖案走「填圖樣」那條畫法，邊緣跟補畫照片時逐像素相同） */
let blackDot: HTMLCanvasElement | null = null;
const blackPixel = () => {
  if (!blackDot) { blackDot = document.createElement('canvas'); blackDot.width = blackDot.height = 1; const g = blackDot.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, 1, 1); }
  return blackDot;
};
/** 一次畫面需要的元件狀態（CollageTool 的 renderScene 傳進來） */
export type makeMaskTopPainterEnv = { baseImg: any; imageTransform: any; linksFor: any; animRef: any; layout: any; maskScale: any; s: any; offs: any; belowBox: any; maskW: any; maskH: any; baseVidTok: any; photoRegion: any; isMain: any; swapHoverRef: any; holeType: any; customText: any; holeAngle: any; linkMode: any; linkColor: any; LINK_W: any; holes: any; hA: any; getHoleSize: any; holeOrder: any; holeTopCacheRef: any; ctx: any; rasterX: any; rasterY: any; vp: any; aroundBackdrop: any; holeBackdropCanvasRef: any; holeBdKeyRef: any; drawBase: any; aroundBdRef: any; maskPlacements: any; seamSplit: any; strokeLinks: any };

export function makeMaskTopPainter(env: makeMaskTopPainterEnv) {
  const { baseImg, imageTransform, linksFor, animRef, layout, maskScale, s, offs, belowBox, maskW, maskH, baseVidTok, photoRegion, isMain, swapHoverRef, holeType, customText, holeAngle, linkMode, linkColor, LINK_W, holes, hA, getHoleSize, holeOrder, holeTopCacheRef, ctx, rasterX, rasterY, vp, aroundBackdrop, holeBackdropCanvasRef, holeBdKeyRef, drawBase, aroundBdRef, maskPlacements, seamSplit, strokeLinks } = env;
    const drawMaskHolesOnTop = () => {
      const img = baseImg as any, t = imageTransform;
      if (!img || !t) return;
      /* ── 這一層跟物件在哪裡完全無關 ──────────────────────────────────
         它畫的是「遮罩上那些洞裡看得到的圖」＋ 遮罩側的連線。
         只由：照片與它的位移縮放、版面、遮罩大小、哪幾顆圖案在哪裡多大多斜、
         連線與顏色 決定。拖物件時這些一項都沒變，卻每一格都重畫一次 ——
         而且每個洞都要 clip 一次再貼一次圖，這正是「物件移到圖案底下之後
         拖起來超卡」的原因。
         現在先算簽名，一樣就把上一次畫好的整層直接貼回去。 */
      const maskLinksSig = linksFor('mask');
      const a0h = animRef.current;
      /* 12/21 第十九輪（整張由原生畫）：洞裡看到的照片在原生那一層 → 這裡不補畫照片，把蓋在洞上面的物件「擦掉」就好。
         擦掉一個半透明邊＝蓋上同樣濃淡的照片，算出來的顏色一樣；形狀走下面同一條畫法（只是貼照片換成塗黑、整層用擦的），邊緣才會逐像素相同。
         擦洞用的那一層跟物件在哪裡無關：做一次就一直沿用，拖物件時每一格只貼「物件蓋到的那一塊」 */
      const solo = isMain && !!(globalThis as any).__abaiLayerSolo?.(ctx.canvas);
      const paste = (c: HTMLCanvasElement, rx: number, ry: number, rw: number, rh: number) => {
        let x0 = rx, y0 = ry, x1 = rx + rw, y1 = ry + rh;
        if (solo && belowBox) { x0 = Math.max(x0, Math.floor(belowBox.x0)); y0 = Math.max(y0, Math.floor(belowBox.y0)); x1 = Math.min(x1, Math.ceil(belowBox.x1)); y1 = Math.min(y1, Math.ceil(belowBox.y1)); }
        if (x1 <= x0 || y1 <= y0) return;
        ctx.save();
        ctx.setTransform(rasterX, 0, 0, rasterY, -vp.x, -vp.y);
        ctx.globalAlpha = 1;
        if (solo) ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(c, x0 - rx, y0 - ry, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
        ctx.restore();
        // 自己有顏色的連線不是挖穿的：擦完洞再畫上去
        if (solo && linkColor && maskLinksSig.length) {
          ctx.save();
          ctx.beginPath(); ctx.rect(x0, y0, x1 - x0, y1 - y0); ctx.clip();
          ctx.strokeStyle = linkColor;
          strokeLinks(ctx, maskLinksSig, offs.mx, offs.my);
          ctx.restore();
        }
      };
      const sigTop = `${layout}|${maskScale}|${s.toFixed(4)}|${offs.cw}x${offs.ch}|${offs.mx},${offs.my}`
        + `|${solo ? 'cut' : ''}|B${belowBox && !solo ? [belowBox.x0, belowBox.y0, belowBox.x1, belowBox.y1].map(v => Math.round(v)).join(',') : ''}`
        + `|${maskW}x${maskH}|${t.x},${t.y},${t.w},${t.h}|${(img as any).src || ''}|${baseVidTok}|${JSON.stringify(photoRegion)}|${isMain?JSON.stringify(swapHoverRef.current):''}`
        + `|${holeType}|${isTextHole(holeType) ? customText : ''}|${holeAngle}|${linkMode}|${linkColor || ''}`
        + `|${LINK_W.toFixed(3)}`
        + '|H' + holes.map(h => {
          const A = hA(h);
          return `${h.id},${A.on ? 1 : 0},${(A.x * s).toFixed(1)},${(A.y * s).toFixed(1)},`
            + `${(getHoleSize(h) * A.k * s).toFixed(1)},${((h.angle !== undefined ? h.angle : holeAngle) + A.rot).toFixed(1)},${h.side || 'both'}`;
        }).join(';')
        + '|L' + maskLinksSig.map(pr => {
          const pa = hA(pr[0]), pb = hA(pr[1]);
          const local = a0h ? a0h.link(holeOrder.get(pr[0].id) ?? 0, holeOrder.get(pr[1].id) ?? 0) : 1;
          return `${pa.x.toFixed(1)},${pa.y.toFixed(1)},${pb.x.toFixed(1)},${pb.y.toFixed(1)},${local.toFixed(3)}`;
        }).join(';');
      const hit = isMain ? holeTopCacheRef.current : null;
      if (hit && hit.key === sigTop) { paste(hit.c, hit.rx, hit.ry, hit.rw, hit.rh); return; }
      /* 洞裡看到的就是墊在遮罩底下那張放大的圖：先畫成一張，再一個洞一個洞貼回去。
         這張要重複使用 —— 播動畫時一秒會走 30 次，每次 new 一張幾百萬像素的
         畫布，記憶體會被灌爆（就是「播一播閃退回主畫面」）。 */
      /* 四周包圍：洞裡看到的就是上面那張底圖，跟 drawBackdropAround 同一份
         （所以那邊算過就直接拿來用，不必再縮一次原圖）。 */
      let bd: HTMLCanvasElement | null = null;
      if (solo) { /* 照片在原生那一層，不用準備 */ }
      else if (layout === AROUND) {
        bd = aroundBackdrop();
        if (!bd) return;
      } else {
        bd = isMain ? holeBackdropCanvasRef.current : document.createElement('canvas');
        const bdW = Math.max(1, Math.round(offs.cw)), bdH = Math.max(1, Math.round(offs.ch));
        /* 這張「洞裡看到的圖」只跟照片、照片的位移縮放、版面與畫布倍率有關 ——
           跟物件在哪裡完全無關。原本每畫一格都要把整張原圖重新縮進來一次
           （幾百萬像素），所以只要有一個 below 的物件，拖它就會變得很卡。
           改成記住上次是用什麼參數畫的，一樣就直接沿用。 */
        const bdKey = `${bdW}x${bdH}|${layout}|${maskW}x${maskH}|${offs.mx},${offs.my}|`
          + `${t.x},${t.y},${t.w},${t.h}|${s}|${(img as any).src || ''}|${baseVidTok}`;
        const fresh = !isMain || holeBdKeyRef.current !== bdKey
          || bd.width !== bdW || bd.height !== bdH;
        if (fresh) {
          if (bd.width !== bdW || bd.height !== bdH) { bd.width = bdW; bd.height = bdH; }
          else bd.getContext('2d')?.clearRect(0, 0, bdW, bdH);
          const g = bd.getContext('2d');
          if (!g) return;
          // 並排的四種：遮罩那一塊底下就是同一張圖，位置跟 drawBackdrop 一致
          g.save();
          g.beginPath(); g.rect(offs.mx, offs.my, maskW, maskH); g.clip();
          drawBase(g, img, offs.mx + t.x * s, offs.my + t.y * s, t.w * s, t.h * s);
          g.restore();
          if (isMain) { aroundBdRef.current = null; holeBdKeyRef.current = bdKey; }
        }
      }
      /* 畫在自己的一層上，畫完再整層貼回去 —— 這樣才能把成品留下來重複用。
         尺寸跟目標畫布一樣，位置就完全對得上。 */
      /* 只開「真的畫得到東西的那一塊」那麼大：遮罩側那些洞 ＋ 遮罩側的連線，
         各自往外留一點餘裕。放大之後整張畫布有三千多萬像素，
         但真正有洞的那一塊通常只有其中一小部分。 */
      let tx0 = Infinity, ty0 = Infinity, tx1 = -Infinity, ty1 = -Infinity;
      holes.forEach(h => {
        const A = hA(h);
        if (!A.on) return;
        const sz = getHoleSize(h) * A.k * s;
        maskPlacements(h, sz, A.x * s, A.y * s).forEach(([dx, dy]) => {
          const hx = A.x * s + dx + offs.mx, hy = A.y * s + dy + offs.my;
          tx0 = Math.min(tx0, hx - sz); ty0 = Math.min(ty0, hy - sz);
          tx1 = Math.max(tx1, hx + sz); ty1 = Math.max(ty1, hy + sz);
        });
      });
      maskLinksSig.forEach(pr => {
        const pa = hA(pr[0]), pb = hA(pr[1]);
        const pad = LINK_W * 4;
        [pa, pb].forEach(q => {
          tx0 = Math.min(tx0, q.x * s + offs.mx - pad); ty0 = Math.min(ty0, q.y * s + offs.my - pad);
          tx1 = Math.max(tx1, q.x * s + offs.mx + pad); ty1 = Math.max(ty1, q.y * s + offs.my + pad);
        });
      });
      if (!Number.isFinite(tx0)) return;      // 這一側完全沒有洞，什麼都不用畫
      /* 只補畫「置底物件真的蓋到」的那一塊 —— 其他地方本來就沒被蓋住，
         補畫過去畫出來的跟原本一模一樣，純粹是白花時間（見 belowBox）。 */
      if (belowBox && !solo) {
        tx0 = Math.max(tx0, belowBox.x0); ty0 = Math.max(ty0, belowBox.y0);
        tx1 = Math.min(tx1, belowBox.x1); ty1 = Math.min(ty1, belowBox.y1);
        if (!(tx1 > tx0 && ty1 > ty0)) return;   // 完全沒有交集
      }
      const rx0 = Math.max(0, Math.floor(tx0)), ry0 = Math.max(0, Math.floor(ty0));
      const rw0 = Math.min(Math.round(offs.cw), Math.ceil(tx1)) - rx0;
      const rh0 = Math.min(Math.round(offs.ch), Math.ceil(ty1)) - ry0;
      if (rw0 <= 0 || rh0 <= 0) return;
      /* 這一塊真的太大時就不開暫存層、直接畫在目標上（跟以前一樣）。
         寧可慢一點，也不要為了快取去配置上百 MB 的畫布。 */
      const TOP_CAP = 12_000_000;
      const useLayer = isMain && rw0 * rh0 <= TOP_CAP;
      let topCv: HTMLCanvasElement | null = null;
      let ctx2 = ctx;
      if (useLayer) {
        const prev = holeTopCacheRef.current;
        topCv = prev ? prev.c : document.createElement('canvas');
        const need = (v: number) => Math.max(64, Math.ceil(v / 64) * 64);
        if (topCv.width < rw0 || topCv.height < rh0
            || topCv.width > need(rw0) + 256 || topCv.height > need(rh0) + 256) {
          topCv.width = need(rw0); topCv.height = need(rh0);
        }
        const tctx = topCv.getContext('2d');
        if (!tctx) return;
        ctx2 = tctx as CanvasRenderingContext2D;
        ctx2.setTransform(1, 0, 0, 1, 0, 0);
        ctx2.globalAlpha = 1;
        ctx2.globalCompositeOperation = 'source-over';
        ctx2.clearRect(0, 0, rw0, rh0);
        // 整個座標系往回平移，畫出來的位置才會落在這張小畫布上
        ctx2.setTransform(1, 0, 0, 1, -rx0, -ry0);
      }
      const direct = solo && !useLayer;   // 太大、不開暫存層：直接在主畫布上擦（只擦物件蓋到的那一塊）
      if (direct) {
        ctx.save();
        if (belowBox) { ctx.beginPath(); ctx.rect(belowBox.x0, belowBox.y0, belowBox.x1 - belowBox.x0, belowBox.y1 - belowBox.y0); ctx.clip(); }
        ctx.globalCompositeOperation = 'destination-out';
      }
      /* createPattern 會把來源畫布整張複製一份 —— 幾百萬像素，每格一次很傷。
         只有「文字類的圖案」與「補畫連線」才用得到它，沒有就不要做。 */
      const maskLinks = maskLinksSig;
      const needPat = isTextHole(holeType) || (maskLinks.length > 0 && !linkColor);
      const pat = needPat ? (solo ? ctx2.createPattern(blackPixel(), 'repeat') : ctx2.createPattern(bd!, 'no-repeat')) : null;
      holes.forEach(h => {
        const A = hA(h);
        if (!A.on) return;
        const sz = getHoleSize(h) * A.k * s;
        const ang2 = (h.angle !== undefined ? h.angle : holeAngle) + A.rot;
        // 跟 drawMaskLayer 同一套位置（maskPlacements），而且只補在遮罩那一塊裡
        maskPlacements(h, sz, A.x * s, A.y * s).forEach(([dx, dy]) => {
        const hx = A.x * s + dx + offs.mx, hy = A.y * s + dy + offs.my;
        if (isTextHole(holeType)) {
          if (pat) {
            ctx2.save();
            if (seamSplit) { ctx2.beginPath(); ctx2.rect(offs.mx, offs.my, maskW, maskH); ctx2.clip(); }
            drawTextShape(ctx2, holeType, holeGlyph(holeType, customText, h), hx, hy, sz, pat, false, ang2);
            ctx2.restore();
          }
          return;
        }
        ctx2.save();
        if (seamSplit) { ctx2.beginPath(); ctx2.rect(offs.mx, offs.my, maskW, maskH); ctx2.clip(); }
        ctx2.translate(hx, hy);
        ctx2.rotate(ang2 * Math.PI / 180);
        ctx2.translate(-hx, -hy);
        /* 轉圈圈每一根濃淡不同，要一根一根剪、一根一根貼（clipShapePieces） */
        clipShapePieces(ctx2, holeType, hx, hy, sz, () => {
          /* 形狀可以轉，但貼進去的圖不能跟著轉 —— 先把旋轉拿掉再貼。
             這裡不能重設成「單位矩陣」：開了暫存層的時候，整個座標系本來就
             往回平移了 (-rx0, -ry0)，重設成單位矩陣會讓貼上去的圖整個偏移
             (rx0, ry0) —— 剪裁範圍還在原位，所以幾乎什麼都貼不進去，
             整層等於空的。那正是「物件怎麼往下移都壓不到遮罩區的圖案下面」的原因：
             補畫這一層根本沒畫出東西。要還原成「這一層自己的原點」。 */
          ctx2.setTransform(1, 0, 0, 1, useLayer ? -rx0 : -vp.x, useLayer ? -ry0 : -vp.y);
          /* 只貼這個洞蓋得到的那一小塊。不整張貼（幾百萬像素）再靠 clip 蓋掉，
             一個洞一次、十幾個洞就是十幾次。剪裁範圍本來就把外面擋掉了，
             所以貼出來的像素完全一樣。 */
          const r0 = sz;   // 旋轉之後最遠也不會超過 sz（半徑 0.71×sz）
          const sx0 = Math.max(0, Math.floor(hx - r0)), sy0 = Math.max(0, Math.floor(hy - r0));
          const sx1 = Math.min(Math.max(1, Math.round(offs.cw)), Math.ceil(hx + r0)), sy1 = Math.min(Math.max(1, Math.round(offs.ch)), Math.ceil(hy + r0));
          if (sx1 > sx0 && sy1 > sy0) {
            if (solo) { ctx2.fillStyle = '#000'; ctx2.fillRect(sx0, sy0, sx1 - sx0, sy1 - sy0); }
            else ctx2.drawImage(bd!, sx0, sy0, sx1 - sx0, sy1 - sy0, sx0, sy0, sx1 - sx0, sy1 - sy0);
          }
        });
        ctx2.restore();
        });
      });
      if (maskLinks.length && (solo ? !linkColor : linkColor || pat)) {
        /* 連線也要一起補畫，不然 below 的物件會壓在線上面。
           沒有自己指定顏色時，線的「顏色」就是墊在遮罩底下那張照片
           （遮罩那一層是把線挖穿的），也就是上面這顆 pattern。
           pattern 是釘在「畫的當下那個座標系」上的 —— 如果這裡為了對上
           線的座標，先把座標系推到遮罩原點再描線，於是 pattern 也跟著位移了
           (offs.mx, offs.my)。上下並排時那正好是一整張照片的高度，
           取到的是那張圖上完全空白的地方 → 等於拿透明色描線 → 什麼都沒畫出來。
           畫面上看到的就是「物件明明置底了，連線還是被它蓋住」。
           改成不推座標系、直接把線平移過去畫，pattern 就跟照片對得上了。 */
        ctx2.save();
        ctx2.strokeStyle = linkColor || (pat as CanvasPattern);
        strokeLinks(ctx2, maskLinks, offs.mx, offs.my);
        ctx2.restore();
      }
      if (direct) {
        ctx.globalCompositeOperation = 'source-over';
        if (linkColor && maskLinks.length) { ctx.strokeStyle = linkColor; strokeLinks(ctx, maskLinks, offs.mx, offs.my); }
        ctx.restore();
      }
      // 整層貼回目標，並留一份給下一格用
      if (useLayer && topCv) {
        ctx2.setTransform(1, 0, 0, 1, 0, 0);
        paste(topCv, rx0, ry0, rw0, rh0);
        holeTopCacheRef.current = { key: sigTop, c: topCv, rx: rx0, ry: ry0, rw: rw0, rh: rh0 };
      } else if (isMain) {
        holeTopCacheRef.current = null;   // 這一趟沒留成品，下一格要重畫
      }
      if (!isMain && bd) bd.width = 0;
    };
  return { drawMaskHolesOnTop };
}

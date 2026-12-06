/* 由 components/GridLayoutTool.tsx 搬出（scripts 搬移工具）：純繪圖／幾何，不碰 React，網頁與原生共用 */
import { FANCY_KINDS, isFancyKind, fancyGeometry, fancyFixedFrame } from './fancyShapes';
import { SCORE_KINDS, scoreKindOf } from './scoreShapes';
import { BUBBLE_KINDS, isNewBubbleKind } from './bubbleShapes';
import { radialParts, radialPartD, spinnerAlpha } from './heartShapes';
import { isBlurShape, drawBlurredShape } from './blurShapes';
import { isBackdropMask, maskGeometry } from './backdropMasks';
import { isTextHole, drawHoleShape } from './holeShapes';
import { TRACK_SQUARE_KINDS, trackSquareCenters, STITCH_LINE_KINDS, shapePathD } from './shapePaths';
import { isFrameShape } from './frameShapes';


/**
 * 仿射擠壓會讓轉角變尖。固定的 miter limit 會在手勢進行到一半時把轉角切平，所以依變形的條件數放寬。
 * 只影響接角，不改物件的路徑、大小或吸附幾何
 */
export const shapeMiterLimit = (w: number, h: number, base = 4) =>
  base * Math.max(1, Math.max(Math.abs(w), Math.abs(h)) / Math.max(0.001, Math.min(Math.abs(w), Math.abs(h))));

/* 圖形「真正畫出來的墨水」外接框（選取框貼齊用，兩個拼圖工具共用）。
   跟畫面同一組繪製呼叫：同一條路徑、同一種接角與 miter 上限、外描邊、
   複合圖形本體，在離屏畫一次再掃 alpha。一種外形設定只量一次。
   o 的欄位：kind／hole／text／filled／w／h／lineW／lineBase（線寬基準的長邊）／
   strokeW／innerSize／outlineWidth／textureBaseW／textureBaseH。回傳物件框座標。 */
export const shapeInkCache = new Map<string, { x: number; y: number; w: number; h: number } | null>();
export const measureShapeInk = (o: any): { x: number; y: number; w: number; h: number } | null => {
  if (!(o?.w > 0) || !(o?.h > 0) || typeof document === 'undefined' || SPECIAL_LINE_KINDS.has(o.kind) || GRID_SHAPE_KINDS.has(o.kind)) return null;
  /* 可以「隨機排列」的花式排列：選中框固定是整個貼圖框（不貼著星星量）——
     每次隨機星星位置都不同，貼著量的話框會一直變形、變大變小 */
  if (fancyFixedFrame(o.kind)) return { x: 0, y: 0, w: o.w, h: o.h };
  /* 其他花式排列：直接用每顆星星的位置、大小算外框（每顆都是已知的星形），不用畫出來逐像素量 ——
     逐像素量要先畫一整張再讀回像素，新增的那一下會頓一下 */
  if (isFancyKind(o.kind)) {
    const { stars, lines } = fancyGeometry(scoreKindOf(o.kind, o.scoreSeed), o.w, o.h, o.textureBaseW || o.w, o.textureBaseH || o.h);
    if (!stars.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const st of stars) for (let i = 0; i < 10; i += 2) {   // 五個尖角就是外框
      const t = -Math.PI / 2 + st.rot + i * Math.PI / 5, x = st.x + Math.cos(t) * st.r, y = st.y + Math.sin(t) * st.r;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    for (const l of lines) { x0 = Math.min(x0, l.x1, l.x2); y0 = Math.min(y0, l.y1, l.y2); x1 = Math.max(x1, l.x1, l.x2); y1 = Math.max(y1, l.y1, l.y2); }
    const pad = (o.strokeW || 0) / 2;
    return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
  }
  if (isBackdropMask(o.kind)) {
    // 遮罩是解析式裁切：方形／圓形就是整個框，星形是那十個頂點的外接框。
    if (maskGeometry(o.kind, o) !== 'star') return { x: 0, y: 0, w: o.w, h: o.h };
    const pts = Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .45 : 1; return [Math.cos(a) * r, Math.sin(a) * r]; });
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return { x: (Math.min(...xs) + 1) / 2 * o.w, y: (Math.min(...ys) + 1) / 2 * o.h, w: (Math.max(...xs) - Math.min(...xs)) / 2 * o.w, h: (Math.max(...ys) - Math.min(...ys)) / 2 * o.h };
  }
  // 邊框類一定是整個框（不用逐像素量；擠壓時每一格都會量到，量一次就要好幾毫秒）
  /* 模糊類：逐像素量要先把整顆糊一次再讀回像素，壓扁時每一個新的長寬比都要重量一次 —— 擠壓卡頓的主因。
     改成只在正方形量一次（快取），再照現在的長寬換算回來；擠壓時完全不用再量。 */
  if (isBlurShape(o.kind) && Math.abs(o.w - o.h) > 1e-6) {
    const u = measureShapeInk({ ...o, w: 100, h: 100, textureBaseW: 100, textureBaseH: 100, lineBase: 100 });
    return u && { x: u.x / 100 * o.w, y: u.y / 100 * o.h, w: u.w / 100 * o.w, h: u.h / 100 * o.h };
  }
  if (isFrameShape(o.kind)) return { x: 0, y: 0, w: o.w, h: o.h };
  // 星芒的芒尖、柔光是淡淡散開的，量墨水會把框撐得比看到的大；選取框就用它自己的框
  if (o.kind === 'hole' && String(o.hole || '').startsWith('sb-')) return { x: 0, y: 0, w: o.w, h: o.h };
  const long = Math.max(o.w, o.h), base = (o.lineBase || long);
  const key = JSON.stringify([o.kind, o.scoreSeed, o.hole, o.text, o.hole === 'random-num' ? o.id : '', o.miterLimit, !!o.filled, Math.round(o.w / o.h * 1e4), o.lineW ?? 6, Math.round(base / long * 1e4),
    Math.round((o.textureBaseW || o.w) / o.w * 1e3), Math.round((o.textureBaseH || o.h) / o.h * 1e3), o.strokeW || 0, o.innerSize, o.outlineWidth]);
  /* 快取存的是「長邊＝1」的比例：key 只看長寬比，同比例、不同大小的圖形共用同一份，
     取出來再乘回這顆的長邊（直接存物件座標的話，換一顆大小不同的就套到別人的框）。 */
  const scaled = (u: { x: number; y: number; w: number; h: number } | null) =>
    u && { x: u.x * long, y: u.y * long, w: u.w * long, h: u.h * long };
  if (shapeInkCache.has(key)) return scaled(shapeInkCache.get(key)!);
  let ink: { x: number; y: number; w: number; h: number } | null = null;
  try {
    /* 量的解析度跟著「短邊」走（短邊 480px，長邊最多 2400px）：
       只拉長一個方向時（箭身長度），另一個方向的取樣格子不變，邊緣才不會每格亂跳。 */
    const solid = o.filled && o.kind !== 'line';
    // 字形圖案可能比它的框寬好幾倍（`<333`）
    const glyph = o.kind === 'hole' && isTextHole(o.hole || '');
    /* 留白：外框線的尖角（miter）才會凸出框外。miter 上限跟長寬比成正比，壓得很扁時
       留白會變成長邊那麼大，畫布一下就幾千萬像素 —— 擠壓到很扁時每一格卡好幾百毫秒的原因。
       實心又沒描邊的圖形不會有線凸出去，只留一點點；其他照舊，但整張畫布限制在 100 萬像素內（畫面上的圖形頂多幾百像素寬，精度仍遠小於一個螢幕像素）。 */
    const dims = (k: number) => {
      const bw = o.w * k, bh = o.h * k, unit = base * k / 160;
      const lw = Math.max(0.4 * k, (o.lineW ?? 6) * unit), sw = Math.min(8, Math.max(0, o.strokeW || 0)) * unit;
      const plainSolid = solid && !(sw > 0) && o.kind !== 'hole';
      const pad = Math.ceil(glyph ? Math.max(bw, bh) * 1.6 : plainSolid ? 8 : Math.min(Math.max(bw, bh), lw * shapeMiterLimit(bw, bh)) + sw * 2 + 8);
      return { k, bw, bh, unit, lw, sw, pad, area: (bw + pad * 2) * (bh + pad * 2) };
    };
    let dm = dims(Math.min(480 / Math.min(o.w, o.h), 2400 / long));
    for (let i = 0; i < 3 && dm.area > 1e6; i++) dm = dims(dm.k * Math.sqrt(1e6 / dm.area) * 0.98);
    const { k, bw, bh, unit, lw, sw, pad } = dm;
    const cv = document.createElement('canvas'); cv.width = Math.ceil(bw + pad * 2); cv.height = Math.ceil(bh + pad * 2);
    const g = cv.getContext('2d', { willReadFrequently: true });
    if (g) {
      g.translate(pad, pad); g.fillStyle = g.strokeStyle = '#fff';
      // 兩個場景繪製在畫每種形狀前都設同樣的接角狀態
      g.lineJoin = 'miter'; g.lineCap = 'butt'; g.miterLimit = o.miterLimit ?? shapeMiterLimit(bw, bh); g.lineWidth = lw;
      if (o.kind === 'hole') {
        g.translate(bw / 2, bh / 2);
        drawHoleShape(g, { ...o, glow: 0, dots: false, tex: 'none', lineUnit: unit, textureBaseW: (o.textureBaseW || o.w) * k, textureBaseH: (o.textureBaseH || o.h) * k }, bw, bh, shapeGlowBlurs(bw, bh).map(() => 0));
      } else {
        const path = new Path2D(shapePathD(scoreKindOf(o.kind, o.scoreSeed), bw, bh, (o.textureBaseW || o.w) * k, (o.textureBaseH || o.h) * k));
        if (sw > 0) {
          g.save(); g.lineJoin = 'round'; g.miterLimit = 2; g.lineWidth = solid ? sw * 2 : lw + sw * 2;
          if (SPECIAL_LINE_KINDS.has(o.kind)) g.lineCap = 'square';
          // 選中框的小方塊是方的，描邊轉角也要是直角（其他圖形維持圓角）
          if (TRACK_SQUARE_KINDS.has(o.kind as string)) { g.lineJoin = 'miter'; g.miterLimit = 4; }
          if (!strokeCompositeShape(g, o.kind, bw, bh, o.innerSize)) g.stroke(path);
          g.restore();
        }
        if (solid) drawFeatheredShapeBody(g, scoreKindOf(o.kind, o.scoreSeed), bw, bh, undefined, '#fff', undefined, '#fff', { innerSize: o.innerSize, outlineWidth: o.outlineWidth, baseW: (o.textureBaseW || o.w) * k, baseH: (o.textureBaseH || o.h) * k });
        else strokeOutlineBody(g, path, o.kind, bw, bh, (o.textureBaseW || o.w) * k, (o.textureBaseH || o.h) * k, { w: sw, color: '#fff' });
      }
      const { data } = g.getImageData(0, 0, cv.width, cv.height);
      let x0 = cv.width, y0 = cv.height, x1 = -1, y1 = -1;
      for (let y = 0; y < cv.height; y++) for (let x = 0, i = y * cv.width * 4 + 3; x < cv.width; x++, i += 4)
        if (data[i] > 6) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 >= x0 && y1 >= y0) {
        /* 邊緣只量到整格像素的話，圖形一變長（箭身長度滑桿）量的比例就跟著變，
           上下邊每一格在相鄰兩排像素之間跳 —— 選取框跟下面那排白色鍵就一直抖。
           最外那一排抗鋸齒像素的透明度就是它被蓋住的比例，拿來補上不到一格的位置。 */
        const cover = (xa: number, xb: number, ya: number, yb: number) => {
          let m = 0;
          for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) { const a = data[(y * cv.width + x) * 4 + 3]; if (a > m) m = a; }
          return m / 255;
        };
        const fx0 = x0 + 1 - cover(x0, x0, y0, y1), fx1 = x1 + cover(x1, x1, y0, y1);
        const fy0 = y0 + 1 - cover(x0, x1, y0, y0), fy1 = y1 + cover(x0, x1, y1, y1);
        const u = k * long;
        ink = { x: (fx0 - pad) / u, y: (fy0 - pad) / u, w: (fx1 - fx0) / u, h: (fy1 - fy0) / u };
      }
    }
    cv.width = cv.height = 1;
  } catch { ink = null; }
  shapeInkCache.set(key, ink);
  if (shapeInkCache.size > 256) shapeInkCache.delete(shapeInkCache.keys().next().value!);
  return scaled(ink);
};

/** 描邊（外描邊）的寬度與顏色；寬度 0＝沒有描邊 */
export type TrackOutline = { w: number; color: string } | null | undefined;
/** 外框類的選中框：線畫完之後，最後再把每個小方塊疊在最上面 ——
    有描邊的話，每個方塊先墊一個大一圈的描邊色方塊，所以每個方塊四周都有自己的一圈描邊，
    連跟線條接起來的地方也會有一條描邊把方塊和線隔開。其他圖形什麼都不做。
    方塊的大小＝路徑上那個方塊外框再加半條線寬（跟描線描出來的大小一樣）。 */
export const fillTrackSquares = (ctx: CanvasRenderingContext2D, kind: string | undefined, w: number, h: number, gbw = w, gbh = h,
  lw = ctx.lineWidth, outline?: TrackOutline) => {
  if (!kind || !TRACK_SQUARE_KINDS.has(kind)) return;
  const hs = Math.min(gbw, gbh) * 0.05 + lw / 2;
  const sq = (half: number) => {
    const p = new Path2D();
    for (const [x, y] of trackSquareCenters(kind, w, h)) p.rect(x - half, y - half, half * 2, half * 2);
    return p;
  };
  ctx.save();
  ctx.setLineDash([]);
  if (outline && outline.w > 0) { ctx.fillStyle = outline.color; ctx.fill(sq(hs + outline.w)); }
  ctx.fillStyle = ctx.strokeStyle;
  ctx.fill(sq(hs));
  ctx.restore();
};
/** 外框類圖形的本體：描線（選中框再把小方塊疊上去） */
/* 把只有 M／L／A／Z 的路徑（對話框）攤平成折線，每段不超過 step */
const flattenSubpath = (d: string, step: number) => {
  const t = d.match(/[MLAZ]|-?[\d.]+(?:e-?\d+)?/gi) || [];
  const pts: [number, number][] = []; let i = 0, cx = 0, cy = 0, closed = false;
  const num = () => parseFloat(t[i++]);
  const lineTo = (x: number, y: number) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x - cx, y - cy) / step));
    for (let k = 1; k <= n; k++) pts.push([cx + (x - cx) * k / n, cy + (y - cy) * k / n]);
    cx = x; cy = y;
  };
  while (i < t.length) {
    const c = t[i++].toUpperCase();
    if (c === 'M') { cx = num(); cy = num(); pts.push([cx, cy]); }
    else if (c === 'L') lineTo(num(), num());
    else if (c === 'Z') closed = true;
    else if (c === 'A') {
      let rx = Math.abs(num()), ry = Math.abs(num()); const rot = num() * Math.PI / 180, large = num(), sweep = num(), x = num(), y = num();
      const co = Math.cos(rot), si = Math.sin(rot);
      const dx = (cx - x) / 2, dy = (cy - y) / 2, x1 = co * dx + si * dy, y1 = -si * dx + co * dy;
      const lam = x1 * x1 / (rx * rx) + y1 * y1 / (ry * ry); if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
      const sgn = large === sweep ? -1 : 1;
      const num2 = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
      const f = sgn * Math.sqrt(Math.max(0, num2 / (rx * rx * y1 * y1 + ry * ry * x1 * x1)));
      const cxp = f * rx * y1 / ry, cyp = -f * ry * x1 / rx;
      const ecx = co * cxp - si * cyp + (cx + x) / 2, ecy = si * cxp + co * cyp + (cy + y) / 2;
      const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
      const th1 = ang(1, 0, (x1 - cxp) / rx, (y1 - cyp) / ry);
      let dth = ang((x1 - cxp) / rx, (y1 - cyp) / ry, (-x1 - cxp) / rx, (-y1 - cyp) / ry);
      if (!sweep && dth > 0) dth -= Math.PI * 2; else if (sweep && dth < 0) dth += Math.PI * 2;
      const n = Math.max(2, Math.ceil(Math.abs(dth) * Math.max(rx, ry) / step));
      for (let k = 1; k <= n; k++) {
        const a = th1 + dth * k / n, ex = rx * Math.cos(a), ey = ry * Math.sin(a);
        pts.push([ecx + co * ex - si * ey, ecy + si * ex + co * ey]);
      }
      cx = x; cy = y;
    }
  }
  if (closed && pts.length > 1) { const [x0, y0] = pts[0]; if (Math.hypot(cx - x0, cy - y0) > 1e-6) lineTo(x0, y0); }
  return pts;
};
let hitCtx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
const bubbleOutlineCache = new Map<string, Path2D>();
/** 空心對話框：本體、尾巴、小圓是互相重疊的幾塊，直接描線會在重疊的地方畫出裡面的線（發光也會）。
    這裡算出整個對話框真正的外輪廓（每一塊只留「不在其他塊裡面」的那段邊，交界點用二分法找準），只描這條 */
export const bubbleOutlinePath = (d: string, w: number, h: number): Path2D | null => {
  const hit = bubbleOutlineCache.get(d); if (hit) return hit;
  if (!hitCtx) {
    try { hitCtx = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1).getContext('2d') : document.createElement('canvas').getContext('2d'); }
    catch { hitCtx = null; }
    if (!hitCtx) return null;
  }
  const g = hitCtx;
  const subs = d.split(/(?=M)/).map(v => v.trim()).filter(Boolean);
  const paths = subs.map(v => new Path2D(v));
  const step = Math.max(w, h) / 400;
  const out = new Path2D();
  subs.forEach((sd, i) => {
    const pts = flattenSubpath(sd, step);
    const inside = (x: number, y: number) => paths.some((p, j) => j !== i && g.isPointInPath(p, x, y, 'nonzero'));
    const ins = pts.map(([x, y]) => inside(x, y));
    if (!ins.some(Boolean)) { out.addPath(new Path2D(sd)); return; }
    const cross = (a: [number, number], b: [number, number], aIn: boolean): [number, number] => {
      let lo = 0, hi = 1;
      for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; const v = inside(a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m); if (v === aIn) lo = m; else hi = m; }
      const m = (lo + hi) / 2; return [a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m];
    };
    // 從一個在裡面的點開始繞一圈，外面的連續幾段各成一條線
    const n = pts.length - 1;  // 最後一點＝第一點（封閉）
    const s0 = ins.findIndex(Boolean);
    let open = false;
    for (let k = 1; k <= n; k++) {
      const a = pts[(s0 + k - 1) % n], b = pts[(s0 + k) % n], aIn = ins[(s0 + k - 1) % n], bIn = ins[(s0 + k) % n];
      if (aIn && !bIn) { const c = cross(a, b, true); out.moveTo(c[0], c[1]); out.lineTo(b[0], b[1]); open = true; }
      else if (!aIn && !bIn && open) out.lineTo(b[0], b[1]);
      else if (!aIn && bIn && open) { const c = cross(a, b, false); out.lineTo(c[0], c[1]); open = false; }
    }
  });
  if (bubbleOutlineCache.size > 200) bubbleOutlineCache.clear();
  bubbleOutlineCache.set(d, out);
  return out;
};
export const strokeShapePath = (ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, path: Path2D, kind: string | undefined,
  w: number, h: number, gbw = w, gbh = h) => {
  if (!kind || !BUBBLE_KINDS.includes(kind)) { ctx.stroke(path); return; }
  const d = shapePathD(kind, w, h, gbw, gbh);
  if (d.split(/(?=M)/).filter(v => v.trim()).length < 2) { ctx.stroke(path); return; }
  ctx.stroke(bubbleOutlinePath(d, w, h) ?? path);
};
export const strokeOutlineBody = (ctx: CanvasRenderingContext2D, path: Path2D, kind: string | undefined, w: number, h: number, gbw = w, gbh = h,
  outline?: TrackOutline) => {
  strokeShapePath(ctx, path, kind, w, h, gbw, gbh);
  fillTrackSquares(ctx, kind, w, h, gbw, gbh, ctx.lineWidth, outline);
};
export const shapeGlowBlurs = (w: number, h: number) =>
  [1, 2, 3].map(k => Math.max(w, h) * 0.045 * k);

/** 新增圖形時的預設值。線條比較細長，所以粗細與大小另外給。 */
export const SPECIAL_LINE_KINDS = new Set(['line', 'wave', 'lightning-wave']);
export const stitchKindD = (kind: string, gap?: number) =>
  gap === undefined || !STITCH_LINE_KINDS.has(kind) ? kind : `${kind}~${Math.round(gap * 100) / 100}`;
export const GRID_SHAPE_KINDS = new Set([
  'grid-h', 'grid-cross', 'grid-frame', 'grid-dots', 'grid-dots-fade', 'grid-diag',
  'grid-dots-staggered', 'grid-dots-fade-diagonal', 'grid-diag-cross', 'grid-plus', 'grid-orbits', 'grid-chevron',
]);
export const GRID_DOT_KINDS = new Set(['grid-dots', 'grid-dots-fade', 'grid-dots-staggered', 'grid-dots-fade-diagonal']);
export const DUAL_COLOR_SHAPE_KINDS = new Set(['square-star-dual', 'square-heart-dual', 'circle-star-dual', 'circle-heart-dual']);
export const CUTOUT_SHAPE_KINDS = new Set(['square-star-cutout', 'square-heart-cutout', 'circle-star-cutout', 'circle-heart-cutout']);
/** 雙色／挖空複合圖形的外框：circle- 開頭的是圓形，其餘是方形。 */
export const compositeOuterKind = (kind: string) => kind.startsWith('circle-') ? 'circle' : 'square';
/** 內層圖案預設大小（%）。圓形外框的可用空間比方形少，預設小一點，愛心才不會貼到圓邊。 */
export const compositeInnerDefault = (kind: string) => compositeOuterKind(kind) === 'circle' ? 62 : 64;
export const DOUBLE_CONTOUR_SHAPE_KINDS = new Set(['heart-double', 'star-double']);
export const COMPOSITE_SHAPE_KINDS = new Set([
  ...DUAL_COLOR_SHAPE_KINDS, ...CUTOUT_SHAPE_KINDS, ...DOUBLE_CONTOUR_SHAPE_KINDS,
]);
/** 一條開放路徑（SVG d）的兩個線頭：位置，以及「往路徑外面」的單位方向。
    起點的方向＝第一段往哪走的反方向；終點＝最後一段往哪走（曲線用控制點，跟繪製時的切線一致） */
export const lineEndsOf = (d: string) => {
  const out: { x: number; y: number; tx: number; ty: number }[] = [];
  const dir = (a: [number, number], b: [number, number]) => { const dx = a[0] - b[0], dy = a[1] - b[1], l = Math.hypot(dx, dy); return l > 1e-6 ? [dx / l, dy / l] : null; };
  // 每一段（每個 M 開頭的子路徑）各有自己的兩個線頭：十字、叉叉、斜線是很多短線段
  for (const sub of d.split(/(?=[Mm])/)) {
    if (/[Zz]/.test(sub)) continue; // 封閉的子路徑沒有線頭
    const nums = (sub.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number);
    if (nums.length < 4) continue;
    const pts: [number, number][] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
    for (let i = 1; i < pts.length; i++) { const t = dir(pts[0], pts[i]); if (t) { out.push({ x: pts[0][0], y: pts[0][1], tx: t[0], ty: t[1] }); break; } }
    const last = pts[pts.length - 1];
    for (let i = pts.length - 2; i >= 0; i--) { const t = dir(last, pts[i]); if (t) { out.push({ x: last[0], y: last[1], tx: t[0], ty: t[1] }); break; } }
  }
  return out;
};
/** 新圖形的預設顏色。 */
export const SHAPE_DEFAULT_COLOR = '#DCE7DB';
/** 羽化只開放給前十個基礎實心路徑圖形；第十一個實心十字星不支持。 */
export const shapeSupportsFeather = (_shape: string | undefined, _filled: boolean | undefined, _holeType?: string) => false;
export const shapeFeatherBlur = (w: number, h: number, value?: number) =>
  Math.max(0, Math.min(w, h) * (Math.max(0, Math.min(100, value || 0)) / 100) * 0.03);

/** 將實心圖形先畫到獨立畫布，再用內縮模糊 alpha 遮罩合成。
 * 與圖片邊緣羽化一樣，改變的是邊緣透明度，而不是給硬邊圖形加一層視覺 blur。 */
export const drawFeatheredShapeBody = (
  target: CanvasRenderingContext2D,
  kind: string, w: number, h: number, _feather: number | undefined,
  color: string,
  paintTexture?: (ctx: CanvasRenderingContext2D, path: Path2D) => void,
  innerColor = '#FFFFFF',
  /** baseW/baseH：沒被擠壓過的原始框（箭頭用） */
  compositeStyle: { innerSize?: number; outlineWidth?: number; baseW?: number; baseH?: number } = {},
) => {
  if (drawCompositeShapeBody(target, kind, w, h, color, innerColor, paintTexture, compositeStyle)) return;
  // 圖形羽化已移除；保留同一個繪製入口以相容既有草稿資料。
  // 花式排列（方形平均、點點紋理）也要知道沒被擠壓過的原始框：擠壓時星星大小不變、顆數變
  const path = new Path2D(isFancyKind(kind) && compositeStyle.baseW && compositeStyle.baseH
    ? shapePathD(kind, w, h, compositeStyle.baseW, compositeStyle.baseH) : shapePathD(kind, w, h));
  // 模糊圖形不吃紋理（編輯頁也沒有紋理那一格）
  if (isBlurShape(kind)) { drawBlurredShape(target, kind, w, h, color, _feather, shapePathD); return; }
  // 箭頭要知道「沒被擠壓過」的原始框才畫得對（見 shapePathD 的 arrow）
  if ((isArrowShape(kind) || isNewBubbleKind(kind)) && compositeStyle.baseW && compositeStyle.baseH) {
    const p = new Path2D(shapePathD(kind, w, h, compositeStyle.baseW, compositeStyle.baseH));
    target.fillStyle = color; target.fill(p); paintTexture?.(target, p); return;
  }
  // 轉圈圈：每一根的濃淡不同（12 點鐘最淡，順時針一路變深）
  if (kind === 'spinner') {
    const a0 = target.globalAlpha;
    target.fillStyle = color;
    radialParts('spinner').forEach((part, i) => {
      target.globalAlpha = a0 * spinnerAlpha(i);
      target.fill(new Path2D(radialPartD(part, w / 2, h / 2, w / 2, h / 2)));
    });
    target.globalAlpha = a0;
    return;
  }
  target.fillStyle = color;
  target.fill(path);
  paintTexture?.(target, path);
};

/** 邊框圖形的紋理（目前只開給箭頭）：先用本色描一次邊，再把紋理畫成一張小圖、
   當作描邊的顏色再描一次 —— 紋理只會出現在線條上。
   座標原點是圖形框的左上角，跟實心的紋理同一套；paint 拿到的 tc 原點在框心，
   要鋪滿 covW×covH（比框大一圈，蓋住伸出框外的半條線）。
   小圖照當下畫布的放大倍率畫，放大檢視也不會糊；同一組參數只畫一次。 */
export const strokeTexCache = new Map<string, HTMLCanvasElement>();
export const strokeWithTexture = (
  ctx: CanvasRenderingContext2D, path: Path2D, w: number, h: number, key: string,
  paint: (tc: CanvasRenderingContext2D, covW: number, covH: number) => void,
) => {
  ctx.stroke(path);
  const pad = Math.max(1, ctx.lineWidth) * 2;
  const m = ctx.getTransform();
  const k = Math.max(0.25, Math.min(4, Math.hypot(m.a, m.b)));
  const cw = Math.max(1, Math.min(4096, Math.ceil((w + pad * 2) * k)));
  const ch = Math.max(1, Math.min(4096, Math.ceil((h + pad * 2) * k)));
  const ck = [key, Math.round(w * 10), Math.round(h * 10), Math.round(pad * 10), cw, ch].join('|');
  let c = strokeTexCache.get(ck);
  if (!c) {
    c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const tc = c.getContext('2d');
    if (!tc) return;
    tc.scale(cw / (w + pad * 2), ch / (h + pad * 2));
    tc.translate(pad + w / 2, pad + h / 2);
    paint(tc, w + pad * 2, h + pad * 2);
    if (strokeTexCache.size >= 24) { const first = strokeTexCache.keys().next().value; if (first !== undefined) strokeTexCache.delete(first); }
    strokeTexCache.set(ck, c);
  }
  const pat = ctx.createPattern(c, 'no-repeat');
  if (!pat) return;
  pat.setTransform(new DOMMatrix().translate(-pad, -pad).scale((w + pad * 2) / cw, (h + pad * 2) / ch));
  const prev = ctx.strokeStyle;
  ctx.strokeStyle = pat;
  ctx.stroke(path);
  ctx.strokeStyle = prev;
};
/** 條紋鋪在比框大的範圍時，條數要跟著放大，條寬才會跟實心的一樣 */
export const stripeCountFor = (n: number, dir: string | undefined, w: number, h: number, covW: number, covH: number) =>
  dir === 'h' ? n * covH / Math.max(1e-6, h) : n * covW / Math.max(1e-6, w);
export const isArrowShape = (kind?: string) => kind === 'arrow' || kind === 'arrow-double';
/** 邊框類圖形（不含線條、網格、遮罩） */
export const isOutlineShape = (kind?: string, filled?: boolean) =>
  filled === false && !!kind && !SPECIAL_LINE_KINDS.has(kind) && !GRID_SHAPE_KINDS.has(kind) && !isBackdropMask(kind);

/**
 * 每一種圖形「實際畫出來的內容」在 0~1 的框裡佔哪一塊 [x, y, w, h]。
 *
 * 有些圖形本來就不會塞滿整個外框（五邊形與星形下面空一截、六邊形左右空、
 * 愛心四周都空），所以按鈕上的小圖如果直接照外框畫，看起來就是偏一邊。
 * 這張表是拿真正的路徑量出來的（路徑是固定的常數，量一次就好），
 * 按鈕靠它把圖案縮到剛好、擺到正中間。
 */
export const SHAPE_FIT: Record<string, [number, number, number, number]> = {
  circle: [0, 0, 1, 1],
  square: [0, 0, 1, 1],
  rounded: [0, 0, 1, 1],
  triangle: [0, 0, 1, 1],
  diamond: [0, 0, 1, 1],
  arrow: [0, 0, 1, 1],
  'arrow-double': [0, 0, 1, 1],
  'burst-dash': [0, 0, 1, 1],
  spinner: [0, 0, 1, 1],
  'blur-sparkle4': [0, 0, 1, 1],
  'blur-star': [0.0245, 0, 0.9511, 0.9045],
  'blur-star-rounded': [0.0245, 0, 0.9511, 0.9045],
  'blur-heart': [0, 0, 1, 1],
  'blur-circle': [0, 0, 1, 1],
  'blur-cross-star': [0, 0, 1, 1],
  'blur-square': [0, 0, 1, 1],
  'diamond-n': [0.22, 0, 0.56, 1],
  pentagon: [0.0245, 0, 0.9511, 0.9045],
  hexagon: [0.067, 0, 0.866, 1],
  star: [0.0245, 0, 0.9511, 0.9045],
  'star-rounded': [0.0245, 0, 0.9511, 0.9045],
  heart: [0, 0, 1, 1],
  'heart-classic': [0.1324, 0.2362, 0.7352, 0.7138],
  'heart-icon': [0, 0, 1, 1],
  hexstar: [0.067, 0, 0.866, 1],
  ellipse: [0, 0, 1, 1],
  cloud: [0, 0, 1, 1],
  bubble: [0, 0, 1, 1],
  'bubble-mirror': [0, 0, 1, 1],
  ...Object.fromEntries([...BUBBLE_KINDS, ...SCORE_KINDS, ...FANCY_KINDS].map(k => [k, [0, 0, 1, 1]])),
  star8: [0, 0, 1, 1],
  'cloud-oval': [0, 0, 1, 1],
  // 四個角的小方塊各凸出框外半顆（框短邊的 5%）
  'track-select': [-0.05, -0.05, 1.1, 1.1],
  'track-select8': [-0.05, -0.05, 1.1, 1.1],
  line: [0, 0.5, 1, 0],
  wave: [0, 0.08, 1, 0.84],
  'lightning-wave': [0, 0.06, 1, 0.88],
  'grid-h': [0, 0, 1, 1],
  'grid-cross': [0, 0, 1, 1],
  'grid-frame': [0, 0, 1, 1],
  'grid-dots': [0, 0, 1, 1],
  'grid-dots-fade': [0, 0, 1, 1],
  'grid-diag': [0, 0, 1, 1],
  'square-star-dual': [0, 0, 1, 1],
  'square-heart-dual': [0, 0, 1, 1],
  'square-star-cutout': [0, 0, 1, 1],
  'square-heart-cutout': [0, 0, 1, 1],
  'circle-star-dual': [0, 0, 1, 1],
  'circle-heart-dual': [0, 0, 1, 1],
  'circle-star-cutout': [0, 0, 1, 1],
  'circle-heart-cutout': [0, 0, 1, 1],
  sparkle4: [0, 0, 1, 1],
  'heart-double': [0, 0, 1, 1],
  'star-double': [0, 0, 1, 1],
};

export const compositeInnerKind = (kind: string): 'star' | 'heart' | null =>
  kind.includes('star') ? 'star' : kind.includes('heart') ? 'heart' : null;

/** 把既有愛心／星星的「實際墨水」置中並縮進指定比例，完全沿用原路徑。 */
export const insetShapePath = (
  kind: 'star' | 'heart', w: number, h: number, inkFraction: number, offsetYFraction = 0,
) => {
  const srcSize = 100;
  const fit = SHAPE_FIT[kind];
  const sx = (w * inkFraction) / (fit[2] * srcSize);
  const sy = (h * inkFraction) / (fit[3] * srcSize);
  const inkCx = (fit[0] + fit[2] / 2) * srcSize;
  const inkCy = (fit[1] + fit[3] / 2) * srcSize;
  const matrix = new DOMMatrix([sx, 0, 0, sy, w / 2 - inkCx * sx, h / 2 - inkCy * sy + h * offsetYFraction]);
  const out = new Path2D();
  out.addPath(new Path2D(shapePathD(kind, srcSize, srcSize)), matrix);
  return out;
};

/* 圓形外框裡的愛心／星星：用「離中心最遠的那一點」決定大小，中心也取讓最遠點最近的位置。
   不能沿用方形的算法（照外接方框置中、照方框寬度縮放），愛心兩瓣的角落會先碰到圓邊，
   放大一點就超出圓形，看起來也偏下。 */
export const pathSamples = (d: string) => {
  const t = d.match(/[MLCQZ]|-?\d*\.?\d+(?:e-?\d+)?/g) || [];
  const pts: [number, number][] = [];
  let i = 0, cmd = '', x = 0, y = 0;
  const n = () => Number(t[i++]);
  while (i < t.length) {
    if (/[MLCQZ]/.test(t[i])) cmd = t[i++];
    if (cmd === 'Z') continue;
    if (cmd === 'M' || cmd === 'L') { x = n(); y = n(); pts.push([x, y]); }
    else if (cmd === 'Q') { const a = n(), b = n(), ex = n(), ey = n();
      for (let k = 1; k <= 12; k++) { const s = k / 12, u = 1 - s; pts.push([u * u * x + 2 * u * s * a + s * s * ex, u * u * y + 2 * u * s * b + s * s * ey]); } x = ex; y = ey; }
    else if (cmd === 'C') { const a = n(), b = n(), c = n(), e = n(), ex = n(), ey = n();
      for (let k = 1; k <= 16; k++) { const s = k / 16, u = 1 - s; pts.push([u*u*u*x + 3*u*u*s*a + 3*u*s*s*c + s*s*s*ex, u*u*u*y + 3*u*u*s*b + 3*u*s*s*e + s*s*s*ey]); } x = ex; y = ey; }
    else i++;
  }
  return pts;
};
export const circleFits = new Map<string, { cy: number; r: number }>();
export const circleFitOf = (kind: 'star' | 'heart') => {
  let f = circleFits.get(kind);
  if (f) return f;
  const pts = pathSamples(shapePathD(kind, 100, 100));
  f = { cy: 50, r: Infinity };
  for (let cy = 25; cy <= 75; cy += 0.25) {
    const r = Math.max(...pts.map(p => Math.hypot(p[0] - 50, p[1] - cy)));
    if (r < f.r) f = { cy, r };
  }
  circleFits.set(kind, f);
  return f;
};
/** 圓形外框內層的變換：inkFraction 是「最遠點到中心」佔圓半徑的比例 */
export const circleInsetMatrix = (kind: 'star' | 'heart', w: number, h: number, inkFraction: number) => {
  const { cy, r } = circleFitOf(kind);
  const sx = inkFraction * (w / 2) / r, sy = inkFraction * (h / 2) / r;
  return [sx, 0, 0, sy, w / 2 - 50 * sx, h / 2 - cy * sy] as const;
};
export const compositeInnerPath = (kind: string, innerKind: 'star' | 'heart', w: number, h: number, inkFraction: number) => {
  if (compositeOuterKind(kind) !== 'circle') return insetShapePath(innerKind, w, h, inkFraction, innerKind === 'heart' ? 0.01 : 0);
  const out = new Path2D();
  out.addPath(new Path2D(shapePathD(innerKind, 100, 100)), new DOMMatrix([...circleInsetMatrix(innerKind, w, h, inkFraction)]));
  return out;
};

/**
 * 六顆複合圖形的本體。回傳 true 代表已完成繪製：
 * - 雙色款：紋理只鋪外方形，再以純色內層完整蓋住。
 * - 挖空款：真正清除 alpha，不是假裝塗成背景色。
 * - 雙輪廓款：內層仍是原本實心路徑，外圈只是一條同形細線。
 */
export const compositeOutlineInk = (kind: string, w: number, h: number, amount = 0) => {
  if (kind !== 'star-double') return null;
  const fit = SHAPE_FIT.star;
  const pts = Array.from({length:10}, (_,i) => {
    const t=-Math.PI/2+i*Math.PI/5, r=i%2?.42:1;
    return {x:w/2+((.5+Math.cos(t)*.5*r)-(fit[0]+fit[2]/2))*w*.93/fit[2],
      y:h/2+((.5+Math.sin(t)*.5*r)-(fit[1]+fit[3]/2))*h*.93/fit[3]};
  });
  const half=Math.max(1,Math.min(w,h)*.024)*(.5+2*Math.max(0,Math.min(100,amount))/100);
  const corners=pts.flatMap((p,i)=>{
    const a=pts[(i+9)%10], b=pts[(i+1)%10];
    const al=Math.hypot(p.x-a.x,p.y-a.y), bl=Math.hypot(b.x-p.x,b.y-p.y);
    const n1={x:-(p.y-a.y)/al,y:(p.x-a.x)/al}, n2={x:-(b.y-p.y)/bl,y:(b.x-p.x)/bl};
    const den=1+n1.x*n2.x+n1.y*n2.y;
    const dx=(n1.x+n2.x)*half/den,dy=(n1.y+n2.y)*half/den;
    return [{x:p.x+dx,y:p.y+dy},{x:p.x-dx,y:p.y-dy}];
  });
  const x=Math.min(...corners.map(p=>p.x)), y=Math.min(...corners.map(p=>p.y));
  return {x,y,w:Math.max(...corners.map(p=>p.x))-x,h:Math.max(...corners.map(p=>p.y))-y};
};

export const drawCompositeShapeBody = (
  target: CanvasRenderingContext2D,
  kind: string, w: number, h: number,
  color: string, innerColor = '#FFFFFF',
  paintTexture?: (ctx: CanvasRenderingContext2D, path: Path2D) => void,
  style: { innerSize?: number; outlineWidth?: number } = {},
) => {
  if (!COMPOSITE_SHAPE_KINDS.has(kind)) return false;
  const innerKind = compositeInnerKind(kind)!;
  if (DUAL_COLOR_SHAPE_KINDS.has(kind) || CUTOUT_SHAPE_KINDS.has(kind)) {
    const outer = new Path2D(shapePathD(compositeOuterKind(kind), w, h));
    /* insetShapePath 以實際墨水邊界（不是字框）置中，因此愛心尖底與頂部
       到方形的距離會精確相等。 */
    /* 愛心的視覺重心比幾何外接框稍高；只在方形複合款往下補 1%，
       讓上下看起來的留白一致，星星與所有其他圖形完全不動。 */
    const inner = compositeInnerPath(kind, innerKind, w, h, Math.max(.1, Math.min(.9, (style.innerSize ?? compositeInnerDefault(kind)) / 100)));
    target.fillStyle = color;
    if (DUAL_COLOR_SHAPE_KINDS.has(kind)) {
      target.fill(outer);
      paintTexture?.(target, outer);
      target.fillStyle = innerColor;
      target.fill(inner);
    } else {
      const punched = new Path2D();
      punched.addPath(outer);
      punched.addPath(inner);
      target.fill(punched, 'evenodd');
      if (paintTexture) {
        target.save();
        target.clip(punched, 'evenodd');
        paintTexture(target, outer);
        target.restore();
      }
    }
    return true;
  }
  /* 外圈維持原本大小，只縮小內層本體，兩者不再由同一條粗描邊切割；
     因此間距會確實加大，外圈尺寸與按鈕整體大小完全不變。 */
  const body = insetShapePath(innerKind, w, h, 0.44, innerKind === 'star' ? 0.018 : 0);
  const ring = insetShapePath(innerKind, w, h, 0.93);
  target.fillStyle = color;
  target.fill(body);
  paintTexture?.(target, body);
  target.save();
  target.strokeStyle = color;
  target.lineWidth = Math.max(1, Math.min(w, h) * 0.024);
  target.lineJoin = innerKind === 'star' ? 'miter' : 'round';
  target.lineCap = innerKind === 'star' ? 'butt' : 'round';
  target.miterLimit = shapeMiterLimit(w, h, 12);
  target.stroke(ring);
  const extra = Math.max(0, Math.min(100, style.outlineWidth || 0)) / 100 * target.lineWidth * 2;
  if (extra > 0) {
    // 保留原本的內緣，只在圓環中心線外側加粗
    const outside = new Path2D();
    const allowance = target.lineWidth * target.miterLimit + extra * 2 * target.miterLimit;
    outside.rect(-allowance, -allowance, w + allowance * 2, h + allowance * 2);
    outside.addPath(ring);
    target.clip(outside, 'evenodd');
    target.lineWidth += extra * 2;
    target.stroke(ring);
  }
  target.restore();
  return true;
};

/** 複合圖形的描邊路徑；讓描邊跟真正可見的每一層輪廓一致。 */
export const strokeCompositeShape = (
  target: CanvasRenderingContext2D, kind: string, w: number, h: number,
  innerSizeIn?: number,
) => {
  const innerSize = innerSizeIn ?? compositeInnerDefault(kind);
  if (!COMPOSITE_SHAPE_KINDS.has(kind)) return false;
  const innerKind = compositeInnerKind(kind)!;
  if (DUAL_COLOR_SHAPE_KINDS.has(kind) || CUTOUT_SHAPE_KINDS.has(kind)) {
    target.stroke(new Path2D(shapePathD(compositeOuterKind(kind), w, h)));
    /* 挖空款的孔洞也是實際邊緣；雙色款的內層不是外描邊，不額外套黑框。 */
    if (CUTOUT_SHAPE_KINDS.has(kind)) target.stroke(compositeInnerPath(kind, innerKind, w, h, Math.max(.1, Math.min(.9, innerSize / 100))));
    return true;
  }
  target.stroke(insetShapePath(innerKind, w, h, 0.44, innerKind === 'star' ? 0.018 : 0));
  target.stroke(insetShapePath(innerKind, w, h, 0.93));
  return true;
};

/* ── 圓角 + 羽化遮罩 ────────────────────────────────────────────────
   線性漸層做的羽化在四個角會淡得比較快，看起來很廉價。這裡改成修圖軟體
   的做法：先把圓角矩形畫成遮罩，再對 alpha 做三次盒狀模糊（≈高斯），
   淡出就會沿著形狀輪廓等距展開，圓角也一起變柔。
   預覽與匯出共用同一支，兩邊才會長得一模一樣。                          */

/**
 * 圓角半徑：百分比一律吃「短邊」，四個角都是正圓弧。
 *
 * 不用水平吃寬、垂直吃高（＝CSS 的 border-radius: N%），那樣角會變成橢圓：
 * 直立的格子 rx 很小、ry 很大，上下那條邊才走一點點就急轉彎，看起來
 * 就是「邊上突然多一個角」。正圓角走的是四分之一圓，接到直邊的曲率
 * 變化平順，也才是修圖軟體的做法。
 */
export const cornerR = (pct: number, w: number, h: number) => Math.max(0, Math.min(.5, pct / 100)) * Math.min(w, h);

/** 圓角矩形路徑（rx/ry 可不同，但呼叫端一律傳同一個值 → 正圓角）。 */
export const roundRectPath = (
  g: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, rx: number, ry: number,
) => {
  rx = Math.max(0, rx);
  ry = Math.max(0, ry);
  const radiusScale = Math.min(1, rx > 0 ? w / (2 * rx) : 1, ry > 0 ? h / (2 * ry) : 1);
  rx *= radiusScale;
  ry *= radiusScale;
  g.beginPath();
  if (rx === 0 || ry === 0) { g.rect(x, y, w, h); return; }
  const Q = Math.PI / 2;
  g.ellipse(x + rx, y + ry, rx, ry, 0, Math.PI, Math.PI + Q);
  g.lineTo(x + w - rx, y);
  g.ellipse(x + w - rx, y + ry, rx, ry, 0, -Q, 0);
  g.lineTo(x + w, y + h - ry);
  g.ellipse(x + w - rx, y + h - ry, rx, ry, 0, 0, Q);
  g.lineTo(x + rx, y + h);
  g.ellipse(x + rx, y + h - ry, rx, ry, 0, Q, Math.PI);
  g.closePath();
};

export const isImgShaped = (kind?: string) => !!kind && kind !== 'rect';

/**
 * 形狀要畫在框裡的哪一塊。
 *
 * 用「短邊的正方形、擺正中央」——因為圓形、星星、愛心本來就是 1:1 的
 * （ADD_SHAPE_ITEMS 裡它們都沒有 ratio）。直接照框的長寬去畫的話，
 * 4:3 的照片會把圓形壓成橢圓、星星拉歪，那不是使用者要的「正的圖案」。
 */
export const imgShapeBox = (w: number, h: number) => {
  const s = Math.min(w, h);
  return { x: (w - s) / 2, y: (h - s) / 2, s };
};

/**
 * 形狀要畫多大、畫在哪裡。
 *
 * 只把形狀塞進正方形是不夠的：愛心的路徑只佔它外框的 73%、上面還空著
 * 四分之一（見 SHAPE_FIT）—— 照原樣畫，愛心就會比圓形、星星小一圈，
 * 頂部一大片空白。所以先照 SHAPE_FIT 把「真正有畫到的那一塊」放大到剛好
 * 填滿正方形（取寬、高兩個倍率裡小的那個，才不會有一邊爆出去），
 * 再把墨水的中心對到正方形的中心。
 *
 * 回傳 S ＝ 要餵給 shapePathD 的外框邊長，tx／ty ＝ 路徑要平移到哪裡。
 * 刻意回傳「平移量」而不是直接 ctx.scale：一 scale 連線寬都會跟著放大，
 * 描邊就會變粗。shapePathD 本來就是照傳進去的尺寸等比產生的，
 * 直接餵一個大一點的外框最乾淨。
 */
export const imgShapeXform = (kind: string, w: number, h: number) => {
  const b = imgShapeBox(w, h);
  const f = SHAPE_FIT[kind] || [0, 0, 1, 1];
  const k = Math.min(f[2] > 0 ? 1 / f[2] : 1, f[3] > 0 ? 1 / f[3] : 1);
  const S = b.s * k;
  return {
    S, b,
    tx: b.x + b.s / 2 - (f[0] + f[2] / 2) * S,
    ty: b.y + b.s / 2 - (f[1] + f[3] / 2) * S,
    /** 放大之後墨水實際的寬高（選取框照這個畫） */
    iw: f[2] * S, ih: f[3] * S,
  };
};

/**
 * 鋪好圖片的外框路徑，然後跑 run()。
 *
 * 沒有形狀 → 照舊把圓角矩形鋪在畫布上，run() 收到 undefined，
 *            呼叫端照樣用 fill()／stroke()。
 * 有形狀   → 把畫布原點搬到 (x,y)，run() 收到一個 Path2D，
 *            呼叫端改用 fill(p)／stroke(p)。跑完會把畫布狀態還原。
 *
 * 之所以用「搬原點」而不是把路徑本身平移：Path2D 的矩陣參數在各家瀏覽器
 * 的支援度沒有 translate() 那麼一致，而這個 App 是要進 WKWebView 的。
 */
export const withImgOutline = (
  g: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number,
  kind: string | undefined, rx: number, ry: number,
  run: (p?: Path2D) => void,
) => {
  if (!isImgShaped(kind)) { roundRectPath(g, x, y, w, h, rx, ry); run(); return; }
  /* 正方形、擺中央、而且墨水放大到填滿它（見 imgShapeXform）。
     描邊那一次傳進來的框比填色那一次大 lw（四邊各 lw/2），兩者因此同心、
     邊距剛好 lw/2 —— 線就會貼著形狀的邊描。 */
  const t = imgShapeXform(kind!, w, h);
  g.save();
  g.translate(x + t.tx, y + t.ty);
  try { run(new Path2D(shapePathD(kind!, t.S, t.S))); } finally { g.restore(); }
};

/**
 * 形狀真正「有畫到」的那一塊，回傳的是在原本那個 w×h 框裡的位置與大小。
 *
 * 選取框照這個畫，就會剛好把看得見的圖案包住 —— 愛心上面那片空白、
 * 星星底下那條，都不會被框進去。沒有形狀時回傳整個框。
 * 用的是跟按鈕小圖同一份 SHAPE_FIT，所以框與圖案永遠對得上。
 */
export const imgShapeInk = (kind: string | undefined, w: number, h: number) => {
  if (!isImgShaped(kind)) return { x: 0, y: 0, w, h };
  /* 形狀已經被放大到填滿那個正方形（見 imgShapeXform），所以正方形就是
     「一定框得住、而且不會多留空白」的那個框。
     這裡刻意**不**再用 SHAPE_FIT 去縮得更緊 —— 那份表是給按鈕小圖用的近似值，
     拿來當選取框時，誤差會變成「圖案凸出框外」，那比稍微鬆一點難看得多。
     經典拼圖的外框用的也是這個正方形，兩邊因此完全一致。 */
  const b = imgShapeBox(w, h);
  return { x: b.x, y: b.y, w: b.s, h: b.s };
};

/**
 * 形狀的外框路徑，鋪進任意一個 (x,y,w,h) 的矩形裡。
 *
 * 創意拼圖的形狀是照「圖片本身的比例」烤好、再整張鋪進物件框的；
 * 四邊擠壓之後物件框的長寬比變了，形狀也跟著被拉寬或拉高。
 * 選取框要描的就是這個拉伸後的形狀，所以這裡把「填滿正方形」的那條路徑
 * 照矩形的寬、高各自縮放。矩形是正方形時跟 withImgOutline 畫出來的一模一樣。
 */
export const imgShapePathIn = (kind: string, x: number, y: number, w: number, h: number): Path2D | null => {
  const R = 1000;
  const t = imgShapeXform(kind, R, R);
  const sx = w / R, sy = h / R;
  try {
    const p = new Path2D();
    if (typeof (p as any).addPath !== 'function' || typeof DOMMatrix === 'undefined') return null;
    p.addPath(new Path2D(shapePathD(kind, t.S, t.S)), new DOMMatrix([sx, 0, 0, sy, x + t.tx * sx, y + t.ty * sy]));
    return p;
  } catch { return null; }   // 不支援帶矩陣的 addPath：呼叫端退回 withImgOutline
};

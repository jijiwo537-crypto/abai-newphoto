// 構圖（裁切 / 比例 / 翻轉 / 角度 / 梯形校正）的幾何運算。
// 這一層完全不碰 React 與 DOM 狀態，只吃參數吐 canvas，所以預覽與存檔可以走同一條路徑，
// 差別只在輸出邊長。

export interface CropRect {
  /** 都是相對於梯形校正 + 角度轉正後畫面的 0~1 normalized 座標 */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GeoParams {
  /** 90 度為單位的旋轉，0~3 */
  quarter: number;
  /** -45 ~ 45 的微調角度 */
  angle: number;
  flipH: boolean;
  flipV: boolean;
  /** -100 ~ 100，正值把上緣縮窄（相機仰角造成的上寬下窄） */
  keyV: number;
  /** -100 ~ 100，正值把左緣縮窄 */
  keyH: number;
  /** 在自動覆蓋倍率之上再放大多少（雙指縮放），1 = 剛好蓋滿 */
  zoom: number;
  /** 影像在框內的平移，單位是輸出框的寬高比例 */
  offset: { x: number; y: number };
  /** 比例鎖，'free' 代表不鎖；其餘是 w/h 的值 */
  aspect: string;
  crop: CropRect;
}

export const FULL_CROP: CropRect = { x: 0, y: 0, w: 1, h: 1 };

export const DEFAULT_GEO: GeoParams = {
  quarter: 0,
  angle: 0,
  flipH: false,
  flipV: false,
  keyV: 0,
  keyH: 0,
  zoom: 1,
  offset: { x: 0, y: 0 },
  // 預設鎖原圖比例：一進構圖就是「原始」，要自由裁切再自己點「自由」
  aspect: 'orig',
  crop: { ...FULL_CROP },
};

export const ASPECT_PRESETS: { id: string; label: string; ratio: number | null }[] = [
  { id: 'free', label: '自由', ratio: null },
  { id: 'orig', label: '原始', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '2:3', label: '2:3', ratio: 2 / 3 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '5:4', label: '5:4', ratio: 5 / 4 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  /* 電影常用的寬銀幕比例：原本那幾顆的順序、位置一律不動，全部接在最後面；2:1 排第一，其餘越扁越右 */
  { id: '2:1', label: '2:1', ratio: 2 },            // Univisium
  { id: '1.43:1', label: '1.43:1', ratio: 1.43 },   // IMAX
  { id: '1.85:1', label: '1.85:1', ratio: 1.85 },   // 美式寬銀幕
  { id: '2.39:1', label: '2.39:1', ratio: 2.39 },   // 變形寬銀幕（Scope）
];

export function isCropFull(c: CropRect) {
  return c.x <= 0.0005 && c.y <= 0.0005 && c.w >= 0.999 && c.h >= 0.999;
}

export function isGeoIdentity(g: GeoParams) {
  return g.quarter === 0 && g.angle === 0 && !g.flipH && !g.flipV &&
    g.keyV === 0 && g.keyH === 0 && (g.zoom ?? 1) === 1 &&
    !(g.offset?.x) && !(g.offset?.y) && isCropFull(g.crop);
}

/** 比例選項本身不改變像素；只有實際幾何改變才重建編輯緩衝。 */
export function sameGeoPixels(a: GeoParams, b: GeoParams) {
  return a.quarter === b.quarter && a.angle === b.angle && a.flipH === b.flipH && a.flipV === b.flipV &&
    a.keyV === b.keyV && a.keyH === b.keyH && (a.zoom ?? 1) === (b.zoom ?? 1) &&
    (a.offset?.x ?? 0) === (b.offset?.x ?? 0) && (a.offset?.y ?? 0) === (b.offset?.y ?? 0) &&
    a.crop.x === b.crop.x && a.crop.y === b.crop.y && a.crop.w === b.crop.w && a.crop.h === b.crop.h;
}

export function validGeo(g: GeoParams) {
  return [g.quarter, g.angle, g.keyV, g.keyH, g.zoom ?? 1, g.offset?.x ?? 0, g.offset?.y ?? 0,
    g.crop.x, g.crop.y, g.crop.w, g.crop.h].every(Number.isFinite) &&
    (g.zoom ?? 1) > 0 && g.crop.w > 0 && g.crop.h > 0;
}

/** 只有 drawImage 就能完成的部分：90 度旋轉、水平/垂直翻轉。 */
export function stageCanvas(
  img: CanvasImageSource,
  srcW: number,
  srcH: number,
  g: GeoParams,
  maxSize?: number
): HTMLCanvasElement {
  const q = ((g.quarter % 4) + 4) % 4;
  const swap = q === 1 || q === 3;
  let w = swap ? srcH : srcW;
  let h = swap ? srcW : srcH;

  let scale = 1;
  if (maxSize && Math.max(w, h) > maxSize) {
    scale = maxSize / Math.max(w, h);
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate((q * Math.PI) / 2);
  ctx.scale(g.flipH ? -1 : 1, g.flipV ? -1 : 1);
  const dw = swap ? h : w;
  const dh = swap ? w : h;
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();

  return c;
}

type Quad = [number, number][]; // p0=(0,0) p1=(1,0) p2=(1,1) p3=(0,1) 的目標位置

/** 梯形校正 + 微調角度所形成的四邊形，座標以原圖寬高為單位。 */
function targetQuad(w: number, h: number, g: GeoParams): Quad {
  const kv = Math.max(-1, Math.min(1, g.keyV / 100));
  const kh = Math.max(-1, Math.min(1, g.keyH / 100));

  // 正值縮上緣、負值縮下緣；水平方向同理。0.5 是縮到最窄剩一半。
  const top = Math.max(0, kv) * 0.5;
  const bottom = Math.max(0, -kv) * 0.5;
  const left = Math.max(0, kh) * 0.5;
  const right = Math.max(0, -kh) * 0.5;

  let quad: Quad = [
    [top / 2, left / 2],
    [1 - top / 2, right / 2],
    [1 - bottom / 2, 1 - right / 2],
    [bottom / 2, 1 - left / 2],
  ];

  // 換算到像素座標
  quad = quad.map(([x, y]) => [x * w, y * h]) as Quad;

  if (g.angle !== 0) {
    const a = (g.angle * Math.PI) / 180;
    const cos = Math.cos(a), sin = Math.sin(a);
    const cx = w / 2, cy = h / 2;
    quad = quad.map(([x, y]) => {
      const dx = x - cx, dy = y - cy;
      return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
    }) as Quad;
  }

  return quad;
}

/**
 * 單位正方形 → 四邊形的投影變換係數。
 * (u,v) → ((a·u + b·v + c) / (g·u + h·v + 1), (d·u + e·v + f) / (g·u + h·v + 1))
 */
function squareToQuad(q: Quad) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;

  if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) {
    return { a: x1 - x0, b: x2 - x1, c: x0, d: y1 - y0, e: y2 - y1, f: y0, g: 0, h: 0 };
  }
  const den = dx1 * dy2 - dy1 * dx2;
  if (Math.abs(den) < 1e-9) {
    return { a: x1 - x0, b: x2 - x1, c: x0, d: y1 - y0, e: y2 - y1, f: y0, g: 0, h: 0 };
  }
  const g0 = (dx3 * dy2 - dy3 * dx2) / den;
  const h0 = (dx1 * dy3 - dy1 * dx3) / den;
  return {
    a: x1 - x0 + g0 * x1,
    b: x3 - x0 + h0 * x3,
    c: x0,
    d: y1 - y0 + g0 * y1,
    e: y3 - y0 + h0 * y3,
    f: y0,
    g: g0,
    h: h0,
  };
}

function invert3(m: { a: number; b: number; c: number; d: number; e: number; f: number; g: number; h: number }) {
  const { a, b, c, d, e, f, g, h } = m;
  const i = 1;
  const A = e * i - f * h;
  const B = c * h - b * i;
  const C = b * f - c * e;
  const D = f * g - d * i;
  const E = a * i - c * g;
  const F = c * d - a * f;
  const G = d * h - e * g;
  const H = b * g - a * h;
  const I = a * e - b * d;
  const det = a * A + b * D + c * G;
  if (Math.abs(det) < 1e-12) return null;
  const s = 1 / det;
  return [A * s, B * s, C * s, D * s, E * s, F * s, G * s, H * s, I * s];
}



function quadCenter(q: Quad): [number, number] {
  return [(q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4];
}

function scaleAbout(q: Quad, k: number, cx: number, cy: number): Quad {
  return q.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]) as Quad;
}

function translateQuad(q: Quad, dx: number, dy: number): Quad {
  return q.map(([x, y]) => [x + dx, y + dy]) as Quad;
}

function coversFrame(q: Quad, w: number, h: number) {
  return ([[0, 0], [w, 0], [w, h], [0, h]] as [number, number][])
    .every(([x, y]) => insideConvex(q, x, y));
}

/** 蓋滿整個輸出框所需的最小放大倍率 */
function coverFactor(quad: Quad, w: number, h: number) {
  const [cx, cy] = quadCenter(quad);
  if (coversFrame(quad, w, h)) return 1;
  let lo = 1, hi = 2;
  for (let i = 0; i < 20 && !coversFrame(scaleAbout(quad, hi, cx, cy), w, h); i++) hi *= 1.5;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (coversFrame(scaleAbout(quad, mid, cx, cy), w, h)) hi = mid; else lo = mid;
  }
  return hi;
}

/**
 * 先自動放大到蓋滿輸出框，再套上使用者的縮放與平移。
 * 平移量會被收斂到「四邊仍然頂住框」為止 —— 也就是只有還有多餘的影像可以拉時才拉得動。
 */
function placeQuad(quad: Quad, w: number, h: number, zoom: number, offset: { x: number; y: number }): Quad {
  const [cx, cy] = quadCenter(quad);
  const base = scaleAbout(quad, coverFactor(quad, w, h) * Math.max(1, zoom), cx, cy);
  const dx = offset.x * w;
  const dy = offset.y * h;
  if (dx === 0 && dy === 0) return base;
  if (coversFrame(translateQuad(base, dx, dy), w, h)) return translateQuad(base, dx, dy);
  // 拉過頭就退到還蓋得住的最遠位置
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (coversFrame(translateQuad(base, dx * mid, dy * mid), w, h)) lo = mid; else hi = mid;
  }
  return translateQuad(base, dx * lo, dy * lo);
}

/** 把四邊形以中心等比放大，直到整個 w x h 的輸出框都被蓋住為止。 */
function coverQuad(quad: Quad, w: number, h: number): Quad {
  const cx = (quad[0][0] + quad[1][0] + quad[2][0] + quad[3][0]) / 4;
  const cy = (quad[0][1] + quad[1][1] + quad[2][1] + quad[3][1]) / 4;
  const scaled = (k: number): Quad =>
    quad.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]) as Quad;
  const covers = (q: Quad) =>
    ([[0, 0], [w, 0], [w, h], [0, h]] as [number, number][]).every(([x, y]) => insideConvex(q, x, y));

  if (covers(quad)) return quad;
  let lo = 1, hi = 2;
  for (let i = 0; i < 20 && !covers(scaled(hi)); i++) hi *= 1.5;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (covers(scaled(mid))) hi = mid; else lo = mid;
  }
  return scaled(hi);
}

/**
 * 把梯形校正與微調角度實際畫出來。輸出畫布剛好裝下變形後的四邊形，
 * 四邊形外面留空（後續由裁切框決定要不要保留）。
 */
export function warpCanvas(src: HTMLCanvasElement, g: GeoParams, maxSize?: number): HTMLCanvasElement {
  if (g.keyV === 0 && g.keyH === 0 && g.angle === 0 && (g.zoom ?? 1) === 1 && !g.offset?.x && !g.offset?.y) {
    if (!maxSize || Math.max(src.width, src.height) <= maxSize) return src;
    const s = maxSize / Math.max(src.width, src.height);
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(src.width * s));
    out.height = Math.max(1, Math.round(src.height * s));
    const c = out.getContext('2d')!;
    c.imageSmoothingQuality = 'high';
    c.drawImage(src, 0, 0, out.width, out.height);
    return out;
  }

  // 輸出框固定成來源尺寸，畫面不會隨著角度變大變小；影像則自動放大到把整個框蓋滿，
  // 這樣裁切框不用退讓、四角也不會空出來 —— 跟 iPhone 相簿的裁切一致。
  let outW = src.width;
  let outH = src.height;
  let shrink = 1;
  if (maxSize && Math.max(outW, outH) > maxSize) {
    shrink = maxSize / Math.max(outW, outH);
    outW = Math.max(1, Math.round(outW * shrink));
    outH = Math.max(1, Math.round(outH * shrink));
  }

  const quad = targetQuad(src.width, src.height, g).map(([x, y]) => [x * shrink, y * shrink]) as Quad;
  const local = placeQuad(quad, outW, outH, g.zoom ?? 1, g.offset || { x: 0, y: 0 });
  const fwd = squareToQuad(local);
  const inv = invert3(fwd);

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const octx = out.getContext('2d')!;
  if (!inv) {
    octx.drawImage(src, 0, 0, outW, outH);
    return out;
  }
  /* 沒有梯形＝四邊形是平行四邊形＝整個變換是仿射：直接交給 drawImage（GPU 一次畫完）。
     跟下面逐點雙線性取樣是同一份幾何、同樣的像素中心，但快幾十倍 ——
     所以拖角度時也能用跟放手一樣的解析度，不必先降成小圖（放手時看起來會跳一下） */
  if (g.keyV === 0 && g.keyH === 0) {
    // 單位正方形 (u,v) → 四邊形：p0 ＋ u·(p1−p0) ＋ v·(p3−p0)；來源像素 (x,y) 的 u＝x/寬、v＝y/高
    const [[x0, y0], [x1, y1], , [x3, y3]] = local;
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.setTransform((x1 - x0) / src.width, (y1 - y0) / src.width, (x3 - x0) / src.height, (y3 - y0) / src.height, x0, y0);
    octx.drawImage(src, 0, 0);
    octx.setTransform(1, 0, 0, 1, 0, 0);
    return out;
  }

  const sctx = src.getContext('2d', { willReadFrequently: true })!;
  const sData = sctx.getImageData(0, 0, src.width, src.height).data;
  const oImg = octx.createImageData(outW, outH);
  const oData = oImg.data;

  const sw = src.width, sh = src.height;
  const [i0, i1, i2, i3, i4, i5, i6, i7, i8] = inv;

  for (let y = 0; y < outH; y++) {
    const py = y + 0.5;
    for (let x = 0; x < outW; x++) {
      const px = x + 0.5;
      const wgt = i6 * px + i7 * py + i8;
      if (wgt === 0) continue;
      // 反解回單位正方形，再放大到來源像素
      const u = (i0 * px + i1 * py + i2) / wgt;
      const v = (i3 * px + i4 * py + i5) / wgt;
      if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;

      const fx = u * sw - 0.5;
      const fy = v * sh - 0.5;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = fx - x0, ty = fy - y0;
      const x1 = Math.min(sw - 1, Math.max(0, x0 + 1));
      const y1 = Math.min(sh - 1, Math.max(0, y0 + 1));
      const cx0 = Math.min(sw - 1, Math.max(0, x0));
      const cy0 = Math.min(sh - 1, Math.max(0, y0));

      const p00 = (cy0 * sw + cx0) * 4;
      const p10 = (cy0 * sw + x1) * 4;
      const p01 = (y1 * sw + cx0) * 4;
      const p11 = (y1 * sw + x1) * 4;

      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;

      const o = (y * outW + x) * 4;
      oData[o] = sData[p00] * w00 + sData[p10] * w10 + sData[p01] * w01 + sData[p11] * w11;
      oData[o + 1] = sData[p00 + 1] * w00 + sData[p10 + 1] * w10 + sData[p01 + 1] * w01 + sData[p11 + 1] * w11;
      oData[o + 2] = sData[p00 + 2] * w00 + sData[p10 + 2] * w10 + sData[p01 + 2] * w01 + sData[p11 + 2] * w11;
      oData[o + 3] = 255;
    }
  }

  octx.putImageData(oImg, 0, 0);
  return out;
}

/**
 * 變形後的畫面在輸出畫布上佔的四邊形，換算成 0~1。四邊形之外是空的，
 * 裁切框不該框到那裡。
 */
export function outputQuad(_srcW: number, _srcH: number, _g: GeoParams): [number, number][] {
  // 影像現在一律自動放大到蓋滿輸出框，所以整個框都是有效區域，
  // 裁切框不會再因為角度或梯形而被推來推去。
  return [[0, 0], [1, 0], [1, 1], [0, 1]];
}

function insideConvex(quad: [number, number][], px: number, py: number) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = quad[i];
    const [bx, by] = quad[(i + 1) % 4];
    const cross = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
    if (Math.abs(cross) < 1e-9) continue;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

function cropCorners(c: CropRect): [number, number][] {
  return [[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.h], [c.x, c.y + c.h]];
}

export function cropFitsQuad(quad: [number, number][], c: CropRect) {
  return cropCorners(c).every(([x, y]) => insideConvex(quad, x, y));
}

/**
 * 把裁切框縮到完全落在有效畫面裡的最大尺寸（等比例、以中心收縮）。
 * 旋轉或梯形校正之後，原本的框可能會露出空白角落，這裡把它收回來。
 */
export function fitCropInsideQuad(
  quad: [number, number][],
  crop: CropRect,
  frameW: number,
  frameH: number,
  ratio: number | null
): CropRect {
  const centered = (s: number): CropRect => {
    const cx = crop.x + crop.w / 2;
    const cy = crop.y + crop.h / 2;
    let w = crop.w * s;
    let h = crop.h * s;
    if (ratio !== null) {
      const nRatio = ratio * (frameH / frameW);
      h = Math.min(h, 1);
      w = h * nRatio;
      if (w > 1) { w = 1; h = w / nRatio; }
    }
    return {
      x: Math.max(0, Math.min(1 - w, cx - w / 2)),
      y: Math.max(0, Math.min(1 - h, cy - h / 2)),
      w, h,
    };
  };

  if (cropFitsQuad(quad, centered(1))) return centered(1);

  let lo = 0.05, hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (cropFitsQuad(quad, centered(mid))) lo = mid; else hi = mid;
  }
  return centered(lo);
}

/** 裁切之前的完整畫面（給裁切介面當底圖用）。 */
export function stageAndWarp(
  img: CanvasImageSource,
  srcW: number,
  srcH: number,
  g: GeoParams,
  maxSize?: number
): HTMLCanvasElement {
  const staged = stageCanvas(img, srcW, srcH, g, maxSize), out = warpCanvas(staged, g, maxSize);
  if (out !== staged) staged.width = staged.height = 0;   // 中間那張用完就還（以前拖角度每一格留一張）
  return out;
}

/* ── 影片用的構圖：同一套幾何，但寫成一個矩陣 ──────────────────────────
   上面那條路（stageCanvas → warpCanvas → 裁切）是「烤成一張圖」，
   照片可以，影片不行 —— 影片的內容每一格都不一樣，不可能烤起來。

   好消息是：**只要沒有梯形，整條路就是一個仿射變換**。
   90 度旋轉、翻轉、微調角度、自動蓋滿、縮放、平移、裁切，
   每一項都是平移／旋轉／縮放的組合，串起來還是仿射。
   （梯形是唯一會讓它變成投影變換的一項，所以影片那邊不提供梯形。）

   換成一個矩陣之後，「把這一格套上構圖」就只是
       ctx.setTransform(...m); ctx.drawImage(影片, 0, 0, srcW, srcH)
   —— 一次 drawImage，沒有逐像素的迴圈、也沒有任何暫存畫布。
   而且 m 的六個數字跟 CSS 的 matrix() 完全同一個順序，
   所以「用 DOM 的 <video> 播」的地方（經典拼圖）可以用同一份數字寫成
   CSS transform，預覽跟匯出因此不可能對不起來。 */

/** canvas / CSS 的六數字仿射矩陣：x' = a·x + c·y + e，y' = b·x + d·y + f */
export type Affine = [number, number, number, number, number, number];

const mMul = (A: Affine, B: Affine): Affine => [
  A[0] * B[0] + A[2] * B[1],
  A[1] * B[0] + A[3] * B[1],
  A[0] * B[2] + A[2] * B[3],
  A[1] * B[2] + A[3] * B[3],
  A[0] * B[4] + A[2] * B[5] + A[4],
  A[1] * B[4] + A[3] * B[5] + A[5],
];
const mTrans = (x: number, y: number): Affine => [1, 0, 0, 1, x, y];
const mScale = (x: number, y: number): Affine => [x, 0, 0, y, 0, 0];

export interface GeoAffine {
  /** 構圖之後的畫面有多大（來源像素為單位） */
  outW: number;
  outH: number;
  /** 把來源整張畫上去時要套的變換 */
  m: Affine;
}

/**
 * 把 geo 換算成「輸出框 ← 來源」的仿射變換。梯形（keyV / keyH）會被忽略。
 * 其餘每一項的意義與順序都跟 composeCanvas 完全一致 —— 兩條路是同一份幾何。
 */
export function geoAffine(srcW: number, srcH: number, g: GeoParams): GeoAffine {
  const q = ((g.quarter % 4) + 4) % 4;
  const swap = q === 1 || q === 3;
  const W1 = Math.max(1, swap ? srcH : srcW);
  const H1 = Math.max(1, swap ? srcW : srcH);

  // ① 90 度旋轉 ＋ 翻轉（＝ stageCanvas 那一段）
  const cq = Math.round(Math.cos((q * Math.PI) / 2));
  const sq = Math.round(Math.sin((q * Math.PI) / 2));
  const m1 = mMul(
    mTrans(W1 / 2, H1 / 2),
    mMul(
      [cq, sq, -sq, cq, 0, 0],
      mMul(mScale(g.flipH ? -1 : 1, g.flipV ? -1 : 1), mTrans(-srcW / 2, -srcH / 2)),
    ),
  );

  // ② 微調角度 ＋ 自動蓋滿 ＋ 縮放平移（＝ warpCanvas 那一段，梯形留 0）
  const flat: GeoParams = { ...g, keyV: 0, keyH: 0 };
  const quad = targetQuad(W1, H1, flat);
  const local = placeQuad(quad, W1, H1, g.zoom ?? 1, g.offset || { x: 0, y: 0 });
  const s2q = squareToQuad(local);
  // squareToQuad 給的是「單位正方形 → local」，前面再串上「舞台座標 → 單位正方形」
  const m2 = mMul(
    [s2q.a, s2q.d, s2q.b, s2q.e, s2q.c, s2q.f],
    mScale(1 / W1, 1 / H1),
  );

  // ③ 裁切：把裁切框的左上角搬到原點
  const c = g.crop || FULL_CROP;
  const outW = Math.max(1, Math.round(c.w * W1));
  const outH = Math.max(1, Math.round(c.h * H1));
  const m = mMul(mTrans(-c.x * W1, -c.y * H1), mMul(m2, m1));
  return { outW, outH, m };
}

/** 裁切、放大、轉角度之後，整格原始畫面要比成品長邊大幾倍才夠清楚（沒裁切＝1） */
export function geoReach(srcW: number, srcH: number, g: GeoParams): number {
  const a = geoAffine(srcW, srcH, g), m = Math.max(Math.hypot(a.m[0], a.m[1]), Math.hypot(a.m[2], a.m[3]));
  return Math.max(1, Math.max(srcW, srcH) * m / Math.max(a.outW, a.outH));
}

/**
 * 影片的「這一格」套上構圖之後的畫布。
 *
 * out 傳進來就重複使用那一張（影片一秒要跑幾十次，每次開新的會把手機的
 * 畫布記憶體吃光）。整段就是一次 setTransform ＋ 一次 drawImage。
 */
export function geoFrameCanvas(
  src: CanvasImageSource,
  srcW: number,
  srcH: number,
  g: GeoParams,
  maxSize?: number,
  out?: HTMLCanvasElement,
): HTMLCanvasElement {
  const ga = geoAffine(srcW, srcH, g);
  const k = maxSize && Math.max(ga.outW, ga.outH) > maxSize
    ? maxSize / Math.max(ga.outW, ga.outH) : 1;
  const w = Math.max(1, Math.round(ga.outW * k));
  const h = Math.max(1, Math.round(ga.outH * k));
  const c = out || document.createElement('canvas');
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.imageSmoothingQuality = 'high';
  ctx.globalAlpha = 1;
  // copy：畫的同時把框外面清乾淨（轉了角度時四個角會露出來），省一次 clearRect
  ctx.globalCompositeOperation = 'copy';
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.transform(ga.m[0], ga.m[1], ga.m[2], ga.m[3], ga.m[4], ga.m[5]);
  ctx.drawImage(src, 0, 0, srcW, srcH);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

/**
 * 用 DOM 的 <video> 播的地方（經典拼圖）要的那一份：
 * 把同一個 geoAffine 寫成 CSS 的 matrix()，塞進一個 boxW×boxH 的框裡。
 *
 * 用法：外層一個 overflow:hidden 的框，裡面的 <video> 用回傳的 width/height
 * 當版面尺寸、transform 當變換，transformOrigin 設 '0 0'。
 * 因為兩邊吃的是同一個矩陣，預覽跟匯出不可能對不起來。
 */
export function geoCssBox(srcW: number, srcH: number, g: GeoParams, boxW: number, boxH: number) {
  const ga = geoAffine(srcW, srcH, g);
  const sx = boxW / ga.outW, sy = boxH / ga.outH;
  const m = ga.m;
  const n = (v: number) => Number(v.toFixed(6));
  return {
    width: srcW,
    height: srcH,
    transform: `matrix(${n(sx * m[0])}, ${n(sy * m[1])}, ${n(sx * m[2])}, ${n(sy * m[3])}, ${n(sx * m[4])}, ${n(sy * m[5])})`,
  };
}

/** 完整的構圖結果：翻轉 → 鏡像 → 梯形校正 → 角度 → 裁切。 */
export function composeCanvas(
  img: CanvasImageSource,
  srcW: number,
  srcH: number,
  g: GeoParams,
  maxSize?: number
): HTMLCanvasElement {
  const base = stageAndWarp(img, srcW, srcH, g, maxSize);
  if (isCropFull(g.crop)) return base;

  const cx = Math.max(0, Math.min(base.width - 1, Math.round(g.crop.x * base.width)));
  const cy = Math.max(0, Math.min(base.height - 1, Math.round(g.crop.y * base.height)));
  const cw = Math.max(1, Math.min(base.width - cx, Math.round(g.crop.w * base.width)));
  const ch = Math.max(1, Math.min(base.height - cy, Math.round(g.crop.h * base.height)));

  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  out.getContext('2d')!.drawImage(base, cx, cy, cw, ch, 0, 0, cw, ch);
  return out;
}

/** 依比例把裁切框調成合法的最大置中矩形。 */
export function fitCropToAspect(crop: CropRect, frameW: number, frameH: number, ratio: number | null): CropRect {
  if (ratio === null) return crop;
  const targetPx = ratio * frameH / frameW; // 換算成 normalized 空間的 w/h
  let w = crop.w;
  let h = w / targetPx;
  if (h > 1) { h = 1; w = h * targetPx; }
  if (w > 1) { w = 1; h = w / targetPx; }
  const cx = crop.x + crop.w / 2;
  const cy = crop.y + crop.h / 2;
  let x = cx - w / 2;
  let y = cy - h / 2;
  x = Math.max(0, Math.min(1 - w, x));
  y = Math.max(0, Math.min(1 - h, y));
  return { x, y, w, h };
}

/* ── 完整構圖（含梯形）的投影矩陣 ──
 * 跟 geoAffine 同一份幾何，只是不把梯形丟掉：回傳 3×3（列優先）「輸出 ← 來源」的投影變換。
 * 人像、仿色這類「在原圖座標上作畫」的工具用它把畫面照構圖顯示（CSS matrix3d），
 * 手指位置再用反矩陣換回原圖座標 —— 預覽跟導出吃的是同一份構圖。 */
export type Mat3 = [number, number, number, number, number, number, number, number, number];
const m3Mul = (A: Mat3, B: Mat3): Mat3 => {
  const r = new Array(9) as Mat3;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
    r[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
  return r;
};
const aff3 = (m: Affine): Mat3 => [m[0], m[2], m[4], m[1], m[3], m[5], 0, 0, 1];
export function invMat3(m: Mat3): Mat3 | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const k = 1 / det;
  return [A * k, -(b * i - c * h) * k, (b * f - c * e) * k, B * k, (a * i - c * g) * k, -(a * f - c * d) * k, C * k, -(a * h - b * g) * k, (a * e - b * d) * k];
}
export const applyMat3 = (m: Mat3, x: number, y: number): [number, number] => {
  const w = m[6] * x + m[7] * y + m[8];
  return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
};
export interface GeoHomography { outW: number; outH: number; H: Mat3; inv: Mat3 }
export function geoHomography(srcW: number, srcH: number, g: GeoParams): GeoHomography | null {
  const q = ((g.quarter % 4) + 4) % 4;
  const swap = q === 1 || q === 3;
  const W1 = Math.max(1, swap ? srcH : srcW);
  const H1 = Math.max(1, swap ? srcW : srcH);
  const cq = Math.round(Math.cos((q * Math.PI) / 2));
  const sq = Math.round(Math.sin((q * Math.PI) / 2));
  const m1 = mMul(mTrans(W1 / 2, H1 / 2), mMul([cq, sq, -sq, cq, 0, 0], mMul(mScale(g.flipH ? -1 : 1, g.flipV ? -1 : 1), mTrans(-srcW / 2, -srcH / 2))));
  const local = placeQuad(targetQuad(W1, H1, g), W1, H1, g.zoom ?? 1, g.offset || { x: 0, y: 0 });
  const s = squareToQuad(local);
  const S: Mat3 = [s.a, s.b, s.c, s.d, s.e, s.f, s.g, s.h, 1];
  const c = g.crop || FULL_CROP;
  const outW = Math.max(1, Math.round(c.w * W1)), outH = Math.max(1, Math.round(c.h * H1));
  const H = m3Mul(aff3(mTrans(-c.x * W1, -c.y * H1)), m3Mul(S, m3Mul([1 / W1, 0, 0, 0, 1 / H1, 0, 0, 0, 1], aff3(m1))));
  const inv = invMat3(H);
  return inv ? { outW, outH, H, inv } : null;
}

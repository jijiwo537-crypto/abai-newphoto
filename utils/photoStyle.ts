/* 跨頁拼圖「樣式」裡的陰影與混合：預覽、IG 預覽、成品、影片都用這一份。
 *
 * 陰影
 *   ‧ 形狀取自「已經裁好、描好邊的那張照片」的透明度，所以去背、圓形、愛心、羽化的影子都跟著輪廓走。
 *   ‧ 模糊與距離都用照片短邊當單位：放大縮小照片時影子等比例跟著變，換解析度存檔也一樣。
 *   ‧ 方向是畫面上的方向（光從哪裡來是固定的）：照片轉了角度，影子還是落在同一邊。
 *   ‧ 模糊過的影子沒有細節，只算到「模糊半徑有 4 個像素」的大小再平滑放大，看不出差別，但省下大量記憶體；
 *     不模糊的硬影子則照原本的清晰度算。
 *
 * 混合
 *   十六種都是 W3C 合成標準裡的公式（跟專業修圖軟體同名的那幾種一樣）：預覽用 mix-blend-mode，成品用畫布的同名模式。
 *   陰影、發光、照片先合成一張，再整張跟下面的東西混合（Figma 的做法）；透明度也是整張一起算，所以不會從照片裡透出自己的影子。 */

export const PHOTO_BLENDS = [
  ['normal', '正常'],
  ['darken', '變暗'], ['multiply', '色彩增值'], ['color-burn', '加深顏色'],
  ['lighten', '變亮'], ['screen', '濾色'], ['color-dodge', '加亮顏色'],
  ['overlay', '覆蓋'], ['soft-light', '柔和光'], ['hard-light', '實光'],
  ['difference', '差異化'], ['exclusion', '排除'],
  ['hue', '色相'], ['saturation', '飽和度'], ['color', '顏色'], ['luminosity', '明度'],
] as const;
export type PhotoBlend = typeof PHOTO_BLENDS[number][0];
const KNOWN = new Set<string>(PHOTO_BLENDS.map(b => b[0]));

export interface PhotoStyle {
  /** 陰影濃度 0～100（0＝沒有） */
  imgShadow?: number;
  /** 模糊 0～100、距離 0～100、方向 0～360（0＝右、90＝下） */
  imgShadowBlur?: number;
  imgShadowDist?: number;
  imgShadowAngle?: number;
  imgShadowColor?: string;
  /** 跟下面的東西怎麼混合；沒有＝正常 */
  imgBlend?: string;
}

export const PHOTO_SHADOW_DEFAULTS = { imgShadowBlur: 40, imgShadowDist: 30, imgShadowAngle: 90, imgShadowColor: '#000000' } as const;

/** 有在用的混合模式；正常、沒設定、不認得的（舊版 App 打開新專案反過來也一樣安全）都回 null */
export const photoBlend = (o: PhotoStyle): Exclude<PhotoBlend, 'normal'> | null =>
  o.imgBlend && o.imgBlend !== 'normal' && KNOWN.has(o.imgBlend) ? o.imgBlend as Exclude<PhotoBlend, 'normal'> : null;

export type ShadowSpec = { alpha: number; sigma: number; dx: number; dy: number; pad: number; color: string };

/** 模糊、距離拉到 100 時佔照片短邊多少。12/28 使用者：下面範圍太大 —— 以前是 .12 和 .3，影子散到照片外面三成；
    現在預設只露出短邊的 5～6%，貼著照片、邊緣柔，拉到底也不會變成一大片 */
const SHADOW_BLUR = .055, SHADOW_DIST = .1;

/** unit＝照片短邊（要畫的那個座標系裡有多長）。dx、dy 已經換成照片自己的座標（照片轉了角度也對） */
export function photoShadow(o: PhotoStyle & { rotation?: number }, unit: number): ShadowSpec | null {
  const amt = Math.max(0, Math.min(100, o.imgShadow || 0)) / 100;
  if (!amt || !(unit > 0)) return null;
  const sigma = Math.max(0, Math.min(100, o.imgShadowBlur ?? PHOTO_SHADOW_DEFAULTS.imgShadowBlur)) / 100 * unit * SHADOW_BLUR;
  const dist = Math.max(0, Math.min(100, o.imgShadowDist ?? PHOTO_SHADOW_DEFAULTS.imgShadowDist)) / 100 * unit * SHADOW_DIST;
  const a = ((o.imgShadowAngle ?? PHOTO_SHADOW_DEFAULTS.imgShadowAngle) - (o.rotation || 0)) * Math.PI / 180;
  return { alpha: amt, sigma, dx: Math.cos(a) * dist, dy: Math.sin(a) * dist, pad: sigma * 3 + unit * .004, color: o.imgShadowColor || PHOTO_SHADOW_DEFAULTS.imgShadowColor };
}

/** 影子最遠會伸到照片外面多遠（同一個座標系） */
export const shadowReach = (s: ShadowSpec | null) => s ? s.pad + Math.max(Math.abs(s.dx), Math.abs(s.dy)) : 0;

/** 影子圖要算多大：回傳寬高與倍率。w、h＝照片（含描邊）的像素大小，sigma、pad 也是像素 */
export function shadowRaster(w: number, h: number, sigma: number, pad: number, maxSide = 2048) {
  const W = w + pad * 2, H = h + pad * 2;
  const k = Math.min(1, maxSide / Math.max(W, H), sigma > 0 ? 4 / sigma : 1);
  return { width: Math.max(1, Math.round(W * k)), height: Math.max(1, Math.round(H * k)), k };
}

/** 照片輪廓的影子（不透明的純色，濃度由外面乘上去）。回傳的畫布蓋住「照片＋四周 pad」那一塊 */
export function paintPhotoShadow(out: HTMLCanvasElement, source: CanvasImageSource, w: number, h: number, s: Pick<ShadowSpec, 'sigma' | 'pad' | 'color'>, maxSide?: number) {
  const r = shadowRaster(w, h, s.sigma, s.pad, maxSide);
  if (out.width !== r.width || out.height !== r.height) { out.width = r.width; out.height = r.height; }
  const g = out.getContext('2d');
  if (!g) return out;
  const kx = r.width / (w + s.pad * 2), ky = r.height / (h + s.pad * 2), far = r.width + 8;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, r.width, r.height);
  /* 先做一張純色剪影，再拿剪影去模糊。不能直接拿照片去投影：不透明的照片畫在畫布外面時，
     瀏覽器會認定「看不到」整個略過，連影子都不畫 */
  const x = s.pad * kx, y = s.pad * ky, sw = Math.max(1, w * kx), sh = Math.max(1, h * ky);
  const cut = document.createElement('canvas'); cut.width = r.width; cut.height = r.height;
  const c = cut.getContext('2d');
  if (!c) return out;
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  c.drawImage(source, x, y, sw, sh);
  c.globalCompositeOperation = 'source-in'; c.fillStyle = s.color; c.fillRect(0, 0, r.width, r.height);
  if (s.sigma > 0) {
    g.save();
    /* 剪影畫在畫布外面，只有影子落進來 */
    g.shadowColor = s.color; g.shadowBlur = s.sigma * 2 * Math.min(kx, ky); g.shadowOffsetX = far; g.shadowOffsetY = 0;
    g.drawImage(cut, -far, 0);
    g.restore();
  } else g.drawImage(cut, 0, 0);
  cut.width = cut.height = 0;
  return out;
}

/** 把畫好的一整層（off，跟 ctx 同尺寸）用混合模式疊上去，跟預覽的 mix-blend-mode 同一個算法。
 *  成品的畫布是廣色域，但畫面上的混合是在一般色域（sRGB）算的：同一個公式在兩種色域裡算出來的顏色不同
 *  （實光、差異化最明顯，鮮豔的地方差到看得出來）。所以在一張 sRGB 的畫布上混合，只把有蓋到的地方貼回去，其他地方的廣色域原封不動 */
export function blendLayer(ctx: CanvasRenderingContext2D, off: HTMLCanvasElement, mode: GlobalCompositeOperation, alpha: number, scratch: (key: string, w: number, h: number) => HTMLCanvasElement) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const wide = mode !== 'source-over' && (ctx.getContextAttributes?.() as any)?.colorSpace === 'display-p3' && !(window as any).__abaiQABlendWide;
  if (!wide) {
    ctx.globalAlpha *= alpha; ctx.globalCompositeOperation = mode; ctx.drawImage(off, 0, 0); ctx.restore(); return;
  }
  const W = ctx.canvas.width, H = ctx.canvas.height, work = scratch('blend-srgb', W, H), hold = scratch('blend-hold', W, H);
  const g = work.getContext('2d')!, h = hold.getContext('2d')!;
  for (const c of [g, h]) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, W, H); }
  g.drawImage(ctx.canvas, 0, 0);
  g.globalAlpha = alpha; g.globalCompositeOperation = mode; g.drawImage(off, 0, 0);
  /* 有蓋到的範圍：把這一層的透明度反覆疊到接近不透明（半透明的邊已經在上面混好了，貼回去要整格換掉，不能再淡一次） */
  h.drawImage(off, 0, 0);
  for (let i = 0; i < 6; i++) h.drawImage(hold, 0, 0);
  g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in'; g.drawImage(hold, 0, 0);
  g.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(work, 0, 0);
  ctx.restore();
}

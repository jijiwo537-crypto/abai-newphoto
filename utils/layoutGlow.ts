/* 從 utils/layoutLogic.ts 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { hexToHsv } from './hsv';
import { DEFAULT_COLORS, SHAPE_COLORS, TEXT_COLORS as NEW_TEXT_COLORS } from './colorPalettes';
import { glowAmount, glowToUi, glowFromUi } from './holeShapes';
import { boxBlurH, boxBlurV } from './featherBlur';
/** 文字發光的上限（滑桿 100）：原本上限 15 的 30% */
export const TEXT_GLOW_MAX = 4.05;

/* 發光專用色票：跟創意拼圖的圖案發光同一組（那邊是本體，這裡照抄同一套算法）。
   基準色 #9BD4C3 轉成 HSL 之後「只改色相」（飽和度與亮度完全不動），
   每 360/14 度取一顆、照色相排成一圈漸層；第一顆固定是純白。 */
export const GLOW_BASE = '#9BD4C3';
export const glowHslToHex = (h: number, sat: number, l: number) => {
  const c = (1 - Math.abs(2 * l - 1)) * sat;
  const hp = ((((h % 360) + 360) % 360)) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r1, g1, b1] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x]
    : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = l - c / 2;
  const to = (v: number) => Math.round(Math.max(0, Math.min(1, v + m)) * 255).toString(16).padStart(2, '0');
  return `#${to(r1)}${to(g1)}${to(b1)}`.toUpperCase();
};
/**
 * 色票的骨架：以 #9BD4C3 為基準，只轉色相（飽和度不動），
 * 每 360/14 度取一顆。**不排序** —— 直接從基準色的色相往前繞一圈，
 * 所以第一顆就是 #9BD4C3 本人，後面照色相順著滑過去、繞回原點，
 * 看起來還是一條連續的漸層。
 */
export const GLOW_RAMP = (() => {
  const r = parseInt(GLOW_BASE.slice(1, 3), 16) / 255;
  const g = parseInt(GLOW_BASE.slice(3, 5), 16) / 255;
  const b = parseInt(GLOW_BASE.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const l = (mx + mn) / 2;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h0 = 0;
  if (d !== 0) {
    h0 = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  }
  const step = 360 / 14;
  const hues: number[] = [];
  for (let i = 0; i < 14; i++) hues.push((((h0 + i * step) % 360) + 360) % 360);
  return { hues, sat, l };
})();

/** 名稱裡有「發光」的功能用這一組：亮度就是基準色本身的亮度 */
export const GLOW_COLORS = [...DEFAULT_COLORS];

/**
 * 其他借用同一組色票的功能（文字、描邊、圖形、底色…）用這一組：
 * 色相與飽和度完全照舊，只把**明度**（HSV 的 V）從基準色的 83 提到 90 ——
 * 只亮一點點，還是同一條漸層。
 */
export const GLOW_BASE_HSV = hexToHsv(GLOW_BASE);
export const SOFT_COLORS = [...SHAPE_COLORS];

/**
 * 文字顏色／文字描邊用的色票。
 * 就是上面那組淡的，只在最前面多墊一顆純黑 ——
 * 有黑色的色票，黑色一律排在純白前面。
 */
export const TEXT_COLORS = [...NEW_TEXT_COLORS];

/**
 * 圖形的發光：三段模糊疊起來（跟文字、圖片的發光同一套做法），
 * 顏色就用圖形自己的顏色。半徑跟著圖形大小走，放大縮小時觀感一致。
 */
/** 符號（emoji／特殊字）的發光上限：文字是 15，符號減半 */
export const SYMBOL_GLOW_MAX = 7.5;
/** 線條類貼圖的發光上限：原本的 40%（滑桿照樣 0～100）。創意拼圖、跨頁拼圖共用 */
export const LINE_GLOW_CAP = 0.2;   // 線條發光最大值（再減半）
/** 網格類貼圖的發光上限：原本的 10%（滑桿照樣 0～100，能調得更細） */
export const GRID_GLOW_CAP = 0.1;
/** 邊框類的發光上限是實心的六成；滑桿看起來一樣是 0～100 */
export const OUTLINE_GLOW_SCALE = 0.6;
export const shapeGlowToUi = (g: number | boolean | undefined, outline: boolean) =>
  outline ? Math.min(100, Math.round(glowAmount(g) * 100 / (3 * OUTLINE_GLOW_SCALE))) : glowToUi(g);
export const shapeGlowFromUi = (v: number, outline: boolean) => outline ? Math.max(0, Math.min(100, v)) * 3 * OUTLINE_GLOW_SCALE : glowFromUi(v);

/**
 * 把顏色往黑色壓一點，做出「不透明」的接縫顏色。
 * 排頁面時接縫一定要不透明：半透明的話，底下的深色工作區會從次像素的縫裡
 * 透出來，透多少完全看那條縫剛好落在像素格的哪個位置 —— 每條的深淺就不一樣。
 */
export const shadeHex = (hex: string | undefined, amount: number) => {
  const m = /^#?([0-9a-fA-F]{6})$/.exec((hex || '').trim());
  if (!m) return hex || '#ffffff';
  const n = parseInt(m[1], 16);
  const f = (v: number) => Math.round(v * (1 - amount));
  return `rgb(${f((n >> 16) & 255)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
};

/** 發光的單位模糊：跟文字一樣是 (強度/20) × 14，再疊 ×1、×2、×3 三層 */
export const GLOW_BLUR_UNIT = 14;
/** 三層裡最寬的那層是 1.5 個單位，散到 3.2σ 就看不見了 → 單位的 4.8 倍 */
export const GLOW_EXTENT = 4.8;

/** erfc 近似（Abramowitz & Stegun 7.1.26，誤差 < 1.5e-7），只用在 x ≥ 0 */
export const erfc = (x: number) => {
  const t = 1 / (1 + 0.3275911 * x);
  const y = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741
    + t * (-1.453152027 + t * 1.061405429))));
  return y * Math.exp(-x * x);
};

/**
 * 光暈：跟文字的發光同一套 —— 同一個形狀疊三層陰影，
 * 模糊半徑是「單位 ×1、×2、×3」，所以貼著邊很亮、往外拖一條長長的淡尾巴。
 *
 * 文字是直接讓 canvas 畫三次 shadow。但對一張矩形照片這樣做，
 * 四個角只會被兩個方向各照到一半，濃度天生是邊的一半（角落的光比較少）。
 * 所以這裡改成：先算每一格「離輪廓多遠」，再用三層高斯疊起來的亮度公式
 * 1 − Π(1 − erfc(d/σ√2)/2) 去換算（canvas 的 shadowBlur b 相當於 σ = b/2）。
 * 直邊上算出來的濃淡跟文字那三層一模一樣，而距離跟方向無關，
 * 四個角就自然跟邊一樣濃。
 */
export const makeGlowCanvas = (
  shape: CanvasImageSource,
  w: number, h: number,
  sx: number, sy: number, sw: number, sh: number,
  blurPx: number,
  color: string,
) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return c;
  g.drawImage(shape, sx, sy, sw, sh);

  const W = c.width, H = c.height;
  const px = g.getImageData(0, 0, W, H);
  const n = W * H;
  const unit = Math.max(0.5, blurPx);
  // 三層的 σ：shadowBlur = unit × k，而 shadowBlur b 相當於 σ = b/2
  const sigma = [1, 2, 3].map(k => (unit * k) / 2);
  const extent = unit * GLOW_EXTENT;

  // 距離場（兩次掃描的 chamfer 近似）：圖片裡面是 0，外面是離輪廓的距離
  const FAR = extent + 2;
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = px.data[i * 4 + 3] >= 128 ? 0 : FAR;
  const D1 = 1, D2 = Math.SQRT2;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let v = d[i];
      if (v === 0) continue;
      if (x > 0) v = Math.min(v, d[i - 1] + D1);
      if (y > 0) {
        v = Math.min(v, d[i - W] + D1);
        if (x > 0) v = Math.min(v, d[i - W - 1] + D2);
        if (x < W - 1) v = Math.min(v, d[i - W + 1] + D2);
      }
      d[i] = v;
    }
  }
  for (let y = H - 1; y >= 0; y--) {
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      let v = d[i];
      if (v === 0) continue;
      if (x < W - 1) v = Math.min(v, d[i + 1] + D1);
      if (y < H - 1) {
        v = Math.min(v, d[i + W] + D1);
        if (x < W - 1) v = Math.min(v, d[i + W + 1] + D2);
        if (x > 0) v = Math.min(v, d[i + W - 1] + D2);
      }
      d[i] = v;
    }
  }

  // 距離 → 亮度：三層高斯疊起來（跟文字疊三層 shadow 的結果相同）。
  // 每 0.5px 建一次查表，省掉每個像素算三次 erfc。
  const STEP = 0.5;
  const lutN = Math.ceil(extent / STEP) + 2;
  const lut = new Float32Array(lutN);
  for (let i = 0; i < lutN; i++) {
    let keep = 1;
    for (const s of sigma) keep *= 1 - 0.5 * erfc((i * STEP) / (s * Math.SQRT2));
    lut[i] = 255 * (1 - keep);
  }
  let a = new Float32Array(n);
  let b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = d[i] / STEP;
    const j = t | 0;
    a[i] = j >= lutN - 1 ? 0 : lut[j] + (lut[j + 1] - lut[j]) * (t - j);
  }
  // 距離是一格一格算出來的，補一次小模糊把 chamfer 的稜角磨平
  const r = Math.max(1, Math.round(sigma[0] * 0.6));
  for (let pass = 0; pass < 2; pass++) {
    boxBlurH(a, b, W, H, r); [a, b] = [b, a];
    boxBlurV(a, b, W, H, r); [a, b] = [b, a];
  }

  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color.replace('#', '#'));
  const cr = m ? parseInt(m[1], 16) : 255;
  const cg = m ? parseInt(m[2], 16) : 255;
  const cb = m ? parseInt(m[3], 16) : 255;
  for (let i = 0; i < n; i++) {
    px.data[i * 4] = cr;
    px.data[i * 4 + 1] = cg;
    px.data[i * 4 + 2] = cb;
    px.data[i * 4 + 3] = a[i];
  }
  g.putImageData(px, 0, 0);
  return c;
};

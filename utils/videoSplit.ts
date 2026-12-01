/* 影片原生合成（「拆開合成」，見 交接-給下一位Claude.md 第五節）：
   場景對「影片那一格的像素」是線性的（疊加、縮放、裁切、反鋸齒都是），所以同一個場景把影片那一格換成五種特殊畫面各畫一次：
     A＝全黑、B＝全白、C＝座標粗值（R＝u、G＝v、B＝u）、
     D、E＝座標細值：u、v 摺成週期 1/16 的三角波（連續，雙線性取樣不會錯），E 比 D 錯開四分之一週期 ——
       三角波在波峰、波谷會被平滑處理磨圓（解出來差 1～2 像素，細線就斷成一段一段），兩組錯開就永遠有一組在斜坡上，取那一組
   之後任何一格影片 V 的成品 = A + (B − A) × V(uv)，uv 由 (C−A)/(B−A) 解出粗值、再用 D／E 補細（精度約 1/8000）。
   這支是「標準答案」的 JS 版：網頁測試拿它跟直接畫的結果比；原生（VideoWriter 的合成）照同一套算 */

export const UV_FOLD = 16;
const triP = (p: number) => { const f = p - Math.floor(p); return 1 - Math.abs(2 * f - 1); };   // p 是「第幾個週期」
const tri = (x: number) => triP(x * UV_FOLD), tri2 = (x: number) => triP(x * UV_FOLD + .25);

/** 四種特殊畫面（跟影片同尺寸） */
export function splitFrames(w: number, h: number): { black: HTMLCanvasElement; white: HTMLCanvasElement; coarse: HTMLCanvasElement; fine: HTMLCanvasElement; fine2: HTMLCanvasElement } {
  const mk = (fill: (x: number, y: number, d: Uint8ClampedArray, i: number) => void) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d')!;
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; fill(x, y, img.data, i); img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0);
    return c;
  };
  return {
    black: mk((_x, _y, d, i) => { d[i] = d[i + 1] = d[i + 2] = 0; }),
    white: mk((_x, _y, d, i) => { d[i] = d[i + 1] = d[i + 2] = 255; }),
    coarse: mk((x, y, d, i) => { const u = (x + .5) / w, v = (y + .5) / h; d[i] = Math.round(u * 255); d[i + 1] = Math.round(v * 255); d[i + 2] = Math.round(u * 255); }),
    fine: mk((x, y, d, i) => { const u = (x + .5) / w, v = (y + .5) / h; d[i] = Math.round(tri(u) * 255); d[i + 1] = Math.round(tri(v) * 255); d[i + 2] = Math.round(tri(u) * 255); }),
    fine2: mk((x, y, d, i) => { const u = (x + .5) / w, v = (y + .5) / h; d[i] = Math.round(tri2(u) * 255); d[i + 1] = Math.round(tri2(v) * 255); d[i + 2] = Math.round(tri2(u) * 255); }),
  };
}

/** 粗值 c（0～1，誤差約 ±0.01）＋兩組三角波 t1（相位 0）、t2（錯開 1/4 週期）→ 精確座標。
    取「離波峰波谷比較遠」的那一組算候選位置（每個週期兩個），再用另一組和粗值挑出對的那一個 */
export function unfold(c: number, t1: number, t2: number): number {
  const useFirst = Math.abs(t1 - .5) <= Math.abs(t2 - .5);
  const t = useFirst ? t1 : t2, shift = useFirst ? 0 : .25, other = useFirst ? t2 : t1, otherShift = useFirst ? .25 : 0;
  const k = Math.floor(c * UV_FOLD);
  let best = c, bestScore = Infinity;
  for (let kk = k - 2; kk <= k + 2; kk++) for (const f of [t / 2, 1 - t / 2]) {
    const u = (kk + f - shift) / UV_FOLD;
    const score = Math.abs(triP(u * UV_FOLD + otherShift) - other) * 4 + Math.abs(u - c) * UV_FOLD;
    if (score < bestScore) { bestScore = score; best = u; }
  }
  return Math.min(1, Math.max(0, best));
}

/** 參考圖 + 一格影片 → 成品（RGBA，不透明）。V 是影片那一格的像素（vw×vh） */
export function reconstruct(A: Uint8ClampedArray, B: Uint8ClampedArray, C: Uint8ClampedArray, D: Uint8ClampedArray, E: Uint8ClampedArray,
  W: number, H: number, V: Uint8ClampedArray, vw: number, vh: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(W * H * 4);
  /* 縮小版本（每層長寬各一半，2×2 平均）：影片在畫面上被縮小時，瀏覽器會把好幾個像素平均成一個，
     只取一個點的話細節會閃爍、跟直接畫的不一樣。依每個像素實際縮小的程度，在相鄰兩層之間內插 */
  const levels: { d: Uint8ClampedArray; w: number; h: number }[] = [{ d: V, w: vw, h: vh }];
  while (levels.length < 6) {
    const p = levels[levels.length - 1]; if (p.w < 4 || p.h < 4) break;
    const w2 = Math.max(1, p.w >> 1), h2 = Math.max(1, p.h >> 1), d2 = new Uint8ClampedArray(w2 * h2 * 4);
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) for (let ch = 0; ch < 4; ch++) {
      const a = (yy: number, xx: number) => p.d[(Math.min(p.h - 1, yy) * p.w + Math.min(p.w - 1, xx)) * 4 + ch];
      d2[(y * w2 + x) * 4 + ch] = (a(2 * y, 2 * x) + a(2 * y, 2 * x + 1) + a(2 * y + 1, 2 * x) + a(2 * y + 1, 2 * x + 1) + 2) >> 2;
    }
    levels.push({ d: d2, w: w2, h: h2 });
  }
  const sampleL = (L: { d: Uint8ClampedArray; w: number; h: number }, u: number, v: number, ch: number) => {
    // 跟 drawImage 的雙線性一樣：像素中心在 (x+0.5)
    const fx = Math.min(L.w - 1, Math.max(0, u * L.w - .5)), fy = Math.min(L.h - 1, Math.max(0, v * L.h - .5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(L.w - 1, x0 + 1), y1 = Math.min(L.h - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
    const p = (x: number, y: number) => L.d[(y * L.w + x) * 4 + ch];
    return (p(x0, y0) * (1 - ax) + p(x1, y0) * ax) * (1 - ay) + (p(x0, y1) * (1 - ax) + p(x1, y1) * ax) * ay;
  };
  // 先把每個像素的座標解出來（縮小程度要看相鄰像素的座標差）
  const U = new Float32Array(W * H).fill(NaN), Vv = new Float32Array(W * H).fill(NaN);
  const cl = (x: number) => Math.min(1, Math.max(0, x));
  for (let p = 0, i = 0; p < W * H; p++, i += 4) {
    const kR = B[i] - A[i], kG = B[i + 1] - A[i + 1], kB = B[i + 2] - A[i + 2];
    if (kR <= 0 && kG <= 0 && kB <= 0) continue;
    // u 從紅（或藍）解、v 從綠解：用分母比較大的那個（照片被染色時比較準）
    const uk = kR >= kB ? 0 : 2, ku = uk === 0 ? kR : kB;
    const cu = ku > 0 ? (C[i + uk] - A[i + uk]) / ku : .5, cv = kG > 0 ? (C[i + 1] - A[i + 1]) / kG : .5;
    const tu = ku > 0 ? (D[i + uk] - A[i + uk]) / ku : 0, tv = kG > 0 ? (D[i + 1] - A[i + 1]) / kG : 0;
    const tu2 = ku > 0 ? (E[i + uk] - A[i + uk]) / ku : 0, tv2 = kG > 0 ? (E[i + 1] - A[i + 1]) / kG : 0;
    U[p] = unfold(cl(cu), cl(tu), cl(tu2)); Vv[p] = unfold(cl(cv), cl(tv), cl(tv2));
  }
  /** 這個像素位置，畫面上一個像素對應影片幾個像素（>1＝縮小）。看左右／上下鄰居，跨到別的擺放位置（座標跳很遠）的不算 */
  const footprint = (x: number, y: number) => {
    const p = y * W + x;
    let best = 0;
    const step = (q: number) => {
      if (q < 0 || q >= W * H || isNaN(U[q])) return Infinity;
      const du = Math.abs(U[q] - U[p]) * vw, dv = Math.abs(Vv[q] - Vv[p]) * vh;
      const d = Math.hypot(du, dv);
      return d > 16 ? Infinity : d;
    };
    const dx = Math.min(x + 1 < W ? step(p + 1) : Infinity, x > 0 ? step(p - 1) : Infinity);
    const dy = Math.min(y + 1 < H ? step(p + W) : Infinity, y > 0 ? step(p - W) : Infinity);
    best = Math.max(isFinite(dx) ? dx : 0, isFinite(dy) ? dy : 0);
    return best || 1;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, i = p * 4;
    out[i + 3] = 255;
    if (isNaN(U[p])) { out[i] = A[i]; out[i + 1] = A[i + 1]; out[i + 2] = A[i + 2]; continue; }
    const fp = footprint(x, y), lod = Math.min(levels.length - 1, Math.max(0, Math.log2(Math.max(1, fp))));
    const l0 = Math.floor(lod), l1 = Math.min(levels.length - 1, l0 + 1), t = lod - l0;
    for (let ch = 0; ch < 3; ch++) {
      const k = B[i + ch] - A[i + ch];
      if (k <= 0) { out[i + ch] = A[i + ch]; continue; }
      const a = sampleL(levels[l0], U[p], Vv[p], ch), b = t > 0 ? sampleL(levels[l1], U[p], Vv[p], ch) : a;
      out[i + ch] = A[i + ch] + k * (a * (1 - t) + b * t) / 255;
    }
  }
  return out;
}

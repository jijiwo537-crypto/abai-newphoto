/* 簡易拼圖照片形狀的羽化：浮點盒狀模糊、三次盒狀卷積核、只重算變化點附近的 alpha 羽化。
   從 components/GridLayoutTool.tsx 原封搬出（R32 第三步） */
/** 單次盒狀模糊（滑動視窗，邊界夾住）。三次疊起來就很接近高斯。 */
export const boxBlurH = (src: Float32Array, dst: Float32Array, w: number, h: number, r: number) => {
  const norm = 1 / (r * 2 + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let i = -r; i <= r; i++) acc += src[row + Math.min(w - 1, Math.max(0, i))];
    for (let x = 0; x < w; x++) {
      dst[row + x] = acc * norm;
      acc += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
};

export const boxBlurV = (src: Float32Array, dst: Float32Array, w: number, h: number, r: number) => {
  const norm = 1 / (r * 2 + 1);
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let i = -r; i <= r; i++) acc += src[Math.min(h - 1, Math.max(0, i)) * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = acc * norm;
      acc += src[Math.min(h - 1, y + r + 1) * w + x] - src[Math.max(0, y - r) * w + x];
    }
  }
};

/* 三次盒狀模糊（半徑 r）合起來就是一顆長 6r+1 的卷積核。 */
export const tripleBoxKernel = (r: number) => {
  let k = [1];
  /* r 可以是小數：中間 floor(r) 格權重 1，最外面那一格權重是小數部分 —— 盒子的寬度
     就連續地等於 2r+1（在縮小的那張上算時，半徑幾乎都不是整數）。 */
  const ri = Math.floor(r), fr = r - ri;
  const box = fr > 1e-6
    ? [fr, ...new Array(2 * ri + 1).fill(1), fr].map(v => v / (2 * r + 1))
    : new Array(2 * ri + 1).fill(1 / (2 * ri + 1));
  for (let pass = 0; pass < 3; pass++) {
    const out = new Array(k.length + box.length - 1).fill(0);
    for (let i = 0; i < k.length; i++) for (let j = 0; j < box.length; j++) out[i + j] += k[i] * box[j];
    k = out;
  }
  return Float32Array.from(k);
};
/* 只在「值有變化」的地方附近做卷積：離任何一個變化點超過 3r 的像素，
   模糊前後一模一樣（整段都是同一個值），直接照抄。羽化的遮罩只有邊緣那一圈
   在變，所以低羽化值時要算的像素從整張變成邊上薄薄一圈（不然拖到接近 0
   反而最卡：每一格都把一百萬個像素整張模糊六次）。結果跟逐格做三次是同一個數學式
   （形狀往內縮了 3r+1，四邊永遠是 0，橫直的先後順序不影響結果）。
   兩個方向都照列（row-major）順著記憶體走，不跳著讀。 */
/** 把 ImageData 的 alpha 做三次盒狀模糊（半徑 r），有覆蓋到的地方 RGB 填白。 */
export const featherBlurPixels = (px: ImageData, w: number, h: number, r: number) => {
  const K = tripleBoxKernel(r), L = K.length, R = (L - 1) >> 1;
  const n = w * h;
  const u = new Uint32Array(px.data.buffer, px.data.byteOffset, n);
  const b = new Float32Array(n);
  // ── 橫向：整列先照抄，再把變化點附近那幾段重算 ──
  const spans = new Int32Array(Math.max(16, w * 2));
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let ns = 0, lo = -1, hi = -2;
    let prev = u[row] >>> 24;
    b[row] = prev;
    for (let x = 1; x < w; x++) {
      const cur = u[row + x] >>> 24;
      b[row + x] = cur;
      if (cur !== prev) {
        const s0 = x - R > 0 ? x - R : 0, s1 = x - 1 + R < w - 1 ? x - 1 + R : w - 1;
        if (s0 <= hi + 1) { if (s1 > hi) hi = s1; }
        else { if (hi >= lo && lo >= 0) { spans[ns++] = lo; spans[ns++] = hi; } lo = s0; hi = s1; }
        prev = cur;
      }
    }
    if (hi >= lo && lo >= 0) { spans[ns++] = lo; spans[ns++] = hi; }
    for (let i = 0; i < ns; i += 2) {
      for (let j = spans[i], e = spans[i + 1]; j <= e; j++) {
        let acc = 0;
        for (let k = 0; k < L; k++) {
          const q = j - R + k;
          acc += K[k] * (u[row + (q < 0 ? 0 : q >= w ? w - 1 : q)] >>> 24);
        }
        b[row + j] = acc;
      }
    }
    /* 橫向改過的那幾段先寫回 u：直向那一趟只重算「上下有變化」的點，其他點保持 u 現在的值，
       所以 u 必須已經是橫向模糊後的結果。整列的卷積都算完了才寫（卷積讀的是原本的 u）。 */
    for (let i = 0; i < ns; i += 2) {
      for (let j = spans[i], e = spans[i + 1]; j <= e; j++) {
        const v = b[row + j], al = v <= 0 ? 0 : v >= 255 ? 255 : (v + 0.5) | 0;
        u[row + j] = al ? ((al << 24) | 0xFFFFFF) >>> 0 : 0;
      }
    }
  }
  // ── 直向 ──
  /* cnt[x] ＞ 0 ＝ 第 x 欄在這一列上下 R 之內有變化，要重算；用滑動計數，整趟照列走。
     dif 是「這一列跟上一列在第 x 欄不一樣」（0／1）。 */
  const dif = new Uint8Array(n);
  for (let i = w; i < n; i++) dif[i] = b[i] !== b[i - w] ? 1 : 0;
  const cnt = new Int32Array(w);
  for (let y = 1; y <= Math.min(h - 1, R); y++) { const o = y * w; for (let x = 0; x < w; x++) cnt[x] += dif[o + x]; }
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (cnt[x] === 0) continue;   // 這一點上下都一樣：保持原樣（u 裡就是原本的值）
      let acc = 0;
      for (let k = 0; k < L; k++) {
        const q = y - R + k;
        acc += K[k] * b[(q < 0 ? 0 : q >= h ? h - 1 : q) * w + x];
      }
      const al = acc <= 0 ? 0 : acc >= 255 ? 255 : (acc + 0.5) | 0;
      u[row + x] = al ? ((al << 24) | 0xFFFFFF) >>> 0 : 0;
    }
    // 視窗往下移一列：加進 y+1+R 那一條差、拿掉 y+1−R 那一條
    const add = y + 1 + R, sub = y + 1 - R;
    if (add < h) { const o = add * w; for (let x = 0; x < w; x++) cnt[x] += dif[o + x]; }
    if (sub > 0) { const o = sub * w; for (let x = 0; x < w; x++) cnt[x] -= dif[o + x]; }
  }
};

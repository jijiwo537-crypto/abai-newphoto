/** 有畫到東西的範圍（兩端都包含；x1 < x0＝整張都空的）。一次比一整個像素、從四邊往內找，找到就停 ——
 *  跟逐點比透明度的結果完全一樣，只是每種符號第一次用不必再卡 0.1 秒（1/1 連點符號量到的） */
export function inkBounds(data: Uint8ClampedArray, w: number, h: number) {
  const px = new Uint32Array(data.buffer, data.byteOffset, w * h);
  let y0 = 0, i = 0; const n = w * h; while (i < n && !px[i]) i++;
  if (i === n) return { x0: w, y0: h, x1: -1, y1: -1 };
  y0 = Math.floor(i / w); let j = n - 1; while (!px[j]) j--; const y1 = Math.floor(j / w);
  let x0 = w, x1 = -1;
  for (let y = y0; y <= y1; y++) {
    const row = y * w;
    for (let x = 0; x < x0; x++) if (px[row + x]) { x0 = x; break; }
    for (let x = w - 1; x > x1; x--) if (px[row + x]) { x1 = x; break; }
  }
  return { x0, y0, x1, y1 };
}

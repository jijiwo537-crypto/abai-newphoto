/* 創意拼圖的版面幾何（從 components/CollageTool.tsx 原樣搬出來，原生版 ios/App/App/ABAICollageGeometry.swift 對照同一份）。 */

/** 四周包圍：遮罩把原圖整圈包起來 */
export const AROUND = 'mask-around';
/** 滿版：只有底圖，不繪製遮罩、遮罩圖案或連線。 */
export const FULL = 'image-full';
export type CanvasRatio = '1:1' | '3:4' | '4:3' | '2:3' | '3:2' | '4:5' | '5:4' | '9:16' | '16:9';
export const CANVAS_RATIO_VALUES: Record<CanvasRatio, number> = {
  '1:1': 1, '3:4': 3 / 4, '4:3': 4 / 3, '2:3': 2 / 3, '3:2': 3 / 2,
  '4:5': 4 / 5, '5:4': 5 / 4, '9:16': 9 / 16, '16:9': 16 / 9,
};
export const isCanvasRatio = (ratio?: string): ratio is CanvasRatio => !!ratio && ratio in CANVAS_RATIO_VALUES;
/** 數字＝切換比例的途中（從舊比例慢慢變到新比例） */
export const canvasRatioValue = (ratio?: string | number) => typeof ratio === 'number' ? ratio : isCanvasRatio(ratio) ? CANVAS_RATIO_VALUES[ratio] : 1;
/** 保留原排版中心，以指定比例中央裁切整張成品；內容本身不拉伸。 */
export const cropSizeToRatio = (w: number, h: number, ratio?: string | number) => {
  const r = canvasRatioValue(ratio);
  if (w / Math.max(1, h) > r) return { w: h * r, h };
  return { w, h: w / r };
};
/** b（邊框佔圖片的比例）→ 中間照片佔畫布的比例 */
export const aroundK = (b: number) => 1 / (1 + 2 * Math.max(0, b));
/** 中間照片佔畫布的比例 → b */
export const aroundB = (k: number) => Math.max(0, (1 / Math.max(0.01, k) - 1) / 2);
/** 這個排版下遮罩相對原圖的尺寸；四周包圍時遮罩就是整張輸出畫布 */
export const maskDims = (layout: string, bw: number, bh: number, maskScale: number) => {
  if (layout === AROUND) {
    /* 四周包圍：遮罩就是整張畫布，而且大小固定＝原圖大小。
       「比例」只縮中間那張照片，完全不動遮罩。

       反過來做的話 —— 比例愈大就把畫布往外撐（原圖×(1+2×比例)），
       於是拉比例時整張畫布的尺寸每一格都在變：圖案的座標系跟著變（圖案會跑掉）、
       主畫布與遮罩層每一格都要重新配置（滑桿因此只剩 8.5fps）。
       畫布固定之後，這三件事一次解決。 */
    const k = Math.max(0.05, Math.min(1, maskScale));
    return {
      mw: Math.round(bw),
      mh: Math.round(bh),
      padX: Math.round(bw * (1 - k) / 2),
      padY: Math.round(bh * (1 - k) / 2),
    };
  }
  return {
    mw: Math.round(bw * (layout.includes('left') || layout.includes('right') ? maskScale : 1)),
    mh: Math.round(bh * (layout.includes('top') || layout.includes('bottom') ? maskScale : 1)),
    padX: 0,
    padY: 0,
  };
};

/**
 * 版面真正的幾何。比例改的是整張成品，但不是把既有拼圖硬切掉：先決定
 * 成品尺寸，再依「佔比」重新分配照片區與遮罩區。如此 1/2 永遠代表遮罩
 * 在目前比例下仍是照片區的二分之一，切換比例也不會把某一側遮罩裁掉。
 */
export const layoutGeometry = (layout: string, bw: number, bh: number, maskScale: number, ratio?: string | number) => {
  const legacy = maskDims(layout, bw, bh, maskScale);
  const native = layout === 'mask-bottom' || layout === 'mask-top' ? { w: bw, h: bh + legacy.mh }
    : layout === 'mask-right' || layout === 'mask-left' ? { w: bw + legacy.mw, h: bh }
    : layout === AROUND ? { w: legacy.mw, h: legacy.mh }
    : { w: bw, h: bh };
  const size = ratio ? cropSizeToRatio(native.w, native.h, ratio) : native;
  const cw = size.w, ch = size.h;
  if (layout === FULL) {
    return { cw, ch, iw: cw, ih: ch, mw: 0, mh: 0, ix: 0, iy: 0, mx: 0, my: 0, padX: 0, padY: 0 };
  }
  if (layout === AROUND) {
    const k = Math.max(0.05, Math.min(1, maskScale));
    const iw = cw * k, ih = ch * k;
    const padX = (cw - iw) / 2, padY = (ch - ih) / 2;
    return { cw, ch, iw, ih, mw: cw, mh: ch, ix: padX, iy: padY, mx: 0, my: 0, padX, padY };
  }
  const m = Math.max(0.01, maskScale);
  if (layout === 'mask-bottom' || layout === 'mask-top') {
    const iw = cw, ih = ch / (1 + m), mw = cw, mh = ch - ih;
    return layout === 'mask-bottom'
      ? { cw, ch, iw, ih, mw, mh, ix: 0, iy: 0, mx: 0, my: ih, padX: 0, padY: 0 }
      : { cw, ch, iw, ih, mw, mh, ix: 0, iy: mh, mx: 0, my: 0, padX: 0, padY: 0 };
  }
  const iw = cw / (1 + m), ih = ch, mw = cw - iw, mh = ch;
  return layout === 'mask-right'
    ? { cw, ch, iw, ih, mw, mh, ix: 0, iy: 0, mx: iw, my: 0, padX: 0, padY: 0 }
    : { cw, ch, iw, ih, mw, mh, ix: mw, iy: 0, mx: 0, my: 0, padX: 0, padY: 0 };
};

/** 原圖 w×h 在這個排版下拼完之後，整張畫布有多大 */
export const collageSizeOf = (layout: string, w: number, h: number, maskScale: number, canvasRatio?: string | number) => {
  const g = layoutGeometry(layout, w, h, maskScale, canvasRatio);
  return { w: g.cw, h: g.ch };
};

/** 預覽照原比例縮進來，不管什麼比例四周都留 16px */
export const creativePreviewFit = (stageW: number, stageH: number, w: number, h: number) =>
  Math.min(Math.max(1, stageW - 32) / w,
    Math.max(1, stageH - 32) / h);

/**
 * 自訂遮罩照片用遮罩自己的單位算，版面改了裁切也不會跑掉。舊草稿維持原本置中填滿
 */
export const resolveMaskPhotoTransform = (t: any, iw: number, ih: number, fw: number, fh: number) => {
  const cover = Math.max(fw / Math.max(1, iw), fh / Math.max(1, ih));
  if (!t?.frameW || !t?.frameH) {
    const w = iw * cover, h = ih * cover;
    return { x: (fw - w) / 2, y: (fh - h) / 2, w, h, frameW: fw, frameH: fh };
  }
  const k = Math.max(fw / t.frameW, fh / t.frameH);
  const w = t.w * k, h = t.h * k;
  return { x: Math.min(0, Math.max(fw - w, fw / 2 + (t.x - t.frameW / 2) * k)),
    y: Math.min(0, Math.max(fh - h, fh / 2 + (t.y - t.frameH / 2) * k)),
    w, h, frameW: fw, frameH: fh };
};


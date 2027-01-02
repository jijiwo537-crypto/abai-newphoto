/* 創意拼圖的「物件」繪製（圖片、文字、符號、貼圖、圖形、遮罩物件、每種動畫）：從 components/CollageTool.tsx 原封搬出來。
   網頁（CollageTool）跟原生（共用核心 JavaScriptCore＋原生畫布，scripts/build-native-core.mjs）執行同一份，兩邊畫出來一定一樣。
   元件裡的狀態（選取、手勢、動畫時鐘…）由呼叫端透過 env 傳進來；這個檔不碰 React。 */
import { pinnedPhoto } from './pinnedPhotos';
import { paintSelectedAnimation, blurKeyOf } from './selectedAnimations';
import { paintTextBg, paintTextShadow, layoutText, drawTextRuns, drawUnderline, needsTextLayout, textInkShift, textInkShiftX, drawTextRunsAnimated, textFillStyle, setRunGradient, paintOuterStroke, paintTextDepth, paintDecoLines } from './textDeco';
import { waveWarp, revealPathD, drawWaveBatch, type WaveJob } from './waveWarp';
import { isBackdropMask, drawBackdropMask, drawBackdropMaskBatch, type BackdropMaskLayer } from './backdropMasks';
import { isFrameShape, paintFrameShape, isScatterFrame, polaroidPhotoRect } from './frameShapes';
import { get2dWide } from './colorSpace';
import { drawDimmedPhoto } from './creativePhotoLayout';
import { type PatternDirection } from './patternEntrance';
import { isScoreKind, scoreKindOf } from './scoreShapes';
import { fancyAlphaMask, applyFancyMask } from './fancyShapes';
import { strokeShapePath, cornerR, isImgShaped, withImgOutline, imgShapeInk, imgShapePathIn, fillTrackSquares, isOutlineShape, isArrowShape, strokeWithTexture, stripeCountFor, compositeOutlineInk, shapeMiterLimit, shapeGlowBlurs, shapeFeatherBlur, drawFeatheredShapeBody, strokeCompositeShape, shapeSupportsFeather, SHAPE_DEFAULT_COLOR, SHAPE_FIT, measureShapeInk, SPECIAL_LINE_KINDS, stitchKindD, lineEndsOf, GRID_SHAPE_KINDS, GRID_DOT_KINDS, COMPOSITE_SHAPE_KINDS } from './gridShapePaint';
import { TRACK_SQUARE_KINDS, shapePathD } from './shapePaths';
import { DEFAULT_FONT, SYMBOL_FONT, fontStack, primeCanvasFont, fontEpoch } from './fonts';
import { drawStableText, drawGlowText, shadowOnly } from './stableText';
import { measureSymbolStickerInk, measureSymbolUnitLayout, rasterizeSymbolAnimationLayers, rasterizeSymbolSticker, symbolBreatheScale, symbolStickerFontPx, symbolStickerOversample } from './symbolGeometry';
import { isTextHole, holeStretch, paintTextureInsideOutline, holeGlyph, glyphInk, patternPathBounds, drawHoleShape, paintTex, texOf, glowAmount } from './holeShapes';
import { isStripeLikeTex, STRIPE_N_DEFAULT } from './pattern';
import { isVideoEl } from './videoSource';
import { isBlurShape } from './blurShapes';




/* ── 新增圖形 ────────────────────────────────────────────────────── */

/**
 * 「新增圖形」用的路徑。
 * 形狀本體是經典拼圖那支 shapePathD（回傳 SVG 的 d 字串）——
 * 這裡只是把它包成 Path2D 畫在 canvas 上，所以兩個工具的圖形
 * **一定**是同一個形狀，不可能各自走鐘。
 * 路徑的座標是「左上角 (0,0) 到 (w,h)」，呼叫端負責搬到框心。
 */
export const shapePathCache = new Map<string, Path2D>();

export const shapePathBox = (
  kind: string, w: number, h: number,
  gridBaseW = w, gridBaseH = h,
  gridDotRadius = Math.min(gridBaseW, gridBaseH) / 160 * 2.325,
  ringReveal = 1,
) => {
  const key = [kind, w, h, gridBaseW, gridBaseH, gridDotRadius, ringReveal].join('|');
  const cached = shapePathCache.get(key);
  if (cached) return cached;
  const path = new Path2D(shapePathD(kind, w, h, gridBaseW, gridBaseH, gridDotRadius, ringReveal));
  shapePathCache.set(key, path);
  if (shapePathCache.size > 128) shapePathCache.delete(shapePathCache.keys().next().value!);
  return path;
};


/** 創意拼圖與經典拼圖共用同一份圖形路徑範圍；這裡把它換成物件座標。 */
/* 圖形（線條與網格除外）的選取框要「剛好貼著」墨水外緣：框線的內緣碰到
   圖形最外側的像素，但完全不壓到它。查表的 SHAPE_FIT 只是路徑的近似框，
   描邊的尖角（星形、三角形的 miter）、圓角星、對話框尾巴都會偏掉，
   所以這裡跟拼圖本身用同一組繪製呼叫（同一條路徑、同一種接角、外描邊），
   在離屏畫一次、掃 alpha，量出真正的墨水範圍。一種外形設定只量一次。 */
export const hugsShapeInk = (o: any) => o?.type === 'shape' && !SPECIAL_LINE_KINDS.has(o.kind) && !GRID_SHAPE_KINDS.has(o.kind);

/** 選取框中心線離墨水多遠（CSS px）。貼齊的圖形＝框線寬的一半（0.275）
    再加 0.175：墨水邊緣那一排抗鋸齒的半透明像素也不會被框線壓到，
    肉眼看起來仍是貼著。 */
/* 框線內緣要壓進墨水邊緣「超過一個實體像素」（0.36 CSS px，3 倍螢幕約 1.1 px）：
   框的內緣、圖的外緣各有一排半透明的抗鋸齒像素，重疊不到一個像素時，兩個半透明
   疊起來仍不是實心，會露出一條淡縫；它落在哪一邊隨倍率、位置而變（四邊縫隙各自跳）。
   iOS 模擬器實拍確認過。這裡的值＝框線中心離墨水的距離＝半根框線寬 − 0.36。 */
export const FRAME_BITE = 0.36;

export const selectionFrameGap = (o: any) => o?.type === 'image' ? 0.375 - FRAME_BITE : hugsShapeInk(o)
  // 字形圖案的墨水是字型度量，頂端比幾何路徑多一點誤差，多留 0.2。
  ? (o.kind === 'hole' && isTextHole(o.hole) ? 0.275 - FRAME_BITE + 0.2 : 0.275 - FRAME_BITE) : 2;

export const measuredShapeInk = (o: any) =>
  hugsShapeInk(o) && !(o.kind === 'hole' && isTextHole(o.hole)) ? measureShapeInk(o) : null;


/** 圖片形狀的「參考尺寸」：形狀與圖片在形狀裡的位移，都是照圖片本身的比例
    烤進那張成品的（見 fxCanvasOf），成品再整張鋪進物件框。四邊擠壓改了物件框
    的長寬比之後，形狀也就跟著被拉伸 —— 選取框、命中判斷、拖動範圍都要照這個
    比例算，再縮放回物件框，才會跟畫面上的形狀一致。影片不能擠壓，沿用物件框。 */
export const imgShapeRef = (o: any) => {
  const i = o?.img;
  const w = i && !isVideoEl(i) ? (i.naturalWidth || i.width || 0) : 0;
  const h = i && !isVideoEl(i) ? (i.naturalHeight || i.height || 0) : 0;
  return w > 0 && h > 0 ? { w, h } : { w: o?.w || 1, h: o?.h || 1 };
};

/** 形狀（拉伸後）在物件框裡真正佔的那一塊，單位跟 bw／bh 一樣。 */
export const imgShapeInkOf = (o: any, bw: number, bh: number) => {
  const R = imgShapeRef(o);
  const b = imgShapeInk(o.imgShape, R.w, R.h);
  const fx = bw / R.w, fy = bh / R.h;
  return { x: b.x * fx, y: b.y * fy, w: b.w * fx, h: b.h * fy };
};

/** 沿著（拉伸後的）形狀描一圈，往外讓 gp。 */
export const strokeImgShapeOutline = (ctx: CanvasRenderingContext2D, o: any, bw: number, bh: number, gp: number) => {
  const ink = imgShapeInkOf(o, bw, bh);
  const p = imgShapePathIn(o.imgShape, -bw / 2 + ink.x - gp, -bh / 2 + ink.y - gp, ink.w + gp * 2, ink.h + gp * 2);
  if (p) { ctx.stroke(p); return; }
  withImgOutline(ctx as any, -bw / 2 - gp, -bh / 2 - gp, bw + gp * 2, bh + gp * 2, o.imgShape, 0, 0,
    pp => { if (pp) ctx.stroke(pp); });
};


export const objectSelectionInk = (o: any, scale: number, gap: number) => {
  const bw = o.w * scale, bh = o.h * scale;
  const hug = measuredShapeInk(o);
  if (hug) return { x: hug.x * scale - gap, y: hug.y * scale - gap, w: hug.w * scale + gap * 2, h: hug.h * scale + gap * 2 };
  if (o.sym) {
    /* 外框使用固定基礎字級的規範化幾何，再跟物件一起等比縮放。
       縮放期間不可按每一幀的新字級重新掃描 alpha，否則 iOS 會卡頓且框會跳。 */
    const text = o.text || o.sym;
    const fam = o.sym ? SYMBOL_FONT : (o.fontFamily || DEFAULT_FONT);
    const layout = measureSymbolUnitLayout(text, fam, o.sym ? 100 : (o.size || 40));
    /* 新增、靜止、動畫與外框必須讀同一份幾何。長符號若在這裡另外建立
       animation raster 量一次，Mobile Safari 的寬度便會忽長忽短。 */
    const ink = measureSymbolStickerInk(text, fam);
    const stroke = (o.strokeWidth || 0) * (o.size / 40) * scale;
    const edge = gap + stroke;
    const w = ink.w * o.size * scale, h = ink.h * o.size * scale;
    return { x: (bw - w) / 2 - edge, y: (bh - h) / 2 - edge, w: w + edge * 2, h: h + edge * 2 };
  }
  if (o.type === 'shape' && o.kind !== 'hole') {
    const contour = compositeOutlineInk(o.kind, bw, bh, o.outlineWidth);
    if (contour) return { x:contour.x-gap, y:contour.y-gap, w:contour.w+gap*2, h:contour.h+gap*2 };
    const fit = SHAPE_FIT[o.kind] || [0, 0, 1, 1];
    const unit = ((o as any).lineBase || Math.max(o.w, o.h)) * scale / 160;
    // 外框跟繪製用同一套連續的線條幾何，格線的基本線寬是 1.5 單位，不是 6
    const line = GRID_SHAPE_KINDS.has(o.kind)
      ? 1.5 * unit * Math.max(1, Math.min(3, (o.lineW ?? 6) / 6))
      : Math.max(.4 * scale, (o.lineW ?? 6) * unit);
    // 描邊的寬度跟繪製同一條式子（線條類照線寬算，見 shape 繪製的 sw）
    const strokeEdge = SPECIAL_LINE_KINDS.has(o.kind) ? Math.min(8, Math.max(0, o.strokeW || 0)) / 6 * line : (o.strokeW || 0) * unit;
    const edge = gap + ((o.filled && o.kind !== 'line') ? 0 : line / 2) + strokeEdge;
    return {
      x: bw * fit[0] - edge, y: bh * fit[1] - edge,
      w: Math.max(1, bw * fit[2]) + edge * 2,
      // 線條本身的墨水高度是 0，框高只應由線寬與留白組成；額外塞 1px
      // 會只加在下方，造成線條看起來偏離選中框中心。
      h: (o.kind === 'line' ? 0 : Math.max(1, bh * fit[3])) + edge * 2,
    };
  }
  if (o.type === 'shape') {
    // 四邊擠壓過的借來圖形：照沒變形的框量，再跟著拉伸（見 holeStretch）
    const st = holeStretch({ hole: o.hole, filled: o.filled, textureBaseW: ((o as any).textureBaseW || o.w) * scale, textureBaseH: ((o as any).textureBaseH || o.h) * scale }, bw, bh);
    const size = Math.min(bw / st.sx, bh / st.sy);
    const ink0 = isTextHole(o.hole)
      ? (() => { const b = glyphInk(o.hole, holeGlyph(o.hole, o.text || '', o), size); return {x:-b.w/2,y:-b.h/2,w:b.w,h:b.h}; })()
      : patternPathBounds(o.hole, size);
    const ink = { x: ink0.x * st.sx, y: ink0.y * st.sy, w: ink0.w * st.sx, h: ink0.h * st.sy };
    const unit = ((o as any).lineBase || Math.max(o.w, o.h)) * scale / 160;
    const edge = gap + (o.filled === false ? (o.lineW ?? 6)*unit/2 : 0) + Math.min(4,o.strokeW || 0)*unit;
    return {x:bw/2+ink.x-edge,y:bh/2+ink.y-edge,w:ink.w+2*edge,h:ink.h+2*edge};
  }
  const ink = isImgShaped(o.imgShape) ? imgShapeInkOf(o, bw, bh) : imgShapeInk(o.imgShape, bw, bh);
  /* 圖片的描邊往外長「粗細＋間距」（單位＝長邊的 1/160，跟 fxCanvasOf 畫描邊同一條式子），
     選中框要把描邊一起框進去，拖描邊滑桿時框跟著即時變大變小 */
  const sx = o.type === 'image' && (o.imgStrokeWidth || 0) > 0
    ? ((o.imgStrokeWidth || 0) + (o.imgStrokeGap || 0)) * Math.max(bw, bh) / 160 : 0;
  return { x: ink.x - gap - sx, y: ink.y - gap - sx, w: ink.w + (gap + sx) * 2, h: ink.h + (gap + sx) * 2 };
};


/** 圖形調整面板用的滑桿，樣式跟經典拼圖那顆 ShapeEditorPanel 逐項相同 */
/** 大半徑發光的低解析度版本（見 drawObject 的發光段）。
    記憶體上限：整個 App 最多留 8 張（每張最多 1024 邊長）（淘汰的立刻把畫布縮成 0 釋放）；
    不能重用的路徑（線條「畫出來」動畫每格都是新路徑）不快取，共用一張暫存畫布。 */
export const lowResGlowCache = new Map<string, { c: HTMLCanvasElement; pad: number; kk: number }>();

/* 樂譜的波浪：不走 GPU 扭整張圖，直接把相位、振幅交給樂譜自己畫（每個點往上下位移）。
   振幅跟其他物件的波浪同一套：最多 10 個畫面單位、框高的 6.5%，乘上強度 */
export const scoreWaveOf = (o: any, f: any): [number, number] | undefined =>
  f && f.gridWave !== undefined && o?.type === 'shape' && isScoreKind(o.kind) && (f.waveMix === undefined || f.waveMix > 1e-5)
    ? [f.gridWave, Math.min(10 / Math.max(1, o.h || 1), .065) * Math.max(.15, (moOf(o).amp ?? 50) / 100) * (f.waveMix ?? 1)]
    : undefined;

/* 波浪物件的來源圖（只有物件那一塊）：內容沒變就不重畫、也不重新上傳到 GPU */
export const waveSrcCache = new Map<string, { model: any; sig: string; c: HTMLCanvasElement; ver: number }>();

/* 只在搬動（位移／旋轉／縮放）的動畫物件：照原樣畫好的那一張（每個物件一張，總共最多約 2400 萬像素） */
export const motionSpriteCache = new Map<string, { model: any; key: string; c: HTMLCanvasElement; hw: number; hh: number }>();

export let waveSrcVer = 0;

export const lowResGlowPathIds = new WeakMap<Path2D, number>();

export let lowResGlowSerial = 0;

export let lowResGlowScratch: HTMLCanvasElement | null = null;

export const lowResShapeGlow = (ctx: CanvasRenderingContext2D, path: Path2D, solid: boolean, bw: number, bh: number, rs: number[], color: string,
  squares: undefined | (() => typeof fillTrackSquares), kind: string, tbw: number, tbh: number, cacheable = true) => {
  const m = ctx.getTransform(); const dev = Math.max(1e-3, Math.hypot(m.a, m.b));
  // shadowBlur 是裝置像素、不吃變形：最小那層在縮小畫布上留 ~5px，品質不變
  const q = Math.max(1 / 8, Math.min(1 / 2, 5 / rs[0]));
  const dash = ctx.getLineDash();
  let key = '';
  if (cacheable) {
    let pid = lowResGlowPathIds.get(path); if (pid === undefined) { pid = ++lowResGlowSerial; lowResGlowPathIds.set(path, pid); }
    key = [pid, bw, bh, dev, q, rs.join(','), color, solid ? 1 : 0, ctx.lineWidth, ctx.lineJoin, ctx.lineCap, ctx.miterLimit, dash.join(','), ctx.lineDashOffset, squares ? 1 : 0, kind, tbw, tbh].join('|');
    const hit = lowResGlowCache.get(key);
    if (hit) { lowResGlowCache.delete(key); lowResGlowCache.set(key, hit); return hit; }
  }
  const pad = rs[rs.length - 1] / dev * 1.25 + ctx.lineWidth;          // 本地單位
  const k = dev * q;                                                     // 本地 → 小畫布像素
  // 上限 1024 邊長：極端放大時也不會配出超大畫布（模糊圖再放大，看不出差別）
  const kk = Math.min(k, 1024 / Math.max(1, bw + pad * 2), 1024 / Math.max(1, bh + pad * 2));
  const W = Math.max(1, Math.ceil((bw + pad * 2) * kk)), H = Math.max(1, Math.ceil((bh + pad * 2) * kk));
  let c: HTMLCanvasElement;
  if (cacheable) {
    c = document.createElement('canvas');
  } else {
    c = lowResGlowScratch || (lowResGlowScratch = document.createElement('canvas'));
  }
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const g = c.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
  // 形狀畫在畫布外面，只讓影子落進來
  const off = (bw + pad * 2) * 3;
  g.setTransform(kk, 0, 0, kk, (pad - off) * kk, pad * kk);
  g.shadowOffsetX = off * kk; g.shadowColor = color;
  g.fillStyle = g.strokeStyle = '#000';
  g.lineWidth = ctx.lineWidth; g.lineJoin = ctx.lineJoin; g.lineCap = ctx.lineCap; g.miterLimit = ctx.miterLimit;
  g.setLineDash(dash); g.lineDashOffset = ctx.lineDashOffset;
  for (const r of rs) {
    g.shadowBlur = r * q * kk / k;
    solid ? g.fill(path) : strokeShapePath(g, path, kind, bw, bh, tbw, tbh);
    if (squares) squares()(g, kind, bw, bh, tbw, tbh);
  }
  g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetX = 0;
  const out = { c, pad, kk };
  if (cacheable) {
    lowResGlowCache.set(key, out);
    while (lowResGlowCache.size > 8) {
      const [oldKey, old] = lowResGlowCache.entries().next().value!;
      lowResGlowCache.delete(oldKey); old.c.width = old.c.height = 0;
    }
  }
  return out;
};


export const easeOutBack = (p: number) => {
  const c1 = 1.70158, c3 = c1 + 1, q = p - 1;
  return 1 + c3 * q * q * q + c1 * q * q;
};


/* ── 速度 ──────────────────────────────────────────────────────
   面板上調的是「速度 0～100」，內部存的還是秒數。
   用指數對應而不是線性：線性的話中段幾乎感覺不到差別，
   而兩端又變化太劇烈。0 → 10 秒、50 → 1.7 秒、100 → 0.3 秒。 */
/* 滑桿還是 0～100，只是最慢端整個往上收：
   0 如果對應 10 秒，會慢到幾乎看不出在動；現在 0 對應 3.49 秒
   （＝舊刻度的 30 那一格），整條滑桿都落在真的有用的區間裡。 */
export const SPEED_SLOW = 3.49, SPEED_FAST = 0.3;

export const durFromSpeed = (sp: number) =>
  SPEED_SLOW * Math.pow(SPEED_FAST / SPEED_SLOW, Math.max(0, Math.min(100, sp)) / 100);


/** 一個元素的動態設定 */
export type MoCfg = {
  /** 進場 */
  delay: number; dur: number; in: string;
  direction?: PatternDirection;
  /** 常駐 */
  idle: string; amp: number; speed: number;
  /** 共用滑桿目前的位置（0～100，50＝各動畫自己的預設）。舊作品沒有時由實際值推回。 */
  shIn?: number; shAmp?: number; shSpeed?: number;
};

export const MO_DEFAULT: MoCfg = {
  delay: 0, dur: durFromSpeed(70), in: 'pop',
  // 速度 0.84＝面板上的 40
  idle: 'none', amp: 50, speed: 0.84,
};

export const moOf = (o: any): MoCfg => {
  const cfg = { ...MO_DEFAULT, ...(o && o.mo ? o.mo : null) };
  /* 舊草稿裡的「左右」也真正遷移到網格同款波浪，不只是改顯示名稱。 */
  if (cfg.idle === 'sway') cfg.idle = 'grid-wave';
  /* 符號不提供波浪；舊草稿若曾選過，恢復為靜止，其他物件維持原設定。 */
  if (o?.sym && cfg.idle === 'grid-wave') cfg.idle = 'none';
  /* 圖片原本的旋轉已由透明度呼吸取代；舊專案也直接遷移，不留下選單中
     看不到、但背景仍偷偷旋轉的舊狀態。 */
  if (o?.type === 'image' && cfg.idle === 'spin') cfg.idle = 'image-breathe';
  if (o?.type === 'shape' && GRID_SHAPE_KINDS.has(o.kind) && cfg.in === 'spring') cfg.in = 'grid-wave';
  return cfg;
};
   // 花式排列新進場比較長

/** 新增文字時預設放的字。跟經典拼圖同一個字串。 */
export const TEXT_PLACEHOLDER = '輸入文字';

/** 離開工具時把發光快取整個還回去 */
export const releaseLowResGlow = () => {
  for (const v of lowResGlowCache.values()) v.c.width = v.c.height = 0;
  lowResGlowCache.clear();
  if (lowResGlowScratch) { lowResGlowScratch.width = lowResGlowScratch.height = 0; lowResGlowScratch = null; }
};

/** 一次畫面需要的元件狀態（CollageTool 的 renderScene 傳進來） */
/** 物件小圖：單張、全部加起來最多幾個像素（4 bytes/px：全部約 24MB） */
const OBJECT_TILE_MAX = 2_400_000, OBJECT_TILES_MAX = 6_000_000;
/** 會往外散開的（發光、陰影、立體、底色、裝飾、邊框、模糊圖形…）：小圖要多留白，不然邊緣會被切掉 */
export const inkSpreads = (o: any) => glowAmount(o.glow) > 0 || (o.type === 'text'
  ? !!(o.shadowAmt || o.depth || o.bgOn || o.deco || o.stroke2Width)
  : isFrameShape(o.kind) || isScatterFrame(o.kind) || isBlurShape(o.kind) || isScoreKind(o.kind));
export type ObjectPaintEnv = { photoDrawn?: string; objects: any; isMain: any; waveObjectCanvasRef: any; vp: any; targetCanvas: any; ctx: any; animRef: any; swapHoverRef: any; aabbOf: any; s: any; backdropObjectTokens: any; backdropObjectSerial: any; imageState: any; backdropSceneFingerprint: any; photoRegion: any; compactSceneValue: any; maskScale: any; imageTransform: any; holes: any; objWarmStage: any; fxCanvasOf: any; objPlacement: any; polaPhotoRef: any; previewCapture: any; hideChromeRef: any; objPinchRef: any; editingFieldRef: any; editCaretRef: any; editingTextRef: any; objDragging: any; objPinching: any; symbolSizeTuningRef: any; motionTargetFlashRef: any; objStretching: any; tuningEdge: any; uiPx: any; shapeSel: any; fxTick: any; selectedObj: any; editingTextId: any; staticObjectTilesRef: any; directMaskPhotos: any };

export function makeObjectPainter(env: ObjectPaintEnv) {
  const { photoDrawn = '', objects, isMain, waveObjectCanvasRef, vp, targetCanvas, ctx, animRef, swapHoverRef, aabbOf, s, backdropObjectTokens, backdropObjectSerial, imageState, backdropSceneFingerprint, photoRegion, compactSceneValue, maskScale, imageTransform, holes, objWarmStage, fxCanvasOf, objPlacement, polaPhotoRef, previewCapture, hideChromeRef, objPinchRef, editingFieldRef, editCaretRef, editingTextRef, objDragging, objPinching, symbolSizeTuningRef, motionTargetFlashRef, objStretching, tuningEdge, uiPx, shapeSel, fxTick, selectedObj, editingTextId, staticObjectTilesRef, directMaskPhotos } = env;
    const objIndex = new Map<string, number>();
    objects.forEach((o, i) => objIndex.set(o.id, i));
    /* 這個遮罩底下的畫面有沒有變：整張場景＋比它低的物件（快取的是沒變的下層畫面，不是遮罩點陣）。
       一樣＝底下沒變，拖遮罩只改著色器和裁切幾何，不用重新上傳；影片、動畫每一格都在變 → 不給 */
    const underStamp = (o: any) => {
      if (!isMain || animRef.current || isVideoEl(imageState.img) || objects.some(v => isVideoEl(v.img))) return undefined;
      const at = objIndex.get(o.id) ?? 0, map = backdropObjectTokens.current;
      const lower = objects.filter((item, index) => o.below ? item.below && index < at : item.below || index < at).map(item => { if (!map.has(item)) map.set(item, ++backdropObjectSerial.current); return map.get(item); });
      return `${backdropSceneFingerprint}|${JSON.stringify(photoRegion, compactSceneValue)}|${photoDrawn}|${lower.join(',')}|${o.below ? 'below' : 'above'}|${s}|${vp.x},${vp.y}|${targetCanvas.width}x${targetCanvas.height}|${maskScale}|${JSON.stringify(imageTransform)}|${JSON.stringify(holes)}`;
    };
    /* 圖片、文字、符號與一般圖形共用網格同款波浪：先畫到透明層，再以
       細直片套用同一條連續正弦；網格圖形仍走既有向量切片。 */
    let waveObjectCanvas: HTMLCanvasElement | null = isMain ? waveObjectCanvasRef.current : null;
    let waveObjectCtx: CanvasRenderingContext2D | null = null;
    // 半透明圖形用的小暫存畫布（見 waveLayer）：一次畫面裡輪流給每一顆用
    let flatObjectCanvas: HTMLCanvasElement | null = null;
    let flatObjectCtx: CanvasRenderingContext2D | null = null;
    const waveLayer = (box?: { x: number; y: number; w: number; h: number }) => {
      /* 半透明圖形（進場淡入時每一顆都是）：用一張剛好框住這一顆的小畫布。
         同一張大畫布輪流給每一顆用的話，上一顆貼回去之後瀏覽器得先把整張大畫布
         複製一份才能清掉給下一顆 —— 四十顆就是每一格複製四十次全螢幕。 */
      if (box) {
        const c = flatObjectCanvas ??= document.createElement('canvas');
        if (c.width !== box.w || c.height !== box.h) { c.width = box.w; c.height = box.h; }
        const g = flatObjectCtx ??= c.getContext('2d');
        if (!g) return null;
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, box.w, box.h);
        g.translate(-vp.x - box.x, -vp.y - box.y);
        return { canvas: c, ctx: g };
      }
      if (!waveObjectCanvas) {
        waveObjectCanvas = document.createElement('canvas');
      }
      if (waveObjectCanvas.width !== targetCanvas.width || waveObjectCanvas.height !== targetCanvas.height) {
        waveObjectCanvas.width = targetCanvas.width;
        waveObjectCanvas.height = targetCanvas.height;
      }
      if (!waveObjectCtx) waveObjectCtx = waveObjectCanvas.getContext('2d');
      if (!waveObjectCtx || !waveObjectCanvas) return null;
      waveObjectCtx.setTransform(1, 0, 0, 1, 0, 0);
      waveObjectCtx.clearRect(0, 0, waveObjectCanvas.width, waveObjectCanvas.height);
      waveObjectCtx.translate(-vp.x,-vp.y);
      return { canvas: waveObjectCanvas, ctx: waveObjectCtx };
    };
    /** 這一次重畫的記號：這一格貼過的小圖不能被擠掉 */
    const paintTurn = {};
    let maskBatch:BackdropMaskLayer[]|null=null;
    /* 同一批連續的波浪物件：先記下來，遇到別的物件或畫完這一批時一次在 GPU 上合成、貼回畫面一次
       （每個物件各自從 GPU 貼回來都要等 GPU 做完，好幾個一起波浪就會掉幀） */
    let waveJobs:WaveJob[]|null=null;
    const flushWave=()=>{ if(waveJobs&&waveJobs.length){ const jobs=waveJobs; waveJobs=[]; drawWaveBatch(ctx,jobs); } };
    const drawObject = (o:any) => {
      /* 播動態時，每個物件有自己的一格（出場 ＋ 常駐）。
         靜態時 f 是 null，這一段完全不影響畫面。 */
      const f0 = animRef.current ? animRef.current.obj(o, objIndex.get(o.id) ?? 0) : null;
      /* 花式排列一顆一顆分開動、而且有星星在變淡：照透明度分層，一層畫一次（那一層的星星＋那一層的透明度），
         描邊、發光也跟著那顆星星一起變淡 */
      const tag = f0 && typeof (f0 as any).scoreAnim === 'string' ? (f0 as any).scoreAnim as string : null;
      const fm = tag ? fancyAlphaMask(scoreKindOf(o.kind, o.scoreSeed, tag), o.w, o.h, o.textureBaseW || o.w, o.textureBaseH || o.h) : null;
      /* 花式排列有星星在變淡：完整畫一次（'|m'＝星星照原本大小），在它自己的暫存層上蓋透明度遮罩（見 fancyAlphaMask） */
      if (fm && f0) { drawObject1(o, { ...f0, scoreAnim: `${tag}|m`, fancyMask: fm } as any); return; }
      drawObject1(o, f0);
    };
    const drawObject1 = (o:any, f:any) => {
      if (f && (f.k <= 0.002 || f.a <= 0.004)) return;
      /* 波浪交棒的第 0 幀必須和進場最後一幀逐像素相同。
         若 blend 還是 0 就不要提前切到分段重採樣的畫法，否則即便位移為 0，
         Safari 的分段縮放仍會讓邊緣看起來閃一下。 */
      const internalWave = f?.gridWave !== undefined
        && (f.waveMix === undefined || f.waveMix > 1e-5)
        && !(o.type === 'shape' && (GRID_SHAPE_KINDS.has(o.kind)||isBackdropMask(o.kind)||isScoreKind(o.kind)));
      const objectAlpha = ((o.opacity ?? ((o.alpha ?? 1) * 100)) / 100) * (f ? f.a : 1);
      // 不是波浪的物件要畫之前，先把排隊中的波浪物件畫掉（前後順序不變）
      if (!internalWave) flushWave();
      const dimPhoto=isMain&&swapHoverRef.current?.kind==='object'&&swapHoverRef.current.id===o.id;
      /* 半透明圖形必須先以不透明狀態合成完整本體、紋理、描邊與三層光，
         最後整張只套一次 alpha。若直接讓每一道筆畫各自半透明，重疊處會
         累加變深，甚至看見暫存畫布的矩形邊界。 */
      /* 只畫一筆（一個填色或一條線）的圖形，直接帶著透明度畫跟先疊好再套透明度是一樣的，
         不用暫存層；有描邊、發光、紋理、組合圖形這種會疊好幾筆的才需要。 */
      const singleStroke = o.type === 'shape' && glowAmount(o.glow) <= 0 && !((o.strokeW || 0) > 0)
        && texOf(o) === 'none' && !COMPOSITE_SHAPE_KINDS.has(o.kind) && !TRACK_SQUARE_KINDS.has(o.kind as string)
        && !GRID_SHAPE_KINDS.has(o.kind) && !(o.kind === 'hole' && f?.rayK !== undefined);
      // 花式排列的透明度遮罩要蓋在「只有這個貼圖」的暫存層上，所以一定走暫存層
      const flattenShapeAlpha = o.type === 'shape' && !isBackdropMask(o.kind) && ((objectAlpha < 0.999 && !singleStroke) || !!f?.fancyMask);
      /* 半透明圖形的暫存層只用到它自己那一塊：不要每一顆都清一整張畫布、再把整張畫布
         貼回來 —— 進場動畫時每一顆都在淡入，四十顆就是每一格清＋貼四十次全螢幕，
         物件一多就卡到幾乎不動。改成只算這一顆的外框（含發光、描邊的餘裕）。 */
      const flatBox = flattenShapeAlpha && !internalWave ? (() => {
        const k = Math.max(0, f?.k ?? 1), fx = f?.fx ?? 1;
        const rot = aabbOf((o.w || 1) * k * fx, (o.h || 1) * k, (o.rot || 0) + (f?.rot || 0));
        // 留給描邊與發光的餘裕：發光最大的那一層模糊半徑是長邊 × 0.135 × 強度，散到約 1.5 倍
        const long = Math.max(o.w || 1, o.h || 1) * k * s;
        const pad = long * (.08 + .21 * glowAmount(o.glow)) + 6 * s;
        const cx = (o.x + o.w / 2 + (f ? f.dx * o.w : 0)) * s - vp.x;
        const cy = (o.y + o.h / 2 + (f ? f.dy * o.h : 0)) * s - vp.y;
        const x0 = Math.max(0, Math.floor(cx - rot.bw * s / 2 - pad)), y0 = Math.max(0, Math.floor(cy - rot.bh * s / 2 - pad));
        const x1 = Math.min(targetCanvas.width, Math.ceil(cx + rot.bw * s / 2 + pad));
        const y1 = Math.min(targetCanvas.height, Math.ceil(cy + rot.bh * s / 2 + pad));
        return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      })() : undefined;
      if (flatBox && (flatBox.w <= 0 || flatBox.h <= 0)) return;
      const layer = (internalWave || flattenShapeAlpha) ? waveLayer(flatBox) : null;
      /* noMotion：畫成「沒有動畫位移／旋轉／縮放」的樣子（動畫貼圖快取用，見下面的 motionSprite） */
      const paintObject = (ctx: CanvasRenderingContext2D, flattened = false, noScale = false, noMotion = false) => {
      const tf = noMotion ? null : f;
      ctx.save();
      ctx.translate((o.x + o.w / 2 + (tf ? tf.dx * o.w : 0)) * s, (o.y + o.h / 2 + (tf ? tf.dy * o.h : 0)) * s);
      ctx.rotate(((o.rot || 0) + (tf ? tf.rot : 0)) * Math.PI / 180);
      if (tf && !noScale && (tf.k !== 1 || tf.fx !== 1)) ctx.scale(tf.k * tf.fx, tf.k);
      /* 物件本身的座標系（位移＋旋轉＋動畫縮放）：選中框之後要用這個畫，
         不能沿用文字自己加上去的字級、擠壓縮放，不然框會被放大、偏移（動畫頁的虛線框就是這樣變大） */
      const objBaseT = ctx.getTransform();
      ctx.globalAlpha = flattened ? 1 : objectAlpha;
      if (o.type==='shape'&&isBackdropMask(o.kind)) {
        if(maskBatch){maskBatch.push({kind:o.kind,w:o.w*s,h:o.h*s,settings:o,matrix:ctx.getTransform(),opacity:ctx.globalAlpha});ctx.restore();return;}
        drawBackdropMask(ctx,o.kind,o.w*s,o.h*s,o,ctx.canvas,f?undefined:underStamp(o),o.id);
      } else if (o.type === 'image' && o.img) {
        /* 虛線描邊有常駐動畫時，描邊不能烤進快取那張（快取是靠參數當 key 的，
           每一帧都變等於每一帧重算整張圖）。改成：快取那張不畫描邊，
           描邊在這裡即時畫一圈 —— 只是一條路徑，成本幾乎是零。 */
        const dashAnim = (o.imgStrokeDash || 0) > 0 ? (o.dashAnim || 'none') : 'none';
        const liveStroke = dashAnim !== 'none' && (o.imgStrokeWidth || 0) > 0;
        // 這一顆在畫布上實際佔多大 —— 影片用它把效果的工作尺寸夾到剛好夠用
        const onPx = Math.max(o.w, o.h) * s;
        const objWarm = objWarmStage.current?.id === o.id ? objWarmStage.current : null;
        let src2: any = objWarm ? objWarm.canvas : liveStroke
          ? (fxCanvasOf({ ...o, id: `${o.id}@nodash`, imgStrokeWidth: 0 }, isMain, onPx) || o.img)
          : (fxCanvasOf(o, isMain, onPx) || o.img);
        if (isMain && src2 === o.img && typeof HTMLImageElement !== 'undefined' && src2 instanceof HTMLImageElement) src2 = pinnedPhoto(src2, onPx);
        // 拍黑／白那兩張時記下這顆物件在場景裡的位置（見 objComposite）
        if (objWarm) objPlacement.current = { inv: ctx.getTransform().inverse(), ew: o.w * s, eh: o.h * s };
        /* 有形狀效果時畫布比原圖大一圈（留給發光與描邊），
           畫的時候要等比放大回去，圖片本體才會剛好落在原本的框上。 */
        const padX = (src2 as any).__padX || 0, padY = (src2 as any).__padY || 0;
        const ew = o.w * s * (1 + padX * 2), eh = o.h * s * (1 + padY * 2);
        /* 圖片的發光是「烤」在成品畫布裡的，沒辦法只調光的濃度。
           要讓光會閃，就再備一張「完全沒有光」的同款成品：
           先用目前的亮度畫含光那張，再把沒有光那張蓋回本體上 ——
           本體維持原樣，只有溢出去的那一圈光在動。
           兩張各有自己的快取（id 後面加了記號），所以不會互相洗掉。 */
        const gb = o.imgGlow && animRef.current?.glowObj ? animRef.current.glowObj(o) : 1;
        if (o.imgGlow && gb < 0.999) {
          const plain: any = fxCanvasOf({ ...o, id: `${o.id}@nog`, imgGlow: 0 }, isMain, onPx);
          if (plain) {
            const alpha0 = ctx.globalAlpha;
            ctx.globalAlpha = alpha0 * Math.max(0, Math.min(1, gb));
            ctx.drawImage(src2, -ew / 2, -eh / 2, ew, eh);
            ctx.globalAlpha = alpha0;
            const pX = plain.__padX || 0, pY = plain.__padY || 0;
            const pw = o.w * s * (1 + pX * 2), ph = o.h * s * (1 + pY * 2);
            ctx.drawImage(plain, -pw / 2, -ph / 2, pw, ph);
          } else {
            ctx.drawImage(src2, -ew / 2, -eh / 2, ew, eh);
          }
        } else if(dimPhoto)drawDimmedPhoto(ctx,src2,0,0,src2.naturalWidth||src2.width,src2.naturalHeight||src2.height,-ew/2,-eh/2,ew,eh);
        else ctx.drawImage(src2, -ew / 2, -eh / 2, ew, eh);

        /* 即時畫的虛線描邊。幾何跟烤進快取那條完全一樣：
           以圖片外緣往外讓半個線寬，圓角再加半個線寬。
           粗細的單位也照 fxCanvasOf 那條（長邊 / 160）。 */
        if (liveStroke) {
          /* 有形狀時描邊跟成品一樣是照圖片本身的比例算、再整張拉伸進物件框
             （四邊擠壓過就不是同一個比例）：先在參考比例的框裡算，再單軸縮放回去。 */
          const shR = isImgShaped(o.imgShape) ? imgShapeRef(o) : null;
          const bw = o.w * s, bh = shR ? o.w * s * shR.h / shR.w : o.h * s;
          const stretchY = shR ? (o.h * s) / Math.max(1e-6, bh) : 1;
          const unit = Math.max(bw, bh) / 160;
          const lw2 = (o.imgStrokeWidth || 0) * unit;
          const strokeGap2 = (o.imgStrokeGap || 0) * unit;
          const sr = o.imgRadius ? cornerR(o.imgRadius, bw, bh) + strokeGap2 + lw2 / 2 : 0;
          const seg = lw2 * (0.6 + ((o.imgStrokeDash || 0) / 100) * 4);
          const gap = seg * 0.85;
          /* 路徑總長（圓角矩形）：四條直邊 ＋ 四個角的圓弧 */
          const rw = bw + strokeGap2 * 2 + lw2, rh = bh + strokeGap2 * 2 + lw2;
          const rr = Math.min(sr, Math.min(rw, rh) / 2);
          const P = 2 * (rw - 2 * rr) + 2 * (rh - 2 * rr) + 2 * Math.PI * rr;
          const tt = animRef.current ? animRef.current.t : 0;
          const sp = Math.max(0.05, (o.dashSpeed ?? 100) / 100);
          ctx.save();
          if (stretchY !== 1) ctx.scale(1, stretchY);
          ctx.beginPath();
          /* 有選形狀的話，這條會動的虛線也要沿著形狀跑，不然預覽是星星、
             描邊卻是一個方框。dashPath 有值就代表要用它來 stroke。
             P（路徑總長）沿用圓角矩形的估算 —— 它只決定虛線跑動的節奏，
             差一點點看不出來，但真的去量每個形狀的周長並不划算。 */
          let dashPath: Path2D | undefined;
          withImgOutline(ctx as any, -rw / 2, -rh / 2, rw, rh, o.imgShape, rr, rr, pp => { dashPath = pp; });
          ctx.lineWidth = lw2;
          ctx.lineJoin = 'miter';
          ctx.miterLimit = 4;
          ctx.lineCap = 'butt';
          ctx.strokeStyle = o.imgStrokeColor || '#FFFFFF';
          if (dashAnim === 'march') {
            // 跑馬燈：整組虛線沿著路徑跑（一秒跑一組虛線＋空隙的長度 ×3）
            ctx.setLineDash([seg, gap]);
            ctx.lineDashOffset = -((tt * sp * (seg + gap) * 3) % (seg + gap));
          } else if (dashAnim === 'draw') {
            /* 描繪：從路徑起點（左上角）順時針一段一段長出來，繞滿一圈。
               要「一邊是虛線、一邊只長到某個進度」，單一個 [實,虛] 做不到 ——
               所以直接把已經長出來的那一段拆成一組一組的虛線寫進 dash 陣列，
               後面再補一個「跟整圈一樣長的空白」把還沒畫到的部分蓋掉。
               ×1.25 再夾住＝畫滿之後停一小段，不會一到底就立刻重來。 */
            const CYCLE = 2.6 / sp;
            const prog = Math.min(1, (((tt % CYCLE) + CYCLE) % CYCLE) / CYCLE * 1.25);
            const shown = P * prog;
            const arr: number[] = [];
            let acc = 0;
            // 上限 400 段：虛線再細也不會讓這個陣列爆掉
            while (acc < shown && arr.length < 800) {
              arr.push(Math.min(seg, shown - acc), gap);
              acc += seg + gap;
            }
            arr.push(0, P + seg);   // 剩下的整圈都是空白
            ctx.setLineDash(arr);
            ctx.lineDashOffset = 0;
          } else if (dashAnim === 'breath') {
            // 呼吸：跟發光的「呼吸I（breath2）」同一條 exp(sin) 曲線與週期
            ctx.setLineDash([seg, gap]);
            const CYCLE = 3.2 / sp;
            const w = ((((tt) % CYCLE) + CYCLE) % CYCLE) / CYCLE * Math.PI * 2;
            const E = Math.E, IE = 1 / Math.E;
            const e = (Math.exp(Math.sin(w - Math.PI / 2)) - IE) / (E - IE);
            ctx.globalAlpha = ctx.globalAlpha * (0.12 + 0.88 * e);
          }
          /* 形狀的路徑是以 (-rw/2, -rh/2) 為原點畫的，所以描的時候要把
             原點搬過去 —— withImgOutline 那一次的 translate 已經還原掉了。 */
          if (dashPath) { ctx.translate(-rw / 2, -rh / 2); ctx.stroke(dashPath); }
          else ctx.stroke();
          ctx.restore();
        }
      } else if (o.type === 'shape') {
        /* 圖形（新增圖形加進來的那些）。
           粗細的單位跟描邊同一條（長邊 / 160），所以物件放大縮小時
           框線的觀感一致；虛線的節奏也照描邊那條式子。 */
        const bw = o.w * s, bh = o.h * s;
        /* 線寬的單位用「新增時的大小」而不是現在的大小 —— 物件拉大拉小時
           框線、虛線的節奏、外描邊看起來都是同一個粗細。
           lineBase 是新增時記下來的長邊；舊草稿沒有這個欄位，就沿用原本
           的算法（跟著現在的大小走），行為不會突然變。 */
        const unit = ((o as any).lineBase || Math.max(o.w, o.h)) * s / 160;
        const lw = GRID_SHAPE_KINDS.has(o.kind)
          ? 1.5 * unit * Math.max(1, Math.min(3, (o.lineW ?? 6) / 6))
          : Math.max(0.4 * s, (o.lineW ?? 6) * unit);
        const col = o.color || SHAPE_DEFAULT_COLOR;
        const solid = o.filled && o.kind !== 'line';
        ctx.save();
        // 路徑是左上角起算的，所以先把原點從框心搬到左上角
        ctx.translate(-bw / 2, -bh / 2);
        /* 畫筆進場只套用在線條：沿著線條自身的長軸逐段揭露。
           物件旋轉後裁切也跟著轉，因此直向線會由上往下畫出。 */
        /* （截路徑而不是裁切畫布：發光、描邊才不會被切掉，見下面 shapeP） */
        const drawTip = o.mo?.in === 'draw' && SPECIAL_LINE_KINDS.has(o.kind) && f?.draw !== undefined && f.draw < 1
          ? bw * Math.max(0, f.draw) : undefined;
        ctx.lineJoin = o.kind === 'line' ? 'round' : 'miter';
        // 一律平頭：線條的兩端要切齊，不要圓角
        ctx.lineCap = 'butt';
        ctx.miterLimit = shapeMiterLimit(bw, bh);
        if ((o.dash || 0) > 0) {
          const seg = lw * (0.6 + ((o.dash || 0) / 100) * 4);
          ctx.setLineDash([seg, seg * 0.85]);
        } else ctx.setLineDash([]);
        /* 從圖案借過來的那幾種：直接走圖案本來那條管線畫。
           文字／圖片類的圖案只有實心（沒有空心版），跟清單一致。

           這一段如果畫完就 return，會同時造成三個問題：
             ① 只 restore 了自己那一層，最外面那一層（把原點搬到框心的那個
                translate）沒有還原 —— 後面每一個物件、遮罩、連線都疊在上一個
                的座標系上畫，所以整批往右下角愈跑愈遠；
             ② return 直接跳過了後面共用的「選取虛線框」，所以選中沒有框；
             ③ 也跳過了發光與點點，兩個都沒反應。
           改成跟其他圖形走同一條路：畫完就往下接，發光、點點、選取框、
           還原座標系全部共用同一段。 */
        if (o.kind === 'hole') {
          /* 整段畫法在共用模組裡（經典拼圖也吃同一支），
             這裡只負責把原點搬到框心再交出去。
             發光的半徑先乘上強度（面板那根 0～100 的滑桿）。
             線寬的單位跟上面的圖形同一個 —— 拉大不會變粗。 */
          const ga = glowAmount(o.glow);
          ctx.translate(bw / 2, bh / 2);
          const holeFeather = shapeSupportsFeather(o.kind, o.filled, o.hole)
            ? shapeFeatherBlur(bw, bh, o.shapeFeather) : 0;
          if (holeFeather > 0) ctx.filter = `blur(${holeFeather}px)`;
          drawHoleShape(ctx, {
            ...o,
            // 星芒「縮放II」：只有芒的長度跟著動畫變
            glintRayK: f?.rayK,
            lineUnit: unit,
            textureBaseW: ((o as any).textureBaseW || o.w) * s,
            textureBaseH: ((o as any).textureBaseH || o.h) * s,
          }, bw, bh, shapeGlowBlurs(bw, bh).map(r => r * ga));
          ctx.setLineDash([]);
          ctx.restore();
        } else if (isFrameShape(o.kind)) {
          // 邊框・霧白：沒有描邊、發光；紋理只疊在霧上
          paintFrameShape(ctx, o.kind, bw, bh, col, { ...(o as any).frameOpts, dimCell: isMain && swapHoverRef.current?.kind === 'pola' && swapHoverRef.current.id === o.id ? swapHoverRef.current.cell : undefined, itemFrame: (f as any)?.scatterItem, baseW: ((o as any).textureBaseW || o.w) * s, baseH: ((o as any).textureBaseH || o.h) * s, range: (o as any).frameRange, feather: (o as any).frameFeather, round: (o as any).frameRound }, texOf(o) === 'none' ? undefined : (tc, bodyPath) => {
            tc.save(); tc.clip(bodyPath); tc.translate(bw / 2, bh / 2);
            paintTex(tc, bw, bh, bw, bh, {
              ...o,
              textureBaseW: ((o as any).textureBaseW || o.w) * s,
              textureBaseH: ((o as any).textureBaseH || o.h) * s,
            });
            tc.restore();
          });
          ctx.restore();
        } else {
        const shapeP0 = shapePathBox(
          stitchKindD(scoreKindOf(o.kind, (o as any).scoreSeed, (f as any)?.scoreAnim, scoreWaveOf(o, f)), (o as any).lineGap), bw, bh,
          ((o as any).textureBaseW || o.w) * s,
          ((o as any).textureBaseH || o.h) * s,
          (((o as any).lineBase || Math.max(o.w, o.h)) * s / 160) * 2.325
            * Math.pow(
              Math.max(0.01,
                Math.max((o as any).textureBaseW || o.w, (o as any).textureBaseH || o.h)
                / Math.max(1, (o as any).lineBase || Math.max(o.w, o.h))
              ),
              0.35,
            ) * (GRID_DOT_KINDS.has(o.kind) ? Math.max(1, Math.min(3, (o.lineW ?? 6) / 6)) : 1),
          f?.ringReveal ?? 1,
        );
        const shapeP = drawTip === undefined ? shapeP0 : new Path2D(revealPathD(shapePathD(stitchKindD(scoreKindOf(o.kind, (o as any).scoreSeed, (f as any)?.scoreAnim, scoreWaveOf(o, f)), (o as any).lineGap), bw, bh), drawTip));
        if (solid) ctx.fillStyle = col;
        else { ctx.strokeStyle = col; ctx.lineWidth = lw; }

        /* 網格波浪不是搬動整個物件，而是把向量路徑切成細直片後，依 x 位置
           套用同一條連續正弦。進場用 reveal 從左往右揭露；常駐只循環 phase。
           composeMo 已保證進場＋常駐同選波浪時只會提供一個 gridWave。 */
        const paintShapePath = (fill: boolean) => {
          const phase = f?.gridWave;
          if (!GRID_SHAPE_KINDS.has(o.kind) || phase === undefined
              || (f?.waveMix !== undefined && f.waveMix <= 1e-5)) {
            fill ? ctx.fill(shapeP) : ctx.stroke(shapeP);
            return;
          }
          const reveal = f?.gridReveal === undefined ? 1 : Math.max(0, Math.min(1, f.gridReveal));
          const shownW = bw * reveal;
          if (shownW <= 0.01) return;
          /* 每段不是再做「整片同高」的階梯位移，而是用仿射剪切連接正弦
             兩端。相鄰段在同一個 y 精確接合，32～128 段就能得到次像素級
             的連續曲線，也比舊版數百次重畫 Path2D 更順。 */
          const slices = Math.max(32, Math.min(128, Math.ceil(bw / 8)));
          const sliceW = bw / slices;
          const amp = Math.min(10 * s, bh * 0.065)
            * Math.max(0.15, (o.mo?.amp ?? 50) / 100)
            * (f?.waveMix ?? 1);
          for (let i = 0; i < slices; i++) {
            const x = i * sliceW;
            if (x >= shownW) break;
            const x1 = Math.min(shownW, x + sliceW);
            const envelope = Math.sin(Math.PI * Math.min(1, reveal));
            const gain = f?.gridReveal === undefined ? 1 : Math.max(0.35, envelope);
            const dy0 = Math.sin((x / Math.max(1, bw) - phase) * Math.PI * 2) * amp * gain;
            const dy1 = Math.sin((x1 / Math.max(1, bw) - phase) * Math.PI * 2) * amp * gain;
            const slope = (dy1 - dy0) / Math.max(.001, x1 - x);
            ctx.save();
            ctx.beginPath();
            /* 半像素重疊只負責蓋住 clip 的抗鋸齒縫；兩段位移在交界相同，
               不會再產生較白或較粗的接線。 */
            /* 發光會長到框外：第一片往左、最後一片往右（全部顯示時）、上下都不切 */
            const far = Math.max(bw, bh) * 2 + 64 * s;
            const xl = i === 0 ? -far : x - .5, xr = x1 >= bw - 1e-3 ? bw + far : x1 + .5;
            ctx.rect(xl, -far, xr - xl, bh + far * 2);
            ctx.clip();
            ctx.transform(1, slope, 0, 1, 0, dy0 - slope * x);
            fill ? ctx.fill(shapeP) : ctx.stroke(shapeP);
            ctx.restore();
          }
        };
        // 發光：三段模糊疊起來，跟經典拼圖那邊同一組半徑
        const gAmt = glowAmount(o.glow);
        if (gAmt > 0) {
          ctx.save();
          ctx.shadowColor = o.glowColor || col;
          // 半徑乘上強度（面板那根 0～100 的滑桿）
          const glowRs = shapeGlowBlurs(bw, bh).map(r => r * gAmt);
          const plainGlow = !(solid && COMPOSITE_SHAPE_KINDS.has(o.kind))
            && (!GRID_SHAPE_KINDS.has(o.kind) || f?.gridWave === undefined || (f?.waveMix !== undefined && f.waveMix <= 1e-5));
          // 樂譜細節很多、範圍又大：小半徑也走縮小畫布，不然每拉一格都要整張重新模糊（手機上會一頓一頓）
          if (plainGlow && (glowRs[0] >= 10 || (isScoreKind(o.kind) && glowRs[0] > 0))) {
            /* 大半徑的發光：在縮小的畫布上模糊再放大貼回來。模糊本來就沒有細節，
               看起來一樣，但要算的像素少十幾倍（長線條、刺繡線發光時拉滑桿不再卡）。
               同一組參數畫過就直接重用（調別的滑桿、拖畫面時發光不用重算）。 */
            const glowImg = lowResShapeGlow(ctx, shapeP, solid, bw, bh, glowRs, o.glowColor || col,
              solid ? undefined : () => fillTrackSquares, o.kind, ((o as any).textureBaseW || o.w) * s, ((o as any).textureBaseH || o.h) * s, drawTip === undefined);
            /* 小畫布的寬高是無條件進位到整數像素的，照它真正的大小貼回去（＝像素÷縮放）。
               以前硬拉成 bw＋2×pad，每調一格發光、進位差就不一樣，發光的邊緣會微微伸縮 —— 看起來在抖 */
            ctx.drawImage(glowImg.c, -glowImg.pad, -glowImg.pad, glowImg.c.width / glowImg.kk, glowImg.c.height / glowImg.kk);
          } else
          /* 只畫光，本體由後面照常畫一次。以前每一層光都連本體一起畫，邊緣半透明的那一圈疊成不透明，
             就變成鋸齒的硬邊；半透明的圖形開發光也會變得比較不透明（使用者 12/28） */
          for (const r of shapeGlowBlurs(bw, bh)) {
            ctx.shadowBlur = r * gAmt;
            shadowOnly(ctx, () => {
            if (solid && COMPOSITE_SHAPE_KINDS.has(o.kind)) {
              drawFeatheredShapeBody(ctx, scoreKindOf(o.kind, (o as any).scoreSeed, (f as any)?.scoreAnim, scoreWaveOf(o, f)), bw, bh, o.shapeFeather, col,
                undefined, o.innerColor || '#FFFFFF', { innerSize: o.innerSize, outlineWidth: o.outlineWidth,
                  baseW: ((o as any).textureBaseW || o.w) * s, baseH: ((o as any).textureBaseH || o.h) * s });
            } else { paintShapePath(!!solid); if (!solid) fillTrackSquares(ctx, o.kind, bw, bh, ((o as any).textureBaseW || o.w) * s, ((o as any).textureBaseH || o.h) * s); }
            });
          }
          ctx.restore();
        }
        /* 描邊：畫在本體「底下」、寬度加倍 —— 本體會蓋住內半邊，
           留在外面的就是乾淨的一圈外描邊（跟文字的描邊同一種做法）。
           虛線只屬於本體，描邊那一圈一律是實線。 */
        /* 線條類（直線、波浪、閃電）：描邊照「線本身的粗細」算 —— 照長邊算的話，同樣的描邊數值，
           線拉得越長描邊就越粗，直線跟波浪的描邊也粗細不一。最大（8）＝兩側各多出約 1.33 倍線寬。 */
        const sw = SPECIAL_LINE_KINDS.has(o.kind)
          ? Math.min(8, Math.max(0, o.strokeW || 0)) / 6 * lw
          : Math.min(8, Math.max(0, o.strokeW || 0)) * unit;
        if (sw > 0) {
          ctx.save();
          ctx.setLineDash([]);
          ctx.lineJoin = 'round';
          ctx.miterLimit = 2;
          ctx.strokeStyle = o.strokeColor || '#000000';
          ctx.lineWidth = solid ? sw * 2 : lw + sw * 2;
          /* 線條類（直線、波浪、閃電）：描邊是線條本身「均勻往外擴一圈」，形狀要跟線條一致 ——
             轉角跟本體同一種接法與同一個尖角上限（閃電的折角是尖的，不能變成圓角），
             線頭跟本體一樣是平頭，再沿著線頭的方向補一段跟描邊一樣寬的平整外框（不是圓頭、也不是斜方塊）。 */
          const lineOutline = SPECIAL_LINE_KINDS.has(o.kind);
          if (lineOutline) {
            ctx.lineJoin = o.kind === 'line' ? 'round' : 'miter';
            ctx.miterLimit = shapeMiterLimit(bw, bh);
            ctx.lineCap = 'butt';
          }
          // 選中框的小方塊是方的，描邊轉角也要是直角（其他圖形維持圓角）
          if (TRACK_SQUARE_KINDS.has(o.kind as string)) { ctx.lineJoin = 'miter'; ctx.miterLimit = 4; }
          if (!strokeCompositeShape(ctx, o.kind, bw, bh, o.innerSize)) paintShapePath(false);
          if (lineOutline) {
            const d = drawTip === undefined ? shapePathD(stitchKindD(scoreKindOf(o.kind, (o as any).scoreSeed, (f as any)?.scoreAnim, scoreWaveOf(o, f)), (o as any).lineGap), bw, bh)
              : revealPathD(shapePathD(stitchKindD(scoreKindOf(o.kind, (o as any).scoreSeed, (f as any)?.scoreAnim, scoreWaveOf(o, f)), (o as any).lineGap), bw, bh), drawTip);
            const half = lw / 2 + sw;
            ctx.fillStyle = o.strokeColor || '#000000';
            for (const e of lineEndsOf(d)) {
              // 線頭往外（tx,ty）補 sw 長、跟描邊一樣寬（線寬＋兩側描邊）的一塊
              const nx = -e.ty, ny = e.tx;
              ctx.beginPath();
              ctx.moveTo(e.x + nx * half, e.y + ny * half);
              ctx.lineTo(e.x + nx * half + e.tx * sw, e.y + ny * half + e.ty * sw);
              ctx.lineTo(e.x - nx * half + e.tx * sw, e.y - ny * half + e.ty * sw);
              ctx.lineTo(e.x - nx * half, e.y - ny * half);
              ctx.closePath(); ctx.fill();
            }
          }
          ctx.restore();
        }
        if (solid) {
          if (GRID_DOT_KINDS.has(o.kind)) {
            /* 直接畫已帶固定點距與點徑的 shapeP，不能再用當前框重建一次。 */
            paintShapePath(true);
          } else drawFeatheredShapeBody(ctx, scoreKindOf(o.kind, (o as any).scoreSeed, (f as any)?.scoreAnim, scoreWaveOf(o, f)), bw, bh, o.shapeFeather, col, (tc, bodyPath) => {
            if (texOf(o) === 'none') return;
            tc.save(); tc.clip(bodyPath); tc.translate(bw / 2, bh / 2);
            paintTex(tc, bw, bh, bw, bh, {
              ...o,
              textureBaseW: ((o as any).textureBaseW || o.w) * s,
              textureBaseH: ((o as any).textureBaseH || o.h) * s,
            });
            tc.restore();
          }, o.innerColor || '#FFFFFF', { innerSize: o.innerSize, outlineWidth: o.outlineWidth,
            baseW: ((o as any).textureBaseW || o.w) * s, baseH: ((o as any).textureBaseH || o.h) * s });
        } else if (isArrowShape(o.kind) && isStripeLikeTex(texOf(o))) {
          /* 邊框箭頭的紋理畫在線條上（strokeWithTexture） */
          const tb = { textureBaseW: ((o as any).textureBaseW || o.w) * s, textureBaseH: ((o as any).textureBaseH || o.h) * s };
          strokeWithTexture(ctx, shapeP, bw, bh, JSON.stringify([texOf(o), o.dotSize, o.dotGap, o.dotSquash, o.dotColor,
            o.stripeN, o.stripeDir, o.stripeA, o.stripeB, tb.textureBaseW, tb.textureBaseH]), (tc, cw, ch) =>
            paintTex(tc, bw, bh, cw, ch, { ...o, ...tb,
              stripeN: stripeCountFor(o.stripeN ?? STRIPE_N_DEFAULT, o.stripeDir, bw, bh, cw, ch) }));
        } else {
          paintShapePath(false);
          fillTrackSquares(ctx, o.kind, bw, bh, ((o as any).textureBaseW || o.w) * s, ((o as any).textureBaseH || o.h) * s, lw,
            { w: sw, color: o.strokeColor || '#000000' });
          // 邊框：紋理懸空在框裡面（條紋不給邊框用）
          const t = texOf(o);
          if (!solid && isOutlineShape(o.kind, false) && (t === 'dot' || t === 'star' || t === 'heart') && shapeP) {
            const opts = { ...o, tex: t, textureBaseW: ((o as any).textureBaseW || o.w) * s, textureBaseH: ((o as any).textureBaseH || o.h) * s };
            paintTextureInsideOutline(ctx, shapeP, 0, 0, bw, bh, lw,
              JSON.stringify([o.kind, t, o.dotSize, o.dotGap, o.dotSquash, o.dotColor, opts.textureBaseW, opts.textureBaseH]),
              (tc, w, h) => paintTex(tc, w, h, w, h, opts));
          }
        }
        ctx.setLineDash([]);
        /* 花式排列：星星各自的透明度（這裡是只有這個貼圖的暫存層，座標正好是路徑座標） */
        if (flattened && f?.fancyMask) applyFancyMask(ctx, f.fancyMask, o.w, o.h, bw, bh);
        ctx.restore();
        }
      } else if (o.type === 'text') {
        // 文字用固定的邏輯字級排版。預覽放大是場景變換，不重新量字型和字距
        const textSceneScale=s;if(!o.sym)ctx.scale(textSceneScale,textSceneScale);
        { const s=o.sym?textSceneScale:1;
        // 正在畫布上直接編輯時，字交給疊在上面的 textarea 顯示
        /* 輸入中也照常由畫布畫字：輸入框只負責游標與鍵盤，本身的字是透明的。
           不把字交給 DOM 輸入框顯示：它的解析度、字距與基線都跟畫布不同，
           一打字字就變糊、位置也跟著跳。只有內容還是佔位文字時不畫。 */

        /* 文字的每一項屬性都跟經典拼圖對齊：字體、粗體／斜體、字距、描邊、發光。
           面板本身就是那邊那顆元件，所以這裡只要照著畫。 */
        const fam = o.sym ? SYMBOL_FONT : (o.fontFamily || DEFAULT_FONT);
        /* 文字四邊擠壓只改目前拖動的軸；字級、字距與另一邊保持不動。 */
        if (!o.sym) ctx.scale(
          o.w / Math.max(1, o.textStretchBaseW || o.w),
          o.h / Math.max(1, o.textStretchBaseH || o.h),
        );
        const weight = o.bold ? 800 : 400;
        const style = o.italic ? 'italic ' : '';
        /* 兩指縮放文字時字級每一幀都在變：瀏覽器每一幀依新字級重新排字、
           各自吸附像素，字就會抖。手勢期間固定用起手的字級排字，倍率交給
           矩陣；字距與描邊除回同一倍率，放開時畫面完全一致。 */
        const pinFont = !o.sym && objPinchRef.current?.id === o.id && objPinchRef.current.size0 ? objPinchRef.current.size0 : o.size;
        const fontK = !o.sym ? o.size / Math.max(1e-6, pinFont) : 1;
        if (fontK !== 1) ctx.scale(fontK, fontK);
        ctx.font = `${style}${weight} ${(o.sym ? o.size : pinFont) * s}px ${fontStack(fam)}`; primeCanvasFont(ctx.font);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const spacingPx = (o.letterSpacing || 0) * s / fontK;
        (ctx as any).letterSpacing = `${spacingPx}px`;
        /* Canvas 在每個字（含最後一個）後面都加字距，置中時整串會往左偏
           半個字距；補回去，字距才會跟選中框一樣從中心往兩邊長。 */
        const spacingShift = o.sym ? 0 : spacingPx / 2;
        // 多行、左右對齊、直排、底線：照段落畫（跟跨頁拼圖同一支 layoutText）
        const textFontPx = pinFont * s, textLineH = textFontPx * (o.lineHeight ?? 1.12);
        const textLayout = !o.sym && needsTextLayout(o as any, o.text || '')
          ? layoutText(ctx, o as any, o.text || '', textFontPx, textLineH, spacingPx) : null;
        /* 輸入中的游標：輸入框本身看不見（見下方 textarea），由畫布在目前
           插入點畫一條直線，跟字用同一個字型、字距與矩陣量位置。 */
        const drawEditCaret = () => {
          const text = o.text === TEXT_PLACEHOLDER ? '' : (o.text || '');
          const field = editingFieldRef.current;
          const sel = Math.max(0, Math.min(text.length, field?.selectionEnd ?? text.length));
          const total = text ? ctx.measureText(text).width : 0;
          const pre = sel ? ctx.measureText(text.slice(0, sel)).width - spacingPx / 2 : 0;
          const m = ctx.getTransform();
          const fontPx = (o.sym ? o.size : pinFont) * s;
          // 畫布上方用 DOM 畫游標：2 個 CSS px 寬、用 CSS 閃爍，跟跨頁拼圖一樣，閃爍時不必重畫場景
          const el = editCaretRef.current;
          if (!el) return;
          let x = spacingShift - total / 2 + pre, cy = 0;
          /* 多行／左右對齊／直排：找出插入點在第幾行第幾個字，照段落排版的位置畫游標 */
          if (needsTextLayout(o as any, text)) {
            const before = text.slice(0, sel).split('\n'), row = before.length - 1, col = before[row];
            const L = layoutText(ctx, o as any, text, fontPx, fontPx * (o.lineHeight ?? 1.12), spacingPx);
            if (L.vertical) {
              const runsBefore = text.slice(0, sel).replace(/\n/g, '').length;
              const r = L.runs[Math.min(L.runs.length - 1, runsBefore)] || L.runs[L.runs.length - 1];
              const rows = text.split('\n'), n = rows.length, xCol = (n - 1) / 2 * fontPx * (o.lineHeight ?? 1.12) - row * fontPx * (o.lineHeight ?? 1.12);
              const yy = r ? (runsBefore >= L.runs.length || Array.from(col).length === Array.from(rows[row]).length ? r.y + fontPx / 2 + spacingPx : r.y - fontPx / 2) : 0;
              const p0 = m.transformPoint({ x: xCol - fontPx * .55, y: yy }), p1 = m.transformPoint({ x: xCol + fontPx * .55, y: yy });
              const rect = targetCanvas.getBoundingClientRect(), kx = rect.width / Math.max(1, targetCanvas.width), ky = rect.height / Math.max(1, targetCanvas.height);
              const X0 = rect.left + p0.x * kx, Y0 = rect.top + p0.y * ky, X1 = rect.left + p1.x * kx, Y1 = rect.top + p1.y * ky;
              el.style.display = 'block'; el.style.height = `${Math.hypot(X1 - X0, Y1 - Y0)}px`;
              el.style.transform = `translate(${X0 - 1}px, ${Y0}px) rotate(${Math.atan2(X0 - X1, Y1 - Y0)}rad)`;
              return;
            }
            const run = L.runs[row];
            const rowW = run.t ? ctx.measureText(run.t).width - spacingPx : 0;
            const left = run.align === 'left' ? run.x : run.align === 'right' ? run.x - spacingPx - rowW : run.x - spacingPx / 2 - rowW / 2;
            x = left + (col ? ctx.measureText(col).width - spacingPx / 2 : 0); cy = run.y;
          }
          const top = m.transformPoint({ x, y: cy - fontPx * .6 }), bottom = m.transformPoint({ x, y: cy + fontPx * .6 });
          const rect = targetCanvas.getBoundingClientRect(), kx = rect.width / Math.max(1, targetCanvas.width), ky = rect.height / Math.max(1, targetCanvas.height);
          const x0 = rect.left + top.x * kx, y0 = rect.top + top.y * ky, x1 = rect.left + bottom.x * kx, y1 = rect.top + bottom.y * ky;
          el.style.display = 'block';
          el.style.height = `${Math.hypot(x1 - x0, y1 - y0)}px`;
          el.style.transform = `translate(${x0 - 1}px, ${y0}px) rotate(${Math.atan2(x0 - x1, y1 - y0)}rad)`;
        };
        if (isMain && editingTextRef.current === o.id && (o.sym || o.text === TEXT_PLACEHOLDER)) { if (!o.sym) drawEditCaret(); ctx.restore(); return; }
        if(import.meta.env.DEV&&!o.sym){const m=ctx.getTransform();targetCanvas.dataset.textLogicalFrame=JSON.stringify({id:o.id,font:ctx.font,matrix:[m.a,m.b,m.c,m.d,m.e,m.f]});}
        /* 符號：把「真正畫出來的那一塊」的中心搬到框心。
           不校正的話，前進寬度／em 方框跟墨水差多少，符號就偏出框多少 ——
           那正是「選取框沒有對齊符號」的原因。一般文字不動（它本來就對得上）。 */
        const symbolLayout = o.sym
          /* 幾何只按物件基礎字級量一次。s 在縮放手勢中每幀變化，只用於下面的
             數值乘法，不再製造幾百份不同字級的 alpha 掃描與緩存。 */
          ? measureSymbolUnitLayout(o.text || '', fam, 100)
          : null;
        const symbolUnitScale = o.sym ? (o.size || 40) / 100 : 1;
        const symbolStickerInk = o.sym ? measureSymbolStickerInk(o.text || '', fam) : null;
        const stickerFontPx = o.sym ? symbolStickerFontPx(o.text || '') : 1;
        const stickerScale = o.sym ? (o.size || 40) * s / stickerFontPx : 1;
        let tdx = 0, tdy = 0;
        if (symbolStickerInk) {
          tdx = -symbolStickerInk.cx * (o.size || 40) * s;
          tdy = -symbolStickerInk.cy * (o.size || 40) * s;
        }
        /* 順序跟經典拼圖一致：先只用「填色的形狀」畫光（三段模糊疊起來），
           再畫描邊，最後才填色。
           光如果跟描邊一起算，會沿著描邊外緣散開 —— 看起來就是描邊突然粗一圈，
           那正是主人覺得怪的地方。強度也對齊那邊的 (glow/20)×14×k。 */
        /* 描邊與發光都要跟著字級等比。
           經典拼圖那邊的滑桿是配著「字級 40px」在調的（描邊 0～2px、發光 0～20），
           我們的文字通常被放大好幾倍，用原值畫就會細得像沒有 —— 這就是主人說
           「太細了」的原因。以 40px 為基準等比放大，兩邊看起來才一樣。 */
        const tk = (o.size / 40) * s;
        /* 符號的本體、描邊與發光必須逐幀走完全相同的字素佈局。
           舊版只有填色拆成 Array.from，發光／描邊仍畫整串；代理對、附加記號
           與字距因此各算一套，進動畫頁就會整串向左移或讓小單位彼此重疊。 */
        const seqIn = o.sym && f?.seq !== undefined ? f.seq : null;
        const individualBreathe = !objDragging && !objPinching && !symbolSizeTuningRef.current && o.mo?.idle === 'symbol-breathe2'
          && f?.idleT !== undefined;
        const textUnitBreathe = !o.sym && individualBreathe;
        /* 符號在靜止與動畫時都使用同一份 unitLayout。切換動畫頁只改每個
           單位的倍率／透明度，不會從整串 shaping 突然換成另一套排版。 */
        const unitLayout = symbolLayout;
        /* 符號固定成高解析度貼圖：不論新增文字、雙指縮放或切換動畫，都不再
           交給 Safari 重新排版。一般文字仍維持原本的原生文字路徑。 */
        const paintWholeSymbol = (stroke: boolean) => {
          const style = stroke ? ctx.strokeStyle : ctx.fillStyle;
          const logicalStroke = stroke && stickerScale > 0 ? ctx.lineWidth / stickerScale : 0;
          const sticker = rasterizeSymbolSticker(
            o.text || '', fam, stroke ? 'stroke' : 'fill',
            typeof style === 'string' ? style : (stroke ? (o.strokeColor || '#fff') : (o.color || '#fff')),
            logicalStroke,
          );
          if (!sticker) return;
          ctx.drawImage(sticker.canvas,
            tdx + sticker.x * stickerScale, tdy + sticker.y * stickerScale,
            sticker.w * stickerScale, sticker.h * stickerScale);
        };
        /* 畫發光的那三層時為 true：發光一律從「快取的文字點陣」投出來。
           有描邊時填色、描邊改成直接畫（兩者排字才一致），但發光不能跟著改成直接畫 ——
           Safari 對「直接畫的字」的陰影是低解析度的（放大有像素感），而且每個縮放倍率都重新微調字形（縮放時抖）。
           發光本來就是模糊的，跟描邊差零點幾個像素看不出來；描邊也不該影響發光。 */
        let glowPass = false;
        /* 發光模式：drawText 不畫字，改成每段字交給 drawGlowText 一次畫完三層（縮放時不抖，見 utils/stableText） */
        let glowMode: { blurs: number[]; color: string; ta: number } | null = null;
        const drawText = (stroke = false) => {
          // 排過版（多行、對齊、直排、底線）的文字套逐字動畫：一個字一個字照段落位置動
          if (textLayout && f?.lab) {
            drawTextRunsAnimated(ctx, textLayout, stroke, textFontPx, spacingPx, (paint, i, n, w, h) =>
              paintSelectedAnimation(ctx, f.lab, w, h, paint, i, n, { x: -w / 2, y: -h / 2, w, h }));
            return;
          }
          if (textLayout && !textUnitBreathe) {
            drawTextRuns(ctx, textLayout, stroke, (t, x, y) => {
              if (glowMode) { drawGlowText(ctx, t, x, y, glowMode.blurs, glowMode.color, !textLayout.vertical && ctx.textAlign === 'center', glowMode.ta); return true; }
              return !textLayout.vertical && ctx.textAlign === 'center'
                && (!o.strokeWidth || glowPass) && drawStableText(ctx, stroke ? 'stroke' : 'fill', t, x, y);
            });
            return;
          }
          if (f?.lab) {
            const rasterFontPx = o.sym ? stickerFontPx : 96, rasterScale = o.sym ? stickerScale : pinFont * s / rasterFontPx;
            const paintStyle = stroke ? ctx.strokeStyle : ctx.fillStyle;
            const raster = rasterizeSymbolAnimationLayers(o.text || '', fam, rasterFontPx, stroke ? 'stroke' : 'fill',
              typeof paintStyle === 'string' ? paintStyle : (o.color || '#fff'),
              stroke ? ctx.lineWidth / Math.max(.001, rasterScale) : 0, Math.max(3, Math.min(7, rasterScale * 2.25)),
              o.sym ? undefined : { plainText: true, fontWeight: weight, fontStyle: o.italic ? 'italic' : 'normal', letterSpacing: spacingPx * rasterFontPx / Math.max(1, pinFont * s) });
            if (raster) {
              raster.layers.forEach((layer, index) => {
                ctx.save();ctx.translate(tdx + layer.pivotX * rasterScale, tdy + layer.pivotY * rasterScale);
                paintSelectedAnimation(ctx, f.lab, layer.w * rasterScale, layer.h * rasterScale, g =>
                  g.drawImage(layer.canvas, (layer.x-layer.pivotX)*rasterScale, (layer.y-layer.pivotY)*rasterScale, layer.w*rasterScale, layer.h*rasterScale), index, raster.layers.length,
                  { x: (layer.x-layer.pivotX)*rasterScale, y: (layer.y-layer.pivotY)*rasterScale, w: layer.w*rasterScale, h: layer.h*rasterScale, src: layer.canvas });
                ctx.restore();
              });return;
            }
          }
          if (textUnitBreathe) {
            /* 一般文字的縮放 II 也必須先完整排版一次，再從同一張成品分層。
               逐字重新 fillText 會破壞 kerning、組合字、粗斜體與自訂字距。 */
            const rasterFontPx = 96;
            const rasterScale = pinFont * s / rasterFontPx;
            const paintStyle = stroke ? ctx.strokeStyle : ctx.fillStyle;
            const logicalStroke = stroke && rasterScale > 0 ? ctx.lineWidth / rasterScale : 0;
            const raster = rasterizeSymbolAnimationLayers(
              o.text || '', fam, rasterFontPx, stroke ? 'stroke' : 'fill',
              typeof paintStyle === 'string' ? paintStyle : (stroke ? (o.strokeColor || '#fff') : (o.color || '#fff')),
              logicalStroke, Math.min(7, Math.max(2.5, rasterScale * 2.25)), {
                plainText: true,
                fontWeight: weight,
                fontStyle: o.italic ? 'italic' : 'normal',
                letterSpacing: spacingPx * rasterFontPx / Math.max(1, pinFont * s),
              },
            );
            if (!raster) {
              if (stroke) ctx.strokeText(o.text || '', 0, 0);
              else ctx.fillText(o.text || '', 0, 0);
              return;
            }
            const now = f?.idleT ?? 0;
            const scales = raster.layers.map((_layer, index) =>
              1 + (symbolBreatheScale(index, now, o.mo?.amp || 50, o.mo?.speed || 1) - 1)
                * (f?.waveMix ?? 1));
            if (scales.every(value => Math.abs(value - 1) < 1e-6)) {
              if (stroke) ctx.strokeText(o.text || '', 0, 0);
              else ctx.fillText(o.text || '', 0, 0);
              return;
            }
            raster.layers.forEach((layer, index) => {
              ctx.save();
              ctx.translate(layer.pivotX * rasterScale, layer.pivotY * rasterScale);
              ctx.scale(scales[index], scales[index]);
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(layer.canvas,
                (layer.x - layer.pivotX) * rasterScale,
                (layer.y - layer.pivotY) * rasterScale,
                layer.w * rasterScale, layer.h * rasterScale);
              ctx.restore();
            });
            return;
          }
          if (!unitLayout) {
            // 快取的點陣套在連續矩陣下：不會因為每個縮放倍率重新微調字形而抖動
            // 有描邊時填色也直接畫：描邊是直接畫的，兩者必須走同一套排字，描邊才不會歪
            if (glowMode) { drawGlowText(ctx, o.text || '', tdx + spacingShift, tdy, glowMode.blurs, glowMode.color, true, glowMode.ta); return; }
            if ((!o.strokeWidth || glowPass) && drawStableText(ctx, stroke ? 'stroke' : 'fill', o.text || '', tdx + spacingShift, tdy)) return;
            if (stroke) ctx.strokeText(o.text || '', tdx + spacingShift, tdy);
            else ctx.fillText(o.text || '', tdx + spacingShift, tdy);
            return;
          }
          const now = f?.idleT ?? 0;
          /* 進場最後一幀所有倍率已回到 1 時，立即交回原生 grapheme 渲染。
             這樣位置完全沿用靜止版，也不會因拆分 combining marks 留下抗鋸齒跳幀。 */
          const sequenceAnimating = !objDragging && !objPinching && !symbolSizeTuningRef.current
            && o.mo?.in === 'bubble' && seqIn !== null && seqIn < 1 - 1e-6;
          /* 普通顯示、拖移和雙指縮放只畫完整字符串一次。泡泡／縮放 II
             才啟用切片；切片不是重新排字，而是重複繪製同一份完整 native
             shaping 後按原始字素區間裁切，因此拼回 1 倍時逐像素相同。 */
          const useSlices = sequenceAnimating || individualBreathe;
          if (!useSlices) {
            paintWholeSymbol(stroke);
            return;
          }
          /* 動畫不能把每個 Unicode 片段重新 fillText：那會讓 combining mark
             重新排字，符號內部就會錯位。先從完整原生字串的同一張 raster
             分出像素層，泡泡／縮放 II 只變換各層，原本結構完全不動。 */
          const paintStyle = stroke ? ctx.strokeStyle : ctx.fillStyle;
          const logicalStroke = stroke && stickerScale > 0 ? ctx.lineWidth / stickerScale : 0;
          /* 動畫分層貼圖必須至少覆蓋目前目的像素的 2.25 倍。靜止時固定 3×
             已足夠，但縮放 II 逐幀重採樣低解析貼圖時，放大查看會看到 alpha
             邊緣在相鄰像素間游動；依實際顯示倍率提高 backing store 才能根治。 */
          const animationRasterScale = Math.max(
            symbolStickerOversample(o.text || ''),
            Math.min(7, stickerScale * 2.25),
          );
          const raster = rasterizeSymbolAnimationLayers(
            o.text || '', fam, stickerFontPx, stroke ? 'stroke' : 'fill',
            typeof paintStyle === 'string' ? paintStyle : (stroke ? (o.strokeColor || '#fff') : (o.color || '#fff')),
            logicalStroke, animationRasterScale,
          );
          /* 靜止與動畫都使用同一份 unitLayout 中心。超長 iOS 字串的 layout
             已改用完整 advance 對稱中心，因此不會在切換動畫時再換座標系。 */
          /* 動畫必須對準「同一台裝置、同一個實際字級」下剛生成的原生字形。
             只拿 100px 基準幾何校正，在 Mobile Safari 會漏掉 fallback font
             隨字級產生的 hinting 差，結果就是靜止正常、泡泡／縮放 II 偏左。
             長符號仍使用共用 run 幾何，避免重新觸發 WebKit 的長字串錯誤。 */
          /* 動畫 raster 與貼圖使用相同字級、同一個 advance anchor，倍率一
             回到 1 就會像素級回到靜止位置，不再做裝置／字級猜測校正。 */
          const rasterAnchorX = 0;
          const rasterAnchorY = 0;
          const count = raster?.layers.length || unitLayout.unitLefts.length;
          const bubbleSpan = 1 + Math.max(0, count - 1) * 0.2;
          const unitProgress = new Array(count).fill(0).map((_x, index) => seqIn === null ? 1
            : Math.max(0, Math.min(1, seqIn * bubbleSpan - index * 0.2)));
          const unitScales = individualBreathe
            ? new Array(count).fill(0).map((_x, index) =>
                /* 縮放 II 原本直接吃常駐相位，進場結束的第一幀就可能跳到
                   另一個倍率。與其他常駐動畫共用同一段平滑起步。 */
                1 + (symbolBreatheScale(index, now, o.mo?.amp || 50, o.mo?.speed || 1) - 1)
                  * (f?.waveMix ?? 1))
            : unitProgress.map(q => easeOutBack(q));
          const unitAlphas = seqIn === null
            ? new Array(count).fill(1)
            : unitProgress.map(q => Math.min(1, q * 3));
          /* 縮放 II 接手的精確第一幀仍畫一次完整原生字符串；下一幀切片
             只產生極小倍率變化，不會在交界處出現抗鋸齒閃線。 */
          if (individualBreathe && unitScales.every(value => Math.abs(value - 1) < 1e-6)) {
            paintWholeSymbol(stroke);
            return;
          }
          for (let index = 0; index < count; index++) {
            const q = unitProgress[index];
            /* 尚未輪到的泡泡片段不要建立退化的 scale(0) 變換，也省掉
               長符號在拖曳後第一幀的大量無效 Canvas 呼叫。 */
            const scale = unitScales[index];
            if (!individualBreathe && unitAlphas[index] * scale * scale <= .03) continue;
            ctx.save();
            ctx.globalAlpha *= unitAlphas[index];
            const layer = raster?.layers[index];
            if (layer) {
              /* 每個小單元從第一幀就待在完整符號的最終座標，只繞自己的
                 固定 pivot 縮放。不能按照當幀可見內容重新置中，否則第一顆
                 會先出現在中央，再隨後續單元出現而被一路推向左邊。 */
              ctx.translate(tdx + rasterAnchorX + layer.pivotX * stickerScale,
                tdy + rasterAnchorY + layer.pivotY * stickerScale);
              ctx.scale(scale, scale);
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(layer.canvas,
                (layer.x - layer.pivotX) * stickerScale,
                (layer.y - layer.pivotY) * stickerScale,
                layer.w * stickerScale, layer.h * stickerScale);
            } else {
              /* 極端低記憶體裝置無法建立暫存 Canvas 時的保守退路。 */
              const pivot = unitLayout.unitPivots[index] * symbolUnitScale * s;
              const pivotY = unitLayout.unitPivotsY[index] * symbolUnitScale * s;
              const origin = unitLayout.unitOrigins[index] * symbolUnitScale * s;
              const originY = unitLayout.unitOriginsY[index] * symbolUnitScale * s;
              ctx.translate(tdx + pivot, tdy + pivotY);
              ctx.scale(scale * unitLayout.unitBaseScaleX[index], scale * unitLayout.unitBaseScaleY[index]);
              ctx.textAlign = 'center';
              if (stroke) ctx.strokeText(unitLayout.units[index], origin - pivot, originY - pivotY);
              else ctx.fillText(unitLayout.units[index], origin - pivot, originY - pivotY);
            }
            ctx.restore();
          }
        };
        // 文字的光是當場畫的，乘上這一格的亮度就會跟著閃
        // 背景色塊、陰影在最底下（發光、描邊、字都疊在上面）；符號沒有這兩項
        if (!o.sym && f?.lab && !o.vertical) ctx.translate(textInkShiftX(ctx, o.text || '', spacingShift, o as any), textInkShift(ctx, o.text || '', textLineH));
        if (!o.sym && !f?.lab) {
          const fpx = pinFont * s;
          // 背景＝剛好填滿選中框（這裡的座標已經除掉四邊擠壓與捏合的字級倍率）
          paintTextBg(ctx, o as any, (o.textStretchBaseW || o.w) / fontK, (o.textStretchBaseH || o.h) / fontK);
          // 字的墨水在框裡上下置中（換字體不會忽上忽下）
          // 左右也照墨水置中（很多字體左右留白不對稱，照前進寬度置中會偏一邊）
          if (!o.vertical) ctx.translate(textInkShiftX(ctx, o.text || '', spacingShift, o as any), textInkShift(ctx, o.text || '', textLineH));
          ctx.fillStyle = o.color || '#ffffff';
          paintTextShadow(ctx, o as any, fpx, () => drawText(false));
          // 字卡效果：立體厚度、外描邊（在發光、描邊、字的下面）
          paintTextDepth(ctx, o as any, fpx, tk / fontK, () => drawText(false), () => drawText(true));
          paintOuterStroke(ctx, o as any, tk / fontK, () => drawText(true));
        }
        const tb = animRef.current?.glowObj ? animRef.current.glowObj(o) : 1;
        if (o.glow && tb > 0.004) {
          ctx.save();
          const textA = ctx.globalAlpha;   // 字本身的透明度（發光呼吸只改光，不改字）
          ctx.globalAlpha = ctx.globalAlpha * Math.max(0, Math.min(1, tb));
          ctx.fillStyle = o.color || '#ffffff';
          ctx.shadowColor = o.glowColor || '#ffffff';
          glowPass = true;
          try {
            const blurs = [1, 2, 3].map(k2 => (Math.min(15, o.glow!) / 20) * 14 * k2 * tk * (o.sym?1:textSceneScale));
            // 一般文字（沒有逐字動畫）：三層一次畫好、縮放時重用；符號與逐字動畫照原本逐層畫
            if (!o.sym && !f?.lab && !textUnitBreathe && (textLayout || !unitLayout)) {
              glowMode = { blurs, color: o.glowColor || '#ffffff', ta: textA };
              try { drawText(false); } finally { glowMode = null; }
            } else for (const b of blurs) {
              ctx.shadowBlur = b;
              shadowOnly(ctx, () => drawText(false));
            }
          } finally { glowPass = false; }
          ctx.restore();
        }
        if (o.strokeWidth) {
          ctx.lineJoin = 'round';
          ctx.miterLimit = 2;
          ctx.strokeStyle = o.strokeColor || '#FFFFFF';
          ctx.lineWidth = o.strokeWidth * 2 * tk / fontK;
          drawText(true);
        }
        // 填色（字卡可以是上下漸層）
        ctx.fillStyle = o.sym ? (o.color || '#ffffff') : textFillStyle(ctx, o as any, pinFont * s);
        if (!o.sym) setRunGradient(ctx, o as any, pinFont * s);
        drawText(false);
        setRunGradient(ctx, {}, pinFont * s);
        ctx.shadowBlur = 0;
        if (!o.sym && (o.underline || o.deco === 'lines')) {
          const L = textLayout || layoutText(ctx, o as any, o.text || '', pinFont * s, pinFont * s * (o.lineHeight ?? 1.12), spacingPx);
          ctx.fillStyle = o.color || '#ffffff';
          drawUnderline(ctx, o as any, L, pinFont * s);
          paintDecoLines(ctx, o as any, L.w, L.h, pinFont * s);
        }
        if (isMain && !o.sym && editingTextRef.current === o.id) drawEditCaret();
        (ctx as any).letterSpacing = '0px';
        }
      }
      ctx.globalAlpha = 1;
      const targetFlash = motionTargetFlashRef.current;
      const flashProgress = targetFlash && targetFlash.id === o.id
        ? (performance.now() - targetFlash.started) / targetFlash.duration : 2;
      const flashingTarget = flashProgress >= 0 && flashProgress < 1;
      if (isMain && !hideChromeRef.current && !objDragging && !objPinching && !objStretching
          && flashingTarget && !tuningEdge) {
        // 所有選中框統一為實線；虛線只保留給內容本身的描邊樣式。
        ctx.setTransform(objBaseT);
        ctx.strokeStyle = '#ffffff';
        if (flashingTarget) ctx.globalAlpha = Math.sin(Math.PI * flashProgress) * 0.92;
        // 符號的外框刻意比圖片／圖形再輕一階，避免細小符號被白框搶走焦點.
        ctx.lineWidth = (o.type === 'shape' ? (o.kind === 'line' ? 0.32 : 0.55) : o.sym ? 0.5 : 0.75) * uiPx;
        // 專業修圖軟體常用的低擴散暗影：只負責把細白線從亮色內容中分離，不能像發光。
        ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
        ctx.shadowBlur = 3 * uiPx;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        ctx.setLineDash(flashingTarget ? [5 * uiPx, 4 * uiPx] : []);
        if (!flashingTarget && shapeSel === o.id && isImgShaped(o.imgShape)) {
          /* 第二段：選中的是「形狀」—— 方框收起來，改成沿著形狀本身描一圈。
             往外讓 2 個螢幕像素，線才不會壓在圖案的邊上。 */
          strokeImgShapeOutline(ctx, o, o.w * s, o.h * s, 2 * uiPx);
        } else {
          /* 第一段：選中的是「圖片」。有形狀的話框要縮到剛好包住那個圖案 ——
             不然愛心上面那片空白、星星底下那條也會被框進去。
             沒有形狀時 imgShapeInk 回傳整個框，畫出來就是一般的矩形。 */
          // 圖片框的內緣剛好貼齊圖片，不留下空隙也不蓋住像素。
          const ink = objectSelectionInk(o, s, selectionFrameGap(o) * uiPx);
          ctx.strokeRect(-o.w * s / 2 + ink.x, -o.h * s / 2 + ink.y, ink.w, ink.h);
        }
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.setLineDash([]);
      }
      ctx.restore();
      };
      if (f?.lab && o.type === 'shape') {
        ctx.save();
        ctx.translate((o.x + o.w / 2) * s, (o.y + o.h / 2) * s);
        ctx.rotate((o.rot || 0) * Math.PI / 180);
        // 失焦快取的身分＝這個物件（範圍跟舊的一樣：對角線的 0.8 倍）
        paintSelectedAnimation(ctx, f.lab, o.w * s, o.h * s, g => {
          g.save();g.rotate(-(o.rot || 0) * Math.PI / 180);g.translate(-(o.x + o.w / 2) * s, -(o.y + o.h / 2) * s);paintObject(g);g.restore();
        }, 0, 1, { x: -o.w * s * .8, y: -o.h * s * .8, w: o.w * s * 1.6, h: o.h * s * 1.6,
          // 身分＝物件 id＋外觀（不含位置與動畫設定）：拖動、拉動畫滑桿都沿用同一份模糊
          src: blurKeyOf(`shape|${o.id}|${s}|${JSON.stringify({ ...o, x: 0, y: 0, mo: 0 })}`) });
        ctx.restore();return;
      }
      /* 動畫只是在「搬動」物件（位移、旋轉、縮放、翻面、透明度）時，物件本身每一格都一樣：
         先照原樣畫好一張存起來，之後每一格只把這張圖移動／旋轉／縮放貼上去。
         霧白邊框的模糊、拍立得的相紙、樂譜的大量線條，以前每一格都整個重畫，好幾個一起動就掉幀。
         物件本身在變的動畫（畫筆、果凍ll、星芒光芒、波浪…）不走這裡。 */
      const pureMotion = f && !internalWave && !f.lab && f.draw === undefined && f.seq === undefined && f.rayK === undefined
        && f.ringReveal === undefined && f.gridWave === undefined && (f as any).scoreAnim === undefined && (f as any).scatterItem === undefined
        && !(f.burst !== undefined && f.burst > 0)
        /* 有縮放／翻面：每一格大小都不同，重畫最貴 —— 一律用存好的圖。
           只有移動、旋轉：只有本身就很貴的（拍立得的相紙、模糊圖形）才用；
           一般圖形、樂譜、文字直接畫比貼一張大圖還快 */
        && ((f.k !== 1 || f.fx !== 1) || ((f.rot !== 0 || f.dx !== 0 || f.dy !== 0) && o.type === 'shape' && (o.kind === 'frame-polaroid' || isBlurShape(o.kind))))
        && (o.type === 'shape' || o.type === 'text') && !isBackdropMask(o.kind) && !(o.type === 'shape' && isScatterFrame(o.kind));
      if (pureMotion) {
        const m = ctx.getTransform(), dpr = Math.max(.01, Math.hypot(m.a, m.b));
        const rot0 = aabbOf(o.w || 1, o.h || 1, o.rot || 0);
        const pad = Math.max(o.w || 1, o.h || 1) * s * (.12 + .25 * glowAmount(o.glow)) + 24 * s;
        const hw = rot0.bw * s / 2 + pad, hh = rot0.bh * s / 2 + pad;
        const k0 = Math.min(dpr, 4096 / (hw * 2), 4096 / (hh * 2));
        const SW = Math.max(1, Math.ceil(hw * 2 * k0)), SH = Math.max(1, Math.ceil(hh * 2 * k0));
        const glowK = animRef.current?.glowObj ? animRef.current.glowObj(o) : 1;
        const key = [s, k0, fxTick, glowK, isMain ? 1 : 0, o.id === selectedObj ? 1 : 0, motionTargetFlashRef.current ? 1 : 0, o.type === 'text' ? fontEpoch : 0].join('|');
        const sprites = motionSpriteCache;
        let ent = sprites.get(o.id);
        if (!ent || ent.model !== o || ent.key !== key) {
          const c = ent?.c || document.createElement('canvas');
          if (c.width !== SW) c.width = SW;
          if (c.height !== SH) c.height = SH;
          const g = c.getContext('2d')!;
          g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, SW, SH);
          g.setTransform(k0, 0, 0, k0, 0, 0);
          g.translate(hw - (o.x + o.w / 2) * s, hh - (o.y + o.h / 2) * s);
          paintObject(g, true, true, true);
          ent = { model: o, key, c, hw, hh };
          sprites.delete(o.id); sprites.set(o.id, ent);
          let px = 0; sprites.forEach(v => { px += v.c.width * v.c.height; });
          while (px > 24_000_000 && sprites.size > 1) { const [k, v] = sprites.entries().next().value!; if (v === ent) break; sprites.delete(k); px -= v.c.width * v.c.height; v.c.width = v.c.height = 0; }
        }
        ctx.save();
        ctx.globalAlpha = objectAlpha;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        const r0 = (o.rot || 0) * Math.PI / 180, r = ((o.rot || 0) + (f.rot || 0)) * Math.PI / 180;
        ctx.translate((o.x + o.w / 2 + f.dx * o.w) * s, (o.y + o.h / 2 + f.dy * o.h) * s);
        // 縮放沿著物件自己的方向（跟原本 paintObject 一樣），圖裡已經含了物件本身的旋轉
        ctx.rotate(r);
        ctx.scale(f.k * f.fx, f.k);
        ctx.rotate(-r0);
        ctx.drawImage(ent.c, 0, 0, ent.c.width, ent.c.height, -ent.hw, -ent.hh, ent.hw * 2, ent.hh * 2);
        ctx.restore();
        return;
      }
      /* 進場／常駐動畫在縮放（果凍、旋轉、翻轉、流星、縮放…）時，發光、描邊、文字光暈
         都是 canvas 的 shadow。shadow 不吃座標縮放，而且 Safari 遇到非等比縮放
         （翻轉時 X 被壓扁）會直接不畫 —— 就是「翻轉時發光消失、播完才出現」。
         所以縮放中的物件先用原尺寸（含發光）畫進一張暫存圖，再把整張圖縮放貼上：
         發光跟著物件一起縮放，所有瀏覽器都一樣。 */
      if (f && (f.k !== 1 || f.fx !== 1) && !internalWave && (o.type === 'shape' || o.type === 'text') && !isBackdropMask(o.kind)) {
        const m = ctx.getTransform(), dpr = Math.max(.01, Math.hypot(m.a, m.b));
        const cx = (o.x + o.w / 2 + f.dx * o.w) * s, cy = (o.y + o.h / 2 + f.dy * o.h) * s;
        const rot = aabbOf(o.w || 1, o.h || 1, (o.rot || 0) + (f.rot || 0));
        const pad = Math.max(o.w || 1, o.h || 1) * s * (.12 + .25 * glowAmount(o.glow)) + 24 * s;
        const hw = rot.bw * s / 2 + pad, hh = rot.bh * s / 2 + pad;
        const SW = Math.min(4096, Math.ceil(hw * 2 * dpr)), SH = Math.min(4096, Math.ceil(hh * 2 * dpr));
        let sp = (drawObject as any).__sprite as HTMLCanvasElement | undefined;
        if (!sp) sp = (drawObject as any).__sprite = document.createElement('canvas');
        if (sp.width < SW || sp.height < SH) { sp.width = Math.max(sp.width, SW); sp.height = Math.max(sp.height, SH); }
        const sc = sp.getContext('2d');
        if (sc && SW > 0 && SH > 0) {
          sc.setTransform(1, 0, 0, 1, 0, 0);
          sc.clearRect(0, 0, SW, SH);
          sc.setTransform(SW / (hw * 2), 0, 0, SH / (hh * 2), 0, 0);
          sc.translate(hw - cx, hh - cy);
          paintObject(sc, true, true);
          ctx.save();
          ctx.globalAlpha = objectAlpha;
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          const r = ((o.rot || 0) + (f.rot || 0)) * Math.PI / 180;
          ctx.translate(cx, cy);
          ctx.rotate(r);
          ctx.scale(f.k * f.fx, f.k);
          ctx.rotate(-r);
          ctx.drawImage(sp, 0, 0, SW, SH, -hw, -hh, hw * 2, hh * 2);
          ctx.restore();
          return;
        }
      }
      if (!layer) {
        /* 沒變、沒選中的文字和圖形存成一張小圖，之後每格直接貼（正在動的、選中的、存檔、動畫一律直接畫）。
           實測 WebKit：15 個最重的貼圖，貼小圖每格 3 毫秒、直接畫 21 毫秒。
           12/22 三個修正：
           ① 存「畫布實體像素」、貼的時候 1:1 對齊整數 → 跟直接畫一樣（以前被畫布的小數縮放再取樣一次，選取、放手的那一格文字會抖不到半個像素）；
           ② 留白只留需要的（以前一律 0.8 倍，15 個就裝不下）；
           ③ 這一格用到的不會被擠掉：裝不下的直接畫（以前互相擠掉、每格整批重做，比不存還慢一倍）。
           __abaiLiveObjects：測試用，全部直接畫（正式版沒有；tests/native-parity/scene/still.cjs） */
        const eligible = isMain && !(import.meta.env.DEV && (globalThis as any).__abaiLiveObjects) && !previewCapture && !f && o.type !== 'image' && !isBackdropMask(o.kind) && o.id !== selectedObj && o.id !== polaPhotoRef.current
          && o.id !== editingTextId && !motionTargetFlashRef.current;
        const tiles = staticObjectTilesRef.current, grid = ctx.getTransform();
        if (eligible && !grid.b && !grid.c) {
          const stamp = (t: any) => { t.used = paintTurn; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(t.tile, t.x + grid.e, t.y + grid.f); ctx.restore(); };
          const cached = tiles.get(o.id), page = !vp.x && !vp.y && vp.w === targetCanvas.width && vp.h === targetCanvas.height ? `${vp.w}x${vp.h}` : '';
          if (cached && cached.model === o && cached.scale === s && cached.fx === fxTick && cached.font === fontEpoch && (!cached.page || cached.page === page)) { stamp(cached); return; }
          const ink = objectSelectionInk(o,s,0);
          const rad = (o.rot || 0)*Math.PI/180, c = Math.cos(rad), sn = Math.sin(rad);
          const corners = [[ink.x,ink.y],[ink.x+ink.w,ink.y],[ink.x,ink.y+ink.h],[ink.x+ink.w,ink.y+ink.h]]
            .map(([x,y]) => { const dx=x-o.w*s/2, dy=y-o.h*s/2;
              return [(o.x+o.w/2)*s+c*dx-sn*dy,(o.y+o.h/2)*s+sn*dx+c*dy]; });
          const pad = Math.max(o.w,o.h)*s*(inkSpreads(o)?.8:.25)+20*s;
          let x = Math.floor((Math.min(...corners.map(p=>p[0]))-pad)*grid.a), y = Math.floor((Math.min(...corners.map(p=>p[1]))-pad)*grid.d);
          let x1 = Math.ceil((Math.max(...corners.map(p=>p[0]))+pad)*grid.a), y1 = Math.ceil((Math.max(...corners.map(p=>p[1]))+pad)*grid.d);
          // 頁面外面看不到，不用存（貼得比頁面大的邊框類）
          const cut = !!page && (x < 0 || y < 0 || x1 > vp.w || y1 > vp.h);
          if (cut) { x = Math.max(0, x); y = Math.max(0, y); x1 = Math.min(vp.w, x1); y1 = Math.min(vp.h, y1); }
          const w = x1 - x, h = y1 - y;
          if (w > 0 && h > 0 && w*h <= OBJECT_TILE_MAX) {
            const drop = (id: string) => { const v = tiles.get(id); if (v) { v.tile.width = v.tile.height = 0; tiles.delete(id); } };
            drop(o.id);
            let pixels = w*h; tiles.forEach((v: any) => { pixels += v.tile.width*v.tile.height; });
            if (pixels > OBJECT_TILES_MAX) for (const [id, v] of [...tiles]) { if (pixels <= OBJECT_TILES_MAX) break; if (v.used !== paintTurn) { pixels -= v.tile.width*v.tile.height; drop(id); } }
            const tile = pixels <= OBJECT_TILES_MAX ? document.createElement('canvas') : null;
            if (tile) { tile.width = w; tile.height = h; }
            const tc = tile && get2dWide(tile);
            if (tc) {
              tc.setTransform(grid.a,0,0,grid.d,-x,-y); paintObject(tc);
              const kept = { model: o, scale: s, fx: fxTick, font: fontEpoch, page: cut ? page : '', tile, x, y, used: paintTurn };
              tiles.set(o.id, kept); stamp(kept); return;
            }
          }
        }
        paintObject(ctx);
        return;
      }
      const waving = !!f && f.gridWave !== undefined;
      if (!waving) paintObject(layer.ctx, true);
      if (!f || f.gridWave === undefined) {
        ctx.save();
        ctx.globalAlpha = objectAlpha;
        if (flatBox) ctx.drawImage(layer.canvas, vp.x + flatBox.x, vp.y + flatBox.y);
        else ctx.drawImage(layer.canvas, vp.x, vp.y);
        ctx.restore();
        return;
      }
      const cx = (o.x + o.w / 2 + f.dx * o.w) * s;
      const cy = (o.y + o.h / 2 + f.dy * o.h) * s;
      const rotated = aabbOf((o.w || 1) * (f.k || 1), (o.h || 1) * (f.k || 1), (o.rot || 0) + (f.rot || 0));
      // 留給發光的餘裕：最大那層模糊是長邊 × 0.135 × 強度，散到約 1.3 倍
      const pad = Math.max(12 * s, Math.max(o.w || 1, o.h || 1) * s * (.24 + .19 * glowAmount(o.glow)));
      const x0 = Math.max(0, Math.floor(cx - rotated.bw * s / 2 - pad));
      const x1 = Math.min(targetCanvas.width, Math.ceil(cx + rotated.bw * s / 2 + pad));
      const y0 = Math.max(0, Math.floor(cy - rotated.bh * s / 2 - pad));
      const y1 = Math.min(targetCanvas.height, Math.ceil(cy + rotated.bh * s / 2 + pad));
      /* 相位以物件真正的寬度正規化，不能把透明 pad 算進波長；如此速度、
         幅度與網格圖形完全使用同一組參數。 */
      const objectSpan = Math.max(1, rotated.bw * s);
      const objectLeft = cx - objectSpan / 2;
      const amp = Math.min(10 * s, Math.max(1, o.h || 1) * s * .065)
        * Math.max(.15, (moOf(o).amp ?? 50) / 100) * (f.waveMix ?? 1);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = objectAlpha;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      /* 波浪每一格只有「位移」在變，物件本身長得一樣：只有內容真的變了才重畫，
         而且只把物件那一塊（不是整張畫布大小的圖層）存起來、交給 GPU。
         沒變的時候直接用 GPU 上那一張 —— 好幾個樂譜同時波浪也不會每格重畫＋重新上傳。 */
      const ww = x1 - x0, wh = Math.max(1, y1 - y0);
      const sig = [s, vp.x, vp.y, fxTick, f.k, f.dx, f.dy, f.rot, f.fx, (f as any).scoreAnim, f.draw, f.seq, f.burst,
        f.ringReveal, f.rayK, animRef.current?.glowObj ? animRef.current.glowObj(o) : 1, x0, y0, ww, wh, isMain ? 1 : 0].join('|');
      const wkey = o.id + (isMain ? '' : '#out');
      /* 很大的物件（邊框類幾乎整頁大）：預覽時用一半解析度扭再放大貼回，GPU 要處理的像素少四倍；匯出照樣全解析度 */
      const wsc = isMain && ww * wh > 1_500_000 ? 2 : 1;
      const sw2 = Math.max(1, Math.round(ww / wsc)), sh2 = Math.max(1, Math.round(wh / wsc));
      let wsrc = waveSrcCache.get(wkey);
      if (!wsrc || wsrc.model !== o || wsrc.sig !== sig + '|' + wsc) {
        paintObject(layer.ctx, true);
        const c = wsrc?.c || document.createElement('canvas');
        if (c.width !== sw2) c.width = sw2;
        if (c.height !== sh2) c.height = sh2;
        const g = c.getContext('2d')!;
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, sw2, sh2);
        g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
        g.drawImage(layer.canvas, x0, y0, ww, wh, 0, 0, sw2, sh2);
        wsrc = { model: o, sig: sig + '|' + wsc, c, ver: ++waveSrcVer };
        waveSrcCache.delete(wkey); waveSrcCache.set(wkey, wsrc);
        while (waveSrcCache.size > 24) { const [k, v] = waveSrcCache.entries().next().value!; waveSrcCache.delete(k); v.c.width = v.c.height = 0; }
      }
      /* GPU 逐像素正弦位移（utils/waveWarp）：沒有任何直條切片，
         模糊圖形、發光這類半透明的地方也看不到接縫。 */
      if (waveJobs) {
        waveJobs.push({ src: wsrc.c, key: `${wkey}:${wsrc.ver}`, amp: amp / wsc, freq: wsc / objectSpan, off: (x0 - objectLeft) / objectSpan - f.gridWave, dx: x0, dy: y0, alpha: objectAlpha, scale: wsc });
        ctx.restore();
        return;
      }
      const warped = waveWarp(wsrc.c, 0, 0, sw2, sh2,
        amp / wsc, wsc / objectSpan, (x0 - objectLeft) / objectSpan - f.gridWave, Infinity, `${wkey}:${wsrc.ver}`);
      if (warped) ctx.drawImage(warped.canvas, 0, 0, warped.w, warped.h, x0, y0 - warped.padY * wsc, warped.w * wsc, warped.h * wsc);
      ctx.restore();
    };
    const drawObjects=(list:any[])=>{
      waveJobs=[];
      try {
      for(let i=0;i<list.length;){
        let end=i;while(end<list.length&&list[end].type==='shape'&&isBackdropMask(list[end].kind)&&list[end].kind!=='mask-frost-feather')end++;
        if(isMain&&!animRef.current&&(end-i>1||end>i&&directMaskPhotos?.length)){
          maskBatch=[];try{for(let j=i;j<end;j++)drawObject(list[j]);drawBackdropMaskBatch(ctx,maskBatch,directMaskPhotos?.length?directMaskPhotos:undefined,{w:vp.w+1,h:vp.h+1},underStamp(list[i]));}finally{maskBatch=null;}i=end;
        }else{drawObject(list[i]);i++;}
      }
      } finally { flushWave(); waveJobs=null; }
    };
  return { drawObjects, drawObject };
}

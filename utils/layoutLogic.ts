/* 從 components/GridLayoutTool.tsx 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { FANCY_KINDS, isFancyKind, fancyRatio } from './fancyShapes';
import { SCORE_KINDS, isScoreKind, scoreRatio, scoreKindOf, scoreCanRandom } from './scoreShapes';
import { BUBBLE_KINDS, bubbleRatio } from './bubbleShapes';
import { PUZZLE_PIECES, puzzleRatio } from './puzzleShapes';
import { hexToHsv } from './hsv';
import { idleDefaults } from './animationDefaults';
import { blurAlpha, isBlurShape, blurLookValue } from './blurShapes';
import { SHAPE_ORDER, SHAPE_SECTIONS, orderBy, type ShapeSection } from './pickerOrder';
import { MASK_SHAPE_ITEMS, isBackdropMask, maskDefaults } from './backdropMasks';
import { isSeamRaster } from './photoSeams';
import { FONT_PREVIEW_INDEX } from './fontPreviewIndex';
import { TEMPLATE_MAP } from './layoutTemplates';
import { SYMBOL_FONT } from './fonts';
import { videoPoster } from './videoPoster';
import { sourceHasAlpha } from './photoFx';
import { PhotoFx } from './photoFx';
import { FX_DEFS } from './glEffects';
import { DEFAULT_COLORS, SHAPE_COLORS, TEXT_COLORS as NEW_TEXT_COLORS } from './colorPalettes';
import { markLayoutProjectSaved } from './collageDraft';
import { measureSymbolStickerInk, measureSymbolAdvance } from './symbolGeometry';
import { GLYPH_HOLES, GLYPH_BTN, glowAmount, glowToUi, glowFromUi, SHAPE_TEX_COLOR, HoleShapeItem, HOLE_ITEM_CROSS, HOLE_ITEM_CROSS_O, HOLE_ITEMS_EXTRA, STAR_BURST_ITEMS, holeCanStretch, glyphInk, glyphFont, fillShapePath, isClefTex, CLEF_TEX_DEFAULTS } from './holeShapes';
import { glintHasRing } from './starBursts';
import { STITCH_LINE_KINDS, stitchPitch, shapePathD } from './shapePaths';
import { isFrameShape, frameRangeDefault, FRAME_ITEMS, POLAROID_DEFAULT_FORMAT, polaroidBox, type FrameOpts, type FrameSprite } from './frameShapes';
import { MIST_FEATHER_DEFAULT, MIST_ROUND_DEFAULT, MIST_TEX_SIZE_DEFAULT, MIST_TEX_GAP_DEFAULT, mistGapFromUi, mistSizeFromUi } from './mistFrame';
import { TEX_OPTIONS } from './pattern';
import { nativePathOf, fileSrc } from './nativeBridge';
import { GeoParams } from './compose';
import { ObjectMotionConfig, CLASSIC_OBJECT_MOTION_DEFAULT, motionDurationFromUi } from './objectMotion';
import { shapeMiterLimit, SPECIAL_LINE_KINDS, stitchKindD, GRID_SHAPE_KINDS, GRID_DOT_KINDS, DUAL_COLOR_SHAPE_KINDS, lineEndsOf, SHAPE_DEFAULT_COLOR, drawFeatheredShapeBody, isOutlineShape, SHAPE_FIT, cornerR, isImgShaped, imgShapeBox, withImgOutline } from './gridShapePaint';
import { FX_ROOT_TOOLS, FX_DETAIL, FX_SUB_TOOLS } from './fxParamDefaults';
import { boxBlurH, boxBlurV, featherBlurPixels } from './featherBlur';
import { floatingAlpha } from './layoutMedia';
import { WAVE_LIKE_KINDS, SHAPE_DEFAULT_LINEW, SHAPE_DEFAULT_RATIO, shapeDefaultColorFor, ADD_SHAPE_ITEMS } from './layoutShapes';
import { TEXT_COLORS, GLOW_BLUR_UNIT, GLOW_EXTENT, makeGlowCanvas } from './layoutGlow';
import { imgStrokePad, previewMask } from './layoutImageShape';
export { imageBreathAmpToUi, imageBreathAmpFromUi, imageBreathSpeedToUi, imageBreathSpeedFromUi, classicFxInputs, warmedFx, classicFxInput, TUNE_TOOLS, FX_AMOUNT, fxAmountId, effectStrengthKey, FX_ON_AMOUNT, FX_ROOT_PARAM_IDS, FX_ROOT_PARAM, FX_CARD_KEYS, FX_DIRECT_RANGE } from './layoutFx';
export { imgStrokePad, IMG_SHAPES, IMG_SHAPE_MAX_ZOOM, clampImgZoom, zoomAboutShapeCenter, imgShapePan, drawImgBase, makeShapeMask, maskCanvasCache, previewMask, maskUrlCache, buildMaskUrl, maskWarmQueue } from './layoutImageShape';
export { TEXT_GLOW_MAX, GLOW_BASE, glowHslToHex, GLOW_RAMP, GLOW_COLORS, GLOW_BASE_HSV, SOFT_COLORS, TEXT_COLORS, SYMBOL_GLOW_MAX, LINE_GLOW_CAP, GRID_GLOW_CAP, OUTLINE_GLOW_SCALE, shapeGlowToUi, shapeGlowFromUi, shadeHex, GLOW_BLUR_UNIT, GLOW_EXTENT, erfc, makeGlowCanvas } from './layoutGlow';
export { SHAPE_TOOLS, SHAPE_SUB_TOOLS, shapeLineWidth, WAVE_LIKE_KINDS, stitchWidthForGap, lineOutlineW, strokeLineOutline, lineWFromUi, lineWToUi, SHAPE_BASE_LINEW, SHAPE_DEFAULT_LINEW, SHAPE_DEFAULT_RATIO, shapeDefaultColorFor, STRETCH_SOLID_KINDS, STRETCH_OUTLINE_KINDS, shapeSupportsStretch, shapeTexOptions, NO_TEXTURE_SHAPE_IDS, texKey, PATTERN_NONE, strokeCapOf, shapeTexAvailable, shapeHasNoDash, arrowGeom, arrowShaftUi, arrowResize, type ShapeItem, shapePickerSections, PUZZLE_ITEMS, BUBBLE_ITEMS, SCORE_ITEMS, FANCY_ITEMS, ADD_SHAPE_ITEMS, SCATTER_SECTION_LABELS, shapeDotGrid, drawShapeDotsCanvas, SHAPE_PATTERNS, shapePatternUrl, SHAPE_PATTERN_ICON_SIZE, shapePatternIconItem, PATH_PATTERN_ICONS, type PatternIconPart, pathPatternIconCache, pathPatternIconParts, PATH_PATTERN_ICON_FIT, scatterShapeItems, scatterIconCache } from './layoutShapes';
export { videoPlainSeam, isVideoFile, playableMediaUrl, pendingVideoPosters, getVideoDimensions, previewVideos, getPreviewVideo, releasePreviewVideos, getImageDimensions, floatingAlpha, alphaBySrc, alphaNow, droppedPreviewImgs, madePreviewImgs } from './layoutMedia';

export type PreparedSymbolPlacement = {
  fontSize: number;
  w: number;
  h: number;
};
export const classicSymbolPlacementCache = new Map<string, PreparedSymbolPlacement>();

export const prepareClassicSymbolPlacement = (text: string, pageWidth: number): PreparedSymbolPlacement => {
  const pw = Math.max(1, Math.round(pageWidth * 100) / 100);
  const key = `${SYMBOL_FONT}|${pw}|${text}`;
  const cached = classicSymbolPlacementCache.get(key);
  if (cached) return cached;

  const M = 100;
  const w100 = measureSymbolAdvance(text, SYMBOL_FONT, M);
  /* 經典拼圖新符號的視覺尺寸改為原本的一半。字級與墨水框一起等比縮小，
     不能只縮外框，否則新增後第一幀符號仍會撐出框外。 */
  const fontSize = Math.max(6, Math.min(36, Math.round((pw * 0.35) * M / w100)));
  /* 新增時直接量「最後真正畫到畫布上的符號貼圖」。Mobile Safari 對部分
     VS15／fallback 字形的原生文字量測不同；若外框量 raw text、動畫畫貼圖，
     一進動畫頁就必然會偏移。 */
  const ink = measureSymbolStickerInk(text, SYMBOL_FONT);
  const value = {
    fontSize,
    w: Math.max(6, ink.w * fontSize + 8),
    h: Math.max(6, ink.h * fontSize + 8),
  };
  classicSymbolPlacementCache.set(key, value);
  return value;
};
export interface CellRect {
  x: number;
  y: number;
  w: number;
  h: number;
  squareOverlay?: boolean;
}

// 內嵌的照片一定是真正的正方形，直式、橫式版面也一樣
export const resolveLayoutRect = (rect: CellRect, width: number, height: number, size = 80): CellRect => {
  if (!rect.squareOverlay) return rect;
  const side = Math.min(width, height) * .256 * (.5 + Math.max(50, Math.min(100, size)) / 100);
  const w = side / width, h = side / height;
  return {...rect, x: rect.x + (rect.w - w) / 2, y: rect.y + (rect.h - h) / 2, w, h};
};
export const isInsetLayout = (layout: {images: unknown[]; templateIndex: number} | null | undefined) =>
  !!layout && !!TEMPLATE_MAP[layout.images.length]?.[layout.templateIndex]?.rects.some(rect => rect.squareOverlay);

export interface ImageCell {
  id: string;
  url: string;
  file: File;
  zoom: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
  /** 圖片透明度，0～100；舊專案未設定時視為 100。 */
  opacity?: number;
  naturalWidth?: number;
  naturalHeight?: number;
  /** 濾鏡／調節／特效。跟浮動圖片用同一組資料與同一支算圖 */
  fx?: PhotoFx;
  /** 這一格自己的圓角（%）。有設的話就蓋掉佈局那根共用的圓角滑桿 */
  imgRadius?: number;
}

export const EMPTY_CELLS: ImageCell[] = [];

/** 佈局最小縮放：再小就很難點得到 */
export const MIN_LAYOUT_SCALE = 0.4;
/* 浮動照片、影片、圖形、符號與文字共用同一個最小倍率。0.1 會把 160px
   的預設物件壓到約 16px，任何螢幕都只剩幾顆實體像素，不可能保留細節。 */
export const MIN_FLOATING_SCALE = 0.2;
export const MIN_FLOATING_IMAGE_SCALE = MIN_FLOATING_SCALE * 2;
export const floatingIsAlpha = (item: Partial<FloatingImage> | null | undefined): boolean => {
  if (!item || item.text !== undefined || item.shape || (item as any).isVideo || !item.src) return false;
  const known = floatingAlpha.get(item.src);
  if (known !== undefined) return known;
  const im = new Image();
  /* 等真的解碼完才看透明像素：大圖（RAW 沖出來的）剛 onload 時畫出來可能是一片透明 */
  im.onload = () => { const src = item.src!; void (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(() => floatingAlpha.set(src, sourceHasAlpha(im))); };
  im.src = item.src;
  if (im.complete && im.naturalWidth) { const v = sourceHasAlpha(im); floatingAlpha.set(item.src, v); return v; }
  return false;
};
/** 已經知道是不是去背圖就回 true／false；還沒判斷過回 null（面板會自己等） */
export const floatingAlphaKnown = (item: Partial<FloatingImage> | null | undefined): boolean | null => {
  if (!item || item.text !== undefined || item.shape || (item as any).isVideo || !item.src) return false;
  const known = floatingAlpha.get(item.src);
  if (known !== undefined) return known;
  floatingIsAlpha(item);
  return floatingAlpha.get(item.src) ?? null;
};
/** 目前一頁的大小（跟浮動物件同一套座標）。父元件每次 render 更新 */
export const classicPage = { w: 0, h: 0 };
export const floatingScaleFloor = (item: Partial<FloatingImage> | null | undefined): number => {
  /* 文字：最小只到框高＝頁面短邊的 6%（不能一直縮下去）；已經比這個小的不強迫放大，只是不能再縮 */
  if (item && item.text !== undefined && classicPage.w && classicPage.h && item.height) {
    const need = Math.min(classicPage.w, classicPage.h) * 0.06 / item.height;
    return Math.min(Math.max(MIN_FLOATING_SCALE, need), item.scale ?? need);
  }
  return item && item.text === undefined && !item.shape
    ? (floatingIsAlpha(item) ? MIN_FLOATING_SCALE : MIN_FLOATING_IMAGE_SCALE)
    : MIN_FLOATING_SCALE;
};
/** 放大上限：一般 10 倍；去背圖最多跟一整頁一樣大 */
export const floatingScaleCeil = (item: Partial<FloatingImage> | null | undefined) => {
  /* 文字：最大到「兩頁寬、比一頁高一點」（跨頁的一整個跨頁那麼大），不能無止境放大。
     已經比這個大的舊文字不強迫縮小，只是不能再放大 */
  if (item && item.text !== undefined && classicPage.w && classicPage.h && item.width && item.height) {
    const ceil = Math.min(10, classicPage.w * 2 / item.width, classicPage.h * 1.2 / item.height);
    return Math.max(floatingScaleFloor(item), ceil, Math.min(10, item.scale ?? 0));
  }
  if (!floatingIsAlpha(item) || !classicPage.w || !classicPage.h || !item?.width || !item?.height) return 10;
  return Math.max(floatingScaleFloor(item), Math.min(10, classicPage.w / item.width, classicPage.h / item.height));
};

/** 新增佈局時預設剛好填滿整頁（使用者 12/25 要求；佈局的比例跟頁面一樣，1 倍＝四邊貼齊頁面） */
export const NEW_LAYOUT_SCALE = 1;

export const RATIOS = [
  { id: '1:1', name: '1:1' },
  { id: '3:4', name: '3:4' },
  { id: '2:3', name: '2:3' },
  { id: '9:16', name: '9:16' },
  { id: '4:5', name: '4:5' },
];

/* ── 佈局自己的比例 ──────────────────────────────────────────────────
   每個佈局保留自己的長寬比。舊檔案未設比例時，先保持讀入時的樣子；
   使用者第一次改整頁比例前，會把這個原始比例寫回各佈局。
   設了就把那個比例「contain」進頁面裡並置中，再乘上佈局自己的縮放。
   預覽、IG 預覽、匯出、拖曳吸附四條路全部呼叫這一支，幾何不可能對不上。 */
export const layoutBox = (
  lay: { ratio?: string; landscape?: boolean } | null | undefined,
  pageW: number, pageH: number,
) => {
  const id = lay?.ratio;
  if (!id) return { w: pageW, h: pageH };
  const parts = String(id).split(':').map(Number);
  let rw = parts[0], rh = parts[1];
  if (!(rw > 0 && rh > 0)) return { w: pageW, h: pageH };
  if (lay?.landscape) { const t = rw; rw = rh; rh = t; }
  const fit = Math.min(pageW / rw, pageH / rh);
  return { w: rw * fit, h: rh * fit };
};

/** 文字圖層的編輯面板：內容、字體、顏色、字距、粗體、邊緣發光。 */
/** 長按多久才算「要拖去交換」。150ms 太容易誤觸，拉長到 250ms。 */
/* 圖片交換需要明確長按；250ms 很容易在準備第二根手指縮放時誤觸。 */
export const LONG_PRESS_MS = 304;

/**
 * 「逐帧合成」時傳給畫圖那一支的加速用具（只有錄影與 IG 預覽會傳）。
 *
 * 匯出一張照片是一次性的，所以那條路可以慢慢算到 2400 像素；
 * 但影片是**一秒要算三十次**的，用同一組數字就等於每一格都重做一次
 * 「整張圖的濾鏡＋一張新的離屏畫布＋一次遮罩模糊」——
 * 實測那正是「導出的影片幀率超低」與「套了形狀的影片在 IG 預覽裡不會動」。
 *
 *   k     ：合成畫布相對於頁面座標的倍率。所有中間畫布只算到「這一格
 *           真的會被看到的大小」，畫回去的尺寸一個像素都沒變。
 *   cache ：這一輪逐帧共用的暫存（遮罩、離屏畫布），不用每格重配。
 */
export type LiveDraw = { k: number; cache: Map<string, any> };

/** IG 預覽用的「活的一頁」：一張一直在重畫的畫布，收掉時要 stop() */
export type LivePage = { canvas: HTMLCanvasElement; stop: () => void; failed?: boolean; onFail?: () => void } | null;

/* ── 新增圖形 ────────────────────────────────────────────────────────────
   圖形圖層跟照片、文字一樣都是 floatingImages 裡的一員（位置、縮放、旋轉、
   圖層順序、複製、刪除全部沿用同一套），只是內容換成一條路徑。

   路徑只寫一份、回傳 SVG 的 d 字串：
     預覽 →  <svg><path d={...} />
     匯出 →  new Path2D(同一條 d)
   兩邊吃的是同一條字串，所以畫布上看到的跟存下來的不可能長得不一樣。

   而且是「照外框 w×h 直接畫」，不是先畫正方形再拉伸 ——
   拉成長方形時描邊的粗細才不會跟著被拉扁。 */
export const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** SVG 预览用的纹理字形；尺寸与 utils/pattern.ts 的 canvas patternGlyph 完全相同。 */
export const textureGlyphD = (kind: 'star' | 'heart', cx: number, cy: number, r: number) => {
  const P = (x: number, y: number) => `${r3(x)} ${r3(y)}`;
  if (kind === 'star') {
    const R = r * 1.38;
    const pts: string[] = [];
    for (let k = 0; k < 10; k++) {
      const rr = k % 2 === 0 ? R : R * 0.45;
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      pts.push(`${k === 0 ? 'M' : 'L'} ${P(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr)}`);
    }
    return `${pts.join(' ')} Z`;
  }
  const s = r * 1.22;
  return `M ${P(cx, cy + s * 0.85)} `
    + `C ${P(cx - s * 1.5, cy - s * 0.2)} ${P(cx - s * 0.55, cy - s * 1.15)} ${P(cx, cy - s * 0.4)} `
    + `C ${P(cx + s * 0.55, cy - s * 1.15)} ${P(cx + s * 1.5, cy - s * 0.2)} ${P(cx, cy + s * 0.85)} Z`;
};
/* ── 跨頁拼圖：拍立得裡的照片選中時的操作層 ──────────────────────────
   蓋在工作區上面（透明），接住所有手勢：一指拖動＝移動照片、兩指＝縮放、
   原地點一下＝什麼都不選。照片的虛線框畫在一張固定在螢幕上的 SVG 裡（不擋手勢）。
   物件畫面上的位置用它的外接框中心＋旋轉＋縮放換算（見 polaScreenGeo）。 */
export const polaScreenGeo = (img: FloatingImage) => {
  const el = document.querySelector(`[data-floating-id="${img.id}"]`) as HTMLElement | null;
  if (!el) return null;
  const r = el.getBoundingClientRect(), rot = (img.rotation || 0) * Math.PI / 180;
  const W = img.width * (img.scale || 1), H = img.height * (img.scale || 1);
  const k = r.width / Math.max(1e-6, Math.abs(Math.cos(rot)) * W + Math.abs(Math.sin(rot)) * H);
  return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, k, rot, W, H, sc: img.scale || 1 };
};
export type PolaGeo = NonNullable<ReturnType<typeof polaScreenGeo>>;
/** 螢幕上的點 → 物件自己的座標（0～width、0～height，沒轉之前） */
export const polaToLocal = (g: PolaGeo, px: number, py: number) => {
  const dx = (px - g.cx) / g.k, dy = (py - g.cy) / g.k, c = Math.cos(-g.rot), s = Math.sin(-g.rot);
  return { x: (dx * c - dy * s + g.W / 2) / g.sc, y: (dx * s + dy * c + g.H / 2) / g.sc };
};
export const polaToScreen = (g: PolaGeo, X: number, Y: number) => {
  const lx = X * g.sc - g.W / 2, ly = Y * g.sc - g.H / 2, c = Math.cos(g.rot), s = Math.sin(g.rot);
  return { x: g.cx + (lx * c - ly * s) * g.k, y: g.cy + (lx * s + ly * c) * g.k };
};

/** 與 insetShapePath 完全同一組幾何，供預覽的 SVG 直接使用。 */
export const insetShapeSvgTransform = (
  kind: 'star' | 'heart', w: number, h: number, inkFraction: number, offsetYFraction = 0,
) => {
  const fit = SHAPE_FIT[kind];
  const sx = (w * inkFraction) / (fit[2] * 100);
  const sy = (h * inkFraction) / (fit[3] * 100);
  const inkCx = (fit[0] + fit[2] / 2) * 100;
  const inkCy = (fit[1] + fit[3] / 2) * 100;
  return `matrix(${r3(sx)} 0 0 ${r3(sy)} ${r3(w / 2 - inkCx * sx)} ${r3(h / 2 - inkCy * sy + h * offsetYFraction)})`;
};

/** 個別圖案的加大倍率。星形是實心面積最少的一個，稍微放大一點才看得清楚。
    1.1 ＝ 長邊從 20px 變成 22px。 */
export const GLYPH_ZOOM: Record<string, number> = { star: 1.1, star8: 1.22, 'cloud-oval': 1.3 };
/* 模糊類小圖的快取：同一顆只糊一次（4 倍解析度、白色，拿來當遮罩），跟 SVG 版的位置、糊的程度一樣 */
export const blurGlyphCache = new Map<string, string>();
export const blurGlyphURL = (kind: string, d: string, VB: number, k: number, rot: number, ccx: number, ccy: number, sigma: number) => {
  const key = `${kind}|${VB}|${k}|${rot}`;
  const hit = blurGlyphCache.get(key);
  if (hit !== undefined) return hit;
  let url = '';
  try {
    const SC = 4, S = Math.round(VB * 2 * SC);
    const c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d', { willReadFrequently: true } as any) as CanvasRenderingContext2D;
    g.translate(S / 2, S / 2); g.scale(SC * k, SC * k);
    if (rot) g.rotate(rot * Math.PI / 180);
    g.translate(-ccx, -ccy);
    g.fillStyle = '#000'; g.fill(new Path2D(d));
    g.setTransform(1, 0, 0, 1, 0, 0);
    // 三次盒狀模糊 ≈ 高斯：σ² ≈ r(r+1)，σ 是 SVG 的 stdDeviation 換成畫布像素
    const sp = sigma * k * SC, rr = Math.max(1, Math.round((Math.sqrt(4 * sp * sp + 1) - 1) / 2));
    blurAlpha(c, rr, '#FFFFFF');
    url = c.toDataURL();
    preDecodeIcon(url);
  } catch { url = ''; }
  blurGlyphCache.set(key, url);
  return url;
};
/* 圖片類的小圖（星芒、模糊圖形、<333* 等）先解碼好留著：
   Safari 對遮罩用的圖片是捲到畫面上才解碼，看起來就是「滑到哪才載到哪」 */
export const decodedIcons: HTMLImageElement[] = [];
export const decodedIconSrc = new Set<string>();
export const preDecodeIcon = (src?: string) => {
  if (!src || decodedIconSrc.has(src) || typeof Image === 'undefined') return;
  decodedIconSrc.add(src);
  const im = new Image(); im.src = src; decodedIcons.push(im);
  im.decode?.().catch(() => {});
};
export const PATTERN_LINE_ICON_KINDS = new Set(['heart', 'heart-icon', 'heart-classic', 'hexstar', 'sparkle4']);

/** 一顆「圖案」的小圖（形狀分頁的選單與『新增圖形』清單共用同一份）。 */
/* 實心版的十字星是「凹進去」的四角星，同樣 18px 畫出來的墨水比旁邊那些
   圖示少很多、看起來小一號 —— 所以實心版單獨放大到 28px。 */
/* 音樂符號的按鈕小圖：這些字在每台裝置上用的系統字型都不一樣，
   字身在字框裡的位置也不一樣（iPhone 上明顯偏一邊），用固定的 dx/dy 對不準。
   改成在這台裝置上真的量一次墨水（glyphInk），把字畫到一張以墨水為中心的
   小圖上，再拿它當遮罩、底色用 currentColor —— 顏色規則跟旁邊的圖示一樣。 */
export const GLYPH_ICON_BOX = 26;
/* 高音譜號又高又細，塞進 26px 的框裡看起來小一大截 —— 給它高一點的框，
   看起來才跟旁邊的音符一樣大（線條照字本來的粗細，不另外加粗） */
export const glyphIconBox = (s: string) => s === 'music-clef' ? 34 : GLYPH_ICON_BOX;
export const glyphIconCache = new Map<string, string | null>();
export const centeredGlyphIcon = (s: string): string | null => {
  if (glyphIconCache.has(s)) return glyphIconCache.get(s)!;
  let url: string | null = null;
  try {
    const str = GLYPH_HOLES[s];
    let fs = GLYPH_BTN[s]?.size ?? 18;
    let ink = glyphInk(s, str, fs);
    if (ink.ok) {
      const BOX = glyphIconBox(s);
      const fit = Math.min(1, (BOX - 2) / Math.max(ink.w, ink.h, 1e-6));
      if (fit < 1) { fs *= fit; ink = glyphInk(s, str, fs); }
      const D = 4, c = document.createElement('canvas');
      c.width = c.height = BOX * D;
      const g = c.getContext('2d')!;
      g.scale(D, D);
      g.fillStyle = '#000';
      g.font = glyphFont(s, fs);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(str, BOX / 2 + ink.ox, BOX / 2 + ink.oy);
      url = c.toDataURL();
    }
  } catch { url = null; }
  glyphIconCache.set(s, url);
  return url;
};

/** 字體預覽圖（public/font-previews/<分類>.png）裡每個字體在第幾格 */
export const FONT_PREVIEW_ROW: Record<string, Map<string, number>> = Object.fromEntries(
  Object.entries(FONT_PREVIEW_INDEX).map(([cat, names]) => [cat, new Map(names.map((n, i) => [n, i]))]));
/* 字體預覽圖：先在背景完整解碼好才顯示（不會看到一半、還沒載好的圖）。四張圖一起準備 */
export const spriteReady = new Set<string>();
export const spriteWait = new Map<string, Promise<void>>();
/* 弱參照：只為了離開時能當場放掉，不會讓編輯中多留一份 */
const spriteImages = new Map<string, WeakRef<HTMLImageElement>>();
export function prepareSprite(cat: string): Promise<void> {
  let p = spriteWait.get(cat);
  if (!p) {
    const im = new Image();
    im.src = `${import.meta.env.BASE_URL}font-previews/${cat}.png`;
    const held = new WeakRef(im);
    spriteImages.set(cat, held);
    const mine = () => spriteImages.get(cat) === held;   // 離開工具時放掉的那張晚到的結果不算
    p = (im.decode ? im.decode() : new Promise<void>((res, rej) => { im.onload = () => res(); im.onerror = rej; }))
      .then(() => { if (mine()) spriteReady.add(cat); }, () => { if (mine()) { spriteWait.delete(cat); spriteImages.delete(cat); } });   // 壞圖不標成就緒，下次打開再試
    spriteWait.set(cat, p);
  }
  return p;
}
/** 離開工具時放掉：四張解開約 33MB，以前要等系統回收才還。下次打開文字面板再解一次（解好才顯示，不會閃） */
export function releaseSprites() {
  for (const im of spriteImages.values()) im.deref()?.removeAttribute('src');
  spriteImages.clear(); spriteWait.clear(); spriteReady.clear();
}

/**
 * 空格提示必須屬於它所在的佈局圖層。
 *
 * 提示直接留在佈局 wrapper 內，因此會和格子一起參與 59/60/61… 的交錯層級：
 * 在它上面的照片、文字、圖形或符號會自然蓋住它，不再由 document.body 上的
 * 全畫面 Portal 無條件壓在最前面。
 *
 * 提示使用同一個 SVG 世界座標，和格子一起連續縮放。字體不逐幀重排，
 * 也沒有第二個反向縮放層，避免 WebKit 的兩套取整規則互相拉扯。
 */
/** 空格提示的大小（佈局單位）：用「畫面上真正的格子大小」（＝佈局單位 × 縮放手勢中的倍率）決定，再換回佈局單位。
    手勢中由 applyLiveLayoutDom 每一格直接重算（那時不經過 React），所以提示是即時變的，不會等放開才跳。 */
export const emptyPromptFit = (w: number, h: number, visualK = 1) => {
  const V = Math.max(1e-4, visualK);
  return Math.max(.18, Math.min(1, w * V / 60, h * V / 60)) / V;
};
/** 把「虛線＋新增圖片」那一層設成某個倍率 k 的樣子（手勢中每一格、以及 React 每次重畫後都呼叫，
    兩邊寫的是同一套值，不會留下手勢中寫進去的舊樣式） */
export const applyLayoutOverlay = (el: HTMLElement, lw: number, lh: number, k: number) => {
  el.style.width = `${lw * k}px`; el.style.height = `${lh * k}px`;
  el.style.transform = Math.abs(k - 1) > 1e-9 ? `scale(${1 / k})` : '';
  el.querySelectorAll<SVGElement>('[data-grid-dash]').forEach(p => {
    const base = +(p.getAttribute('data-grid-dash') || 3);
    p.setAttribute('stroke-dasharray', `${base / k} ${base / k}`);
    p.style.strokeWidth = `calc(var(--layout-grid-stroke, 1px) / ${k})`;
  });
  el.querySelectorAll<SVGGElement>('[data-layout-empty-prompt]').forEach(g => {
    const cx = +(g.dataset.cx || 0), cy = +(g.dataset.cy || 0), w = +(g.dataset.w || 0), h = +(g.dataset.h || 0);
    g.setAttribute('transform', `translate(${cx} ${cy}) scale(${emptyPromptFit(w, h, k)})`);
  });
};
export type TextTab = 'card' | 'font' | 'color' | 'stroke' | 'glow' | 'shadow' | 'weight' | 'bg' | 'layout';
/** 文字的行距（字級的幾倍），沒設過的舊文字都是這個 */
export const TEXT_LINE_HEIGHT = 1.12;
export const TEXT_ARRANGE = [
  { vertical: false, align: 'left', label: '靠左' }, { vertical: false, align: 'center', label: '置中' }, { vertical: false, align: 'right', label: '靠右' },
  { vertical: true, align: 'top', label: '直排靠上' }, { vertical: true, align: 'center', label: '直排置中' }, { vertical: true, align: 'bottom', label: '直排靠下' },
];

/**
 * 圖片調整面板。
 *
 * 這一段原本寫死在 GridLayoutTool 裡面，創意拼圖要用同一套介面就只能複製一份，
 * 兩邊遲早會走鐘。所以整段原封不動搬出來變成共用元件 ——
 * **裡面一行邏輯都沒有改**，經典拼圖只是改成把原本的區域變數當 props 傳進來。
 *
 * 為什麼 props 這麼多：那些 UI 狀態（現在停在哪個子分頁、選了哪張特效卡…）
 * 本來就住在各自的工具裡，留在外面才不會影響經典拼圖現有的行為。
 */
export type AdjustmentInput = { deferred: true } | { deferred: false; delta: Partial<PhotoFx> };

export type ImageAdjustPanelProps = {
  img: any;
  set: (patch: any, input?: AdjustmentInput) => void;
  lutList: { id: string; name: string; url: string }[];
  loadingLut: string | null;
  setLoadingLut: (v: any) => void;
  lutRevision: number;
  setLutRevision: (v: any) => void;
  adjustSub: 'shape' | 'tune' | 'filter' | 'effect';
  setAdjustSub: (v: any) => void;
  effectCard: string | null;
  setEffectCard: (v: any) => void;
  effectDetail: boolean;
  setEffectDetail: (v: any) => void;
  shapeMenu: string;
  setShapeMenu: (v: any) => void;
  shapeTool: string;
  setShapeTool: (v: any) => void;
  tuneTool: string;
  setTuneTool: (v: any) => void;
  setTuningEdge: (v: any) => void;
  openComposeFor: (id: string) => void;
  /** 構圖介面正開著（圖標要亮起來） */
  composeOpen?: boolean;
  /** 在構圖介面時切到別的分類：先把當下的構圖套用掉再切 */
  onLeaveCompose?: () => void;
  /* 開著的時候：切到「調節」「形狀」不預先選好第一個工具 —— 滑桿要等
     真的點下某顆工具鈕才出現，而且是帶動畫出現的。經典拼圖不傳這個，
     維持原本「一切過去滑桿就在那」的手感。 */
  deferSlider?: boolean;
  /** 回報「這一格有沒有滑桿在上面那一段」——創意拼圖用它決定工具欄要不要長高 */
  onSliderOpenChange?: (open: boolean) => void;
  /** 佈局裡的格子沒有「形狀」那一組，傳 true 就把它藏起來 */
  hideShape?: boolean;
  /** 只有「樣式」那一頁：造型＋陰影、透明度、混合，下面沒有分類列（跨頁拼圖選中照片時的「樣式」） */
  styleOnly?: boolean;
  /** 造型、透明度搬到「樣式」了：這裡只剩濾鏡、調節、特效、構圖，去背圖也一樣（跨頁拼圖的「編輯」） */
  styleMoved?: boolean;
  /** 影片物件沒有「構圖」——構圖是把裁切的結果烤成一張圖，烤完就不是影片了 */
  hideCompose?: boolean;
  /** 只留「濾鏡」「調節」「特效」三個分類（簡易拼圖：沒有造型、構圖） */
  onlyFilterTune?: boolean;
  /** 滑桿排成一排：名稱、軌道、數值全部同一列，上面不再有一排字 */
  inlineSlider?: boolean;
  /** 區域編輯從 ref 畫；調整時只有這個小面板會更新 */
  isolateFxUpdates?: boolean;
  /** 呼叫端已經知道是不是去背圖（畫面上那張已解碼）：直接用，面板第一格就對 */
  alphaHint?: boolean | null;
  /** 在這張圖實際算特效的那張 GPU 畫布上預熱某個特效（打開特效頁時，閒置空檔一個一個做） */
  warmFxFor?: (fxId: string) => void;
  onAdjustmentStart?: () => void;
  onAdjustmentCommit?: () => void;
};

export interface AlignmentGuideline {
  type: 'vertical' | 'horizontal';
  coord: number;
  /** 橫線只畫在這一頁的左右範圍內（內容座標）。沒填就畫滿整排（舊行為）。 */
  x0?: number;
  x1?: number;
}

/** 新增文字時的預設內容；點進去打字會自動清掉，沒打東西再放回來 */
export const TEXT_PLACEHOLDER = '輸入文字';

/** 工作區的底色。一般模式下頁與頁之間露出來的就是它。 */
export const WORKSPACE_BG = '#070707';
/**
 * 頁與頁之間那條分隔線。
 *
 * 一般模式是 1px 的 bg-black/15，而它底下是工作區的深色 —— 所以看到的其實是
 * 一條**深色**細線（#070707 再壓深 15%），不是灰線。
 *
 * 排頁面時跟著整排一起等比例縮小（1px → 0.4px），只有顏色改成「不透明」的
 * 同一個深色：半透明的話，相鄰兩頁各自做次像素抗鋸齒，底下透出來多少會看
 * 那條縫剛好落在像素格的哪 —— 每條深淺就不一樣了。不透明之後，不管落在哪
 * 一格，畫出來的墨水量都固定是「0.4px × 這個深色」。
 */
export const PAGE_SEAM_INK = 0.15;

/* ── 濾鏡／特效按鈕的縮圖 ────────────────────────────────────────────
   跟「編輯」那邊同一個做法：直接畫在 canvas 上（不轉 data URL，
   省掉 PNG 編碼與解碼那一段，按鈕才會馬上有圖）。
   算好的留在模組層，換分頁、換圖層都不用重算。 */
export const CARD_W = 64, CARD_H = 76;
/** 縮圖用的實際像素密度，2～3 之間 —— 太低會糊，太高只是白算 */
export const CARD_DPR = Math.max(2, Math.min(3, Math.round(typeof window !== 'undefined' ? (window.devicePixelRatio || 2) : 2)));
export const cardThumbCache = new Map<string, HTMLCanvasElement>();
export const putCardThumb=(key:string,canvas:HTMLCanvasElement)=>{
  if(cardThumbCache.size>=200){const oldKey=cardThumbCache.keys().next().value!;const old=cardThumbCache.get(oldKey)!;if(!old.isConnected)old.width=old.height=1;cardThumbCache.delete(oldKey);}
  cardThumbCache.set(key,canvas);
};
export const cardSourceThumbCache=new Map<string,HTMLCanvasElement>();

/** 濾鏡／特效卡片上的那張縮圖。算好之前先畫底圖，不會有空洞。 */
/** 影片第一格還沒烤好時卡片用的空白圖（1×1 黑） */
export const BLANK_CARD_SRC = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

export interface FloatingImage {
  maskAmount?:number;
  maskShape?:'square'|'circle'|'star';
  maskCells?:number;
  maskRefract?:number;
  maskFeather?:number;
  id: string;
  src: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
  rotation: number;
  /** 圖片／圖形透明度，0～100；舊專案未設定時視為 100。 */
  opacity?: number;
  /** 有 text 就是文字圖層。位置、縮放、旋轉、圖層順序全部沿用圖片那一套。 */
  text?: string;
  /**
   * 有值就代表這一層是「符號」而不是一般文字，內容是加進來時挑的那一顆。
   * 兩個用途：① 面板要換成符號那一組（顏色、大小、發光）；
   * ② 在畫布上把字全部刪光時，放回去的是這顆符號本身，
   *    而不是文字用的「輸入文字」。
   */
  sym?: string;
  fontFamily?: string;
  /** 未縮放狀態下的字級（px），實際大小再乘上 scale */
  fontSize?: number;
  /** 四邊擠壓文字時的原始排版盒；字級不變，只改兩軸幾何比例。 */
  textStretchBaseW?: number;
  textStretchBaseH?: number;
  color?: string;
  bold?: boolean;
  /** 斜體。只有該字體真的有斜體字身時才會被打開 */
  italic?: boolean;
  /** 字距（px，未縮放） */
  letterSpacing?: number;
  /** 邊緣發光強度 0~20，0 = 關閉 */
  glow?: number;
  glowColor?: string;
  /** 文字陰影（強度 0＝沒有）、背景（見 utils/textDeco） */
  shadowAmt?: number; shadowColor?: string; shadowBlur?: number; shadowDist?: number; shadowAngle?: number;
  bgOn?: boolean; bgColor?: string; bgAlpha?: number; underline?: boolean;
  stroke2Width?: number; stroke2Color?: string; color2?: string; depth?: number; depthColor?: string; deco?: 'none' | 'lines';
  textAlign?: 'left' | 'center' | 'right'; vertical?: boolean; vAlign?: 'top' | 'center' | 'bottom';
  /** 行距（字級的幾倍，預設 TEXT_LINE_HEIGHT） */
  lineHeight?: number;
  /** 文字描邊寬度（px，未縮放），0 = 不描邊 */
  strokeWidth?: number;
  strokeColor?: string;
  /** 以下是「圖片調整」分頁的參數，只有圖片圖層會用到 */
  /** 圓角，佔短邊的百分比 0~50（50 = 橢圓） */
  imgRadius?: number;
  /* ── 圖片外形（形狀）──────────────────────────────────────────
     沒有這個欄位＝原本的方形（配上面那根圓角滑桿），行為完全不變。
     設成 circle／star／heart 就改用「新增圖形」那份路徑去裁，
     描邊與發光也會跟著同一條路徑走。 */
  imgShape?: string;
  /** 圖片在形狀裡的位移，-1~1（0＝置中）。只有選了形狀才用得到 */
  imgShapeX?: number;
  imgShapeY?: number;
  /** 圖片在形狀裡的放大倍率，1~5（1＝原大小，也是預設） */
  imgShapeZoom?: number;
  /** 邊緣羽化，佔短邊的百分比 0~50 */
  feather?: number;
  /** 圖片邊緣發光強度 0~20 */
  /** 這一層是影片（預覽用 <video> 播、匯出取當下那一格） */
  isVideo?: boolean;
  poster?: string;
  imgGlow?: number;
  imgGlowColor?: string;
  /** 濾鏡與調節，跟「編輯」共用同一套像素管線 */
  fx?: PhotoFx;
  /** 圖片描邊（相框線）寬度 px（未縮放）與顏色 */
  imgStrokeWidth?: number;
  imgStrokeColor?: string;
  /** 陰影與混合（見 utils/photoStyle） */
  imgShadow?: number; imgShadowBlur?: number; imgShadowDist?: number; imgShadowAngle?: number; imgShadowColor?: string;
  imgBlend?: string;
  /** 描邊的虛線長度（0＝實線，1~100 是「一段有幾倍線寬」的比例） */
  imgStrokeDash?: number;
  /** 描邊與圖片輪廓之間的距離 px（未縮放），介面以 0～100 對應 0～10。 */
  imgStrokeGap?: number;
  /** 構圖（裁切／旋轉／翻轉）：baked 之前的原圖與參數，重開構圖時從這裡接續 */
  origSrc?: string;
  geo?: GeoParams;
  /* ── 圖形圖層（新增圖形）─────────────────────────────────────────
     有 shape 就是圖形層：沒有照片、沒有文字，內容就是一條路徑。
     顏色沿用上面的 color（跟文字同一個欄位，色票也是同一組）。 */
  shape?: string;
  /** 新增面板中的來源項目；舊草稿仍可由 shape／filled／holeType 判斷 */
  shapeItemId?: string;
  /** 實心（填色）還是細框（只描邊） */
  shapeFilled?: boolean;
  /** 雙色複合圖形的內層顏色；未設定時固定為純白。 */
  shapeInnerColor?: string;
  shapeInnerSize?: number;
  shapeOutlineWidth?: number;
  /** shape === 'hole' 時，真正要畫哪一顆圖案（跟創意拼圖同一份清單） */
  holeType?: string;
  /** 線寬，1 個單位 = 外框長邊的 1/160（滑桿顯示成 1~100，存進來是 ÷10） */
  shapeLineW?: number;
  /** 刺繡線條的間距（0～100） */
  shapeLineGap?: number;
  /** 新增／首次擠壓時的線寬基準，擠壓只改變輪廓比例、不改變筆畫粗細 */
  shapeLineBase?: number;
  /** 點點／星星／愛心紋理的原始座標系；擠壓時整層隨寬高變形 */
  shapeTextureBaseW?: number;
  shapeTextureBaseH?: number;
  /** 描邊的虛線長度（0＝實線，1~100 是「一段有幾倍線寬」的比例，跟圖片描邊同一套） */
  shapeDash?: number;
  /** 圖形發光強度 0~100（0＝關）。舊資料存的是 true／false，glowAmount 會相容 */
  shapeGlow?: number | boolean;
  /** 圖形發光的顏色。沒設就用圖形自己的顏色 */
  shapeGlowColor?: string;
  /** 實心基礎圖形的邊緣羽化 0～100。 */
  shapeFeather?: number;
  /** 發光顏色是不是已經給過預設值了（只在第一次打開發光時帶入圖層自己的顏色） */
  glowInit?: boolean;
  /** 圖形的外描邊寬度（跟粗細同一種刻度：存 0~10，滑桿顯示 0~100），0＝不描邊 */
  shapeStrokeW?: number;
  /** 星芒的「中心發光」（0～80，排序工具的「柔光範圍」）；沒給就用星芒原本的 */
  shapeGlintGlow?: number;
  /** 霧白邊框的「範圍」（0～100） */
  shapeFrameRange?: number;
  /** 集中線／散落圖形的額外旋鈕 */
  shapeFrameOpts?: FrameOpts;
  /** 霧白邊框中間透明那塊的形狀（0 圓角方形、100 橢圓） */
  shapeFrameRound?: number;
  /** 霧白邊框的「羽化」（0～100） */
  shapeFrameFeather?: number;
  /** 外描邊的顏色，預設黑 */
  shapeStrokeColor?: string;
  /* 圖形上的「點點」。跟創意拼圖那邊同一組參數、同一套網格，
     所以兩個工具調同樣的值，看到的密度與大小是一樣的。 */
  shapeDots?: boolean;
  /** 點點大小 0~100（預設 50） */
  shapeDotSize?: number;
  /** 點點間距 0~100（預設 20） */
  shapeDotGap?: number;
  shapeDotSquash?: number;
  /** 點點顏色（預設白） */
  shapeDotColor?: string;
  /** 紋理種類：'none' | 'dot' | 'stripe'。沒給就照舊看 shapeDots。 */
  shapeTex?: string;
  /** 條紋粗細 0~100（預設 50） */
  shapeStripeN?: number;
  /** 條紋方向：'h' 橫式（預設）／'v' 直式 */
  shapeStripeDir?: string;
  /** 條紋的兩個顏色 */
  shapeStripeA?: string;
  shapeStripeB?: string;
  /** 經典與創意拼圖共用同一組進場／常駐動畫參數。 */
  mo?: ObjectMotionConfig;
}

/* 經典拼圖的向量參數即時預覽。
 *
 * 滑桿拖動時若每一格都改 floatingImages，會令包含所有頁面、分割線、圖層與
 * 操作框的 GridLayoutTool 整棵重新 render；iPhone 上即使 input 本身已經用
 * rAF 合併，仍然會明顯掉幀。這個小型 external store 只通知正在調整的那一顆
 * FloatingImageComponent。放手才一次提交正式資料，因此不降低畫質，也不會
 * 讓未選中的物件或整張畫布陪著重畫。 */
export const classicVectorDrafts = new Map<string, Partial<FloatingImage>>();
export const classicVectorListeners = new Map<string, Set<() => void>>();
export const classicVectorDraft = (id: string) => classicVectorDrafts.get(id) || null;
export const publishClassicVectorDraft = (id: string, patch: Partial<FloatingImage>) => {
  classicVectorDrafts.set(id, { ...(classicVectorDrafts.get(id) || {}), ...patch });
  classicVectorListeners.get(id)?.forEach(notify => notify());
};
export const clearClassicVectorDraft = (id: string) => {
  if (!classicVectorDrafts.delete(id)) return;
  classicVectorListeners.get(id)?.forEach(notify => notify());
};
export const subscribeClassicVectorDraft = (id: string, notify: () => void) => {
  let listeners = classicVectorListeners.get(id);
  if (!listeners) classicVectorListeners.set(id, (listeners = new Set()));
  listeners.add(notify);
  return () => {
    listeners!.delete(notify);
    if (!listeners!.size) classicVectorListeners.delete(id);
  };
};

export type ClassicBrushKind = 'normal' | 'pencil' | 'crayon' | 'dash' | 'highlight';
export type ClassicBrushPoint = { x: number; y: number };
export interface ClassicBrushStroke {
  id: string;
  kind: ClassicBrushKind;
  points: ClassicBrushPoint[];
  color: string;
  width: number;
  hardness: number;
  z: number;
}

/** pola＝拍立得（含拍貼機）裡的第 cell 格 */
export type SwapSource = { kind: 'cell'; idx: number; src: string } | { kind: 'floating'; id: string; src: string } | { kind: 'pola'; id: string; cell: number; src: string };
export type SwapTarget = { kind: 'cell'; idx: number; layoutId?: string } | { kind: 'floating'; id: string } | { kind: 'pola'; id: string; cell: number };

/* ── 影片的描邊與發光 ────────────────────────────────────────────────
   這兩樣**完全不需要影片的畫素**：
     描邊 —— 沿著形狀的輪廓描一圈線，只跟形狀有關；
     發光 —— 光暈只看「輪廓外面多遠」，makeGlowCanvas 讀的也只有 alpha。
   所以兩張都可以在「形狀／粗細／顏色」變動時各算一次就留著，
   之後每一格影格都不用再碰它們 —— 逐格成本是 0。

   為什麼不能像照片那樣直接畫進那張 2D 形狀畫布：那條路的第一個動作是
   drawImage(影片來源)，1080p 一次 20.9 毫秒；套了濾鏡的話來源還是 GPU 畫布，
   一次 104 毫秒（等於把畫面從顯示卡讀回 CPU）。這裡改成「影片照舊交給
   瀏覽器合成，描邊與發光是兩張靜態畫布疊在它前後」，
   算式（withImgOutline／makeGlowCanvas）跟照片與匯出用的是同一份。 */
export const videoDeco = (
  image: any, boxW: number, boxH: number, dpr: number,
): { glow: HTMLCanvasElement | null; stroke: HTMLCanvasElement | null; pad: number } => {
  const empty = { glow: null, stroke: null, pad: 0 };
  if (!boxW || !boxH) return empty;
  /* 版面已經縮放過的地方（IG 預覽、頁面縮圖）傳進來的 boxW 是縮過的，
     所以粗細與光暈也要跟著同一個倍率，不然縮圖上的線會比較粗。 */
  const kk = (image.width && image.scale) ? boxW / (image.width * image.scale) : 1;
  const sc = (image.scale || 1) * kk;
  const strokeW = (image.imgStrokeWidth || 0) * sc;
  const glowAmt = image.imgGlow || 0;
  if (!strokeW && !glowAmt) return empty;
  const pad = Math.round(((glowAmt ? Math.ceil(GLOW_BLUR_UNIT * GLOW_EXTENT) : 0)
    + imgStrokePad(image)) * sc);
  const W = Math.max(1, Math.round((boxW + pad * 2) * dpr));
  const H = Math.max(1, Math.round((boxH + pad * 2) * dpr));
  const iw = Math.max(1, Math.round(boxW * dpr));
  const ih = Math.max(1, Math.round(boxH * dpr));
  const lw = strokeW * dpr;
  const strokeGap = (image.imgStrokeGap || 0) * sc * dpr;
  const sw = iw + (lw + strokeGap) * 2, sh = ih + (lw + strokeGap) * 2;
  const ox = (W - sw) / 2, oy = (H - sh) / 2;
  const kind = image.imgShape as string | undefined;
  const dashV = image.imgStrokeDash || 0;

  /** 描邊那一圈（照片那條路是畫在 lw/2 的框上，線整條長在圖片外面） */
  const paintStroke = (g: CanvasRenderingContext2D, dx: number, dy: number) => {
    if (lw <= 0) return;
    const rp = image.imgRadius || 0;
    const sr = rp ? cornerR(rp, iw, ih) + strokeGap + lw / 2 : 0;
    g.save();
    g.translate(dx, dy);
    withImgOutline(g, lw / 2, lw / 2, iw + strokeGap * 2 + lw, ih + strokeGap * 2 + lw, kind, sr, sr, p => {
      g.lineWidth = lw;
      g.lineJoin = 'miter';
      g.miterLimit = 4;
      if (dashV > 0) {
        const seg = lw * (0.6 + (dashV / 100) * 4);
        g.setLineDash([seg, seg * 0.85]);
        g.lineCap = 'butt';
      } else {
        g.setLineDash([]);
      }
      g.strokeStyle = image.imgStrokeColor || '#FFFFFF';
      p ? g.stroke(p) : g.stroke();
      g.setLineDash([]);
    });
    g.restore();
  };

  /* ① 描邊：只有線，疊在影片前面 */
  let stroke: HTMLCanvasElement | null = null;
  if (lw > 0) {
    stroke = document.createElement('canvas');
    stroke.width = W; stroke.height = H;
    const g = stroke.getContext('2d');
    if (g) paintStroke(g, ox, oy); else stroke = null;
  }

  /* ② 發光：先做一張「形狀＋描邊」的剪影（只有 alpha 有用），
        再交給跟照片、匯出同一支 makeGlowCanvas。光暈疊在影片後面。 */
  let glow: HTMLCanvasElement | null = null;
  if (glowAmt) {
    const sil = document.createElement('canvas');
    sil.width = Math.max(1, Math.round(sw));
    sil.height = Math.max(1, Math.round(sh));
    const sg = sil.getContext('2d');
    if (sg) {
      sg.fillStyle = '#fff';
      sg.fillRect(lw, lw, iw, ih);
      if (image.feather || image.imgRadius || isImgShaped(kind)) {
        sg.globalCompositeOperation = 'destination-in';
        if (image.feather) {
          sg.drawImage(previewMask(boxW / boxH, image.imgRadius || 0, image.feather, kind), lw, lw, iw, ih);
        } else {
          const R = cornerR(image.imgRadius || 0, iw, ih);
          withImgOutline(sg, lw, lw, iw, ih, kind, R, R, p => {
            sg.fillStyle = '#fff';
            p ? sg.fill(p) : sg.fill();
          });
        }
        sg.globalCompositeOperation = 'source-over';
      }
      paintStroke(sg, 0, 0);
      const gk = Math.min(1, 420 / Math.max(W, H));
      glow = makeGlowCanvas(
        sil, W * gk, H * gk, ox * gk, oy * gk, sw * gk, sh * gk,
        (glowAmt / 20) * GLOW_BLUR_UNIT * sc * dpr * gk,
        image.imgGlowColor || '#FFFFFF',
      );
    }
  }
  return { glow, stroke, pad };
};


/** 樂譜的形狀種類字串：帶上果凍ll 進度與波浪（波浪直接套在每個點上，不切片） */
export const classicScoreKd = (image: FloatingImage, scoreAnim?: number | string, wave?: [number, number]) =>
  scoreKindOf(image.shape!, (image as any).scoreSeed, scoreAnim, wave);
export const classicScenePaths = new Map<string, Path2D>();
export const classicScenePathDs = new Map<string, string>();
/** 預覽用的路徑字串（線條類畫外描邊的線頭時要用） */
export const classicScenePathD = (image: FloatingImage, ringReveal = 1, scoreAnim?: number | string, wave?: [number, number]) => {
  const kd = classicScoreKd(image, scoreAnim, wave);
  const key = [kd, image.width, image.height, image.shapeTextureBaseW,
    image.shapeTextureBaseH, image.shapeLineBase, image.shapeLineW, image.shapeLineGap, ringReveal].join('|');
  let d = classicScenePathDs.get(key);
  if (d === undefined) {
    d = shapePathD(stitchKindD(kd, image.shapeLineGap), image.width, image.height,
      image.shapeTextureBaseW || image.width, image.shapeTextureBaseH || image.height,
      ((image.shapeLineBase || Math.max(image.width, image.height)) / 160) * 2.325 * (GRID_DOT_KINDS.has(image.shape!) ? Math.max(1, Math.min(3, (image.shapeLineW ?? 6) / 6)) : 1), ringReveal);
    if (!wave) classicScenePathDs.set(key, d);
    if (classicScenePathDs.size > 128) classicScenePathDs.delete(classicScenePathDs.keys().next().value!);
  }
  return d;
};
export const classicScenePath = (image: FloatingImage, ringReveal = 1, scoreAnim?: number | string, wave?: [number, number]) => {
  // 波浪每一格都不同：不進快取（免得把別的路徑擠掉）
  if (wave) return new Path2D(classicScenePathD(image, ringReveal, scoreAnim, wave));
  const key = [classicScoreKd(image, scoreAnim), image.width, image.height, image.shapeTextureBaseW,
    image.shapeTextureBaseH, image.shapeLineBase, image.shapeLineW, image.shapeLineGap, ringReveal].join('|');
  let path = classicScenePaths.get(key);
  if (!path) {
    path = new Path2D(classicScenePathD(image, ringReveal, scoreAnim));
    classicScenePaths.set(key, path);
    if (classicScenePaths.size > 128) classicScenePaths.delete(classicScenePaths.keys().next().value!);
  }
  return path;
};

/** 新增一個圖形圖層（大小佔頁面短邊的三成、線條類壓成細長條）。
 *  經典拼圖與「編輯」的圖形分頁共用：cx／cy 是放置的中心、pw／ph 是頁面大小（同一組座標）。 */
export const makeShapeItem = (it: typeof ADD_SHAPE_ITEMS[number] | HoleShapeItem, cx: number, cy: number, pw: number, ph: number): FloatingImage => {
    const short = Math.min(pw, ph);
    // 邊框：一放進來就是整頁的框
    const frame = isFrameShape(it.kind);
    // 拍立得：不是整頁的框，而是一張實物比例的卡片，放在正中間
    const pola = it.kind === 'frame-polaroid' ? polaroidBox(pw, ph, POLAROID_DEFAULT_FORMAT) : null;
    const w = pola ? pola.w : frame ? Math.round(pw) : Math.max(8, Math.round(short * SHAPE_DEFAULT_RATIO(it.kind)));
    const h = pola ? pola.h : frame ? Math.round(ph) : (it as any).ratio ? Math.max(4, Math.round(w * (it as any).ratio)) : w;
    const id = `shape-${Math.random().toString(36).substring(2, 9)}`;
    // 星芒是光：預設白色（其他圖形照原本的預設色）
    const initialColor = it.kind === 'hole' && String((it as any).hole || '').startsWith('sb-') ? '#FFFFFF' : shapeDefaultColorFor(it.kind);
    const item: FloatingImage = {
      id, src: '',
      x: cx - w / 2,
      y: cy - h / 2,
      width: w, height: h, scale: 1, rotation: (it as any).rot || 0,
      shape: it.kind,
      ...(isBackdropMask(it.kind)?maskDefaults(it.kind):{}),
      shapeItemId: it.id,
      // 借來的圖案：kind 一律是 'hole'，真正畫哪一顆看 holeType
      holeType: (it as HoleShapeItem).hole,
      ...(isClefTex((it as HoleShapeItem).hole) ? { shapeDotSize: CLEF_TEX_DEFAULTS.size, shapeDotGap: CLEF_TEX_DEFAULTS.gap, shapeStripeN: CLEF_TEX_DEFAULTS.stripeN } : {}),
      shapeFilled: it.filled,
      shapeLineW: SHAPE_DEFAULT_LINEW(it.kind),
      shapeLineBase: WAVE_LIKE_KINDS.has(it.kind)
        ? Math.max(8, Math.round(short * 0.24)) : Math.max(w, h),
      shapeTextureBaseW: w,
      shapeTextureBaseH: h,
      shapeDash: 0,
      shapeGlow: false,
      shapeGlowColor: initialColor,
      color: initialColor,
      ...(DUAL_COLOR_SHAPE_KINDS.has(it.kind) ? { shapeInnerColor: '#FFFFFF' } : {}),
      ...(frame ? { shapeFrameRange: frameRangeDefault(it.kind), shapeFrameFeather: MIST_FEATHER_DEFAULT, shapeFrameRound: MIST_ROUND_DEFAULT,
        // 拍立得的紋理預設：大小 10、間距 15（滑桿上的數字）
        shapeDotSize: pola ? mistSizeFromUi(10) : MIST_TEX_SIZE_DEFAULT, shapeDotGap: pola ? mistGapFromUi(15) : MIST_TEX_GAP_DEFAULT } : {}),
      // 拍立得：預設常駐搖擺
      ...(pola ? { mo: { ...CLASSIC_OBJECT_MOTION_DEFAULT, idle: 'wobble', ...idleDefaults('wobble', { shape: true }) } } : {}),
      // 樂譜 3～6：預設進場果凍ll、常駐波浪
      ...(scoreCanRandom(it.kind) ? { mo: { ...CLASSIC_OBJECT_MOTION_DEFAULT, in: 'score-seq', dur: motionDurationFromUi(50), idle: 'grid-wave', ...idleDefaults('grid-wave', { shape: true }) } } : {}),
      // 樂譜 1、2（照原圖描的）：預設沒有進場動畫
      ...(isScoreKind(it.kind) && !scoreCanRandom(it.kind) ? { mo: { ...CLASSIC_OBJECT_MOTION_DEFAULT, in: 'none' } } : {}),
      // 星芒：常駐動畫預設是縮放；有光環的預設旋轉
      ...(it.kind === 'hole' && String((it as any).hole || '').startsWith('sb-')
        ? (() => { const idle = glintHasRing((it as any).hole) ? 'spin' : 'breathe';
            return { mo: { ...CLASSIC_OBJECT_MOTION_DEFAULT, idle, ...idleDefaults(idle, { shape: true, glint: true }) } }; })() : {}),
    };
    return item;
};

/** 新增一顆符號（字級照長度回推，約佔頁寬三成五）。經典拼圖與「編輯」共用同一組預設。 */
export const makeSymbolItem = (txt: string, cx: number, cy: number, pw: number): FloatingImage => {
  const { fontSize, w, h } = prepareClassicSymbolPlacement(txt, pw);
  return {
    id: `text-${Math.random().toString(36).substring(2, 9)}`, src: '',
    x: cx - w / 2, y: cy - h / 2,
    width: w, height: h, scale: 1, rotation: 0,
    text: txt, sym: txt,
    fontFamily: SYMBOL_FONT,
    fontSize,
    color: '#FFFFFF',
    bold: false, italic: false, letterSpacing: 0,
    strokeColor: '#000000',
    glow: 0, glowColor: '#FFFFFF',
    mo: { ...CLASSIC_OBJECT_MOTION_DEFAULT },
  };
};
export const classicSpriteCache = new WeakMap<FloatingImage, { key: string; c: HTMLCanvasElement; pad: number }>();
/* 散落圖形邊框裡的每一顆：用跟「新增圖形」完全一樣的畫法（paintClassicSceneVector）先畫成小圖再貼上去，
   所以長相跟一般生成的一模一樣。尺寸取到 2^(n/4) 的格子快取，縮放時不會每一幀重畫。 */
export const spriteCache = new Map<string, FrameSprite>();

export async function markArchivedLayoutOutput(output:{id:string;done:Promise<boolean>}) {
  if (await output.done) await markLayoutProjectSaved(output.id);
}

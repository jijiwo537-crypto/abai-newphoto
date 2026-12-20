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
/** 影片要不要走「跟照片一樣」的擺法（真實大小、不用 transform 縮放）：沒旋轉、沒形狀／圓角／羽化／描邊、不透明 */
export const videoPlainSeam = (image: any, moving: boolean) => !!image.isVideo && !moving && isSeamRaster(image);

/* 圖片呼吸的實際參數是幅度 50～100、速度 70～250；面板仍顯示 0～100。 */
export const imageBreathAmpToUi = (amp: number) => Math.round(Math.max(0, Math.min(100, (amp - 50) * 2)));
export const imageBreathAmpFromUi = (ui: number) => 50 + Math.max(0, Math.min(100, ui)) * .5;
export const imageBreathSpeedToUi = (speed: number) => Math.round(Math.max(0, Math.min(100, (speed * 100 - 70) / 1.8)));
export const imageBreathSpeedFromUi = (ui: number) => (70 + Math.max(0, Math.min(100, ui)) * 1.8) / 100;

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
/** 文字發光的上限（滑桿 100）：原本上限 15 的 30% */
export const TEXT_GLOW_MAX = 4.05;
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

/** 是不是影片檔（用 MIME 或副檔名判斷都可以） */
export const isVideoFile = (f: File) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|ogv|3gp)$/i.test(f.name);
/* App 從相簿選進來的影片只是一個「空殼」File（不把幾百 MB 讀進 JavaScript），真正的檔案在原生端。
   空殼的 blob 網址播不出來、也讀不到尺寸 —— 跨頁拼圖原本直接拿它來播，影片就導入不了。
   影片一律改用原生檔案的網址（支援分段讀取），預覽、尺寸、縮圖、匯出全部用這一條。網頁版沒有原生路徑，照舊用 blob。 */
export const playableMediaUrl = (f: File, url: string) => {
  const path = nativePathOf(f) || nativePathOf(url);
  return path ? fileSrc(path) : url;
};

/** 影片的原始尺寸：等 metadata 進來就有 videoWidth / videoHeight */
/**
 * 影片的尺寸，順便烤一張「第一格」。
 *
 * 那張第一格是給濾鏡／特效卡片牆用的：卡片是拿一條網址塞進 <img> 去重畫縮圖的，
 * 而 <img src="blob:…mp4"> 永遠載不出來 —— 不處理的話影片圖層的卡片牆整面是空的，
 * 使用者根本看不到每個濾鏡長什麼樣（「影片大部分東西不能調整」的一部分）。
 * 烤一張 PNG 當卡片的來源，卡片就跟圖片圖層長得一模一樣。
 * 真正畫到畫面上的仍然是影片本人，這張只給卡片看。
 */
export const pendingVideoPosters = new Map<string, Promise<string | undefined>>();
export const getVideoDimensions = (url: string): Promise<{ width: number; height: number; poster?: string; posterReady: Promise<string | undefined> }> => {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'auto';
    v.muted = true;
    (v as any).playsInline = true;
    let done = false;
    let resolvePoster: (value?: string) => void;
    const posterReady = new Promise<string | undefined>(r => { resolvePoster = r; });
    pendingVideoPosters.set(url, posterReady);
    const dimensions = () => ({ width: v.videoWidth || 800, height: v.videoHeight || 600, posterReady });
    // 有中繼資料就能放圖層；解縮圖不能卡住導入佇列（尤其 iOS 上很大的 HEVC 檔）
    v.onloadedmetadata = () => resolve(dimensions());
    const finish = (poster?: string) => {
      if (done) return; done = true;
      clearTimeout(timeout);
      resolvePoster(poster);
      const release = () => {
        resolve({ ...dimensions(), poster });
        try { v.removeAttribute('src'); v.load(); } catch { /* 收不掉算了 */ }
      };
      // 縮圖比這裡的 metadata 先到：等尺寸讀到再收掉這個元素
      if (v.videoWidth || v.error) release(); else { v.addEventListener('loadedmetadata', release, { once: true }); v.addEventListener('error', release, { once: true }); }
    };
    // 第一格交給 videoPoster（跳到開頭、等畫面真的解出來才畫）；
    // 尺寸只要 metadata，上面已經先交出去了
    void videoPoster(url, 480).then(p => finish(p));
    v.onerror = () => finish();
    // 第一格一直等不到也不能卡住匯入
    const timeout = setTimeout(() => finish(), 9000);
    v.src = url;
  });
};

/**
 * 預覽用的影片元素：跟照片一樣一個網址共用一個元素，
 * 這樣重畫、匯出都拿到同一個播放中的影片（不會各自播各自的）。
 */
export const previewVideos = new Map<string, HTMLVideoElement>();
export const getPreviewVideo = (src: string) => {
  let v = previewVideos.get(src);
  if (!v) {
    v = document.createElement('video');
    v.src = src;
    v.muted = true;
    v.loop = true;
    v.autoplay = true;
    v.playsInline = true;
    (v as any).disablePictureInPicture = true;
    v.play().catch(() => { /* 使用者還沒互動就先不播 */ });
    previewVideos.set(src, v);
  }
  return v;
};

/** 離開拼圖：預覽用的影片全部停掉、放掉解碼器（不然每段影片都在背景一直循環播放、佔著記憶體與電量） */
export const releasePreviewVideos = () => {
  previewVideos.forEach(v => { try { v.pause(); v.removeAttribute('src'); v.load(); } catch { /* 已經不能用了 */ } });
  previewVideos.clear();
};

export const getImageDimensions = (url: string): Promise<{ width: number; height: number }> => {
  return new Promise((resolve) => {
    const img = new Image();
    /* 12/13 實機：只為了讀尺寸卻把整張原圖解開，讀完一直留著（回主頁後還佔 186MB）→ 讀到就拿掉 src，當場放掉像素 */
    const done = () => { img.onload = img.onerror = null; img.removeAttribute('src'); };
    img.onload = () => {
      const d = { width: img.naturalWidth || img.width, height: img.naturalHeight || img.height };
      done(); resolve(d);
    };
    img.onerror = () => {
      done(); resolve({ width: 800, height: 600 });
    };
    img.src = url;
  });
};

export const EMPTY_CELLS: ImageCell[] = [];

/** 佈局最小縮放：再小就很難點得到 */
export const MIN_LAYOUT_SCALE = 0.4;
/* 浮動照片、影片、圖形、符號與文字共用同一個最小倍率。0.1 會把 160px
   的預設物件壓到約 16px，任何螢幕都只剩幾顆實體像素，不可能保留細節。 */
export const MIN_FLOATING_SCALE = 0.2;
export const MIN_FLOATING_IMAGE_SCALE = MIN_FLOATING_SCALE * 2;
/* 去背圖（有透明像素）：可以縮得比一般照片更小，放大最多到「一整頁」那麼大。
   判斷結果依網址快取；還沒載入的先當一般照片，載入完下一次手勢就會套用。 */
export const floatingAlpha = new Map<string, boolean>();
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
/* 描邊（加上間距）往外長多少，畫布四周就要留多少，不然粗描邊會被畫布邊切成直線（看起來變方形）。
   至少留 20（跟以前一樣），往上以 10 為一級：拖滑桿時不會每一格都重新配置畫布。 */
export const imgStrokePad = (image: { imgStrokeWidth?: number; imgStrokeGap?: number }) =>
  image.imgStrokeWidth ? Math.max(20, Math.ceil(((image.imgStrokeWidth || 0) + (image.imgStrokeGap || 0) + 2) / 10) * 10) : 0;
/* 每個浮動圖片算特效用的那張畫布（GPU context 掛在它身上）。放在依圖層編號查得到的表裡，
   面板打開特效頁時才能在「同一張」畫布上預熱 —— iPhone 上每個 GPU context 都要各自第一次真的畫過，
   管線才建好；在別張畫布預熱沒有用，第一次點那個特效還是會卡幾百毫秒。 */
export const classicFxInputs = new Map<string, HTMLCanvasElement>();
/** 已經預熱過的（圖層編號｜特效）：同一張圖同一個特效只預熱一次 */
export const warmedFx = new Set<string>();
export const classicFxInput = (id: string) => {
  let c = classicFxInputs.get(id);
  if (!c) { c = document.createElement('canvas'); classicFxInputs.set(id, c); }
  return c;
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

/** 新增佈局時預設佔頁面七分滿 */
export const NEW_LAYOUT_SCALE = 0.7;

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

/* 「圖片調整」的工具清單：id / 名稱 / Material 圖標 / 範圍 / 預設值，跟「編輯」同一組 */
export const TUNE_TOOLS: [string, string, string, number, number, number][] = [
  ['brightness', '亮度', 'light_mode', -100, 100, 0],
  ['exposure', '曝光', 'brightness_6', -100, 100, 0],
  ['contrast', '對比', 'contrast', -100, 100, 0],
  ['highlights', '高光', 'tone_highlights', -100, 100, 0],
  ['shadows', '陰影', 'tone_shadows', -100, 100, 0],
  ['whites', '白色', 'tone_whites', -100, 100, 0],
  ['blacks', '黑色', 'tone_blacks', -100, 100, 0],
  ['temp', '色溫', 'device_thermostat', -100, 100, 0],
  ['tint', '色調', 'colorize', -100, 100, 0],
  ['sat', '飽和度', 'palette', -100, 100, 0],
  ['vib', '自然飽和度', 'color_lens', -100, 100, 0],
  ['opacity', '透明度', 'opacity', 0, 100, 100],
];

/** 卡片 → 外層那根「強度」滑桿實際調的參數（柔光／光暈／漏光的強度不是卡片 id 本身） */
export const FX_AMOUNT: Record<string, string> = {
  softLight: 'soft', halation: 'fringeIntensity', lightLeak: 'leakOpacity',
};
export const fxAmountId = (id: string) => FX_AMOUNT[id] || id;
/** 這顆特效卡片最外層那根滑桿是不是「強度」（0～100）：是的話回傳它調的鍵；外層是別的參數（例如馬賽克格數）回傳 null */
export const effectStrengthKey = (card: string | null | undefined): string | null =>
  !card || FX_ROOT_PARAM_IDS.has(card) ? null : fxAmountId(card);

/** 點下卡片時要套的強度，跟編輯同一組 */
export const FX_ON_AMOUNT: Record<string, number> = {
  softLight: 100, halation: 100, lightLeak: 100, colorNoise: 40, blur: 40,
  ...Object.fromEntries(FX_DEFS.map(d => [d.id, d.onAmount ?? 100])),
};

/** 最外層那根滑桿要改調哪一個參數（沒設就是調「強度」）。
    來源是 FX_DEFS 裡的 rootParam —— 兩個工具讀同一份，不會各自走味。 */
export const FX_ROOT_PARAM_IDS = new Set(FX_DEFS.filter(d => d.rootParam).map(d => d.id));
export const FX_ROOT_PARAM: Record<string, { id: string; label: string; min: number; max: number; def: number }> =
  Object.fromEntries(
    FX_DEFS.filter(d => d.rootParam).map(d => {
      const p = d.params.find(x => x.id === d.rootParam)!;
      return [d.id, { id: p.id, label: d.rootLabel ?? p.label, min: p.min, max: p.max, def: p.def }];
    }),
  );

/** 一張特效卡片「連細項在內」的所有參數鍵（第一個一定是強度） */
export const FX_CARD_KEYS: Record<string, string[]> = Object.fromEntries(
  FX_ROOT_TOOLS.map(([id]) => [
    id,
    FX_DETAIL[id] ? FX_DETAIL[id].map(t => t[0])
      : (FX_SUB_TOOLS[id] ? FX_SUB_TOOLS[id].map(t => t[0]) : [fxAmountId(id)]),
  ]),
);

/** 形狀分頁的工具（拼圖獨有，取代編輯裡的遮色片）。
    描邊與發光跟柔光一樣是兩段式：點進去才有粗細／顏色。 */
export const SHAPE_TOOLS: [string, string, string, number, number, number][] = [
  /* 外形。點進去是一排形狀可以選（圓形／星型／愛心），不是滑桿。 */
  ['imgShape', '形狀', 'interests', 0, 0, 0],
  ['imgRadius', '圓角', 'rounded_corner', 0, 50, 0],
  /* 羽化一根滑桿就夠：0＝硬邊，100＝從邊緣一路羽化到圖片中心。 */
  ['feather', '羽化', 'gradient', 0, 100, 0],
  ['stroke', '描邊', 'border_style', 0, 0, 0],
  ['glow', '發光', 'light_mode', 0, 0, 0],
];

/* 「形狀」進來之後**不預先選任何一顆**。
   不固定停在圓角上，不然一進造型頁圓角就亮著、下面還多出一根滑桿 ——
   看起來像已經選好了，但使用者其實還沒挑。現在跟其他分頁一樣：
   全部都是暗的，點下去才亮、才長出那一根滑桿。 */

/** 描邊／發光點進去之後的子工具：粗細用滑桿、顏色用色票 */
export const SHAPE_SUB_TOOLS: Record<string, [string, string, string, number, number, number][]> = {
  stroke: [
    ['imgStrokeWidth', '粗細', 'line_weight', 0, 100, 0],
    /* 虛線：0＝實線，往上拉是「一段有多長」（以線寬為單位），
       所以線越粗、虛線的節奏就跟著等比例放大，不會粗線配細碎的點。 */
    ['imgStrokeDash', '虛線', 'line_style', 0, 100, 0],
    ['imgStrokeGap', '間距', 'open_in_full', 0, 100, 0],
    ['imgStrokeColor', '顏色', 'palette', 0, 0, 0],
  ],
  glow: [
    ['imgGlow', '強度', 'light_mode', 0, 20, 0],
    ['imgGlowColor', '顏色', 'palette', 0, 0, 0],
  ],
};

export const FX_DIRECT_RANGE: Record<string, [number, number]> = {
  blur: [0, 100], colorNoise: [0, 100], vignette: [0, 200],
};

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


/**
 * 圖形的線寬。基準是「外框長邊的 1/160」，所以同一個粗細值在大圖形與
 * 小圖形上看起來一樣粗，縮放時也跟著等比例走。
 */
export const shapeLineWidth = (lineW: number | undefined, w: number, h: number) =>
  Math.max(0.4, (lineW ?? 6) * (Math.max(w, h) / 160));

/**
 * 圖形的發光：三段模糊疊起來（跟文字、圖片的發光同一套做法），
 * 顏色就用圖形自己的顏色。半徑跟著圖形大小走，放大縮小時觀感一致。
 */
/** 符號（emoji／特殊字）的發光上限：文字是 15，符號減半 */
export const SYMBOL_GLOW_MAX = 7.5;
/* 刺繡類的線條（十字繡、叉叉繡、斜線）：跟波浪一樣是描邊的線，元素大小跟著框的高，
   左右拉長就多幾個元素，不會被拉扁。 */
/** 波浪類線條：線寬不隨長度變粗、只能左右拉、拉長增加元素。 */
export const WAVE_LIKE_KINDS = new Set(['wave', 'lightning-wave', ...STITCH_LINE_KINDS]);
/** 刺繡線條的間距（滑桿 0～100）預設值 */
/** 調間距時元素數量不變：回傳新的寬（框跟著變寬變窄） */
export const stitchWidthForGap = (kind: string, w: number, h: number, oldGap: number, newGap: number) => {
  const a = h * .4, p0 = stitchPitch(kind, h, oldGap), p1 = stitchPitch(kind, h, newGap);
  if (kind === 'slash') { const n = Math.max(1, Math.round(Math.max(0, w - a * 2) / p0) + 1); return a * 2 + (n - 1) * p1; }
  return Math.max(1, Math.round(w / p0)) * p1;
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
/** 線條類（直線、波浪、閃電、刺繡、斜線）外描邊的單邊寬度：照「線本身的粗細」算，
    同樣的描邊數值在不同長度的線上看起來一樣粗（創意拼圖、跨頁拼圖同一條式子） */
export const lineOutlineW = (strokeW: number | undefined, lw: number) => Math.min(8, Math.max(0, strokeW || 0)) / 6 * lw;
/** 線條類的外描邊：形狀跟線條本身一致 —— 轉角用本體同一種接法與尖角上限（閃電的折角不會變圓），
    線頭跟本體一樣是平頭，再沿線頭方向補一段跟描邊一樣寬的平整外框。畫在本體底下。 */
export const strokeLineOutline = (ctx: CanvasRenderingContext2D, path: Path2D, d: string, kind: string, w: number, h: number,
  lw: number, sw: number, color: string) => {
  if (!(sw > 0)) return;
  ctx.save();
  ctx.setLineDash([]);
  ctx.lineJoin = kind === 'line' ? 'round' : 'miter';
  ctx.miterLimit = shapeMiterLimit(w, h);
  ctx.lineCap = 'butt';
  ctx.strokeStyle = color; ctx.lineWidth = lw + sw * 2;
  ctx.stroke(path);
  const half = lw / 2 + sw;
  ctx.fillStyle = color;
  for (const e of lineEndsOf(d)) {
    const nx = -e.ty, ny = e.tx;
    ctx.beginPath();
    ctx.moveTo(e.x + nx * half, e.y + ny * half);
    ctx.lineTo(e.x + nx * half + e.tx * sw, e.y + ny * half + e.ty * sw);
    ctx.lineTo(e.x - nx * half + e.tx * sw, e.y - ny * half + e.ty * sw);
    ctx.lineTo(e.x - nx * half, e.y - ny * half);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
};
/** 線條類貼圖的發光上限：原本的 40%（滑桿照樣 0～100）。創意拼圖、跨頁拼圖共用 */
export const LINE_GLOW_CAP = 0.2;   // 線條發光最大值（再減半）
/** 網格類貼圖的發光上限：原本的 10%（滑桿照樣 0～100，能調得更細） */
export const GRID_GLOW_CAP = 0.1;
/** 線條類的粗細：滑桿 0～100 對到原本的 10～100（lineW 1～10） */
export const lineWFromUi = (v: number) => (10 + Math.max(0, Math.min(100, v)) * 0.9) / 10;
export const lineWToUi = (w: number) => Math.max(0, Math.min(100, Math.round((w * 10 - 10) / 0.9)));
export const SHAPE_BASE_LINEW = (kind: string) =>
  WAVE_LIKE_KINDS.has(kind) ? 2.5 : (kind === 'line' ? 4 : 6);
/** 新增圖形的粗細。線條類停在滑桿的 5 的倍數上（直線 35、波浪與刺繡 15），兩個工具一樣 */
export const SHAPE_DEFAULT_LINEW = (kind: string) =>
  SPECIAL_LINE_KINDS.has(kind) ? lineWFromUi(Math.round(lineWToUi(SHAPE_BASE_LINEW(kind)) / 5) * 5) : SHAPE_BASE_LINEW(kind);
/** 生成時佔頁面短邊的比例。線條保持原本的長度，其餘一律減半。 */
export const SHAPE_DEFAULT_RATIO = (kind: string) =>
  // 樂譜：細節很多，新增時要大一點才看得清楚（短邊的 60%）
  isScoreKind(kind) ? 0.6 : isFancyKind(kind) ? 0.45 : WAVE_LIKE_KINDS.has(kind) ? 0.576 : (kind === 'line' ? 0.24 : 0.15);
/** 雙色方形的外層略深，白色內圖案在新增後與小按鈕上都能一眼辨認。 */
export const shapeDefaultColorFor = (kind: string) =>
  // 拍立得：相紙預設白色（畫出來會是微微偏暖的相紙白）
  kind === 'frame-polaroid' ? '#FFFFFF' : DUAL_COLOR_SHAPE_KINDS.has(kind) ? '#C4D1C6' : SHAPE_DEFAULT_COLOR;

/** 四邊擠壓白名單：實心前 11 顆、邊框前 16 顆。 */
export const STRETCH_SOLID_KINDS = new Set([
  'circle', 'square', 'rounded', 'triangle', 'diamond', 'diamond-n',
  'pentagon', 'hexagon', 'star', 'star-rounded', 'heart', 'heart-classic', 'heart-icon', 'hexstar',
  'square-star-dual', 'square-heart-dual', 'square-star-cutout', 'square-heart-cutout',
  'circle-star-dual', 'circle-heart-dual', 'circle-star-cutout', 'circle-heart-cutout',
  ...Object.keys(PUZZLE_PIECES), ...BUBBLE_KINDS, ...SCORE_KINDS, ...FANCY_KINDS,
  'heart-double', 'star-double', 'arrow', 'arrow-double', 'sparkle4', 'spinner',
  'blur-star', 'blur-star-rounded', 'blur-heart', 'blur-circle', 'blur-cross-star', 'blur-square', 'blur-sparkle4',
]);
export const STRETCH_OUTLINE_KINDS = new Set([
  'circle', 'square', 'rounded', 'triangle', 'diamond', 'diamond-n',
  'pentagon', 'hexagon', 'star', 'star8', 'heart', 'heart-classic', 'heart-icon', 'hexstar', 'ellipse', 'arrow', 'arrow-double', 'sparkle4',
  'track-select', 'track-select8', 'track-cross',
]);
export const shapeSupportsStretch = (shape: string | undefined, filled: boolean | undefined, holeType?: string) => {
  if(isBackdropMask(shape))return true;
  // 拍立得：卡片比例是固定的實物比例，不能被拉扁（只能等比縮放）
  if (shape === 'frame-polaroid') return false;
  if (isFrameShape(shape)) return true;
  if (!shape || shape === 'line') return false;
  if (WAVE_LIKE_KINDS.has(shape) || GRID_SHAPE_KINDS.has(shape)) return true;
  if (shape === 'hole') return holeCanStretch(holeType, filled);
  return filled ? STRETCH_SOLID_KINDS.has(shape) : STRETCH_OUTLINE_KINDS.has(shape);
};
/** 邊框類的發光上限是實心的六成；滑桿看起來一樣是 0～100 */
export const OUTLINE_GLOW_SCALE = 0.6;
export const shapeGlowToUi = (g: number | boolean | undefined, outline: boolean) =>
  outline ? Math.min(100, Math.round(glowAmount(g) * 100 / (3 * OUTLINE_GLOW_SCALE))) : glowToUi(g);
export const shapeGlowFromUi = (v: number, outline: boolean) => outline ? Math.max(0, Math.min(100, v)) * 3 * OUTLINE_GLOW_SCALE : glowFromUi(v);
/** 邊框類的紋理沒有條紋（懸空在框裡面，見 paintTextureInsideOutline） */
export const shapeTexOptions = (kind?: string, filled?: boolean) =>
  // 拍立得：沒有條紋（相紙上只給點點、星星、愛心、格紋）
  kind === 'frame-polaroid' ? TEX_OPTIONS.filter(([id]) => id !== 'stripe') :
  kind === 'frame-speed' || kind === 'frame-scatter' || kind === 'frame-scatter-tb' ? [] : isOutlineShape(kind, filled) ? TEX_OPTIONS.filter(([id]) => id !== 'stripe' && id !== 'gingham') : TEX_OPTIONS;
/** 不給調紋理的圖形（圖形選單上的 id，例如 'star-f'、'hole-love'）。排序工具的「紋理」頁可以挑，複製給 Claude 改這裡 */
export const NO_TEXTURE_SHAPE_IDS: string[] = ['spinner-f', 'hole-seagrass', 'burst-dash-f', 'hole-burst', 'hole-snow'];
export const texKey = (kind?: string, filled?: boolean, hole?: string) =>
  `${kind || ''}|${filled === false ? 0 : 1}|${kind === 'hole' ? hole || '' : ''}`;
/** 這個圖形是不是被設成「不給調紋理」 */
/** 描邊上限：花式排列只有一般的 15%（滑桿一樣顯示 0～100） */
export const PATTERN_NONE = { type: 'none', color: '#A8DDE6', size: 50, gap: 20 };
export const strokeCapOf = (kind?: string) => isFancyKind(kind || '') ? 1.2 : 8;
/** 面板上會不會出現「紋理」那一格（不算 NO_TEXTURE_SHAPE_IDS）—— 跟兩個工具的圖形面板同一組條件 */
export const shapeTexAvailable = (kind?: string, filled?: boolean, hole?: string) =>
  !SPECIAL_LINE_KINDS.has(kind || '') && !GRID_SHAPE_KINDS.has(kind || '') && !isBlurShape(kind) && !isFancyKind(kind)
  && !(kind === 'hole' && String(hole || '').startsWith('sb-')) && !isBackdropMask(kind || '')
  && shapeTexOptions(kind, filled === false ? false : !!filled).length > 0;
/** 選中框（四角實心小方塊）不給虛線 */
export const shapeHasNoDash = (kind?: string) => kind === 'track-select' || kind === 'track-select8';
/** 「箭身長度」滑桿。跟四邊擠壓是分開的兩件事：
    滑桿量的是「沒被擠壓過」的那支箭（bw,bh＝textureBase）——箭身長度＝原始高度的百分之幾。
    四邊擠壓只改現在的框（w,h），整支箭一起拉長拉扁，滑桿的數字不會跟著變；
    拉滑桿只改原始箭身，擠壓的比例原封不動。 */
export const arrowGeom = (kind: string | undefined, w: number, h: number, bw: number, bh: number) => {
  const n = kind === 'arrow-double' ? 2 : 1, kx = w / Math.max(1e-6, bw);
  const hl0 = Math.min(bh * 0.5, bw * (n === 2 ? 0.5 : 1));
  return { n, kx, hl0, head: hl0 * kx };
};
export const arrowShaftUi = (w: number, h: number, kind?: string, bw = w, bh = h) => {
  const g = arrowGeom(kind, w, h, bw, bh);
  return Math.max(0, Math.round((bw - g.n * g.hl0) / Math.max(1e-6, bh) * 100));
};
/** 拉滑桿：原始箭頭不變、只改原始箭身，再套回同一個擠壓比例 → 回傳新的寬度與新的原始寬度 */
export const arrowResize = (w: number, h: number, shaftUi: number, kind?: string, bw = w, bh = h) => {
  const g = arrowGeom(kind, w, h, bw, bh);
  const hl0 = bh * 0.5;
  const nb = Math.max(bh * 0.05, g.n * hl0 + Math.max(0, shaftUi) / 100 * bh);
  return { w: nb * g.kx, baseW: nb };
};

/** 「新增圖形」清單。rot 是按鈕與圖形都要轉的角度，ratio 是高度佔寬度的比例 */
export type ShapeItem = { id: string; kind: string; filled: boolean; rot?: number; ratio?: number; glyphRatio?: number; glyphGap?: number };
/** 「新增圖形」選單的五個區塊。創意拼圖與跨頁拼圖都用這一個，順序寫在 utils/pickerOrder.ts。 */
/** 新分類「邊框」：霧白邊框（亮角那種霧，但四個邊也有） */
export const shapePickerSections = () => {
  const A = ADD_SHAPE_ITEMS, plain = (i: ShapeItem) => !GRID_SHAPE_KINDS.has(i.kind) && !SPECIAL_LINE_KINDS.has(i.kind);
  const pools: Record<ShapeSection, any[]> = {
    solid: [...A.filter(i => i.filled && plain(i)), HOLE_ITEM_CROSS, ...HOLE_ITEMS_EXTRA],
    outline: [...A.filter(i => !i.filled && plain(i)), HOLE_ITEM_CROSS_O],
    // 新的五種邊框先放在排序工具的「邊框」頁試，App 裡先只有霧白邊框
    frame: FRAME_ITEMS.filter(i => ['mist-frame', 'mist-frame-tb', 'frame-speed', 'frame-scatter', 'frame-scatter-tb', 'frame-polaroid'].includes(i.kind)) as ShapeItem[],
    burst: [...STAR_BURST_ITEMS],
    line: A.filter(i => SPECIAL_LINE_KINDS.has(i.kind)),
    grid: A.filter(i => GRID_SHAPE_KINDS.has(i.kind)),
    mask: [...MASK_SHAPE_ITEMS],
    puzzle: PUZZLE_ITEMS,
    bubble: BUBBLE_ITEMS,
    score: SCORE_ITEMS,
    fancy: FANCY_ITEMS,
  };
  return SHAPE_SECTIONS.map(([key, label]) => [label, orderBy(pools[key], SHAPE_ORDER[key])] as const);
};
/** 「拼圖」分類（只有實心、可換顏色），形狀在 utils/puzzleShapes.ts */
export const PUZZLE_ITEMS: ShapeItem[] = Object.keys(PUZZLE_PIECES).map(k => ({ id: `${k}-f`, kind: k, filled: true, ratio: puzzleRatio(k) }));
/** 「對話框」分類：六個實心、六個空心（同樣的形狀，空心只畫外輪廓；都只能調顏色、發光），形狀在 utils/bubbleShapes.ts */
export const BUBBLE_ITEMS: ShapeItem[] = [
  ...BUBBLE_KINDS.map(k => ({ id: `${k}-f`, kind: k, filled: true, ratio: bubbleRatio(k) })),
  ...BUBBLE_KINDS.map(k => ({ id: `${k}-o`, kind: k, filled: false, ratio: bubbleRatio(k) })),
];
/** 「樂譜」分類（只有實心、可換顏色），形狀在 utils/scoreShapes.ts */
export const SCORE_ITEMS: ShapeItem[] = SCORE_KINDS.map(k => ({ id: `${k}-f`, kind: k, filled: true, ratio: scoreRatio(k) }));
/** 「花式排列」分類（很多個小星星排成一個整體，只有實心、可換顏色），排法在 utils/fancyShapes.ts */
export const FANCY_ITEMS: ShapeItem[] = FANCY_KINDS.map(k => ({ id: `${k}-f`, kind: k, filled: true, ratio: fancyRatio(k) }));
export const ADD_SHAPE_ITEMS: ShapeItem[] = [
  // 實心
  { id: 'circle-f', kind: 'circle', filled: true },
  { id: 'square-f', kind: 'square', filled: true },
  { id: 'rounded-f', kind: 'rounded', filled: true },
  { id: 'triangle-f', kind: 'triangle', filled: true },
  { id: 'diamond-f', kind: 'diamond', filled: true },
  { id: 'diamond-n-f', kind: 'diamond-n', filled: true },
  { id: 'pentagon-f', kind: 'pentagon', filled: true },
  { id: 'hexagon-f', kind: 'hexagon', filled: true },
  { id: 'star-f', kind: 'star', filled: true },
  { id: 'star-rounded-f', kind: 'star-rounded', filled: true },
  { id: 'star-double-f', kind: 'star-double', filled: true },
  { id: 'heart-f', kind: 'heart', filled: true, ratio: 0.93 },
  { id: 'hexstar-f', kind: 'hexstar', filled: true },
  { id: 'arrow-f', kind: 'arrow', filled: true },
  { id: 'arrow-double-f', kind: 'arrow-double', filled: true, ratio: 0.5 },
  { id: 'burst-dash-f', kind: 'burst-dash', filled: true },
  { id: 'spinner-f', kind: 'spinner', filled: true },
  { id: 'sparkle4-f', kind: 'sparkle4', filled: true },
  // 整顆高斯模糊的版本（不是羽化：羽化會把邊緣往內吃，圖形看起來變小）
  { id: 'blur-star-f', kind: 'blur-star', filled: true },
  { id: 'blur-star-rounded-f', kind: 'blur-star-rounded', filled: true },
  { id: 'blur-heart-f', kind: 'blur-heart', filled: true, ratio: 0.93 },
  { id: 'blur-circle-f', kind: 'blur-circle', filled: true },
  { id: 'blur-cross-star-f', kind: 'blur-cross-star', filled: true },
  // 模糊方形不再出現在清單（舊作品照常顯示）；換成模糊的弧形四角星
  { id: 'blur-sparkle4-f', kind: 'blur-sparkle4', filled: true },
  /* 最後一排複合實心圖形。前兩顆是雙色實心、接著兩顆挖空，最後兩顆
     是原本愛心／星星外面再加一圈同形細線。 */
  { id: 'square-star-dual-f', kind: 'square-star-dual', filled: true },
  { id: 'square-heart-dual-f', kind: 'square-heart-dual', filled: true },
  { id: 'square-star-cutout-f', kind: 'square-star-cutout', filled: true },
  { id: 'square-heart-cutout-f', kind: 'square-heart-cutout', filled: true },
  // 同上四顆，外框換成圓形
  { id: 'circle-star-dual-f', kind: 'circle-star-dual', filled: true },
  { id: 'circle-heart-dual-f', kind: 'circle-heart-dual', filled: true },
  { id: 'circle-star-cutout-f', kind: 'circle-star-cutout', filled: true },
  { id: 'circle-heart-cutout-f', kind: 'circle-heart-cutout', filled: true },
  // 細框
  { id: 'circle-o', kind: 'circle', filled: false },
  { id: 'square-o', kind: 'square', filled: false },
  { id: 'rounded-o', kind: 'rounded', filled: false },
  { id: 'triangle-o', kind: 'triangle', filled: false },
  { id: 'diamond-o', kind: 'diamond', filled: false },
  { id: 'pentagon-o', kind: 'pentagon', filled: false },
  { id: 'star-o', kind: 'star', filled: false },
  { id: 'star8-o', kind: 'star8', filled: false },
  { id: 'heart-o', kind: 'heart', filled: false, ratio: 0.93 },
  { id: 'hexstar-o', kind: 'hexstar', filled: false },
  { id: 'diamond-n-o', kind: 'diamond-n', filled: false },
  { id: 'arrow-o', kind: 'arrow', filled: false },
  { id: 'arrow-double-o', kind: 'arrow-double', filled: false, ratio: 0.5 },
  { id: 'sparkle4-o', kind: 'sparkle4', filled: false },
  // 藝術效果「視覺追蹤」的選中框與交叉框（星形橢圓、雲朵已從清單拿掉；舊作品照樣畫得出來）
  { id: 'track-select-o', kind: 'track-select', filled: false },
  { id: 'track-select8-o', kind: 'track-select8', filled: false },
  { id: 'track-cross-o', kind: 'track-cross', filled: false },
  // 線條
  { id: 'line-h', kind: 'line', filled: false, rot: 0, ratio: 0.08 },
  // 刺繡類（實心）：一新增就是橫的，長度約 8 顆
  { id: 'line-stitch-plus', kind: 'stitch-plus', filled: false, rot: 0, ratio: 0.1417, glyphRatio: 0.206 },
  { id: 'line-stitch-x', kind: 'stitch-x', filled: false, rot: 0, ratio: 0.1417, glyphRatio: 0.247 },
  { id: 'line-slash', kind: 'slash', filled: false, rot: 0, ratio: 0.1417, glyphRatio: 0.222, glyphGap: 64 },
  // 線條一律橫的生成（跟第一條一樣）
  { id: 'line-wave', kind: 'wave', filled: false, rot: 0, ratio: 0.1417, glyphRatio: 0.17 },
  { id: 'line-lightning-wave', kind: 'lightning-wave', filled: false, rot: 0, ratio: 0.1417, glyphRatio: 0.17 },
  // 網格：線／點的尺寸固定；改變外框只會增減重複單位
  { id: 'grid-horizontal', kind: 'grid-h', filled: false },
  { id: 'grid-cross', kind: 'grid-cross', filled: false },
  { id: 'grid-frame', kind: 'grid-frame', filled: false },
  { id: 'grid-dots-staggered', kind: 'grid-dots-staggered', filled: true },
  { id: 'grid-dots', kind: 'grid-dots', filled: true },
  { id: 'grid-dots-fade', kind: 'grid-dots-fade', filled: true },
  { id: 'grid-dots-fade-diagonal', kind: 'grid-dots-fade-diagonal', filled: true },
  { id: 'grid-diagonal', kind: 'grid-diag', filled: false },
  { id: 'grid-diag-cross', kind: 'grid-diag-cross', filled: false },
  { id: 'grid-plus', kind: 'grid-plus', filled: false },
  { id: 'grid-orbits', kind: 'grid-orbits', filled: false },
  { id: 'grid-chevron', kind: 'grid-chevron', filled: false },
];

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

/**
 * 「新增圖形」按鈕上的小圖。
 *
 * 刻意不用圖示字型：專案裡的 Material Symbols 是**子集**（只打包了有用到的字），
 * pentagon、hexagon、favorite、horizontal_rule 這幾個根本不在裡面 ——
 * 用了就會直接把英文字印在按鈕上，還會撐爆格子蓋到隔壁那顆。
 * 改成用 shapePathD 自己畫：按鈕上看到的形狀、實心／細框、角度，
 * 就是按下去之後真的會加進畫面的那一個，一模一樣。
 *
 * 畫法：先照外框畫一次，再用 SHAPE_FIT 把「真正有畫到的那一塊」
 * 縮放並平移到 24×24 的正中央 —— 所以每一顆按鈕的圖案都在正中心。
 */
/** 散落圖形邊框：多選要散在四周的圖形（至少留一種） */
export const SCATTER_SECTION_LABELS: string[] = ['實心', '空心', '星芒'];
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
export function prepareSprite(cat: string): Promise<void> {
  let p = spriteWait.get(cat);
  if (!p) {
    const im = new Image();
    im.src = `${import.meta.env.BASE_URL}font-previews/${cat}.png`;
    p = (im.decode ? im.decode() : new Promise<void>((res, rej) => { im.onload = () => res(); im.onerror = rej; }))
      .then(() => { spriteReady.add(cat); }, () => { spriteWait.delete(cat); });   // 壞圖不標成就緒，下次打開再試
    spriteWait.set(cat, p);
  }
  return p;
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
  return Math.max(.18, Math.min(1, w * V / 92, h * V / 60)) / V;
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
export type ImageAdjustPanelProps = {
  img: any;
  set: (patch: any) => void;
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

/* 這張圖是去背圖嗎（有透明像素）。圖還沒解碼就先當不是，解好後重畫一次。 */
/* 這張是不是去背圖：true／false＝確定，null＝還不知道（圖還沒解碼）。
   先查快取、再試著同步判斷（畫面上已經在用的圖通常已經解碼好），都不行才等載入。
   「還不知道」時面板先畫空白，不能先畫一般面板 —— 那就是「先閃出濾鏡頁」。 */
export const alphaBySrc = new Map<string, boolean>();
export const alphaNow = (src: string): boolean | null => {
  const known = alphaBySrc.get(src);
  if (known !== undefined) return known;
  const im = new Image(); im.src = src;
  if (im.complete && im.naturalWidth) { const v = sourceHasAlpha(im); alphaBySrc.set(src, v); return v; }
  return null;
};

export interface AlignmentGuideline {
  type: 'vertical' | 'horizontal';
  coord: number;
  /** 橫線只畫在這一頁的左右範圍內（內容座標）。沒填就畫滿整排（舊行為）。 */
  x0?: number;
  x1?: number;
}

/* ── 圖片的外形（形狀）───────────────────────────────────────────────
 *
 * 圖片本來只有「方形＋圓角」一種外形。這一組讓它可以換成圓形、星型、愛心。
 *
 * 路徑直接借用「新增圖形」那一份（shapePathD）—— 兩邊畫出來的圓形、星星、
 * 愛心因此是同一顆，不會出現「圖形的星星跟圖片的星星長得不一樣」。
 *
 * 最要緊的一條規矩：**沒設形狀時，這幾支的行為要跟一般矩形完全一樣。**
 * 所有既有的圖片都沒有 imgShape，一律走 isImgShaped() 為 false 的那條路，
 * 也就是原本的 roundRectPath／drawImage，一個像素都不會變。
 */

/** 圖片可以選的外形。'rect' ＝ 原本的方形（還是可以再套圓角）。 */
export const IMG_SHAPES: { id: string; label: string; glyph: string }[] = [
  // glyph ＝ 按鈕上要畫哪一顆（用 shapePathD 的向量，不靠圖示字型）
  { id: 'rect', label: '方形', glyph: 'square' },
  { id: 'circle', label: '圓形', glyph: 'circle' },
  { id: 'star', label: '星型', glyph: 'star' },
  { id: 'heart', label: '愛心', glyph: 'heart' },
];

/** 圖片在形狀裡最多能放到幾倍（跟佈局的格子同一個上限） */
export const IMG_SHAPE_MAX_ZOOM = 5;

export const clampImgZoom = (z: any) =>
  Math.max(1, Math.min(IMG_SHAPE_MAX_ZOOM, Number(z) || 1));

/**
 * 圖片在形狀裡還能往各方向挪多遠（單位跟 w／h 一樣，回傳的是半徑）。
 *
 * 看得見的只有中間那個正方形，所以只要「圖片蓋得住那個正方形」就不會露出空隙：
 *   橫向可拖 = (圖片寬 × 倍率 − 正方形邊長) / 2
 * 因此橫的照片在倍率 1 時就已經可以左右拖了（寬比正方形寬），
 * 上下要拖則得先放大一點 —— 跟佈局裡調整格子內照片是同一種手感。
 */
/**
 * 兩指放大／縮小時，位移要怎麼跟著變，才會像是「以形狀的中心為基準」在縮放。
 *
 * imgShapeX／Y 存的是「佔可拖範圍的幾成」。可拖範圍會隨倍率一起變大，
 * 所以倍率一動、同樣的比例換算出來的實際位移就變了 —— 畫面上看起來就是
 * 一邊放大一邊往旁邊滑，基準點跑掉。
 *
 * 要讓形狀中心底下的那一個點固定不動，實際位移必須跟倍率成正比
 * （位移 / 圖片寬度 不變）。所以這裡先還原成實際位移、乘上倍率的變化，
 * 再換算回新的比例，最後夾回範圍內。
 */
export const zoomAboutShapeCenter = (
  w: number, h: number, z0: number, z1: number, x0: any, y0: any,
) => {
  const a = imgShapePan(w, h, z0), b = imgShapePan(w, h, z1);
  const cl = (v: number) => Math.max(-1, Math.min(1, v));
  const k = (Number(z0) || 1) > 0 ? (z1 / (Number(z0) || 1)) : 1;
  const offX = (Number(x0) || 0) * a.rx * k;
  const offY = (Number(y0) || 0) * a.ry * k;
  return {
    x: b.rx > 0.5 ? cl(offX / b.rx) : 0,
    y: b.ry > 0.5 ? cl(offY / b.ry) : 0,
  };
};

export const imgShapePan = (w: number, h: number, zoom: any) => {
  const b = imgShapeBox(w, h);
  const z = clampImgZoom(zoom);
  return { rx: Math.max(0, (w * z - b.s) / 2), ry: Math.max(0, (h * z - b.s) / 2) };
};

/**
 * 把圖片畫進外框裡。
 *
 * **預設不放大**（imgShapeZoom 沒設就是 1）—— 選了形狀之後圖片的大小、
 * 看到的範圍都跟原本一模一樣，只是被裁成那個形狀而已。要放大是使用者
 * 自己兩指捏出來的，不是我們偷偷幫他放大。
 *
 * 倍率 1、沒有位移時，這一行等同於原本的 drawImage(base, x, y, w, h)。
 */
export const drawImgBase = (
  g: CanvasRenderingContext2D, base: CanvasImageSource,
  x: number, y: number, w: number, h: number, o: any,
) => {
  if (!isImgShaped(o?.imgShape)) { g.drawImage(base, x, y, w, h); return; }
  const z = clampImgZoom(o.imgShapeZoom);
  const dw = w * z, dh = h * z;
  const { rx, ry } = imgShapePan(w, h, z);
  const cl = (v: any) => Math.max(-1, Math.min(1, Number(v) || 0));
  g.drawImage(
    base,
    x + (w - dw) / 2 + cl(o.imgShapeX) * rx,
    y + (h - dh) / 2 + cl(o.imgShapeY) * ry,
    dw, dh,
  );
};


/**
 * 產生一張遮罩（白色、alpha 就是可見度）。
 * radiusPct 是圓角，佔短邊的百分比 0~50。
 *
 * featherPct（0~100）＝ 羽化要從圖片邊緣往中心走多遠：
 *    0 ＝ 不羽化，邊緣是硬的
 *   50 ＝ 淡出帶佔短邊的四分之一（邊緣走到「邊緣與中心的正中間」）
 *  100 ＝ 淡出帶一路走到圖片中心，整張圖都在漸層裡
 * 不管調多少，最外緣一定是完全透明、帶子的內側一定是完全不透明。
 */
export const makeShapeMask = (
  w: number, h: number, radiusPct: number, featherPct: number,
  /** 圖片的外形。沒給就是原本的圓角矩形 */
  kind?: string,
  /** 一律在原尺寸上算模糊（比對用） */
  exact = false,
  /* 畫進這張（呼叫端馬上就用掉、不留著的時候傳）。拖羽化滑桿每一格都要一張新遮罩：
     每次開新畫布，iOS 回收畫布記憶體又很慢，連續拖一陣子分頁就被系統砍掉重開。 */
  into?: HTMLCanvasElement,
) => {
  const c = into || document.createElement('canvas');
  c.width = Math.max(4, Math.round(w));
  c.height = Math.max(4, Math.round(h));
  const g = c.getContext('2d', { willReadFrequently: featherPct > 0 })!;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  g.clearRect(0, 0, c.width, c.height);
  const fp = Math.max(0, Math.min(100, featherPct));
  const rp = Math.max(0, Math.min(50, radiusPct));
  /* 淡出帶要多寬。
     以「短邊的一半」當滿分：fp = 100 時帶寬就是短邊的一半，
     也就是從邊緣一路淡到圖片中心。

     模糊是三次盒狀模糊：半徑 r 疊三次會把一條硬邊抹開到 ±3r，
     所以帶寬 = 2 × 3r；形狀再往內縮 3r，最外緣才會剛好收斂到 0。
     反推就是 r = 帶寬 / 6。 */
  const w0 = c.width, h0 = c.height;
  const half = Math.min(c.width, c.height) / 2;
  /* 滑桿的數字＝「淡出帶從邊緣往內走多少」，直接對應、不加任何曲線：
       10  → 走到「邊緣到中心」的 10%
       50  → 走一半
       100 → 一路走到中心
     這樣滑桿上看到的數字就是實際的效果，調起來心裡有底。 */
  const bandW = (fp / 100) * half;
  const r = fp > 0 ? Math.max(1, Math.round(bandW / 6)) : 0;
  // 讓出 3r（+1 是因為離散的盒狀模糊在邊界還會留一點點）
  const inset = r > 0 ? r * 3 + 1 : 0;
  g.fillStyle = '#fff';
  const R = Math.max(0, cornerR(rp, c.width, c.height) - inset);
  /* 羽化帶寬一點的時候，模糊在縮小 d 倍的那一張上算，而且**直接把那張小的交回去**，
     由呼叫端畫上去時讓 GPU 一次放大（呼叫端本來就是照目標尺寸 drawImage）。
     不在 CPU 上把小張用高品質平滑放大回原尺寸 —— iPhone 上那一步本身就要幾十毫秒，
     羽化越大越常走這條，就是「接近 100 特別卡」。
     縮小後的半徑通常不是整數，用小數半徑的盒狀模糊（tripleBoxKernel），模糊寬度連續；
     再扣掉「縮小時的平均」與「放大時的雙線性內插」本身帶來的那一點點模糊
     （變異數各 d²/12、d²/6），整體跟原尺寸算的同一個寬度。 */
  let d = 1;
  if (!exact && r >= 6) d = Math.max(1, Math.floor(r / 3));
  if (d > 1) {
    const sw = Math.max(4, Math.ceil(c.width / d)), sh = Math.max(4, Math.ceil(c.height / d));
    const kx = sw / c.width, ky = sh / c.height, dd = 1 / Math.min(kx, ky);
    // 原尺寸的三次盒狀模糊變異數 = r(r+1)；減去縮放本身的 d²/4，再換回縮小後的半徑 ρ（ρ(ρ+1)=σ²/d²）
    const target = Math.max(1, r * (r + 1) - dd * dd / 4) / (dd * dd);
    const rho = (-1 + Math.sqrt(1 + 4 * target)) / 2;
    c.width = sw; c.height = sh;
    const sg = c.getContext('2d', { willReadFrequently: true })!;
    sg.setTransform(kx, 0, 0, ky, 0, 0);
    sg.fillStyle = '#fff';
    withImgOutline(
      sg, inset, inset, w0 - inset * 2, h0 - inset * 2, kind, R, R,
      p => { p ? sg.fill(p) : sg.fill(); },
    );
    sg.setTransform(1, 0, 0, 1, 0, 0);
    const px = sg.getImageData(0, 0, sw, sh);
    featherBlurPixels(px, sw, sh, rho);
    sg.putImageData(px, 0, 0);
    return c;
  }
  withImgOutline(
    g, inset, inset, c.width - inset * 2, c.height - inset * 2, kind, R, R,
    p => { p ? g.fill(p) : g.fill(); },
  );

  if (r >= 1) {
    const px = g.getImageData(0, 0, c.width, c.height);
    featherBlurPixels(px, c.width, c.height, r);
    g.putImageData(px, 0, 0);
  }
  return c;
};

/** 新增文字時的預設內容；點進去打字會自動清掉，沒打東西再放回來 */
export const TEXT_PLACEHOLDER = '輸入文字';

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

/**
 * 預覽用的遮罩。只依「長寬比 + 圓角 + 羽化」快取，縮放圖片時不用重算；
 * 遮罩本來就是平滑的，拉伸貼上看不出差別。
 */
export const maskCanvasCache = new Map<string, HTMLCanvasElement>();
export const previewMask = (aspect: number, radiusPct: number, featherPct: number, kind?: string) => {
  const key = `${aspect.toFixed(2)}|${radiusPct}|${featherPct}|${kind || ''}`;
  const hit = maskCanvasCache.get(key);
  if (hit) return hit;
  /* 有羽化的遮罩用比較小的邊長。
     這一張的成本幾乎全在「模糊」那一步，而模糊是隨面積成長的 ——
     實測 400×267 要 13.6 毫秒、240×160 只要 4.2 毫秒（PNG 編碼本身
     只有 0.6 毫秒，因為這張圖就是一片平滑的漸層、壓完才 4KB）。
     拖羽化滑桿時每換一個數字就要做一次，那 13.6 毫秒正是「很卡」。
     羽化本來就是一片平滑的過渡，放大貼上看不出任何差別；
     沒有羽化的（純外形／圓角）邊緣是硬的，維持 400 不動。
     匯出走的是另一條全解析度的路（makeShapeMask），成品一個像素都沒變。 */
  const MAX = featherPct > 0 ? 240 : 400;
  const w = aspect >= 1 ? MAX : Math.max(16, Math.round(MAX * aspect));
  const h = aspect >= 1 ? Math.max(16, Math.round(MAX / aspect)) : MAX;
  const c = makeShapeMask(w, h, radiusPct, featherPct, kind);
  if (maskCanvasCache.size > 60) maskCanvasCache.clear();
  maskCanvasCache.set(key, c);
  return c;
};

/**
 * 一個圖層「看得到的那一塊形狀」，換成 CSS 講得出來的東西。
 *
 * 單純圓角 → border-radius。值就是 cornerR（(比例/100)×短邊），跟匯出一模一樣，
 *   而且合成器直接畫，**不用解碼任何圖** —— 拖圓角滑桿因此不會閃。
 * 羽化或非矩形的外形 → 遮罩圖，來源是跟匯出同一支 makeShapeMask。
 *
 * 影片圖層與「拖曳互換時那層變暗」用的是這同一支，所以暗下去的形狀
 * 一定跟圖層現在的形狀一致。
 */
export const maskUrlCache = new Map<string, string>();

/** 做一張遮罩網址（失敗就回空字串，呼叫端會當成「這一格先不套遮罩」） */
export const buildMaskUrl = (ar: number, radiusPct: number, featherPct: number, kind?: string): string => {
  const key = `${ar.toFixed(2)}|${radiusPct}|${featherPct}|${kind || ''}`;
  const hit = maskUrlCache.get(key);
  if (hit !== undefined) return hit;
  let url = '';
  try { url = previewMask(ar, radiusPct, featherPct, kind).toDataURL('image/png'); }
  catch { url = ''; }
  if (maskUrlCache.size > 80) maskUrlCache.clear();
  maskUrlCache.set(key, url);
  return url;
};

/* 預熱：把「現在這個羽化值的左右各兩格」在空檔時先做好。
   一次只做一張，而且是在 requestIdleCallback 裡做 —— 有別的事要忙就讓開，
   絕對不會跟畫面搶時間。 */
export const maskWarmQueue: [number, number, number, string | undefined][] = [];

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

/** 卡片縮圖做好了：大張的來源（原圖）就不必留在快取裡了。卡片才幾十個點寬，每張照片的原圖
    為了做卡片一直解開著（一張 1200 萬像素約 48MB），編輯幾張照片之後就把記憶體吃光。
    還有人在用的那個元素不受影響（只是這裡不再替它留著） */
/* 12/8 深夜：拿出快取的大圖還解開著（要等回收，網頁程序不一定會回收；實機回主頁後還留 47MB）→ 記下來，離開工具時一定放掉 */
export const droppedPreviewImgs = new Set<HTMLImageElement>();
export const madePreviewImgs = new Set<WeakRef<HTMLImageElement>>();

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

/**
 * 圖形上「點點」的網格參數。預覽（SVG pattern）與匯出（canvas）吃同一支，
 * 兩邊才不可能對不起來；創意拼圖那邊也是同一組式子。
 *   dsz  = (5 + 大小/100 × 15) × 單位
 *   dgap = (40 + 間距) × 單位          單位 = 長邊 / 600
 * 網格是交錯的三角格：偶數列不位移、奇數列往右半格，列距 = 間距 × √3/2。
 */
export const shapeDotGrid = (w: number, h: number, l: {
  shapeDotSize?: number; shapeDotGap?: number; shapeDotColor?: string;
}) => {
  const unit = Math.max(w, h) / 600;
  const dsz = (5 + ((l.shapeDotSize ?? 50) / 100) * 15) * unit;
  const dgap = (40 + (l.shapeDotGap ?? 20)) * unit;
  return { r: dsz / 2, dx: dgap, dy: dgap * Math.sqrt(3) / 2, color: l.shapeDotColor || SHAPE_TEX_COLOR };
};

/** 匯出時把點點畫上去（原點在圖形中心）。呼叫端負責先剪裁在圖形裡面。 */
export const drawShapeDotsCanvas = (
  c: CanvasRenderingContext2D, w: number, h: number, l: any,
) => {
  const { r, dx, dy, color } = shapeDotGrid(w, h, l);
  c.fillStyle = color;
  const rx = Math.ceil(w / dx) + 2, ry = Math.ceil(h / dy) + 2;
  for (let j = -ry; j <= ry; j++) {
    const shiftX = Math.abs(j) % 2 === 1 ? dx / 2 : 0;
    for (let i = -rx; i <= rx; i++) {
      c.beginPath();
      c.arc(i * dx + shiftX, j * dy, r, 0, Math.PI * 2);
      c.fill();
    }
  }
};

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


/* ── 圖形當圖案用（排序工具裡「加到圖案」選的那幾個） ───────────────────
   雙層星星與幾個模糊圖形沒辦法用一條路徑表示（一個有兩圈、一個是糊的），
   所以照圖形自己的畫法畫成一張「只有透明度」的圖，交給圖案現成的圖片圖案那一套
   （挖空、實心、發光、點選範圍全部都是同一條路）。第一次用到才畫，畫好就留著。 */
export const SHAPE_PATTERNS: Record<string, string> = {
  'p-blur-star': 'blur-star', 'p-blur-star-rounded': 'blur-star-rounded',
  'p-blur-cross-star': 'blur-cross-star', 'p-blur-sparkle4': 'blur-sparkle4', 'p-blur-heart': 'blur-heart',
};
export const shapePatternUrl = (kind: string) => {
  const S = 1024, blur = isBlurShape(kind), pad = blur ? Math.round(S * 0.12) : 4, body = S - pad * 2;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.translate(pad, pad);
  drawFeatheredShapeBody(g, kind, body, body, blurLookValue(kind), '#000000');
  // 裁到看得見的那一塊（圖片圖案的大小與點選範圍都以圖的外框為準）
  const d = g.getImageData(0, 0, S, S).data;
  let x0 = S, y0 = S, x1 = -1, y1 = -1;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (d[(y * S + x) * 4 + 3] > 6) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return c.toDataURL();
  const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
  o.getContext('2d')!.drawImage(c, -x0, -y0);
  return o.toDataURL();
};
/** 從圖形借來的圖案，按鈕上用那個圖形自己的小圖（跟圖形選單一模一樣） */
/* 從圖形借來的圖案在按鈕上的大小（傳給 ShapeGlyph 的 size）。
   模糊的那幾個有一圈淡淡的光暈，看得見的本體比較小，要給大一點才跟旁邊一樣大。 */
export const SHAPE_PATTERN_ICON_SIZE: Record<string, number> = {
  'star-rounded': 20, 'p-star-double': 18.5, 'p-blur-star': 19.5, 'p-blur-star-rounded': 20,
  'p-blur-cross-star': 22.5, 'p-blur-sparkle4': 25, 'p-blur-heart': 14.5,
};
export const shapePatternIconItem = (s: string): ShapeItem | null =>
  s === 'star-rounded' ? { id: 'pat-star-rounded', kind: 'star-rounded', filled: true }
  // 雙層星星圖案已經改成向量，按鈕小圖照舊用「雙層星星」圖形自己的那一顆
  : s === 'p-star-double' ? { id: 'pat-p-star-double', kind: 'star-double', filled: true }
  : SHAPE_PATTERNS[s] ? { id: 'pat-' + s, kind: SHAPE_PATTERNS[s], filled: true } : null;

/* ── 用路徑畫的圖案（圓、方、愛心、星星…）的按鈕小圖 ──────────────────
   不用圖示庫的「空心外框」圖示，那跟真正灑出來的實心圖案長得不一樣。
   改成直接拿畫圖案的那一支（fillShapePath）畫一次，縮到按鈕大小 ——
   按鈕上看到的就是畫面上會出現的樣子。顏色一樣跟著按鈕走（currentColor）。 */
export const PATH_PATTERN_ICONS = new Set(['circle', 'square', 'heart', 'star', 'star-rounded', 'sparkle4', 'cross-star', 'hexstar', 'burst-dash', 'spinner',
  'q-mark', 'anger-mark', 'excl-mark', 'p-star-o', 'p-sparkle4-o']);
/* 不畫在 canvas 上再當 CSS 遮罩貼到按鈕上 —— 有些手機遮罩沒載到，
   按鈕上就只剩一整塊方框。改成跟圖形的圖標一樣用 SVG：
   拿一個「只記錄路徑」的假畫布跑一次畫圖案的那一支（fillShapePath），
   把路徑原封不動轉成 SVG 的 path，形狀還是跟畫面上灑出來的一模一樣。 */
export type PatternIconPart = { d: string; alpha: number };
export const pathPatternIconCache = new Map<string, PatternIconPart[]>();
export const pathPatternIconParts = (s: string) => {
  const cached = pathPatternIconCache.get(s);
  if (cached) return cached;
  const parts: PatternIconPart[] = [];
  const f = (v: number) => String(Math.round(v * 1000) / 1000);
  let d = '';
  const rec = {
    globalAlpha: 1,
    beginPath() { d = ''; },
    moveTo(x: number, y: number) { d += `M${f(x)} ${f(y)}`; },
    lineTo(x: number, y: number) { d += `L${f(x)} ${f(y)}`; },
    quadraticCurveTo(a: number, b: number, x: number, y: number) { d += `Q${f(a)} ${f(b)} ${f(x)} ${f(y)}`; },
    bezierCurveTo(a: number, b: number, c: number, e: number, x: number, y: number) { d += `C${f(a)} ${f(b)} ${f(c)} ${f(e)} ${f(x)} ${f(y)}`; },
    closePath() { d += 'Z'; },
    rect(x: number, y: number, w: number, h: number) { d += `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`; },
    arc(cx: number, cy: number, r: number, a0: number, a1: number, ccw = false) {
      const pt = (a: number) => `${f(cx + r * Math.cos(a))} ${f(cy + r * Math.sin(a))}`;
      d += (d ? 'L' : 'M') + pt(a0);
      const span = ccw ? a0 - a1 : a1 - a0, sweep = ccw ? 0 : 1;
      if (span >= Math.PI * 2 - 1e-9) {
        const mid = a0 + (ccw ? -Math.PI : Math.PI);
        d += `A${f(r)} ${f(r)} 0 1 ${sweep} ${pt(mid)}A${f(r)} ${f(r)} 0 1 ${sweep} ${pt(a0)}`;
      } else {
        const sp = ((span % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        d += `A${f(r)} ${f(r)} 0 ${sp > Math.PI ? 1 : 0} ${sweep} ${pt(a1)}`;
      }
    },
    fill() { parts.push({ d, alpha: rec.globalAlpha }); },
  };
  fillShapePath(rec as unknown as CanvasRenderingContext2D, s, 0, 0, 100);
  pathPatternIconCache.set(s, parts);
  return parts;
};
/* 每顆圖標的長邊（px）。實心又飽滿的（圓、方、愛心）同樣長邊看起來會大很多，
   所以照「看起來一樣大」個別縮 —— 對齊旁邊那些符號圖標（大約 15～17px）。 */
export const PATH_PATTERN_ICON_FIT: Record<string, number> = {
  circle: 14, square: 12.5, heart: 15.5, star: 17, 'star-rounded': 17,
  sparkle4: 19.5, 'cross-star': 18, hexstar: 16.5, 'burst-dash': 18, spinner: 17,
  'p-star-o': 17, 'p-sparkle4-o': 19.5,
  'q-mark': 16, 'anger-mark': 17, 'excl-mark': 18,
};
/* 散落圖形邊框裡的每一顆：用跟「新增圖形」完全一樣的畫法（paintClassicSceneVector）先畫成小圖再貼上去，
   所以長相跟一般生成的一模一樣。尺寸取到 2^(n/4) 的格子快取，縮放時不會每一幀重畫。 */
export const spriteCache = new Map<string, FrameSprite>();
export const scatterShapeItems = (): ShapeItem[] => {
  const secs = shapePickerSections();
  return secs.filter(([label]) => ['實心', '空心', '星芒'].includes(label)).flatMap(([, items]) => items as ShapeItem[]);
};
/** 選單小圖：同一張小圖（白色）轉成 data URL，當遮罩用；一次做好之後捲動就不用重畫 SVG */
export const scatterIconCache = new Map<string, string>();

export async function markArchivedLayoutOutput(output:{id:string;done:Promise<boolean>}) {
  if (await output.done) await markLayoutProjectSaved(output.id);
}

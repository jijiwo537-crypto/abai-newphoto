/* 從 utils/layoutLogic.ts 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { FANCY_KINDS, isFancyKind, fancyRatio } from './fancyShapes';
import { SCORE_KINDS, isScoreKind, scoreRatio } from './scoreShapes';
import { BUBBLE_KINDS, bubbleRatio } from './bubbleShapes';
import { PUZZLE_PIECES, puzzleRatio } from './puzzleShapes';
import { isBlurShape, blurLookValue } from './blurShapes';
import { SHAPE_ORDER, SHAPE_SECTIONS, orderBy, type ShapeSection } from './pickerOrder';
import { MASK_SHAPE_ITEMS, isBackdropMask } from './backdropMasks';
import { SHAPE_TEX_COLOR, HOLE_ITEM_CROSS, HOLE_ITEM_CROSS_O, HOLE_ITEMS_EXTRA, STAR_BURST_ITEMS, holeCanStretch, fillShapePath } from './holeShapes';
import { STITCH_LINE_KINDS, stitchPitch } from './shapePaths';
import { isFrameShape, FRAME_ITEMS } from './frameShapes';
import { TEX_OPTIONS } from './pattern';
import { shapeMiterLimit, SPECIAL_LINE_KINDS, GRID_SHAPE_KINDS, DUAL_COLOR_SHAPE_KINDS, lineEndsOf, SHAPE_DEFAULT_COLOR, drawFeatheredShapeBody, isOutlineShape } from './gridShapePaint';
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


/**
 * 圖形的線寬。基準是「外框長邊的 1/160」，所以同一個粗細值在大圖形與
 * 小圖形上看起來一樣粗，縮放時也跟著等比例走。
 */
export const shapeLineWidth = (lineW: number | undefined, w: number, h: number) =>
  Math.max(0.4, (lineW ?? 6) * (Math.max(w, h) / 160));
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
export const scatterShapeItems = (): ShapeItem[] => {
  const secs = shapePickerSections();
  return secs.filter(([label]) => ['實心', '空心', '星芒'].includes(label)).flatMap(([, items]) => items as ShapeItem[]);
};
/** 選單小圖：同一張小圖（白色）轉成 data URL，當遮罩用；一次做好之後捲動就不用重畫 SVG */
export const scatterIconCache = new Map<string, string>();

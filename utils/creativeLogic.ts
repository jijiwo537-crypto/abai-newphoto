/* 從 components/CollageTool.tsx 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import type { CollageTemplate } from './homeTemplates';
import { selectedKinds } from './selectedAnimations';
import { isMobileDevice, MOBILE_MAX_PIXELS } from './exportLimits';
import { isBackdropMask } from './backdropMasks';
import { idleDefaults, idleSpeedToUi, idleSpeedFromUi, glintSpeedToUi, glintSpeedFromUi, glintZoomSpeedToUi, glintZoomSpeedFromUi, blinkSpeedToUi, blinkSpeedFromUi, delayToUi, delayFromUi, hasSpeedRange, rangedSpeedToUi, rangedSpeedFromUi, entrySpeedDefaultUi, SHARED_MID, toShared, fromShared, actualOnScale, floorActual, PATTERN_IDLE_DEFAULTS } from './animationDefaults';
import { GLINT_IDLE_KINDS } from './objectMotion';
import { isScatterFrame } from './frameShapes';
import { scoreCanRandom } from './scoreShapes';
import { texDotColorFor, texStripeColorFor } from './texColor';
import { isFancyMotion, fancyEntryDur, fancyMotionLists } from './fancyMotion';
import { isFancyKind } from './fancyShapes';
import { DEFAULT_COLORS, CREATIVE_MASK_COLORS } from './colorPalettes';
import { SHAPE_DEFAULT_COLOR, SPECIAL_LINE_KINDS, GRID_SHAPE_KINDS } from './gridShapePaint';
import { shapeDefaultColorFor } from './layoutShapes';
import { SYMBOL_FONT } from './fonts';
import { measureSymbolInk, measureSymbolStickerInk, measureSymbolUnitLayout, symbolBox as sharedSymbolBox } from './symbolGeometry';
import type { RequestExit } from '../types';
import { aroundK, layoutGeometry } from './collageGeometry';
import { SPEED_SLOW, SPEED_FAST, durFromSpeed, MoCfg, MO_DEFAULT } from './collageObjectPaint';
import { hslToHex } from './collagePatternPaint';
export { PREVIEW_TIER_CAP, MAX_FINAL_DIM, MAX_EXPORT_PIXELS, EXPORT_MIN_DIM, IG_GAP, IG_EDGE, MOTION_MAX_DIM, MOTION_MAX_DIM_VIDEO, MOTION_MAX_PIXELS_VIDEO, MAX_VIDEO_SECONDS, MAX_MOTION_PIXELS, MAX_PREVIEW_PIXELS, SUPERSAMPLE, ZOOM_COMP_PIXELS, previewPixelsAt } from './creativeLimits';
export { easeOutElastic, IN_KINDS, SCATTER_IN_KINDS, seqSpeedToUi, seqSpeedFromUi, SCORE_IN_KINDS, LINE_IN_KINDS, GRID_IN_KINDS, SYMBOL_IN_KINDS, glowSpeedToUi, glowSpeedFromUi, symbolBreathe2SpeedToUi, symbolBreathe2SpeedFromUi, GLOW_SPEED_DEFAULT, GLOW_IDLES, GLOW_IDLES_OBJ, DASH_ANIMS, IDLE_KINDS, GRID_IDLE_KINDS, SCATTER_IDLE_KINDS, GLINT_IDLE_KINDS_C, PATTERN_IDLE_KINDS, IMAGE_IDLE_KINDS, patternBreathAmpToUi, patternBreathAmpFromUi, patternBreathSpeedToUi, patternBreathSpeedFromUi, SYMBOL_IDLE_KINDS, TEXT_IDLE_KINDS, speedFromDur, GRID_WAVE_DEFAULT, NON_GRID_WAVE_DEFAULT, nonGridWaveSpeedToUi, nonGridWaveSpeedFromUi, type MotionTargetCtx, motionTargetCtxOf, PATTERN_MO_DEFAULT, motionPickPatch, motionDefaultUi, type SharedField, SH_KEY, sharedUi, sharedFromUi, motionSwitchPatch, startMotion, motionUi, motionFromUi, motionKindLists, moEnd } from './creativeMotion';
// 內嵌圖示的資料保持原樣，但第一次排面板時不要每次重新解析超大的 base64 CSS 遮罩。
// 這些小的固定資源網址跟著模組存一份就好
export const warmedPatternIcons=new Set<string>();

/* 按鈕仍只顯示五種比例；每顆內部各有直式／橫式兩個實際方向。
   按鈕上寫的是直式（第一次點擊）的比例，跟其他幾顆一致：9:16 第一次是直式，第二次才是橫式 16:9。 */
/* 比例按鈕與「按了變成哪個比例」在 utils/collageActions（原生拼圖畫面同一份） */
/* ── 四周包圍的「比例」 ────────────────────────────────────────────────
   跟其他排版一致：滑桿上的 1/N 指的都是「遮罩那一塊相對於圖片」。
   四周包圍的遮罩就是圖片周圍那一圈，所以 1/N ＝ 單邊的邊框寬度是圖片的 1/N。

   內部仍然只存一個 maskScale ＝「中間那張照片佔畫布的比例 k」，
   兩者的關係： k = 1 / (1 + 2b)   （b = 邊框 / 圖片）
   b = 0 就是圖片剛好滿版，所以滑桿要比其他排版多一段尾巴走到 0 —— 也就是
   AROUND_STEPS 比別人的 100 長一點。 */
export const AROUND_STEPS = 125;
/** 四周包圍的預設：邊框是圖片的 1/3 */
export const AROUND_SCALE = aroundK(1 / 3);
/** 四邊那四種排版的預設比例：遮罩佔一半（1/2） */
export const DEFAULT_MASK_SCALE = 0.5;
/** 單邊上限（Safari Mobile 安全值） */
/** 色表物件的編號（同一個 id 的色表重新載入會是新物件 → 新編號）：拿來當快取鍵 */
export const lutIds = new WeakMap<object, number>();
/** 影片物件跑效果管線時固定重複使用的那幾張離屏畫布 */
/** 預覽羽化遮罩的邊長：螢幕上的實體像素多留 25%，取 64 的倍數（放大縮小一點點不必重算） */
export const maskPxFor = (onScreenPx: number) => Math.ceil(onScreenPx * 1.25 / 64) * 64;
export type VidScratch = { geo: HTMLCanvasElement; base: HTMLCanvasElement; cv: HTMLCanvasElement; off: HTMLCanvasElement };
/** 拖整體那一層時，手停下來多久才正式重畫。測試可以拉長（__abaiGlobalSettleMs），手還按著時截圖比對「拖動中」跟「放手後」 */
export const globalSettleMs = () => Number((globalThis as any).__abaiGlobalSettleMs) || 280;
/* 照片一開始做多大（長邊，見 utils/photoTiers）。之後依實際需要（成品＋預覽放大）自動換更清楚的：
   單張當底＝成品長邊上限（12MP 的 4032 原圖不動）；多張排版的每一格與浮動物件用不到那麼大。 */
export const TIER_SINGLE_START = 4096, TIER_MULTI_START = 2048, TIER_OBJECT_START = 2048;
/**
 * 「等畫面真的畫出來、而且瀏覽器有空了再做」。
 *
 * 離開工具的那一下要做兩件重活：把整段影片讀進資料庫、收掉解碼器。
 * 它們都不急，但只要跟「切換畫面」搶同一條主執行緒，使用者感覺到的就是
 * 「按了返回，過了好久才跳出去」。requestIdleCallback 就是為這件事存在的：
 * 瀏覽器把該畫的都畫完、真的閒下來才回呼；設 timeout 當保險，
 * 不支援的瀏覽器（Safari 舊版）就退回一個夠晚的 setTimeout。
 */
export const whenIdle = (fn: () => void) => {
  const ric = (typeof window !== 'undefined' && (window as any).requestIdleCallback) as
    ((cb: () => void, o?: { timeout: number }) => number) | undefined;
  if (ric) ric(() => fn(), { timeout: 2000 });
  else setTimeout(fn, 300);
};

/** 把 id 轉成一個穩定的數字，用來打散順序（同一顆圖案永遠拿同一格，不會閃） */
/** 兩份圖案清單是不是完全一樣（id、位置、所屬側都沒變） */
/* 「畫出來長什麼樣」的指紋：一顆 side:'both' 的圖案跟拆開後的
   image + mask 兩顆畫出來一模一樣，所以要先展開再比。
   對稱鍵按下去只是把同一批圖案換一種存法、畫面完全沒變 ——
   那就不該佔掉一格上一步。 */
export const renderKeyOf = (list: any[]) => {
  const out: string[] = [];
  for (const h of list || []) {
    const sides = (h.side || 'both') === 'both' ? ['image', 'mask'] : [h.side];
    for (const sd of sides) out.push(`${sd}|${h.x}|${h.y}|${h.angle ?? ''}|${h.localScale ?? 1}`);
  }
  return out.sort().join(';');
};
export const sameHoles = (a: any[], b: any[]) => renderKeyOf(a) === renderKeyOf(b);

/** 物件的指紋。img 是 DOM 元素，不能 JSON —— 用 src 代表它。
    poster（影片的第一格縮圖）只給面板看，跟畫出來長什麼樣無關，一起排除。 */
export const objKeyOf = (list: any[]) =>
  (list || []).map(o => JSON.stringify({ ...o, img: undefined, poster: undefined, src: o.src || '' })).join(';');

/* 圖形上的紋理（點點／條紋）已經整組搬到共用模組去了 —— 見 utils/holeShapes.ts
   的 paintTex：兩個拼圖工具吃同一份，畫出來一定一樣。 */

/* ── 符號「真正畫出來的那一塊」 ─────────────────────────────────────
   跟圖案那邊是同一個問題、同一種解法：textAlign:'center' 對的是**前進寬度**、
   textBaseline:'middle' 對的是 **em 方框**，兩個都不是墨水。符號大量用到組合
   附加符號（疊在前一個字上面的小點、小星星）與冷門的 Unicode 區塊，退回系統
   字型之後左右上下的留白常常差很多 —— 框就框不到它、也很難點到。
   字型宣告的度量（actualBoundingBox*）在這些字上一樣不可靠，所以照圖案那邊
   的做法：**直接畫一次、掃一次 alpha**，畫出來的像素不會騙人。
   一種符號只量一次（字級 100），其他尺寸等比換算，量出來的東西拿去做三件事：
     ① 新增時的框大小 ② 畫的時候把墨水中心移到框心 ③ 選取框與命中範圍
   三邊同一份數字，框就一定框得到它。 */
/** 回傳值都以「字級 1」為單位：w/h＝墨水大小，cx/cy＝墨水中心相對於下筆點的位移 */
export const symInk = measureSymbolInk;

export type CreativeSymbolPlacement = {
  size: number;
  w: number;
  h: number;
};
export const creativeSymbolPlacementCache = new Map<string, CreativeSymbolPlacement>();

/* 選擇頁在 pointerdown 階段只預算使用者正在按的那一顆；click 階段直接讀快取，
   避免 iOS 在觸控結束後才掃描整串字形 alpha，造成「點了才過一下新增」的感覺。 */
export const prepareCreativeSymbolPlacement = (
  text: string,
  canvasWidth: number,
  canvasHeight: number,
): CreativeSymbolPlacement => {
  const cw = Math.max(1, Math.round(canvasWidth * 100) / 100);
  const ch = Math.max(1, Math.round(canvasHeight * 100) / 100);
  const key = `${SYMBOL_FONT}|${cw}|${ch}|${text}`;
  const cached = creativeSymbolPlacementCache.get(key);
  if (cached) return cached;

  const ink = measureSymbolStickerInk(text, SYMBOL_FONT);
  const short = Math.min(cw, ch);
  const size = Math.max(12, Math.min(160, Math.round(short * 0.12),
    Math.round((cw * 0.7) / Math.max(0.05, ink.w))));
  const canonical = measureSymbolUnitLayout(text, SYMBOL_FONT, 100);
  const value = {
    size,
    w: Math.round(Math.max(6, canonical.ink.w * size + 8)),
    h: Math.round(Math.max(6, canonical.ink.h * size + 8)),
  };
  creativeSymbolPlacementCache.set(key, value);
  return value;
};

/** 依符號的內容與字級算出「剛好包住它」的框（含一點點留白，才好按） */
export const symBox = (str: string, fam: string, size: number) => {
  return sharedSymbolBox(str, fam, size);
};

/** 舊草稿的圖案發光只有「開」：換成滑桿上的 50，光暈大小跟改版前開啟時一樣 */
export const HOLE_GLOW_LEGACY_ON = 50;
/* 創意拼圖的圖形一律預設白色（跨頁拼圖維持原本的預設色）。
   雙色圖形外面白色、裡面的圖案改用原本外框那個灰綠色，兩層才分得出來。
   遮罩類圖形不吃這個顏色，維持原本的預設。 */
export const CREATIVE_DUAL_INNER = '#C4D1C6';
export const creativeShapeColorFor = (kind: string) => isBackdropMask(kind) ? shapeDefaultColorFor(kind) : '#FFFFFF';

/* 一根共用的滑桿＋下面一排可以左右滑的功能鍵（跟「編輯 → 調節」同一種操作）：
   點哪一顆，上面那根滑桿就改調哪一個。參數很多的圖形（散落圖形邊框）用這個，
   不用一次攤開七根滑桿。 */
/* 功能鍵圖示：SVG 只當遮罩、用 currentColor 整塊填（跟遮色片那排一樣），
   半透明的顏色下線條交會處不會疊成比較白的點。 */
export const PARAM_GLYPH: Record<string, string> = {
  /* 範圍：跟遮色片「平滑」同一顆（實心小圓＋外圈虛線） */
  range: '<circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="8" stroke-dasharray="1.5 2.5"/>',
  gap: '<path d="M4 12h16M7.5 8.5 4 12l3.5 3.5M16.5 8.5 20 12l-3.5 3.5"/>',
  size: '<path d="M7 17 17 7M12 7h5v5M7 12v5h5"/>',
  /* 大小變化：一大一小兩顆圓（跟遮色片「筆刷大小」同一種意思） */
  sizeVar: '<circle cx="9" cy="15" r="4"/><circle cx="16.5" cy="7.5" r="2.5"/>',
  angle: '<path d="M20 12a8 8 0 1 1-2.35-5.65"/><path d="M20 4v5h-5"/>',
  glow: '<circle cx="12" cy="12" r="3.2"/><path d="M12 4v1.8M12 18.2V20M4 12h1.8M18.2 12H20M6.3 6.3l1.3 1.3M16.4 16.4l1.3 1.3M6.3 17.7l1.3-1.3M16.4 7.6l1.3-1.3"/>',
};
export const PARAM_GLYPH_URL: Record<string, string> = Object.fromEntries(Object.entries(PARAM_GLYPH).map(([k, body]) => [k,
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><g fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`)}")`]));

/* 遮罩用的色票。做法跟發光那組一模一樣：只轉色相、飽和度與亮度完全不動，
   照色相由小到大排成一圈漸層。這裡放兩圈 ——
   淡的那一圈保留以 #D2E8E1 為基準的既有色票，
   深一點的那一圈以 #B8E3D8 為基準，兩種濃淡都給得到。
   第一顆固定純白。 */
export const MASK_BASE_LIGHT = '#D2E8E1';
export const CREATIVE_MASK_DEFAULT = '#A8C3E6';
/** 遮罩光暈原本的預設色（跟著舊的遮罩色，不跟著改） */
export const CREATIVE_GLOW_DEFAULT = CREATIVE_MASK_DEFAULT;
export const MASK_BASE_DEEP = '#B8E3D8';
/** 把一個顏色拆成 HSL，只換色相繞一圈，回傳 n 顆照色相排好的顏色 */
export const hueRing = (baseHex: string, n: number): string[] => {
  const r = parseInt(baseHex.slice(1, 3), 16) / 255;
  const g = parseInt(baseHex.slice(3, 5), 16) / 255;
  const b = parseInt(baseHex.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const l = (mx + mn) / 2;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h0 = 0;
  if (d !== 0) {
    h0 = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  }
  const step = 360 / n;
  const hues: number[] = [];
  for (let i = 0; i < n; i++) hues.push((((h0 + i * step) % 360) + 360) % 360);
  hues.sort((a, b2) => a - b2);
  return hues.map(h => hslToHex(h, sat, l));
};
/* 色票整組搬到 utils/pattern.ts 了 —— 遮罩、紋理、條紋的兩個顏色都吃同一份，
   所以全 App 每一個挑顏色的地方看到的色票一模一樣。這裡只是接回來。 */
export const MASK_SWATCHES: string[] = [...CREATIVE_MASK_COLORS];

export interface ColorPickerProps {
  color: string;
  onChange: (color: string) => void;
  onClose: () => void;
  title: string;
  /** 下方那排色票。不給就用預設的韓系色（發光那邊給的是自己那組） */
  swatches?: readonly string[];
}

// --- 下方內嵌選色器元件 (支援手動輸入色號) ---
/** 韓系拼貼常見的柔和底色，與經典拼圖同一組 */
// 跟經典拼圖用同一組色票（相近的顏色排在一起）：
// 白 → 暖白 → 暖灰 → 奶油 → 米 → 粉 → 黃 → 綠／薄荷／淺青 → 藍 → 紫
export const KOREAN_PRESETS = [...DEFAULT_COLORS];

export interface CollageToolProps {
  onHome: (keepDraft?: boolean) => void;
  onRequestExit?: RequestExit;
  /** 濾鏡清單，跟「編輯」「經典拼圖」同一份 */
  lutList?: { id: string; name: string; url: string }[];
  initialFile?: File | null;
  onInitialImportSettled?: (file: File) => void;
  /** 首頁多選的其餘照片：按選取順序加入同一個圖片排版區域。 */
  initialExtras?: File[];
  initialTemplate?: CollageTemplate | null;
  onImportNew: () => void;
  /** 簡易拼圖（從編輯的導入相簿選「拼圖」進來）：同一套引擎，只留比例、圖片排版、無縫、濾鏡、調節。
      沒有圖案、遮罩、新增、動畫；沒選照片時濾鏡／調節套在全部照片上 */
  simple?: boolean;
  /** 接續上次時把存下來的參數餵回來 */
  initialState?: any;
  /** 從歷史紀錄點開來的那一筆的 key。再記一次的時候沿用它＝更新同一筆 */
  histKey?: string | null;
  /** 排序工具的預覽用：不存草稿、不記到首頁的紀錄（跟 App 同一個網域，不能蓋掉主人的作品） */
  sandbox?: boolean;
  /** 排序工具試調的圖案起始大小（圖案 id → 0～100），沒給的照 App 的表 */
  patternSizes?: Record<string, number> | null;
  /** 一開始用哪個圖案（預設星星） */
  initialPattern?: string;
  /** 沒選中單一圖案時拖「大小」滑桿：告訴排序工具這個圖案現在調到多少 */
  onPatternSizeTuned?: (id: string, size: number) => void;
  /** 動畫預設值調整網站用：物件與圖案的動畫設定有變時回報（App 本身不傳） */
  onMotionChange?: (s: { objects: any[]; moShape: MoCfg; moTarget: string }) => void;
  /** 動畫預設值網站用：直接套用某個目標（'shape'＝圖案，或物件 id）的動畫設定 */
  tunerMotion?: { target: string; mo: Partial<MoCfg>; hold?: number; replay?: number } | null;
}

/* 圖形的紋理顏色跟著圖形顏色走（見 utils/texColor）：手動挑過紋理顏色就照手動的；
   沒挑過的話，換圖形顏色或剛開紋理時自動算好 */
export const texFollow = (o: any, d: any) => {
  if (d.dotColor !== undefined || d.stripeA !== undefined) return { ...d, texColorManual: true };
  if (o?.texColorManual || !(d.color !== undefined || (d.tex && d.tex !== 'none'))) return d;
  const c = d.color ?? o?.color ?? SHAPE_DEFAULT_COLOR;
  return { ...d, dotColor: texDotColorFor(c), stripeA: texStripeColorFor(c) };
};

/* 離開工具 15 秒後收掉導入檔案的網址。這支一定要寫在元件外面：
   寫在元件裡的話，這個延遲的函式會跟元件裡所有其他函式共用同一份「範圍」（JavaScript 引擎的做法），
   等於把整個工具（拼好的大畫布、羽化快取、整體特效的畫布…上百 MB）多扣住 15 秒 ——
   這段時間裡打開下一個工具，兩份就疊在一起，iPhone 就把網頁收掉。 */
export function revokeOwnedLater(alive: { current: boolean }, owned: Set<string>) {
  setTimeout(() => {
    if (alive.current) return;
    for (const u of owned) { try { URL.revokeObjectURL(u); } catch { /* 收過了就算了 */ } }
    owned.clear();
  }, 15000);
}

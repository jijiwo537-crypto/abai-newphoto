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
// 內嵌圖示的資料保持原樣，但第一次排面板時不要每次重新解析超大的 base64 CSS 遮罩。
// 這些小的固定資源網址跟著模組存一份就好
export const warmedPatternIcons=new Set<string>();
export const PREVIEW_TIER_CAP = 4096;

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
export const MAX_FINAL_DIM = 4096;
/** 導出畫布的總像素上限。真正把分頁殺掉的是「面積」不是「邊長」 */
/* 手機（iPhone 單張畫布上限約 1677 萬像素）壓在 1600 萬，超過畫布是空的、記憶體也會爆而閃退；電腦維持 2000 萬 */
export const MAX_EXPORT_PIXELS = isMobileDevice() ? MOBILE_MAX_PIXELS : 20_000_000;
/* 匯出的「底線解析度」（長邊）。
   如果成品最大只到原圖那麼大（finalScale 封頂 1.0）—— 照片小的時候，
   畫在上面的圖案、圖形、文字、連線、紋理就只分到那幾個像素，邊緣自然糊。
   實測（量「從一邊過渡到另一邊要幾個像素」）：
     原圖 900×600  → 成品 900×900   邊緣 2px，第 90 百分位 3px
     原圖 2400×3200 → 成品 3600×3200 邊緣 1px，第 90 百分位 1px（96% 的邊一個像素就過渡完）
   那些東西是用路徑畫的，給多少像素就有多利。所以長邊不足這個數就整張放大上去。
   照片本身不會因此多出細節（它在手機上本來就是被放大來看的），
   但所有邊緣會真正到達「一個像素過渡完」＝ 看不到鋸齒。 */
export const EXPORT_MIN_DIM = 3200;
/** IG 預覽裡「貼文與貼文之間」的間距。頭、尾、中間統一都用這個值 */
export const IG_GAP = 14;
/** 動態牆最上面與最下面多留的空間：多一點才滑得舒服 */
export const IG_EDGE = 48;
/** 動態影片的長邊上限。1440 已經比手機螢幕還細，再高只是白燒編碼時間 */
export const MOTION_MAX_DIM = 2160;
/* ── 拼圖裡有影片時的導出上限 ────────────────────────────────────────
   1440 是給「純動畫」訂的：那種畫面全部是路徑畫出來的，1440 已經看不出
   差別。但如果拼圖的底（或某個物件）本身就是一段 1080p／4K 的影片，
   1440 等於把使用者的素材降級 —— 那正是「原始品質導出」要避免的事。
   所以有影片參與時改吃這一組：長邊放到 2160、面積 5M。
   （面積才是真正會爆的那一項：MediaRecorder 一秒要吃 30~60 張，
   4K 那個量級手機的編碼器根本追不上，錄出來會掉格甚至整段失敗。） */
export const MOTION_MAX_DIM_VIDEO = 2160;
export const MOTION_MAX_PIXELS_VIDEO = 5_000_000;
/** 導出影片最長錄幾秒。素材再長也要有個底，不然一按下去就回不來了 */
export const MAX_VIDEO_SECONDS = 60;
/** 影片物件跑效果管線時固定重複使用的那幾張離屏畫布 */
/** 預覽羽化遮罩的邊長：螢幕上的實體像素多留 25%，取 64 的倍數（放大縮小一點點不必重算） */
export const maskPxFor = (onScreenPx: number) => Math.ceil(onScreenPx * 1.25 / 64) * 64;
export type VidScratch = { geo: HTMLCanvasElement; base: HTMLCanvasElement; cv: HTMLCanvasElement; off: HTMLCanvasElement };
/**
 * 播動畫時「一格」能用掉的像素上限。
 * 靜態時可以放到 56M（反正只烤一次），但動畫一秒要烤 30 次 ——
 * 照那個量級跑，手機的畫布記憶體幾秒內就會被系統回收（閃退回主畫面）。
 * 6M 對應到手機螢幕大約是 2 倍超取樣，正常倍率下完全用得到，
 * 只有「放到很大又同時在播」才會被壓下來。
 */
export const MAX_MOTION_PIXELS = 6_000_000;
/**
 * 預覽時「主畫布 + 三張遮罩暫存畫布」加起來的像素預算。
 * 一張畫布是 4 bytes/px，四張加起來就是 ×4 —— 8M 像素等於 128MB，
 * 手機瀏覽器到這個量級就開始被系統回收（就是主人遇到的閃退到主畫面）。
 */
export const MAX_PREVIEW_PIXELS = 56_000_000;
/* 超取樣：畫布要比螢幕上的裝置像素細幾倍。
   這是「畫質」唯一的旋鈕，而且從頭到尾只有這一個數字 ——
   下面所有跟倍率有關的計算都引用它，所以任何縮放倍率下的銳利度都一致。 */
export const SUPERSAMPLE = 1.8;
/** 放大中、整體有空間特效時，拼整張的那張最多幾個像素（見 renderToCanvas） */
export const ZOOM_COMP_PIXELS = 5_000_000;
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

/**
 * 這張拼圖在某個「畫布倍率」下，主畫布加三張遮罩暫存畫布總共要幾個像素。
 * 記憶體是四張一起算的 —— 只看主畫布會低估三倍，那正是手機被回收的原因。
 */
export const previewPixelsAt = (
  layout: string, bw: number, bh: number, maskScale: number, ps: number, maskCanvases: number,
  canvasRatio?: string,
) => {
  const g = layoutGeometry(layout, bw, bh, maskScale, canvasRatio);
  return (g.cw * g.ch + maskCanvases * g.mw * g.mh) * ps * ps;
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
export const easeOutElastic = (p: number) => {
  if (p <= 0 || p >= 1) return p <= 0 ? 0 : 1;
  const c4 = (2 * Math.PI) / 3;
  return Math.pow(2, -10 * p) * Math.sin((p * 10 - 0.75) * c4) + 1;
};

/**
 * 進場／離場動畫。第一個是最普通的「淡入」——大部分時候就是要它，
 * 所以放在第一顆，不用每次都往後找。離場用的是同一份清單，只是倒著跑。
 */
export const IN_KINDS: { id: string; name: string }[] = [
  { id: 'none', name: '無' },
  { id: 'pop', name: '果凍' },
  { id: 'fade', name: '淡入' },
  { id: 'rise', name: '升起' },
  { id: 'drop', name: '落下' },
  { id: 'spin', name: '旋轉' },
  { id: 'flip', name: '翻轉' },
  // 這兩個是特別做的：一個會落地彈兩下，一個是從側邊甩進來再晃回正
  { id: 'bounce', name: '彈跳' },
  { id: 'spring', name: '流星' },
];
/* 散落圖形邊框：沒有翻轉；果凍分成 I（每顆同時）和 II（從左上順時針一顆一顆） */
export const SCATTER_IN_KINDS = IN_KINDS.filter(k => k.id !== 'flip' && k.id !== 'bounce')
  .flatMap(k => k.id === 'pop' ? [{ id: 'pop', name: '果凍I' }, { id: 'pop-seq', name: '果凍II' }] : [k]);
/* 果凍II 的速度：滑桿 0～100 對應舊刻度約 3～70（預設 70 ＝ 舊的 50） */
export const seqSpeedToUi = (sp: number) => Math.round(Math.max(0, Math.min(100, (sp - 10 / 3) * 1.5)));
export const seqSpeedFromUi = (ui: number) => 10 / 3 + Math.max(0, Math.min(100, ui)) * 2 / 3;
/* 樂譜 3～6：沒有旋轉；果凍分成 l（整張一起）和 ll（先從左到右畫出五線譜，再一顆一顆音符果凍出場） */
export const SCORE_IN_KINDS = IN_KINDS.filter(k => k.id !== 'spin' && k.id !== 'bounce')
  .flatMap(k => k.id === 'pop' ? [{ id: 'pop', name: '果凍l' }, { id: 'score-seq', name: '果凍ll' }] : [k]);
export const LINE_IN_KINDS = [...IN_KINDS.filter(k => k.id !== 'spring'), { id: 'draw', name: '畫筆' }];
export const GRID_IN_KINDS = IN_KINDS.map(k => k.id === 'spring' ? { id: 'grid-wave', name: '波浪' } : k);
export const SYMBOL_IN_KINDS = IN_KINDS.map(k => k.id === 'fade' ? { id: 'bubble', name: '泡泡' } : k.id === 'spring' ? { id: 'fade', name: '淡入' } : k);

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

/** 發光自己的常駐動畫（只有常駐，沒有離場） */
/* 排列順序＝畫面上的順序。面板是兩欄，所以每兩個一列：
     靜止 ｜ 閃爍
     呼吸I ｜ 呼吸II      ← 兩顆呼吸並排
     故障I ｜ 故障II      ← 兩顆故障並排 */
/* 發光速度：滑桿上一律顯示 0～100，內部用的是 20～340 的倍率（÷100 才是倍率）。
   刻度是這樣配的：滑桿 50 剛好等於內部 180 —— 也就是呼吸與故障那四款的
   預設效果一點都沒變，只是數字從 100 變成 50，上面還留了一半可以再加快。 */
export const glowSpeedToUi = (v: number) => Math.round((v - 20) / 3.2);
export const glowSpeedFromUi = (u: number) => Math.round(20 + u * 3.2);
/**
 * 符號「縮放 II」的面板固定顯示 0～100，但動畫仍使用原本的速度倍率：
 * UI 0 → 0.70、UI 100 → 1.80。預設的 1.20 因此完全不會被改快或改慢。
 */
export const symbolBreathe2SpeedToUi = (speed: number) =>
  Math.round(Math.max(0, Math.min(100, (speed * 100 - 70) / 1.1)));
export const symbolBreathe2SpeedFromUi = (ui: number) =>
  (70 + Math.max(0, Math.min(100, ui)) * 1.1) / 100;
/** 每一種發光動畫自己的預設速度（內部值；括號是滑桿上看到的數字） */
export const GLOW_SPEED_DEFAULT: Record<string, number> = {
  none: 180,          // (50)
  blink: 84,          // (20)
  breath: 180,        // (50) 效果跟之前完全一樣
  breath2: 180,       // (50)
  twinkle: 180,       // (50)
  glitch: 180,        // (50)
};

export const GLOW_IDLES: { id: string; name: string }[] = [
  { id: 'none', name: '靜止' },
  { id: 'blink', name: '閃爍' },
  { id: 'breath', name: '呼吸I' },
  { id: 'breath2', name: '呼吸II' },
  { id: 'twinkle', name: '呼吸III' },
  { id: 'glitch', name: '故障' },
];

/** 圖片、文字與圖形物件的發光動畫和圖案使用完全相同的完整清單。 */
export const GLOW_IDLES_OBJ: { id: string; name: string }[] = GLOW_IDLES;

/** 虛線描邊的常駐動畫 */
export const DASH_ANIMS: { id: string; name: string }[] = [
  { id: 'none', name: '靜止' },
  { id: 'march', name: '跑馬燈' },
  { id: 'draw', name: '描繪' },
  { id: 'breath', name: '呼吸' },
];

/** 常駐動畫：進場之後、離場之前一直在動的那一層 */
export const IDLE_KINDS: { id: string; name: string }[] = [
  { id: 'none', name: '靜止' },
  { id: 'float', name: '漂浮' },
  { id: 'grid-wave', name: '波浪' },
  { id: 'breathe', name: '縮放' },
  { id: 'spin', name: '旋轉' },
  { id: 'wobble', name: '搖擺' },
  { id: 'orbit', name: '繞圈' },
  // 特別做的：高頻又不規則的細微抖動，像手持鏡頭
  { id: 'jitter', name: '抖動' },
];
export const GRID_IDLE_KINDS = IDLE_KINDS;
/* 散落圖形的常駐：波浪換成呼吸（每顆各自的透明度呼吸，跟圖案那組同一種） */
export const SCATTER_IDLE_KINDS = IDLE_KINDS.map(k => k.id === 'grid-wave' ? { id: 'scatter-breathe', name: '呼吸' } : k);
/* 星芒：沒有繞圈、抖動；波浪的位置換成呼吸，縮放旁邊多一個縮放II（芒忽長忽短） */
export const GLINT_IDLE_KINDS_C = GLINT_IDLE_KINDS.map(([id, name]) => ({ id, name }));
/* 圖案是一群遮罩圖案，不再提供位置波浪；改成每顆各自錯開時間的透明度呼吸。 */
export const PATTERN_IDLE_KINDS = IDLE_KINDS.map(k =>
  k.id === 'grid-wave' ? { id: 'pattern-breathe', name: '呼吸' } : k
);
/* 圖片的原「旋轉」位置改成和圖案同款的透明度呼吸。 */
export const IMAGE_IDLE_KINDS = IDLE_KINDS.map(k =>
  k.id === 'spin' ? { id: 'image-breathe', name: '呼吸' } : k
);
/* 圖案呼吸的面板仍顯示 0～100，但實際有效範圍依設計鎖在：
   幅度 50～100、速度 70～250。 */
export const patternBreathAmpToUi = (amp: number) => Math.round(Math.max(0, Math.min(100, (amp - 50) * 2)));
export const patternBreathAmpFromUi = (ui: number) => 50 + Math.max(0, Math.min(100, ui)) * 0.5;
export const patternBreathSpeedToUi = (speed: number) => Math.round(Math.max(0, Math.min(100, (speed * 100 - 70) / 1.8)));
export const patternBreathSpeedFromUi = (ui: number) => (70 + Math.max(0, Math.min(100, ui)) * 1.8) / 100;
export const SYMBOL_IDLE_KINDS = IDLE_KINDS.filter(k => k.id !== 'grid-wave').flatMap(k => k.id === 'breathe' ? [{ ...k, name: '縮放I' }, { id: 'symbol-breathe2', name: '縮放II' }] : [k]);
/* 一般文字不再提供旋轉，原位置換成符號同款的縮放 II。 */
export const TEXT_IDLE_KINDS = IDLE_KINDS.filter(k => k.id !== 'spin')
  .flatMap(k => k.id === 'breathe' ? [k, { id: 'symbol-breathe2', name: '縮放II' }] : [k]);
export const speedFromDur = (d: number) =>
  Math.max(0, Math.min(100, Math.round(100 * Math.log(Math.max(1e-4, d) / SPEED_SLOW) / Math.log(SPEED_FAST / SPEED_SLOW))));
export const GRID_WAVE_DEFAULT = { amp: 50, speed: 0.9 } as const;
/* 非網格物件的波浪滑桿仍映射 100～250 的實際速度；介面 50 對應 175。 */
export const NON_GRID_WAVE_DEFAULT = { amp: 50, speed: 1.75 } as const;
export const nonGridWaveSpeedToUi = (speed: number) =>
  Math.round(Math.max(0, Math.min(100, (speed * 100 - 100) / 1.5)));
export const nonGridWaveSpeedFromUi = (ui: number) =>
  (100 + Math.max(0, Math.min(100, ui)) * 1.5) / 100;
/** 動畫面板判斷預設值與刻度時需要的「目標是什麼」。
    App 的動畫頁與「動畫預設值調整網站」都用同一份，兩邊數字才會完全一致。 */
export type MotionTargetCtx = {
  /** 圖案那一群（moTarget === 'shape'） */
  pattern: boolean;
  type?: 'text' | 'image' | 'shape';
  sym: boolean; grid: boolean; line: boolean; glint: boolean; scatter: boolean;
  /** 樂譜 3～6（可以隨機的那幾種）：進場多一個「果凍ll」 */
  score?: boolean;
  /** 花式排列：哪一種（每一種的動畫清單不一樣，見 utils/fancyMotion） */
  fancy?: string;
};
export const motionTargetCtxOf = (o: any | null): MotionTargetCtx => o ? {
  pattern: false, type: o.type, sym: !!o.sym,
  grid: o.type === 'shape' && GRID_SHAPE_KINDS.has(o.kind),
  line: o.type === 'shape' && SPECIAL_LINE_KINDS.has(o.kind),
  glint: o.type === 'shape' && o.kind === 'hole' && String(o.hole || '').startsWith('sb-'),
  scatter: o.type === 'shape' && isScatterFrame(o.kind),
  score: o.type === 'shape' && scoreCanRandom(o.kind),
  fancy: o.type === 'shape' && isFancyKind(o.kind) ? o.kind : undefined,
} : { pattern: true, sym: false, grid: false, line: false, glint: false, scatter: false };
/** 圖案那一群剛開啟時的動畫設定（也就是圖案的預設值） */
export const PATTERN_MO_DEFAULT: MoCfg = {
  ...MO_DEFAULT, dur: durFromSpeed(30), idle: 'pattern-breathe', amp: 100, speed: patternBreathSpeedFromUi(70),
};
/** 在動畫面板點一個進場／常駐種類時，實際寫進設定的內容（含那個種類的預設參數） */
export const motionPickPatch = (d: Partial<MoCfg>, c: MotionTargetCtx, curIn: string): Partial<MoCfg> => {
  const obj = !c.pattern && !!c.type;
  if (d.idle && obj) return { ...d, ...idleDefaults(d.idle, { symbol: c.sym, text: c.type === 'text', image: c.type === 'image', shape: c.type === 'shape', grid: c.grid, line: c.line, glint: c.glint, scatter: c.scatter }) };
  /* 圖案各常駐動畫自己的預設（表在 utils/animationDefaults）；沒列的欄位沿用圖案一開始的設定 */
  if (d.idle && c.pattern && PATTERN_IDLE_DEFAULTS[d.idle]) {
    const t = PATTERN_IDLE_DEFAULTS[d.idle];
    return { ...d, amp: t.amp ?? PATTERN_MO_DEFAULT.amp, speed: t.speed ?? PATTERN_MO_DEFAULT.speed };
  }
  if (d.in === 'bubble' && obj && c.sym) return { ...d, dur: durFromSpeed(80) };
  /* 散落圖形：果凍II 預設速度＝舊刻度 50（滑桿顯示 70）；換回其他進場時回到一般預設 */
  if (d.in === 'pop-seq' && c.scatter) return { ...d, dur: durFromSpeed(50) };
  /* 樂譜果凍ll：預設速度滑桿 50；換回其他進場時回到一般預設 */
  if (d.in === 'score-seq' && c.score) return { ...d, dur: durFromSpeed(50) };
  if (d.in && c.score && curIn === 'score-seq') return { ...d, dur: MO_DEFAULT.dur };
  if (d.in && c.scatter && curIn === 'pop-seq') return { ...d, dur: MO_DEFAULT.dur };
  /* 個別進場動畫自己的速度預設（符號足跡／旋轉／淡入、線條畫筆、星芒淡入）；
     從這些動畫換到其他進場時回到一般預設，不把特別的速度帶過去。 */
  if (d.in && obj) {
    const et = { symbol: c.sym, line: c.line, glint: c.glint, image: c.type === 'image', plainShape: c.type === 'shape' && !c.grid && !c.line && !c.glint && !c.scatter };
    const ui = entrySpeedDefaultUi(d.in, et);
    if (ui !== undefined) return { ...d, dur: durFromSpeed(ui) };
    if (entrySpeedDefaultUi(curIn, et) !== undefined && d.in !== 'bubble') return { ...d, dur: MO_DEFAULT.dur };
  }
  if (d.idle === 'scatter-breathe') return { ...d, amp: 100, speed: patternBreathSpeedFromUi(70) };
  if (d.idle === 'symbol-breathe2' && obj && c.type === 'text') return { ...d, amp: 60, speed: 1.2 };
  if (d.idle === 'breathe' && obj && c.sym) return { ...d, amp: 30 };
  if (d.idle === 'pattern-breathe' && c.pattern) return { ...d, amp: 100, speed: patternBreathSpeedFromUi(70) };
  if (d.idle === 'image-breathe' && obj && c.type === 'image') return { ...d, amp: 100, speed: patternBreathSpeedFromUi(70) };
  /* 非網格物件也使用網格波浪的同一組預設參數；滑桿範圍本來
     就共用同一套，切換種類時也不能沿用上一個動畫的怪速度。 */
  if (d.idle === 'grid-wave') return { ...d, ...(c.grid ? GRID_WAVE_DEFAULT : NON_GRID_WAVE_DEFAULT), ...(obj && c.type === 'shape' ? { speed: 1.8 } : {}) };
  if (d.idle && c.line) return { ...d, amp: 20 };
  return d;
};
/** 某個動畫自己的預設，換算成它自己刻度上的面板數字（共用滑桿在中間時就是這組） */
export const motionDefaultUi = (c: MotionTargetCtx, phase: 'in' | 'idle', id: string) => {
  const base = c.pattern ? PATTERN_MO_DEFAULT : MO_DEFAULT;
  return motionUi({ ...base, ...motionPickPatch(phase === 'in' ? { in: id } : { idle: id }, c, 'pop') } as MoCfg, c);
};
export type SharedField = 'inSpeed' | 'amp' | 'speed';
export const SH_KEY = { inSpeed: 'shIn', amp: 'shAmp', speed: 'shSpeed' } as const;
/** 面板上共用滑桿要顯示的數字（存了就用存的，舊作品由實際值推回） */
export const sharedUi = (cur: MoCfg, c: MotionTargetCtx) => {
  const ui = motionUi(cur, c);
  const di = cur.in !== 'none' ? motionDefaultUi(c, 'in', cur.in) : ui;
  const dd = cur.idle !== 'none' ? motionDefaultUi(c, 'idle', cur.idle) : ui;
  return {
    inSpeed: cur.shIn ?? (cur.in === 'none' ? SHARED_MID : Math.round(toShared(ui.inSpeed, di.inSpeed))),
    amp: cur.shAmp ?? (cur.idle === 'none' ? SHARED_MID : Math.round(toShared(ui.amp, dd.amp))),
    speed: cur.shSpeed ?? (cur.idle === 'none' ? SHARED_MID : Math.round(toShared(ui.speed, dd.speed))),
  };
};
/** 共用滑桿的數字 → 寫進設定（實際值依這個動畫自己的預設與刻度換算，並記住共用滑桿的位置） */
export const sharedFromUi = (f: SharedField, s: number, cur: MoCfg, c: MotionTargetCtx): Partial<MoCfg> => {
  const def = (f === 'inSpeed' ? motionDefaultUi(c, 'in', cur.in) : motionDefaultUi(c, 'idle', cur.idle))[f];
  const key = f === 'inSpeed' ? 'dur' : f;
  const at = (v: number) => (({ ...cur, ...motionFromUi(f, v, cur, c) }) as any)[key] as number;
  const val = floorActual(f, actualOnScale(fromShared(s, def), at, f === 'inSpeed'));
  return { [key]: val, [SH_KEY[f]]: s } as Partial<MoCfg>;
};
/** 換動畫種類時寫進設定的內容。
    共用滑桿：已經有動畫時換成別的，面板上的數字不變，新動畫依「自己的預設＋同一個共用位置」換算；
    從「無」第一次選動畫時，共用滑桿回到中間（＝那個動畫自己的預設）。 */
export const motionSwitchPatch = (d: Partial<MoCfg>, c: MotionTargetCtx, cur: MoCfg): Partial<MoCfg> => {
  /* 共用滑桿的位置屬於物件本身：選任何動畫（包括從「無」第一次選）都不會改變它的數字，
     只會換成「新動畫在這個位置的程度」。從沒調過的物件，位置是中間 50（＝各動畫的預設程度）。 */
  const sh = sharedUi(cur, c);
  if (d.idle !== undefined) {
    if (d.idle === 'none') return { idle: 'none' };
    const next = { ...cur, ...motionPickPatch({ idle: d.idle }, c, cur.in) } as MoCfg;
    return { ...motionPickPatch({ idle: d.idle }, c, cur.in), ...sharedFromUi('amp', sh.amp, next, c), ...sharedFromUi('speed', sh.speed, next, c) };
  }
  if (d.in !== undefined) {
    if (d.in === 'none') return { in: 'none' };
    const next = { ...cur, ...motionPickPatch({ in: d.in }, c, cur.in) } as MoCfg;
    return { ...motionPickPatch({ in: d.in }, c, cur.in), ...sharedFromUi('inSpeed', sh.inSpeed, next, c) };
  }
  return motionPickPatch(d, c, cur.in);
};
/** 新物件一開始就帶的動畫：照「從無選這個動畫」同一套算（共用滑桿都在 50＝各動畫自己的預設），
    不手寫數字 —— 手寫的值跟動畫預設對不上，滑桿一打開就不是 50 */
export const startMotion = (o: any, pick: { in?: string; idle?: string }): MoCfg => {
  const c = motionTargetCtxOf(o);
  let cur = { ...(c.pattern ? PATTERN_MO_DEFAULT : MO_DEFAULT), in: 'none', idle: 'none' } as MoCfg;
  if (pick.in && pick.in !== 'none') cur = { ...cur, ...motionSwitchPatch({ in: pick.in }, c, cur) } as MoCfg;
  if (pick.idle && pick.idle !== 'none') cur = { ...cur, ...motionSwitchPatch({ idle: pick.idle }, c, cur) } as MoCfg;
  return cur;
};
/** 設定 → 面板上滑桿顯示的 0～100 數字 */
export const motionUi = (cur: MoCfg, c: MotionTargetCtx) => {
  const breathScale = (cur.idle === 'pattern-breathe' && c.pattern) || (cur.idle === 'image-breathe' && c.type === 'image') || cur.idle === 'scatter-breathe';
  return {
    delay: delayToUi(cur.delay),
    inSpeed: cur.in === 'bubble' ? Math.round((speedFromDur(cur.dur) - 50) * 2) : cur.in === 'pop-seq' && c.scatter ? seqSpeedToUi(speedFromDur(cur.dur)) : speedFromDur(cur.dur),
    amp: breathScale ? patternBreathAmpToUi(cur.amp) : cur.amp,
    speed: breathScale ? patternBreathSpeedToUi(cur.speed)
      : cur.idle === 'symbol-breathe2' && (c.sym || (c.type === 'text' && !c.sym)) ? symbolBreathe2SpeedToUi(cur.speed)
      : cur.idle === 'grid-wave' && c.type !== 'shape' && !c.grid ? nonGridWaveSpeedToUi(cur.speed)
      : cur.idle === 'grid-wave' ? Math.round(Math.max(0, Math.min(100, (cur.speed - .2) / 1.8 * 100)))
      : cur.idle === 'glint-breathe' || cur.idle === 'glint-rays' ? glintSpeedToUi(cur.speed)
      : cur.idle === 'breathe' && c.glint ? glintZoomSpeedToUi(cur.speed)
      : cur.idle === 'glint-blink' ? blinkSpeedToUi(cur.speed)
      : hasSpeedRange(cur.idle) ? rangedSpeedToUi(cur.idle, cur.speed)
      : idleSpeedToUi(cur.speed),
  };
};
/** 面板上滑桿的 0～100 數字 → 寫進設定的值（motionUi 的反函數；App 面板與預設值網站共用） */
export const motionFromUi = (field: 'delay' | 'inSpeed' | 'amp' | 'speed', v: number, cur: MoCfg, c: MotionTargetCtx): Partial<MoCfg> => {
  const breathScale = (cur.idle === 'pattern-breathe' && c.pattern) || (cur.idle === 'image-breathe' && c.type === 'image') || cur.idle === 'scatter-breathe';
  if (field === 'delay') return { delay: delayFromUi(v) };
  if (field === 'inSpeed') return { dur: durFromSpeed(cur.in === 'bubble' ? 50 + v / 2 : cur.in === 'pop-seq' && c.scatter ? seqSpeedFromUi(v) : v) };
  if (field === 'amp') return { amp: breathScale ? patternBreathAmpFromUi(v) : v };
  return {
    speed: breathScale ? patternBreathSpeedFromUi(v)
      : cur.idle === 'symbol-breathe2' && (c.sym || c.type === 'text') ? symbolBreathe2SpeedFromUi(v)
      : cur.idle === 'grid-wave' && c.type !== 'shape' && !c.grid ? nonGridWaveSpeedFromUi(v)
      : cur.idle === 'grid-wave' ? .2 + v * .018
      : cur.idle === 'glint-breathe' || cur.idle === 'glint-rays' ? glintSpeedFromUi(v)
      : cur.idle === 'breathe' && c.glint ? glintZoomSpeedFromUi(v)
      : cur.idle === 'glint-blink' ? blinkSpeedFromUi(v)
      : hasSpeedRange(cur.idle) ? rangedSpeedFromUi(cur.idle, v)
      : idleSpeedFromUi(v),
  };
};
/** 某個目標在動畫面板上列出的進場／常駐種類（App 與動畫預設值網站共用） */
export const motionKindLists = (c: MotionTargetCtx) => {
  const isText = c.type === 'text' && !c.sym;
  const legacyKinds = c.score ? SCORE_IN_KINDS : c.scatter ? SCATTER_IN_KINDS : c.pattern ? IN_KINDS.filter(k => k.id !== 'flip') : c.sym ? SYMBOL_IN_KINDS.filter(k => k.id !== 'bounce') : c.grid ? GRID_IN_KINDS.filter(k => k.id !== 'bounce') : c.line ? LINE_IN_KINDS.filter(k => k.id !== 'bounce') : IN_KINDS.filter(k => k.id !== 'bounce');
  const labTarget = c.pattern ? 'pattern' : c.sym ? 'symbol' : isText ? 'text' : c.type === 'shape' ? 'shape' : null;
  const kinds = isText
    ? [{id:'none',name:'無'},{id:'bounce',name:'彈跳'},{id:'fade',name:'淡入l'},{id:'lab-T-E03',name:'淡入ll'},
       {id:'rise',name:'升起'},{id:'drop',name:'落下'},{id:'pop',name:'果凍l'},{id:'lab-T-E07',name:'果凍ll'}]
    : [...(c.sym ? legacyKinds.filter(k => !['spin','flip','fade'].includes(k.id)) : legacyKinds),
       ...(labTarget ? selectedKinds(labTarget, 'entry').filter(k => !(c.score && k.name === '旋轉')) : [])];
  const baseIdleKinds = c.scatter ? SCATTER_IDLE_KINDS : c.pattern ? PATTERN_IDLE_KINDS : c.sym ? SYMBOL_IDLE_KINDS : isText ? TEXT_IDLE_KINDS : c.type === 'image' ? IMAGE_IDLE_KINDS : c.grid ? GRID_IDLE_KINDS : c.glint ? GLINT_IDLE_KINDS_C : IDLE_KINDS;
  const idleKinds = isText
    ? [...baseIdleKinds.filter(k => k.id === 'none' || k.id === 'float'),
       {id:'grid-wave',name:'波浪l'},{id:'lab-T-L15',name:'波浪ll'},
       ...baseIdleKinds.filter(k => !['none','float','grid-wave','breathe','symbol-breathe2'].includes(k.id)),
       ...selectedKinds('text','idle').filter(k => k.code !== 'T-L15'),
       {id:'breathe',name:'縮放l'},{id:'symbol-breathe2',name:'縮放ll'}]
    : [...(c.sym ? baseIdleKinds.filter(k => ['none','float','breathe','symbol-breathe2'].includes(k.id)) : baseIdleKinds),
       ...(labTarget ? selectedKinds(labTarget, 'idle') : [])];
  const fl = c.fancy ? fancyMotionLists(c.fancy, kinds as { id: string; name: string }[], idleKinds as { id: string; name: string }[], (id, name) => ({ id, name })) : null;
  if (fl) return fl as { kinds: typeof kinds; idleKinds: typeof idleKinds };
  return { kinds, idleKinds };
};

/** 這個元素整段動畫在什麼時候結束（排時間軸用） */
export const moEnd = (cfg: MoCfg) => cfg.in === 'none' ? 0 : cfg.delay + (isFancyMotion(cfg.in) ? fancyEntryDur(cfg.dur) : cfg.dur);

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

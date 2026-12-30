/* 從 components/ImageEditor.tsx 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { freshGrade, isGradeIdentity, makeGrade, applyGrade, type ColorGrade } from './colorGrade';
import { isNative } from './native';
import { type RawLook } from './nativeCamera';
import { pickGlow } from './glowFx';
import { loadCachedLut, saveCachedLut } from './lutStore';
import { repairLutAtlas, needsLutAtlasRepair, LUT_ATLAS_REPAIR_REVISION } from './lutAtlasRepair';
import { type BakedLut } from './lutBake';
import { FX_DEFS, FX_DEFAULTS, type FxDef } from './glEffects';
import { isPhotoInteractionBusy } from './photoInteractionIdle';
import { orderEffectCards } from './effectDisplayOrder';
import { effectDetailIcon } from './effectDetailIcons';
import { makeHslFast } from './maskColour';
import { type MaskSnap, type MaskType } from './masks';
import { GeoParams } from './compose';
import type { RequestExit } from '../types';
import { processPixels, sharpenDetailRows } from './photoPixelCore';
import { makeToneStage, applyToneStage, applySaturation, makeToneFast, vibranceGain } from './photoToneMath';
import { type EditorParams, DEFAULT_CURVES, DEFAULT_PARAMS } from './editorParams';
export { hslToRgb, SRC_IDS, IDENTITY_BASE_LUT, IDENTITY_CURVE_LUTS, filmBakeRun, precomputeSharpenDetail, patternIds, generateNoisePattern } from './editorPixels';
export { LUT_CACHE, LUT_LOADING, LUT_IN_FLIGHT, THUMB_DPR, type ThumbEntry, compareBitmaps, comparePending, compareOrder, prepareCompareBitmap, dropCompareBitmaps, thumbWorkerLuts, qaStat, type PreThumbs, preThumbPx, thumbsAlike, loadLutIntoCache, afterPaint, runThumbChunks } from './editorThumbs';
export { DRAFT_HISTORY_MAX, isObj, safeClone, validSnap, cleanIndexed, validHistoryItem, HIST_STASH_MAX, DRAFT_OTHER_HISTORY_MAX, type HistStash, windowOf, fitHistoryToList, type HistoryItem } from './editorHistory';
export { MASK_TONE8, MASK_DITHER, maskTonePixels, applyBakedCpu } from './editorMaskPixels';
export { type Category, STUDIO_CATS, SELF_CONTAINED_TABS, type MaskDragType, type CurveChannel, type LegacyKind, type ToolDef, MASK_TOOLS, MASK_TYPES, autoMaskSupported, MASK_TYPE_TOOLS, MASK_TYPE_TOOL_LIST, MASK_GLYPH_BODY, MASK_GLYPH_URL, MASK_GLYPH_ICON, COLOUR_PANEL_TOOLS, isColourPanelTool, ADJUST_TOOLS, SOFT_LIGHT_TOOLS, HALATION_TOOLS, GRAIN_TOOLS, NO_EFFECT_PARAMS, EFFECT_TOOLS, EFFECT_AMOUNT, effectAmountId, EFFECT_OWN_KEYS, hasLiveEffect, glowOnly, EFFECT_ALL_KEYS, resetAllEffectParams, EFFECT_DETAIL_CAT, FX_OWNER, FX_TOOLS, FX_ROOT_PARAM, LEAK_TOOLS } from './editorTools';
export { RAW_TOOL, rawKeyOf, type Point, type Curves, type EditorParams, type HslBand, type HslAdjust, HSL_BANDS, HSL_MAX_HUE_SHIFT, HSL_MAX_SAT, HSL_MAX_LUM, HSL_CENTERS, HSL_SLIDERS, DEFAULT_HSL, isHslIdentity, DEFAULT_CURVES, toneSig, DEFAULT_PARAMS, withDefaults } from './editorParams';

/* iPhone 的照片選擇器關掉之後，Safari 偶爾會把整頁捲動一點點（朝著那個看不見的檔案輸入框）。
   人像／仿色的照片是照「之前量好的螢幕位置」擺的，頁面一捲就整張錯位 —— 選完圖馬上捲回原位，
   選擇器收起的動畫結束後再確認一次 */
export const resetPageScroll = () => {
  const fix = () => {
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    const se = document.scrollingElement as HTMLElement | null;
    if (se && (se.scrollTop || se.scrollLeft)) { se.scrollTop = 0; se.scrollLeft = 0; }
  };
  fix(); requestAnimationFrame(fix); setTimeout(fix, 350);
};

/**
 * 每一顆濾鏡點下去時的預設強度。
 *
 * 這件事本來是靠比對檔名決定的（url.includes('IMG_9026') 之類）。
 * 濾鏡檔改名成 f1…f23 之後那些比對就通通對不上，所有濾鏡都變成 100 ——
 * 看起來就是「每一顆都比較濃」。改成直接用濾鏡 id 對照，
 * 以後換檔名、換圖床都不會再影響到強度。
 *
 * 沒列在這裡的就是 100。
 */
/* 這份表搬到 utils/photoFx 共用了 —— 拼圖那邊挑同一顆濾鏡要有同樣的濃淡。
   這裡沿用同一份（見檔頭的 import），行為一個字都沒有變。 */


export interface ImageEditorProps {
  /** 從歷史紀錄點開來的那一筆的 key。再記一次的時候沿用它＝更新同一筆 */
  histKey?: string | null;
  imageSrc: string;
  /** 批量編輯：這次匯入的所有照片。沒給或只有一張時，就是一般的單張介面。 */
  batchSrcs?: string[];
  /** 批量編輯裡按「新增」：再挑照片接進來 */
  onAddPhotos?: () => void;
  lutList: { id: string, name: string, url: string }[];
  onSave: (newSrc: string) => void;
  onCancel: (keepDraft?: boolean) => void;
  onHome?: () => void;
  onRequestExit?: RequestExit;
  onImportNew?: () => void;
  originalFile?: File | null;
  /** 接續上次時把存下來的參數餵回來（跳出應用再回來用的） */
  initialState?: { params?: EditorParams; geo?: GeoParams; selectedLutIdx?: number; fx?: any; history?: { items: any[]; idx: number }; batch?: any; __histKey?: string | null } | null;
  /** 只有主頁直接進入的獨立編輯器使用：縮短底部分頁列的空白，但保留完整圖標與文字。 */
  compactBottomBar?: boolean;
  /** 主頁進來的編輯：分類列可以左右滑，多了模板、人像、仿色、文字、圖形、符號、圖片 */
  fullTabs?: boolean;
  /** 開機預熱用的隱形編輯器：完全不碰草稿（以前它每秒自動存檔，會用預熱小圖蓋掉使用者真正的草稿、
      還把「有草稿」的標記刪掉 —— 首頁問了「繼續編輯」，按下去卻什麼都讀不到） */
  prewarm?: boolean;
  /** 這張有 RAW（相機底片模式拍的）：曝光、色溫、色調、高光、陰影改由原生在 RAW 的資料上做（16 位元、保留亮部），
      沖出來的圖當底圖，其他調整照舊疊在上面；存檔時由原生從 RAW 原尺寸重新沖 */
  raw?: { path: string; protectEV: number; look: RawLook | null; editLut?: number } | null;
  /** 批量裡的 RAW：照片網址 → 它的 RAW 檔。這幾張的曝光、色溫、色調、高光、陰影一樣在 RAW 上做 */
  rawMap?: Record<string, { path: string; protectEV: number; look: RawLook | null; editLut?: number }>;
  /** 存檔時印上的日期戳記（相機拍的有日期的照片：編輯的是沒印日期的那張） */
  stampDate?: string;
}

export interface BufferSet {
    /** 交給顏色那一段的像素：沒有發光類特效時就是原圖；有的話是「原圖＋光」
        （見 syncGlowSource）。 */
    source: Uint8ClampedArray | null;
    /** 原圖本身（第一次需要時從 source 記下來） */
    original?: Uint8ClampedArray | null;
    /** source 目前是哪一組發光參數算出來的（'' ＝ 原圖） */
    glowKey?: string;
    dest: Uint8ClampedArray | null;
    shared: Uint8ClampedArray | null;
    lutted: Uint8ClampedArray | null;
    lut0: Uint8ClampedArray | null;
    lut100: Uint8ClampedArray | null;
    temp: Uint8ClampedArray | null;
    sharpenDetail: Int8Array | null;
    w: number;
    h: number;
}

export interface FastSliderProps {
    value: number; min: number; max: number; step: number; 
    toolId: string; label: string; snapZero: boolean;
    onUpdate: (id: string, val: number) => void;
    onInteractStart: () => void;
    onInteractEnd: () => void;
    onReset: (e: any, id: string) => void;
    onValueClick?: (id: string) => void;
    disabled?: boolean;
    softActive?: boolean;
    onToggleSoft?: () => void;
    blurActive?: boolean;
    onToggleBlur?: () => void;
    grainActive?: boolean;
    onToggleGrain?: () => void;
    halationActive?: boolean;
    onToggleHalation?: () => void;
    maskShowOverlay?: boolean;
    onToggleMaskOverlay?: () => void;
    onClearMask?: () => void;
    isMaskCategory?: boolean;
    /** 遮色片還沒建立：按鈕照樣顯示，但不能按 */
    maskLocked?: boolean;
    /** 排得緊一點：HSL 一次要放三根，用原本的間距會把下面的工具列擠出畫面 */
    compact?: boolean;
    /** 有細項可以調的話，數值右邊會多一顆編輯鍵，按了展開那個特效的全部滑桿 */
    onEdit?: () => void;
    /** 更緊：特效細項一次要排到四排、而且兩根並排。
        除了字級與軌道高度再收一點，最重要的是左右不外擴 ——
        一般的滑桿刻意向外多長 32px 讓手指可以按到螢幕邊緣，
        兩根並排時那個外擴會互相重疊，中間就會按錯根。 */
    dense?: boolean;
}

export const formatExifDate = (rawDateStr: string): string => {
  if (!rawDateStr || rawDateStr === '未知' || rawDateStr === '-') return '-';
  // 標準 EXIF 日期格式是 YYYY:MM:DD HH:MM:SS 或類似格式
  const regex = /^(\d{4})[-:](\d{2})[-:](\d{2})\s+(\d{2}):(\d{2})/;
  const match = rawDateStr.trim().match(regex);
  if (match) {
    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    const day = parseInt(match[3], 10);
    const hour = parseInt(match[4], 10);
    const minute = match[5];
    
    let period = '';
    let displayHour = hour;
    if (hour === 0) {
      period = '凌晨';
      displayHour = 12;
    } else if (hour < 5) {
      period = '凌晨';
      displayHour = hour;
    } else if (hour < 8) {
      period = '早上';
      displayHour = hour;
    } else if (hour < 11) {
      period = '上午';
      displayHour = hour;
    } else if (hour < 13) {
      period = '中午';
      displayHour = hour;
    } else if (hour < 18) {
      period = '下午';
      displayHour = hour - 12;
    } else {
      period = '晚上';
      displayHour = hour - 12;
    }
    
    return `${year}年${month}月${day}日 ${period}${displayHour}:${minute}`;
  }
  
  try {
    const date = new Date(rawDateStr.replace(/:/g, (match, offset) => offset < 10 ? '-' : ':'));
    if (!isNaN(date.getTime())) {
      const year = date.getFullYear();
      const month = date.getMonth() + 1;
      const day = date.getDate();
      const hour = date.getHours();
      const minute = String(date.getMinutes()).padStart(2, '0');
      
      let period = '';
      let displayHour = hour;
      if (hour === 0) {
        period = '凌晨';
        displayHour = 12;
      } else if (hour < 5) {
        period = '凌晨';
        displayHour = hour;
      } else if (hour < 8) {
        period = '早上';
        displayHour = hour;
      } else if (hour < 11) {
        period = '上午';
        displayHour = hour;
      } else if (hour < 13) {
        period = '中午';
        displayHour = hour;
      } else if (hour < 18) {
        period = '下午';
        displayHour = hour - 12;
      } else {
        period = '晚上';
        displayHour = hour - 12;
      }
      return `${year}年${month}月${day}日 ${period}${displayHour}:${minute}`;
    }
  } catch (e) {}

  return rawDateStr;
};

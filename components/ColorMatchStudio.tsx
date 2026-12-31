import { qaExpose } from '../utils/qaExpose';
import { StudioLookLayer, type StudioLook, type StudioLookApi } from './StudioLook';
import { ZoomDriver } from '../utils/zoomDriver';
import { slideBack, revealBack } from '../utils/pageTransition';
import { dropImgOnUnmount } from '../utils/imgRelease';
import { canvasToUrl, revokeUrl, revokeUrlsLater } from '../utils/blobUrl';
import { BusyLayer, HeldBusy, afterBusyPainted } from './BusyLayer';
import { safeSize } from '../utils/exportLimits';
import { fullResFromProcessed, originalAt, requireFullSize } from '../utils/fullResExport';
/** 讀出畫布像素（GPU 畫布先複製到一般畫布再讀） */
const readPixels = (c: HTMLCanvasElement): Uint8ClampedArray | null => {
  try {
    const t = document.createElement('canvas'); t.width = c.width; t.height = c.height;
    const g = t.getContext('2d', { willReadFrequently: true })!; g.drawImage(c, 0, 0);
    const d = g.getImageData(0, 0, t.width, t.height).data; t.width = t.height = 0; return d;
  } catch { return null; }
};
import { editorTurn } from '../utils/editorWarmup';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { saveDraft, saveExitDraft, saveExportProject, markEditableProjectSaved } from '../utils/toolDraft';
import type { RequestExit } from '../types';
import { ChevronLeft } from 'lucide-react';
import { Icon } from './Icon';
import { SaveButton } from './SaveButton';
import { BusySpinner } from './BusySpinner';
import { ExportActionLift } from './ExportActionLift';
import { canExportHeic, exportHeic, exportHeicFromUrl } from '../utils/heicExport';
import { PREMIUM_GLASS, SAVE_MENU_GLASS, SAVE_MENU_BUTTON } from '../utils/premiumGlass';
import { openGlassMenu, nativeDialog, tell } from '../utils/nativeGlass';
import { useNativeOver } from '../utils/nativeOver';
import { flushSync } from 'react-dom';
import { nativeFinish } from '../utils/nativeFinish';
import { isNative } from '../utils/native';
import {useStandaloneToolViewport,standaloneToolViewportCSS} from '../utils/useStandaloneToolViewport';
import { useAlignPad, ALIGN_FILL_CSS, useOriginalImage, drawOriginalInto, centerViewToShared, sharedToCenterView, type AlignRect, type StudioViewApi } from './studioAlign';
import {
  METHODS, METHOD_LABEL, Method,
  sampleRgb, bakeFor, applyLut, Lut3D,
} from '../utils/colorTransfer';
import { LutRenderer } from '../utils/lutGl';
import { useStudioGeo } from './studioGeo';
import type { GeoParams } from '../utils/compose';
import type { StudioResult } from './BeautyStudio';
import { packWeight, buildHueProtectFrom } from '../utils/protectMask';
import { buildSkinMap, skinWeight, withoutSkin, type SkinMap } from '../utils/skinProtect';
import { releaseStillFaces } from '../utils/faceStill';
import { aiColorMatchLut, warmAiColorMatch, cancelAiColorMatch, type AiEngine } from '../utils/aiColorMatch';
import { hasNativeColorMatch } from '../utils/nativeColorMatch';
import { sampleMaskAt } from '../utils/colorTransfer';
import { useMatchRefs, addMatchRefs, removeMatchRef } from '../utils/matchRefs';
/** 仿色做法：統計法三種＋AI（CAP-VSTNet 學成 LUT，見 utils/aiColorMatch） */
/** 濾鏡卡片（styles.css 的 look-card，64×76）那條弧線往內縮半個像素：1px 的框剛好貼著卡片邊 */
const LOOK_CARD_IN = 'M9.172 .5L54.828 .5C57.42 .5 58.7 .5 59.82 .87L60.04 .92C61.45 1.43 62.57 2.55 63.08 3.96L63.13 4.18C63.5 5.3 63.5 6.58 63.5 9.172L63.5 66.828C63.5 69.42 63.5 70.7 63.13 71.82L63.08 72.04C62.57 73.45 61.45 74.57 60.04 75.08L59.82 75.13C58.7 75.5 57.42 75.5 54.828 75.5L9.172 75.5C6.58 75.5 5.3 75.5 4.18 75.13L3.96 75.08C2.55 74.57 1.43 73.45 .92 72.04L.87 71.82C.5 70.7 .5 69.42 .5 66.828L.5 9.172C.5 6.58 .5 5.3 .87 4.18L.92 3.96C1.43 2.55 2.55 1.43 3.96 .92L4.18 .87C5.3 .5 6.58 .5 9.172 .5Z';
type Pick = Method | 'cap';
const PICK_LABEL = (m: Pick) => (m === 'cap' ? '專業' : METHOD_LABEL[m]);
const AI_ENGINE: Partial<Record<Pick, AiEngine>> = { cap: 'cap' };
const isAi = (m: Pick) => !!AI_ENGINE[m];
const warmFor = (m: Pick) => { const e = AI_ENGINE[m]; if (e) warmAiColorMatch(e); };
/** 強度上限：兩種做法都到 150（比參考圖再更進一步）。上限不一樣的話，切換時滑桿會先被夾到小的那個、再跳回來 */
const STRENGTH_MAX = 150;

interface Props {
  /** 要調色的照片 */
  imageSrc: string;
  /** 嵌在編輯器裡：照片目前的構圖（畫面照構圖顯示，見 studioGeo） */
  geo?: GeoParams | null;
  onCancel: (keepDraft?: boolean) => void;
  onRequestExit?: RequestExit;
  onHome: () => void;
  /** 換一張要調色的照片 */
  onImportNew: () => void;
  /** （舊的）交給外面開檔案選擇器：現在參考圖庫在工具自己裡面（見 utils/matchRefs），這個不再用 */
  onPickReference?: () => void;
  /** 外面指定的參考圖（從歷史紀錄點回來時） */
  referenceSrc?: string | null;
  referenceLoading?: boolean;
  /** 從首頁的歷史紀錄點回來時，把當時的參數餵回來 */
  initialState?: any;
  onSendToEditor?: (dataUrl: string) => void;
  /** 嵌在「編輯」的「仿色」分頁裡：不佔整個畫面、不導出，上面一列換成「取消／完成」，
      編輯器切分頁時呼叫 commitRef 拿成品（還沒選參考圖就是 null） */
  embedded?: {
    isVisible?: () => boolean;
    previewFor?: (src: string, w: number, h: number) => ImageData | null;
    commitRef: React.MutableRefObject<(() => StudioResult | null) | null>;
    onDone: (res: StudioResult | null) => void;
    onCancel: () => void;
    onSave?: () => void;
    onMore?: (el?: HTMLElement | null) => void;
    onBack?: () => void;
    /** 編輯器自己的復原、重做：仿色這一頁的步驟都退完了，再往前就退編輯器的 */
    onUndo?: () => void;
    onRedo?: () => void;
    getOriginalSrc?: () => string | null;
    viewApi?: React.MutableRefObject<Record<string, StudioViewApi | undefined>>;
  };
  /** 嵌在編輯器裡：編輯器預覽圖在螢幕上的框，照片擺在一模一樣的位置 */
  align?: AlignRect | null;
  /** 嵌在編輯器裡：照片第一次真的畫到畫面上了（見 BeautyStudio 的同名參數） */
  onPainted?: () => void;
  /** 嵌在編輯器裡：目前套的濾鏡、調節、特效（只管顯示，見 StudioLook） */
  look?: StudioLook | null;
  onLookReady?: (on: boolean) => void;
  /** 嵌在編輯器裡：編輯器自己還能不能復原、重做 */
  canUndoHost?: boolean;
  canRedoHost?: boolean;
}

/* iPhone 的照片選擇器關掉之後 Safari 偶爾會把整頁捲一點點（照片是照量好的螢幕位置擺的，一捲就錯位）：捲回原位 */
const fixPageScroll = () => {
  const fix = () => {
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    const se = document.scrollingElement as HTMLElement | null;
    if (se && (se.scrollTop || se.scrollLeft)) { se.scrollTop = 0; se.scrollLeft = 0; }
  };
  fix(); requestAnimationFrame(fix); setTimeout(fix, 350);
};

const PREVIEW_MAX = 1800;
// 色表取樣保留原有的 1400 → 900 路徑，預覽解析度不參與色表統計。
const SAMPLE_MAX = 1400;
const STAT_MAX = 900;   // 統計用的縮圖，再大也不會更準

const loadImage = (src: string) => new Promise<HTMLImageElement>((res, rej) => {
  const im = new Image();
  if (!src.startsWith('blob:') && !src.startsWith('data:')) im.crossOrigin = 'anonymous';
  /* iPhone 上大照片 onload 時常常「還沒真的解碼」：這時候 drawImage 會畫出一片空白（不會報錯）。
     等 decode() 完成才交出去；decode 失敗（少數舊系統）就照舊用 */
  im.onload = () => { if (im.decode) im.decode().then(() => res(im), () => res(im)); else res(im); };
  im.onerror = rej;
  im.src = src;
});
/** 畫布上是不是真的有畫面（取正中間與四分之一處幾個點；讀不到像素就當作有） */
/** 讀照片像素；讀出來整片空白（WebKit 上 <img> 畫進畫布偶爾如此）就改成直接讀檔、用 createImageBitmap 解碼再讀 */
const safePixels = async (img: HTMLImageElement, max: number): Promise<ImageData> => {
  const d = toImageData(img, max);
  if (!blankData(d) || typeof createImageBitmap !== 'function') return d;
  try {
    const bmp = await createImageBitmap(await (await fetch(img.src)).blob());
    try { const d2 = toImageData(img, max, bmp); return blankData(d2) ? d : d2; } finally { bmp.close(); }
  } catch { return d; }
};
const blankData = (d: ImageData) => { for (let i = 3; i < d.data.length; i += 4 * 997) if (d.data[i]) return false; return true; };
const hasPixels = (c: HTMLCanvasElement) => {
  try {
    const g = c.getContext('2d', { willReadFrequently: false });
    if (!g || !c.width || !c.height) return false;
    for (const [fx, fy] of [[.5, .5], [.25, .25], [.75, .75], [.25, .75], [.75, .25]]) {
      if (g.getImageData(Math.floor(c.width * fx), Math.floor(c.height * fy), 1, 1).data[3] > 0) return true;
    }
    return false;
  } catch { return true; }
};

/** img：要讀的照片；from：實際拿來畫的來源（同一張照片用別的方式解碼出來的點陣圖，見 plainBmpRef） */
const toImageData = (img: HTMLImageElement, max: number, from: CanvasImageSource = img): ImageData => {
  const s = Math.min(1, max / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const w = Math.max(1, Math.round((img.naturalWidth || img.width) * s));
  const h = Math.max(1, Math.round((img.naturalHeight || img.height) * s));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.imageSmoothingQuality = 'high';
  x.drawImage(from, 0, 0, w, h);
  try { return x.getImageData(0, 0, w, h); }
  finally { c.width = c.height = 0; }
};

export const ColorMatchStudio: React.FC<Props> = ({
  imageSrc, onCancel, onHome, onImportNew, referenceSrc: referenceProp = null, onSendToEditor,
  initialState, onRequestExit, referenceLoading: referenceLoadingProp=false, embedded, align, onPainted, geo, look, onLookReady,
 canUndoHost, canRedoHost }) => {
  /* 參考圖庫：很多張、隨時切換、可刪除，離開或換照片都還在（見 utils/matchRefs） */
  const refs = useMatchRefs();
  const [referenceSrc, setReferenceSrc] = useState<string | null>(referenceProp);
  useEffect(() => { if (referenceProp) setReferenceSrc(referenceProp); }, [referenceProp]);
  const [refAdding, setRefAdding] = useState(false);
  const referenceLoading = referenceLoadingProp || refAdding;
  const refInputRef = useRef<HTMLInputElement>(null);
  const onRefFiles = async (files: File[]) => {
    if (!files.length) return;
    setRefAdding(true);
    try { const added = await addMatchRefs(files); const u = added[0]?.url; if (u && u !== referenceSrc) { setBusy(true); setReferenceSrc(u); } }   // 轉圈接著轉，不要收掉再重新出現
    finally { setRefAdding(false); }
  };
  /* 刪參考圖：按下「刪除」的那一格就從畫面上拿掉（先在這裡藏起來，資料庫那邊背景再刪），不等任何非同步的步驟 */
  const [hiddenRefs, setHiddenRefs] = useState<Set<string>>(() => new Set());
  const deleteRef = (id: string, url: string) => {
    flushSync(() => setHiddenRefs(prev => new Set(prev).add(id)));
    void removeMatchRef(id);
    /* 刪的是正在仿的那張：仿色整個停下來（AI 那段也關掉），轉圈一起收掉 */
    if (referenceSrc === url) { setReferenceSrc(null); cancelAiColorMatch(); setBusy(false); setAiBusy(false); }
  };
  /* 長按參考圖：0.5 秒 → 震一下 → 原生詢問框「刪除／取消」。手指移動超過 10px 當作在左右捲，不算長按 */
  const refPress = useRef<{ id: string; x: number; y: number; timer: number; fired: boolean } | null>(null);
  const askDeleteRef = (id: string, url: string) => {
    void nativeDialog({ title: '刪除這張參考圖？', buttons: [{ id: 'delete', title: '刪除', role: 'primary' }, { id: 'cancel', title: '取消' }], style: 'dark' })
      .then(r => {
        if (r === 'delete') deleteRef(id, url);
        else if (r === null && window.confirm('刪除這張參考圖？')) deleteRef(id, url);   // 網頁版沒有原生框
      });
  };
  const refPressStart = (id: string, url: string, e: React.PointerEvent) => {
    if (refPress.current) window.clearTimeout(refPress.current.timer);
    const p = { id, x: e.clientX, y: e.clientY, timer: 0, fired: false };
    p.timer = window.setTimeout(() => { p.fired = true; void import('../utils/haptics').then(m => m.haptic('press')).catch(() => {}); askDeleteRef(id, url); }, 500);
    refPress.current = p;
  };
  const refPressMove = (e: React.PointerEvent) => {
    const p = refPress.current;
    if (p && !p.fired && (Math.abs(e.clientX - p.x) > 10 || Math.abs(e.clientY - p.y) > 10)) { window.clearTimeout(p.timer); refPress.current = null; }
  };
  const refPressEnd = () => { const p = refPress.current; if (p && !p.fired) { window.clearTimeout(p.timer); refPress.current = null; } };
  const [srcImg, setSrcImg] = useState<HTMLImageElement | null>(null);
  const srcImgRef = useRef(srcImg); srcImgRef.current = srcImg;

  /** 同一張照片用另一條路解碼出來的點陣圖（直接讀檔 → createImageBitmap，已縮到預覽大小）。
      Safari／App（WebKit）上，把 <img> 畫進畫布有時候整片空白、不報錯也不會好；
      這條路是 WebKit 最穩的解碼方式，沒選參考圖時的畫面優先用它 */
  const plainBmpRef = useRef<{ img: HTMLImageElement; bmp: ImageBitmap } | null>(null);
  /** 那張點陣圖解碼中的 promise（仿色要用照片像素時先等它，最多幾秒） */
  const plainBmpWaitRef = useRef<{ img: HTMLImageElement; p: Promise<void> } | null>(null);
  /** 讀照片像素：有另一條路解出的點陣圖就用它（WebKit 上 <img> 畫進畫布可能整片空白） */
  const pixelsOf = (im: HTMLImageElement, max: number) => {
    const pb = plainBmpRef.current;
    return toImageData(im, max, pb && pb.img === im ? pb.bmp : im);
  };
  const waitBmp = async (im: HTMLImageElement) => {
    if (typeof createImageBitmap !== 'function' || plainBmpRef.current?.img === im) return;
    // 只在需要取樣時建立舊尺寸副本，不讓背景解碼結果覆蓋已顯示的清晰預覽。
    if (plainBmpWaitRef.current?.img !== im) {
      const k = Math.min(1, SAMPLE_MAX / Math.max(im.naturalWidth, im.naturalHeight));
      const p = fetch(im.src).then(r => r.blob()).then(b => createImageBitmap(b, {
        resizeWidth: Math.max(1, Math.round(im.naturalWidth * k)),
        resizeHeight: Math.max(1, Math.round(im.naturalHeight * k)), resizeQuality: 'high',
      }).catch(() => createImageBitmap(b))).then(bmp => {
        if (!cmAliveRef.current || srcImgRef.current !== im) { bmp.close(); return; }
        plainBmpRef.current?.bmp.close();
        plainBmpRef.current = { img: im, bmp };
      }).catch(() => {});
      plainBmpWaitRef.current = { img: im, p };
    }
    await Promise.race([plainBmpWaitRef.current.p, new Promise(r => setTimeout(r, 5000))]);
  };
  const sg = useStudioGeo(embedded ? geo : null, srcImg ? srcImg.naturalWidth || srcImg.width : 0, srcImg ? srcImg.naturalHeight || srcImg.height : 0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [refImg, setRefImg] = useState<HTMLImageElement | null>(null);
  const refImgRef = useRef(refImg); refImgRef.current = refImg;
  /* 12/8 深夜：左下角「替換原始圖片」只有 44 點，以前直接放原圖（1200 萬像素整張解碼 47MB 一直留著）→ 做一張 132px 的小圖 */
  const [replaceThumb, setReplaceThumb] = useState('');
  useEffect(() => {
    if (embedded || !imageSrc) return;
    let alive = true;
    void (async () => {
      try {
        const blob = await (await fetch(imageSrc)).blob();
        const bmp = await createImageBitmap(blob);
        const k = 132 / Math.min(bmp.width, bmp.height), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
        const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
        const url = c.toDataURL('image/jpeg', 0.85); c.width = c.height = 0;
        if (alive) setReplaceThumb(url);
      } catch { if (alive) setReplaceThumb(imageSrc); }
    })();
    return () => { alive = false; };
  }, [imageSrc, embedded]);
  const [preview, setPreview] = useState<ImageData | null>(null);
  const previewRef = useRef(preview); previewRef.current = preview;
  const [luts, setLuts] = useState<Record<string, Lut3D> | null>(null);
  const [busy, setBusy] = useState(false);
  /** 正在算的是專業（AI）那一種：加載文字不一樣 */
  const [aiBusy, setAiBusy] = useState(false);
  /* 預設用專業（AI）；快速排在後面 */
  const [picked, setPicked] = useState<Pick>('cap');
  const pickedRef = useRef<Pick>('cap'); pickedRef.current = picked;
  /** 目前是不是已經有仿色結果在畫（有的話「原圖補畫」就不能再蓋上去） */
  const lutsPickedRef = useRef(false); lutsPickedRef.current = !!luts?.[picked];
  useEffect(() => { warmFor('cap'); }, []);   // 先把專業的模型下載進快取（不載進記憶體）
  /** AI 模式：亮度也跟著換 */
  const keepL = isAi(picked) ? 0 : 1;
  /** SA-LUT：第二顆 LUT 與情境圖（逐點混合） */
  /* 兩種做法各記各的強度，直接從「現在選哪個」查出來：切換的那一格，做法和強度一定是同一組。
     以前是先換做法、下一格才補上那個做法的強度，快速來回切時滑桿和照片會一直跳 */
  const [strengths, setStrengths] = useState<Record<string, number>>({});
  const strength = strengths[picked] ?? 100;
  const setStrength = (v: number, of: Pick = pickedRef.current) => setStrengths(m => m[of] === v ? m : { ...m, [of]: v });
  const strengthInputRef = useRef<HTMLInputElement>(null);
  const strengthTextRef = useRef<HTMLSpanElement>(null);
  /** v：最後一次拖到的值；pending：還沒存回狀態。兩件事分開記 ——
      存回狀態時不能把 v 清成 -1：剛好排在後面的那一格會用 -1 去畫（＝強度 0＝原圖），點一下或突然停下就會閃成原圖 */
  const liveStrengthRef = useRef<{ v: number; pending: boolean; raf: number; timer: number }>({ v: 100, pending: false, raf: 0, timer: 0 });
  const paintRef = useRef<(s?: number) => void>(() => {});
  /** 拖滑桿的每一格：數字直接改、下一格畫面 GPU 重畫一次（一格最多一次） */
  const liveStrength = (v: number) => {
    const L = liveStrengthRef.current;
    L.v = v; L.pending = true;
    if (strengthTextRef.current) strengthTextRef.current.textContent = String(v);
    if (!L.raf) L.raf = requestAnimationFrame(() => { L.raf = 0; paintRef.current(L.v); });
    window.clearTimeout(L.timer);
    L.timer = window.setTimeout(commitStrength, 250);   // 停下來一下也存（放手的事件偶爾會漏）
  };
  const commitStrength = () => {
    const L = liveStrengthRef.current;
    window.clearTimeout(L.timer);
    if (L.pending) {
      L.pending = false;
      // 拖回原值時 React 不會重畫，仍須驗證最後顯示的一格。
      if (!L.raf && L.v === strengthNowRef.current) paintRef.current(L.v);
      setStrength(L.v);
    }
  };
  // 狀態從別的地方改了（換做法、還原紀錄）：滑桿跟數字跟上（畫面更新前就換好，不會先看到舊的）
  useLayoutEffect(() => {
    const el = strengthInputRef.current;
    if (liveStrengthRef.current.pending) return;
    liveStrengthRef.current.v = strength;
    if (el && Number(el.value) !== strength) el.value = String(strength);
    if (strengthTextRef.current) strengthTextRef.current.textContent = String(strength);
  }, [strength]);
  /* 專業／快速：App 裡是主頁底部同一種系統玻璃分頁列（可以按住拖到另一顆） */
  const methodsRef = useRef<HTMLDivElement>(null);
  const methodsNative = useNativeOver(embedded ? 'match-methods-edit' : 'match-methods', true, refs.length > 0, () => methodsRef.current);
  const strengthNowRef = useRef(100); strengthNowRef.current = strength;
  /** 換做法：正在拖、還沒存回的強度先記在原本那個做法上，再換 */
  const choose = (m: Pick) => { if (m === pickedRef.current) return; const L = liveStrengthRef.current; window.clearTimeout(L.timer); if (L.raf) { cancelAnimationFrame(L.raf); L.raf = 0; } if (L.pending) { L.pending = false; setStrength(L.v); } warmFor(m); setPicked(m); };
  const [finalUrl, setFinalUrl] = useState<string | null>(null);
  const [finalPreview, setFinalPreview] = useState<string | null>(null);
  const finalPreviewRef = useRef<string | null>(null);
  const [exportFormat, setExportFormat] = useState<'jpg' | 'png' | 'heic'>('png');
  const [formatOpen, setFormatOpen] = useState(false);
  const formatMenuRef = useRef<HTMLDivElement>(null);
  const saveFailed = () => { void tell('儲存失敗，請再試一次'); };
  qaExpose({ matchSaveFailed: saveFailed });
  useEffect(() => {
    if (!formatOpen) return;
    const outside = (e: PointerEvent) => {
      if (!formatMenuRef.current?.contains(e.target as Node)) setFormatOpen(false);
    };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setFormatOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [formatOpen]);
  /* 成品是 blob 網址：換新的之前先回收，離開時也要回收 */
  const savedProjectRef = useRef<{id:string;output:string|null}|null>(null);
  const finalUrlRef = useRef<string | null>(null);
  const putFinal = useCallback((u: string) => {
    revokeUrl(finalUrlRef.current);
    finalUrlRef.current = u;
    setFinalUrl(u);
  }, []);
  /* 離開時晚一點再回收：導出紀錄的縮圖與分享用的檔案都是非同步去讀這個
     網址的，按下儲存後馬上離開的話會來不及讀完。 */
  // 計時器在 utils/blobUrl 裡跑：寫在這裡的話會抓住整個元件（所有像素），離開後 15 秒都放不掉
  useEffect(() => () => revokeUrlsLater([finalUrlRef.current, finalPreviewRef.current], 15000), []);
  /* 離開仿色：找臉的模型關掉（不然整個 App 開著的期間都佔著它的 WebAssembly 記憶體） */
  useEffect(() => () => releaseStillFaces(), []);
  const [saving, setSaving] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /* 離開仿色時把畫面那張畫布縮成 0：元素已經拿掉了，像素卻要等不確定的回收才放
     （實機紀錄：回主頁後還佔著 1400×1050）。用 layout effect 先記住元素，卸載時 ref 已經是 null */
  useLayoutEffect(() => { const c = canvasRef.current; return () => { if (c) c.width = c.height = 0; }; }, []);
  const stageRef = useRef<HTMLDivElement>(null);
  /* GPU 版：圖片與三顆 LUT 各上傳一次，之後換做法＝換綁貼圖、動滑桿＝改 uniform，
     每次更新就只有一個 draw call。沒有 WebGL2 就退回 CPU 版。 */
  const glRef = useRef<LutRenderer | null>(null);
  const glWeightRef = useRef<unknown>(null);
  /* 膚色保護（見 utils/skinProtect）：找到臉、學這個人的膚色，算出一張「皮膚圖」。
     原圖的皮膚圖跟參考圖無關，換參考圖不用重算；沒有臉就是全 0（完全不保護）。 */
  const skinRef = useRef<{ img: HTMLImageElement; map: SkinMap; hue: { w: number; h: number; weight: Float32Array } | null } | null>(null);
  const weightRef = useRef<{ w: number; h: number; weight: Float32Array } | null>(null);
  /** 套用時的保護權重（沒有就 null） */
  const useWeight = useCallback(() => weightRef.current, []);
  const glReadyRef = useRef(false);
  /** 用 state 是為了讓備援畫布真的被藏起來（ref 改了不會重繪） */
  const [glReady, setGlReady] = useState(false);
  /* GPU 只負責算，畫面上看到的永遠是同一張一般畫布（canvasRef）：GPU 算完直接複製過去。
     不把 GPU 畫布本身掛上去顯示 —— iPhone 的 Safari 擺 WebGL 畫布的位置跟一般畫布差零點幾個像素，
     導入參考圖（換成 GPU 畫布顯示）之後，前後對比、切換分頁時照片就看得出在動。 */
  const present = (verify = true) => {
    const gl = glRef.current, cvs = canvasRef.current;
    if (!gl || !cvs) return;
    /* 拖滑桿途中而且套著濾鏡：看得到的是「帶濾鏡的那張」，直接從顯示卡接著畫過去，底下看不見的這張等停下來再補（少搬一次整張照片） */
    if (!verify && cvs.width === gl.canvas.width && lookApi.current?.live(gl.canvas)) return;
    if (cvs.width !== gl.canvas.width || cvs.height !== gl.canvas.height) { cvs.width = gl.canvas.width; cvs.height = gl.canvas.height; }
    const g = cvs.getContext('2d');
    if (g) { g.clearRect(0, 0, cvs.width, cvs.height); g.drawImage(gl.canvas, 0, 0); }
    /* 自我檢查：GPU 那張複製過來是空的（WebKit 偶爾會這樣），之後都改用 CPU 畫，馬上重畫一次 */
    /* 原圖本身是透明的（去背 PNG）時畫面空白是正常的，不能當成 GPU 壞掉 */
    const pv = previewRef.current;
    if (verify && pv && !blankData(pv) && !hasPixels(cvs)) { glBrokenRef.current = true; (window as any).__abaiMatchGlWhy = '複製過來是空的'; glReadyRef.current = false; requestAnimationFrame(() => paintRef.current()); }
  };
  const glBrokenRef = useRef(false);
  const lookShare = useCallback(() => glBrokenRef.current ? null : glRef.current?.canvas ?? null, []);
  /** 還沒仿色（沒選參考圖）時畫布上的樣子：直接把解碼好的原圖縮進去。
      不經過 getImageData —— iPhone 上那一步讀不到像素時（大圖、檔案來源）畫面會整個空掉，
      要等點了參考圖才出現；drawImage 一定畫得出來 */
  const drawPlain = (cvs: HTMLCanvasElement, tries = 0): void => {
    const im = srcImgRef.current;
    if (!im) return;
    const W0 = im.naturalWidth || im.width, H0 = im.naturalHeight || im.height;
    const k = Math.min(1, PREVIEW_MAX / Math.max(W0, H0));
    const w = Math.max(1, Math.round(W0 * k)), h = Math.max(1, Math.round(H0 * k));
    if (cvs.width !== w || cvs.height !== h) { cvs.width = w; cvs.height = h; }
    const g = cvs.getContext('2d');
    if (!g) return;
    g.imageSmoothingQuality = 'high';
    g.clearRect(0, 0, w, h);
    const pv = previewRef.current;
    if (pv && previewSrcRef.current === im && pv.width === w && pv.height === h) {
      g.putImageData(pv, 0, 0);
      return;
    }
    g.drawImage(im, 0, 0, w, h);
    if (tries < 480 && !hasPixels(cvs)) {
      requestAnimationFrame(() => {
        if (srcImgRef.current !== im || canvasRef.current !== cvs || lutsPickedRef.current) return;
        drawPlain(cvs, tries + 1);
      });
    }
  };
  /** CPU 版才需要：算好的結果先留著，前後對比才切得動 */
  const processedRef = useRef<ImageData | null>(null);

  /* ---- 預覽縮放 ------------------------------------------------------------
     跟創意拼圖一樣自己實作雙指縮放：react-zoom-pan-pinch 靠 touch 事件，
     跟畫布上的 pointer 事件會互搶。這裡沒有筆刷，所以規則很單純 ——
     兩指縮放，放大之後單指拖曳平移。前後對比那顆按鈕不算在內。          */
  const zoomRef = useRef<HTMLDivElement>(null);
  const [viewT, setViewT] = useState({ k: 1, tx: 0, ty: 0 });
  const viewTRef = useRef(viewT);
  /* 縮放手感跟編輯頁同一套：最小就是剛好放滿、縮過頭有阻力會彈回，放大後單指拖曳有慣性 */
  const zoomNativeOk = useRef(false);
  const zoomDrv = useRef<ZoomDriver | null>(null), lookApi = useRef<StudioLookApi | null>(null);
  const zoom = zoomDrv.current ??= new ZoomDriver({ max: 8, native: { two: false, canvas: () => lookApi.current?.canvas() ?? canvasRef.current, blocks: '[data-cm-compare],[data-cm-float]', ok: () => zoomNativeOk.current }, stage: () => stageRef.current, layer: () => zoomRef.current, photo: () => { const b = sg.boxRef.current; return b && b.getClientRects().length ? b : stageRef.current?.querySelector('[data-color-match-zoom] canvas:not(.hidden)') ?? null; }, commit: c => { viewTRef.current = c; setViewT(v => v.k === c.k && v.tx === c.tx && v.ty === c.ty ? v : c); } });
  useEffect(() => { const d = zoomDrv.current!; d.tool?.start(); return () => { d.stop(); d.tool?.stop(); }; }, []);
  const ptsRef = useRef(new Map<number, { x: number; y: number }>());

  const stageBox = () => {
    const r = stageRef.current?.getBoundingClientRect();
    if (!r) return { x: 0, y: 0, w: 1, h: 1 };
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  };
  const applyView = useCallback((k: number, tx: number, ty: number) => zoomDrv.current!.set({ k, tx, ty }), []);
  // 只在更換來源時重設。嵌入時由編輯器交接構圖，不能蓋掉剛套用的縮放。
  useEffect(() => { if (!embedded) zoomDrv.current!.set({ k: 1, tx: 0, ty: 0 }); }, [imageSrc]);

  const onStageDown = (e: React.PointerEvent) => {
    // 前後對比那顆按鈕自己有事情要做，不要被當成縮放
    if ((e.target as HTMLElement).closest('[data-cm-compare],[data-cm-float]')) return;   // 懸空的按鈕也不算
    ptsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // 抓不到指標就算了，別讓它把後面設定縮放狀態的程式碼一起中斷掉
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* 沒抓到也無所謂 */ }
    zoom.fingers([...ptsRef.current.values()]);
  };
  const onStageMove = (e: React.PointerEvent) => {
    if (!ptsRef.current.has(e.pointerId)) return;
    ptsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    zoom.move([...ptsRef.current.values()]);
  };
  const onStageUp = (e: React.PointerEvent) => {
    if (ptsRef.current.delete(e.pointerId)) zoom.fingers([...ptsRef.current.values()]);
  };

  useEffect(() => {
    const gl = LutRenderer.create();
    glRef.current = gl;
    // GPU 畫布不放進畫面（見 present）
    return () => { gl?.dispose(); glRef.current = null; };
  }, []);

  useEffect(() => {
    let active = true;
    const urgent = () => !active || !embedded || embedded.isVisible?.() !== false;
    void loadImage(imageSrc).then(async image => {
      const drop = () => { if (srcImgRef.current !== image) image.removeAttribute('src'); };   // 還沒用上就離開了：原圖（1200 萬像素約 47MB）馬上還
      if (!urgent()) await editorTurn(urgent);
      if (!active) { drop(); return; }
      const w = image.naturalWidth, h = image.naturalHeight;
      const k = Math.min(1, PREVIEW_MAX / Math.max(w, h));
      let pixels: ImageData | null = null;
      try {
        pixels = embedded?.previewFor?.(imageSrc, Math.max(1, Math.round(w*k)), Math.max(1, Math.round(h*k))) ?? null;
        if (!pixels || blankData(pixels)) pixels = await safePixels(image, PREVIEW_MAX);
      } catch { /* drawPlain 會直接畫原圖 */ }
      if (!active) { drop(); return; }
      plainBmpRef.current?.bmp.close();
      plainBmpRef.current = null;
      plainBmpWaitRef.current = null;
      skinRef.current = null;
      weightRef.current = null;
      const prev = srcImgRef.current;
      if (prev && prev !== image) setTimeout(() => {
        if (srcImgRef.current !== prev) prev.removeAttribute('src');
      }, 0);
      previewSrcRef.current = pixels && !blankData(pixels) ? image : null;
      setPreview(previewSrcRef.current ? pixels : null);
      setSrcImg(image);
    }).catch(() => {});
    return () => { active = false; };
  }, [imageSrc, embedded]);
  useLayoutEffect(() => {
    /* 沒有參考圖了（退回、刪掉）：顏色表也馬上拿掉。只清圖片不夠 —— 重做後圖片還沒解碼完又按返回時，圖片本來就是空的，仿色會留在照片上 */
    if (!referenceSrc) { setRefImg(null); setLuts(null); setBusy(false); return; }
    /* 算過的參考圖：不等圖片解碼，這一下就換上它的顏色（解碼完的那一次會直接命中快取，不會再算） */
    const hit = lutCacheRef.current.src === srcImg ? lutCacheRef.current.map.get(new URL(referenceSrc, location.href).href) : undefined;
    /* 沒算過：從這一格就開始轉圈。以前等圖片解碼完才轉，中間有幾格會先閃回沒在算的照片 */
    if (hit) { setLuts(hit); setBusy(false); } else setBusy(true);
    let active=true;loadImage(referenceSrc).then(image=>{if(active)setRefImg(image);else image.removeAttribute('src');}).catch(() => { if (active) setBusy(false); });
    return()=>{active=false;};
  }, [referenceSrc]);

  // 兩張都到齊 → 找臉、學膚色，再把每種方法各烘一顆 LUT（等久一點沒關係，要算對）
  /* 算過的參考圖：每張參考圖各留一組 LUT（標準三種＋專業那顆），切回去直接拿來用、不用重算。
     一組約 1.7MB，最多留 12 組（約 20MB），再多就丟最久沒用的那組；換了要調色的照片就整個清掉 */
  const lutCacheRef = useRef<{ src: HTMLImageElement | null; map: Map<string, Record<string, Lut3D>> }>({ src: null, map: new Map() });
  const curRefKeyRef = useRef('');
  /** 剛算好的那一組（還沒有專業那顆的話，AI 那段會接著算） */
  const luts0Ref = useRef<Record<string, Lut3D> | null>(null);
  const cacheLuts = (key: string, l: Record<string, Lut3D>) => {
    const c = lutCacheRef.current.map;
    c.delete(key); c.set(key, l);
    while (c.size > 12) c.delete(c.keys().next().value as string);
  };
  useEffect(() => {
    if (!srcImg || !refImg) { setLuts(null); if (!refImg) { setBusy(false); setAiBusy(false); } return; }
    let cancelled = false;
    if (lutCacheRef.current.src !== srcImg) lutCacheRef.current = { src: srcImg, map: new Map() };
    const refKey = refImg.src;
    curRefKeyRef.current = refKey;
    const hit = lutCacheRef.current.map.get(refKey);
    if (hit && preview && skinRef.current?.img === srcImg) {
      cacheLuts(refKey, hit);   // 移到最新
      setBusy(false);
      setLuts(hit);

      return;
    }
    setBusy(true);
    const t = window.setTimeout(async () => {
      luts0Ref.current = null;   // 出錯的話不會留著上一張的，轉圈一定收得掉
      try {
        const t0 = performance.now();
        const sw = srcImg.naturalWidth || srcImg.width, sh = srcImg.naturalHeight || srcImg.height;
        const rw = refImg.naturalWidth || refImg.width, rh = refImg.naturalHeight || refImg.height;
        if (skinRef.current?.img !== srcImg) skinRef.current = { img: srcImg, map: await buildSkinMap(srcImg, sw, sh), hue: buildHueProtectFrom(srcImg, sw, sh) };
        if (cancelled) return;
        const sMap = skinRef.current.map;
        const rMap = await buildSkinMap(refImg, rw, rh);
        if (cancelled) return;
        /* 保護權重＝紅色（色相）保護 ∪ 找臉的膚色保護，取大的那一個。
           紅色保護一直都在：沒有它的話紅色、橘色會被拉得太飽和（實測整體彩度高出一倍） */
        const hue = skinRef.current.hue;
        let weight: Float32Array | null = hue ? hue.weight : null;
        if (sMap.faces) {
          const sw2 = skinWeight(sMap);
          if (weight && weight.length === sw2.length) { const m = new Float32Array(sw2.length); for (let i = 0; i < m.length; i++) m[i] = Math.max(weight[i], sw2[i]); weight = m; }
          else weight = sw2;
        }
        weightRef.current = weight ? { w: sMap.w, h: sMap.h, weight } : null;
        try { (window as any).__cmSkin = { faces: sMap.faces, refFaces: rMap.faces, ms: Math.round(performance.now() - t0) }; } catch { /* noop */ }
        /* 統計用縮圖的每一顆像素都算進去，但兩張都先拿掉皮膚：皮膚另外保護，
           「顏色怎麼對應」只從其他地方學 —— 參考圖裡的人臉不會把原圖的天空、衣服拉成膚色，
           原圖的大片皮膚也不會把對應整個帶偏。 */
        await waitBmp(srcImg);
        if (cancelled) return;
        const sData = pixelsOf(srcImg, STAT_MAX), rData = await safePixels(refImg, STAT_MAX);
        if (cancelled) return;
        const sStat = sampleRgb(withoutSkin(sData.data, sData.width, sData.height, sMap), Infinity);
        const rStat = sampleRgb(withoutSkin(rData.data, rData.width, rData.height, rMap), Infinity);
        const out: Record<string, Lut3D> = {};
        // 33³ 跟調校台同一個尺寸；比 25³ 多 2.3 倍格點，漸層更平順，也才對得起來
        for (const m of METHODS) out[m] = bakeFor(m, sStat, rStat, 33);
        if (cancelled) return;
        if (previewSrcRef.current !== srcImg) { previewSrcRef.current = srcImg; setPreview(pixelsOf(srcImg, PREVIEW_MAX)); }
        cacheLuts(refKey, out);
        luts0Ref.current = out;
        setLuts(out);
        // 做法維持使用者選的那一個（可以先選好做法再選參考圖；選了專業的話下面那段會自己算）
      } catch (e) { console.error('color match', e); }
      finally {
        /* 選的是專業：接下來 AI 那段會接著算，轉圈不要在中間收掉一格 ——
           收掉再出現的話加載文字會從頭再跑一次（看起來就是同一句出現兩次） */
        if (!cancelled && !(isAi(pickedRef.current) && luts0Ref.current && !luts0Ref.current[pickedRef.current])) setBusy(false);
      }
    }, 30);
    return () => { cancelled = true; window.clearTimeout(t); };
  }, [srcImg, refImg]);   // eslint-disable-line react-hooks/exhaustive-deps
  const previewSrcRef = useRef<HTMLImageElement | null>(null);
  /* 12/8 深夜：離開仿色時把解好的照片、參考圖放掉（實機：回主頁後仿色那張原圖還佔 233MB，下一項 4800 萬像素就閃退）。
     晚一拍再放：開發模式 StrictMode 會卸載又馬上掛回來 */
  const cmAliveRef = useRef(false);
  useEffect(() => { cmAliveRef.current = true; return () => { cmAliveRef.current = false; setTimeout(() => {
    if (cmAliveRef.current) return;
    for (const im of [srcImgRef.current, refImgRef.current, previewSrcRef.current]) im?.removeAttribute('src');
    plainBmpRef.current?.bmp.close(); plainBmpRef.current = null; plainBmpWaitRef.current = null; previewSrcRef.current = null;
    /* 12/12：預覽像素（長邊 1800）跟著算出來的幾份也放掉 —— 實機每進出一次編輯器就多留一份（heapGrowthTop 指到 toImageData），
       連開十幾次網頁程序被系統收掉 */
    /* 只把引用拿掉不夠（實機量到那份像素還是活著，有別的地方抓著這個物件）：直接把像素記憶體轉移走（detach），
       不管誰還抓著 ImageData，裡面的像素 都立刻還回去。已經卸載，之後不會再讀它 */
    const drop = (x: ImageData | null | undefined) => { try { const b = x?.data?.buffer; if (b && b.byteLength) structuredClone(b, { transfer: [b] }); } catch { /* 舊系統不支援就算了 */ } };
    drop(previewRef.current); drop(glImageRef.current); drop(processedRef.current);
    previewRef.current = null; glImageRef.current = null; processedRef.current = null; skinRef.current = null; weightRef.current = null;
    luts0Ref.current = null; lutCacheRef.current = { src: null, map: new Map() };
  }, 0); }; }, []);

  /* AI 模式（AI 寫實＝CAP-VSTNet）：第一次選到才算（手機用顯示卡算 1 秒左右；電腦的瀏覽器用 CPU，要十幾秒）。
     算好的 LUT 跟其他做法放在一起；AI 跑完記憶體立刻還回去（見 aiColorMatch） */
  const aiFor = useRef<object | null>(null);
  useEffect(() => {
    const engine = AI_ENGINE[picked];
    if (!engine || !srcImg || !refImg || !luts || luts[picked] || aiFor.current === luts) return;
    const key = picked;
    aiFor.current = luts;
    let cancelled = false, done = false, stopWait = () => {};
    setBusy(true); setAiBusy(true);
    const map = skinRef.current?.img === srcImg ? skinRef.current.map : null;
    const skin = map && map.faces ? (u: number, v: number) => sampleMaskAt(map.skin, map.w, map.h, u, v) : undefined;
    /* 停一下才開始：連續點好幾張參考圖時，中間經過的那幾張不會各開一次 AI（用網頁算的話，每開一次就佔幾百 MB）。
       用網頁算時，找臉的模型（膚色已經算好了）也先關掉，兩份不要同時佔著；用顯示卡算不在網頁的記憶體裡，留著，換參考圖就不必重新載入 */
    new Promise<void>((res, rej) => {
      let t = 0; stopWait = () => { clearTimeout(t); rej(new Error('cancelled')); };
      void hasNativeColorMatch().then(gpu => { t = window.setTimeout(() => { if (!gpu) releaseStillFaces(); res(); }, gpu ? 120 : 350); });
    })
      .then(() => aiColorMatchLut(srcImg, srcImg.naturalWidth || srcImg.width, srcImg.naturalHeight || srcImg.height,
        refImg, refImg.naturalWidth || refImg.width, refImg.naturalHeight || refImg.height, skin, engine))
      .then(lut => {
        if (cancelled) return;
        setLuts(l => {
          if (!l) return l;
          const n = { ...l, [key]: lut };
          if (curRefKeyRef.current && lutCacheRef.current.map.has(curRefKeyRef.current)) cacheLuts(curRefKeyRef.current, n);
          return n;
        });
      })
      .catch(e => { if (cancelled) return; console.error('ai color match', e); setPicked('mkl'); })
      .finally(() => { done = true; if (!cancelled) { setBusy(false); setAiBusy(false); } aiFor.current = null; });
    return () => { cancelled = true; aiFor.current = null; stopWait(); if (!done) { cancelAiColorMatch(); setBusy(false); setAiBusy(false); } };
  }, [picked, srcImg, refImg, luts]);

  const glImageRef = useRef<ImageData | null>(null);
  const glLutRef = useRef<Map<string, Lut3D>>(new Map());
  // 圖片與 LUT 上傳到 GPU（各只做一次）
  useLayoutEffect(() => {
    const gl = glRef.current;
    if (!gl || !preview || !luts) return;
    try {
      // 照片只在換照片時上傳一次；換參考圖只換 LUT（切參考圖才會是立刻的）
      if (glImageRef.current !== preview) { gl.setImage(preview as unknown as TexImageSource, preview.width, preview.height); glImageRef.current = preview; }
      for (const m of Object.keys(luts)) if (glLutRef.current.get(m) !== luts[m]) { gl.setLut(m, luts[m]); glLutRef.current.set(m, luts[m]); }
      glWeightRef.current = null;
      const pw=useWeight();
      if(pw){gl.setProtectMap(packWeight(pw.weight),pw.w,pw.h);glWeightRef.current=weightRef.current;}
      else gl.clearProtectMap();
      // 上傳、繪製、顯示要在瀏覽器顯示下一格之前一次做完
      if (glBrokenRef.current) throw new Error('gl copy blank');
      glReadyRef.current = gl.draw(luts[picked] ? picked : 'mkl',strength/100,0,luts[picked] ? keepL : 1);
    } catch (e: any) { glReadyRef.current = false; (window as any).__abaiMatchGlWhy = String(e?.message ?? e); }
    if (glReadyRef.current) present();
    setGlReady(glReadyRef.current);
  }, [preview, luts]);

  // 目前這組設定畫到畫布上
  const paint = useCallback((strengthOverride?: number) => {
    if (!preview) { if (!luts?.[picked] && canvasRef.current) drawPlain(canvasRef.current); return; }
    const st = (strengthOverride ?? strength) / 100;
    const pw = useWeight();
    const gl = glRef.current;
    if (gl && glReadyRef.current && !glBrokenRef.current && luts?.[picked]) {
      // 權重換了才重傳貼圖（拉滑桿時整張圖只有一次乘加 + 一次上傳，幾毫秒）
      if (pw && glWeightRef.current !== weightRef.current) {
        gl.setProtectMap(packWeight(pw.weight), pw.w, pw.h);
        glWeightRef.current = weightRef.current;
      } else if (!pw) {
        gl.clearProtectMap();
        glWeightRef.current = null;
      }
      // 首張、換表、放手仍檢查。連續調整時不強制 GPU 每一幀同步讀回。
      if (gl.draw(picked, st, 0, keepL)) { present(!liveStrengthRef.current.pending); return; }
    }
    // 退回 CPU
    const cvs = canvasRef.current;
    if (!cvs) return;
    if (cvs.width !== preview.width || cvs.height !== preview.height) {
      cvs.width = preview.width; cvs.height = preview.height;
    }
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    const lut = luts?.[picked];
    if (!lut) { processedRef.current = null; drawPlain(cvs); return; }
    const copy = new ImageData(new Uint8ClampedArray(preview.data), preview.width, preview.height);
    applyLut(copy.data, lut, {
      strength: st, skinProtect: 0, preserveLuminance: keepL === 1,
      protect: pw, width: preview.width,
    });
    processedRef.current = copy;
    ctx.putImageData(copy, 0, 0);
  }, [preview, luts, picked, strength, useWeight, keepL]);   // eslint-disable-line react-hooks/exhaustive-deps

  /* 前後對比：GPU 版就是把強度當 0 再畫一次（一樣只有一個 draw call）；
     CPU 版把事先算好的兩份直接貼上去。兩條路都不經過 React 狀態，按下去才不會慢半拍。 */
  /* 嵌在編輯器裡：按住看的是照片最原始的樣子（跟其他分頁的前後對比同一張），蓋一張畫布在照片上 */
  const originalRef = useOriginalImage(embedded?.getOriginalSrc?.() ?? null);
  const showSide = (original: boolean) => { if (original) lookApi.current?.original(true); drawSide(original); if (!original) lookApi.current?.original(false); };
  const drawSide = (original: boolean) => {
    const im = originalRef.current, cvs = canvasRef.current;
    /* 嵌在編輯器裡：原圖直接畫在「正在顯示的那張畫布」上 —— 同一個元素、同一個位置。
       不另外蓋一張畫布、用 offsetLeft／offsetTop（整數像素）算位置：照片在 102.5 時就差半個像素，
       按下跟放開看得出照片在跳 */
    if (embedded && im && cvs && ready) {
      if (original) {
        const g = cvs.getContext('2d');
        if (g) { g.clearRect(0, 0, cvs.width, cvs.height); drawOriginalInto(g, im, cvs.width, cvs.height); }
        return;
      }
      if (!luts?.[picked]) { drawPlain(cvs); return; }
      if (glRef.current && glReadyRef.current) { paint(); return; }
      if (processedRef.current) { cvs.getContext('2d')?.putImageData(processedRef.current, 0, 0); return; }
      paint(); return;
    }
    if (glRef.current && glReadyRef.current) { paint(original ? 0 : undefined); return; }
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || !preview) return;
    const img = original ? preview : processedRef.current;
    if (img) ctx.putImageData(img, 0, 0);
  };

  paintRef.current = paint;
  useLayoutEffect(() => { paint(); }, [paint]);

  // 導出畫面蓋上來的時候，把 GPU 畫布也收起來。它已經被不透明的浮層擋住了，
  // 但收起來才不會有任何機會露出第二張圖。


  /* ── 歷史紀錄 ────────────────────────────────────────────────────
     跟其他工具同一套：儲存時記一筆，沒儲存直接離開也記一筆。 */
  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current || !initialState) return;
    restoredRef.current = true;
    const st = initialState;
    if (st.picked) setPicked(st.picked);
    if (st.strength !== undefined) setStrength(Math.max(0, Math.min(STRENGTH_MAX, st.strength)), st.picked || pickedRef.current);
  }, [initialState]);

  /** 現在這一組設定。參考圖也一起存 —— 少了它就重算不出同一組顏色。 */
  const matchState = () => ({ picked, strength, referenceSrc, __histKey:(initialState as {__histKey?:string}|null|undefined)?.__histKey });

  /* 自動草稿：跟編輯器、人像一樣，停手 1 秒就存一次。
     以前只在「離開時選保存」才存，中途當掉或被系統收掉，這次的仿色就全沒了。
     要有參考圖才存（沒有參考圖就沒有作品）；內嵌在編輯器裡的那份由編輯器自己存。
     照片只在第一次存（之後只存設定），不會每次都重寫整張圖。 */
  const matchDraftSrcRef = useRef<string | null>(null);
  const matchDraftArmed = useRef(false);
  useEffect(() => {
    if (embedded || !referenceSrc || !imageSrc) return;
    /* 剛打開的第一輪是預設值或剛還原的值，不算使用者的編輯 */
    if (!matchDraftArmed.current) { matchDraftArmed.current = true; if (!initialState) return; }
    let t = 0;
    const save = () => {
      /* 12/25：手還在拖強度就先不存（第一次要連整張照片一起寫，會跟滑桿搶資源），停下來再存 */
      if (liveStrengthRef.current.pending) { t = window.setTimeout(save, 400); return; }
      try {
        const first = matchDraftSrcRef.current !== imageSrc;
        matchDraftSrcRef.current = imageSrc;
        /* 沒真的寫進去（暫停重試中、空間不足、資料庫失敗）：下一次要再帶照片，不能只存參數 */
        void saveDraft('match', first ? imageSrc : null, { picked, strength, referenceSrc }).then(ok => { if (!ok) matchDraftSrcRef.current = null; }, () => { matchDraftSrcRef.current = null; });
      } catch { matchDraftSrcRef.current = null; }
    };
    t = window.setTimeout(save, 1000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked, strength, referenceSrc, imageSrc, embedded]);

  /** 用目前這組設定把任一張圖算成指定大小（GPU 一次畫完；沒有 WebGL2 才走 CPU） */
  const renderAt = (img: HTMLImageElement, w: number, h: number, amount = strength): HTMLCanvasElement | null => {
    if (!luts) return null;
    const pw = useWeight();
    const gpu = LutRenderer.renderOnce(
      img, w, h, luts[picked], amount / 100, 0,
      pw ? { rgba: packWeight(pw.weight), w: pw.w, h: pw.h } : null, keepL,
    );
    if (gpu) return gpu;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h);
    applyLut(d.data, luts[picked], {
      strength: amount / 100, skinProtect: 0, preserveLuminance: keepL === 1,
      protect: useWeight(), width: w,
    });
    x.putImageData(d, 0, 0);
    return c;
  };
  /** 全解析度跑一張出來（儲存與記錄用的是同一條路） */
  const renderResult = useCallback(async (): Promise<string | null> => {
    if (!srcImg || !luts) return null;
    const full = safeSize(srcImg.naturalWidth || srcImg.width, srcImg.naturalHeight || srcImg.height);
    const c = renderAt(srcImg, full.w, full.h);
    if (!c) return null;
    // 超過手機畫布上限的大照片：在上限內算，再用導向上採樣做出原尺寸（見 utils/fullResExport）
    try {
      if (full.k >= 1) return await canvasToUrl(c);
      const P = readPixels(c);
      return P ? await fullResFromProcessed(srcImg, P, originalAt(srcImg, full.w, full.h), full.w, full.h) : null;
    } finally { c.width = c.height = 0; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcImg, luts, picked, strength]);

  /* 仿色這一頁自己的步驟（參考圖、方案、強度）。交給編輯器之後就算編輯器的一步，這裡重新開始記 */
  type Step = { ref: string | null; picked: Pick; strengths: Record<string, number> };
  const stepRef = useRef<{ now: Step; past: Step[]; next: Step[]; at: number; quiet: boolean } | null>(null);
  const [histTick, setHistTick] = useState(0);
  useEffect(() => {
    const now: Step = { ref: referenceSrc, picked, strengths }, h = stepRef.current;
    if (!h) { stepRef.current = { now, past: [], next: [], at: 0, quiet: false }; return; }
    if (h.quiet) { h.quiet = false; h.now = now; return; }
    if (h.now.ref === now.ref && h.now.picked === now.picked && JSON.stringify(h.now.strengths) === JSON.stringify(now.strengths)) return;
    /* 同一次拖動停一下又拖：算同一步 */
    const same = h.now.ref === now.ref && h.now.picked === now.picked && performance.now() - h.at < 700 && h.past.length > 0;
    if (!same) h.past.push(h.now); if (h.past.length > 200) h.past.shift();
    h.next = []; h.now = now; h.at = performance.now(); setHistTick(n => n + 1);
  }, [referenceSrc, picked, strengths]);
  const stepTo = (s: Step) => { const h = stepRef.current!, L = liveStrengthRef.current; window.clearTimeout(L.timer); L.pending = false; h.quiet = true; h.now = s; h.at = 0; setReferenceSrc(s.ref); setPicked(s.picked); setStrengths(s.strengths); if (!s.ref) { cancelAiColorMatch(); setBusy(false); setAiBusy(false); } setHistTick(n => n + 1); };
  const canUndo = !!stepRef.current?.past.length || !!canUndoHost, canRedo = !!stepRef.current?.next.length || !!canRedoHost;
  const undoStep = () => { commitStrength(); const h = stepRef.current; if (h?.past.length) { h.next.push(h.now); stepTo(h.past.pop()!); } else embedded?.onUndo?.(); };
  const redoStep = () => { const h = stepRef.current; if (h?.next.length) { h.past.push(h.now); stepTo(h.next.pop()!); } else embedded?.onRedo?.(); };

  /* 嵌在編輯器裡：馬上交出預覽尺寸的成品（GPU 一次畫完），原尺寸那張留到存檔才算 */
  const sessionIdRef = useRef(`match-${Math.random().toString(36).slice(2)}`);
  const committedSigRef = useRef('');
  const takeResult = (): StudioResult | null => {
    if (!referenceSrc || !srcImg || !luts) return null;
    /* 工具交出去之後不會重開：設定沒變過就不用再換一次照片 */
    const amount = liveStrengthRef.current.pending ? liveStrengthRef.current.v : strength;
    const sig = JSON.stringify({ picked, strength: amount, referenceSrc });
    if (sig === committedSigRef.current) return null;
    const W = srcImg.naturalWidth || srcImg.width, H = srcImg.naturalHeight || srcImg.height;
    const k = Math.min(1, 2048 / Math.max(W, H));
    const out = renderAt(srcImg, Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k)), amount);
    if (!out) return null;
    // GPU 畫布換下一張就沒了：先複製成一般畫布
    const preview = document.createElement('canvas');
    preview.width = out.width; preview.height = out.height;
    preview.getContext('2d')!.drawImage(out, 0, 0);
    const render = (im: HTMLImageElement, w: number, h: number) => renderAt(im, w, h, amount);
    committedSigRef.current = sig;
    if (stepRef.current) { stepRef.current.past = []; stepRef.current.next = []; }
    return {
      preview,
      session: sessionIdRef.current,
      bake: (src: string) => new Promise<string | null>(res => {
        const im = new Image();
        if (!src.startsWith('blob:') && !src.startsWith('data:')) im.crossOrigin = 'anonymous';
        im.onload = async () => {
          let c: HTMLCanvasElement | null = null;
          try {
            const z = safeSize(im.naturalWidth, im.naturalHeight);
            c = render(im, z.w, z.h);
            if (!c) return res(null);
            if (z.k >= 1) return res(await canvasToUrl(c));
            const P = readPixels(c);
            res(P ? await fullResFromProcessed(im, P, originalAt(im, z.w, z.h), z.w, z.h) : null);
          } catch { res(null); }
          finally { if (c) c.width = c.height = 0; }
        };
        im.onerror = () => res(null);
        im.src = src;
      }),
    };
  };
  useLayoutEffect(() => {
    if (!embedded) return;
    const ref = embedded.commitRef;
    ref.current = takeResult;
    return () => { if (ref.current === takeResult) ref.current = null; };
  });
  const onPaintedRef = useRef(onPainted); onPaintedRef.current = onPainted;
  const finishEmbedded = () => { if (embedded) embedded.onDone(takeResult()); };
  /* 跟編輯器共用預覽縮放：切過來的那一下直接跳到同一個大小（不補間，不然會看到它滑過去） */
  if (embedded?.viewApi) embedded.viewApi.current.match = {
    get: () => { const v = zoom.z.legal(zoom.z.cam); const c = stageBox(); return centerViewToShared(v.k, v.tx, v.ty, c); },
    set: (sv) => {
      const c = stageBox(); const v = sharedToCenterView(sv, c);
      applyView(v.k, v.tx, v.ty);
    },
  };

  const exitPending=useRef(false);
  const leave = async () => {
    if(exitPending.current)return;exitPending.current=true;
    try{
      if(!referenceSrc){onCancel();return;}
      const choice = onRequestExit ? await onRequestExit(() =>
        saveExitDraft('match', imageSrc, matchState())) : 'discard';
      if (choice === 'cancel') return;
      onCancel(choice==='save');
    }finally{exitPending.current=false;}
  };

  const saveCanvas = async (canvas: HTMLCanvasElement) => {
    const finishProject = async (url:string) => {
      if (!embedded) await saveExportProject('match',imageSrc,matchState(),id=>{ savedProjectRef.current={id,output:url}; });
      putFinal(url);
    };
    /* App 裡：網頁的無損成品交給原生收尾（廣色域、HDR、10 位元 HEIC、拍攝資訊；見 utils/nativeFinish）。
       大照片先用導向上採樣做出原尺寸的無損 PNG 再交過去 */
    const big = srcImg && safeSize(srcImg.naturalWidth || srcImg.width, srcImg.naturalHeight || srcImg.height).k < 1;
    if (big && srcImg) {
      const P = readPixels(canvas);
      if (!P) throw new Error('無法讀取仿色圖層');
      const D = originalAt(srcImg, canvas.width, canvas.height);
      const directJpeg = !isNative() && exportFormat === 'jpg';
      const full = (type: 'image/jpeg' | 'image/png') =>
        fullResFromProcessed(srcImg, P, D, canvas.width, canvas.height, type).then(requireFullSize);
      const base = await full(directJpeg ? 'image/jpeg' : 'image/png');
      let file: string | null = null;
      try {
        file = isNative() ? await nativeFinish(base, imageSrc, exportFormat) : null;
        if (!file) {
          if (exportFormat === 'heic') file = await exportHeicFromUrl(base);
          else if (exportFormat === 'jpg' && !directJpeg) file = await full('image/jpeg');
          else file = base;
        }
        const preview = requireFullSize(await canvasToUrl(canvas));
        revokeUrl(finalPreviewRef.current);
        finalPreviewRef.current = preview;
        setFinalPreview(preview);
        await finishProject(requireFullSize(file));
      } catch (error) {
        if (file && file !== base) revokeUrl(file);
        file = null;
        throw error;
      } finally { if (file !== base) revokeUrl(base); }
      return;
    }
    if (isNative()) {
      const base = await canvasToUrl(canvas);
      const fin = base ? await nativeFinish(base, imageSrc, exportFormat) : null;
      if (fin) {
        revokeUrl(finalPreviewRef.current);
        finalPreviewRef.current = base;
        setFinalPreview(base);
        await finishProject(fin);
        return;
      }
      if (base) revokeUrl(base);
    }
    // 歷史紀錄和瀏覽器預覽維持無損 PNG；分享出去的檔案用選的編碼
    const previewUrl = await canvasToUrl(canvas);
    if (!previewUrl) throw new Error('Unable to encode preview');
    let fileUrl = previewUrl;
    try {
      if (exportFormat === 'heic') fileUrl = await exportHeic(canvas);
      else if (exportFormat === 'jpg') fileUrl = await canvasToUrl(canvas, 'image/jpeg', 1);
      if (!fileUrl) throw new Error('Unable to encode export');
    } catch (error) { revokeUrl(previewUrl); throw error; }
    revokeUrl(finalPreviewRef.current);
    finalPreviewRef.current = previewUrl;
    setFinalPreview(previewUrl);
    await finishProject(fileUrl);
  };

  const handleSave = () => {
    if (!srcImg || saving || (!luts && refImg)) return;
    setFormatOpen(false);
    const savingStarted = performance.now();
    const finishSaving = () => window.setTimeout(
      () => setSaving(false),
      Math.max(0, 450 - (performance.now() - savingStarted)),
    );
    setSaving(true);
    /* 先讓「儲存中」那一層畫出來，再開始算全解析度：算圖會佔住主執行緒，
       放在同一個點擊裡的話，畫面要等它算完才有反應（按了像是沒按到、慢半拍） */
    void afterBusyPainted().then(() => renderAndSave(finishSaving));
  };
  const renderAndSave = (finishSaving: () => void) => {
    if (!srcImg) { finishSaving(); return; }
    if (!luts) {
      /* 還沒仿色：原圖照樣輸出（同一個尺寸上限） */
      const { w, h } = safeSize(srcImg.naturalWidth || srcImg.width, srcImg.naturalHeight || srcImg.height);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(srcImg, 0, 0, w, h);
      saveCanvas(c).catch(() => saveFailed()).finally(() => { c.width = c.height = 0; finishSaving(); });
      return;
    }
    // 手機上成品面積有上限（見 utils/exportLimits），48MP 照片才不會閃退
    const { w, h } = safeSize(srcImg.naturalWidth || srcImg.width, srcImg.naturalHeight || srcImg.height);
    // GPU 一次畫完，全解析度也是瞬間 —— 按下去就直接進導出畫面，不用等
    const pw = useWeight();
    const gpu = LutRenderer.renderOnce(
      srcImg, w, h, luts[picked], strength / 100, 0,
      pw ? { rgba: packWeight(pw.weight), w: pw.w, h: pw.h } : null, keepL,
    );
    if (gpu) {
      saveCanvas(gpu)
        .catch(() => saveFailed())
        /* 存完就把全解析度那張放掉（3265×2449 約 30MB，回主頁後還被佔著） */
        .finally(() => { gpu.width = gpu.height = 0; finishSaving(); });
      return;
    }   // 一樣無損，只是用 blob 網址
    // 沒有 WebGL2（或圖太大塞不進貼圖）才退回 CPU
    window.setTimeout(async () => {
      try {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const x = c.getContext('2d', { willReadFrequently: true })!;
        x.drawImage(srcImg, 0, 0);
        const d = x.getImageData(0, 0, w, h);
        applyLut(d.data, luts[picked], {
          strength: strength / 100, skinProtect: 0, preserveLuminance: keepL === 1,
          protect: useWeight(), width: w,
        });
        x.putImageData(d, 0, 0);
        await saveCanvas(c);
        c.width = c.height = 0;
      } catch { saveFailed(); }
      finally { finishSaving(); }
    }, 30);
  };

  /* 還沒選參考圖（還沒仿色）也能存：存的就是原圖 */
  const ready = !!(srcImg && (luts || !refImg));
  const geoReady = !sg.gh || !!sg.wrapStyle?.transform;
  useEffect(() => { if (ready && geoReady) onPaintedRef.current?.(); }, [ready, geoReady]);
  /* 佔位原圖解好了：有構圖的話等構圖那層量好尺寸才回報（不然翻過來那一格是空的） */
  const placeholderDecodedRef = useRef(false);
  const geoReadyRef = useRef(geoReady); geoReadyRef.current = geoReady;
  const placeholderPainted = () => { placeholderDecodedRef.current = true; if (geoReadyRef.current) onPaintedRef.current?.(); };
  /* 還沒有參考圖時的畫面：把已經解碼好的原圖縮成預覽尺寸畫進畫布，不再放一張原尺寸的 <img>。
     iPhone 上 4800 萬像素的 <img> 會先回報「解好了」、真正畫上去卻晚一拍 —— 第一次進仿色就閃一下黑。
     畫布的像素是現成的，畫好的下一格（兩次 rAF 確認已經上畫面）才回報，編輯器的預覽才讓開。 */
  const [phShown, setPhShown] = useState(false);
  /* 縮放交給原生 120 格畫的條件：照片就是那一張畫布（沒有構圖矩陣、沒有壓暗的「仿色中」） */
  zoomNativeOk.current = !sg.gh && (ready || phShown) && !busy && !referenceLoading;
  useEffect(() => { zoomDrv.current?.tool?.sync(); }, [sg.gh, ready, phShown, busy, referenceLoading]);
  useLayoutEffect(() => {
    if (ready || !srcImg) { setPhShown(false); return; }
    const cvs = canvasRef.current;
    if (!cvs) return;
    const W0 = srcImg.naturalWidth || srcImg.width, H0 = srcImg.naturalHeight || srcImg.height;
    const k = Math.min(1, PREVIEW_MAX / Math.max(W0, H0));
    const w = Math.max(1, Math.round(W0 * k)), h = Math.max(1, Math.round(H0 * k));
    if (cvs.width !== w || cvs.height !== h) { cvs.width = w; cvs.height = h; }
    const g = cvs.getContext('2d');
    if (!g) return;
    g.imageSmoothingQuality = 'high';
    g.drawImage(srcImg, 0, 0, w, h);
    setPhShown(true);
    let r2 = 0;
    const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(placeholderPainted); });
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcImg, ready]);
  useEffect(() => { if (geoReady && placeholderDecodedRef.current) onPaintedRef.current?.(); }, [geoReady]);

  const viewport=useStandaloneToolViewport();
  const srcAspect = srcImg ? (srcImg.naturalWidth || srcImg.width) / Math.max(1, srcImg.naturalHeight || srcImg.height) : (align ? align.width / align.height : null);
  const fitPad = useAlignPad(embedded ? align : null, stageRef, srcAspect);
  return (
    <div ref={embedded ? undefined : viewport.ref} data-match-embedded={embedded ? '1' : undefined}
      className={embedded ? 'absolute inset-0 bg-[#080808] flex flex-col text-white overflow-hidden'
        : `safe-top relative w-full h-[100dvh] bg-[#080808] flex flex-col text-white ${viewport.standalone?'standalone-tool-viewport':''}`}>
      {/* 滑桿樣式跟編輯器一模一樣 —— 那邊是寫在自己的 style 區塊裡，
          只有編輯器掛著的時候才存在，所以這裡要自己帶一份。 */}
      <style>{`
        ${standaloneToolViewportCSS}
        ${ALIGN_FILL_CSS}
        .custom-range {
          -webkit-appearance: none; width: calc(100% + 64px); height: 40px;
          background: rgba(0,0,0,0); outline: none; margin: 0 -32px; padding: 0;
          touch-action: none; -webkit-tap-highlight-color: rgba(0,0,0,0);
        }
        .custom-range:focus { outline: none; }
        .custom-range::-webkit-slider-runnable-track {
          width: 100%; height: 2px;
          background: linear-gradient(to right, rgba(0,0,0,0) 32px, #333 32px, #333 calc(100% - 32px), rgba(0,0,0,0) calc(100% - 32px));
          border-radius: 2px; cursor: pointer;
        }
        .custom-range::-webkit-slider-thumb {
          -webkit-appearance: none; height: 64px; width: 64px;
          background-color: rgba(0,0,0,0);
          background-image: radial-gradient(circle at center, #ffffff 0, #ffffff 7.5px, rgba(255,255,255,0) 8px, rgba(255,255,255,0) 100%);
          border: none; outline: none; cursor: pointer; margin-top: -31px;
          transition: transform 0.1s; box-shadow: none;
        }
        .custom-range::-webkit-slider-thumb:active { transform: scale(1.15); }
        .custom-range::-moz-range-track {
          width: 100%; height: 2px;
          background: linear-gradient(to right, rgba(0,0,0,0) 32px, #333 32px, #333 calc(100% - 32px), rgba(0,0,0,0) calc(100% - 32px));
          border-radius: 2px; cursor: pointer;
        }
        .custom-range::-moz-range-thumb {
          height: 64px; width: 64px; background-color: rgba(0,0,0,0);
          background-image: radial-gradient(circle at center, #ffffff 0, #ffffff 7.5px, rgba(255,255,255,0) 8px, rgba(255,255,255,0) 100%);
          border: none; outline: none; cursor: pointer; transition: transform 0.1s; box-shadow: none;
        }
        .custom-range::-moz-range-thumb:active { transform: scale(1.15); }
        /* 並排的兩根（跟編輯器特效細項同一款）：不外擴、拇指盒收小，圓點才走得到兩端 */
        .custom-range.dense { height: 26px; width: 100%; margin: 0; }
        .custom-range.dense::-webkit-slider-runnable-track {
          background: linear-gradient(to right, rgba(0,0,0,0) 9px, #333 9px, #333 calc(100% - 9px), rgba(0,0,0,0) calc(100% - 9px));
        }
        .custom-range.dense::-moz-range-track {
          background: linear-gradient(to right, rgba(0,0,0,0) 9px, #333 9px, #333 calc(100% - 9px), rgba(0,0,0,0) calc(100% - 9px));
        }
        .custom-range.dense::-webkit-slider-thumb { height: 26px; width: 18px; margin-top: -12px; }
        .custom-range.dense::-moz-range-thumb { height: 26px; width: 18px; }
      `}</style>
      {embedded ? (
      <header className="relative h-14 flex items-center justify-between px-4 shrink-0 bg-black/40 z-[81]">
        {/* 跟編輯器其他分頁同一顆：返回（離開編輯） */}
        <button onClick={embedded.onBack || embedded.onCancel} data-embedded-back aria-label="返回" className="p-2 -ml-2 text-[#aaa] hover:text-white transition-colors active:scale-90">
          <ChevronLeft size={22} />
        </button>
        {/* 跟編輯器其他分頁同一組：復原、重做（參考圖、方案、強度都算一步） */}
        <div className="absolute left-1/2 -translate-x-1/2 flex items-center gap-4" data-match-hist={histTick}>
          <button aria-label="復原" onClick={undoStep} disabled={!canUndo} className={`p-2 transition-all ${!canUndo ? 'opacity-20 pointer-events-none' : 'opacity-100 active:scale-90'}`}><Icon name="undo" className="text-xl" /></button>
          <button aria-label="重做" onClick={redoStep} disabled={!canRedo} className={`p-2 transition-all ${!canRedo ? 'opacity-20 pointer-events-none' : 'opacity-100 active:scale-90'}`}><Icon name="redo" className="text-xl" /></button>
        </div>
        {/* 跟編輯器其他分頁同一顆：儲存＋匯出選項（三個點） */}
        <div className="h-8 flex items-center bg-white text-black rounded-full overflow-hidden">
          <button onClick={() => { if (!saving) (embedded.onSave || finishEmbedded)(); }} data-embedded-done className="px-4 py-1.5 text-[11px] font-black whitespace-nowrap">儲存</button>
          <span aria-hidden="true" className="w-px h-4 bg-black/20" />
          <button aria-label="匯出選項" onClick={e => embedded.onMore?.(e.currentTarget)} className="h-8 px-2 flex items-center"><Icon name="more_horiz" className="text-xl" /></button>
        </div>
      </header>
      ) : (
      <header className={`relative h-14 flex items-center justify-between px-4 shrink-0 bg-black/40 ${formatOpen?'':'backdrop-blur-xl'} z-[81]`}>
        {/* 退出鍵跟經典拼圖同一顆：左箭頭、同樣的顏色與按壓回饋 */}
        <button aria-label="返回" onClick={leave} className="p-2 -ml-2 text-[#aaa] hover:text-white transition-colors active:scale-90">
          <ChevronLeft size={22} />
        </button>
        <div ref={formatMenuRef}>
          <div className="flex items-center rounded-full bg-white text-black overflow-hidden h-8">
            <button onClick={handleSave} disabled={!ready} className="h-8 px-4 text-[11px] font-black tracking-wider disabled:opacity-40 active:scale-95">儲存</button>
            <span className="h-4 w-px bg-black/20" />
            <button aria-label="匯出選項" aria-expanded={formatOpen} onClick={e => { const el = e.currentTarget; void openGlassMenu(el, [{ id: 'format', type: 'choice', title: '匯出格式', value: exportFormat, options: [{ label: 'JPG', value: 'jpg' }, { label: 'PNG', value: 'png' }, { label: 'HEIC', value: 'heic', enabled: canExportHeic() }] }], (_id, v) => setExportFormat(v as 'jpg' | 'png' | 'heic')).then(ok => { if (!ok) setFormatOpen(v => !v); }); }} className="h-8 px-2 flex items-center active:opacity-60"><Icon name="more_horiz" className="text-xl" /></button>
          </div>
          {formatOpen && <div role="dialog" aria-label="匯出格式" className="absolute top-full left-4 right-4 mt-2 rounded-xl p-3" style={SAVE_MENU_GLASS}>
            <p className="text-xs text-white/60 mb-3">匯出格式</p>
            <div className="flex gap-2">{(['jpg','png','heic'] as const).map(format => <button key={format} aria-pressed={exportFormat === format} disabled={format === 'heic' && !canExportHeic()} onClick={() => setExportFormat(format)} className={`flex-1 h-9 rounded-lg text-xs uppercase disabled:text-white/30 ${exportFormat === format ? 'bg-white text-black' : SAVE_MENU_BUTTON}`}>{format.toUpperCase()}</button>)}</div>
          </div>}
        </div>
      </header>
      )}

      {/* 預覽。版面從頭到尾長一樣 —— 還沒選參考圖時就先放原圖，
          不要等兩張都到齊才長出東西，不然畫面會整個跳一次。
          GPU 版的畫布是程式自己掛進 stage 的，下面那個是沒有 WebGL2 時的備援。 */}
      <div
        ref={stageRef}
        data-color-match-stage
        className="flex-1 min-h-0 relative overflow-hidden touch-none"
        /* 上面疊著原生玻璃條時，WebKit 會把照片另分一層、照「沒放大」的大小畫好再拉大 → 放手後變糊（人像同一個原因）。
           整個舞台自己一層，照片就畫在同一層裡 */
        style={{ willChange: 'transform' }}
        onPointerDown={onStageDown}
        onPointerMove={onStageMove}
        onPointerUp={onStageUp}
        onPointerCancel={onStageUp}
        onWheel={(e) => zoom.wheel(e.clientX, e.clientY, e.deltaY)}
      >
        {/* 縮放層。內距與置中原封不動搬進來，1 倍時的版面不變 */}
        <div
          ref={zoomRef}
          data-color-match-zoom
          data-zoom-content
          className={`absolute inset-0 flex items-center justify-center ${fitPad ? 'studio-fit' : 'p-4'}`}
          style={{
            ...fitPad,
            transform: `translate(${viewT.tx}px, ${viewT.ty}px) scale(${viewT.k})`,
          }}
        >
          {/* 有構圖：外框只露出構圖後的範圍，裡面那層套構圖矩陣（見 studioGeo）；沒有構圖時兩層都是 display:contents */}
          <div ref={sg.boxRef} className={sg.gh ? 'relative flex items-center justify-center max-w-full max-h-full overflow-hidden rounded-sm' : ''}
            style={sg.gh ? { aspectRatio: sg.ratio } : { display: 'contents' }}>
          {sg.gh && <img src={sg.sizer} alt="" aria-hidden="true" draggable={false} className="block max-w-full max-h-full invisible" />}
          <div ref={wrapRef} data-studio-geo={sg.gh ? 'on' : 'off'} style={sg.gh ? sg.wrapStyle : { display: 'contents' }}>
          <canvas
            ref={canvasRef}
            className={`${sg.gh ? 'block w-full h-full' : 'max-w-full max-h-full object-contain rounded-sm'} ${ready || phShown ? '' : 'hidden'}`}
          />
          </div>
          {embedded && <StudioLookLayer look={look ?? null} ready={(ready || phShown) && geoReady} geo={geo} source={canvasRef} share={lookShare} api={lookApi} onReady={onLookReady} onSwap={() => zoomDrv.current?.tool?.sync()} />}
          </div>
        </div>
        {(busy || referenceLoading) && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none bg-black/55 transition-opacity" role="status" aria-label={aiBusy || isAi(picked) ? 'AI仿色中' : '仿色中'}>
            {/* 快速：一句「仿色中…」；專業（AI 在電腦上要算十幾秒）：三句輪流，讓人知道它在做什麼 */}
            {/* 快速：一句「仿色中…」。專業：從頭到尾都是專業那幾句（前面先算標準表的那一小段也是），
                四句依序各出現一次，最後一句停著（不會再繞回第一句） */}
            {aiBusy || isAi(picked)
              ? <BusySpinner text="AI仿色中" texts={['AI仿色中', '分析光影與色調', '重建色彩層次', '微調最終色彩']} hold clear />
              : <BusySpinner text="仿色中" clear />}
          </div>
        )}
        {/* 仿色做法：懸空在預覽下緣、正中間（跟點陣的線稿／陰影同一款，不加外框），滑桿那一列就整列給強度 */}
        {/* 還沒選參考圖也可以先選做法（選好參考圖就照這個做法算）；圖庫裡一張參考圖都沒有時才不出現 */}
        {/* 算的時候也一樣清楚、一樣能按（蓋在壓暗那一層上面，不跟著變暗）；按另一個就改用那個做法算 */}
        {/* 沒選中的那顆用固定的半透明黑底，不用毛玻璃（backdrop-blur）：從存檔頁按「繼續編輯」回來時，
             iPhone 要過幾秒才重算毛玻璃後面的畫面，按鈕一開始的材質就會怪怪的。固定底色第一格就是對的 */}
        {refs.length > 0 && <div role="group" aria-label="仿色方法" data-cm-float ref={methodsRef} data-over-center="" data-native-over={methodsNative ? '' : undefined} className={`absolute bottom-3 left-1/2 -translate-x-1/2 h-11 flex items-center gap-2 z-[6]`}>
                    {(['cap', 'mkl'] as Pick[]).map(m => (   // 從主頁進來的跟編輯器裡的一樣：只有快速、專業兩種
            <button key={m} onClick={() => choose(m)} data-cm-method={m} data-haptic={methodsNative ? 'none' : undefined} data-over-id={m} data-over-title={PICK_LABEL(m)} data-over-on={picked === m ? '1' : '0'} aria-pressed={picked === m}
              className={`px-3.5 py-1 rounded-full text-[11px] shrink-0 whitespace-nowrap transition-[background-color,color,transform] active:scale-95 ${picked === m ? 'bg-white text-black font-bold' : 'bg-black/60 text-white/60'}`}>
              {PICK_LABEL(m)}
            </button>
          ))}
        </div>}
        {/* 獨立的仿色：左下角換要調色的那張（跟點陣換照片同一款） */}
        {!embedded && (
          <button onClick={onImportNew} data-cm-replace-src data-cm-float aria-label="替換原始圖片"
            className="absolute left-3 bottom-3 w-11 h-11 rounded-lg overflow-hidden z-[5] active:scale-95 transition-transform">
            {replaceThumb && <img ref={dropImgOnUnmount} src={replaceThumb} alt="" className="w-full h-full object-cover" />}
          </button>
        )}
        {ready && (
          <button
            data-cm-compare
            onPointerDown={(e) => {
              e.preventDefault();
              try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* 沒抓到也無所謂 */ }
              showSide(true);
            }}
            onPointerUp={() => showSide(false)}
            onPointerCancel={() => showSide(false)}
            className="absolute bottom-3 right-3 p-3 text-white/40 select-none touch-none transition-transform active:scale-90 active:text-white"
            title="按住看原圖"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" className="drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]">
              <path d="M12 6H4.5C3.67157 6 3 6.67157 3 7.5V16.5C3 17.3284 3.67157 18 4.5 18H12" stroke="white" strokeWidth="1.5" />
              <line x1="12" y1="3" x2="12" y2="21" stroke="white" strokeWidth="1.5" strokeLinecap="round" />
              <path d="M12 6H19.5C20.3284 6 21 6.67157 21 7.5V16.5C21 17.3284 20.3284 18 19.5 18H12" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>
        )}
      </div>

      {/* 下面這塊跟濾鏡同一個版面（總高 11rem，嵌在編輯器裡時預覽大小不會跳）：
           上面 5rem 是強度滑桿，下面 6rem 是一排參考圖 —— 最左邊那格是新增，其他每一格是一張參考圖，
           點一下就換成仿那一張；選中的那張右上角有刪除。 */}
      <section className="color-match-panel flex flex-col shrink-0 min-h-0 bg-[#111] border-t border-white/5" style={{height: embedded ? 'calc(11rem - 1px)' : 'calc(11rem + 24px)'}}>
        {/* 跟編輯器、人像一樣：5rem＋6rem 按比例擠掉多出來的那一點，分隔線與滑桿的位置三頁完全一樣 */}
        <div style={{ flex: '0 1 5rem' }} className={`min-h-0 px-8 flex flex-col justify-center border-b border-white/5 transition-opacity ${ready && !busy ? '' : 'opacity-30 pointer-events-none'}`}>
          <div className="flex justify-between items-center select-none mb-1 translate-y-2">
            <span className="font-black text-white/40 uppercase text-[10px] tracking-[0.2em]">強度</span>
            <span ref={strengthTextRef} className="text-xs font-sans tabular-nums font-bold bg-white/10 px-2.5 py-0.5 rounded">{strength}</span>
          </div>
          <div className="slider-wrap relative h-12 flex items-center justify-center touch-none">
            {/* 跟濾鏡的強度滑桿同一個做法：拖的時候不經過 React，每一格直接叫 GPU 重畫一次、數字直接改；
                放手（或停下來一下）才把值存回狀態。整個仿色畫面不會每一格重新 render 一次 */}
            <input ref={strengthInputRef} type="range" min={0} max={STRENGTH_MAX} defaultValue={strength}
              aria-label="強度" data-cm-slider="強度"
              onInput={(e) => liveStrength(Number((e.target as HTMLInputElement).value))}
              onPointerUp={() => commitStrength()} onTouchEnd={() => commitStrength()} onKeyUp={() => commitStrength()}
              className="custom-range" />
          </div>
        </div>
        {/* 從主頁進來的：最下面多留的 24px（手機底部的橫條）也是參考圖這一排的黑底，不會露出一塊灰的 */}
        <div data-cm-refs style={embedded ? { flex: '0 1 6rem' } : { flex: '0 1 calc(6rem + 24px)', paddingBottom: 24 }} className="min-h-0 flex items-center px-4 overflow-x-auto no-scrollbar gap-2 bg-[#080808]">
          <button onClick={() => refInputRef.current?.click()} disabled={referenceLoading} data-cm-pickref aria-label="新增參考圖片"
            className="flex flex-col items-center shrink-0 w-[64px]">
            {/* 跟底下那一排同一個深色、外框是虛線；弧線跟濾鏡卡片同一條（look-card） */}
            <div className="relative w-full h-[76px] overflow-hidden">
              <svg className="absolute inset-0" width="64" height="76" viewBox="0 0 64 76" aria-hidden="true"><path d={LOOK_CARD_IN} fill="rgba(255,255,255,.03)" stroke="rgba(255,255,255,.3)" strokeDasharray="3 2.4" /></svg>
              {refAdding ? <div className="absolute left-1/2 top-[21px] -translate-x-1/2 w-[18px] h-[18px] border-2 border-white/30 border-t-white rounded-full animate-spin" />
                : <svg className="absolute left-1/2 top-[21px] -translate-x-1/2 text-white/75" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" aria-hidden="true"><path d="M9 3.5v11M3.5 9h11" /></svg>}
              <span className="absolute inset-x-0 top-[42px] text-center text-[9px] font-medium leading-[12px] tracking-[0.01em] text-white/65 whitespace-nowrap">新增參考圖</span>
            </div>
          </button>
          {refs.filter(r => !hiddenRefs.has(r.id)).map(r => {
            const on = referenceSrc === r.url;
            return (
              <div key={r.id} className="relative shrink-0 w-[64px] h-[76px]">
                {/* 點一下＝換成仿這一張；長按 0.5 秒＝問要不要刪（原生的詢問框），按「刪除」當場就從這一排拿掉 */}
                <button onClick={() => { if (refPress.current?.fired) { refPress.current = null; return; } if (!on) setReferenceSrc(r.url); }}
                  onPointerDown={e => refPressStart(r.id, r.url, e)} onPointerMove={refPressMove} onPointerUp={refPressEnd} onPointerCancel={refPressEnd}
                  onContextMenu={e => e.preventDefault()}
                  data-cm-ref={r.id} aria-pressed={on} aria-label="參考圖片（長按可刪除）"
                  className="block w-full h-full look-card look-card-bare overflow-hidden bg-[#1a1a1a] select-none" style={{ WebkitTouchCallout: 'none' }}>
                  {/* 格子只用小圖（見 utils/matchRefs 的 thumb）；舊參考圖的小圖還在背景補做時先留底色，不掛 1600 的原圖 */}
                  {r.thumb && <img src={r.thumb} alt="" draggable={false} className="w-full h-full object-cover pointer-events-none" />}
                  {on && <svg className="absolute inset-0 pointer-events-none" width="64" height="76" viewBox="0 0 64 76" fill="none" stroke="#fff" aria-hidden="true"><path d={LOOK_CARD_IN} /></svg>}
                </button>
              </div>
            );
          })}
        </div>
        <input ref={refInputRef} type="file" accept="image/*" multiple className="hidden"
          onChange={e => { const f = [...(e.target.files || [])]; e.target.value = ''; fixPageScroll(); onRefFiles(f); }} />
      </section>



      {/* 導出畫面蓋在上面就好，不要換一棵樹 ——
          GPU 的畫布是程式自己掛進 stage 的，換樹時 React 會把那個節點拿去重用，
          畫布就跟著跑到導出畫面上，看起來就是「出現兩張圖」。 */}
      {finalUrl && (
        <div data-export-screen className="absolute inset-0 z-[110] bg-black flex flex-col">
        <ExportActionLift />
        <header className="h-14 flex items-center px-5 shrink-0 bg-black/40 backdrop-blur-xl">
          {/* 儲存頁左上：回主頁（跟其他工具一樣）；「繼續調整」才是回到編輯 */}
          <button aria-label="返回主頁" onClick={() => onHome()} className="p-2 -ml-2 text-[#888] hover:text-white active:scale-90 transition-colors">
            <ChevronLeft size={22} />
          </button>
        </header>
        <div className="flex-1 flex items-center justify-center p-6">
          <div data-export-media className="relative rounded overflow-hidden max-h-[62vh]">
            <img ref={dropImgOnUnmount} src={finalPreview || finalUrl} alt="仿色結果" className="max-w-full max-h-[62vh] object-contain allow-callout" />
            <div className="absolute inset-0 pointer-events-none ring-1 ring-white/10 rounded" />
          </div>
        </div>
        <div data-export-actions className="flex flex-col gap-3 px-6 pb-8">
          <SaveButton onSaved={savedProjectRef.current?.output === finalUrl && savedProjectRef.current ? markEditableProjectSaved.bind(null,savedProjectRef.current.id) : undefined} urls={[finalUrl]} review />
          {/* 「繼續調整」與「接著調色」併成最下面同一排 */}
          <div className="flex gap-3">
            <button
              onClick={() => void revealBack(() => setFinalUrl(null))}
              className="flex-1 h-12 rounded-full border border-white/20 bg-white/5 text-white font-bold tracking-widest uppercase active:scale-95 transition-all text-xs"
            >
              繼續調整
            </button>
            {onSendToEditor && (
              <button
                onClick={() => onSendToEditor(finalPreview || finalUrl)}
                className="flex-1 h-12 rounded-full border border-white/20 bg-white/5 text-white font-bold tracking-widest uppercase active:scale-95 transition-all text-xs"
              >
                接著調色
              </button>
            )}
          </div>
        </div>
      </div>

      )}

      {saving && (
        /* 「儲存中」從按下去到存進相簿是同一個元素，動畫一路播完（見 HeldBusy） */
        <HeldBusy label={embedded ? '套用中' : '儲存中'} />
      )}
    </div>
  );
};

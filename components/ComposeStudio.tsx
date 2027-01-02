import { dialHaptic } from '../utils/haptics';
import { EDIT_BAR_H } from './EditBar';
import { riseIn, fadeIn } from '../utils/tabEntrance';
import { useNativeOver } from '../utils/nativeOver';
import { edgeFadeRef } from '../utils/edgeFade';
import { capsulePath } from '../utils/capsulePath';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ASPECT_PRESETS,
  CropRect,
  DEFAULT_GEO,
  FULL_CROP,
  GeoParams,
  cropFitsQuad,
  fitCropInsideQuad,
  isGeoIdentity,
  outputQuad,
  stageAndWarp,
} from '../utils/compose';

const Icon: React.FC<{ name: string; className?: string; fill?: boolean }> = ({ name, className = '', fill }) => (
  <span
    aria-hidden
    className={`material-symbols-outlined ${className}`}
    style={{ fontVariationSettings: `'FILL' ${fill ? 1 : 0}, 'wght' 300, 'GRAD' 0, 'opsz' 24` }}
  >
    {name}
  </span>
);

type Tab = 'crop' | 'angle' | 'flip' | 'keystone';

/** 工作底圖的邊長上限。夠大到看得出梯形校正的細節，又不會讓每次拖曳都卡住。 */
const STAGE_MAX = 1400;
/** 拖曳過程中的工作解析度 */
const LIVE_MAX = 560;
/** 角度與翻轉的按鈕列共用同一個垂直位置，兩個頁籤切換時按鈕才不會跳 */
// 角度／翻轉兩排按鈕的位置：對齊裁切分頁的比例按鈕（86px 列高、按鈕 36px，置中即 25）
const BUTTON_ROW_TOP = (86 - 36) / 2;

/* 構圖這一層要對齊「編輯」的預覽區 —— 那一格上面是編輯器的標題列（h-14＝56），
   下面是它的分類列（EDIT_BAR_H，見 EditBar）。三個工具都用同一組數字，裁切框的位置與大小才會一致。 */
const HEADER_H = 56;
const FOOTER_H = EDIT_BAR_H + 1;   // ＋分類列上緣那條 1px 細線（留著不蓋掉）

interface ComposeStudioProps {
  /** 進場動畫（編輯器的構圖分頁用；拼圖工具不開，維持原樣） */
  entrance?: boolean;
  /* 影片也走這一支：<video> 跟 <img> 一樣畫得上畫布，
     寬高改讀 videoWidth / videoHeight（下面那行已經一起處理）。 */
  image: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;
  geo: GeoParams;
  onChange: (geo: GeoParams) => void;
  onApply: () => void;
  onCancel: () => void;
  /**
   * 疊在第幾層。預設 70。
   *
   * 這一層必須蓋過「所在工具自己的標題列」，不然照片上緣會被那條列擋住。
   * 經典拼圖的標題列比 70 低，所以用預設值就好；
   * 創意拼圖的標題列是 z-100，要傳一個比它大的值進來。
   */
  zIndex?: number;
  /**
   * 不要「梯形」那一頁。
   *
   * 梯形是唯一會讓整條構圖變成**投影變換**的一項；其餘每一項（90 度、翻轉、
   * 微調角度、縮放平移、裁切）串起來都還是仿射。
   * 影片沒辦法像照片那樣把結果烤成一張圖 —— 它每一格都不一樣，只能在畫的
   * 當下即時套上去；而「即時」的前提就是那個變換是仿射（一次 drawImage 就好）。
   * 所以影片這邊不提供梯形，其餘操作跟照片一模一樣。
   */
  hideKeystone?: boolean;
  /** 所在工具最底部分頁列的實際高度；拼圖維持原本 77px，獨立編輯器可單獨覆寫。 */
  footerHeight?: number;
  showFooterDivider?: boolean;
  /** 進入構圖前預覽框的實際尺寸上限；有提供時構圖只能等大或更小，不能放大。 */
  stageLimit?: { width: number; height: number } | null;
  /** 獨立編輯器與原預覽共用內距；未指定時維持拼圖的既有配置。 */
  stageInset?: number;
  /** 編輯器預覽圖在螢幕上的中心：舞台的照片挪到同一個中心，進出構圖圖片不會差半個像素 */
  alignCenter?: { x: number; y: number } | null;
}

const HANDLES = [
  { id: 'tl', x: 0, y: 0 }, { id: 'tr', x: 1, y: 0 },
  { id: 'bl', x: 0, y: 1 }, { id: 'br', x: 1, y: 1 },
  { id: 't', x: 0.5, y: 0 }, { id: 'b', x: 0.5, y: 1 },
  { id: 'l', x: 0, y: 0.5 }, { id: 'r', x: 1, y: 0.5 },
] as const;

type HandleId = typeof HANDLES[number]['id'] | 'move';

/** 拖曳裁切框時的最小邊長（normalized）。 */
const MIN_CROP = 0.08;

/**
 * 給 Tailwind 的瀏覽器版 JIT 預熱用的 class 清單。
 *
 * 這個 App 掛的是 cdn.tailwindcss.com（index.html），它是在瀏覽器裡跑的 JIT：
 * 規則是「在 DOM 上看到那個 class 才產生」的，而且是非同步補上去的。
 * 構圖是整個 App 唯一用到底下大部分 class 的地方，所以第一次打開構圖時，
 * 這些 class 全都還沒有規則，瀏覽器會先畫一幀「沒有樣式」的畫面：
 *   壓暗層 rgba(0,0,0,0) → 0.6（照片先全亮再暗下去）
 *   裁切框 rgb(229,231,235) → rgba(255,255,255,0.9)（先是淺灰再變白）
 *   三分格線 寬 0 → 1px
 *   比例鍵 24×19 → 54×36
 * 這就是「第一次進構圖會閃一下、第二次就正常」的原因。
 *
 * 編輯器一開就把這串掛在一個看不見的節點上，JIT 會先把規則產生好，
 * 使用者真的點構圖時就已經齊全了。
 * 改 ComposeStudio 的 class 時這串要一起更新（scratchpad/warm.js 可以重新產生）。
 */
export const COMPOSE_WARMUP_CLASSES =
  '[&>*]:shrink-0 absolute bg-black bg-white bg-white/25 bg-white/[0.06] block ' +
  'border border-t border-white border-white/10 border-white/90 bottom-0 compose-slider ' +
  'duration-200 flex flex-1 flex-col font-black font-bold gap-1 gap-1.5 gap-2 gap-3 h-9 h-full ' +
  'h-px hover:text-white inset-0 items-center justify-between justify-center left-0 left-1/3 ' +
  'left-2/3 material-symbols-outlined max-w-2xl max-w-3xl max-w-md md:px-10 min-h-0 mx-auto ' +
  'no-scrollbar overflow-hidden overflow-x-auto pointer-events-none px-2 px-3.5 px-4 px-5 py-1 relative right-0 ' +
  'rotate-90 rounded-full select-none shadow-[0_1px_4px_rgba(0,0,0,0.6)] shrink-0 tabular-nums ' +
  'text-[10px] text-[11px] text-[9px] text-base text-black text-right text-white text-white/15 ' +
  'text-white/20 text-white/35 text-white/50 text-white/60 text-white/70 text-xl top-0 top-1/3 ' +
  'top-2/3 tracking-[0.15em] tracking-[0.1em] tracking-[0.2em] ' +
  'transition-[background-color,color,border-color] transition-colors uppercase w-12 w-14 ' +
  'w-full w-px';

/** 畫布是不是空的（整張都透明＝什麼都沒畫上去；黑色的照片不算） */
export const looksBlank = (cv: HTMLCanvasElement): boolean => {
  if (!(cv.width > 0 && cv.height > 0)) return true;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 12;
    const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(cv, 0, 0, 12, 12);
    const d = g.getImageData(0, 0, 12, 12).data; c.width = c.height = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 2) return false;
    return true;
  } catch { return false; }
};
/** 測試用：進構圖時救回幾次、為什麼 */
export const noteComposeSave = (why: string) => { const w = window as any; (w.__abaiComposeSaves ??= []).push(why); };

/** 比例按鈕的外形：底色和選中的白框是同一條曲線（CSS 圓角邊框在半個像素的位置上，上下會一粗一細，直邊接圓頭也有折角）。
 *  整張圖對到螢幕的整數像素，框線剛好佔滿整數個像素，四邊一樣粗 */
const ChipShape = ({ on }: { on: boolean }) => {
  const ref = useRef<SVGSVGElement>(null), [box, setBox] = useState({ w: 0, h: 36, x: 0, y: 0 });
  useLayoutEffect(() => {
    const el = ref.current?.parentElement; if (!el) return;
    const fit = () => {
      const r = el.getBoundingClientRect(), d = window.devicePixelRatio || 1; if (!r.width || Math.abs(r.width - el.offsetWidth) > 1) return;   // 進場動畫縮放途中不量
      const snap = (v: number) => Math.round(v * d) / d, x = snap(r.left) - r.left, y = snap(r.top) - r.top, w = snap(r.width), h = snap(r.height);
      setBox(b => Math.abs(b.w - w) + Math.abs(b.h - h) + Math.abs(b.x - x) + Math.abs(b.y - y) < .01 ? b : { w, h, x, y });
    };
    fit(); const t = window.setTimeout(fit, 420), ro = new ResizeObserver(fit); ro.observe(el);
    return () => { clearTimeout(t); ro.disconnect(); };
  }, [on]);
  const line = Math.max(1, Math.round(window.devicePixelRatio || 1)) / (window.devicePixelRatio || 1);
  return <svg ref={ref} data-chip-shape={on ? 'on' : 'off'} aria-hidden="true" className="absolute left-0 top-0 pointer-events-none" width={box.w} height={box.h} viewBox={`0 0 ${box.w || 1} ${box.h}`} style={{ overflow: 'visible' /* 圖的範圍自己也會被取整，貼著邊的線會被切平 */, transform: box.x || box.y ? `translate(${box.x}px, ${box.y}px)` : undefined }}>
    {box.w > 0 && <><path d={capsulePath(box.w, box.h)} fill="#161616" />
      <path data-chip-ring d={capsulePath(box.w, box.h, line / 2)} fill="none" stroke="#fff" strokeWidth={line} style={{ opacity: on ? 1 : 0, transition: 'opacity .2s' }} /></>}
  </svg>;
};

export const ComposeStudio: React.FC<ComposeStudioProps> = ({ image, geo, onChange, onApply, onCancel, zIndex = 70, hideKeystone, footerHeight = FOOTER_H, stageLimit, stageInset, showFooterDivider = false, alignCenter, entrance = false }) => {
  const [tab, setTab] = useState<Tab>('crop');
  const [keystoneAxis, setKeystoneAxis] = useState<'v' | 'h' | null>(null);
  /* ── 進場動畫（只動按鈕與控制，照片不動）──
     一進構圖：上面「取消／重設／完成」淡入；中間那一列的控制依序浮上來；下面四個小分頁依序浮上來；
     裁切框四個角的括號從外面輕輕扣回框角（構圖特有的那一下，表示「可以拖了」）。
     切換小分頁（裁切／角度／翻轉／梯形）時，中間那一列的新控制同樣浮上來；角度、梯形的刻度尺從中間往兩邊展開 */
  const rootRef = useRef<HTMLDivElement>(null);
  /* 角度兩側、翻轉、梯形的按鈕：App 裡是原生玻璃（同位置、同大小），網頁那幾顆變透明只負責排版 */
  const overNative = useNativeOver('compose-over', false, true, () => rootRef.current?.querySelector<HTMLElement>('[data-compose-controls]') ?? null);
  const firstTabRef = useRef(true);
  useLayoutEffect(() => {
    if (!entrance) return;
    const root = rootRef.current;
    if (!root) return;
    const first = firstTabRef.current;
    firstTabRef.current = false;
    const controls = root.querySelector('[data-compose-controls]');
    const items: Element[] = controls ? Array.from(controls.querySelectorAll<Element>('button, [data-compose-ruler]')).filter(e => !(controls.hasAttribute('data-native-over') && e.hasAttribute('data-over-id'))) : [];   // 原生玻璃那幾顆自己有進場
    const ruler = controls?.querySelector('[data-compose-ruler]');
    riseIn(items.filter(el => el !== ruler), { delay: first ? 60 : 0, stagger: 22 });
    if (ruler) fadeIn(ruler, { scaleX: 0.9, dur: 380, delay: first ? 90 : 30 });
    if (!first) return;
    fadeIn(root.querySelector('[data-compose-head]'), { dur: 260 });
    riseIn(root.querySelectorAll('[data-compose-tabs] button'), { delay: 120, stagger: 30, y: 8 });
    root.querySelectorAll('[data-compose-corner]').forEach((el, k) => fadeIn(el, { scale: 1.35, dur: 420, delay: 140 + k * 25 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, keystoneAxis]);
  const lastTickRef = useRef<number | null>(null);
  const rulerDragRef = useRef<{ startX: number; startValue: number; width: number } | null>(null);
  const [rulerVisual, setRulerVisual] = useState<number | null>(null);
  // 梯形藏起來的時候，萬一停在那一頁（或之後被藏起來）就退回裁切
  useEffect(() => { if (hideKeystone && tab === 'keystone') setTab('crop'); }, [hideKeystone, tab]);
  const stageWrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  const [nudge, setNudge] = useState({ x: 0, y: 0 });
  /** 拖滑桿或縮放時先用低解析度重算，不然每動一格都要重取樣整張圖，看起來就是一幀一幀的 */
  const [live, setLive] = useState(false);
  /** 九宮格只在裁切框正在移動／縮放時顯示；DOM 常駐才能完整播放離場淡出。 */
  const [cropInteracting, setCropInteracting] = useState(false);

  const geoRef = useRef(geo);
  useEffect(() => { geoRef.current = geo; }, [geo]);

  // 底圖只跟翻轉/鏡像/角度/梯形有關，跟裁切框無關，所以裁切拖曳不會重畫。
  /* 拖曳中只有「梯形」需要降成小圖（逐點變形）；角度、縮放這些是仿射，GPU 一次畫完（見 warpCanvas），
     拖的時候就用跟放手一樣的解析度，放手時畫面不會跳一下 */
  const workMax = live && (geo.keyV || geo.keyH) ? LIVE_MAX : STAGE_MAX;
  const baseKey = `${geo.quarter}|${geo.angle}|${geo.flipH}|${geo.flipV}|${geo.keyV}|${geo.keyH}|${geo.zoom}|${geo.offset?.x}|${geo.offset?.y}|${workMax}`;
  const [redo, setRedo] = useState(0);
  const baseCanvas = useMemo(() => {
    if (!image) return null;
    return stageAndWarp(image, (image as any).naturalWidth || (image as any).videoWidth || image.width, (image as any).naturalHeight || (image as any).videoHeight || image.height, geo, workMax);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image, baseKey, redo]);
  /* 底圖（一張 5～9 MB）換新的、離開構圖時馬上還給系統：不還的話每進出一次就留一張，久了網頁程序會因為記憶體太多被系統關掉。
     晚一拍才還：同一刻重新掛上來（開發模式）時還要用 */
  const baseAlive = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const mine = baseCanvas; baseAlive.current = mine; if (!mine) return;
    return () => { baseAlive.current = null; window.setTimeout(() => { if (baseAlive.current !== mine) mine.width = mine.height = 0; }, 0); };
  }, [baseCanvas]);
  useEffect(() => { const seen = canvasRef.current; return () => { window.setTimeout(() => { if (seen && !seen.isConnected) seen.width = seen.height = 0; }, 0); }; }, []);
  /* 畫出來整張是空的（照片還沒真的解碼好、系統剛把畫布收走）：等一下重畫，最多試 20 次（約 1.5 秒），不會停在黑的 */
  const redoRef = useRef(0);
  useEffect(() => {
    if (!baseCanvas || redoRef.current >= 20) return;
    if (!looksBlank(baseCanvas)) { redoRef.current = 99; return; }   // 有照片了：之後拖角度不用再檢查
    const t = window.setTimeout(() => { redoRef.current++; noteComposeSave('構圖畫出來是空的'); setRedo(n => n + 1); }, 70);
    return () => window.clearTimeout(t);
  }, [baseCanvas]);

  // 底圖畫到螢幕上，並算出裁切框要疊在哪裡。
  // 用 useLayoutEffect：stageSize 還是 0 的時候舞台沒有寬高，畫布會用自己的
  // 原始尺寸撐開（量到第一幀是 374×809，下一幀才縮成 238×516，看起來就是閃一下）。
  // layout effect 在繪製前就把尺寸算好，那一幀根本不會被畫出來。
  useLayoutEffect(() => {
    const wrap = stageWrapRef.current;
    const cvs = canvasRef.current;
    if (!wrap || !cvs || !baseCanvas) return;

    const fit = () => {
      const box = wrap.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) return;
      const finiteLimit = stageLimit && Number.isFinite(stageLimit.width) && Number.isFinite(stageLimit.height) && stageLimit.width > 0 && stageLimit.height > 0 ? stageLimit : null;
      const s = Math.min(
        box.width / baseCanvas.width,
        box.height / baseCanvas.height,
        finiteLimit ? finiteLimit.width / baseCanvas.width : Number.POSITIVE_INFINITY,
        finiteLimit ? finiteLimit.height / baseCanvas.height : Number.POSITIVE_INFINITY,
      );
      // round 而不是 floor：floor 會比一般預覽算出來的少 1px
      // 長圖的寬度四捨五入 1px，若再把它當作倍率上限，會把高度
      // 額外縮小好幾 px。比例相同時直接保留原先已呈現的整個框。
      const preserveFit = finiteLimit && finiteLimit.width <= box.width + .5 && finiteLimit.height <= box.height + .5 &&
        Math.abs(finiteLimit.width - finiteLimit.height * baseCanvas.width / baseCanvas.height) <= 1;
      const w = Math.max(1, Math.round(preserveFit ? finiteLimit.width : baseCanvas.width * s));
      const h = Math.max(1, Math.round(preserveFit ? finiteLimit.height : baseCanvas.height * s));
      cvs.width = baseCanvas.width;
      cvs.height = baseCanvas.height;
      const ctx = cvs.getContext('2d')!;
      ctx.clearRect(0, 0, cvs.width, cvs.height);
      ctx.drawImage(baseCanvas, 0, 0);
      setStageSize(prev => prev.w === w && prev.h === h ? prev : { w, h });
      /* 盒子置中後的中心跟編輯器那一張差多少就挪多少（只在差一點點的時候：真的差很多代表版面不一樣，就別硬拉） */
      const dx = alignCenter ? alignCenter.x - (box.left + box.width / 2) : 0;
      const dy = alignCenter ? alignCenter.y - (box.top + box.height / 2) : 0;
      const n = Math.abs(dx) <= 24 && Math.abs(dy) <= 24 ? { x: dx, y: dy } : { x: 0, y: 0 };
      setNudge(prev => Math.abs(prev.x - n.x) < 0.01 && Math.abs(prev.y - n.y) < 0.01 ? prev : n);
    };

    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [baseCanvas, stageLimit, alignCenter?.x, alignCenter?.y]);

  const activeRatio = useMemo(() => {
    const p = ASPECT_PRESETS.find(a => a.id === geo.aspect);
    if (!p) return null;
    if (p.id === 'orig' && baseCanvas) return baseCanvas.width / baseCanvas.height;
    return p.ratio;
  }, [geo.aspect, baseCanvas]);

  // 旋轉或梯形校正之後畫面四角會空出來，裁切框不能框到那裡
  const quad = useMemo(() => {
    if (!image) return [[0, 0], [1, 0], [1, 1], [0, 1]] as [number, number][];
    return outputQuad((image as any).naturalWidth || (image as any).videoWidth || image.width, (image as any).naturalHeight || (image as any).videoHeight || image.height, geo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image, baseKey]);

  const setGeo = useCallback((patch: Partial<GeoParams>) => {
    onChange({ ...geoRef.current, ...patch });
  }, [onChange]);

  // 底圖形狀一改變就把裁切框收回有效範圍，維持鎖定的比例
  useEffect(() => {
    if (!baseCanvas) return;
    const g = geoRef.current;
    if (cropFitsQuad(quad, g.crop)) return;
    const fitted = fitCropInsideQuad(quad, g.crop, baseCanvas.width, baseCanvas.height, activeRatio);
    onChange({ ...g, crop: fitted });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quad, baseCanvas]);

  // 換比例時把裁切框重新塞成合法的最大置中矩形
  const applyAspect = useCallback((id: string) => {
    const g = geoRef.current;
    const preset = ASPECT_PRESETS.find(a => a.id === id);
    if (!preset || !baseCanvas) { if (preset) onChange({ ...geoRef.current, aspect: id }); return; }
    if (id === 'free') { onChange({ ...g, aspect: id }); return; }
    const ratio = id === 'orig' ? baseCanvas.width / baseCanvas.height : preset.ratio;
    if (ratio === null) { onChange({ ...g, aspect: id }); return; }
    const full: CropRect = { x: 0, y: 0, w: 1, h: 1 };
    onChange({ ...g, aspect: id, crop: fitCropInsideQuad(quad, full, baseCanvas.width, baseCanvas.height, ratio) });
  }, [onChange, baseCanvas, quad]);

  // ---- 裁切框拖曳 ----
  const dragRef = useRef<{ id: HandleId; startX: number; startY: number; start: CropRect; baseOffset?: { x: number; y: number } } | null>(null);
  const pinchRef = useRef<{ startDist: number; startCrop: CropRect } | null>(null);

  const onHandleDown = (id: HandleId) => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* 有些瀏覽器會擋，忽略即可 */ }
    setCropInteracting(true);
    dragRef.current = {
      id, startX: e.clientX, startY: e.clientY,
      start: { ...geoRef.current.crop },
      baseOffset: { ...(geoRef.current.offset || { x: 0, y: 0 }) },
    };
  };

  const onHandleMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || !Number.isFinite(stageSize.w) || !Number.isFinite(stageSize.h) || stageSize.w <= 0 || stageSize.h <= 0) return;
    e.preventDefault();
    const dx = (e.clientX - d.startX) / stageSize.w;
    const dy = (e.clientY - d.startY) / stageSize.h;
    const s = d.start;
    let { x, y, w, h } = s;

    if (d.id === 'move') {
      x = Math.max(0, Math.min(1 - w, s.x + dx));
      y = Math.max(0, Math.min(1 - h, s.y + dy));
    } else {
      const left = d.id.includes('l');
      const right = d.id.includes('r');
      const top = d.id === 't' || d.id === 'tl' || d.id === 'tr';
      const bottom = d.id === 'b' || d.id === 'bl' || d.id === 'br';
      const isCorner = d.id.length === 2;

      if (activeRatio === null || stageSize.w === 0 || stageSize.h === 0) {
        /* 不鎖比例：每一條邊各自跟著手指走，對面那條邊釘住不動。
           夾的是「這條邊能走到哪」，所以撞到畫面邊緣就停在那裡，
           再怎麼拖也不會把對面那條邊推出去。 */
        if (left) { const nx = Math.max(0, Math.min(s.x + s.w - MIN_CROP, s.x + dx)); w = s.x + s.w - nx; x = nx; }
        if (right) { w = Math.max(MIN_CROP, Math.min(1 - s.x, s.w + dx)); }
        if (top) { const ny = Math.max(0, Math.min(s.y + s.h - MIN_CROP, s.y + dy)); h = s.y + s.h - ny; y = ny; }
        if (bottom) { h = Math.max(MIN_CROP, Math.min(1 - s.y, s.h + dy)); }
      } else {
        /* 鎖比例。這裡要避開兩個毛病：

           ① 頂到邊之後繼續拖，框會從「對角」長出去。
              原因是算完新的寬高之後，收尾是把「位置」夾回畫面內
              （x = clamp(x, 0, 1-w)）—— 一旦超出去，被推走的就是那個
              本來該釘死不動的角。正確的做法是夾「大小」：先算出這個
              錨點在畫面裡最多能長多大，再把寬高限制在那之內，
              錨點就永遠不動。

           ② 拖四個角時只認左右、不認上下。
              原因是舊寫法看到 left||right 就只用寬度去推高度，dy 整個
              沒用到 —— 手指往下拉沒反應、只有左右滑才會變大小，
              角也就跟著跑掉、不在手指底下了。
              做法是把手指投影到那條對角線上（正交投影），
              角會盡可能貼著手指走，斜著拉也順。 */
        const nRatio = activeRatio * (stageSize.h / stageSize.w);

        // 錨點：拖哪一邊／哪一角，對面那個就釘住（單邊則是另一軸維持置中）
        const ax = right ? s.x : left ? s.x + s.w : s.x + s.w / 2;
        const ay = bottom ? s.y : top ? s.y + s.h : s.y + s.h / 2;
        // 被拖的那一邊／那一角現在被手指帶到哪裡（絕對位置，不是累積量）
        const px = (right ? s.x + s.w : left ? s.x : s.x + s.w / 2) + dx;
        const py = (bottom ? s.y + s.h : top ? s.y : s.y + s.h / 2) + dy;

        let want: number;
        if (isCorner) {
          // 對角線方向是 (1, 1/nRatio)，把手指的位移投影上去
          const tx = Math.abs(px - ax), ty = Math.abs(py - ay);
          const k = 1 / nRatio;
          want = (tx + ty * k) / (1 + k * k);
        } else if (left || right) {
          want = Math.abs(px - ax);
        } else {
          want = Math.abs(py - ay) * nRatio;
        }

        // 這個錨點在畫面裡最多能長多大（橫豎各算一次，取小的）
        const maxWx = right ? 1 - ax : left ? ax : 2 * Math.min(ax, 1 - ax);
        const maxHy = bottom ? 1 - ay : top ? ay : 2 * Math.min(ay, 1 - ay);
        const lo = Math.max(MIN_CROP, MIN_CROP * nRatio);
        const hi = Math.max(lo, Math.min(maxWx, maxHy * nRatio));

        w = Math.min(Math.max(want, lo), hi);
        h = w / nRatio;
        x = right ? ax : left ? ax - w : ax - w / 2;
        y = bottom ? ay : top ? ay - h : ay - h / 2;
      }
    }

    const next = { x, y, w, h };
    if (![x,y,w,h].every(Number.isFinite)) return;
    // 不讓使用者把框拖到旋轉/校正後空出來的角落
    if (!cropFitsQuad(quad, next)) return;
    setGeo({ crop: next });
  };

  const onHandleUp = (e: React.PointerEvent) => {
    if (dragRef.current) {
      try { (e.currentTarget as Element).releasePointerCapture(e.pointerId); } catch { /* 同上 */ }
      dragRef.current = null;
    }
    setCropInteracting(false);
  };


  // 雙指縮放影像（框固定）
  const onStageTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length < 2) return;
    setCropInteracting(true);
    dragRef.current = null;   // 兩指落下就取消單指的平移
    pinchRef.current = {
      startDist: Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      ) || 1,
      startCrop: { ...geoRef.current.crop },
    };
  };

  const onStageTouchMove = (e: React.TouchEvent) => {
    const pz = pinchRef.current;
    if (!pz || e.touches.length < 2) return;
    if (e.cancelable) e.preventDefault();
    const d = Math.hypot(
      e.touches[0].clientX - e.touches[1].clientX,
      e.touches[0].clientY - e.touches[1].clientY
    );
    // 以框的中心等比縮放。放大時以四個方向最先碰到舞台邊界的倍率為上限：
    // 任一邊碰邊後整體立即停止，不能再靠夾值偷偷平移中心、繼續長大。
    const requestedScale = d / pz.startDist;
    const c = pz.startCrop;
    const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
    const halfW = c.w / 2, halfH = c.h / 2;
    const maxScale = Math.min(
      halfW > 0 ? cx / halfW : 1,
      halfW > 0 ? (1 - cx) / halfW : 1,
      halfH > 0 ? cy / halfH : 1,
      halfH > 0 ? (1 - cy) / halfH : 1,
    );
    const minScale = Math.max(MIN_CROP / c.w, MIN_CROP / c.h);
    const scale = Math.max(minScale, Math.min(requestedScale, maxScale));
    const w = c.w * scale;
    const h = c.h * scale;
    setGeo({ crop: {
      x: cx - w / 2,
      y: cy - h / 2,
      w, h,
    } });
  };

  const onStageTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length >= 2) return;
    pinchRef.current = null;
    setCropInteracting(false);
  };

  const cropStyle = {
    left: `${geo.crop.x * 100}%`,
    top: `${geo.crop.y * 100}%`,
    width: `${geo.crop.w * 100}%`,
    height: `${geo.crop.h * 100}%`,
  };

  const dirty = !isGeoIdentity(geo);

  /* 角度、梯形的刻度：只有震動、沒有聲音。每一格是系統轉盤那種乾脆的一小格（跟 iOS 的滾輪選單同一種），回到 0 明顯一下 */
  const tickFeedback = useCallback(dialHaptic, []);

  const tickSlider = (
    value: number,
    min: number,
    max: number,
    step: number,
    onVal: (v: number) => void,
    sensitivity = 0.72
  ) => (
    <div
      data-compose-ruler
      className="relative h-12 flex-1 min-w-0 overflow-hidden cursor-ew-resize select-none"
      style={{ touchAction: 'none' }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        rulerDragRef.current = { startX: e.clientX, startValue: value, width: Math.max(1, e.currentTarget.getBoundingClientRect().width) };
        lastTickRef.current = Math.round(value / step);
        setRulerVisual(value);
        setLive(true);
      }}
      onPointerMove={(e) => {
        const drag = rulerDragRef.current;
        if (!drag) return;
        // 以可見寬度換算範圍，但把靈敏度收斂到 72%；細小手勢更精確，
        // 從螢幕一側連續拖到另一側仍足以抵達端點。
        const raw = Math.max(min, Math.min(max, drag.startValue + ((drag.startX - e.clientX) / drag.width) * (max - min) * sensitivity));
        const tick = Math.round(raw / step);
        setRulerVisual(raw);
        if (lastTickRef.current !== tick) {
          lastTickRef.current = tick;
          tickFeedback(tick === 0);
          onVal(Math.max(min, Math.min(max, tick * step)));
        }
      }}
      onPointerUp={(e) => {
        rulerDragRef.current = null;
        try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
        setRulerVisual(null);
        setLive(false);
      }}
      onPointerCancel={() => { rulerDragRef.current = null; setRulerVisual(null); setLive(false); }}
    >
      <span className="absolute top-0 left-1/2 -translate-x-1/2 text-[10px] font-bold tracking-[0.12em] text-white/65 tabular-nums whitespace-nowrap pointer-events-none">
        {Math.round((rulerVisual ?? value) / step) * step > 0 ? '+' : ''}{Math.round((rulerVisual ?? value) / step) * step}{max <= 45 ? '°' : ''}
      </span>
      {Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step).map(tickValue => {
        const shown = rulerVisual ?? value;
        // 視覺間距與手勢靈敏度分離：完整範圍仍可一劃到底，刻度本身不會擠成一片。
        const offset = ((tickValue - shown) / step) * 6;
        if (Math.abs(offset) > 190) return null;
        const nearest = Math.round(shown / step) * step;
        const active = Math.abs(tickValue - nearest) < step / 2;
        const major = Math.round(tickValue / step) % 10 === 0;
        const zero = Math.abs(tickValue) < step / 2;
        // 零刻度離開中央、縮回短狀態後仍保留一點識別度：只比十格主刻度
        // 高 2px、亮一點，不搶中央活動刻度的視覺焦點。
        const baseHeight = zero ? 19 : (major ? 17 : 10);
        const baseOpacity = zero ? 0.68 : (major ? 0.52 : 0.28);
        return (
          <i
            key={tickValue}
            className="absolute bottom-0 w-px bg-white rounded-full pointer-events-none"
            style={{
              left: `calc(50% + ${offset}px)`,
              height: active ? 27 : baseHeight,
              opacity: active ? 1 : baseOpacity,
              transform: 'translateX(-50%)',
              // 經過中央時立即升高；只有離開中央才用 280ms 回落。
              // 快速拖動時，連續幾根舊刻度依序衰減，形成由高到低的尾波。
              transition: active
                ? 'none'
                : `height 280ms cubic-bezier(0.22,1,0.36,1), opacity 280ms ease${rulerVisual === null ? ', left 180ms cubic-bezier(0.2,0.8,0.2,1)' : ''}`,
            }}
          />
        );
      })}
    </div>
  );

  return (
    /* 這一整層的版面尺寸全部走 inline style，不走 class ——
       這個 App 掛的是 Tailwind 的瀏覽器版 JIT（cdn.tailwindcss.com），
       第一次看到某個 class 才會即時產生規則，中間至少會畫一幀「沒有那條規則」的畫面。
       構圖是唯一用到 pt-[15px]／h-[41px]／h-[86px]／max-h-[calc(100vh-340px)]／z-[70] 的地方，
       所以只有第一次進來會抖：量到照片先是 60,56,295,639（大一圈、高 15px），
       下一幀才變成正確的 79,71,257,556 —— 看起來就是「從上往下掉」。
       inline style 不經過樣式表，第一幀就是對的。 */
    /* 用 fixed ＋ 固定的上下留白，而不是 absolute inset-0。
       原因：inset-0 是「填滿呼叫端給的那個盒子」，而三個工具給的盒子不一樣 ——
       「編輯」給的是預覽區（上面還有它自己 56px 高的標題列、下面是 77px 的分頁列），
       兩個拼圖工具給的是整個螢幕。同一張照片因此在「編輯」落在 y≈90、
       在「經典拼圖」卻落在 y≈33，差了一整條標題列。

       改成固定 top:56 / bottom:77 之後，三個工具拿到的盒子完全一樣 ——
       而那個盒子正好就是「編輯」原本的預覽區，所以編輯這一支一個像素都沒變，
       另外兩支則對齊到它。上下讓出來的部分會露出各工具自己的標題列與分頁列，
       跟「編輯」的行為一致。 */
    <div
      ref={rootRef}
      className="fixed left-0 right-0 bg-black flex flex-col"
      style={{ zIndex, top: HEADER_H, bottom: footerHeight, borderBottom: showFooterDivider ? '1px solid rgba(255,255,255,0.1)' : undefined }}
    >
      <style>{`
      `}</style>


      {/* 舞台的可用高度＝預覽區 − 下面三列 = 100vh − 340px，跟一般預覽的
           maxHeight: calc(100vh - 340px) 完全一樣（下面三列合計 191px 就是為了湊這個）。
           上下不留內距，高度才會剛好相等；再往下推 15px，中心就跟一般預覽對齊
           —— 那 15px 是一般預覽在它自己的預覽區裡置中所產生的固定偏移，跟螢幕高度無關。 */}
      {/* 上方要留出瀏海／狀態列的高度。
           這一層是 absolute inset-0 的全螢幕覆蓋層（z-70），會蓋掉工具本身的
           標題列，所以安全區得自己留 —— 沒留的話，照片比較高的時候，
           上緣就會伸進瀏海底下被擋住（正是「進構圖時上面被裁到」）。
           那 15px 是原本讓中心跟一般預覽對齊的固定偏移，照舊加在後面。 */}
      <div
        className="flex-1 min-h-0 px-5 md:px-10"
        style={{ paddingTop: '15px', ...(stageInset === undefined ? {} : {paddingLeft:stageInset,paddingRight:stageInset}) }}
      >
        {/* 高度用跟一般預覽同一條上限夾住，兩邊算出來的尺寸才會一模一樣
             （不夾的話 flex-1 的可用高會因為底部欄的小數而差 1px） */}
        {/* 兩指縮放掛在最外面這一層，不是掛在裁切框上。
             不能只有裁切框自己接得到，不然框拖小之後，兩指放在框外面
             （壓暗的那一圈、甚至照片旁邊的黑邊）捏了完全沒反應 ——
             但那正是框小的時候手指最自然會放的位置。
             現在整個預覽區都算數：觸控事件會從裁切框、從角上的把手一路冒泡
             到這裡，所以框裡框外走的是同一套處理，不會重複也不會打架。
             touchAction 要一起搬上來，不然瀏覽器會先把兩指當成自己的縮放收走。 */}
        <div
          ref={stageWrapRef}
          className="w-full h-full flex items-center justify-center"
          /* 高度上限也要扣掉剛剛讓出去的安全區，不然舞台會比實際可用空間高，
             多出來的部分一樣會頂到瀏海。
             另外 100vh 在手機瀏覽器是「網址列收起來時」的高度（偏大），
             改用 100dvh 才是當下真正看得到的高度。 */
          style={{
            /* 340 = 固定內容 263 + 舊底欄 77。獨立編輯器底欄較短時必須用
               實際高度重算，否則構圖舞台下方會憑空留下舊版空位。 */
            maxHeight: `calc(100dvh - ${263 + footerHeight}px)`,
            touchAction: 'none',
          }}
          onTouchStart={onStageTouchStart}
          onTouchMove={onStageTouchMove}
          onTouchEnd={onStageTouchEnd}
          onTouchCancel={onStageTouchEnd}
        >
        {/* 在框外面按下去也能搬裁切框。
             不能只有框「裡面」接得到手勢，不然框拖小之後想再挪位置，
             手指非得先戳進那一小塊才行。落在框上或角上時，那邊自己會
             stopPropagation，所以走不到這裡 —— 兩種操作不會打架。 */}
        <div
          className="relative select-none"
          style={{ width: stageSize.w || undefined, height: stageSize.h || undefined, touchAction: 'none', transform: nudge.x || nudge.y ? `translate(${nudge.x}px,${nudge.y}px)` : undefined }}
          onPointerDown={onHandleDown('move')}
          onPointerMove={onHandleMove}
          onPointerUp={onHandleUp}
          onPointerCancel={onHandleUp}
        >
          <canvas data-compose-canvas ref={canvasRef} className="w-full h-full block" />

          {/* 裁切框外面壓暗。
               本來是拿四塊 bg-black/60 拼出來的，四塊的邊界都落在同一個小數座標上，
               但各自四捨五入的結果不見得接得起來：差一點就漏出一條亮線，疊一點就變成
               一條更暗的線（0.6 疊 0.6 是 0.84）。拖動時兩種狀態交替出現，
               看起來就是「遮罩旁邊有條線在閃」。
               改成一塊剛好貼在裁切框上、什麼都不畫的元素，用外擴陰影把外圍壓暗 ——
               只上色一次、完全沒有接縫，怎麼拖都不會有線。外層 overflow-hidden
               負責把那圈很大的陰影收在舞台裡。 */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none"
            viewBox="0 0 1 1"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d={`M0 0H1V1H0Z M${geo.crop.x} ${geo.crop.y}H${geo.crop.x + geo.crop.w}V${geo.crop.y + geo.crop.h}H${geo.crop.x}Z`}
              fill="rgba(0,0,0,0.6)"
              fillRule="evenodd"
            />
          </svg>

          {/* 裁切框 */}
          <div
            className="absolute border border-white/90"
            data-geo={`${geo.zoom}|${(geo.offset?.x ?? 0).toFixed(3)}|${(geo.offset?.y ?? 0).toFixed(3)}`}
            style={{ ...cropStyle, touchAction: 'none', willChange: 'left, top, width, height' }}
            onPointerDown={onHandleDown('move')}
            onPointerMove={onHandleMove}
            onPointerUp={onHandleUp}
            onPointerCancel={onHandleUp}
          >
            {/* 三分格線只在拖動／縮放裁切框時出現。元素不拆掉，確保鬆手後的
                500ms 離場不會被 React 直接截斷。 */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                opacity: cropInteracting ? 1 : 0,
                transition: 'opacity 500ms cubic-bezier(0.22, 1, 0.36, 1)',
                willChange: 'opacity',
              }}
            >
              <svg className="block w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <g opacity="0.25">
                  <path
                    d="M33.333 0V100 M66.667 0V100 M0 33.333H100 M0 66.667H100"
                    fill="none"
                    stroke="white"
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              </svg>
            </div>

            {HANDLES.map(hd => {
              const corner = hd.id.length === 2;
              return (
                <div
                  key={hd.id}
                  onPointerDown={onHandleDown(hd.id)}
                  onPointerMove={onHandleMove}
                  onPointerUp={onHandleUp}
                  onPointerCancel={onHandleUp}
                  className="absolute"
                  style={{
                    left: `${hd.x * 100}%`,
                    top: `${hd.y * 100}%`,
                    width: corner ? 34 : 30,
                    height: corner ? 34 : 30,
                    transform: 'translate(-50%, -50%)',
                    touchAction: 'none',
                    cursor: corner ? 'nwse-resize' : (hd.id === 't' || hd.id === 'b' ? 'ns-resize' : 'ew-resize'),
                  }}
                >
                  <div
                    data-compose-corner={corner ? '' : undefined}
                    className={`absolute bg-white ${corner ? '' : 'shadow-[0_1px_4px_rgba(0,0,0,0.6)]'}`}
                    style={corner
                      // 外掛式括號：兩段線方向與框角一致，但整體位於框外；
                      // 線條內緣剛好貼住裁切框外緣，角落不加陰影。
                      ? {
                          width: 20, height: 20,
                          left: '50%',
                          top: '50%',
                          transform: hd.id === 'tl' ? 'translate(-3px, -3px)'
                            : hd.id === 'tr' ? 'translate(calc(-100% + 3px), -3px)'
                            : hd.id === 'br' ? 'translate(calc(-100% + 3px), calc(-100% + 3px))'
                            : 'translate(-3px, calc(-100% + 3px))',
                          background: 'transparent',
                          borderLeft: hd.x === 0 ? '3px solid white' : undefined,
                          borderRight: hd.x === 1 ? '3px solid white' : undefined,
                          borderTop: hd.y === 0 ? '3px solid white' : undefined,
                          borderBottom: hd.y === 1 ? '3px solid white' : undefined,
                        }
                      : {
                          width: (hd.id === 't' || hd.id === 'b') ? 20 : 3,
                          height: (hd.id === 't' || hd.id === 'b') ? 3 : 20,
                          left: hd.id === 'r' ? '50%' : hd.id === 'l' ? undefined : '50%',
                          right: hd.id === 'l' ? '50%' : undefined,
                          top: hd.id === 'b' ? '50%' : hd.id === 't' ? undefined : '50%',
                          bottom: hd.id === 't' ? '50%' : undefined,
                          transform: (hd.id === 't' || hd.id === 'b') ? 'translateX(-50%)' : 'translateY(-50%)',
                        }}
                  />
                </div>
              );
            })}
          </div>
        </div>
        </div>
      </div>

      <div className="shrink-0">
      <header data-compose-head className="shrink-0 flex items-center justify-between px-5 w-full max-w-3xl mx-auto" style={{ height: 41 }}>
        <button
          onClick={onCancel}
          className="text-[11px] font-bold tracking-[0.2em] text-white/50 hover:text-white transition-colors px-2 py-1"
        >
          取消
        </button>
        <button
          onClick={() => onChange({ ...DEFAULT_GEO, crop: { ...FULL_CROP }, offset: { x: 0, y: 0 } })}
          disabled={!dirty}
          className={`text-[11px] font-bold tracking-[0.2em] px-2 py-1 transition-colors ${dirty ? 'text-white/60 hover:text-white' : 'text-white/15'}`}
        >
          重設
        </button>
        <button
          onClick={onApply}
          className="text-[11px] font-black tracking-[0.2em] text-white px-2 py-1"
        >
          完成
        </button>
      </header>
        <div data-compose-controls data-native-over={overNative ? '' : undefined} className="flex items-center" style={{ height: 86 }}>
          {tab === 'crop' && (
            /* 左右兩邊淡進黑底：按鈕滑到邊緣時漸漸消失，不是被螢幕邊緣硬切 */
            <div className="w-full flex overflow-x-auto no-scrollbar px-4 py-2" /* 上下留空：以前跟按鈕剛好一樣高，白框下緣被切掉一截（手機實拍：三邊 2.9、下緣 1.9 像素） */
                 /* 兩側淡進黑底：只在那一邊還能滑的時候才淡（見 utils/edgeFade） */
                 ref={edgeFadeRef}>
              <div className="flex gap-2 mx-auto pr-6">
              {ASPECT_PRESETS.map(a => (
                <button
                  key={a.id} data-haptic="tick" data-compose-chip={geo.aspect === a.id ? 'on' : 'off'}
                  onClick={() => applyAspect(a.id)}
                  className={`relative shrink-0 h-9 px-[15px] rounded-full text-[11px] font-bold tracking-[0.1em] transition-colors duration-200 ${
                    geo.aspect === a.id ? 'text-white' : 'text-white/[0.68]'
                  }`}
                >
                  <ChipShape on={geo.aspect === a.id} />
                  <span className="relative">{a.label}</span>
                </button>
              ))}
              </div>
            </div>
          )}

          {tab === 'angle' && (
            <div className="w-full flex items-center gap-3 px-5 -translate-y-1">
                <button
                  onClick={() => setGeo({ quarter: (geo.quarter + 3) % 4 })}
                  data-compose-chip="off" data-compose-pair="" data-haptic="turn" data-over-id="left" aria-label="逆時針旋轉 90 度"
                  className="w-12 h-11 shrink-0 rounded-full bg-white/[0.06] border border-white/10 text-white/70 hover:text-white flex items-center justify-center"
                >
                  <Icon name="rotate_left" className="text-xl" />
                </button>
                {tickSlider(geo.angle, -45, 45, 1, v => setGeo({ angle: v }))}
                <button
                  onClick={() => setGeo({ quarter: (geo.quarter + 1) % 4 })}
                  data-compose-chip="off" data-compose-pair="" data-haptic="turn" data-over-id="right" aria-label="順時針旋轉 90 度"
                  className="w-12 h-11 shrink-0 rounded-full bg-white/[0.06] border border-white/10 text-white/70 hover:text-white flex items-center justify-center"
                >
                  <Icon name="rotate_right" className="text-xl" />
                </button>
            </div>
          )}

          {tab === 'flip' && (
            <div className="w-full h-full relative">
              <div className="absolute left-0 right-0 flex justify-center gap-2 px-4 [&>*]:shrink-0" style={{ top: BUTTON_ROW_TOP }}>
              <button
                data-compose-pair="" data-haptic="turn" data-over-id="flipH" data-over-title="水平翻轉" data-over-on={geo.flipH ? '1' : '0'} data-compose-chip={geo.flipH ? 'on' : 'off'} onClick={() => setGeo({ flipH: !geo.flipH })}
                className={`shrink-0 h-9 px-3.5 rounded-full text-[11px] font-bold tracking-[0.1em] border flex items-center gap-1.5 transition-[background-color,color,border-color] duration-200 ${
                  geo.flipH ? 'bg-white text-black border-white' : 'bg-white/[0.06] text-white/60 border-white/10'
                }`}
              >
                <Icon name="flip" className="text-base" />水平翻轉
              </button>
              <button
                data-compose-pair="" data-haptic="turn" data-over-id="flipV" data-over-title="垂直翻轉" data-over-on={geo.flipV ? '1' : '0'} data-compose-chip={geo.flipV ? 'on' : 'off'} onClick={() => setGeo({ flipV: !geo.flipV })}
                className={`shrink-0 h-9 px-3.5 rounded-full text-[11px] font-bold tracking-[0.1em] border flex items-center gap-1.5 transition-[background-color,color,border-color] duration-200 ${
                  geo.flipV ? 'bg-white text-black border-white' : 'bg-white/[0.06] text-white/60 border-white/10'
                }`}
              >
                <Icon name="flip" className="text-base rotate-90" />垂直翻轉
              </button>
              </div>
            </div>
          )}

          {tab === 'keystone' && (
            keystoneAxis === null ? (
              <div className="w-full h-full relative">
              <div className="absolute left-0 right-0 flex justify-center gap-2 px-4 [&>*]:shrink-0" style={{ top: BUTTON_ROW_TOP }}>
                <button data-compose-chip="off" data-compose-pair="" data-haptic="turn" data-over-id="key-v" data-over-title="垂直" onClick={() => setKeystoneAxis('v')} className="h-9 px-3.5 rounded-full bg-white/[0.06] border border-white/10 text-white/65 flex items-center text-[11px] font-bold tracking-[0.1em] active:scale-[0.97]">
                  垂直
                </button>
                <button data-compose-chip="off" data-compose-pair="" data-haptic="turn" data-over-id="key-h" data-over-title="水平" onClick={() => setKeystoneAxis('h')} className="h-9 px-3.5 rounded-full bg-white/[0.06] border border-white/10 text-white/65 flex items-center text-[11px] font-bold tracking-[0.1em] active:scale-[0.97]">
                  水平
                </button>
              </div>
              </div>
            ) : (
              <div className="w-full flex items-center gap-3 px-5 -translate-y-1">
                <button
                  data-haptic="turn" data-over-id="key-back" onClick={() => setKeystoneAxis(null)}
                  aria-label="返回梯形方向选择"
                  className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center bg-white/10 hover:bg-white/20 transition-colors text-white active:scale-[0.96]"
                >
                  <Icon name="arrow_back" className="text-lg" />
                </button>
                {keystoneAxis === 'v'
                  ? tickSlider(geo.keyV, -100, 100, 1, v => setGeo({ keyV: v }), 0.36)
                  : tickSlider(geo.keyH, -100, 100, 1, v => setGeo({ keyH: v }), 0.36)}
                <span className="w-10 h-10 shrink-0" aria-hidden="true" />
              </div>
            )
          )}
        </div>

        {/* 這一排是構圖的小分類，接在編輯器的分頁列上面 —— 不是螢幕最底下那一排，
             所以不用留 safe-area 的空間，留了會多出一塊黑的。 */}
        {/* 41 + 86 + 64 = 191，就是舞台可用高＝100vh − 340px 的由來，
             所以這三列的高度都要在第一幀就成立 —— 一律走 inline style。 */}
        <div data-compose-tabs className="border-t border-white/10 bg-black" style={{ height: 64 }}>
          <div className="flex h-full w-full max-w-2xl mx-auto">
          {([
            ['crop', 'crop', '裁切'],
            ['angle', 'rotate_90_degrees_ccw', '角度'],
            ['flip', 'flip', '翻轉'],
            ['keystone', 'transform', '梯形'],
          ] as [Tab, string, string][]).filter(([id]) => !(hideKeystone && id === 'keystone')).map(([id, icon, label]) => (
            <button
              key={id} data-tool-tab={tab === id ? 'on' : 'off'}
              onClick={() => { setTab(id); if (id === 'keystone') setKeystoneAxis(null); }}
              className={`flex-1 flex flex-col items-center justify-center gap-1 transition-colors duration-200 ${tab === id ? 'text-white' : 'text-white/20'}`}
            >
              {/* 梯形那顆自己畫。Material Symbols 的 transform 是四支箭頭，
                   跟「梯形校正」對不太起來。改成真的畫一個上窄下寬的梯形，
                   就是由下往上拍建築物會看到的那個形狀。
                   20px 是為了對齊旁邊三顆的 text-xl（字型圖示是 1em）；
                   選到的時候填滿、沒選到的時候只有外框，跟 Icon 的 fill 一致。 */}
              {id === 'keystone' ? (
                /* 佔的位置直接用同一種圖示撐出來：圖和字才會跟旁邊三顆同一條線 */
                <span data-keystone-icon className="relative inline-flex shrink-0"><Icon name={icon} className="text-xl invisible" />
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" className="absolute inset-0 m-auto">
                  <path
                    d="M8 5.5H16L20 18.5H4Z"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                  />
                </svg></span>
              ) : (
                <Icon name={icon} className="text-xl" fill={tab === id} />
              )}
              <span className="text-[9px] font-black uppercase tracking-[0.2em]">{label}</span>
            </button>
          ))}
          </div>
        </div>
      </div>
    </div>
  );
};

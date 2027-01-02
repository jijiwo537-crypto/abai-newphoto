import {TOOL_HEADER_SAVE_CLASS} from '../utils/nativeToolSave';
import {usePictureOutput} from '../utils/pictureOutput';
/* 點陣文字：照片轉成可以複製貼上的點字圖案（演算法見 utils/dotArt）
   版面跟美顏同一套：上面成品（黑底白點、即時更新、可以用手指畫點／擦點），
   預覽下緣懸空放換照片、線稿／陰影、反轉；下面一塊滑桿和一排工具；右上角複製、儲存成圖片。 */
import { qaExpose } from '../utils/qaExpose';
import { ZoomDriver } from '../utils/zoomDriver';
import { useNativeOver } from '../utils/nativeOver';
import { openGlassMenu, tell } from '../utils/nativeGlass';
import { DotZoomGL, GLOW_UNIT, glowReach, type DotView } from '../utils/dotZoomGL';
import { dropImgOnUnmount } from '../utils/imgRelease';
import { CH, DOT, SPACE_MIN, SPACE_MAX, layoutFor, toAxis, type Layout } from '../utils/dotLayout';
import { slideBack, revealBack } from '../utils/pageTransition';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Copy, Check, Eraser, Paintbrush } from 'lucide-react';
import { Icon } from './Icon';
import { Glyph } from './Glyph';
import { SaveButton } from './SaveButton';
import { BusySpinner } from './BusySpinner';
import { ExportActionLift } from './ExportActionLift';
import { SLIDER_RELEASE_EVENT, sliderHeld } from '../utils/sliderTouch';
import { useStandaloneToolViewport, standaloneToolViewportCSS } from '../utils/useStandaloneToolViewport';
import { DOT_ART_DEFAULTS, DOT_ART_SHADE_THRESHOLD, DotArtSession, prepareDotArtImage, warmLineArtModel, releaseDotArtWorkers, type DotArtFrame, type DotArtSettings, curveT, CURVE_N } from '../utils/dotArt';

type Kind = 'line' | 'shade';
type ToolId = 'width' | 'threshold' | 'lines' | 'group' | 'spacing' | 'glow' | 'draw';
interface ToolDef { id: ToolId; label: string; glyph: React.ReactNode; min: number; max: number }
/* 密度＝橫向幾個字（越多點越多、越細）；輪廓＝照片裡的輪廓線描出多少；數量＝點幾個一組排；間距＝點跟點之間空多少（1＝原本）。
   圖示沿用其他功能的同名工具：間距＝多格拼圖描邊的「間距」、明暗＝調節的亮度、筆刷＝人像修容；
   輪廓用空心星星；發光＝一顆亮點加兩圈光暈；數量＝框起來的一組點。
   擦除跟筆刷同一頁：滑桿左邊那顆按鈕切換，圖示跟創意拼圖的畫筆／橡皮擦一樣 */
const TOOLS: ToolDef[] = [
  { id: 'width', label: '密度', glyph: <Icon name="apps" className="text-xl" />, min: 0, max: 100 },
  { id: 'threshold', label: '明暗', glyph: <Icon name="light_mode" className="text-xl" />, min: 0, max: 100 },
  { id: 'lines', label: '輪廓', glyph: <Icon name="star_outline" className="text-xl" />, min: 0, max: 20 },
  { id: 'group', label: '數量', glyph: <Glyph k="group" size={20} />, min: 1, max: 8 },
  { id: 'spacing', label: '間距', glyph: <Glyph k="gap" size={20} />, min: SPACE_MIN, max: SPACE_MAX },
  { id: 'glow', label: '發光', glyph: <Icon name="dot_glow" className="text-xl" />, min: 0, max: 100 },
  { id: 'draw', label: '筆刷', glyph: <Icon name="brush" className="text-xl" />, min: 1, max: 8 },
];
/** 密度滑桿看起來是 0～100，實際是 40～100 個字（0 → 40 字、100 → 100 字；40 字＝舊版滑桿的 25） */
const WIDTH_MIN = 40, WIDTH_MAX = 100;
const widthOf = (v: number) => Math.round(WIDTH_MIN + (WIDTH_MAX - WIDTH_MIN) * Math.round(v) / 100);
const sliderOfWidth = (w: number) => (w - WIDTH_MIN) / (WIDTH_MAX - WIDTH_MIN) * 100;
/** 滑桿是連續的（拖起來不會一格一格），算圖時才取到該有的刻度 */
const snap = (id: ToolId, v: number) => (id === 'threshold' ? Math.round(v * 1000) / 1000 : Math.round(v));

/* 明暗滑桿：算法照網站（門檻值 0.01～0.99），但滑桿位置改成「點亮的點有多少」平均分布。
   照網站原本的刻度，偏暗或偏亮的照片有一大段滑桿完全沒變化（點全滿／全空），看起來像沒反應；
   現在依這張照片算出的對照表換算，滑桿每一段都會改變點的多寡。預設值還是網站的 0.80（結果一模一樣）。 */
/** 對照表 → 滑桿刻度：每一段的寬度＝一半看點的多寡變了多少、一半平均分給「有變化的範圍」；
    頭尾整段都是全滿或全空（怎麼調都一樣）的部分寬度是 0。回傳每個取樣點在滑桿上的位置（0～1） */
const scaleOf = (c: Float32Array): Float64Array | null => {
  const N = c.length, first = c[0], last = c[N - 1];
  if (Math.abs(first - last) < 1e-4) return null;
  let a = 0, b = N - 1;
  while (a < N - 1 && Math.abs(c[a + 1] - first) < 1e-6) a++;   // 開頭不會變的那一段
  while (b > 0 && Math.abs(c[b - 1] - last) < 1e-6) b--;         // 結尾不會變的那一段
  const total = Math.abs(last - first), segs = Math.max(1, b - a), w = new Float64Array(N);
  for (let k = 1; k < N; k++) {
    const active = k > a && k <= b;
    w[k] = w[k - 1] + (active ? 0.5 * Math.abs(c[k] - c[k - 1]) / total + 0.5 / segs : 0);
  }
  const end = w[N - 1] || 1;
  for (let k = 0; k < N; k++) w[k] /= end;
  return w;
};
/** 明暗值 → 滑桿位置（0～100） */
const posOfT = (c: Float32Array | null, t: number) => {
  const w = c && scaleOf(c);
  if (!w) return (t - 0.01) / 0.98 * 100;
  const x = Math.max(0, Math.min(CURVE_N - 1, (t - 0.01) / 0.98 * (CURVE_N - 1))), i = Math.min(CURVE_N - 2, Math.floor(x)), f = x - i;
  return (w[i] * (1 - f) + w[i + 1] * f) * 100;
};
/** 滑桿位置（0～100）→ 明暗值 */
const tOfPos = (c: Float32Array | null, p: number) => {
  const w = c && scaleOf(c), q = p / 100;
  if (!w) return 0.01 + 0.98 * q;
  for (let k = 1; k < CURVE_N; k++) if (w[k] >= q && w[k] > w[k - 1]) {
    const f = (q - w[k - 1]) / (w[k] - w[k - 1]);
    return curveT(k - 1) + (curveT(k) - curveT(k - 1)) * Math.max(0, Math.min(1, f));
  }
  return q <= 0 ? 0.01 : 0.99;
};

/* 點字 ⇄ 點陣：每格 8 個位元對應的位置 [欄, 列] */
const POS = [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [0, 3], [1, 3]];
const BIT_AT = [[0, 3], [1, 4], [2, 5], [6, 7]];   // [列][欄] → 位元

/** 預覽下緣懸空那一排（換照片／線稿陰影／反轉）佔的高度：點陣畫在它上面，手指畫點時不會被按鈕擋到 */
const BOTTOM_ROW = 68;
/** 筆刷半徑（點距）：跟著滑桿連續變（不取整數），調大小時中間的圈平滑地變大變小 */
const brushRad = (v: number) => Math.max(0.5, v - 0.5);

/** 整張照片的點陣（W＝字數×2、H＝列數×4），1＝有點 */
interface Bits { W: number; H: number; d: Uint8Array }
const textToBits = (f: DotArtFrame, invert: boolean): Bits => {
  const W = f.cols * 2, H = f.rows * 4, d = new Uint8Array(W * H);
  const lines = f.text.split('\n'), cols = Math.max(0, ...lines.map(l => l.length));
  for (let y = 0; y < lines.length; y++) {
    const l = lines[y];
    for (let x = 0; x < cols; x++) {
      let code = x < l.length ? l.charCodeAt(x) - 0x2800 : 0;
      if (code < 0 || code > 0xff) code = 0;
      if (invert) code ^= 0xff;   // 反轉只翻成品的範圍（跟網站一樣，四周收掉的空白不翻）
      if (!code) continue;
      for (let k = 0; k < 8; k++) if (code & (1 << k)) d[((f.top + y) * 4 + POS[k][1]) * W + (f.left + x) * 2 + POS[k][0]] = 1;
    }
  }
  return { W, H, d };
};
/** 點陣 → 點字文字（收掉四周空白）；全空白回傳 null */
const bitsToText = (b: Bits): { text: string; x0: number; y0: number; cols: number; rows: number } | null => {
  const C = b.W / 2, R = b.H / 4, codes = new Uint8Array(C * R);
  let x0 = C, x1 = -1, y0 = R, y1 = -1;
  for (let y = 0; y < b.H; y++) for (let x = 0; x < b.W; x++) if (b.d[y * b.W + x]) {
    const cx = x >> 1, cy = y >> 2;
    codes[cy * C + cx] |= 1 << BIT_AT[y & 3][x & 1];
    if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
  }
  if (x1 < 0) return null;
  const rows: string[] = [];
  for (let y = y0; y <= y1; y++) {
    let s = '';
    for (let x = x0; x <= x1; x++) s += String.fromCharCode(0x2800 + codes[y * C + x]);
    rows.push(s);
  }
  return { text: rows.join('\n'), x0, y0, cols: x1 - x0 + 1, rows: y1 - y0 + 1 };
};
/** 圓點的直徑：面積跟以前的方點（邊長 L.dot 個字寬）一樣大，改成圓的整張不會變暗；永遠跟著字寬 */
const dotSize = (cw: number, L: Layout) => cw * L.dot * 2 / Math.sqrt(Math.PI);
/* ── 畫點、畫光（utils/dotZoomGL）：畫面、放大、存檔都是它畫的，看到的跟存出來的一樣。
   一張離屏的顯示卡畫布畫好再抄到要的那張；一張裝不下（存檔）就分成幾塊，記憶體不會一次吃很多 ── */
const painter: { gl: DotZoomGL | null; bits: Uint8Array | null } = { gl: null, bits: null };
const dropPainter = () => { painter.gl?.dispose(); painter.gl = null; painter.bits = null; };
/** 顯示卡不能用時的備援：同樣的圓點、同樣三層光（貼圖就是這樣畫的），用一般畫布 */
const paintPlain = (g: CanvasRenderingContext2D, b: Bits, v: DotView) => {
  const r = v.d / 2, c = document.createElement('canvas'); c.width = v.w; c.height = v.h; const q = c.getContext('2d')!; q.fillStyle = '#fff'; q.beginPath();
  for (let y = 0; y < b.H; y++) for (let x = 0; x < b.W; x++) if (b.d[y * b.W + x]) { const X = v.ox + v.px[x] * v.cw, Y = v.oy + v.py[y] * v.ch; q.moveTo(X + r, Y); q.arc(X, Y, r, 0, 7); }
  q.fill(); g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  if (v.mode !== 'dots' && v.glow > 0) { const far = v.w + v.h; g.shadowColor = '#fff'; g.shadowOffsetX = far; for (const k of [1, 2, 3]) { g.shadowBlur = 2 * k * GLOW_UNIT * v.glow * v.d; g.drawImage(c, -far, 0); } g.shadowColor = 'transparent'; g.shadowBlur = g.shadowOffsetX = 0; }
  if (v.mode !== 'glow') g.drawImage(c, 0, 0); g.restore(); c.width = c.height = 0;
};
/** fresh＝點有改過，要重新送進顯示卡 */
const paintDots = (out: HTMLCanvasElement, b: Bits, v: DotView, fresh = false) => {
  if (out.width !== v.w || out.height !== v.h) { out.width = v.w; out.height = v.h; }
  const g = out.getContext('2d')!;
  for (let turn = 0; turn < 2; turn++) {   // 顯示卡的內容被系統收走過：重開一張再畫一次
    if (painter.gl?.lost) dropPainter();
    const gl = painter.gl ??= DotZoomGL.create(document.createElement('canvas')); if (!gl) break;
    if (fresh || painter.bits !== b.d) { gl.bits(b.d, b.W, b.H); painter.bits = b.d; }
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, v.w, v.h); let ok = true;
    for (let y = 0; ok && y < v.h; y += gl.max) for (let x = 0; ok && x < v.w; x += gl.max) {
      const w = Math.min(gl.max, v.w - x), h = Math.min(gl.max, v.h - y);
      ok = gl.draw({ ...v, w, h, ox: v.ox - x, oy: v.oy - y }, true); if (ok) g.drawImage(gl.canvas, 0, 0, w, h, x, y, w, h);
    }
    if (ok && !gl.lost) return; dropPainter();
  }
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, v.w, v.h); paintPlain(g, b, v);
};

/** 一筆畫改到哪些點：位置、改之前、改之後（復原／重做只記差異，不用每筆存一整張） */
interface Step { key: string; idx: number[]; before: number[]; after: number[]; set?: undefined }
/** 滑桿的一步：調之前、調之後的所有滑桿值（密度、明暗、輪廓、數量、間距、發光），連在哪一種（線稿／陰影）調的也記著 */
interface Snap { kind: Kind; raw: Record<Kind, DotArtSettings>; gap: { x: number; y: number }; space: { x: number; y: number }; glow: number }
interface SetStep { set: true; before: Snap; after: Snap }
type HistStep = Step | SetStep;
const sameSnap = (a: Snap, b: Snap) => a.glow === b.glow && a.gap.x === b.gap.x && a.gap.y === b.gap.y && a.space.x === b.space.x && a.space.y === b.space.y &&
  (['line', 'shade'] as const).every(k => a.raw[k].width === b.raw[k].width && a.raw[k].threshold === b.raw[k].threshold && a.raw[k].lines === b.raw[k].lines);

/* placeholderThumb：從相簿點下去就直接進來，原檔還在背景拿的時候，左下先放相簿的縮圖（initialFiles 晚一點才到） */
export function DotArtStudio({ onClose, initialFiles, placeholderThumb }: { onClose: () => void; initialFiles: File[]; placeholderThumb?: string | null }) {
  const viewport = useStandaloneToolViewport();
  const [kind, setKind] = useState<Kind>('line');
  /* 兩種各記各的明暗：線稿 0.80、陰影 0.65（陰影要亮一點才看得出層次） */
  const [raw, setRaw] = useState<Record<Kind, DotArtSettings>>({
    line: { ...DOT_ART_DEFAULTS, width: sliderOfWidth(DOT_ART_DEFAULTS.width) },
    shade: { ...DOT_ART_DEFAULTS, width: sliderOfWidth(DOT_ART_DEFAULTS.width), threshold: DOT_ART_SHADE_THRESHOLD },
  });
  /* 數量：橫向、直向各幾個點一組（只改點的排法，不改點字內容） */
  const [gap, setGap] = useState({ x: 2, y: 4 });
  const gx = Math.round(gap.x), gy = Math.round(gap.y);
  /* 間距：組跟組拉開多少（整數 1～3）。整張的大小和照片內容不動，只重新排點，複製的文字也不變；放手時圓點停在整數上 */
  const [space, setSpace] = useState({ x: 1, y: 1 });
  const sx = Math.round(space.x), sy = Math.round(space.y);
  useEffect(() => { const snap = () => setSpace(s => { const x = Math.round(s.x), y = Math.round(s.y); return x === s.x && y === s.y ? s : { x, y }; }); window.addEventListener(SLIDER_RELEASE_EVENT, snap); return () => window.removeEventListener(SLIDER_RELEASE_EVENT, snap); }, []);
  const [brush, setBrush] = useState(2);
  const [erasing, setErasing] = useState(false);   // 筆刷頁：畫點／擦點
  /* 調筆刷大小時，預覽正中間顯示一個空心圓＝實際筆刷大小（跟美顏的修容筆一樣） */
  const [sizingBrush, setSizingBrush] = useState(false);
  useEffect(() => { const off = () => setSizingBrush(false); window.addEventListener(SLIDER_RELEASE_EVENT, off); return () => window.removeEventListener(SLIDER_RELEASE_EVENT, off); }, []);
  /* 發光：0＝不發光（預設），只影響畫面與存成的圖片，複製的點字文字不受影響 */
  const [glow, setGlow] = useState(0);
  const glowOn = glow > 0.5;
  const glowOnRef = useRef(glowOn); glowOnRef.current = glowOn;
  const glowRef = useRef(glow); glowRef.current = Math.min(100, glow);
  const [tool, setTool] = useState<ToolId>('width');
  const [frame, setFrame] = useState<DotArtFrame | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  qaExpose({ dotStatus: setStatus });
  useEffect(() => { if (status === 'error') void tell('無法處理這張照片'); }, [status]);
  const [modelReady, setModelReady] = useState(false);
  const [rendered, setRendered] = useState(false);   // 完整的點陣算出第一張了沒
  const [photo, setPhoto] = useState<string>('');
  /* 網站是白底黑點（點＝暗的地方）。這裡是黑底白點，要看起來一樣就要反轉（點＝亮的地方、暗的地方是空的） */
  const [inverted, setInverted] = useState(true);
  const [copied, setCopied] = useState(false);
  const session = useRef<DotArtSession | null>(null);
  const input = useRef<HTMLInputElement>(null);

  /* ── 手畫的點：跟著「線稿／陰影＋數量」存（同一個點陣大小），調明暗、輪廓時畫過的點都還在 ── */
  const edits = useRef(new Map<string, Uint8Array>());   // 每個點：1＝點亮、2＝擦掉、0＝照算出來的
  const undoStack = useRef<HistStep[]>([]);
  const redoStack = useRef<HistStep[]>([]);
  const [histTick, setHistTick] = useState(0);

  const openId = useRef(0);
  const busy = useRef<DotArtSession | null>(null), shown = useRef('');
  const open = useCallback(async (file: File) => {
    // 換圖即讓舊解碼、模型及背景預算失效，不讓前一張覆蓋新選擇。
    const id = ++openId.current;
    session.current?.dispose();
    session.current = null;
    zoomDrv.current?.set({ k: 1, tx: 0, ty: 0 });   // 換照片：回到原本大小
    setStatus('loading'); setFrame(null); setModelReady(false); setRendered(false);
    edits.current.clear(); undoStack.current = []; redoStack.current = []; if (setTx.current) { clearTimeout(setTx.current.timer); setTx.current = null; } setHistTick(t => t + 1);
    curves.current.clear(); thrPos.current = null;
    try {
      const c = await prepareDotArtImage(file);
      if (id !== openId.current) { c.width = c.height = 0; return; }
      setPhoto(c.toDataURL('image/jpeg', 0.8));
      const s = new DotArtSession(c);
      s.onCurve = (key, curve) => { if (session.current === s) { curves.current.set(key, curve); setCurveTick(t => t + 1); } };
      session.current = s; shown.current = '';
      setStatus('ready');
      // 線稿模型跑完才開始出點陣（不先出暫時的版本）；模型失敗就直接出「不疊線」的版本，不會一直轉圈
      s.prepare().then(() => { if (session.current === s) { shown.current = ''; setModelReady(true); } })
        .catch(e => { console.error('dot art model', e); if (session.current === s) setModelReady(true); });
    } catch (e) { if (id !== openId.current) return; console.error('dot art', e); setStatus('error'); }
  }, []);
  useEffect(() => { warmLineArtModel(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  /* 原檔到了才開始做（直接進來的時候會晚一點到；平常一進來就有） */
  const openedFile = useRef<File | null>(null);
  useEffect(() => { const f = initialFiles[0]; if (f && f !== openedFile.current) { openedFile.current = f; open(f); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [initialFiles]);
  /* 離開時把大塊記憶體馬上還回去：線稿模型的背景執行緒、畫點的顯示卡畫布、畫面上的畫布。
     不這樣做的話它們會一直留到系統回收，接著打開藝術效果時 iPhone 可能因為記憶體不夠直接把 App 收掉重開。 */
  useEffect(() => () => {
    ++openId.current; openedFile.current = null;
    session.current?.dispose(); session.current = null;
    releaseDotArtWorkers();
    dropPainter();
    for (const c of [cvs.current, glowCvs.current]) if (c) { c.width = 0; c.height = 0; }
  }, []);

  /* 即時重算：同一時間只算一張，拖動中來的新值等這張算完直接算最新的（中間的跳過） */
  const settings: DotArtSettings = {
    width: widthOf(raw[kind].width), threshold: snap('threshold', raw[kind].threshold),
    lines: snap('lines', raw[kind].lines), thicken: DOT_ART_DEFAULTS.thicken,
  };
  const want = `${kind}|${settings.width}|${settings.threshold}|${settings.lines}|${modelReady}`;
  const otherKind: Kind = kind === 'line' ? 'shade' : 'line';
  const otherSettings: DotArtSettings = {
    width: widthOf(raw[otherKind].width), threshold: snap('threshold', raw[otherKind].threshold),
    lines: snap('lines', raw[otherKind].lines), thicken: DOT_ART_DEFAULTS.thicken,
  };
  const wantRef = useRef({ key: want, kind, settings, otherKind, otherSettings });
  wantRef.current = { key: want, kind, settings, otherKind, otherSettings };
  const [editKey, setEditKey] = useState('');
  /** 明暗對照表：每個「線稿／陰影＋輪廓」一份（換照片時清掉） */
  const curves = useRef(new Map<string, Float32Array>());
  const [, setCurveTick] = useState(0);
  /** 拖明暗時滑桿停在手指的位置（不從換算回來的值反推，免得滑桿抖） */
  const thrPos = useRef<{ key: string; t: number; p: number } | null>(null);
  const pump = useCallback(async () => {
    const s = session.current;
    if (!s || busy.current === s) return;
    busy.current = s;
    try {
      while (session.current === s && shown.current !== wantRef.current.key) {
        const job = wantRef.current;
        const r = await s.renderWithCurve(job.kind, job.settings);
        if (session.current !== s) return;
        shown.current = job.key;
        setFrame(r.frame); setEditKey(`${job.kind}|${job.settings.width}`); setRendered(true);
        await new Promise(r => requestAnimationFrame(() => r(null)));
      }
    } catch (e) {
      if (session.current === s) { console.error('dot art render', e); setStatus('error'); }
      return;
    } finally { if (busy.current === s) busy.current = null; }
    if (session.current !== s) return;
    /* 停下來 0.4 秒後，先把另一種（線稿／陰影）照它目前的設定算好：切過去時直接拿現成的 */
    clearTimeout(prewarmTimer.current);
    prewarmTimer.current = window.setTimeout(async () => {
      const s2 = session.current, j = wantRef.current;
      if (!s2 || s2 !== s || busy.current === s2 || shown.current !== j.key) return;
      busy.current = s2;
      try { await s2.renderWithCurve(j.otherKind, j.otherSettings, true); } catch { /* 只是預先算，失敗就等真的切過去再算 */ }
      finally { if (busy.current === s2) busy.current = null; }
      if (session.current === s2 && shown.current !== wantRef.current.key) pumpRef.current();
    }, 400);
  }, []);
  const prewarmTimer = useRef(0);
  const pumpRef = useRef(pump); pumpRef.current = pump;
  useEffect(() => () => clearTimeout(prewarmTimer.current), []);
  /* 切線稿／陰影：先讓按鈕亮起來（畫面先更新一次），再開始算，按下去不會頓一下 */
  const lastKind = useRef(kind);
  useEffect(() => {
    if (!(status === 'ready' && modelReady)) return;
    if (lastKind.current === kind) { pump(); return; }
    lastKind.current = kind;
    let t = 0;
    const r = requestAnimationFrame(() => { t = window.setTimeout(pump, 0); });
    return () => { cancelAnimationFrame(r); clearTimeout(t); };
  }, [want, status, modelReady, pump]);   // eslint-disable-line react-hooks/exhaustive-deps

  /* 算出來的點陣（含反轉）＋手畫的點＝畫面上的點陣 */
  const baseBits = useMemo(() => (frame ? textToBits(frame, inverted) : null), [frame, inverted]);
  const bits = useMemo(() => {
    if (!baseBits) return null;
    const m = edits.current.get(editKey);
    if (!m || m.length !== baseBits.d.length) return { ...baseBits, d: baseBits.d.slice() };
    const d = baseBits.d.slice();
    for (let i = 0; i < d.length; i++) if (m[i]) d[i] = m[i] === 1 ? 1 : 0;
    return { W: baseBits.W, H: baseBits.H, d };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseBits, editKey, histTick]);
  const bitsRef = useRef(bits); bitsRef.current = bits;
  const out = useMemo(() => (bits ? bitsToText(bits) : null), [bits]);
  const finalText = out?.text ?? null;

  /* 成品直接畫點（不靠字型），任何裝置看起來都一樣。
     框固定是「整張照片的點陣」那麼大，拖滑桿時畫面不會跳、不會變比例 */
  const box = useRef<HTMLDivElement>(null), cvs = useRef<HTMLCanvasElement>(null);
  const [boxSize, setBoxSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const b = box.current; if (!b) return;
    const upd = () => setBoxSize({ w: b.clientWidth, h: b.clientHeight });
    upd(); const ro = new ResizeObserver(upd); ro.observe(b); return () => ro.disconnect();
  }, []);
  const layout = useMemo(() => (bits ? layoutFor(bits.W, bits.H, gx, gy, sx, sy) : null), [bits?.W, bits?.H, gx, gy, sx, sy]);   // eslint-disable-line react-hooks/exhaustive-deps
  const layoutRef = useRef(layout); layoutRef.current = layout;
  const geom = useRef({ cw: 1, ch: CH, C: 0, R: 0, dpr: 1 });
  /* 發光那一層：放在點的後面，大小比點陣多出一圈（光暈會超出最外面的點） */
  const glowCvs = useRef<HTMLCanvasElement>(null);
  const paintGlow = useCallback((fresh = false) => {
    const c = cvs.current, o = glowCvs.current, b = bitsRef.current, L = layoutRef.current;
    if (!c || !o) return;
    if (!glowOnRef.current || !b || !L || !c.width || !c.height) { if (o.width) { o.width = o.height = 0; } return; }
    /* 四周留的寬度固定用最大的光算，拖滑桿時這張畫布大小不變 */
    const { cw, ch, dpr } = geom.current, d = dotSize(cw * dpr, L), pad = Math.ceil(glowReach(1) * d);
    paintDots(o, b, { w: c.width + 2 * pad, h: c.height + 2 * pad, ox: pad, oy: pad, cw: cw * dpr, ch: ch * dpr, d, px: L.x.pos, py: L.y.pos, glow: glowRef.current / 100, mode: 'glow' }, fresh);
    o.style.left = o.style.top = `${-pad / dpr}px`; o.style.width = `${o.width / dpr}px`; o.style.height = `${o.height / dpr}px`;
  }, []);
  /* ── 縮放（跟編輯頁同一套手感）：兩指縮放、放大後單指移動；畫筆／擦除時單指是畫，只有兩指會動畫面。
     放大時點由 DotZoomGL 每一格照現在的倍率重新畫，不是把畫好的圖拉大，所以不會糊 ── */
  const zoomLayer = useRef<HTMLDivElement>(null), sharpCvs = useRef<HTMLCanvasElement>(null), sharp = useRef<DotZoomGL | null>(null), sharpBits = useRef(true);
  const drawSharp = useCallback(() => {
    const c = cvs.current, o = sharpCvs.current, st = box.current, b = bitsRef.current, L = layoutRef.current; if (!c || !o || !st) return;
    const m = zoomDrv.current!.z.cam, on = !!b && !!L && c.width > 0 && !(m.k === 1 && !m.tx && !m.ty);
    if (on && (!sharp.current || sharp.current.lost)) { sharp.current = DotZoomGL.create(o); sharpBits.current = true; }
    const ok = on && !!sharp.current;
    if (ok) {
      if (sharpBits.current) { sharp.current!.bits(b!.d, b!.W, b!.H); sharpBits.current = false; }
      const { cw, ch, dpr } = geom.current, r = c.getBoundingClientRect(), q = st.getBoundingClientRect(), k = m.k * dpr;
      sharp.current!.draw({ w: Math.round(st.clientWidth * dpr), h: Math.round(st.clientHeight * dpr), ox: (r.left - q.left) * dpr, oy: (r.top - q.top) * dpr, cw: cw * k, ch: ch * k, d: dotSize(cw, L!) * k, px: L!.x.pos, py: L!.y.pos, glow: glowRef.current / 100, mode: glowOnRef.current ? 'both' : 'dots' });
    }
    o.style.visibility = ok ? 'visible' : 'hidden'; c.style.opacity = ok ? '0' : '1'; if (glowCvs.current) glowCvs.current.style.visibility = ok ? 'hidden' : 'visible';   // 放大時光也由這一層一起重新畫，不是把小張的光拉大
  }, []);
  /* 線稿／陰影：App 裡是主頁底部同一種系統玻璃分頁列（按住會浮起來、可以拖到另一顆） */
  const kindsRef = useRef<HTMLDivElement>(null), kindsNative = useNativeOver('dot-kinds', true, true, () => kindsRef.current, true);
  const zoomDrv = useRef<ZoomDriver | null>(null);
  const zoom = zoomDrv.current ??= new ZoomDriver({ max: 6, stage: () => box.current, layer: () => zoomLayer.current, photo: () => cvs.current, commit: () => {}, paint: () => drawSharp() });
  useEffect(() => () => { zoomDrv.current?.stop(); sharp.current?.dispose(); sharp.current = null; }, []);
  const paint = useCallback((b: Bits | null, L: Layout | null) => {
    const c = cvs.current; if (!c) return;
    if (!b || !L || !boxSize.w || !boxSize.h) { c.width = c.height = 0; return; }
    const C = L.x.span, R = L.y.span;
    const cw = Math.min((boxSize.w - 32) / C, (boxSize.h - 16 - BOTTOM_ROW) / (R * CH)), ch = cw * CH;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    geom.current = { cw, ch, C, R, dpr };
    const W = C * cw, H = R * ch;
    c.style.width = `${W}px`; c.style.height = `${H}px`;
    const pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    paintDots(c, b, { w: pw, h: ph, ox: 0, oy: 0, cw: cw * dpr, ch: ch * dpr, d: dotSize(cw * dpr, L), px: L.x.pos, py: L.y.pos, glow: 0, mode: 'dots' });
    paintGlow(); sharpBits.current = true; drawSharp();
  }, [boxSize, paintGlow, drawSharp]);
  useLayoutEffect(() => { paint(bits, layout); }, [bits, layout, paint]);
  /* 發光從 0 拉起來時才建那一層；拖滑桿時光重新散開（顯示卡一格就畫完）；拉回 0 就放掉 */
  useLayoutEffect(() => { paintGlow(); drawSharp(); }, [glow, paintGlow, drawSharp]);

  /* ── 畫筆：只改點陣，點和光由顯示卡整張重畫（不重排文字；一格畫得完，跟放手後的畫面完全一樣） ── */
  const drawing = tool === 'draw';
  const stroke = useRef<{ last: [number, number] | null; changed: Map<number, number>; dirty: boolean; raf: number; id: number; wait: { x: number; y: number; t: number } | null } | null>(null);
  const flush = () => {
    const s = stroke.current, c = cvs.current, b = bitsRef.current, L = layoutRef.current;
    if (!s || !c || !b || !L) return;
    s.raf = 0; if (!s.dirty) return; s.dirty = false;
    const { cw, ch, dpr } = geom.current;
    paintDots(c, b, { w: c.width, h: c.height, ox: 0, oy: 0, cw: cw * dpr, ch: ch * dpr, d: dotSize(cw * dpr, L), px: L.x.pos, py: L.y.pos, glow: 0, mode: 'dots' }, true);
    paintGlow(); sharpBits.current = true; drawSharp();
  };
  const dab = (px: number, py: number) => {
    const s = stroke.current, b = bitsRef.current, L = layoutRef.current;
    if (!s || !b || !L) return;
    let m = edits.current.get(editKey);
    if (!m || m.length !== b.d.length) { m = new Uint8Array(b.d.length); edits.current.set(editKey, m); }
    /* 筆刷在畫面上是正圓（橫向、直向點距不一樣，換算成畫面距離再比），
       跟調大小時中間那個圈一樣大 */
    const rad = brushRad(brush), v = erasing ? 2 : 1;
    const kx = L.pitchX / L.pitch, ky = L.pitchY / L.pitch, rx = rad / kx, ry = rad / ky;
    for (let y = Math.floor(py - ry); y <= Math.ceil(py + ry); y++) for (let x = Math.floor(px - rx); x <= Math.ceil(px + rx); x++) {
      if (x < 0 || y < 0 || x >= b.W || y >= b.H) continue;
      if (Math.hypot((x + 0.5 - px) * kx, (y + 0.5 - py) * ky) > rad) continue;
      const i = y * b.W + x;
      if (m[i] === v) continue;
      if (!s.changed.has(i)) s.changed.set(i, m[i]);
      m[i] = v; b.d[i] = v === 1 ? 1 : 0;
      s.dirty = true;
    }
  };
  const toDot = (ev: { clientX: number; clientY: number }): [number, number] => {
    const r = cvs.current!.getBoundingClientRect(), gm = geom.current, L = layoutRef.current;
    if (!L) return [NaN, NaN];
    const k = zoom.z.cam.k;
    return [toAxis((ev.clientX - r.left) / k / gm.cw, L.x.pos), toAxis((ev.clientY - r.top) / k / gm.ch, L.y.pos)];
  };
  const onMove = (ev: React.PointerEvent) => {
    const s = stroke.current; if (!s || ev.pointerId !== s.id) return;
    /* 剛按下先等一下（動了 3 點或 80 毫秒）：可能是兩指縮放的第一根手指，不要先畫一點上去 */
    if (s.wait) { if (Math.hypot(ev.clientX - s.wait.x, ev.clientY - s.wait.y) < 3 && performance.now() - s.wait.t < 80) return; s.wait = null; }
    strokeTo(ev);
  };
  const strokeTo = (ev: { clientX: number; clientY: number }) => {
    const s = stroke.current; if (!s) return;
    const [x, y] = toDot(ev);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (s.last) {   // 兩次事件之間補點，快速劃過也是連續的線
      const [lx, ly] = s.last, n = Math.min(400, Math.max(1, Math.ceil(Math.hypot(x - lx, y - ly) / 0.5)));
      for (let i = 1; i <= n; i++) dab(lx + (x - lx) * i / n, ly + (y - ly) * i / n);
    } else dab(x, y);
    s.last = [x, y];
    if (s.dirty && !s.raf) s.raf = requestAnimationFrame(flush);
  };
  const onDown = (ev: React.PointerEvent) => {
    if (!drawing || !bits || stroke.current || pts.current.size > 1 || pinching.current) return;
    try { ev.currentTarget.setPointerCapture(ev.pointerId); } catch { /* 手指已經離開 */ }
    stroke.current = { last: null, changed: new Map(), dirty: false, raf: 0, id: ev.pointerId, wait: { x: ev.clientX, y: ev.clientY, t: performance.now() } };
  };
  /** 第二根手指來了＝要縮放：剛剛那根手指畫到的還原 */
  const cancelStroke = () => {
    const s = stroke.current, b = bitsRef.current, m = edits.current.get(editKey); if (!s) return;
    if (b && m && baseBits) s.changed.forEach((v, i) => { m[i] = v; b.d[i] = v ? (v === 1 ? 1 : 0) : baseBits.d[i]; s.dirty = true; });
    if (s.raf) cancelAnimationFrame(s.raf);
    if (s.dirty) flush();
    stroke.current = null;
  };
  const pts = useRef(new Map<number, { x: number; y: number }>()), pinching = useRef(false), drawingRef = useRef(drawing); drawingRef.current = drawing;
  const stageDown = (ev: React.PointerEvent) => {
    if ((ev.target as Element).closest('button,input') || !bits) return;
    pts.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (drawing) { if (pts.current.size < 2) return; cancelStroke(); pinching.current = true; }
    zoom.fingers([...pts.current.values()]);
  };
  useEffect(() => {
    const mv = (e: PointerEvent) => { if (!pts.current.has(e.pointerId)) return; pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (!drawingRef.current || pinching.current) zoomDrv.current!.move([...pts.current.values()]); };
    const up = (e: PointerEvent) => {
      if (!pts.current.delete(e.pointerId)) return;
      const n = pts.current.size;
      if (!drawingRef.current) zoomDrv.current!.fingers([...pts.current.values()]);
      else if (pinching.current && n < 2) zoomDrv.current!.fingers([]);
      if (!n) pinching.current = false;   // 手指全部離開才能再畫，放開一根不會變成畫一筆
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    return () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  }, []);
  const onUp = (ev: React.PointerEvent) => {
    const s = stroke.current; if (!s || ev.pointerId !== s.id) return;
    if (s.wait) { const w = s.wait; s.wait = null; if (ev.type === 'pointercancel') { stroke.current = null; return; } strokeTo({ clientX: w.x, clientY: w.y }); }
    commitSet();
    if (s.raf) cancelAnimationFrame(s.raf);
    flush(); stroke.current = null;
    if (s.changed.size) {
      const m = edits.current.get(editKey)!, idx = [...s.changed.keys()];
      undoStack.current.push({ key: editKey, idx, before: idx.map(i => s.changed.get(i)!), after: idx.map(i => m[i]) });
      if (undoStack.current.length > 300) undoStack.current.shift();
      redoStack.current = [];
    }
    setHistTick(t => t + 1);
  };
  /* ── 滑桿也進復原／重做：按下去（或第一次動）先記下原本的值，放開手（或停 0.4 秒）才記成一步 ── */
  const snapRef = useRef<Snap>({ kind, raw, gap, space, glow });
  snapRef.current = { kind, raw, gap, space, glow };
  const setTx = useRef<{ before: Snap; timer: number } | null>(null);
  const commitSet = () => {
    const tx = setTx.current; if (!tx) return;
    clearTimeout(tx.timer); setTx.current = null;
    const after = snapRef.current;
    if (sameSnap(tx.before, after)) return;
    undoStack.current.push({ set: true, before: tx.before, after: { ...after, kind: tx.before.kind } });
    if (undoStack.current.length > 300) undoStack.current.shift();
    redoStack.current = [];
    setHistTick(t => t + 1);
  };
  const commitSoon = () => {
    const tx = setTx.current; if (!tx) return;
    clearTimeout(tx.timer);
    tx.timer = window.setTimeout(function wait() {
      if (sliderHeld()) { if (setTx.current) setTx.current.timer = window.setTimeout(wait, 200); return; }
      commitSet();
    }, 400);
  };
  /** 每次滑桿要改值之前叫這個 */
  const beginSet = () => {
    if (!setTx.current) setTx.current = { before: snapRef.current, timer: 0 };
    commitSoon();
  };
  useEffect(() => {
    const onRelease = () => { if (setTx.current) window.setTimeout(commitSet, 0); };
    window.addEventListener(SLIDER_RELEASE_EVENT, onRelease);
    return () => { window.removeEventListener(SLIDER_RELEASE_EVENT, onRelease); if (setTx.current) clearTimeout(setTx.current.timer); };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const applySnap = (v: Snap) => {
    thrPos.current = null;
    setRaw(v.raw); setGap(v.gap); setSpace(v.space); setGlow(v.glow); setKind(v.kind);
  };
  const travel = (from: typeof undoStack, to: typeof undoStack, redo: boolean) => {
    commitSet();
    const step = from.current.pop(); if (!step) return;
    if (!('key' in step)) applySnap(redo ? step.after : step.before);
    else {
      const m = edits.current.get(step.key);
      if (m) step.idx.forEach((i, j) => { m[i] = redo ? step.after[j] : step.before[j]; });
    }
    to.current.push(step);
    setHistTick(t => t + 1);
  };

  const copy = async () => {
    if (!finalText) return;
    try { await navigator.clipboard.writeText(finalText); }
    catch {
      const t = document.createElement('textarea'); t.value = finalText; t.style.position = 'fixed'; t.style.top = '0';
      document.body.appendChild(t); let copied = false;
      try { t.focus(); t.select(); copied = document.execCommand('copy'); }
      catch { /* 下方統一提示 */ } finally { t.remove(); }
      if (!copied) { setCopied(false); alert('無法複製，請重試。'); return; }
    }
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };

  /* ── 儲存成圖片：同樣的點、同樣的排法，畫成高解析 PNG（無損） ── */
  const [exportUrl, setExportUrl] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => () => { if (exportUrl) URL.revokeObjectURL(exportUrl); }, [exportUrl]);
  const picture = usePictureOutput();
  const save = async () => {
    const b = bits, o = out, L = layout;
    if (!b || !o || !L || saving) return;
    setSaving(true);
    try {
      /* 存成去背的 PNG：背景完全透明，只有白點（不透明）和光暈（白色、透明度＝光的強度），
         放到任何顏色的背景上都跟這裡看到的一樣自然，邊緣不會有黑邊或白邊。
         只存有點的範圍（跟複製的文字同一塊），四周各留一個字寬（有發光時留一個半，光暈才不會被切掉） */
      const x0 = o.x0 * 2, x1 = (o.x0 + o.cols) * 2, y0 = o.y0 * 4, y1 = (o.y0 + o.rows) * 4;
      const spanX = L.x.pos[x1 - 1] - L.x.pos[x0], spanY = L.y.pos[y1 - 1] - L.y.pos[y0];
      const M = glowOn ? 1.5 : 1;
      const fw = spanX + 2 * M, fh = spanY * CH + 2 * M;
      /* 至少 4 像素一個字，但整張不超過手機能開的畫布（1600 萬像素、單邊 16000）；間距拉開時點比較小，解析度跟著提高，點才一樣銳利 */
      const cw = Math.max(Math.min(4, Math.sqrt(16e6 / (fw * fh)), 16000 / fw, 16000 / fh), Math.min(32 * DOT / L.dot, 4096 / fw, 4096 / fh)), ch = cw * CH;
      const c = document.createElement('canvas');
      c.width = Math.round(spanX * cw + 2 * M * cw); c.height = Math.round(spanY * ch + 2 * M * cw);
      /* 光在下、點在上，一次畫好在透明的畫布上；只畫要存的範圍（外面本來就沒有亮點） */
      paintDots(c, b, { w: c.width, h: c.height, ox: M * cw - L.x.pos[x0] * cw, oy: M * cw - L.y.pos[y0] * ch, cw, ch, d: dotSize(cw, L), px: L.x.pos, py: L.y.pos, glow: glowOn ? glowRef.current / 100 : 0, mode: glowOn ? 'both' : 'dots' });
      const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/png'));
      c.width = c.height = 0;
      if (!blob) throw new Error('PNG');
      setExportUrl(URL.createObjectURL(blob));
    } catch { alert('無法產生 PNG，請重試。'); }
    finally { setSaving(false); }
  };

  const cur = TOOLS.find(t => t.id === tool) || TOOLS[0];
  const isBrush = cur.id === 'draw';
  const curveKey = `${kind}|${settings.lines}|${settings.width}`, curve = curves.current.get(curveKey) ?? null;
  const thrNow = raw[kind].threshold;
  const thrSlider = thrPos.current && thrPos.current.key === curveKey && thrPos.current.t === thrNow ? thrPos.current.p : posOfT(curve, thrNow);
  const value = isBrush ? brush : cur.id === 'group' || cur.id === 'spacing' ? 0 : cur.id === 'glow' ? glow : cur.id === 'threshold' ? thrSlider : raw[kind][cur.id as keyof DotArtSettings];
  const setValue = (v: number) => {
    if (isBrush) { setBrush(v); return; }   // 筆刷大小是工具設定，不算一步
    beginSet();
    if (cur.id === 'glow') setGlow(v);
    else if (cur.id === 'threshold') {
      const t = Math.max(0.01, Math.min(0.99, snap('threshold', tOfPos(curve, v))));
      thrPos.current = { key: curveKey, t, p: v };
      setRaw(r => ({ ...r, [kind]: { ...r[kind], threshold: t } }));
    }
    else setRaw(r => ({ ...r, [kind]: { ...r[kind], [cur.id]: v } }));
  };
  /* 一列滑桿：名稱｜滑桿｜數值（跟美顏同一款）。名稱放在「螢幕左邊到滑桿」這 80 點的正中間，左右空一樣多 */
  const sliderRow = (label: string, min: number, max: number, v: number, shown: string, set: (v: number) => void, sizing = false, lead?: React.ReactNode) => (
    <div className="flex items-center gap-3 h-6" key={label}>
      {lead ?? <span className="text-[10px] font-bold tracking-[0.15em] pl-[0.15em] text-white/40 -ml-5 -mr-3 w-20 text-center whitespace-nowrap shrink-0" data-dot-label>{label}</span>}
      <div className="slider-wrap flex-1" style={{ height: 16 }}>
        <input type="range" aria-label={label} min={min} max={max} step="any" value={v}
          onChange={e => set(Number(e.target.value))} className="premium-slider w-full"
          onPointerDown={sizing ? () => setSizingBrush(true) : undefined}
          onPointerUp={sizing ? () => setSizingBrush(false) : undefined}
          onPointerCancel={sizing ? () => setSizingBrush(false) : undefined}
          onBlur={sizing ? () => setSizingBrush(false) : undefined} />
      </div>
      <span className="text-[11px] font-mono tabular-nums text-white/80 w-8 text-right shrink-0">{shown}</span>
    </div>
  );

  return (
    <div ref={viewport.ref} data-dot-art-studio
      className={`safe-top relative w-full h-[100dvh] bg-[#080808] z-[60] flex flex-col font-sans text-white overflow-hidden select-none ${viewport.standalone ? 'standalone-tool-viewport' : ''}`}>
      <style>{standaloneToolViewportCSS}</style>
      <header className="h-14 relative flex items-center justify-between px-4 shrink-0 bg-black/40 backdrop-blur-xl z-20">
        <div className="w-28">
          <button aria-label="返回" onClick={onClose} className="p-2 -ml-2 text-[#aaa] hover:text-white transition-colors active:scale-90"><ChevronLeft size={22} /></button>
        </div>
        <div className="flex items-center gap-4" data-hist={histTick}>
          <button aria-label="復原" title="復原" onClick={() => travel(undoStack, redoStack, false)} disabled={!undoStack.current.length}
            className={`p-2 transition-all ${undoStack.current.length ? 'opacity-100 active:scale-90' : 'opacity-20 pointer-events-none'}`}><Icon name="undo" className="text-xl" /></button>
          <button aria-label="重做" title="重做" onClick={() => travel(redoStack, undoStack, true)} disabled={!redoStack.current.length}
            className={`p-2 transition-all ${redoStack.current.length ? 'opacity-100 active:scale-90' : 'opacity-20 pointer-events-none'}`}><Icon name="redo" className="text-xl" /></button>
        </div>
        <div className="w-28 flex items-center justify-end gap-1 shrink-0">
          {/* 複製文字：只有圖示，按下後換成打勾 */}
          <button aria-label={copied ? '已複製' : '複製'} onClick={copy} disabled={!finalText}
            className="p-2 text-white active:scale-90 transition-transform disabled:opacity-30">
            {copied ? <Check size={19} strokeWidth={2.4} /> : <Copy size={19} strokeWidth={2} />}
          </button>
          <button onClick={save} disabled={!finalText}
            className={TOOL_HEADER_SAVE_CLASS}>
            儲存
          </button>
        </div>
      </header>
      <input ref={input} hidden type="file" accept="image/*" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) open(f); }} />

      {/* 成品：黑底白點；筆刷頁手指直接在上面畫或擦 */}
      <div ref={box} className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden bg-black" style={{ paddingBottom: BOTTOM_ROW - 16, touchAction: 'none' }}
        onPointerDown={stageDown} onWheel={e => zoom.wheel(e.clientX, e.clientY, e.deltaY)}>
        <div ref={zoomLayer} data-zoom-content className="absolute inset-0 flex items-center justify-center" style={{ paddingBottom: BOTTOM_ROW - 16 }}>
        <div className={`relative ${status === 'ready' && rendered && bits ? '' : 'hidden'}`}>
          <canvas ref={glowCvs} data-dot-art-glow aria-hidden className="absolute pointer-events-none"
            style={{ display: glowOn ? 'block' : 'none' }} />
          <canvas ref={cvs} data-dot-art-canvas={bits ? `${bits.W},${bits.H}` : ''} className="relative block"
            style={{ touchAction: 'none' }}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
        </div>
        </div>
        <canvas ref={sharpCvs} data-dot-art-sharp aria-hidden className={`absolute inset-0 w-full h-full pointer-events-none ${status === 'ready' && rendered && bits ? '' : 'hidden'}`} style={{ visibility: 'hidden' }} />
        {rendered && finalText && <pre data-dot-art-text hidden>{finalText}</pre>}
        {/* 筆刷大小的空心圓：固定在點陣正中間，大小＝實際筆刷（用 DOM 畫，邊緣平滑） */}
        {sizingBrush && isBrush && bits && (() => {
          const bx = box.current?.getBoundingClientRect(), cr = cvs.current?.getBoundingClientRect();
          if (!bx || !cr || !cr.width) return null;
          /* 圈再小也至少 8px（框線 2px，太小時框線會把圈撐大、看起來偏到右下）；用中心點定位，大小怎麼變都在正中間 */
          const D = Math.max(8, 2 * brushRad(brush) * (layout?.pitch ?? 0) * geom.current.cw * zoom.z.cam.k);
          const z1 = zoom.z.cam.k === 1, cx = z1 ? cr.left - bx.left + cr.width / 2 : bx.width / 2, cy = z1 ? cr.top - bx.top + cr.height / 2 : bx.height / 2;
          return <div data-dot-brush-ring className="absolute pointer-events-none z-20 rounded-full border-2 border-white"
            style={{ left: cx, top: cy, width: D, height: D, transform: 'translate(-50%, -50%)' }} />;
        })()}
        {status === 'ready' && rendered && !frame && <p className="absolute text-[12px] text-white/50">畫面全空白，調一下明暗</p>}
        {/* 生成中：只有正中間一個轉圈（跟仿色同一款），完整的點陣出來之前不顯示任何點 */}
        {(status === 'loading' || (status === 'ready' && !rendered)) && (
          <div data-dot-art-refining className="absolute inset-0 flex items-center justify-center pointer-events-none" role="status" aria-label="生成中">
            {/* 偵測輪廓（第一次要跑模型，比較久）時一句一句換，停在最後一句；生成點陣很快，只有一句 */}
            {status === 'ready' && modelReady
              ? <React.Fragment key="gen"><BusySpinner text="正在生成點陣圖" /></React.Fragment>
              : <React.Fragment key="detect"><BusySpinner text="正在偵測輪廓" texts={['正在偵測輪廓', '分析明暗層次', '描繪線條細節', '整理點陣排列']} hold /></React.Fragment>}
          </div>
        )}
        {/* 左下：目前的照片，點一下換一張；右下：反轉 */}
        <button aria-label="換一張照片" onClick={() => input.current?.click()}
          className="absolute left-4 bottom-3 w-11 h-11 rounded-lg overflow-hidden bg-white/10 active:scale-95 transition-transform">
          {(photo || placeholderThumb) && <img src={photo || placeholderThumb!} alt="" className="w-full h-full object-cover" />}
        </button>
        {/* 反轉：跟創意拼圖的隨機圖案鍵同一款，只有圖示；跟中間兩顆、左下的照片同一條水平中線 */}
        <button aria-label="反轉" aria-pressed={inverted} onClick={() => setInverted(v => !v)}
          className="absolute right-2 bottom-[10px] p-3 bg-transparent border-0 text-white active:scale-90 transition-transform flex items-center justify-center select-none"
          style={{ filter: 'drop-shadow(0 1px 0.5px rgba(0,0,0,.5))' }}>
          <Glyph k="invert" size={24} />
        </button>
        {/* 線稿／陰影：懸空在預覽下緣中間，跟左下的照片同一排 */}
        <div ref={kindsRef} data-dot-kinds data-over-center="" data-native-over={kindsNative ? '' : undefined} className="absolute bottom-3 left-1/2 -translate-x-1/2 h-11 flex items-center gap-2">
          {(['line', 'shade'] as const).map(k => (
            <button key={k} onClick={() => setKind(k)} aria-pressed={kind === k} data-haptic={kindsNative ? 'none' : undefined} data-over-id={k} data-over-title={k === 'line' ? '線稿' : '陰影'} data-over-on={kind === k ? '1' : '0'}
              className={`px-3.5 py-1 rounded-full text-[11px] shrink-0 border transition-all active:scale-95 ${kind === k ? 'bg-white text-black border-white font-bold' : 'bg-black/40 text-white/60 border-white/15 backdrop-blur-md'}`}>
              {k === 'line' ? '線稿' : '陰影'}
            </button>
          ))}
        </div>
      </div>

      {/* 滑桿區：只放滑桿（數量、間距有橫向、直向兩根；筆刷左邊是畫／擦切換），高度固定，切工具時圖片不會跳 */}
      <div className="h-[84px] shrink-0 border-t border-white/[0.06] px-5 flex flex-col justify-center gap-3" data-dot-art-controls>
        {cur.id === 'group' ? (<>
          {sliderRow('橫向', 1, 8, gap.x, String(gx), v => { beginSet(); setGap(g => ({ ...g, x: v })); })}
          {sliderRow('直向', 1, 8, gap.y, String(gy), v => { beginSet(); setGap(g => ({ ...g, y: v })); })}
        </>) : cur.id === 'spacing' ? (<>
          {sliderRow('橫向', SPACE_MIN, SPACE_MAX, space.x, String(sx), v => { beginSet(); setSpace(g => ({ ...g, x: v })); })}
          {sliderRow('直向', SPACE_MIN, SPACE_MAX, space.y, String(sy), v => { beginSet(); setSpace(g => ({ ...g, y: v })); })}
        </>) : sliderRow(cur.label, cur.min, cur.max, value,
          String(Math.round(value)), setValue, isBrush, isBrush ? (
            /* 按得到的範圍 80×44，圖標跟其他頁的名稱同一個中心；滑桿的位置、長度跟其他頁一樣 */
            <button type="button" data-dot-brush-toggle aria-label={erasing ? '擦除' : '筆刷'} onClick={() => setErasing(v => !v)}
              className="-ml-5 -mr-3 w-20 h-11 shrink-0 bg-transparent text-white/75 flex items-center justify-center transition-colors active:scale-90">
              {erasing ? <Eraser size={18} /> : <Paintbrush size={18} />}
            </button>) : undefined)}
      </div>

      {/* 工具列：跟美顏同一款（64px 按鈕列＋12px 底部距離） */}
      <div className="border-t border-white/10 bg-black shrink-0" data-dot-art-toolbar>
        <div className="flex h-16 pb-3 box-content">
          {TOOLS.map(t => (
            <button key={t.id} onClick={() => setTool(t.id)}
              className={`flex-1 flex flex-col items-center justify-center gap-1 transition-colors ${cur.id === t.id ? 'text-white' : 'text-white/20'}`}>
              <span className="h-5 flex items-center justify-center">{t.glyph}</span>
              <span className="text-[9px] font-black uppercase tracking-[0.15em]">{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 儲存預覽：跟藝術效果同一套（存到相簿／繼續編輯） */}
      {exportUrl && (
        <div data-export-screen className="absolute inset-0 z-[110] bg-black flex flex-col" role="dialog" aria-modal="true" aria-label="儲存預覽">
          <ExportActionLift />
          <header className="h-14 shrink-0 px-5 flex items-center bg-black/40 backdrop-blur-xl">
            {/* 儲存頁左上：回主頁（跟其他工具一樣）；「繼續編輯」才是回到編輯 */}
            <button aria-label="返回主頁" onClick={onClose} className="p-2 -ml-2 text-[#888]"><ChevronLeft size={22} /></button>
          </header>
          <div data-export-media className="flex-1 min-h-0 flex items-center justify-center p-6">
            <img ref={dropImgOnUnmount} className="allow-callout max-w-[80vw] max-h-[60vh] object-contain rounded" style={{ boxShadow: '0 0 0 1px #ffffff1a' }} src={exportUrl} alt="匯出預覽" />
          </div>
          <footer data-export-actions className="flex flex-col gap-3 px-6 pt-2 pb-6">
            <SaveButton picture={picture} pngSource urls={[exportUrl]} />
            <div className="flex gap-4">
              <button onClick={() => void revealBack(() => setExportUrl(''))} className="flex-1 h-14 rounded-full border border-white/20 bg-white/5 text-sm font-bold">繼續編輯</button>
              <button onClick={() => { setExportUrl(''); input.current?.click(); }} className="flex-1 h-14 rounded-full border border-white/20 bg-white/5 text-sm font-bold">換一張照片</button>
            </div>
          </footer>
        </div>
      )}
    </div>
  );
}

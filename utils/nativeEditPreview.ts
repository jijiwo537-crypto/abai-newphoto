/* 修圖預覽改原生（12/7 總計畫第三步第一批，測試開關 localStorage 'abaiNativeEdit' = '1'，預設關）。
 *
 * 做法跟拼圖原生照片層一樣：網頁照常畫，停手 250ms 後把「整條顏色鏈」烤成一顆 33³ 色表
 * （直接呼叫編輯器的 processPixels，顏色公式的真理來源還是同一份程式），連同原圖路徑交給
 * NativePreview：原生從原圖解到螢幕需要的大小、16 位元浮點套色表、畫在網頁底下。
 * 原生回報「這一版真的上屏了」（drawn＋編號）網頁才把畫布藏起來 —— 不會露出空白。
 * 參數一變（開始拖滑桿）立刻把網頁畫布放回來，停手再換原生。
 *
 * 只接「純顏色」的情況：沒有空間類效果（顆粒、模糊、柔光、光暈、漏光、暈影、遮色片、陰影／亮部的局部運算）、
 * 不是 RAW（RAW 的曝光、白平衡在沖洗那一步）、沒放大。其他情況照舊網頁畫。
 * 變好的地方：預覽從原圖直接解到螢幕解析度（網頁是 1800 長邊的工作圖），運算 16 位元浮點，不佔網頁記憶體。 */
import { nativeOnFlag } from './isNative';
import { useEffect, useRef, useState } from 'react';
import { isNative } from './native';
import { nativePlugin } from './nativeBridge';
import { punchThrough } from './nativePreview';

interface Api {
  show(o: Record<string, unknown>): Promise<{ needLocal?: boolean; needCube?: boolean; side?: number } | void>;
  hide(): Promise<void>;
  zoomOff(): Promise<{ moved: boolean; k: number; tx: number; ty: number }>;
  zoomVeto(): Promise<void>;
  addListener(ev: 'drawn', cb: (d: { seq: number; zoomOK?: boolean }) => void): Promise<{ remove(): void }>;
  addListener(ev: 'zoom', cb: (d: NativeZoomEvent) => void): Promise<{ remove(): void }>;
}
/** 原生自己接手指縮放照片：begin＝開始動了、end＝停好了（最後的位置）、refuse＝這次接不了，網頁接手 */
export type NativeZoomEvent = { phase: 'begin' | 'end' | 'refuse'; id?: number; k?: number; tx?: number; ty?: number };

export const NATIVE_EDIT_CUBE = 33;
/** 12/22：網頁畫布真正上屏的位置（點）。getBoundingClientRect 給的是版面上的小數位置，WebKit 畫的時候會先對齊（在還沒放大的版面裡），再套放大的矩陣：
 *  ‧ 軟體畫布（willReadFrequently，修圖頁那張）是畫進外層圖層的，四個邊各自四捨五入到「整數點」—— 直式照片版面在 88.5 點，實際畫在 89 點；
 *  ‧ 自己一層的 GPU 畫布對齊實體像素（unit＝1／螢幕倍率）。
 *  照版面的小數位置放原生：換手時整張照片會動 1.5 個像素，而且卡在半個像素上變糊。軟體畫布的規則用真的 WebKit 量過，見 tests/webkit/canvas-snap
 *  host：最近一個有放大矩陣的祖先（沒有就當作沒放大）；unit：對齊到幾點 */
export function screenRectOf(r: { left: number; top: number; width: number; height: number }, host: { left: number; top: number; k: number; tx: number; ty: number } | null, unit = 1) {
  const n = 1 / unit, q = (v: number) => Math.round(v * n) / n, h = host && host.k > 0 ? host : { left: 0, top: 0, k: 1, tx: 0, ty: 0 };
  const ox = h.left - h.tx, oy = h.top - h.ty, dx = (r.left - h.left) / h.k, dy = (r.top - h.top) / h.k;   // 版面裡的位置＝host 沒放大時的左上角＋裡面的位移
  /* 量出來的框是 1/64 點一格、又除過倍率：先收掉這點誤差再四捨五入，剛好一半時才會跟 WebKit 進同一邊 */
  const f = (v: number) => Math.round(v * 256) / 256, x0 = q(f(ox + dx)), y0 = q(f(oy + dy)), x1 = q(f(ox + dx + r.width / h.k)), y1 = q(f(oy + dy + r.height / h.k));
  return { left: h.left + (x0 - ox) * h.k, top: h.top + (y0 - oy) * h.k, width: Math.max(0, x1 - x0) * h.k, height: Math.max(0, y1 - y0) * h.k };
}
export function nativeEditEnabled(): boolean {
  /* 12/9 實機：原生從原圖解到螢幕大小，比網頁 1800 長邊工作圖清楚 → 按著（網頁）vs 放手（原生）區塊最大 11～17（門檻 8），
     看得出換畫面。App 裡先維持預設關（只有測試明確設 '1' 才開），等兩邊解析度一致再打開 */
  /* 12/21 第二階段：原生只解到網頁工作圖大小（0e95240f）、縮小改 Mitchell（12/14 實機 5 組區塊最大 6.0～6.8 全過），
     而且拖滑桿時原生不再讓回網頁（見下面「拖動中照樣原生」）→ 按著跟放手同一個畫法，沒有換畫面。App 裡預設打開，'0' 關 */
  return nativeOnFlag('abaiNativeEdit');
}

const diag = { eligible: false, path: false, zoomOK: false, zoomEnds: 0, seq: 0, drawn: -1, shown: false, bakes: 0, bakeMs: 0, errors: 0, lastError: '', live: 0, liveBakes: 0, liveBakeMax: 0, asyncBakes: 0, geomSends: 0, lastRect: '', cubeSends: 0, lightSends: 0, needCube: 0, maxSide: 0, nativeSide: 0,
  /* 12/21 第九輪：縮放中每格花在哪（專業測試讀完自己歸零）：網頁送出前準備、送到原生回來、原生每格準備、原生拿畫布等、原生跳過 */
  prepMax: 0, rtMax: 0, nDrawMax: 0, nWaitMax: 0, nSkips: 0, nDraws: 0, cacheBuilds: 0, cacheHits: 0, cacheMB: 0 };
(globalThis as any).__abaiEditNativeState = diag;
/** 專業測試開著記錄時才記：每一版色表花在哪（烤＝背景算、備＝主執行緒準備、送＝原生收下、畫＝上屏），平常是 null、不花時間 */
const mark = (what: string, ms: number) => { const t = (globalThis as any).__abaiEditTrace as [number, string, number][] | null | undefined; if (t && t.length < 600) t.push([performance.now(), what, ms]); };

/** 色表直接送 8 位元（原生那邊換成浮點數，數值跟以前在這裡換的逐位元一樣）：一顆從 76 萬字變 19 萬字，拖滑桿每一格都要送一次 */
export function cubeBase64(tex: ArrayLike<number> & { subarray(a: number, b?: number): ArrayLike<number> }): string {
  let bin = '';
  for (let i = 0; i < tex.length; i += 0x8000) bin += String.fromCharCode.apply(null, tex.subarray(i, i + 0x8000) as number[]);
  return btoa(bin);
}

/** 12/21 第七輪：原生預覽現在在不在畫面上（在的話它每格自己跟位置，縮放停下來不用叫整個編輯器重畫） */
export const nativeEditShown = () => diag.shown;
/** 這一刻手指由原生直接接（照片是原生在畫，而且原生說它準備好了） */
export const nativeEditZooms = () => diag.shown && diag.zoomOK;
/** 拖曲線由原生接手（120 格）：begin 成功後網頁不動，放手 take 拿最後的控制點，網頁畫好自己的曲線再 done */
export interface NativeCurveApi {
  curveFilm(o: { key: string; size: number; data: string }): Promise<{ ok: boolean }>;
  curveBegin(o: Record<string, unknown>): Promise<{ ok: boolean; why?: string }>;
  curveTake(o?: { cube?: boolean }): Promise<{ ok: boolean; points?: { x: number; y: number }[]; cube?: string }>;
  curveDone(): Promise<void>;
}
export const nativeCurve = () => nativePlugin<NativeCurveApi>('NativePreview').catch(() => null);
/** 手指按在預覽區的按鈕上：請原生這次別把它當成移動照片 */
export const nativeEditZoomVeto = () => { if (nativeEditZooms()) void nativePlugin<Api>('NativePreview').then(a => a?.zoomVeto()).catch(() => {}); };
/* 12/26：拖滑桿時照片一秒只更新 15 次（手指是 60）。以前一版顏色要整趟走完（背景烤 18ms → 送 → 原生畫 → 上屏後再等兩格才通知）才開始烤下一版，一趟約 65ms。
   改成接力：最多三顆同時在烤（背景執行緒就是三條）、最多六版在路上；第六十一輪兩顆、四版時手機量到 27～36 次（拖 39 步），難算的高光、黑色、自然飽和度最少；原生自己最多畫兩張、多的只畫最新的，所以不會塞車。烤好的順序顛倒時，舊的直接丟掉 */
const LIVE_BAKES = 3, LIVE_FLY = 6;
export function useNativeEditPreview(o: {
  /** 這一刻可以交給原生（純顏色、沒放大手勢、編輯器載好…）。12/21 起拖滑桿中也算（原生每格換色表） */
  eligible: boolean;
  /** 原圖的原生檔路徑（沒有就不走原生） */
  path: string | null;
  /** 顏色參數簽章：原生已經在畫時直接換色表；還沒接手時等停手 250ms 才第一次交給原生 */
  sig: string;
  /** 放大／移動停下來後的畫面位置簽章（變了就照新位置重送，色表不用重烤） */
  view?: string;
  /** 畫面上看得到照片的範圍（放大時畫布會超出去）；沒給就用整個視窗 */
  clip?: () => DOMRect | null;
  canvas: () => HTMLCanvasElement | null;
  hide: () => (HTMLElement | null | undefined)[];
  /** 網頁工作圖的長邊：原生只解到這麼大（跟網頁一樣清楚，換畫面看不出來） */
  maxSide?: () => number;
  /** 烤色表（RGBA8，NATIVE_EDIT_CUBE³）；濾鏡資料還沒好就回 null */
  bake: () => Uint8Array | null;
  /** 12/21 第三輪：拖滑桿中參數只寫進編輯器的 ref、不重畫元件（FastSlider 為了順暢繞開 React），sig 要放手才會變 →
      原生在畫面上時每格看一下 ref：物件換了就算新簽章、照樣原生換色表；ok＝這組參數還能純顏色畫（拖到銳化之類就讓回網頁） */
  live?: { params: () => unknown; sig: () => string; ok: () => boolean };
  /** 12/21 第三輪：拖動中的色表交給背景執行緒烤（主執行緒一顆 4～34ms，一格就超過）；用不了回 null 改主執行緒烤 */
  bakeAsync?: () => Promise<Uint8Array | null> | null;
  /** 第一次交給原生時呼叫一次：先把背景執行緒跑熱（iPhone 引擎剛開始是直譯，第一顆色表要上百 ms） */
  warm?: () => void;
  /** 離開編輯器：收掉背景執行緒（有預熱過才收） */
  release?: () => void;
  /** 12/21：照片四周那塊底色（範圍＋顏色）。原生接手時網頁底色變透明，原生在照片後面鋪同一個顏色（不鋪會露出純黑） */
  backdrop?: () => { rect: DOMRect; rgb: [number, number, number] } | null;
  /** 12/21 第五輪：照片裁切過（只有裁切）：原圖上的哪一塊（0～1）與原圖寬高。原生照這塊裁，解碼大小照網頁工作圖的清楚度換算 */
  srcCrop?: () => { crop: { x: number; y: number; w: number; h: number }; w: number; h: number } | null;
  /** 12/21 第五輪：照片的轉向翻轉（位元：0～3＝順時針轉幾個 90 度、4＝左右翻、8＝上下翻）。原生先轉好再裁；srcCrop 的寬高要是轉好之後的 */
  orient?: () => number;
  /** 12/21 第五輪：拉正角度、構圖縮放平移、梯形：整個構圖的矩陣（6 個數＝網頁 geoAffine 仿射；9 個數＝geoHomography 投影，原圖 y 朝下 → 構圖後）、
      原圖寬高、構圖後寬高、原圖每像素大約被放大幾倍（scale）。有它就不看 orient、srcCrop */
  affine?: () => { m: number[]; srcW: number; srcH: number; outW: number; outH: number; scale: number } | null;
  /** 12/21 第六輪：空間類的兩項也交給原生（跟原生存檔同一支）：銳化強度、局部陰影亮部（底圖＋增益表；key 換了才重傳約 200KB 的底圖） */
  /** 縮放照片由原生直接接手指（12/28）：on＝現在可以接；cam＝舞台中央為原點的倍率與位移 */
  zoom?: () => { on: boolean; cam: { k: number; tx: number; ty: number }; max: number } | null;
  onZoom?: (e: NativeZoomEvent) => void;
  extras?: () => { sharpen: number; local: { key: string; base: { data: Float32Array; w: number; h: number }; gain: Float32Array } | null } | null;
}) {
  const st = useRef<{ restore: (() => void) | null; api: Api | null; listener: { remove(): void } | null; want: number; timer: number; cubeSig: string; cube64: string;
    shownView: string | undefined; shownGeom: string; shownPath: string; localSent: string; inflight: number; inflightAt: number; pending: boolean; raf: number; watch: number; lastP: unknown; baking: number; bakeNo: number; bakeDone: number; askSig: string; warmed: boolean; cubeId: number; cubeSentId: number; radEl: HTMLElement | null; radCss: number; zoomAck: number; zoomSent: boolean; zoomL: { remove(): void } | null }>({ restore: null, api: null, listener: null, want: -1, timer: 0, cubeSig: '', cube64: '', shownView: undefined, shownGeom: '', shownPath: '', localSent: '', inflight: -1, inflightAt: 0, pending: false, raf: 0, watch: 0, lastP: undefined, baking: 0, bakeNo: 0, bakeDone: 0, askSig: '', warmed: false, cubeId: 0, cubeSentId: -1, radEl: null, radCss: 0, zoomAck: 0, zoomSent: false, zoomL: null });
  const oRef = useRef(o); oRef.current = o;
  /* 測試切換開關時要重新判斷（開關存在 localStorage，改了不會自己重畫） */
  const [, setTick] = useState(0);
  useEffect(() => { const f = () => setTick(t => t + 1); window.addEventListener('abai-native-edit-flag', f); return () => window.removeEventListener('abai-native-edit-flag', f); }, []);
  const on = isNative() && nativeEditEnabled() && o.eligible && !!o.path;

  /* 不再符合（空間類效果、放大手勢、離開）：同步把網頁畫布放回來，原生那張留著不用管 */
  diag.eligible = !!o.eligible; diag.path = !!o.path;
  const unpunch = () => { const s = st.current; s.want = -1; s.pending = false; if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0; } if (s.watch) { cancelAnimationFrame(s.watch); s.watch = 0; } if (s.restore) { s.restore(); s.restore = null; diag.shown = false; }
    s.zoomSent = false;
    if (diag.zoomOK) { diag.zoomOK = false; void s.api?.zoomOff().then(c => { if (c.moved) oRef.current.onZoom?.({ phase: 'end', k: c.k, tx: c.tx, ty: c.ty }); }).catch(() => {}); } };
  /** 現在的顏色簽章：拖動中看 ref（live），不然看 React 狀態 */
  const curSig = () => { const o = oRef.current; return o.live ? o.live.sig() : o.sig; };
  /** 放大矩陣掛在哪個祖先身上、畫布對齊到幾點：同一個畫布不會變，記下來（每格都問一次每個祖先的樣式太貴） */
  const hostRef = useRef<{ cv: HTMLElement | null; host: HTMLElement | null; unit: number }>({ cv: null, host: null, unit: 1 });
  const screenRect = (cv: HTMLCanvasElement) => {
    const c = hostRef.current;
    if (c.cv !== cv) { c.cv = cv; c.host = null; c.unit = cv.getContext('2d')?.getContextAttributes?.().willReadFrequently === false ? 1 / (window.devicePixelRatio || 1) : 1; for (let n = cv.parentElement; n && n !== document.body; n = n.parentElement) if (getComputedStyle(n).transformOrigin.startsWith('0px 0px') && getComputedStyle(n).transform !== 'none') { c.host = n; break; } }
    const r = cv.getBoundingClientRect(); if (!c.host) return screenRectOf(r, null, c.unit);
    const m = new DOMMatrix(getComputedStyle(c.host).transform), b = c.host.getBoundingClientRect();
    return m.b || m.c || m.a !== m.d ? screenRectOf(r, null, c.unit) : screenRectOf(r, { left: b.left, top: b.top, k: m.a, tx: m.e, ty: m.f }, c.unit);
  };
  /** 12/21 第五輪：照片現在在畫面上的位置（畫布框＋看得到的範圍）。縮放、平移中每格變，原生照著換位置 */
  const geomKey = () => { const o = oRef.current, cv = o.canvas(); if (!cv) return ''; const r = cv.getBoundingClientRect(), c = o.clip?.();
    const q = (v: number) => Math.round(v * 4) / 4; const sc = o.srcCrop?.(); return `${q(r.left)},${q(r.top)},${q(r.width)},${q(r.height)}|${c ? `${q(c.left)},${q(c.top)},${q(c.width)},${q(c.height)}` : '-'}|${o.maxSide?.() ?? 0}|${sc ? `${sc.crop.x},${sc.crop.y},${sc.crop.w},${sc.crop.h}` : ''}|${o.orient?.() ?? 0}|${o.affine?.()?.m.map(v => Math.round(v * 1e4)).join(',') ?? ''}`; };

  /* 原生已經在畫面上：換一版顏色。每格最多送一版，在路上的太多就先排著（最多等 250ms） */
  const liveNow = () => {
    const s = st.current;
    if (!s.restore) return;
    /* 只換位置（縮放、平移中，顏色沒變）：每格直接送，不等上一版畫好（原生只是換框跟裁切，不會塞車；等的話照片會比手指慢好幾格） */
    const sig = curSig(), geomOnly = sig === s.cubeSig && !s.baking;
    if (!geomOnly && s.baking && sig === s.askSig) return;   // 這個顏色正在烤，烤好就會送（位置也會照那時候的）
    if (!geomOnly && (s.baking >= LIVE_BAKES || (s.inflight - diag.drawn >= LIVE_FLY && performance.now() - s.inflightAt < 250))) {
      s.pending = true;
      /* 保險：上一版的「畫好了」一直沒回來，最後的顏色也要送出去（不然放手後停在舊顏色） */
      window.clearTimeout(s.timer);
      s.timer = window.setTimeout(() => { if (s.pending && s.restore) { s.pending = false; void send(true).catch(() => unpunch()); } }, 260);
      return;
    }
    s.pending = false; void send(true).catch((e: any) => { diag.errors++; diag.lastError = String(e?.message ?? e).slice(0, 120); unpunch(); });
  };
  const requestLive = () => {
    const s = st.current;
    if (s.raf) return;
    s.raf = requestAnimationFrame(() => { s.raf = 0; liveNow(); });
  };
  /* 原生在畫面上時每格看一下參數 ref（只比物件是不是換了，幾乎不花時間）：拖滑桿中照樣原生換色表 */
  const watchLive = () => {
    const s = st.current;
    if (s.watch || !oRef.current.live) return;
    s.lastP = oRef.current.live.params();
    const tick = () => {
      s.watch = 0;
      const L = oRef.current.live; if (!s.restore || !L) return;
      const p = L.params();
      if (p !== s.lastP) {
        s.lastP = p;
        if (!L.ok()) { unpunch(); return; }   // 拖到空間類效果（銳化…）：網頁畫布本來就照 ref 在畫，直接讓回網頁
        if (L.sig() !== s.cubeSig) requestLive();
      }
      /* 12/21 第五輪：縮放、平移中照片位置變了：原生同一格換位置（以前一開始縮放就換回網頁畫、停手再換原生） */
      /* 12/21 第七輪：位置變了就這一格直接送（c0b5e986 實機：以前排到下一格才送，送的那格又把位置記成已送，
         變成隔一格才跟一次 —— 位置變了 19 格只跟了 10 次） */
      if (geomKey() !== s.shownGeom || !!oRef.current.zoom?.()?.on !== s.zoomSent) { s.shownGeom = ''; if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0; } liveNow(); }
      s.watch = requestAnimationFrame(tick);
    };
    s.watch = requestAnimationFrame(tick);
  };

  /* 送一版給原生：顏色變了才重烤色表。live＝原生已經在畫面上（拖滑桿中），只換色表、不換回網頁 */
  const send = async (live: boolean) => {
    const tSend = performance.now();
    const s = st.current; let o = oRef.current;
    if (live && s.baking >= LIVE_BAKES) { s.pending = true; return; }   // 背景正在烤的夠多了：烤好一顆接著送最新的
    const api = s.api ??= await nativePlugin<Api>('NativePreview');
    if (!api) { if (live) unpunch(); return; }
    if (!s.listener) s.listener = await api.addListener('drawn', d => {
      diag.drawn = Math.max(diag.drawn, d.seq); mark('畫', d.seq);
      /* 12/29 實機：剛匯入時照片還在解，show 回來那一刻還不能接手指 → 要等真的畫好才知道。以前沒有補這一次，之後就一直由網頁縮放（60 格） */
      if (d.zoomOK !== undefined && s.zoomSent && (d.seq === s.want || s.restore)) diag.zoomOK = d.zoomOK;
      /* 12/21 拖動中：原生又畫好一版，排著的最新顏色接著送 */
      if (s.pending && s.restore) liveNow();
      if (d.seq !== s.want || s.restore) return;
      const cv = oRef.current.canvas(); if (!cv) return;
      s.restore = punchThrough(cv.parentElement ?? cv, oRef.current.hide().filter((x): x is HTMLElement => !!x));
      diag.shown = true;
      if (!s.warmed) { s.warmed = true; try { oRef.current.warm?.(); } catch { /* 預熱失敗不影響 */ } }
      watchLive();
      /* 第一版在路上時又拖了：接著送最新的 */
      if (curSig() !== s.cubeSig) requestLive();
    });
    if (!s.zoomL && oRef.current.zoom) s.zoomL = await api.addListener('zoom', d => {
      oRef.current.onZoom?.(d);
      if (d.phase === 'end') { diag.zoomEnds++; s.zoomAck = d.id ?? 0; s.shownGeom = ''; liveNow(); }   // 照最後的位置送回正式那一版，上屏後原生才收起縮放用的畫面
    });
    let sig = curSig();
    if (live && s.cubeSig === sig && s.shownGeom === geomKey() && s.inflight > 0) return;   // 顏色、位置都沒變：不用再送
    if (live && o.live && !o.live.ok()) { unpunch(); return; }
    if (s.cubeSig !== sig) {
      const t0 = performance.now();
      let tex: Uint8Array | null = null;
      /* 拖動中：背景執行緒烤（不佔主執行緒，網頁介面照樣跟手）；烤的這段原生停在上一顆顏色 */
      const no = ++s.bakeNo; s.askSig = sig;
      const pr = live ? o.bakeAsync?.() : null;
      if (pr) {
        s.baking++;
        try { tex = await pr; } finally { s.baking--; mark('烤', performance.now() - t0); }
        o = oRef.current;
        if (!s.restore) return;   // 烤的時候已經讓回網頁
        if (curSig() !== s.askSig) requestLive();   // 手指又動了：空出來的這個位子接著烤最新的
        if (no < s.bakeDone) return;   // 比較新的那顆先烤好、已經送了：這顆過時了
        if (tex) diag.asyncBakes++;
      }
      if (!tex) { sig = s.askSig = curSig(); tex = o.bake(); }
      s.bakeDone = no;
      if (!tex) { if (live) unpunch(); return; }   // 濾鏡資料還沒好：先讓網頁畫
      diag.bakes++; diag.bakeMs = Math.round(performance.now() - t0); if (live) { diag.liveBakes++; diag.liveBakeMax = Math.max(diag.liveBakeMax, diag.bakeMs); }
      s.cube64 = cubeBase64(tex); s.cubeSig = sig; s.cubeId++; if ((globalThis as any).__abaiCurveQA) (globalThis as any).__abaiEditCube = s.cube64;
    }
    const tPrep = performance.now(), cv = o.canvas(); if (!cv) { if (live) unpunch(); return; }
    const pr = screenRect(cv), r = { ...pr, right: pr.left + pr.width, bottom: pr.top + pr.height }; if (!(r.width > 0 && r.height > 0)) return;
    /* 放大時畫布比畫面大：原生只畫看得到的那一塊（sub＝那一塊在照片裡的位置，0～1），不用開一個比螢幕大好幾倍的畫面 */
    const c = o.clip?.() ?? new DOMRect(0, 0, innerWidth, innerHeight);
    const l = Math.max(r.left, c.left), t = Math.max(r.top, c.top), rr = Math.min(r.right, c.right), b = Math.min(r.bottom, c.bottom);
    if (!(rr - l > 1 && b - t > 1)) return;
    const whole = l <= r.left + 0.5 && t <= r.top + 0.5 && rr >= r.right - 0.5 && b >= r.bottom - 0.5;
    let sub: number[] | null = whole ? null : [(l - r.left) / r.width, (t - r.top) / r.height, (rr - l) / r.width, (b - t) / r.height];
    /* 裁切：原生先把裁切框裁好（crop），sub 照舊以裁好的照片為準；網頁工作圖長邊 M 是「裁切後」的，
       原生要把整張原圖解到 M × 原圖長邊 ÷ 裁切那塊的長邊，裁出來的那塊才跟網頁一樣清楚 */
    let maxSide = o.maxSide?.() ?? 0;
    const sc = o.srcCrop?.() ?? null;
    if (sc && maxSide > 0) { const c = sc.crop; maxSide = Math.round(maxSide * Math.max(sc.w, sc.h) / Math.max(1e-6, Math.max(c.w * sc.w, c.h * sc.h))); }
    /* 銳化、局部陰影亮部：底圖只在換了才傳（原生留著最後一份） */
    const ex = o.extras?.() ?? null, L = ex?.local ?? null;
    const f32 = (f: Float32Array) => { const u = new Uint8Array(f.buffer, f.byteOffset, f.byteLength); let x = ''; for (let i = 0; i < u.length; i += 0x8000) x += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(x); };
    const localArgs = L ? { localKey: L.key, localGain: f32(L.gain), ...(s.localSent !== L.key ? { localBase: f32(L.base.data), localBaseW: L.base.w, localBaseH: L.base.h } : {}) } : { localKey: '' };
    /* 構圖矩陣：網頁工作圖長邊 M 對應構圖後長邊；原圖每像素被矩陣放大 scale 倍 → 原圖要解到 原圖長邊 × M ÷ 構圖後長邊 ÷ scale */
    const af = o.affine?.() ?? null;
    if (af && maxSide > 0) maxSide = Math.round(Math.max(af.srcW, af.srcH) * maxSide / Math.max(1, af.outW, af.outH) / (af.scale || 1));
    /* 12/21：照片的圓角（網頁畫布 rounded-sm，放大時跟著放大）：原生只把畫面上看得到的那幾個照片角切圓，跟網頁一樣 */
    /* 12/21 第十輪：圓角的 CSS 值同一個畫布不會變，記下來（縮放中每格都送，不每格重算樣式） */
    if (s.radEl !== cv) { s.radEl = cv; s.radCss = parseFloat(getComputedStyle(cv).borderTopLeftRadius) || 0; }
    const rad = s.radCss * (cv.offsetWidth > 0 ? r.width / cv.offsetWidth : 1);
    const near = (a: number, z: number) => Math.abs(a - z) <= 0.5;
    const corners = rad > 0 ? (near(l, r.left) && near(t, r.top) ? 1 : 0) | (near(rr, r.right) && near(t, r.top) ? 2 : 0) | (near(l, r.left) && near(b, r.bottom) ? 4 : 0) | (near(rr, r.right) && near(b, r.bottom) ? 8 : 0) : 0;
    const bd = o.backdrop?.() ?? null;
    const seq = ++diag.seq; s.want = seq; s.inflight = seq; s.inflightAt = performance.now(); s.shownView = o.view; s.shownPath = o.path;
    const gk = geomKey(); if (live && gk !== s.shownGeom && s.cubeSig === sig) diag.geomSends++; s.shownGeom = gk; diag.lastRect = `${Math.round(l * 10) / 10},${Math.round(t * 10) / 10},${Math.round((rr - l) * 10) / 10},${Math.round((b - t) * 10) / 10}`;
    if (live) diag.live++;
    /* 12/21 第七輪：色表（約 190KB 文字）只在換了才送；縮放、平移中只送位置。原生手上不是這一版會回 needCube，再連色表送一次 */
    const withCube = s.cubeSentId !== s.cubeId; s.cubeSentId = s.cubeId;
    if (withCube) diag.cubeSends++; else diag.lightSends++;
    const tShow = performance.now(); mark('備', tShow - tPrep); if (!withCube) diag.prepMax = Math.max(diag.prepMax, tShow - tSend);
    /* 照片 1 倍時在哪：現在的位置退回去（退回去的算法跟套上去的一樣，不會差半個像素） */
    const zm = o.zoom?.() ?? null, zcx = c.left + c.width / 2, zcy = c.top + c.height / 2, zk = zm?.cam.k ?? 1;
    const zoom = zm ? [zm.on ? 1 : 0, c.left, c.top, c.width, c.height, zk, zm.cam.tx, zm.cam.ty, zm.max, zcx + (r.left - zcx - zm.cam.tx) / zk, zcy + (r.top - zcy - zm.cam.ty) / zk, r.width / zk, r.height / zk, rad / zk, s.zoomAck] : null;
    s.zoomSent = !!zm?.on;
    const res = await api.show({ ...(zoom ? { zoom } : {}), ...localArgs, sharpen: ex?.sharpen ?? 0, crop: sc ? [sc.crop.x, sc.crop.y, sc.crop.w, sc.crop.h] : [], path: o.path, x: l, y: t, w: rr - l, h: b - t, ...(withCube ? { cube: s.cube64, cubeSize: NATIVE_EDIT_CUBE } : {}), cubeId: s.cubeId, photo: [r.left, r.top, r.width, r.height], amount: 1, hdr: false, seq, orient: o.orient?.() ?? 0, affine: af ? [...af.m, af.srcW, af.srcH, af.outW, af.outH] : [], ...(maxSide > 0 ? { maxSide } : {}), ...(sub ? { sub } : { noSub: true }),
      ...(bd && bd.rect.width > 0 && bd.rect.height > 0 ? { bg: [bd.rect.left, bd.rect.top, bd.rect.width, bd.rect.height], bgRGB: bd.rgb } : {}), ...(corners ? { corner: rad, corners } : {}) });
    /* 原生手上沒有這份底圖（什麼都沒改）：連底圖馬上再送一次 */
    if (res && (res as { needCube?: boolean }).needCube) { diag.needCube++; if (!withCube) { s.cubeSentId = -1; s.shownGeom = ''; return send(live); } return; }
    if (res && (res as { needLocal?: boolean }).needLocal) { if (withCube) s.cubeSentId = -1;   // 這次什麼都沒套用（色表也沒有）
      if (!('localBase' in localArgs)) { s.localSent = ''; s.shownGeom = ''; return send(live); } return; }   // 已經帶了底圖還說缺（底圖不合格）：不再重送，網頁照畫
    s.localSent = L ? L.key : s.localSent;
    if (s.want === seq || s.restore) diag.zoomOK = !!zm?.on && !!(res && (res as { zoomOK?: boolean }).zoomOK);
    diag.rtMax = Math.max(diag.rtMax, performance.now() - tShow); mark('送', performance.now() - tShow);
    { const r = res as { drawMs?: number; waitMs?: number; skips?: number; draws?: number; cacheBuilds?: number; cacheHits?: number; cacheMB?: number } | void;
      if (r) { diag.nDrawMax = Math.max(diag.nDrawMax, r.drawMs ?? 0); diag.nWaitMax = Math.max(diag.nWaitMax, r.waitMs ?? 0); diag.nSkips += r.skips ?? 0; diag.nDraws += r.draws ?? 0;
        /* 12/21 第十輪：原生顏色快取（縮放、平移時只取樣、不重算整條修圖）用了幾次、建了幾次、現在佔多少 MB */
        diag.cacheBuilds += r.cacheBuilds ?? 0; diag.cacheHits += r.cacheHits ?? 0; diag.cacheMB = r.cacheMB ?? diag.cacheMB; } }
    diag.maxSide = maxSide; if (res && typeof (res as { side?: number }).side === 'number') diag.nativeSide = (res as { side: number }).side;
  };

  useEffect(() => {
    const s = st.current;
    window.clearTimeout(s.timer);
    if (!on) { unpunch(); return; }
    /* 12/21 第二階段：拖動中照樣原生。原生已經在畫面上、位置沒變，只是顏色變了：不換回網頁畫布（以前每次一拖就換回網頁、
       放手 250ms 再換原生，兩種畫法來回換）；每格最多送一版，上一版原生還沒畫好就先排著（最多等 250ms） */
    /* 12/21 第五輪：縮放停下來（view 變了）也一樣：原生已經在畫面上就只換位置，不換回網頁 */
    /* 換了另一張照片：一定先換回網頁（原生還沒解好新照片前會先畫舊照片），解好再換原生 */
    if (s.restore && s.shownPath === o.path) { requestLive(); return; }
    unpunch();
    s.timer = window.setTimeout(() => { void send(false).catch((e: any) => { diag.errors++; diag.lastError = String(e?.message ?? e).slice(0, 120); }); }, 250);
    return () => window.clearTimeout(s.timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, o.path, o.sig, o.view]);

  /* 離開編輯器：收掉原生那層 */
  useEffect(() => () => {
    const s = st.current; unpunch(); window.clearTimeout(s.timer);
    s.listener?.remove(); s.listener = null; s.zoomL?.remove(); s.zoomL = null; diag.zoomOK = false;
    if (s.warmed) { s.warmed = false; try { oRef.current.release?.(); } catch { /* 已經收掉 */ } }   // 背景烤色表的執行緒閒著也佔記憶體
    if (s.api) void s.api.hide().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

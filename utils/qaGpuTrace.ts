/* 專業測試專用：GPU 貼圖記帳（只在跑專業測試時裝上，平常使用完全不碰）。
 *
 * 網頁程序被 iOS 關掉時，「被關掉前最後回報」原本只有「最後動作」，看不出是誰把記憶體吃光。
 * 這裡記下每張 WebGL 貼圖的尺寸和「是哪一行程式開的」，連同畫布用量每 0.25 秒送給原生一次，
 * 閃退後紀錄裡直接寫著：當時 GPU 貼圖共多少 MB、最大的幾張是誰 —— 不必再為了找位置多跑一次測試。
 * 只記帳，不改任何呼叫的參數或結果。 */
/* 全部用弱參照：記帳不能讓瀏覽器回收不了貼圖或整個 GPU 環境（那樣測試工具自己就在吃記憶體）。
   貼圖、它的畫布被回收，或環境已經失去（context lost），就不再計入 */
type Entry = { tex: WeakRef<WebGLTexture>; gl: WeakRef<WebGLRenderingContext>; w: number; h: number; bytes: number; at: string };
const live = new Map<number, Entry>();
const idOf = new WeakMap<WebGLTexture, number>();
let nextId = 1, peak = 0, installed = false;
const alive = (e: Entry) => {
  const gl = e.gl.deref();
  if (!e.tex.deref() || !gl) return false;
  try { if (gl.isContextLost()) return false; const c = gl.canvas as HTMLCanvasElement; if (c && c.width * c.height <= 1) return false; } catch { /* 照算 */ }
  return true;
};
/** 現在還活著的貼圖（順便把死掉的清掉） */
const sweep = () => { let t = 0; for (const [id, e] of live) { if (alive(e)) t += e.bytes; else live.delete(id); } if (t > peak) peak = t; return t; };

/* 呼叫位置：去掉記帳程式自己那幾層。正式版會打包成 nativeQA-xxxx.js 之類，檔名猜不到，
   所以裝上時先記下「自己在哪個檔」，堆疊裡凡是那個檔的都跳過。正式版一行很長，要帶上欄位才分得出是哪段 */
let selfFile = '';
const fileOf = (l: string) => (l.match(/([\w.-]+\.(?:tsx?|m?js))(?:\?[^:]*)?:\d+/) || [])[1] || '';
const callSite = (depth = 6) => {
  const lines = (new Error().stack || '').split('\n').map(l => l.trim()).filter(l => { const f = fileOf(l); return f && f !== selfFile; });
  return lines.slice(0, depth).map(l => { const m = l.match(/([\w.-]+\.(?:tsx?|m?js))(?:\?[^:]*)?:(\d+):(\d+)/); return m ? `${m[1]}:${m[2]}:${m[3]}` : ''; })
    .filter(Boolean).join('←') || '?';
};

export function installGpuTrace() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  selfFile = fileOf((new Error().stack || '').split('\n').find(l => fileOf(l)) || '');
  const bound = new WeakMap<object, WeakRef<WebGLTexture> | null>();
  const record = (gl: WebGLRenderingContext, w: number, h: number, bpp: number) => {
    const tex = bound.get(gl)?.deref(); if (!tex || !(w > 0) || !(h > 0)) return;
    let id = idOf.get(tex); const old = id ? live.get(id) : undefined;
    if (!id) { id = nextId++; idOf.set(tex, id); }
    /* 同一張貼圖重新配置成不同大小時，留第一次開它的那一行（那才是「誰的貼圖」） */
    live.set(id, { tex: new WeakRef(tex), gl: new WeakRef(gl), w, h, bytes: w * h * bpp, at: old?.at || callSite() });
  };
  const protos = [window.WebGLRenderingContext?.prototype, window.WebGL2RenderingContext?.prototype].filter(Boolean) as any[];
  for (const P of protos) {
    try {
      const bind = P.bindTexture;
      P.bindTexture = function (this: object, target: number, tex: WebGLTexture | null) { if (target === 0x0DE1) bound.set(this, tex ? new WeakRef(tex) : null); return bind.call(this, target, tex); };
      const img = P.texImage2D;
      P.texImage2D = function (this: WebGLRenderingContext, ...a: any[]) {
        try {
          if (a[0] === 0x0DE1 && a[1] === 0) {
            if (a.length >= 9) record(this, a[3], a[4], a[7] === 0x140B || a[7] === 0x8D61 ? 8 : a[7] === 0x1406 ? 16 : 4);
            else { const s = a[5]; record(this, s?.videoWidth || s?.naturalWidth || s?.displayWidth || s?.width, s?.videoHeight || s?.naturalHeight || s?.displayHeight || s?.height, 4); }
          }
        } catch { /* 只是記帳 */ }
        return img.apply(this, a);
      };
      if (P.texStorage2D) {
        const st = P.texStorage2D;
        P.texStorage2D = function (this: WebGLRenderingContext, ...a: any[]) {
          try { if (a[0] === 0x0DE1) record(this, a[3], a[4], a[2] === 0x881A ? 8 : a[2] === 0x8814 ? 16 : 4); } catch { /* 只是記帳 */ }
          return st.apply(this, a);
        };
      }
      /* 渲染緩衝（renderbuffer）也是 GPU 記憶體，以前沒算進去 */
      if (P.renderbufferStorage) {
        const rs = P.renderbufferStorage;
        P.renderbufferStorage = function (this: WebGLRenderingContext, ...a: any[]) {
          try { rbBytes.set(this, (rbBytes.get(this) || 0) + (a[2] | 0) * (a[3] | 0) * 4); } catch { /* 只是記帳 */ }
          return rs.apply(this, a);
        };
      }
      /* 從畫布／圖片整張上傳成貼圖：記「最近 2 秒傳了幾次、多少 MB」（每格整張重傳＝記憶體一直翻新） */
      const up = P.texImage2D;
      P.texImage2D = function (this: WebGLRenderingContext, ...a: any[]) {
        try { const s = a.length === 6 ? a[5] : null; if (s && typeof s === 'object' && 'width' in s) { const w = s.naturalWidth || s.videoWidth || s.width, h = s.naturalHeight || s.videoHeight || s.height; if (w * h >= 1_000_000) recent.push({ t: performance.now(), b: w * h * 4, k: 'up' }); } } catch { /* 只是記帳 */ }
        return up.apply(this, a);
      };
      const del = P.deleteTexture;
      P.deleteTexture = function (this: object, tex: WebGLTexture | null) {
        const id = tex && idOf.get(tex); if (id) live.delete(id);
        return del.call(this, tex);
      };
    } catch { /* 裝不上就不記 */ }
  }
  /* 2D 畫布整張讀回 CPU（getImageData）：讀回的像素放在網頁程序的 JS 記憶體裡，畫布／GPU 記帳都看不到 */
  try {
    const C = CanvasRenderingContext2D.prototype as any, gi = C.getImageData;
    C.getImageData = function (this: CanvasRenderingContext2D, ...a: any[]) {
      try { const b = Math.abs((a[2] | 0) * (a[3] | 0)) * 4; if (b >= 4_000_000) recent.push({ t: performance.now(), b, k: 'read' }); } catch { /* 只是記帳 */ }
      return gi.apply(this, a);
    };
  } catch { /* 裝不上就不記 */ }
  try { installHeapTrace(); } catch { /* 裝不上就不記 */ }
  /* 每秒掃一次活著的 WebGL 環境（畫布常常先開 1×1 再放大、用完很快就丟，只在回報時掃會漏掉） */
  try { setInterval(() => { try { churnSummary(); } catch { /* 只是記帳 */ } }, 1000); } catch { /* 裝不上就不記 */ }
  try {
    const H = HTMLCanvasElement.prototype as any, gc = H.getContext;
    H.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      const ctx = gc.call(this, type, ...rest);
      try { if (ctx && /webgl/.test(type) && !glSeen.has(ctx)) { glSeen.add(ctx); glList.push(new WeakRef(ctx)); glAt.set(ctx, { at: callSite(6), max: 0 }); } } catch { /* 只是記帳 */ }
      return ctx;
    };
  } catch { /* 裝不上就不記 */ }
}
const rbBytes = new WeakMap<object, number>();
const recent: { t: number; b: number; k: 'up' | 'read' }[] = [];
const glSeen = new WeakSet<object>(); const glList: WeakRef<WebGLRenderingContext>[] = [];
/* 12/8 深夜：每個 WebGL 環境的畫面緩衝真正大小 —— 顯示＋繪製兩份，開反鋸齒再加 4 倍取樣那份，開深度／模板再加一份。
   這些記在網頁程序帳上，貼圖記帳看不到（實機網頁程序 1.5GB 被收掉時量得到的只有約 630MB） */
const glAt = new WeakMap<object, { at: string; max: number }>();
const heavyGl = new Map<string, number>();
const glBufBytes = (gl: WebGLRenderingContext, px: number) => {
  let a: WebGLContextAttributes | null = null; try { a = gl.getContextAttributes(); } catch { a = null; }
  const aa = !!a?.antialias, ds = !!(a?.depth || a?.stencil);
  const info = glAt.get(gl);
  if (info) {
    if (px > info.max) info.max = px;
    if ((aa || ds) && px >= 1_000_000) { const k = `${info.at}（${aa ? '反鋸齒' : ''}${aa && ds ? '＋' : ''}${ds ? '深度' : ''}）`; heavyGl.set(k, Math.max(heavyGl.get(k) || 0, px)); }
  }
  return px * 4 * (2 + (aa ? 4 : 0) + (ds ? 1 : 0));
};
/** 專業測試：這段期間開過「大畫布（≥100 萬像素）又開了反鋸齒或深度緩衝」的 WebGL 環境（開它的位置 → 最大像素），拿完清空 */
export function glHeavyTake(): string {
  if (!installed) return '';
  try { churnSummary(); } catch { /* 只是記帳 */ }
  const s = [...heavyGl].map(([k, px]) => `${k} ${Math.round(px / 1e5) / 10}MP`).join('、'); heavyGl.clear(); return s;
}
/** 最近 2 秒整張上傳／讀回幾次幾 MB、現在活著的 WebGL 環境幾個（含它們的畫面緩衝 MB） */
function churnSummary(): string {
  const now = performance.now();
  while (recent.length && now - recent[0].t > 2000) recent.shift();
  const sum = (k: 'up' | 'read') => { const l = recent.filter(r => r.k === k); return `${l.length} 次 ${mb(l.reduce((t, r) => t + r.b, 0))}MB`; };
  let n = 0, fb = 0;
  for (let i = glList.length - 1; i >= 0; i--) {
    const gl = glList[i].deref(); let dead = !gl;
    try { if (gl && gl.isContextLost()) dead = true; } catch { /* 照算 */ }
    const c = gl?.canvas as HTMLCanvasElement | undefined;
    if (dead || !c || c.width * c.height <= 1) { glList.splice(i, 1); continue; }
    n++; fb += glBufBytes(gl!, c.width * c.height) + (rbBytes.get(gl!) || 0);
  }
  return `；近 2 秒 上傳 ${sum('up')}、讀回 ${sum('read')}；WebGL 環境 ${n} 個（畫面緩衝約 ${mb(fb)}MB）`;
}

const mb = (b: number) => Math.round(b / 1048576);
/** 一行摘要：GPU 貼圖總量＋最大的三張（尺寸、MB、哪一行開的） */
export function gpuTraceSummary(): string {
  if (!installed) return '';
  const total = sweep(), top = gpuTraceTop(3);
  let churn = ''; try { churn = churnSummary(); } catch { churn = ''; }
  return `GPU 貼圖 ${mb(total)}MB（${live.size} 張；本次測試最高 ${mb(peak)}MB）${churn}${top ? '；吃最多的：' + top : ''}`;
}
export const gpuTraceMB = () => installed ? mb(sweep()) : 0;
/** 最大的幾張（依「開它的那一行」合計，看得出是哪個功能吃最多）：「行 共 N 張 M MB」 */
export function gpuTraceTop(n = 4): string {
  if (!installed) return '';
  sweep();
  const by = new Map<string, { n: number; b: number; w: number; h: number }>();
  for (const e of live.values()) { const g = by.get(e.at) || { n: 0, b: 0, w: e.w, h: e.h }; g.n++; g.b += e.bytes; if (e.w * e.h > g.w * g.h) { g.w = e.w; g.h = e.h; } by.set(e.at, g); }
  return [...by.entries()].sort((a, b) => b[1].b - a[1].b).slice(0, n)
    .map(([at, g]) => `${at} 共 ${g.n} 張 ${mb(g.b)}MB（最大 ${g.w}×${g.h}）`).join('、');
}

/* 12/8 晚：實機 JetsamEvent 顯示網頁程序被收掉時 1.6GB，畫布＋GPU 貼圖記帳只看得到約 360MB。
   補記看不到的那些：JS 大陣列（2MB 以上，typed array／ArrayBuffer）、讀回的像素（ImageData）、
   解碼的照片（<img> 還被參照、已解碼的）、ImageBitmap、背景執行緒（Worker 各自有一份 JS 記憶體，這裡只數個數）。
   全部用弱參照；只在專業測試時裝上 */
type HeapKind = 'buf' | 'pix' | 'img' | 'bmp';
const heap = new Map<number, { ref: WeakRef<any>; bytes: number; at: string; k: HeapKind }>();
let heapId = 1, heapPeak = 0;
const imgs: WeakRef<HTMLImageElement>[] = [];
const workers = new Map<number, { ref: WeakRef<Worker>; at: string }>();
const BIG = 2_000_000;
const heapTrack = (o: any, bytes: number, k: HeapKind) => { if (o && bytes >= BIG) heap.set(heapId++, { ref: new WeakRef(o), bytes, at: callSite(), k }); };
function installHeapTrace() {
  const g = window as any;
  const OrigAB = g.ArrayBuffer, OrigSAB = g.SharedArrayBuffer;
  for (const name of ['ArrayBuffer', 'Uint8Array', 'Uint8ClampedArray', 'Int8Array', 'Uint16Array', 'Int16Array', 'Uint32Array', 'Int32Array', 'Float32Array', 'Float64Array']) {
    const C = g[name]; if (typeof C !== 'function') continue;
    g[name] = new Proxy(C, { construct(t, args, nt) {
      const o = Reflect.construct(t, args, nt);
      /* 只記「自己配新記憶體」的：給長度或陣列；包在現成 buffer 上的 view 不重複算 */
      try { const a0 = args[0]; const onBuffer = a0 instanceof OrigAB || (!!OrigSAB && a0 instanceof OrigSAB);
        if (name === 'ArrayBuffer' || !onBuffer) heapTrack(o, o.byteLength, 'buf'); } catch { /* 只是記帳 */ }
      return o;
    } });
  }
  try {
    const C = CanvasRenderingContext2D.prototype as any;
    for (const m of ['getImageData', 'createImageData']) { const f = C[m]; C[m] = function (this: any, ...a: any[]) { const r = f.apply(this, a); try { heapTrack(r, r.data.byteLength, 'pix'); } catch { /* 只是記帳 */ } return r; }; }
  } catch { /* 裝不上就不記 */ }
  try {
    const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    if (d?.set) Object.defineProperty(HTMLImageElement.prototype, 'src', { ...d, set(this: HTMLImageElement, v: string) { try { if (!(this as any).__qaImg) { (this as any).__qaImg = callSite(4); imgs.push(new WeakRef(this)); } } catch { /* 只是記帳 */ } d.set!.call(this, v); } });
  } catch { /* 裝不上就不記 */ }
  try {
    const cib = g.createImageBitmap;
    if (cib) g.createImageBitmap = function (...a: any[]) { const at = callSite(); return cib.apply(this, a).then((b: ImageBitmap) => { try { if (b.width * b.height * 4 >= BIG) heap.set(heapId++, { ref: new WeakRef(b), bytes: 0, at, k: 'bmp' }); } catch { /* 只是記帳 */ } return b; }); };
  } catch { /* 裝不上就不記 */ }
  try {
    const W = g.Worker, term = W.prototype.terminate;
    g.Worker = new Proxy(W, { construct(t, args, nt) { const w = Reflect.construct(t, args, nt); try { workers.set(heapId++, { ref: new WeakRef(w), at: String(args[0]).split('/').pop()!.split('?')[0] }); } catch { /* 只是記帳 */ } return w; } });
    W.prototype.terminate = function (this: Worker) { for (const [id, e] of workers) if (e.ref.deref() === this) workers.delete(id); return term.call(this); };
  } catch { /* 裝不上就不記 */ }
}
/** 各類現在活著的 bytes（順便清掉死掉的） */
function heapSweep() {
  const t: Record<HeapKind, number> = { buf: 0, pix: 0, img: 0, bmp: 0 }, n: Record<HeapKind, number> = { buf: 0, pix: 0, img: 0, bmp: 0 };
  const by = new Map<string, number>();
  for (const [id, e] of heap) {
    const o = e.ref.deref(); if (!o) { heap.delete(id); continue; }
    const b = e.k === 'bmp' ? o.width * o.height * 4 : (e.k === 'buf' && (o.byteLength ?? 0) === 0) || (e.k === 'pix' && (o.data?.byteLength ?? 1) === 0) ? 0 : e.bytes;   // 關掉的 bitmap／轉移走的 buffer（含讀回像素）是 0
    if (!b) { heap.delete(id); continue; }
    t[e.k] += b; n[e.k]++; by.set(`${e.k}@${e.at}`, (by.get(`${e.k}@${e.at}`) || 0) + b);
  }
  for (let i = imgs.length - 1; i >= 0; i--) {
    const im = imgs[i].deref(); if (!im) { imgs.splice(i, 1); continue; }
    if (!im.complete || !im.naturalWidth) continue;
    const b = im.naturalWidth * im.naturalHeight * 4; if (b < BIG) continue;
    /* 堆疊只看得到 React 自己（JSX 的 <img src>）時看不出是哪個元件：補上元素自己的線索（alt、樣式第一個、父層、在不在畫面上、尺寸） */
    const site = String((im as any).__qaImg || '');
    /* 12/8 深夜：只記父層一層對不出是哪個元件（實機 40 張 1600×1200 的父層是 block，程式裡那格用的卻是小圖）→ 記三層祖先（標籤.第一個樣式＋data 屬性名） */
    const anc = (() => { const out: string[] = []; let e: Element | null = im.parentElement; for (let d = 0; e && d < 3; d++, e = e.parentElement) { const ds = Object.keys((e as HTMLElement).dataset || {}).slice(0, 2).join(','); out.push(`${e.tagName.toLowerCase()}.${(e.getAttribute('class') || '').split(' ')[0]}${ds ? `[${ds}]` : ''}`); } return out.join('＜'); })();
    const desc = /^(client|react|index|main)-/.test(site) || !site.includes('←') ? `［${im.alt || ''}.${(im.className || '').split(' ')[0]}＜${anc}＞${im.isConnected ? '畫面上' : '不在畫面'} ${im.naturalWidth}×${im.naturalHeight} ${(im.currentSrc || im.src).slice(0, 24)}］` : '';
    t.img += b; n.img++; const k = `img@${site}${desc}`; by.set(k, (by.get(k) || 0) + b);
  }
  let wk = 0; const wn = new Map<string, number>();
  for (const [id, e] of workers) { if (!e.ref.deref()) { workers.delete(id); continue; } wk++; wn.set(e.at, (wn.get(e.at) || 0) + 1); }
  const total = t.buf + t.pix + t.img + t.bmp; if (total > heapPeak) heapPeak = total;
  return { t, n, total, by, wk, wn };
}
export const heapTraceMB = () => installed ? mb(heapSweep().total) : 0;
/** 現在還留著的解碼照片 MB（回主頁後應該接近 0） */
export const heapImgMB = () => installed ? mb(heapSweep().t.img) : 0;
/** 還留著的解碼照片依「開它的程式位置」合計的前幾名 */
/** 和上次呼叫相比，哪幾個程式位置留著的大塊變多（查「每次存檔多一點、沒放掉」） */
let growPrev = new Map<string, number>();
export const heapGrowthTop = (n = 2) => { if (!installed) return ''; const { by } = heapSweep(); const out: [string, number][] = [];
  for (const [k, b] of by) { const d = b - (growPrev.get(k) || 0); if (d > 1_000_000) out.push([k, d]); }
  growPrev = new Map(by); return out.sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, d]) => `${k.slice(0, 160)} +${mb(d)}MB`).join('、'); };
export const heapImgTop = (n = 4) => { if (!installed) return ''; const { by } = heapSweep(); return [...by].filter(([k]) => k.startsWith('img@')).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, b]) => `${k.slice(4)} ${mb(b)}MB`).join('、'); };
/** 一行摘要：JS 大陣列／讀回像素／照片／ImageBitmap 各多少、背景執行緒幾個、吃最多的三處 */
export function heapTraceSummary(): string {
  if (!installed) return '';
  const { t, n, total, by, wk, wn } = heapSweep();
  const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, b]) => `${k} ${mb(b)}MB`).join('、');
  return `JS 看得到的大塊 ${mb(total)}MB（本次測試最高 ${mb(heapPeak)}MB：陣列 ${mb(t.buf)}MB／${n.buf} 個、讀回像素 ${mb(t.pix)}MB、照片 ${mb(t.img)}MB／${n.img} 張、ImageBitmap ${mb(t.bmp)}MB／${n.bmp} 張）；背景執行緒 ${wk} 個（${[...wn].map(([k, v]) => `${k}×${v}`).join('、')}）${top ? '；最大的：' + top : ''}`;
}

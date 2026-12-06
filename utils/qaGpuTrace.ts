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
const callSite = () => {
  const lines = (new Error().stack || '').split('\n').map(l => l.trim()).filter(l => { const f = fileOf(l); return f && f !== selfFile; });
  return lines.slice(0, 2).map(l => { const m = l.match(/([\w.-]+\.(?:tsx?|m?js))(?:\?[^:]*)?:(\d+):(\d+)/); return m ? `${m[1]}:${m[2]}:${m[3]}` : ''; })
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
  try {
    const H = HTMLCanvasElement.prototype as any, gc = H.getContext;
    H.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      const ctx = gc.call(this, type, ...rest);
      try { if (ctx && /webgl/.test(type) && !glSeen.has(ctx)) { glSeen.add(ctx); glList.push(new WeakRef(ctx)); } } catch { /* 只是記帳 */ }
      return ctx;
    };
  } catch { /* 裝不上就不記 */ }
}
const rbBytes = new WeakMap<object, number>();
const recent: { t: number; b: number; k: 'up' | 'read' }[] = [];
const glSeen = new WeakSet<object>(); const glList: WeakRef<WebGLRenderingContext>[] = [];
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
    n++; fb += c.width * c.height * 4 + (rbBytes.get(gl!) || 0);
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

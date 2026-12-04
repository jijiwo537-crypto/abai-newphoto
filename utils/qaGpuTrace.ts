/* 專業測試專用：GPU 貼圖記帳（只在跑專業測試時裝上，平常使用完全不碰）。
 *
 * 網頁程序被 iOS 關掉時，「被關掉前最後回報」原本只有「最後動作」，看不出是誰把記憶體吃光。
 * 這裡記下每張 WebGL 貼圖的尺寸和「是哪一行程式開的」，連同畫布用量每 0.25 秒送給原生一次，
 * 閃退後紀錄裡直接寫著：當時 GPU 貼圖共多少 MB、最大的幾張是誰 —— 不必再為了找位置多跑一次測試。
 * 只記帳，不改任何呼叫的參數或結果。 */
type Entry = { w: number; h: number; bytes: number; at: string };
const live = new Map<WebGLTexture, Entry>();
let total = 0, peak = 0, installed = false;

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
  const bound = new WeakMap<object, WebGLTexture | null>();
  const record = (gl: object, w: number, h: number, bpp: number) => {
    const tex = bound.get(gl); if (!tex || !(w > 0) || !(h > 0)) return;
    const old = live.get(tex); if (old) total -= old.bytes;
    const bytes = w * h * bpp;
    /* 同一張貼圖重新配置成不同大小時，留第一次開它的那一行（那才是「誰的貼圖」） */
    live.set(tex, { w, h, bytes, at: old?.at || callSite() });
    total += bytes; if (total > peak) peak = total;
  };
  const protos = [window.WebGLRenderingContext?.prototype, window.WebGL2RenderingContext?.prototype].filter(Boolean) as any[];
  for (const P of protos) {
    try {
      const bind = P.bindTexture;
      P.bindTexture = function (this: object, target: number, tex: WebGLTexture | null) { if (target === 0x0DE1) bound.set(this, tex); return bind.call(this, target, tex); };
      const img = P.texImage2D;
      P.texImage2D = function (this: object, ...a: any[]) {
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
        P.texStorage2D = function (this: object, ...a: any[]) {
          try { if (a[0] === 0x0DE1) record(this, a[3], a[4], a[2] === 0x881A ? 8 : a[2] === 0x8814 ? 16 : 4); } catch { /* 只是記帳 */ }
          return st.apply(this, a);
        };
      }
      const del = P.deleteTexture;
      P.deleteTexture = function (this: object, tex: WebGLTexture | null) {
        const e = tex && live.get(tex); if (e) { total -= e.bytes; live.delete(tex!); }
        return del.call(this, tex);
      };
    } catch { /* 裝不上就不記 */ }
  }
}

const mb = (b: number) => Math.round(b / 1048576);
/** 一行摘要：GPU 貼圖總量＋最大的三張（尺寸、MB、哪一行開的） */
export function gpuTraceSummary(): string {
  if (!installed) return '';
  const top = [...live.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 3)
    .map(e => `${e.w}×${e.h} ${mb(e.bytes)}MB ${e.at}`);
  return `GPU 貼圖 ${mb(total)}MB（${live.size} 張；本次測試最高 ${mb(peak)}MB）${top.length ? '；最大：' + top.join('、') : ''}`;
}
export const gpuTraceMB = () => mb(total);

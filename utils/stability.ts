/* 穩定性紀錄的網頁端（原生：ios/App/App/StabilityPlugin.swift）。網頁版什麼都不做。
 * ‧ 啟動時打招呼：網頁程序被 iOS 關掉、自己重新載入時，原生那邊就知道發生過一次
 * ‧ 每 5 秒回報一次「現在在哪個工具」（只放在原生的記憶體裡，不寫檔）
 * ‧ 程式錯誤記下來（一次開啟最多 20 筆，不洗版） */
import { nativePlugin } from './nativeBridge';
import { isNative } from './native';

interface StabilityApi {
  hello(): Promise<{ reloads: number }>;
  beat(o: { where: string; extra?: string }): Promise<{ availableMB: number }>;
  log(o: { msg: string }): Promise<void>;
  copyReport(): Promise<{ ok: boolean }>;
}
const api = () => nativePlugin<StabilityApi>('Stability');
let started = false;

let crumb = '', beatNow: (() => void) | null = null, crumbBeat: (() => void) | null = null, crumbAt = 0;
let extraFn: (() => string) | null = null;
/** 專業測試用：每次回報多帶一段（例如當時的 GPU 貼圖、畫布用量）。閃退時「被關掉前最後回報」會連這段一起記下 */
export function setStabilityExtra(fn: (() => string) | null) { extraFn = fn; }
/** 立刻回報一次（專業測試每 0.25 秒呼叫，讓最後回報盡量貼近被關掉的那一刻） */
export function stabilityBeatNow() { beatNow?.(); }
/** 現在正在做什麼（例如測試程式點了哪個按鈕）：網頁程序被 iOS 關掉時，紀錄裡「被關掉前最後回報」會帶上這一句。
    最多每 300ms 立刻回報一次，其餘跟著每 5 秒的心跳 */
/** 現在記著的最後動作（專業測試量記憶體時一起回報，不然那一下會把最後動作蓋掉） */
export const lastStabilityCrumb = () => crumb;
/* WebGL 環境計數（12/7：連按柔光時網頁程序被關掉、卻沒有任何記憶體報告。懷疑是短時間開關太多 WebGL 環境）：
   足跡帶上「目前開著幾個／這次開啟後總共開過幾個」，閃退時看得出是不是環境暴增 */
let glMade = 0, glLost = 0;
const glSeen = new WeakSet<HTMLCanvasElement>();
const glSites = new Map<string, number>();
export const glLiveContexts = () => glMade - glLost;
export const glContextStats = () => `GL ${glMade - glLost}/${glMade}`;
/** 開過 WebGL 環境最多的程式位置（專業測試結果裡帶上，找反覆開關環境的地方） */
export const glContextSites = (n = 4) => [...glSites].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k}×${v}`).join('、');
function watchGlContexts() {
  if (typeof HTMLCanvasElement === 'undefined') return;
  const orig = HTMLCanvasElement.prototype.getContext as any;
  (HTMLCanvasElement.prototype as any).getContext = function (this: HTMLCanvasElement, type: string, ...rest: any[]) {
    const ctx = orig.call(this, type, ...rest);
    if (ctx && /webgl/.test(type) && !glSeen.has(this)) {
      glSeen.add(this); glMade++;
      try { const st = (new Error().stack || '').split('\n').map(l => l.replace(/^.*\//, '').replace(/\)$/, '')).filter(l => l && !/stability/.test(l)).slice(2, 6).join('←'); glSites.set(st, (glSites.get(st) || 0) + 1); } catch { /* 量不到 */ }
      this.addEventListener('webglcontextlost', () => { glLost++; glSeen.delete(this); window.dispatchEvent?.(new Event('abai-gl-lost')); }, { once: true });
    }
    return ctx;
  };
}
/** 12/8 深夜：最近的紀錄點（時間、內容），專業測試找「拖曳中慢的那一格當時在做什麼」用 */
const crumbRing: [number, string][] = [];
export function crumbsBetween(t0: number, t1: number): string[] { return crumbRing.filter(([t]) => t >= t0 && t <= t1).map(([, s]) => s); }
export function stabilityCrumb(s: string, urgent = false) {
  if (urgent) s = `${s}（${glContextStats()}）`;
  const text = s.slice(0, 96), changed = text !== crumb;
  crumb = text;
  const now = performance.now();
  if (changed) { crumbRing.push([now, text]); if (crumbRing.length > 200) crumbRing.shift(); }
  /* urgent：閃退可能就在下一刻（例如開始配置大塊 GPU 記憶體），不等節流，立刻送給原生。
     同一句在拖動中每格重複時最多每 60ms 送一次（不拖慢每一格） */
  if (crumbBeat && ((urgent && (changed || now - crumbAt > 60)) || now - crumbAt > 300)) { crumbAt = now; crumbBeat(); }
}

export function startStability(where: () => string) {
  if (started || !isNative()) return;
  started = true;
  try { watchGlContexts(); } catch { /* 量不到就不量 */ }
  void api().then(p => {
    if (!p) return;
    p.hello().catch(() => {});
    /* fresh＝重算額外資訊（畫布／GPU 用量，要掃過全部畫布和貼圖，一次好幾毫秒）。
       「最後動作」立刻回報那種（拖動中一格好幾次）只換最後動作、沿用上一次算好的用量：
       12/6 實機每一步都重算，放大拖滑桿從一格 87ms 變 306ms */
    let lastExtra: string | undefined;
    const beat = (fresh = true) => {
      if (fresh) { try { lastExtra = extraFn?.() || undefined; } catch { lastExtra = undefined; } }
      p.beat({ where: where() + (crumb ? `｜最後動作：${crumb}` : ''), ...(lastExtra ? { extra: lastExtra } : {}) }).catch(() => {});
    };
    beatNow = () => beat(true);
    crumbBeat = () => beat(false);
    window.setInterval(beat, 5000);
    let n = 0;
    const log = (msg: string) => { if (n++ < 20) p.log({ msg }).catch(() => {}); };
    /* 「ResizeObserver loop completed with undelivered notifications」是瀏覽器的提醒（規格明定不是錯誤、不影響功能），不記 */
    window.addEventListener('error', e => /ResizeObserver loop/.test(e.message || '') || log(`網頁錯誤：${e.message} @ ${(e.filename || '').replace(/^.*\//, '')}:${e.lineno}（${where()}）`));
    window.addEventListener('unhandledrejection', e => log(`網頁錯誤：${String((e.reason && (e.reason.message || e.reason)) || e.reason).slice(0, 300)}（${where()}）`));
    /* 大畫布登記：設成 400 萬像素以上時記下是哪段程式開的（只記大的，成本很小）。
       畫布記憶體用光時，連同「當時最大的幾張是誰」一起記，直接看得出是哪個功能沒放掉 */
    const big = new Set<WeakRef<HTMLCanvasElement>>(), origin = new WeakMap<HTMLCanvasElement, string>();
    try {
      const cp = HTMLCanvasElement.prototype as any;
      for (const k of ['width', 'height'] as const) {
        const d = Object.getOwnPropertyDescriptor(cp, k); if (!d?.set || !d.get) continue;
        Object.defineProperty(cp, k, { configurable: true, enumerable: d.enumerable, get: d.get, set(this: HTMLCanvasElement, v: number) {
          d.set!.call(this, v);
          if (this.width * this.height >= 4_000_000 && !origin.has(this)) {
            // 呼叫的那一行（去掉這個檔案自己那幾層），只留檔名:行號
            const at = (new Error().stack || '').split('\n').map(l => l.trim()).filter(l => l && !/stability/.test(l)).slice(1, 4)
              .map(l => (l.match(/([\w.-]+\.(?:tsx?|js)):(\d+)/) || [])[0] || '').filter(Boolean).join('←');
            origin.set(this, at || '?'); big.add(new WeakRef(this));
          }
        } });
      }
    } catch { /* 裝不上就不記 */ }
    const topCanvases = () => {
      const list: { c: HTMLCanvasElement; mb: number }[] = [];
      for (const r of big) { const c = r.deref(); if (!c || !c.width) { big.delete(r); continue; } list.push({ c, mb: c.width * c.height * 4 / 1048576 }); }
      list.sort((a, b) => b.mb - a.mb);
      const total = Math.round(list.reduce((t, x) => t + x.mb, 0));
      return `大畫布共 ${total}MB；最大：` + list.slice(0, 6).map(({ c, mb }) => `${c.width}×${c.height}（${mb.toFixed(0)}MB、${c.isConnected ? '畫面上' : '畫面外'}、${origin.get(c) || '?'}）`).join('；');
    };
    /* 畫布記憶體用光時 iOS 的 getContext 會回傳 null（不是丟錯），之後的繪圖就會失敗。
       這裡記一筆「哪個尺寸的畫布拿不到」＋當時最大的幾張是誰，行為完全不變；10 秒內只記一次 */
    try {
      const proto = HTMLCanvasElement.prototype as any;
      const orig = proto.getContext;
      let lastAt = 0;
      proto.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        const ctx = orig.call(this, type, ...rest);
        if (!ctx && type === '2d' && this.width > 0 && this.height > 0) {
          const now = Date.now();
          if (now - lastAt > 10_000) { lastAt = now; log(`⚠️ 畫布記憶體不足：${type} ${this.width}×${this.height} 拿不到繪圖環境（${where()}）；${topCanvases()}`); }
        }
        return ctx;
      };
    } catch { /* 裝不上就不記 */ }
  }).catch(() => {});
}

/** 記一筆（例如存檔失敗）；網頁版不做事 */
export function stabilityLog(msg: string) {
  if (!isNative()) return;
  void api().then(p => p?.log({ msg }).catch(() => {})).catch(() => {});
}

/** 複製整份紀錄到剪貼簿（原生端直接寫，不靠網頁的剪貼簿權限）。回傳是否成功 */
export async function copyStabilityReport(): Promise<boolean> {
  try { const p = await api(); if (!p) return false; return !!(await p.copyReport()).ok; } catch { return false; }
}

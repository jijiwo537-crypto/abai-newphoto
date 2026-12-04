/* 網頁程序（WebContent）自己的記憶體守門員。
 *
 * iOS 的記憶體警告只發給 App 的原生程序；真正被收掉的是另一個程序 —— 網頁。專業測試裡每次閃退
 * App 都還有近 3GB 可用，網頁卻已經被關掉（當時網頁畫布 234～367MB）。網頁程序收不到任何警告，
 * 所以這裡自己記帳：每張畫布的像素量（寬×高×4）加總，超過高水位就先把可重建的快取放掉，
 * 做法跟 Photoshop／Lightroom 的「快取上限」一樣 —— 不等系統動手。
 *
 * 用的清理等級是 'pressure'：工具還開著、畫面正在用，只放「放掉之後畫面照樣正確」的東西
 * （各項 registerTrim 自己決定這一級要不要動）。最多每 4 秒一次，避免拖滑桿時一直清、一直重建。 */
import { trimMemory } from './memoryPressure';
import { stabilityCrumb, stabilityLog } from './stability';

const HIGH_MB = 200;
const MIN_GAP_MS = 4000;
const sizes = new WeakMap<HTMLCanvasElement, number>();
let lastLog = -Infinity;
let total = 0, lastTrim = -Infinity, started = false, pending = false;
const gone = typeof FinalizationRegistry !== 'undefined'
  ? new FinalizationRegistry<number>(bytes => { total -= bytes; })
  : null;
const tokens = new WeakMap<HTMLCanvasElement, object>();

/** 現在所有活著的畫布估計共佔多少 MB */
export function canvasMB(): number { return Math.max(0, total) / 1048576; }

function check() {
  pending = false;
  if (canvasMB() < HIGH_MB) return;
  const now = performance.now();
  if (now - lastTrim < MIN_GAP_MS) return;
  lastTrim = now;
  stabilityCrumb(`畫布 ${Math.round(canvasMB())}MB 超過上限，先放掉快取`);
  const mb = Math.round(canvasMB());
  trimMemory('pressure');
  if (now - lastLog > 30000) { lastLog = now; stabilityLog(`ℹ️ 網頁畫布 ${mb}MB 超過 ${HIGH_MB}MB，先放掉快取 → 剩 ${Math.round(canvasMB())}MB`); }
}

export function startCanvasBudget() {
  if (started || typeof HTMLCanvasElement === 'undefined') return;
  started = true;
  const proto = HTMLCanvasElement.prototype;
  const wd = Object.getOwnPropertyDescriptor(proto, 'width'), hd = Object.getOwnPropertyDescriptor(proto, 'height');
  if (!wd?.get || !wd.set || !hd?.get || !hd.set) return;
  const account = (c: HTMLCanvasElement) => {
    const bytes = (wd.get!.call(c) as number) * (hd.get!.call(c) as number) * 4;
    const before = sizes.get(c);
    if (before === undefined) {
      // 第一次設大小：登記回收時要扣掉。回收時扣的是「最後一次」的大小，所以用可改的物件記著
      const token = { bytes };
      tokens.set(c, token);
      gone?.register(c, 0, token);
    }
    const prev = before ?? 0;
    total += bytes - prev;
    sizes.set(c, bytes);
    // 回收時要扣的數字跟著更新（重新登記一次）
    const token = tokens.get(c)!;
    gone?.unregister(token);
    gone?.register(c, bytes, token);
    if (bytes > prev && !pending && total / 1048576 >= HIGH_MB) { pending = true; queueMicrotask(check); }
  };
  Object.defineProperty(proto, 'width', { configurable: true, enumerable: wd.enumerable, get: wd.get,
    set(this: HTMLCanvasElement, v: number) { wd.set!.call(this, v); account(this); } });
  Object.defineProperty(proto, 'height', { configurable: true, enumerable: hd.enumerable, get: hd.get,
    set(this: HTMLCanvasElement, v: number) { hd.set!.call(this, v); account(this); } });
}

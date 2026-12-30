import { isPhotoInteractionBusy } from './photoInteractionIdle';

// 同一條主執行緒只發一張通行證。每一段同步工作做完，下一段重新排隊。
// 使用者主動開啟的面板不等背景工作，也不依賴 WebKit 的 requestIdleCallback。
// 25ms 一格或 17/33ms 交錯都不會進入順暢狀態。逾時可做一段，但不要連續補跑。
const MAX_WAIT_MS = 3500;
const SLOW_GAP_MS = 250;
let nextSlowTurn = 0;
type Ticket = { queuedAt: number; foreground: () => boolean; resume: () => void; who?: string };
const waiting: Ticket[] = [];
const fingers = new Set<number>();
let running = false;
let smooth = 0;
let lastFrame = 0;
let steady30 = 0;

function reset() {
  smooth = 0;
  lastFrame = 0;
  steady30 = 0;
}
function down(e: PointerEvent) { fingers.add(e.pointerId); reset(); }
function up(e: PointerEvent) { fingers.delete(e.pointerId); reset(); }
function clear() { fingers.clear(); reset(); }

export function watchEditorTouches() {
  window.addEventListener('pointerdown', down, true);
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', up, true);
  window.addEventListener('blur', clear);
  return () => {
    window.removeEventListener('pointerdown', down, true);
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('pointercancel', up, true);
    window.removeEventListener('blur', clear);
    clear();
  };
}

function blocked() { return fingers.size > 0 || isPhotoInteractionBusy(); }

function frame(t: number) {
  // 已切到前景或已取消的工作不被其他票擋住。
  for (let i = waiting.length - 1; i >= 0; i--) {
    if (waiting[i].foreground()) waiting.splice(i, 1)[0].resume();
  }
  if (!waiting.length) { reset(); nextSlowTurn = 0; running = false; return; }
  // 低耗電時 WebKit 有時固定在 30 Hz，不能讓預載永遠等不到兩格。
  const dt = t - lastFrame;
  const free = !blocked() && lastFrame > 0;
  steady30 = free && dt >= 29 && dt <= 37 ? steady30 + 1 : 0;
  smooth = free && (dt <= 22 || steady30 >= 5) ? smooth + 1 : 0;
  lastFrame = t;
  const overdue = free && t >= nextSlowTurn && waiting.some(w => t - w.queuedAt >= MAX_WAIT_MS);
  if (smooth < 2 && !overdue) { requestAnimationFrame(frame); return; }
  // 先讓當前畫格送出，再確認這段期間沒有新手勢。
  setTimeout(() => {
    // down/up 或 blur 即使在同一格完成也會重置 lastFrame，不能沿用舊空檔。
    if (lastFrame === t && !blocked()) {
      nextSlowTurn = t + SLOW_GAP_MS;
      const next = waiting.shift(), log = turnLog();
      if (next && log) {
        // 只在專業測試時記：這一段同步工作佔了多久（訊息會排在這段工作的所有微任務之後）
        const at = performance.now(), ch = new MessageChannel();
        ch.port1.onmessage = () => { log.push({ at, ms: performance.now() - at, who: next.who ?? '' }); ch.port1.close(); };
        ch.port2.postMessage(0);
      }
      next?.resume();
    }
    reset();
    requestAnimationFrame(frame);
  }, 0);
}

const turnLog = () => (window as any).__abaiTurnLog as { at: number; ms: number; who: string }[] | undefined;

/** 測試：現在排了幾個、有沒有被手勢擋著 */
export const editorQueue = () => ({ waiting: waiting.length, blocked: blocked() });

/** next：使用者下一個動作馬上要用的（例如剛選好的遮色片），排到最前面，不等不急的預熱 */
export function editorTurn(foreground: () => boolean = () => false, next = false) {
  if (foreground()) return Promise.resolve();
  return new Promise<void>(resume => {
    waiting[next ? 'unshift' : 'push']({ queuedAt: performance.now(), foreground, resume, who: turnLog() && String(new Error().stack ?? '').split('\n').slice(1, 5).map(l => l.replace(/https?:\/\/[^/]*\//, '').replace(/\?[^:]*/, '')).join('<') });
    if (!running) { running = true; requestAnimationFrame(frame); }
  });
}

import { flushSync } from 'react-dom';

/* ── 返回的過場：目前的畫面往右滑走，露出底下的畫面 ──────────────────────
 *
 * 用瀏覽器的 View Transitions：先把「現在的畫面」拍成一張快照，畫面換成目標（同一格就換好），
 * 再讓快照往右滑出去；底下的新畫面從左邊一點點（-28%、稍暗）跟著滑回原位 —— 跟 iOS 的返回一樣的手感。
 * 動的是快照，不是真的編輯器：再重的畫面（大圖、WebGL、上百個物件）滑起來都是順的。
 *
 * 規矩：要換畫面的那些 setState 全部放進 update 裡（包含收尾的清理），
 * 不能有一部分先在外面改 —— 先改的話，快照拍到的就已經是換到一半的畫面。
 *
 * 不支援的系統（iOS 18 以前）或使用者開了「減少動態效果」：直接換，不播動畫。 */

const reduceMotion = () => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

let running: Promise<void> | null = null;

export function slideBack(update: () => void): Promise<void> {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void>; ready: Promise<void> } };
  if (!doc.startViewTransition || document.hidden || reduceMotion()) { update(); return Promise.resolve(); }
  const root = document.documentElement;
  root.dataset.vt = 'back';
  let ran = false;
  const t = doc.startViewTransition(() => { ran = true; flushSync(update); });
  void t.ready.catch(() => {}); // 準備期間切到背景，WebKit 會跳過過場並拒絕 ready。
  const done = t.finished.catch(() => {}).finally(() => {
    // 被下一個過場打斷時 update 可能沒跑到：補跑，畫面一定會換過去
    if (!ran) update();
    if (running === done) { delete root.dataset.vt; running = null; }
  });
  running = done;
  return done;
}

/* ── 進相機：相機整頁從下方升上來，主頁留在原地、稍微變暗 ──
 * 一樣用 View Transitions（動的是快照）。升起的過程中相機的原生畫面還沒挖空露出來（見 transitionDone），
 * 觀景窗是黑的；升到定位、過場結束才露出鏡頭畫面 —— 停好之後跟直接打開相機完全一樣。 */
export const viewTransitionsSupported = () => {
  const doc = document as Document & { startViewTransition?: unknown };
  return !!doc.startViewTransition && !document.hidden && !reduceMotion();
};
export function slideUp(update: () => void): Promise<void> {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void>; ready: Promise<void> } };
  if (!doc.startViewTransition || document.hidden || reduceMotion()) { update(); return Promise.resolve(); }
  const root = document.documentElement;
  root.dataset.vt = 'up';
  let ran = false;
  const t = doc.startViewTransition(() => { ran = true; flushSync(update); });
  void t.ready.catch(() => {}); // 準備期間切到背景，WebKit 會跳過過場並拒絕 ready。
  const done = t.finished.catch(() => {}).finally(() => {
    if (!ran) update();
    if (running === done) { delete root.dataset.vt; running = null; }
  });
  running = done;
  return done;
}
/** 現在的換頁過場播完（沒有過場就立刻） */
export const transitionDone = (): Promise<void> => running ?? Promise.resolve();

/* ── 從成品頁「繼續編輯」回去（12/8）：不拍快照 ──────────────────────
 * 快照只拍得到網頁、拍不到底下的原生照片層，而且拍的那一刻編輯畫面還沒重畫 → 滑回來時照片是空的（實機：拼圖 0.45 秒時照片全消失）。
 * 頂尖 App 的做法：編輯畫面一直在底下。先讓它恢復並畫好（prepare），等兩格＋一點時間給原生層畫，
 * 成品頁本身往右滑走，露出的就是真的編輯畫面；滑完再把成品頁拿掉（done）。 */
export async function revealUnder(overlay: HTMLElement | null, prepare: () => void, done: () => void, settleMs = 300): Promise<void> {
  flushSync(prepare);
  await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  /* 12/15 使用者：按「繼續編輯」好像延遲一下 —— 以前一律再等 300ms 才開始滑。改成：底下的原生照片層回報畫到最新一版就馬上滑，
     300ms 只當最長等待（沒有原生層的網頁版只等 2 格＋一點點） */
  { const st = (globalThis as { __abaiLayerState?: { gen: number; drawn: number; sent: number } }).__abaiLayerState;
    const t0 = performance.now(), want = st ? st.gen : 0;
    if (!st || !st.sent) await new Promise<void>(r => setTimeout(r, Math.min(settleMs, 60)));
    else while (performance.now() - t0 < settleMs && st.drawn < want) await new Promise<void>(r => requestAnimationFrame(() => r())); }
  (globalThis as { __abaiRevealAt?: number }).__abaiRevealAt = performance.now();   // 專業測試：按下到開始滑多久
  if (overlay && !reduceMotion() && overlay.animate) {
    try {
      await overlay.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(100%)' }],
        { duration: 340, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' }).finished;
    } catch { /* 動畫被打斷就直接換 */ }
  }
  done();
}

/** 通用版（各工具的「繼續編輯」直接換掉 slideBack）：把成品頁（[data-export-screen]）複製一份蓋在原位，
 *  update 照原本的方式關掉成品頁、編輯畫面在底下恢復；畫好後讓複製的那份往右滑走再拿掉。 */
export function revealBack(update: () => void, settleMs = 300): Promise<void> {
  const real = document.querySelector('[data-export-screen]') as HTMLElement | null;
  if (!real || !real.parentElement) return slideBack(update);
  const r = real.getBoundingClientRect(), host = real.parentElement, hr = host.getBoundingClientRect();
  const ghost = real.cloneNode(true) as HTMLElement;
  ghost.removeAttribute('data-export-screen'); ghost.setAttribute('aria-hidden', 'true'); ghost.inert = true; ghost.style.pointerEvents = 'none';
  /* 跟原本同一個位置、同一層（原本若是 absolute inset-0 就照樣；保險起見直接釘住量到的範圍） */
  Object.assign(ghost.style, { position: 'absolute', left: `${r.left - hr.left}px`, top: `${r.top - hr.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0' });
  ghost.querySelectorAll('video').forEach(v => { try { (v as HTMLVideoElement).muted = true; } catch { /* 無 */ } });
  /* App 裡下方按鈕是原生的，網頁那組藏著（visibility）→ 滑走的這份要看得到 */
  ghost.querySelectorAll<HTMLElement>('[data-export-actions] button').forEach(b => { b.style.visibility = ''; });
  host.appendChild(ghost);
  /* 12/26 真螢幕逐格抓到：藝術、人像、點陣按「繼續編輯」時照片先變空白、黑黑一頁才滑走。
     複製出來的 <img> 要重新載入，而成品的網址在關掉成品頁的同一刻就收掉了。
     → 滑走的這份用「原本那張已經解好的照片」，複製的那張換回原位（原本那頁馬上就會拿掉） */
  const copies = [...ghost.querySelectorAll('img')], moved: HTMLImageElement[] = [];
  [...real.querySelectorAll('img')].forEach((img, i) => {
    const copy = copies[i];
    if (!copy || !img.complete || !img.naturalWidth) return;
    const spot = document.createComment('');
    img.replaceWith(spot); copy.replaceWith(img); spot.replaceWith(copy);
    moved.push(img);
  });
  const drop = () => { ghost.remove(); moved.forEach(img => { if (!img.isConnected) img.removeAttribute('src'); }); };   // 滑完就把解好的像素放掉（跟 dropImgOnUnmount 一樣）
  // cloneNode keeps the strip markup, not the page the user scrolled to.
  const strips = [...real.querySelectorAll<HTMLElement>('.snap-x')];
  ghost.querySelectorAll<HTMLElement>('.snap-x').forEach((copy, i) => {
    const original = strips[i];
    if (!original) return;
    copy.style.scrollBehavior = 'auto';
    copy.style.scrollSnapType = 'none';
    copy.scrollLeft = original.scrollLeft;
    copy.scrollTop = original.scrollTop;
  });
  return revealUnder(ghost, update, drop, settleMs).catch(drop);
}

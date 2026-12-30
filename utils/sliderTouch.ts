/* ── 滑桿：拖得到、但不會搶走別人的點擊 ──────────────────────────────
 *
 * 滑桿看得到的只有一條 2px 的線加一顆 14px 的白點，手指按不準，所以外面那層
 * .slider-wrap 用 ::before 在滑桿上下各鋪了一塊 28px 的透明區 —— 手指不用剛好
 * 壓在白點上也拖得動。它是絕對定位、不佔版面，所以間距與對齊完全不變。
 *
 * 那一塊透明區會蓋住上下相鄰的按鈕，所以「按下去」不能一律算數：
 *   ‧ 按在看得見的那一條上   → 跟原生一樣：值直接跳到手指的位置
 *   ‧ 按在多出來的那一圈裡：
 *       手指橫向移動超過 4px → 當作拖曳
 *       放開時還沒移動       → 當作點擊，把這一下轉交給底下那個元素
 *   ‧ 滑桿區內使用 touch-action:none，避免瀏覽器把拖動改成頁面捲動。
 *     面板其他區域仍照常捲動。
 *
 * ── 為什麼整套手勢都自己接（滑桿掛了 pointer-events: none）─────────────
 * 試過兩種比較省事的做法，都不行：
 *   ① 把滑桿本人撐高、在它的 pointerdown 上 preventDefault ——
 *      Chromium 的 range 拖曳不是走「相容滑鼠事件」那條路，preventDefault
 *      擋不掉，值照樣跳到手指的位置。
 *   ② 只把透明區鋪在 ::before 上、滑桿維持原本高度 ——
 *      手指觸控有「觸控校正」（touch adjustment）：點在旁邊的空白處時，
 *      瀏覽器會自己往附近找一個「可以按的東西」，range 就是它最愛的那種，
 *      所以還是被滑桿接走（實測 elementFromPoint 指向 div，事件的 target
 *      卻是 input）。
 * 滑桿一旦 pointer-events: none 就完全不是觸控的候選人，事件一定落在透明區
 * 上，接下來要拖要點都由這裡說了算 —— 沒有任何原生行為要對抗。
 *
 * 值的算式跟瀏覽器一致：白點的中心在 [左緣 + 拇指寬/2, 右緣 - 拇指寬/2]
 * 之間走，所以從哪裡開始拖，拉到同一個 x 都會得到同一個值。拇指寬寫在 CSS
 * 的 --thumb-w 上，兩邊不可能各走各的。
 */

import {fineSliderValue} from './sliderPrecision';
import { holdKnob, releaseKnob, warmSliderKnob, watchBareSliders } from './sliderKnob';
import { haptic, noteRangeValue } from './haptics';
/** 看得見的那一條有多高（單邊）。這個範圍內按下去就直接跳值，跟原生一樣。 */
const CORE_HALF = 9;
/** 手指橫向移動超過這麼多就算「在拖滑桿」，不算「點一下」 */
const DRAG_SLOP = 4;
/** 直向要移動超過這麼多才算「在捲面板」。刻意比橫向大很多 ——
    拇指拖滑桿是弧線，起手常常先往下滑幾像素，那不是要捲頁面。 */
const SCROLL_SLOP = 14;
/** touchmove 一定要非被動，不然 preventDefault 沒有作用 */
const TM_OPT = { passive: false, capture: true } as AddEventListenerOptions;
/** 轉交點擊時最多往下找幾層（底下可能又是另一根滑桿的透明區） */
const FORWARD_DEPTH = 4;
/** 透明區比看得見的那一條往左右各多出多少（＝CSS 的 ::before left/right） */
const ZONE_X = 7;
/** 透明區的上下半高（＝CSS 的 ::before height 56px 的一半） */
const ZONE_Y = 28;

/* ── 兩根滑桿靠太近的時候，該算誰的？ ─────────────────────────────
 *
 * 撐大的透明區有 56px 高，但版面上滑桿與滑桿的間距不一定有這麼多 ——
 * 量過最擠的兩處：創意拼圖「圖案／參數」那一頁只有 55px（疊 1px），
 * 調色頁的色相與飽和度只差 38px（整整疊掉 19px）。
 *
 * 疊在一起的那一段，預設是「DOM 順序在後面的那一根」贏（它畫在上面），
 * 所以在色相下緣按下去其實拖到的是飽和度 —— 使用者的感覺就是
 * 「這兩根靠太近，會拖到隔壁那根」。
 *
 * 改成看距離：疊到的每一根都算一次「手指到那條軌道的距離」，最近的那根贏。
 * 等於把重疊的區域從中線切開，一人一半，兩根都拖得到，也不會互搶。
 */
const inZone = (r: DOMRect, x: number, y: number) => {
  const cy = r.top + r.height / 2;
  return x >= r.left - ZONE_X && x <= r.right + ZONE_X && y >= cy - ZONE_Y && y <= cy + ZONE_Y;
};

/** 手指到這條軌道（看得見的那個方框）有多遠 */
const distTo = (r: DOMRect, x: number, y: number) => {
  const dx = Math.max(r.left - x, 0, x - r.right);
  const dy = Math.max(r.top - y, 0, y - r.bottom);
  return Math.hypot(dx, dy);
};

/** 這一下按在好幾根滑桿的透明區裡時，挑離手指最近的那一根 */
const nearestWrap = (from: HTMLElement, x: number, y: number): HTMLElement => {
  let best = from;
  let bestD = distTo(from.getBoundingClientRect(), x, y);
  const all = document.querySelectorAll<HTMLElement>('.slider-wrap');
  for (let i = 0; i < all.length; i++) {
    const n = all[i];
    if (n === from) continue;
    const r = n.getBoundingClientRect();
    if (!r.width || !inZone(r, x, y)) continue;
    // 沒有滑桿、或滑桿是關著的，就不要把這一下搶過去
    const inp = n.querySelector('input[type=range]') as HTMLInputElement | null;
    if (!inp || inp.disabled) continue;
    const d = distTo(r, x, y);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best;
};

const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

/** 改值並通知 React（直接寫 .value 的話 React 收不到 onChange／onInput） */
const setValue = (el: HTMLInputElement, v: string) => {
  if (el.value === v || !valueSetter) return;
  noteRangeValue(el);   // 震動要知道改之前是多少（見 utils/haptics）
  valueSetter.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
};

/** 這根滑桿的拇指有多寬（CSS 的 --thumb-w） */
const thumbWidth = (el: HTMLInputElement) => {
  const v = parseFloat(getComputedStyle(el).getPropertyValue('--thumb-w'));
  return Number.isFinite(v) && v > 0 ? v : 14;
};

/** 手指在 clientX 的時候，這根滑桿應該是多少 */
const valueAt = (el: HTMLInputElement, clientX: number) => {
  const r = el.getBoundingClientRect();
  const t = thumbWidth(el);
  const travel = Math.max(1, r.width - t);
  const f = Math.min(1, Math.max(0, (clientX - (r.left + t / 2)) / travel));
  const min = el.min === '' ? 0 : parseFloat(el.min);
  const max = el.max === '' ? 100 : parseFloat(el.max);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return el.value;
  const raw = min + f * (max - min);
  const step = parseFloat(el.step);            // step="any" 或沒寫會是 NaN
  if (!Number.isFinite(step) || step <= 0) return String(raw);
  const snapped = min + Math.round((raw - min) / step) * step;
  // 0.1 + 0.2 那種浮點尾巴：照 step 的小數位數收乾淨
  const dec = (String(step).split('.')[1] || '').length;
  return String(Math.min(max, Math.max(min, +snapped.toFixed(dec))));
};

/** 把這一下點擊轉交給透明區底下的那個元素 */
const forwardTap = (wrap: HTMLElement, x: number, y: number) => {
  const hidden: HTMLElement[] = [];
  let cur: HTMLElement = wrap;
  let target: HTMLElement | null = null;
  for (let i = 0; i < FORWARD_DEPTH; i++) {
    hidden.push(cur);
    cur.style.pointerEvents = 'none';
    const under = document.elementFromPoint(x, y) as HTMLElement | null;
    if (!under) break;
    // 底下又是另一根滑桿的透明區的話，繼續往下找
    if (under.classList && under.classList.contains('slider-wrap')) { cur = under; continue; }
    target = under;
    break;
  }
  hidden.forEach(n => { n.style.pointerEvents = ''; });
  if (!target) return;
  target.dispatchEvent(new MouseEvent('click', {
    bubbles: true, cancelable: true, view: window, clientX: x, clientY: y,
  }));
};

/* ── 從滑桿區開始、其實是要上下捲面板的那一下 ─────────────────────────
 * touchstart 已經 preventDefault（見下面），瀏覽器自己不會捲。不然會判定成「在捲面板」
 * 之後就什麼都不做 —— 結果滑桿多的面板，手指剛好落在滑桿那 56px 高的透明區上就怎麼滑都不動。
 * 現在由這裡接手：找到最近一層可以直向捲動的容器，跟著手指捲，放手後照手指速度慣性滑一段。 */
const scrollParent = (from: Element | null): HTMLElement | null => {
  for (let n = from?.parentElement || null; n; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n;
  }
  const doc = document.scrollingElement as HTMLElement | null;
  return doc && doc.scrollHeight > doc.clientHeight + 1 ? doc : null;
};
const glide = (el: HTMLElement, v0: number) => {
  // v0：px/ms，正＝內容往上（scrollTop 變大）。每 16ms 衰減到 0.95 倍，跟 iOS 捲動的手感接近
  let v = v0, last = performance.now();
  const step = (t: number) => {
    const dt = Math.min(48, t - last); last = t;
    const before = el.scrollTop;
    el.scrollTop += v * dt;
    v *= Math.pow(0.95, dt / 16);
    if (Math.abs(v) > 0.02 && el.scrollTop !== before) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};

let installed = false;

/**
 * 現在有任何滑桿正在拖。會跟每一格滑桿搶資源的背景工作（例如重建快取的場景）要等它；
 * 拖動結束時 window 上會發出 SLIDER_RELEASE_EVENT
 */
let held = 0;
export const sliderHeld = () => held > 0;
/* 給 utils/photoInteractionIdle 用（那支不 import 這支）：手指按在滑桿上時，背景工作要等 */
(globalThis as any).__abaiSliderHeld = sliderHeld;
/* 專業測試用：模擬「手指按在滑桿上」。真的手指由下面 .slider-wrap 的 pointerdown 代理登記（held++），
   測試直接對 input 改值、不經過代理，沒有這個的話背景工作會在拖動中照跑，量到的卡頓跟真實使用不一樣。回傳放開的函式 */
(globalThis as any).__abaiSliderHoldForQA = () => {
  held++; let on = true;
  return () => { if (!on) return; on = false; held = Math.max(0, held - 1); if (!held) window.dispatchEvent?.(new Event(SLIDER_RELEASE_EVENT)); };
};
export const SLIDER_RELEASE_EVENT = 'abai-slider-release';
/** 在白點上連點兩下：送到那根 input 上。沒有 data-default 的滑桿（例如編輯頁）自己接這個事件去重置 */
export const SLIDER_DOUBLE_TAP_EVENT = 'abai-slider-doubletap';
/* 雙擊白點回到預設值。只算「按在白點上、沒有拖動」的兩下，間隔 320ms 內、同一根滑桿 */
let lastThumbTap: { el: HTMLInputElement; t: number } | null = null;
const resetOnDoubleTap = (el: HTMLInputElement, pointerId: number) => {
  const d = el.dataset.default;
  if (d !== undefined && d !== '') {
    // 跟拖滑桿一樣：先通知「開始」、改值、再通知「放開」，復原紀錄與重畫都照拖滑桿的流程走
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId }));
    setValue(el, d);
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId }));
    haptic('detentMajor');
  }
  el.dispatchEvent(new CustomEvent(SLIDER_DOUBLE_TAP_EVENT, { bubbles: true }));
};
export const installSliderTouch = () => {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  watchBareSliders(); void warmSliderKnob();

  /* 從滑桿上開始的觸控，一律不交給瀏覽器捲動頁面。
     只靠 touch-action:none 不夠：iOS 有時在手指斜著拖的前幾格就已經決定要
     捲動（創意拼圖拖無縫滑桿時整頁跟著上下滑就是這個）。在 touchstart 就
     preventDefault，瀏覽器從頭到尾都不會捲。這一下若其實是要點底下的按鈕，
     放開時照舊由 forwardTap 轉交點擊。 */
  document.addEventListener('touchstart', (t: TouchEvent) => {
    const hit = t.target as Element | null;
    if (t.touches.length === 1 && t.cancelable && hit?.closest?.('.slider-wrap')) t.preventDefault();
  }, { passive: false, capture: true });

  document.addEventListener('pointerdown', (e: PointerEvent) => {
    const hit = e.target as HTMLElement | null;
    if (!hit || !hit.classList || !hit.classList.contains('slider-wrap')) return;
    // 透明區跟隔壁那根疊到的話，交給離手指近的那一根（見上面 nearestWrap 的說明）
    const wrap = nearestWrap(hit, e.clientX, e.clientY);
    const el = wrap.querySelector('input[type=range]') as HTMLInputElement | null;
    if (!el || el.disabled) return;

    const r = el.getBoundingClientRect();
    const inCore = Math.abs(e.clientY - (r.top + r.height / 2)) <= CORE_HALF;
    const id = e.pointerId;
    const isTouch = e.pointerType === 'touch';
    const x0 = e.clientX, y0 = e.clientY;
    const min=Number(el.min||0),max=Number(el.max||100),step=Number(el.step||1);
    const start=Number(el.value),travel=Math.max(1,r.width-thumbWidth(el));
    const center=r.left+thumbWidth(el)/2+(start-min)/(max-min)*travel;
    const fine=el.dataset.fineDrag==='true'&&Math.abs(x0-center)<=Math.max(14,thumbWidth(el));

    // 白點周圍至少44px的觸控區立即取得手勢，但不跳值。
    // 其他透明區仍等待橫向拖動，避免遮住相鄰按鈕的點擊。
    const onThumb = Math.abs(x0-center)<=22 && Math.abs(y0-(r.top+r.height/2))<=22;
    let live = onThumb;   // 已經認定是在拖滑桿（認定之後就再也不會反悔）
    let dead = false;   // 已經認定使用者是在捲面板，這一下從頭到尾不關滑桿的事
    let done = false;
    let notifiedStart = false;
    // 判成「在捲面板」之後由這裡捲（見 scrollParent）
    let scroller: HTMLElement | null = null, scrollTop0 = 0;
    const samples: { y: number; t: number }[] = [];

    /* input 本體是 pointer-events:none，iPhone 上真正接到按下的是
       .slider-wrap。經典拼圖的「只重畫當前物件」模式原本等在 input
       的 pointerdown，因此手機上根本從未開啟，每一格還是重畫整個專案。
       當這支代理真正判定為橫向拖曳時，補送一個只用來通知
       React 的 pointerdown；放手時原本就會補送 pointerup。所有滑桿的
       當前手感與透明觸控區都不變。 */
    const notifyStart = (cx: number, cy: number) => {
      if (notifiedStart) return;
      notifiedStart = true;
      held++;
      holdKnob(el);   // 按著的樣子（見 utils/sliderKnob）
      el.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: id,
        pointerType: e.pointerType, clientX: cx, clientY: cy,
      }));
    };

    /** 跟 notifyStart 成對：有登記按下就一定要登記放手（點一下線、值直接跳過去的那種也要） */
    const notifyEnd = () => {
      if (!notifiedStart) return;
      notifiedStart = false;
      releaseKnob(el); held = Math.max(0, held - 1);
      if (!held) window.dispatchEvent?.(new Event(SLIDER_RELEASE_EVENT));
    };

    /** 手指移到 (cx, cy)：回傳 true 代表「這一下是滑桿的，別讓瀏覽器拿去捲」 */
    const advance = (cx: number, cy: number): boolean => {
      if (dead) return false;
      if (!live) {
        const dx = Math.abs(cx - x0), dy = Math.abs(cy - y0);
        /* 兩邊的門檻刻意不對稱，而且一旦認定就不再改：
           拇指拖滑桿本來就是弧線，起手常常先往下滑幾像素才轉成橫的
           —— 舊版看第一顆 move 就把它判成「在捲面板」並且鎖死，
           所以只要拖得不夠直就整段失效。現在橫向只要不是被直向輾壓
           （dx*2 >= dy）就算拖滑桿；要判成捲面板則得直向明顯大很多
           （超過 14px 而且是橫向的兩倍以上）。兩邊都還沒過門檻就繼續等，
           這段期間什麼都不做，所以不會誤動到任何東西。 */
        if (dx > (fine ? .5 : DRAG_SLOP) && dx * 2 >= dy) {
          live = true;
          notifyStart(cx, cy);
          /* 抓住這根指頭：接下來不管手指飄到哪一顆按鈕、哪一根滑桿上面，
             事件都只會送到這裡，別人不會亮起來、也不會被按到。 */
          try { wrap.setPointerCapture(id); } catch { /* 抓不到就算了，事件還是收得到 */ }
        } else if (dy > SCROLL_SLOP && dy > dx * 2) {
          dead = true;
          scroller = scrollParent(wrap);
          if (scroller) scrollTop0 = scroller.scrollTop;
          return false;
        } else return false;
      }
      setValue(el, fine ? String(fineSliderValue(start,cx-x0,min,max,step,travel,el.dataset.smoothRange==='true')) : valueAt(el, onThumb ? cx-x0+center : cx));
      return true;
    };

    const onMove = (m: PointerEvent) => {
      if (m.pointerId !== id) return;
      if (advance(m.clientX, m.clientY) && m.cancelable) m.preventDefault();
    };

    /* 觸控多接一條，而且是 passive:false —— 這是「拖到一半不會被瀏覽器搶走」
       的關鍵。搭配滑桿區的 touch-action:none，弧線拖曳不會變成頁面捲動。
       面板其他區域的捲動不受影響。 */
    const onTouchMove = (t: TouchEvent) => {
      if (t.touches.length !== 1) return;          // 兩指以上是縮放，不要碰
      const f = t.touches[0];
      if (advance(f.clientX, f.clientY) && t.cancelable) t.preventDefault();
      else if (dead && scroller) {
        // 從按下的那一點算：內容跟著手指走（判定前那十幾像素也補上，不會滑了才開始動）
        scroller.scrollTop = scrollTop0 - (f.clientY - y0);
        const now = performance.now();
        samples.push({ y: f.clientY, t: now });
        while (samples.length > 2 && now - samples[0].t > 80) samples.shift();
        if (t.cancelable) t.preventDefault();
      }
    };

    const end = (cancelled: boolean, cx: number, cy: number) => {
      if (done) return;
      done = true;
      notifyEnd();
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onPointerEnd, true);
      window.removeEventListener('pointercancel', onPointerEnd, true);
      window.removeEventListener('touchmove', onTouchMove, TM_OPT);
      window.removeEventListener('touchend', onTouchEnd, true);
      window.removeEventListener('touchcancel', onTouchEnd, true);
      try { wrap.releasePointerCapture(id); } catch { /* 同上 */ }
      // 手指明顯在直向滑、或整段被取消：這一下跟滑桿無關（直向滑的話照手指最後的速度慣性滑一段）
      if (dead && scroller && !cancelled && samples.length >= 2) {
        const a = samples[0], b = samples[samples.length - 1];
        const v = -(b.y - a.y) / Math.max(1, b.t - a.t);
        if (performance.now() - b.t < 100 && Math.abs(v) > 0.15) glide(scroller, v);
      }
      if (dead || (cancelled && !live)) return;
      // 白點上點一下（沒拖動）：記下來，0.32 秒內同一根再點一下就回到預設值
      if (onThumb && !cancelled && Math.hypot(cx - x0, cy - y0) < 8) {
        const now = performance.now();
        if (lastThumbTap && lastThumbTap.el === el && now - lastThumbTap.t < 320) {
          lastThumbTap = null;
          el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: id }));
          resetOnDoubleTap(el, id);
          return;
        }
        lastThumbTap = { el, t: now };
      } else lastThumbTap = null;
      // 沒拖過、又是按在看得見的那一條上：跟原生一樣，值跳到手指的位置
      if (!live && inCore) { live = true; notifyStart(cx, cy); if(!fine)setValue(el, valueAt(el, cx)); notifyEnd(); }
      if (live) {
        /* 有些滑桿是「手放開才算數」的（動畫頁放開後自動重播）——
           它們掛的是滑桿本人的 onPointerUp／onTouchEnd，補一顆給它們。 */
        el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: id }));
        return;
      }
      // 沒拖過、也不是按在那一條上 ＝ 使用者其實是想按底下那顆按鈕
      forwardTap(wrap, cx, cy);
    };

    function onPointerEnd(u: PointerEvent) {
      if (u.pointerId !== id) return;
      /* 已經在拖了卻收到 pointercancel（瀏覽器想插手）：不收工。
         touchmove／touchend 那條路還活著，讓它把這一段拖完。 */
      if (u.type === 'pointercancel' && live && isTouch) return;
      end(u.type === 'pointercancel', u.clientX, u.clientY);
    }
    function onTouchEnd(t: TouchEvent) {
      const f = t.changedTouches[0];
      end(t.type === 'touchcancel', f ? f.clientX : x0, f ? f.clientY : y0);
    }

    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onPointerEnd, true);
    window.addEventListener('pointercancel', onPointerEnd, true);
    if (isTouch) {
      window.addEventListener('touchmove', onTouchMove, TM_OPT);
      window.addEventListener('touchend', onTouchEnd, true);
      window.addEventListener('touchcancel', onTouchEnd, true);
    }
    if (onThumb) {
      notifyStart(x0,y0);
      try { wrap.setPointerCapture(id); } catch { /* Detached test surfaces have no capture. */ }
    }
  }, true);
};

import { screenCTM } from './screenCTM';
/* 12/21 第十八輪（使用者：選中框不是圖片的一部分，放大不能模糊；虛線框四個邊不能看起來不一樣粗）。
   所有選取框共用這一套：
   1. 線寬取整數個螢幕像素；沒旋轉的框再把四條邊推到整數像素（snapFrame）→ 四邊一定都是同樣幾個像素。
   2. 虛線依每一邊的長度整除 → 四個角都是同樣的 L 形，左右、上下對稱，不會有一邊多半段、一邊少半段。
   3. 框一律是畫面上的向量線，不畫進會被放大的畫布。 */
export const crispStroke = (cssPx: number, dpr = typeof window === 'undefined' ? 3 : window.devicePixelRatio || 1) =>
  Math.max(1, Math.round(cssPx * dpr)) / dpr;

export const axisAligned = (deg?: number) => { const r = Math.abs((deg || 0) % 90); return r < .01 || r > 89.99; };

const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
/** 整圈虛線（從左上角順時針，跟 SVG 的 <rect> 同方向）。w、h 是螢幕上的長度，u＝一個螢幕點等於幾個繪圖單位，round＝圓角（螢幕點） */
export const frameDash = (w: number, h: number, seg = 4, u = 1, round = 0): string => {
  if (!(w > 0) || !(h > 0)) return `${r4(seg * u)} ${r4(seg * u)}`;
  if (round > 0) {
    const R = Math.min(round, w / 2, h / 2), len = 2 * (w + h) - (8 - 2 * Math.PI) * R;
    const p = len / Math.max(1, Math.round(len / (seg * 2))) / 2;
    return `${r4(p * u)} ${r4(p * u)}`;
  }
  const out: number[] = [];
  let carry = 0;
  for (const side of [w, h, w, h]) {
    const n = Math.max(1, Math.round(side / (seg * 2))), p = side / n;
    out.push(carry + p / 4);
    for (let i = 1; i < n; i++) out.push(p / 2, p / 2);
    out.push(p / 2); carry = p / 4;
  }
  out.push(carry);
  return out.map(v => r4(v * u)).join(' ');
};

/** 線寬不跟著縮放的框（vectorEffect=non-scaling-stroke）要的屬性；w、h 是螢幕上的長度 */
export const frameLine = (w: number, h: number, o: { width?: number; rot?: number; dashed?: boolean } = {}) => ({
  strokeWidth: crispStroke(o.width ?? 1),
  strokeDasharray: o.dashed === false ? undefined : frameDash(w, h),
  'data-frame-snap': axisAligned(o.rot) ? 'on' : 'off',
  vectorEffect: 'non-scaling-stroke' as const,
});

/** 跨頁拼圖：預覽縮放的每一格都呼叫，框的線寬、虛線長度直接跟著目前倍率（不等鬆手 React 重畫） */
export const applyFrameZoom = (root: HTMLElement, k: number) => {
  root.querySelectorAll<SVGRectElement>('[data-frame-w]').forEach(el => {
    const w = +(el.dataset.frameW || 0) * k, h = +(el.dataset.frameH || 0) * k, r = +(el.dataset.frameR || 0) * k;
    el.setAttribute('stroke-dasharray', frameDash(w, h, 4, 1 / k, r));
  });
};

/* 為什麼不用 shape-rendering: crispEdges：Mac 本機 WebKit（跟 iPhone 同一個核心）實測，它是往外取整，
   同一個框會左邊 2 像素、右邊 3 像素。只有把線的中心推到整數像素，四邊才真的一樣（實測 14 種位置與倍率全部一致）。
   最多移半個螢幕像素，看不出位置變化。轉了角度的不處理（斜線本來就四邊同樣抗鋸齒） */
const snapNow = (el: SVGRectElement) => {
  const svg = el.ownerSVGElement; if (!svg || !el.isConnected) return;
  const st = el.style, clear = () => ['x', 'y', 'width', 'height'].forEach(k => st.removeProperty(k));
  clear(); svg.style.removeProperty('margin-left'); svg.style.removeProperty('margin-top');
  const m = el.getCTM(), q = svg.getBoundingClientRect(), css = parseFloat(getComputedStyle(svg).width), z = css > 0 ? q.width / css : 0;
  const hug = el.hasAttribute('data-frame-hug');
  if (hug && m && z > 0 && isFinite(z) && (m.a <= 0 || Math.abs(m.b) > 1e-5 || el.dataset.frameSnap === 'off')) {
    /* 轉了角度的照片：線往外推半條，內緣就是照片的邊 */
    const b = el.getBBox(), w = parseFloat(getComputedStyle(el).strokeWidth) || 1;
    st.setProperty('x', `${r4(b.x - w / 2)}px`); st.setProperty('y', `${r4(b.y - w / 2)}px`); st.setProperty('width', `${r4(b.width + w)}px`); st.setProperty('height', `${r4(b.height + w)}px`); return;
  }
  if (!m || !(z > 0) || !isFinite(z) || m.a <= 0 || Math.abs(m.b) > 1e-5 || el.dataset.frameSnap === 'off') return;
  const d = window.devicePixelRatio || 1, wide = Math.max(1, Math.round((parseFloat(getComputedStyle(el).strokeWidth) || 1) * (el.getAttribute('vector-effect') ? 1 : z) * d)), half = wide % 2 ? .5 : 0;
  const n = (v: number) => Math.round(v * d - half);
  // 瀏覽器畫 <svg> 前先把它的左上角取整 → 先把 <svg> 本身移到整數像素，再算線要落在哪
  const L = Math.round(q.left * d), T = Math.round(q.top * d);
  svg.style.marginLeft = `${r4((L - q.left * d) / d / z)}px`; svg.style.marginTop = `${r4((T - q.top * d) / d / z)}px`;
  const b = el.getBBox();
  /* 貼著照片的框（side −1＝左／上，1＝右／下）：內緣落在照片邊緣那個像素的裡側 —— 照片邊緣只佔半個像素時由框線蓋住，
     不會露出一條底色；最多蓋到照片不到一個螢幕像素。其他的框：線的中心落在最近的整數像素 */
  /* 上面把 <svg> 挪到整數像素了，照片沒有跟著挪 → 照片的邊要照挪之前的位置算（以前照挪之後的算，最多差半個像素，有的邊露縫、有的蓋到照片） */
  const at = (v: number, k: number, o: number, base: number, side: number, moved: number) => { const px = base + (k * v + o) * z * d + (hug ? moved : 0);
    const line = hug ? (side < 0 ? Math.ceil(px - .1) - wide / 2 : Math.floor(px + .1) + wide / 2) : n(px / d) + half;
    return ((line - base) / d / z - o) / k; };
  const mx = q.left * d - L, my = q.top * d - T, x0 = at(b.x, m.a, m.e, L, -1, mx), x1 = at(b.x + b.width, m.a, m.e, L, 1, mx), y0 = at(b.y, m.d, m.f, T, -1, my), y1 = at(b.y + b.height, m.d, m.f, T, 1, my);
  const px = (v: number) => `${Math.round(v * 1e5) / 1e5}px`;
  st.setProperty('x', px(x0)); st.setProperty('y', px(y0)); st.setProperty('width', px(Math.max(0, x1 - x0))); st.setProperty('height', px(Math.max(0, y1 - y0)));
};
const late = new Set<SVGRectElement>(); let lateTimer = 0;
/** 當作 ref 用，而且要寫成 ref={el => snapFrame(el)}：固定不變的函式 React 只在剛出現時呼叫一次，
    同一個框換了位置、大小會停在舊的地方。畫面有 90ms 的滑動過場，過場結束後再對一次 */
export const snapFrame = (el: SVGRectElement | null) => {
  if (!el) return;
  snapNow(el); late.add(el);
  window.clearTimeout(lateTimer); lateTimer = window.setTimeout(() => { late.forEach(snapNow); late.clear(); }, 180);
};
/** 縮放途中每一格都會呼叫。跨頁拼圖每個物件都有一個藏著的框（vis-off），那些不用算 */
export const snapFrames = (root: HTMLElement) => root.querySelectorAll<SVGRectElement>('[data-frame-snap]').forEach(el => { if (!el.closest('.vis-off')) snapFrame(el); });

/** 拼圖縮放的每一格：框那一層剛換成新的大小 → 虛線照新的長度重排、四邊重新對齊像素（不等放手） */
export const refitFrames = (root: HTMLElement) => root.querySelectorAll<SVGRectElement>('rect[data-frame-snap]').forEach(el => {
  const b = el.getBBox(), m = screenCTM(el);
  if (m && el.hasAttribute('stroke-dasharray')) el.setAttribute('stroke-dasharray', frameDash(b.width * Math.hypot(m.a, m.b), b.height * Math.hypot(m.c, m.d)));
  snapFrame(el);
});

/** 四邊擠壓的細長小長條（螢幕點）。物件很小時跟著變短，不會跟角落的圓點擠在一起 */
export const STRETCH_BAR = { long: 16, thick: 4 };
/** 控制點手指按得到的範圍（螢幕點，看得到的大小不變）。照修圖軟體常見的做法：約 40 點、往物件外面多一點，裡面留給「拖動整個物件」。
    裡面那一側最多吃掉物件的五分之一，物件再小中間都還拖得動；四邊的長度會讓開四個角，角與邊不互搶 */
const inside = (most: number, edge: number) => Math.max(5, Math.min(most, edge * .2));
export const cornerGrab = (w: number, h: number) => ({ out: 22, x: inside(16, w), y: inside(16, h) });
/** edge＝這一邊的長度，across＝往物件裡面那個方向的長度 */
export const sideGrab = (edge: number, across: number) => ({ out: 20, in: inside(14, across), long: Math.max(24, Math.min(72, edge * .6)) });
export const stretchBarLong = (edge: number) => Math.max(6, Math.min(STRETCH_BAR.long, edge * .4));

/** 動畫頁點選的虛線框：一邊有幾組「線 5＋空 4」（最後再補一段線）。實際長短由 SVG 的 pathLength 等比分配，永遠除得盡 */
export const flashDashes = (len: number) => Math.max(1, Math.round((len - 5) / 9));
/** 沒旋轉時把整個框對到整數像素：四邊一樣粗、一樣清楚 */
export const snapFlash = (svg: SVGSVGElement | null) => {
  if (!svg) return; const css = getComputedStyle(svg), w = parseFloat(css.width), h = parseFloat(css.height), q = svg.getBoundingClientRect(), z = w > 0 ? q.width / w : 0;
  if (!(z > 0) || Math.abs(q.height / z - h) > .5) return;   // 轉了角度：外框跟自己的大小對不起來，照原樣畫
  const d = window.devicePixelRatio || 1, wide = Math.max(1, Math.round((parseFloat(getComputedStyle(svg.firstElementChild ?? svg).strokeWidth) || 1) * z * d)), half = wide % 2 ? .5 : 0;
  const at = (v: number) => (Math.round(v * d - half) + half) / d, L = at(q.left), T = at(q.top), R = at(q.right), B = at(q.bottom);
  svg.style.marginLeft = `${(L - q.left) / z}px`; svg.style.marginTop = `${(T - q.top) / z}px`; svg.style.width = `${(R - L) / z}px`; svg.style.height = `${(B - T) / z}px`;
};

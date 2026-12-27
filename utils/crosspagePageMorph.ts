import { layoutBox } from './layoutLogic';
/* 切換比例、直式／橫式時的過渡。
   頁面外框、上面的每個物件、佈局都從「切換前看到的位置和大小」一路走到新的位置和大小：
   · 外框的寬、高各自平順變化（不是先跳到新比例再縮放）
   · 照片、文字、圖形、佈局全程等比例，不會被拉扁
   整段只改既有元素的尺寸和位移，不重跑 React、不建立整條頁面的點陣，頁數再多也不多吃記憶體。 */
export const PAGE_MORPH_MS = 320;
type Box = { w: number; h: number };
type LayoutLike = { id: string; ratio?: string; landscape?: boolean; t?: { x?: number; y?: number; scale?: number } };
/** 佈局看起來的樣子（螢幕點）：中心離頁面中心多遠、多寬 */
export type LayoutLook = { x: number; y: number; w: number };
export type PageMorph = {
  from: Box; k0: number; t0: number; fresh: boolean; anchor: number;
  looks: Map<string, LayoutLook>;
  /** 現在的進度與倍率（中途再切一次時從這裡接） */
  q: number; k: number;
};
/** 頁面從 a 變成 b 時物件要跟著縮放多少（切過去再切回來剛好還原） */
export const pageObjectScale = (a: Box, b: Box) => {
  const sx = b.w / a.w, sy = b.h / a.h, area = sx * sy;
  return Math.abs(Math.log(area)) < 1e-6 ? Math.sqrt(area) : area < 1 ? Math.min(sx, sy) : Math.max(sx, sy);
};
const mix = (a: number, b: number, q: number) => a + (b - a) * q;
export const layoutLook = (l: LayoutLike, page: Box, k: number): LayoutLook => ({
  x: (l.t?.x || 0) * k, y: (l.t?.y || 0) * k, w: layoutBox(l, page.w, page.h).w * (l.t?.scale ?? 1) * k });
/** 這一刻頁面框的大小（內容單位）：螢幕上的寬高照進度走，除以當下倍率 */
export const morphPageSize = (m: PageMorph, page: Box, kEnd: number, k: number, q: number): Box => ({
  w: mix(m.from.w, page.w * kEnd, q) / k, h: mix(m.from.h, page.h * kEnd, q) / k });
/** 佈局這一刻要補的位移與倍率（內容單位，相對它自己在新頁面裡的位置） */
export function layoutMorph(from: LayoutLook, l: LayoutLike, page: Box, size: Box, kEnd: number, k: number, q: number) {
  const to = layoutLook(l, page, kEnd), own = layoutLook(l, page, 1);
  return { f: own.w > 0 ? mix(from.w, to.w, q) / (own.w * k) : 1,
    x: (size.w - page.w) / 2 + mix(from.x, to.x, q) / k - own.x,
    y: (size.h - page.h) / 2 + mix(from.y, to.y, q) / k - own.y };
}
/* 直接改元素時記住 React 原本寫的 transform：React 中途又寫了新的就用新的當底，結束時原樣放回 */
const bases = new WeakMap<HTMLElement, { base: string; mine: string }>();
const pose = (el: HTMLElement, move: string) => {
  const old = bases.get(el), base = old && el.style.transform === old.mine ? old.base : el.style.transform;
  el.style.transform = `${move} ${base}`; bases.set(el, { base, mine: el.style.transform });
};
const unpose = (el: HTMLElement) => { const old = bases.get(el); if (!old) return; if (el.style.transform === old.mine) el.style.transform = old.base; bases.delete(el); };
const px = (v: number) => `${Math.round(v * 1e4) / 1e4}px`;
/** 把這一刻的樣子寫到畫面上 */
export function paintPageMorph(host: HTMLElement, m: PageMorph, layouts: Map<string, LayoutLike>, page: Box, size: Box, kEnd: number, k: number, q: number) {
  const pages = Array.from(host.querySelectorAll<HTMLElement>(':scope > [data-page-id]')), mx = size.w / page.w, my = size.h / page.h;
  const strip = px(size.w * pages.length), column = host.parentElement;
  host.style.width = strip; if (column) { column.style.width = strip; column.style.height = px(size.h); }
  for (const el of pages) {
    el.style.width = px(size.w); el.style.height = px(size.h);
    const tex = el.querySelector<SVGElement>(':scope > [data-pattern-vector]');
    if (tex) { tex.style.transformOrigin = '0 0'; tex.style.transform = `scale(${mx},${my})`; }
  }
  for (const el of host.querySelectorAll<HTMLElement>('[data-layout-content-wrapper]')) {
    const l = layouts.get(el.dataset.layoutId || ''), from = l && m.looks.get(l.id);
    if (!l || !from) continue;
    const { f, x, y } = layoutMorph(from, l, page, size, kEnd, k, q);
    /* 變形原點在佈局自己的中心，但它是用 translate 擺到頁面裡的：把縮放中心搬到它真正的中心 */
    const own = layoutBox(l, page.w, page.h), sc = l.t?.scale ?? 1;
    const left = (page.w - own.w * sc) / 2 + (l.t?.x || 0), top = (page.h - own.h * sc) / 2 + (l.t?.y || 0);
    pose(el, `translate(${px(x + (1 - f) * left)}, ${px(y + (1 - f) * top)}) scale(${f})`);
  }
  // 影片等不是畫在共用畫布上的物件：跟著頁面同比例移動中心
  for (const el of host.querySelectorAll<HTMLElement>(':scope > [data-floating-id]')) {
    const cx = el.offsetLeft + el.offsetWidth / 2, cy = el.offsetTop + el.offsetHeight / 2;
    pose(el, `translate(${px(cx * (mx - 1))}, ${px(cy * (my - 1))})`);
  }
}
export function clearPageMorph(host: HTMLElement, page: Box) {
  const pages = Array.from(host.querySelectorAll<HTMLElement>(':scope > [data-page-id]')), column = host.parentElement;
  host.style.width = '';
  if (column) { column.style.width = `${page.w * pages.length}px`; column.style.height = `${page.h}px`; }
  for (const el of pages) {
    el.style.width = `${page.w}px`; el.style.height = `${page.h}px`;
    const tex = el.querySelector<SVGElement>(':scope > [data-pattern-vector]'); if (tex) tex.style.transform = tex.style.transformOrigin = '';
  }
  host.querySelectorAll<HTMLElement>('[data-layout-content-wrapper], [data-floating-id]').forEach(unpose);
}
/* 佈局裡的照片：比例一變，間距和取樣大小要重算、貼圖有時要晚幾格才好。先把切換前看到的那張留著蓋在上面，
   等新的真的畫好才淡出 —— 不會黑一下，間距也不會突然變寬變窄。只留看得到的佈局，最多就是一個螢幕大小。 */
export function captureLayoutGhosts(host: HTMLElement, view: DOMRect): Map<string, HTMLCanvasElement> {
  const ghosts = new Map<string, HTMLCanvasElement>(), dpr = Math.min(3, window.devicePixelRatio || 1);
  for (const el of host.querySelectorAll<HTMLElement>('[data-layout-content-wrapper]')) {
    const r = el.getBoundingClientRect(), old = el.querySelector<HTMLCanvasElement>('canvas[data-layout-ghost]');
    if (r.right < view.left || r.left > view.right || r.width < 2 || r.height < 2 || /rotate/.test(el.style.transform)) continue;
    const layers = old && getComputedStyle(old).opacity === '1' ? [old]
      : Array.from(el.querySelectorAll<HTMLCanvasElement>('[data-layout-photo-clip] canvas')).filter(c => c.width > 1 && getComputedStyle(c).visibility !== 'hidden' && getComputedStyle(c).display !== 'none');
    if (!layers.length) continue;
    const fit = Math.min(dpr, Math.sqrt(3e6 / (r.width * r.height)));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(r.width * fit)); c.height = Math.max(1, Math.round(r.height * fit));
    const g = c.getContext('2d'); if (!g) continue;
    const sx = c.width / r.width, sy = c.height / r.height;
    try { for (const s of layers) { const b = s.getBoundingClientRect(); g.drawImage(s, (b.left - r.left) * sx, (b.top - r.top) * sy, b.width * sx, b.height * sy); } } catch { continue; }
    ghosts.set(el.dataset.layoutId || '', c);
  }
  return ghosts;
}
const dropGhost = (c: HTMLCanvasElement) => { c.remove(); c.width = c.height = 1; };
export function mountLayoutGhosts(host: HTMLElement, ghosts: Map<string, HTMLCanvasElement>) {
  host.querySelectorAll<HTMLCanvasElement>('canvas[data-layout-ghost]').forEach(dropGhost);
  for (const el of host.querySelectorAll<HTMLElement>('[data-layout-content-wrapper]')) {
    const ghost = ghosts.get(el.dataset.layoutId || ''), into = el.querySelector<HTMLElement>('[data-layout-motion]');
    if (!ghost || !into) continue;
    ghosts.delete(el.dataset.layoutId || '');
    ghost.dataset.layoutGhost = ''; ghost.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:1;max-width:none';
    into.appendChild(ghost);
    /* 舊畫面還完整蓋著時，底下新的先不顯示（不然會從間距、圓角的縫裡露出來變成兩層）；
       換的時候新的先在底下淡入、舊的再從上面淡出，照片全程都是實的，不會透出底色 */
    const fresh = el.querySelector<HTMLElement>('[data-layout-photo-clip]');
    const cover = fresh?.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: 'forwards' });
    const born = performance.now(), end = (...a: (Animation | undefined)[]) => { cover?.cancel(); a.forEach(x => x?.cancel()); dropGhost(ghost); };
    const wait = () => {
      if (!ghost.isConnected) { end(); return; }
      const age = performance.now() - born;
      if ((fresh?.dataset.photosReady === 'false' && age < 1500) || age < 60) { requestAnimationFrame(wait); return; }
      const rise = fresh?.animate([{ opacity: 0 }, { opacity: 1, offset: .5 }, { opacity: 1 }], { duration: 220, fill: 'forwards' });
      const fade = ghost.animate([{ opacity: 1 }, { opacity: 1, offset: .5 }, { opacity: 0 }], { duration: 220, fill: 'forwards' });
      let done = false; fade.onfinish = fade.oncancel = () => { if (done) return; done = true; end(rise); };
    };
    requestAnimationFrame(wait);
  }
  ghosts.forEach(dropGhost);
}

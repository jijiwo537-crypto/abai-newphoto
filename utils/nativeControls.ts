/* 介面控制項交給原生畫：從網頁上那一排真正的按鈕、滑桿讀出形狀、顏色、位置，原生（ABAIControlArt.swift）照著畫。
   只讀不改。讀不懂的東西（漸層、圖片、文字）回傳 null，呼叫端就照舊用網頁那一份。 */
export type ControlSpec = { ox: number; oy: number; w: number; h: number; bg: number[] | null; on: number[]; off: number[]; lines: any[]; icons: any[]; sliders: any[] };
const rgba = (s: string): number[] | null => { const v = s.match(/[\d.]+/g)?.map(Number); return v && v.length >= 3 && (v[3] ?? 1) > 0 ? [v[0], v[1], v[2], v[3] ?? 1] : null; };
const n = (el: Element, k: string) => Number(el.getAttribute(k) || 0);
const shapeOf = (el: Element): any | null => {
  const k = el.tagName.toLowerCase(), f = getComputedStyle(el).fill, fill = f !== 'none' && !!rgba(f);
  if (el.getAttribute('transform')) return null;
  if (k === 'path') return { k, d: el.getAttribute('d'), fill };
  if (k === 'line') return { k, x1: n(el, 'x1'), y1: n(el, 'y1'), x2: n(el, 'x2'), y2: n(el, 'y2'), fill: false };
  if (k === 'rect') return { k, x: n(el, 'x'), y: n(el, 'y'), width: n(el, 'width'), height: n(el, 'height'), rx: Math.max(n(el, 'rx'), n(el, 'ry')), fill };
  if (k === 'circle') return { k, cx: n(el, 'cx'), cy: n(el, 'cy'), r: n(el, 'r'), fill };
  if (k === 'polyline' || k === 'polygon') return { k, points: (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number), fill };
  return null;
};
/** 讀一排控制項。root 裡只能有：純色底、上下框線、SVG 圖示、一般滑桿（premium-slider） */
export function readControls(root: HTMLElement): ControlSpec | null {
  const R = root.getBoundingClientRect(); if (R.width < 1 || R.height < 1) return null;
  const rel = (r: DOMRect) => ({ x: r.left - R.left, y: r.top - R.top, w: r.width, h: r.height });
  let bg: number[] | null = null;
  for (let e: Element | null = root; e && !bg; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage !== 'none') return null; bg = rgba(s.backgroundColor); }
  const cs = getComputedStyle(root), lines: any[] = [], icons: any[] = [], sliders: any[] = [];
  const bt = parseFloat(cs.borderTopWidth), bb = parseFloat(cs.borderBottomWidth);
  if (bt) lines.push({ x: 0, y: 0, w: R.width, h: bt, color: rgba(cs.borderTopColor) });
  if (bb) lines.push({ x: 0, y: R.height - bb, w: R.width, h: bb, color: rgba(cs.borderBottomColor) });
  for (const svg of Array.from(root.querySelectorAll('svg'))) {
    const vb = svg.viewBox.baseVal, s = getComputedStyle(svg), shapes = Array.from(svg.children).map(shapeOf);
    if (shapes.some(x => !x) || !vb || vb.x || vb.y || Math.abs(vb.width - vb.height) > .01 || s.strokeLinecap !== 'round') return null;
    icons.push({ id: (svg.closest('[data-creative-tab]') as HTMLElement | null)?.dataset.creativeTab ?? '', ...rel(svg.getBoundingClientRect()), vb: vb.width, sw: parseFloat(s.strokeWidth), color: rgba(s.stroke), shapes });
  }
  for (const i of Array.from(root.querySelectorAll<HTMLInputElement>('input[type="range"]'))) {
    if (!i.classList.contains('premium-slider')) return null;
    const lo = Number(i.min || 0), hi = Number(i.max || 100);
    sliders.push({ ...rel(i.getBoundingClientRect()), t: hi > lo ? (Number(i.value) - lo) / (hi - lo) : 0, thumb: 14, track: 2, trackColor: [51, 51, 51, 1], thumbColor: [255, 255, 255, 1] });
  }
  return { ox: R.left, oy: R.top, w: R.width, h: R.height, bg, on: [255, 255, 255, 1], off: [85, 85, 85, 1], lines, icons, sliders };
}

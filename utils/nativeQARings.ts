/** 選中框直接看螢幕像素（使用者 1/2：「不要用猜的，用看的」）。
 *  以前只量網頁座標：座標都對，框卻被捲動列的邊界切掉一截，測試照樣過。
 *  這裡把每一個白框從螢幕上截下來，量四邊各有多粗、四個圓角是不是一樣，再存一張圖可以放大看 */
import { keepShot } from './nativeQAOver';
import { nativePlugin } from './nativeBridge';

type Say = (good: boolean, t: string) => void;
const white = (c: string) => { const m = c.match(/[\d.]+/g)?.map(Number); return !!m && m[0] > 235 && m[1] > 235 && m[2] > 235 && (m[3] ?? 1) > .9; };
const seen = (e: Element) => { const r = e.getBoundingClientRect(); if (r.width < 14 || r.height < 14) return false; for (let n: Element | null = e; n; n = n.parentElement) { const s = getComputedStyle(n); if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) < .95) return false; } return true; };
export type Ring = { el: HTMLElement; out: number; radius: number };
/** 畫面上所有「白色選中框」：邊框、疊上去的細框、卡片外面那圈、比例按鈕 */
export function findRings(): Ring[] {
  const list: Ring[] = [];
  for (const el of document.querySelectorAll<HTMLElement>('button, [role="button"], [data-sel-ring], label, span, div')) {
    if (el.closest('[data-qa-panel], [data-layout-icon], svg')) continue;   // 版位小圖示是圖，不是框
    const s = getComputedStyle(el), chip = el.querySelector(':scope > [data-chip-shape="on"]'), wide = el.dataset.selRing === 'wide';
    const edge = (['Top', 'Right', 'Bottom', 'Left'] as const).every(k => parseFloat((s as any)[`border${k}Width`]) >= .9 && (s as any)[`border${k}Style`] === 'solid' && white((s as any)[`border${k}Color`]));
    const filled = white(s.backgroundColor);
    if (wide) { const host = el.parentElement?.parentElement; if (host && seen(host)) list.push({ el: host, out: 1.5, radius: 7 }); continue; }
    if (!(chip || edge) || filled || !seen(el)) continue;
    const r = el.getBoundingClientRect(); list.push({ el, out: 0, radius: Math.min(chip ? 99 : parseFloat(s.borderTopLeftRadius) || 0, r.width / 2, r.height / 2) });
  }
  /* 圓形色塊外面那一圈（SVG 畫的） */
  for (const el of document.querySelectorAll<HTMLElement>('.beauty-swatch-outline')) if (seen(el)) list.push({ el, out: 0, radius: el.getBoundingClientRect().width / 2 });
  return list;
}
const sleep = (ms: number) => new Promise<void>(d => setTimeout(d, ms));
/** 量一個框：四邊中段、四個角各有幾個螢幕像素粗 */
export async function measureRing(ring: Ring): Promise<{ sides: number[]; corners: number[] } | null> {
  const qa = await nativePlugin<any>('ABAIQA').catch(() => null); if (!qa?.screenGrab) return null;
  ring.el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); await sleep(120);
  const r = ring.el.getBoundingClientRect(), M = 6, L = Math.floor(r.left - M), T = Math.floor(r.top - M), W = Math.ceil(r.width + M * 2 + 1), H = Math.ceil(r.height + M * 2 + 1);
  if (L < 0 || T < 0 || L + W > innerWidth || T + H > innerHeight) return null;
  const o = await qa.screenGrab({ key: 'ring', x: L, y: T, w: W, h: H, pixels: true, hd: true }), raw = atob(o.px), d = o.w / W;
  const lum = (x: number, y: number) => { const X = Math.max(0, Math.min(o.w - 1, x)), Y = Math.max(0, Math.min(o.h - 1, y)), x0 = Math.floor(X), y0 = Math.floor(Y), x1 = Math.min(o.w - 1, x0 + 1), y1 = Math.min(o.h - 1, y0 + 1), at = (a: number, b: number) => { const i = (b * o.w + a) * 4; return Math.min(raw.charCodeAt(i), raw.charCodeAt(i + 1), raw.charCodeAt(i + 2)); }; return (at(x0, y0) * (1 - X + x0) + at(x1, y0) * (X - x0)) * (1 - Y + y0) + (at(x0, y1) * (1 - X + x0) + at(x1, y1) * (X - x0)) * (Y - y0); };
  const l = (r.left - ring.out - L) * d, t = (r.top - ring.out - T) * d, w = (r.width + ring.out * 2) * d, h = (r.height + ring.out * 2) * d, rad = (ring.radius + ring.out) * d, step = .25;
  /* 從框外往內走，把亮的那一段加起來＝線有幾個像素粗（半透明的算一部分） */
  const walk = (x: number, y: number, dx: number, dy: number) => { let sum = 0; for (let s = -3 * d; s <= 3.4 * d; s += step) { const v = lum(x + dx * s - .5, y + dy * s - .5); if (v > (ring.out ? 190 : 45)) sum += ring.out ? step : Math.min(1, (v - 22) / 233) * step;   /* 卡片框貼著照片：只數純白，照片的亮度不算 */ } return sum; };
  const mid = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1], along = (f: (q: number) => number) => mid([.38, .42, .46, .5, .54, .58, .62].map(f)), c = Math.SQRT1_2;
  return { sides: [along(q => walk(l + w * q, t, 0, 1)), along(q => walk(l + w, t + h * q, -1, 0)), along(q => walk(l + w * q, t + h, 0, -1)), along(q => walk(l, t + h * q, 1, 0))],
    corners: [[l + rad, t + rad, -c, -c], [l + w - rad, t + rad, c, -c], [l + w - rad, t + h - rad, c, c], [l + rad, t + h - rad, -c, c]].map(([x, y, ux, uy]) => walk(x + ux * rad, y + uy * rad, -ux, -uy)) };
}
const labelOf = (e: HTMLElement) => (e.getAttribute('aria-label') || e.parentElement?.getAttribute('title') || e.textContent || e.dataset.chip || String((e as any).className?.baseVal ?? e.className) || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 14);
/** 看現在這一頁全部的白框；name 也是存圖的名字 */
export async function ringPage(say: Say, note: (t: string) => void, name: string, key: string, most = 10) {
  document.getAnimations().forEach(a => { try { if ((a.effect?.getComputedTiming().iterations ?? 1) !== Infinity) a.finish(); } catch { /* 停不了的就算了 */ } }); await sleep(80);
  const all = findRings(), rings = all.slice(0, most); if (!rings.length) { note(`（${name}：沒有白框）`); return 0; }
  let n = 0;
  for (const ring of rings) {
    const m = await measureRing(ring); if (!m) continue; n++;
    const lo = Math.min(...m.sides), hi = Math.max(...m.sides), cl = Math.min(...m.corners), ch = Math.max(...m.corners), good = lo > .9 && hi - lo < .45 && ch - cl < .6 && cl > lo * .72;
    say(good, `${name}「${labelOf(ring.el)}」：上右下左 ${m.sides.map(v => v.toFixed(1)).join('／')}、四角 ${m.corners.map(v => v.toFixed(1)).join('／')} 像素`);
    if (n <= 3 || !good) { const r = ring.el.getBoundingClientRect(); await keepShot(`ring-${key}-${n}`, { left: Math.max(0, r.left - 10), top: Math.max(0, r.top - 10), width: r.width + 20, height: r.height + 20 }); }
  }
  return n;
}

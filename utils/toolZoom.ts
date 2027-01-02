/* 美顏、仿色縮放時，照片由原生每秒 120 格畫（見 ios/App/App/ABAIToolZoom.swift）。
   網頁自己照樣縮放（ZoomDriver），這裡只負責：停著時把畫布複製給原生、開始動時露出原生那張、停好換回來。
   原生任何一步沒成功就什麼都不做，跟以前一樣由網頁畫。 */
import { nativePlugin } from './nativeBridge';
import { isNative } from './isNative';
import { punchThrough } from './nativePreview';
import type { Cam } from './photoZoom';

export interface ToolZoomHost {
  /** 只認兩指（單指是畫筆） */
  two: boolean; max: number;
  stage: () => HTMLElement | null; layer: () => HTMLElement | null; canvas: () => HTMLCanvasElement | null;
  /** 照片上沒有別的東西跟著照片一起動（修補框…），這時候才能交給原生 */
  ok: () => boolean;
  /** 自己處理手指的按鈕（按在上面不算縮放） */
  blocks: string;
}
interface Link extends ToolZoomHost { cam: () => Cam; still: () => boolean; /** 等一下就好（照片還在飛進來） */ wait: () => boolean; land: (c: Cam) => void }

const raf = () => new Promise<void>(r => requestAnimationFrame(() => r()));
type Hear = (method: string, args: unknown[]) => void;
const seen = new WeakMap<HTMLCanvasElement, Set<Hear>>();
/** 這張畫布只要有人在上面畫就通知（不靠各處自己回報，才不會漏掉一處就拿舊照片出來） */
export function watchCanvas(cv: HTMLCanvasElement, hear: Hear): () => void {
  let l = seen.get(cv);
  if (!l) {
    l = new Set(); seen.set(cv, l); const tell = l, g = cv.getContext('2d') as any; if (!g) return () => {};
    for (const m of ['putImageData', 'drawImage', 'clearRect', 'fillRect', 'fill', 'stroke', 'reset']) { const f = g[m]; if (typeof f === 'function') g[m] = function (...a: unknown[]) { tell.forEach(t => t(m, a)); return f.apply(this, a); }; }
  }
  l.add(hear); return () => { l!.delete(hear); };
}

/* 編輯頁裡，人像和仿色兩個分頁一直都掛著，但原生那一層只有一份：現在是誰的（owner）、
   每一次備圖和每一次縮放的編號都不重複，一邊才不會用到另一邊的照片、也不會改到另一邊的倍率 */
let owner: ToolZoom | null = null, genN = 0, seqN = 0;
export const TOOL_ZOOM_SHOWN = 'abai-tool-zoom-shown';
const UNDER = 'data-abai-punch-under';
/** 編輯頁裡的人像／仿色是蓋在編輯頁上面的。露出原生那張時整條都變透明，編輯頁自己那張（沒放大的）照片會從後面露出來，
    看起來就是照片忽大忽小 → 露出原生的期間，把蓋在下面的東西一起藏起來（最底下那排分類列不在下面，照常） */
export function hideUnder(layer: HTMLElement): () => void {
  const host = layer.closest<HTMLElement>('[data-studio-host]'), out: HTMLElement[] = []; if (!host?.parentElement) return () => {};
  if (!document.getElementById('abai-punch-under')) { const st = document.createElement('style'); st.id = 'abai-punch-under'; st.textContent = `[${UNDER}]{opacity:0!important;transition:none!important;animation:none!important}`; document.head.appendChild(st); }
  const h = host.getBoundingClientRect(), z = (e: Element) => parseInt(getComputedStyle(e).zIndex) || 0, top = z(host);
  const visit = (e: HTMLElement) => {
    if (e.hasAttribute('data-studio-host') || e.hasAttribute('data-edit-bar') || z(e) > top) return;
    if (e.querySelector('[data-edit-bar]')) { for (const c of Array.from(e.children)) if (c instanceof HTMLElement) visit(c); return; }
    const r = e.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && r.bottom > h.top + .5 && r.top < h.bottom - .5) out.push(e);
  };
  for (const c of Array.from(host.parentElement.children)) if (c instanceof HTMLElement) visit(c);
  for (const e of out) e.setAttribute(UNDER, ''); return () => { for (const e of out) e.removeAttribute(UNDER); };
}

export class ToolZoom {
  private api: any = null; private subs: { remove(): void }[] = []; private dead = false; private on = false;
  private rev = 0; private sentRev = -1; private gen = -1; private ready = ''; private timer = 0; private arming = false;
  private cv: HTMLCanvasElement | null = null; private unwatch: (() => void) | null = null;
  private seq = -1; private live = false; private restore: (() => void) | null = null; private landed: Cam | null = null; private late = 0;
  /** 測試看的 */
  readonly stat = { arms: 0, sends: 0, why: '', punched: false };
  constructor(private o: Link) {}

  /** 開始用（這一頁打開）。第一次呼叫才去找原生 */
  get armed() { return !!this.ready; }
  start() { if (this.on || !isNative()) return; (globalThis as any).__abaiToolZoom = this; this.on = true; window.addEventListener(TOOL_ZOOM_SHOWN, this.shown); this.dead = false; void nativePlugin<any>('ABAIToolZoom').then(async p => {
    if (!p || this.dead) return; this.api = p;
    this.subs.push(await p.addListener('end', (d: any) => { if (d.seq !== this.seq || !this.live) return; this.landed = { k: d.k, tx: d.tx, ty: d.ty }; if (this.o.still()) this.finish(); }));
    this.subs.push(await p.addListener('lost', () => { this.ready = ''; this.sentRev = -1; }));
    if (this.dead) { this.subs.forEach(s => s.remove()); this.subs = []; return; } this.later();
  }); }
  /** 這一頁剛露出來：另一頁可能用過原生，重新備好 */
  private shown = () => { if (owner !== this || !this.ready) this.later(60); };
  /** 原生換別人用了 */
  private lose() { this.ready = ''; this.sentRev = -1; if (this.live) { this.live = false; this.unpunch(); } }
  private later(ms = 300) { clearTimeout(this.timer); if (this.dead || !this.api) return; this.timer = window.setTimeout(() => void this.arm(), ms); }
  /** 照片 1 倍時在哪、舞台在哪。變了就不能用舊的 */
  private place() {
    const s = this.o.stage()?.getBoundingClientRect(), cv = this.o.canvas(), r = cv?.getBoundingClientRect(), c = this.o.cam(); if (!s || !cv || !r || !(r.width > 1) || !(s.width > 1) || !cv.width) return null;
    const mx = s.left + s.width / 2, my = s.top + s.height / 2, q = (v: number) => Math.round(v * 1000) / 1000;
    const photo = [mx + (r.left - mx - c.tx) / c.k, my + (r.top - my - c.ty) / c.k, r.width / c.k, r.height / c.k].map(q), stage = [s.left, s.top, s.width, s.height].map(q);
    return { cv, stage, photo, key: [...stage, ...photo.map(v => Math.round(v * 4) / 4), cv.width, cv.height].join() };
  }
  private async arm() {
    if (this.arming || this.dead || !this.api) return; if (this.live || !this.o.still() || this.o.wait()) { this.later(); return; }
    const at = this.place(); if (!at || !this.o.ok() || getComputedStyle(at.cv).visibility === 'hidden' || at.cv.width * at.cv.height > 6e6) { this.ready = ''; return; }   // 看不到、不適用：下次碰到或畫布變了再試
    if (this.cv !== at.cv) { this.unwatch?.(); this.cv = at.cv; this.unwatch = watchCanvas(at.cv, () => { this.rev++; this.ready = ''; this.later(); }); this.rev++; }
    if (owner !== this) { owner?.lose(); owner = this; (globalThis as any).__abaiToolZoom = this; }
    const rev = this.rev; this.arming = true;
    try {
      const args: any = {};
      if (this.sentRev !== rev) {
        const { canvasRawOffMain } = await import('./nativeCollageLayer'), { blobToNativeFile } = await import('./nativeImage');
        const w = at.cv.width, h = at.cv.height, blob = await canvasRawOffMain(at.cv); if (rev !== this.rev || this.dead || owner !== this) return;
        args.path = await blobToNativeFile(blob, 'raw'); args.pw = w; args.ph = h; this.stat.sends++;
      }
      const c = this.o.cam(), st = this.o.stage()!, gen = this.gen = ++genN; let back = [0, 0, 0]; for (let n: Element | null = st; n; n = n.parentElement) { const m = getComputedStyle(n).backgroundColor.match(/[\d.]+/g)?.map(Number); if (m && (m[3] ?? 1) > .99) { back = m.slice(0, 3); break; } }
      const blocks = Array.from(st.querySelectorAll(this.o.blocks)).map(e => e.getBoundingClientRect()).filter(b => b.width > 0 && b.height > 0).map(b => [b.left, b.top, b.width, b.height]);
      const r = await this.api.arm({ ...args, gen, stage: at.stage, photo: at.photo, radius: parseFloat(getComputedStyle(at.cv).borderTopLeftRadius) || 0, back, two: this.o.two, max: this.o.max, blocks, cam: [c.k, c.tx, c.ty] });
      if (owner !== this) return;
      if (args.path) this.sentRev = r?.ok ? rev : -1; this.stat.arms++; this.stat.why = r?.ok ? '' : r?.why ?? '沒收下';
      if (r?.ok && rev === this.rev && !this.dead) this.ready = at.key;
    } catch (e: any) { this.stat.why = String(e?.message ?? e).slice(0, 80); } finally { this.arming = false; if (this.dead) this.release(); else if (!this.ready && rev !== this.rev) this.later(); }
  }
  /** 網頁自己定了新的位置（重設、換照片、手勢結束） */
  sync() { if (!this.api) return; const c = this.o.cam(); if (!this.live && owner === this) void this.api.sync({ cam: [c.k, c.tx, c.ty] }).catch(() => {}); if (this.place()?.key !== this.ready || !this.ready) this.later(); }
  /** 手指變了：之前收到的停靠位置作廢 */
  touched() { this.landed = null; clearTimeout(this.late); }
  /** 照片開始動 */
  begin() {
    if (!this.api || this.dead) return; const at = this.place();
    if (!this.ready || !at || at.key !== this.ready || !this.o.ok()) { this.stat.why = !this.ready ? '還沒備好' : '位置變了'; if (this.live) this.finish(); this.later(); return; }
    this.live = true; this.landed = null; const seq = this.seq = ++seqN, hide = at.cv;
    void this.api.begin({ gen: this.gen, seq }).then((r: any) => {
      if (seq !== this.seq || this.dead) return; if (!r?.ok) { this.stat.why = r?.why ?? ''; this.live = false; this.unpunch(); if (r?.why === '沒備好') this.lose(); this.later(); return; }
      if (!this.live || this.restore) return; const st = this.o.stage(); if (st) { const l = this.o.layer() ?? st, a = hideUnder(l), b = punchThrough(l, [hide]); this.restore = () => { b(); a(); }; this.stat.punched = true; }
    }).catch(() => { if (seq === this.seq) { this.live = false; this.unpunch(); } });
  }
  /** 網頁這邊停好了：等原生也停好才換回來（最多等 0.6 秒） */
  still() { if (!this.live) return; if (this.landed) this.finish(); else { clearTimeout(this.late); this.late = window.setTimeout(() => { if (this.live && this.o.still()) this.finish(); }, 600); } }
  private unpunch() { this.restore?.(); this.restore = null; this.stat.punched = false; }
  private finish() {
    clearTimeout(this.late); const seq = this.seq, c = this.landed; this.live = false; this.landed = null; if (c && this.o.still()) this.o.land(c); this.unpunch();
    void (async () => { for (let i = 0; i < 3; i++) await raf(); if (seq === this.seq && !this.live) { await this.api?.done({ seq }).catch(() => {}); if (!this.ready) this.later(); } })();
  }
  /** 不用了：原生還是自己的才收（別人正在用就不能動） */
  private release() { if (owner && owner !== this) return; owner = null; void this.api?.off?.()?.catch?.(() => {}); }
  stop() { this.dead = true; this.on = false; window.removeEventListener(TOOL_ZOOM_SHOWN, this.shown); clearTimeout(this.timer); clearTimeout(this.late); this.unpunch(); this.live = false; this.unwatch?.(); this.unwatch = null; this.cv = null; this.ready = ''; this.sentRev = -1; this.subs.forEach(s => s.remove()); this.subs = []; if (!this.arming) this.release(); }
}

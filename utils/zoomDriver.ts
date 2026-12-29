/* 人像、仿色頁的照片縮放：跟編輯頁同一套手感（utils/photoZoom.ts）。
   手指期間直接改那一層的位置，不讓整頁每格重畫；停好才寫回畫面狀態（commit）。 */
import { PhotoZoom, type Cam } from './photoZoom';
import { importHeroFlying, settleImportHero } from './importHero';
import { ToolZoom, type ToolZoomHost } from './toolZoom';

type P = { x: number; y: number };
export class ZoomDriver {
  readonly z = new PhotoZoom();
  private raf = 0; private last = 0; private on = false;
  /** 手指期間由原生 120 格畫（有給 native 才有） */
  readonly tool: ToolZoom | null;
  constructor(private o: { max: number; native?: Pick<ToolZoomHost, 'two' | 'canvas' | 'ok' | 'blocks'>; stage: () => HTMLElement | null; layer: () => HTMLElement | null; photo: () => Element | null; commit: (c: Cam) => void; paint?: (c: Cam) => void }) { this.z.max = o.max;
    this.tool = o.native ? new ToolZoom({ ...o.native, max: o.max, stage: o.stage, layer: o.layer, ok: o.native.ok, wait: importHeroFlying, cam: () => this.z.cam, still: () => !this.active && !this.raf, land: c => { this.z.set(c); this.paint(); this.o.commit(c); } }) : null; }
  /** 手指正按著照片（或照片還在走） */
  get active() { return this.on || this.z.busy; }
  private box() { const r = this.o.stage()?.getBoundingClientRect(); return r ?? null; }
  private local(p: P[]) { const r = this.box()!; return p.map(q => ({ x: q.x - r.left - r.width / 2, y: q.y - r.top - r.height / 2 })); }
  private measure() {
    const w = this.box(), r = this.o.photo()?.getBoundingClientRect(), c = this.z.cam; if (!w || !r || !(r.width > 0)) return;
    this.z.box = { w: w.width, h: w.height, pw: r.width / c.k, ph: r.height / c.k, ox: (r.left + r.width / 2 - w.left - w.width / 2 - c.tx) / c.k, oy: (r.top + r.height / 2 - w.top - w.height / 2 - c.ty) / c.k };
  }
  private paint() { const c = this.z.cam, l = this.o.layer(); if (l) { l.style.transition = 'none'; l.style.transform = `translate(${c.tx}px, ${c.ty}px) scale(${c.k})`; } this.o.paint?.(c); }
  private loop() {
    if (this.raf) return; this.last = 0; settleImportHero();   // 進場的替身還在就馬上交接：不會看到兩張照片
    const f = (now: number) => {
      this.raf = 0; const dt = this.last ? Math.min(.05, (now - this.last) / 1000) : 1 / 60; this.last = now;
      if (this.z.mode === 'settle') this.z.step(dt);
      this.paint();
      if (this.z.busy || this.on) this.raf = requestAnimationFrame(f); else { this.o.commit(this.z.cam); this.tool?.still(); this.tool?.sync(); }
    };
    this.raf = requestAnimationFrame(f); this.tool?.begin();
  }
  /** 按在照片上的手指有變（按下、放開）。只有一根、而且沒放大時什麼都不會動 */
  fingers(p: P[]) {
    if (!this.box() || p.length && !this.on && importHeroFlying()) return;   // 照片還在飛進來
    if (p.length && !this.on) this.measure();
    this.tool?.touched(); this.on = p.length > 0; this.z.fingers(this.local(p), performance.now() / 1000);
    if (this.z.busy) this.loop();
  }
  move(p: P[]) { if (!this.on) return; this.z.move(this.local(p), performance.now() / 1000); if (this.z.busy) this.loop(); }
  /** 直接跳到某個位置（跟編輯頁共用縮放、換照片）。會先修成合法的 */
  set(c: Cam) { this.stop(); this.z.set(c); this.measure(); this.z.set(this.z.legal(c)); this.paint(); this.o.commit(this.z.cam); this.tool?.sync(); }
  wheel(x: number, y: number, dy: number) {
    if (!this.box()) return; this.measure(); const [p] = this.local([{ x, y }]), c = this.z.cam, k = Math.max(1, Math.min(this.z.max, c.k * (dy < 0 ? 1.12 : 1 / 1.12)));
    this.z.set(this.z.legal({ k, tx: p.x - (p.x - c.tx) / c.k * k, ty: p.y - (p.y - c.ty) / c.k * k }, p)); this.paint(); this.o.commit(this.z.cam); this.tool?.sync();
  }
  stop() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; this.on = false; }
}

/* 編輯、人像、仿色三頁共用的照片縮放手感（跟 iPhone「照片」同一種）。
   原生 ios/App/App/ABAIPhotoZoom.swift 是同一套公式（tests/photo-zoom.test.mjs 用同一串手指逐格對過）：
   原生在畫照片時由原生接手指（120 格），網頁在畫照片時由這裡接，手感一樣。

   規則：
   ‧ 兩指：兩指中點底下的那一點跟著中點走，照片的邊當下就不會離開舞台（不等放手才補邊）；縮過頭、超過上限時有阻力。
   ‧ 放手就停（12/29 使用者：「為什麼鬆手了圖片還在繼續移動」）：沒有慣性；只有拉過頭的才很快彈回。
   ‧ 兩指先後離開：剩下那一根要真的拖動（超過 6 點）才會移動照片。
   ‧ 放大後單指拖：到邊有阻力。
   ‧ 連點兩下：放大到 2.5 倍（對準點的地方）／回到原本大小。
   座標一律以舞台正中央為原點。 */
export type Cam = { k: number; tx: number; ty: number };
/** 舞台寬高；照片 1 倍時的寬高、中心離舞台中心多遠 */
export type ZoomBox = { w: number; h: number; pw: number; ph: number; ox: number; oy: number };
export type Pt = { x: number; y: number };

export const ZOOM_OMEGA = 26, ZOOM_SLOP = 6, ZOOM_TAP_K = 2.5;
const LOW = .35, HIGH = .25, EDGE = .35;

export const zoomRubber = (raw: number, max: number) => raw < 1 ? 1 - (1 - raw) * LOW : raw > max ? max + (raw - max) * HIGH : raw;
export const zoomUnrubber = (k: number, max: number) => k < 1 ? 1 - (1 - k) / LOW : k > max ? max + (k - max) / HIGH : k;
/** 倍率 k 時，平移可以停在哪個範圍（照片比舞台小就只有一個位置：置中） */
export const zoomRange = (k: number, stage: number, photo: number, off: number): [number, number] => {
  const size = photo * k, free = (stage - size) / 2;
  if (free >= 0) { const c = Math.max(-free, Math.min(free, off)); return [c - k * off, c - k * off]; }
  return [free - k * off, -free - k * off];
};
const clamp = (v: number, [a, b]: [number, number]) => v < a ? a : v > b ? b : v;
const edge = (raw: number, [a, b]: [number, number]) => raw < a ? a + (raw - a) * EDGE : raw > b ? b + (raw - b) * EDGE : raw;
const unedge = (v: number, [a, b]: [number, number]) => v < a ? a + (v - a) / EDGE : v > b ? b + (v - b) / EDGE : v;

export class PhotoZoom {
  cam: Cam = { k: 1, tx: 0, ty: 0 };
  box: ZoomBox = { w: 1, h: 1, pw: 1, ph: 1, ox: 0, oy: 0 };
  max = 5;
  /** 連點兩下要不要放大（正在點照片放東西時不要） */
  taps = true;
  mode: 'idle' | 'pinch' | 'wait' | 'pan' | 'settle' = 'idle';
  /** ox、oy：開始時已經拉過頭多少（放手才彈回，途中不會跳） */
  private pin = { d0: 1, k0: 1, px: 0, py: 0, ox: 0, oy: 0 };
  private mid: Pt = { x: 0, y: 0 };
  private pan = { x: 0, y: 0, tx: 0, ty: 0 };
  private from: Cam = { k: 1, tx: 0, ty: 0 };
  private to: Cam = { k: 1, tx: 0, ty: 0 };
  private at = 0;
  private n = 0; private down = 0; private downAt: Pt = { x: 0, y: 0 }; private clean = false;
  private lastTap = -9; private lastTapAt: Pt = { x: 0, y: 0 };

  /** 手指或動畫正在動照片 */
  get busy() { return this.mode === 'pinch' || this.mode === 'pan' || this.mode === 'settle'; }
  get held() { return this.mode === 'pinch' || this.mode === 'pan' || this.mode === 'wait'; }
  private rx(k = this.cam.k) { return zoomRange(k, this.box.w, this.box.pw, this.box.ox); }
  private ry(k = this.cam.k) { return zoomRange(k, this.box.h, this.box.ph, this.box.oy); }

  /** 合法的停靠位置：以 p 為中心回到合法倍率，再把邊補回來 */
  legal(c: Cam, p: Pt = { x: 0, y: 0 }): Cam {
    const k = Math.max(1, Math.min(this.max, c.k));
    return { k, tx: clamp(p.x - (p.x - c.tx) / c.k * k, this.rx(k)), ty: clamp(p.y - (p.y - c.ty) / c.k * k, this.ry(k)) };
  }
  set(c: Cam) { this.cam = c; this.mode = 'idle'; }
  /** 滑順地走到 to */
  go(to: Cam) {
    const a = this.cam;
    if (Math.abs(a.k - to.k) < .0005 && Math.abs(a.tx - to.tx) < .1 && Math.abs(a.ty - to.ty) < .1) { this.cam = to; this.mode = 'idle'; return; }
    this.from = a; this.to = to; this.at = 0; this.mode = 'settle';
  }

  /** 手指數量變了（剛按下、放開、第二根來了）。t＝秒 */
  fingers(p: Pt[], t: number) {
    const was = this.n; this.n = p.length;
    if (p.length >= 2) {
      this.clean = false; if (this.mode === 'pinch' && was >= 2 && p.length > was) return;   // 第三根手指：不理它
      const c = this.cam, mx = (p[0].x + p[1].x) / 2, my = (p[0].y + p[1].y) / 2;
      this.pin = { d0: Math.max(1, Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)), k0: zoomUnrubber(c.k, this.max), px: (mx - c.tx) / c.k, py: (my - c.ty) / c.k, ox: c.tx - clamp(c.tx, this.rx()), oy: c.ty - clamp(c.ty, this.ry()) };
      this.mid = { x: mx, y: my }; this.mode = 'pinch'; return;
    }
    if (p.length === 1) {
      if (was === 0) { this.down = t; this.downAt = p[0]; this.clean = this.mode === 'idle'; }
      if (this.mode === 'pinch') { if (this.cam.k > 1.001 && this.cam.k <= this.max + 1e-9) this.grab(p[0]); else this.go(this.legal(this.cam, this.mid)); return; }
      /* 正在彈回的繼續彈 */
      if (this.mode !== 'settle' && this.cam.k > 1.001) this.grab(p[0]);
      return;
    }
    if (this.mode === 'pinch') { this.go(this.legal(this.cam, this.mid)); return; }
    if (this.mode === 'pan') { this.go(this.legal(this.cam)); return; }   // 放手就停；拉過邊的才彈回
    if (this.mode === 'wait') this.go(this.legal(this.cam));
    if (this.taps && was === 1 && this.clean && t - this.down < .28 && this.mode === 'idle') {
      const d = this.downAt, q = this.lastTapAt;
      if (t - this.lastTap < .35 && Math.hypot(d.x - q.x, d.y - q.y) < 40) { this.lastTap = -9; this.doubleTap(d); }
      else { this.lastTap = t; this.lastTapAt = d; }
    }
  }
  private doubleTap(p: Pt) {
    if (this.cam.k > 1.05) { this.go({ k: 1, tx: 0, ty: 0 }); return; }
    const c = this.cam, k = Math.min(this.max, ZOOM_TAP_K);
    this.go(this.legal({ k, tx: p.x - (p.x - c.tx) / c.k * k, ty: p.y - (p.y - c.ty) / c.k * k }, p));
  }
  private grab(p: Pt) {
    this.pan = { x: p.x, y: p.y, tx: unedge(this.cam.tx, this.rx()), ty: unedge(this.cam.ty, this.ry()) };
    this.mode = 'wait';
  }
  move(p: Pt[], _t: number) {
    if (this.clean && p[0] && Math.hypot(p[0].x - this.downAt.x, p[0].y - this.downAt.y) > ZOOM_SLOP) this.clean = false;
    if (this.mode === 'pinch' && p.length >= 2) {
      const k = zoomRubber(this.pin.k0 * Math.max(1, Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)) / this.pin.d0, this.max);
      const mx = (p[0].x + p[1].x) / 2, my = (p[0].y + p[1].y) / 2; this.mid = { x: mx, y: my };
      this.cam = { k, tx: clamp(mx - this.pin.px * k, this.rx(k)) + this.pin.ox, ty: clamp(my - this.pin.py * k, this.ry(k)) + this.pin.oy }; return;
    }
    if (!p[0]) return;
    if (this.mode === 'wait') {
      if (Math.hypot(p[0].x - this.pan.x, p[0].y - this.pan.y) <= ZOOM_SLOP) return;
      this.pan.x = p[0].x; this.pan.y = p[0].y; this.mode = 'pan';   // 從這裡開始算，不會跳那 6 點
    }
    if (this.mode === 'pan') {
      this.cam = { k: this.cam.k, tx: edge(this.pan.tx + p[0].x - this.pan.x, this.rx()), ty: edge(this.pan.ty + p[0].y - this.pan.y, this.ry()) };
    }
  }
  /** 手指離開後的動畫往前走 dt 秒；回傳還在不在動 */
  step(dt: number): boolean {
    if (this.mode === 'settle') {
      this.at += dt; const w = ZOOM_OMEGA * this.at, left = (1 + w) * Math.exp(-w), a = this.from, b = this.to;
      if (left < .001) { this.cam = b; this.mode = 'idle'; return false; }
      this.cam = { k: b.k + (a.k - b.k) * left, tx: b.tx + (a.tx - b.tx) * left, ty: b.ty + (a.ty - b.ty) * left }; return true;
    }
    return false;
  }
}

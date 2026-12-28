/* 跨頁拼圖：整排頁面交給原生縮放（對應 ios/App/App/ABAICrossStage.swift）。
   停手一下下就先把每一頁照原樣畫成圖交給原生放著；兩指一縮放，原生把整排當成同一個畫面、每秒 120 格直接移動。
   網頁在底下照舊跟著動，所以原生沒準備好、沒接到，畫面就跟以前一樣，不會更差。
   為什麼要這樣：WebKit 在 iOS 畫圖片時把每張的邊各自取整到螢幕像素、而且關掉邊緣平滑（GraphicsContextCG::drawNativeImage），
   文字、線條不會取整 → 縮放途中每張照片各自跳半格到一格。只有整排是同一個畫面才不會。 */
import { isNative } from './isNative';
import { nativePlugin } from './nativeBridge';
import { liftWindow } from './objectLift';

export type StageView = {
  ids: string[]; pw: number; ph: number;
  /** 看得到的那一塊（CSS 點） */
  l: number; t: number; w: number; h: number;
  k: number; anchorC: number; anchorPx: number; cy: number; plus: boolean; min: number; max: number;
  controls: Record<string, [page: number, dx: number, dy: number]>;
  /** 空佈局的虛線（粗細永遠一個點，所以由原生另外畫）：每段 x1 y1 x2 y2，再來是虛線一段多長（都是整排頁面的座標） */
  lines: number[][];
};
/** 選中的物件要交給原生自己移動、縮放、旋轉時需要的東西（單位：整排頁面的座標） */
export type LiftView = {
  id: string; key: string;
  config: { id: string; cw: number; ch: number; cx: number; cy: number; w: number; h: number; rot: number; kMin: number; kMax: number; ink: number[]; xs: number[]; ys: number[]; seamXs: number[]; midXs: number[]; midYs: number[]; slop: number; snap: boolean };
  /** 看得到的那一塊、整排頁面在它裡面的位置（CSS 點，對齊螢幕像素） */
  box: number[]; strip: number[]; k: number; wide: boolean; seams: number[]; seam: number; seamColor: string; back: string;
};
export type LiftEnd = { mode: 'drag' | 'pinch' | 'tap'; cx: number; cy: number; k: number; rot: number };
type LiftSent = { gen: number; id: string; key: string; place: string; prints: string };
export type StageHost = {
  /** 選中的物件；字串＝這時候不能交給原生的原因 */
  lift(): LiftView | string;
  part(own: string, side: 'below' | 'object' | 'above', x: number, y: number, w: number, h: number, density: number): HTMLCanvasElement | null;
  /** 原生真的開始動了 */
  lifted(pinch: boolean): void;
  /** 原生停好：寫進作品（要在回傳前畫好） */
  dropped(r: LiftEnd): void;
  /** 現在的樣子；null＝這時候不能交給原生（影片在播、動畫頁、排頁面…） */
  view(): StageView | null;
  capture(x: number, y: number, w: number, h: number, density: number): HTMLCanvasElement | null;
  busy(): boolean;
  /** 網頁自己的縮放（含回彈）已經停好 */
  still(): boolean;
  /** 原生停在 z：網頁對到同一個倍率 */
  settle(z: number): void;
};
/** 整頁的圖最多兩倍；再放大時正中央另外有一塊三倍的特寫（整頁都做三倍要兩倍多的記憶體，而且放那麼大時大部分在畫面外） */
export const STAGE_PAGE_ZOOM = 2;
/** 特寫的範圍（整排頁面的座標）：放到 STAGE_PAGE_ZOOM 倍以上時畫面看得到的那一塊，四周多留一點給拉過頭的彈性 */
export function stageClose(v: Pick<StageView, 'ids' | 'pw' | 'ph' | 'w' | 'h' | 't' | 'cy' | 'anchorC'>) {
  const pad = 6, hw = v.w / 2 / STAGE_PAGE_ZOOM + pad, up = (v.cy - v.t) / STAGE_PAGE_ZOOM + pad, down = (v.t + v.h - v.cy) / STAGE_PAGE_ZOOM + pad;
  const y = Math.max(0, v.ph / 2 - up), bottom = Math.min(v.ph, v.ph / 2 + down);
  /* 物件超出整排左右兩端的部分網頁會裁掉，特寫也不能畫到外面 */
  const x = Math.max(0, v.anchorC - hw), right = Math.min(v.ids.length * v.pw, v.anchorC + hw);
  return { x, y, w: Math.max(1, right - x), h: Math.max(1, bottom - y) };
}
/** 每一頁要多清楚：越旁邊的頁在畫面上越不可能放很大。以預覽正中央為準，跟縮放的錨點一樣 */
export function stagePages(v: Pick<StageView, 'ids' | 'pw' | 'w' | 'anchorC' | 'min' | 'max'>) {
  const out: { page: number; zoom: number }[] = [];
  v.ids.forEach((_, i) => {
    const far = Math.max(0, i * v.pw - v.anchorC, v.anchorC - (i + 1) * v.pw), seen = far > 0 ? v.w / 2 / far : Infinity;
    if (seen < v.min * .92) return;   // 縮到最小也看不到
    out.push({ page: i, zoom: Math.ceil(Math.max(1, Math.min(STAGE_PAGE_ZOOM, seen)) * 2) / 2 });
  });
  /* 靠兩端時內容會停在邊上、錨點不在正中央：看得到的範圍比上面算的寬，左右各多算一頁 */
  const first = out[0]?.page ?? 0, last = out[out.length - 1]?.page ?? 0;
  if (first > 0) out.unshift({ page: first - 1, zoom: 1 }); if (last < v.ids.length - 1) out.push({ page: last + 1, zoom: 1 });
  return out;
}
/** 顏色一律換成 #RRGGBB 再交給原生：原生讀不懂 rgb(…)，會變成白色（分割線曾經因此縮放時變白） */
export function stageHex(c: string) {
  const m = /rgba?\(\s*(\d+)\D+(\d+)\D+(\d+)/.exec(c); if (!m) return c;
  return '#' + [1, 2, 3].map(i => Math.min(255, Number(m[i])).toString(16).padStart(2, '0')).join('');
}
export function pixelHash(a: Uint8ClampedArray) {
  const v = new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2); let h = 2166136261;
  for (let i = 0; i < v.length; i++) h = Math.imul(h ^ v[i], 16777619);
  return (h >>> 0).toString(36);
}
type Sent = { print: string; density: number };
const raf = () => new Promise(r => requestAnimationFrame(r));

export class CrossStage {
  private api: any = null; private sent = new Map<string, Sent>(); private timer = 0; private again: number[] = [];
  private close = ''; private version = 0; private readyAt = -1; private working = false; private seq = 0; private subs: { remove(): void }[] = []; private live = true;
  /** 現在這次手勢由原生顯示 */
  showing = 0; why = '';
  constructor(private host: StageHost) {}
  start() {
    this.live = true; if (!isNative()) return () => {};
    void nativePlugin<any>('ABAICrossStage').then(async p => {
      if (!p || !this.live) return; await p.watch({ on: true }); this.api = p;
      this.subs.push(await p.addListener('end', (d: { seq: number; z: number }) => void this.ended(d)), await p.addListener('dropped', () => { this.sent.clear(); this.close = ''; this.held = null; this.dirty(1500); }),
        await p.addListener('lifted', (d: any) => { if (d.seq === this.liftSeq) { this.moving = true; this.host.lifted(!!d.pinch); } }), await p.addListener('object', (d: any) => void this.objectEnd(d)));
      this.dirty();
    }).catch(() => { this.api = null; });
    return () => { this.live = false; clearTimeout(this.timer); this.again.forEach(clearTimeout); this.subs.forEach(s => s.remove()); this.subs = []; this.sent.clear(); void this.api?.watch({ on: false })?.catch?.(() => {}); this.api = null; };
  }
  /** 內容可能變了：停手後重畫（真的有變的那幾頁才送） */
  dirty(ms = 260) {
    this.version++; if (!this.api) return;
    clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.sync(), ms);
    /* 照片解碼、字體、樣式有些晚一點才畫好，過一下再核對一次 */
    this.again.forEach(clearTimeout); this.again = [1100, 3200].map(t => window.setTimeout(() => { if (!this.working) void this.sync(); }, ms + t));
  }
  private print(page: number, v: StageView) {
    const c = this.host.capture(page * v.pw, 0, v.pw, v.ph, 160 / v.pw); if (!c) return '';
    const h = pixelHash(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data) + '|' + v.lines.length; c.width = c.height = 1; return h;
  }
  private async sync(): Promise<void> {
    if (!this.api || !this.live) return;
    if (this.working || this.host.busy() || this.showing || this.holding) { clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.sync(), 200); return; }
    await this.prepare();
    const v = this.host.view(); if (!v) { this.readyAt = -1; this.why = '這時候不交給原生'; return; }
    this.working = true; const at = this.version, D = Math.max(1, window.devicePixelRatio || 1);
    try {
      const { canvasRawOffMain } = await import('./nativeCollageLayer'), { blobToNativeFile } = await import('./nativeImage'), want = stagePages(v);
      const send = async (id: string, x: number, y: number, w: number, h: number, density: number, more: object = {}) => {
        const t0 = performance.now(), c = this.host.capture(x, y, w, h, density); if (!c) return false;
        const paint = performance.now() - t0, pw = c.width, ph = c.height, blob = await canvasRawOffMain(c).finally(() => { c.width = c.height = 1; }); if (!this.live) return false;
        const path = await blobToNativeFile(blob, 'raw'), r = await this.api.page({ id, path, w, h, x, y, pw, ph, ...more }); if (!r?.ok) return false;
        const g = globalThis as any; (g.__abaiStage ||= {})[id === 'close' ? 'close' : 'page'] = { size: `${pw}×${ph}`, paint, all: performance.now() - t0, native: r.ms, mb: r.mb }; return true;
      };
      let fresh = false;
      for (const { page, zoom } of want) {
        if (!this.live || at !== this.version || this.host.busy()) return this.later();
        const id = v.ids[page], density = zoom * D, had = this.sent.get(id), print = this.print(page, v);
        if (!print) return this.later();
        if (had?.print === print && had.density >= density - .01) continue;
        this.readyAt = -1; await raf(); if (at !== this.version || this.host.busy()) return this.later();
        this.close = '';   // 內容變了，特寫一定要跟著重畫（途中被打斷也不會漏）
        if (!await send(id, page * v.pw, 0, v.pw, v.ph, density)) return this.later();
        this.sent.set(id, { print, density }); fresh = true;
      }
      const q = stageClose(v), where = JSON.stringify([q, v.ids, v.lines.length]);
      if (fresh || this.close !== where) {
        this.readyAt = -1; this.close = ''; await raf(); if (at !== this.version || this.host.busy()) return this.later();
        if (!await send('close', q.x, q.y, q.w, q.h, v.max * D, { from: STAGE_PAGE_ZOOM })) return this.later();
        this.close = where;
      }
      const ids = want.map(p => v.ids[p.page]); for (const id of [...this.sent.keys()]) if (!ids.includes(id)) this.sent.delete(id);
      await this.api.keep({ ids });
      if (at === this.version) this.readyAt = at; else this.later();
    } catch (e) { this.why = String((e as Error)?.message ?? e); this.readyAt = -1; } finally { this.working = false; }
  }
  private later() { clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.sync(), 260); }
  ready() { return !!this.api && this.readyAt === this.version; }
  /** 剛取消選取、剛收起欄位：狀態變了但畫面沒變，當場核對一次就能用，不必等下一次整理 */
  private same(v: StageView) {
    if (!this.close || this.close !== JSON.stringify([stageClose(v), v.ids, v.lines.length])) return false;
    const D = Math.max(1, window.devicePixelRatio || 1);
    return stagePages(v).every(({ page, zoom }) => { const had = this.sent.get(v.ids[page]); return !!had && had.density >= zoom * D - .01 && had.print === this.print(page, v); });
  }

  // ── 選中的物件 ──
  private held: LiftSent | null = null; private liftGen = 0; private liftSeq = 0; private preparing = false;
  /** 現在的手勢由原生移動物件；moving＝已經真的動了 */
  holding = false; moving = false; liftWhy = ''; private asking = false;
  private place(v: LiftView) { return JSON.stringify([v.box, v.strip, v.k, v.seams]); }
  /** 下面、上面的東西有沒有變：各畫一張小的比對 */
  private around(v: LiftView) {
    const D = Math.max(1, window.devicePixelRatio || 1), q = this.region(v, D), d = 160 / q.w;
    return (['below', 'above'] as const).map(side => { const c = this.host.part(v.id, side, q.x, q.y, q.w, q.h, d); if (!c) return '-'; const h = pixelHash(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data); c.width = c.height = 1; return h; }).join('|');
  }
  /** 看得到的範圍（整排頁面的座標），邊剛好在螢幕像素上 */
  private region(v: LiftView, D: number) {
    const s = v.k * D, x0 = Math.max(0, Math.round(-v.strip[0] * D)), y0 = Math.max(0, Math.round(-v.strip[1] * D)), x1 = Math.min(Math.round(v.strip[2] * D), x0 + Math.round((v.box[2] - Math.max(0, v.strip[0])) * D)), y1 = Math.min(Math.round(v.strip[3] * D), y0 + Math.round((v.box[3] - Math.max(0, v.strip[1])) * D));
    return { px: [x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)], x: x0 / s, y: y0 / s, w: Math.max(1, x1 - x0) / s, h: Math.max(1, y1 - y0) / s };
  }
  private async prepare(): Promise<void> {
    if (this.preparing || this.holding) return;
    const v = this.host.lift(); if (typeof v === 'string') { this.liftWhy = v; return; }
    const place = this.place(v), prints = this.around(v), old = this.held;
    if (old && old.id === v.id && old.key === v.key + JSON.stringify([v.config.w, v.config.h, v.config.rot]) && old.place === place && old.prints === prints) return;
    this.preparing = true; const at = this.version, t0 = performance.now();
    try {
      const { canvasRawOffMain } = await import('./nativeCollageLayer'), { blobToNativeFile } = await import('./nativeImage'), D = Math.max(1, window.devicePixelRatio || 1), s = v.k * D, q = this.region(v, D);
      const send = async (c: HTMLCanvasElement | null) => { if (!c) return null; const pw = c.width, ph = c.height, blob = await canvasRawOffMain(c).finally(() => { c.width = c.height = 1; }); return { path: await blobToNativeFile(blob, 'raw'), pw, ph }; };
      const o = v.config, win = liftWindow({ x: o.cx - o.w / 2, y: o.cy - o.h / 2, w: o.w, h: o.h, rot: o.rot }, s, v.wide), area = win.w * win.h;
      if (area > 1.4e7 || Math.max(win.w, win.h) > 4096) { this.liftWhy = '物件太大'; this.held = null; return; }
      const at4 = [win.x / (v.strip[2] * D), win.y / (v.strip[3] * D), win.w / (v.strip[2] * D), win.h / (v.strip[3] * D)], paint = (side: 'below' | 'object' | 'above', d = 1) => side === 'object' ? this.host.part(v.id, side, win.x / s, win.y / s, win.w / s, win.h / s, s * d) : this.host.part(v.id, side, q.x, q.y, q.w, q.h, s);
      const cs = [paint('below'), paint('object'), paint('above')], more = Math.min(3, Math.sqrt(9e6 / area), 4096 / Math.max(win.w, win.h)), bigCanvas = more > 1.25 ? paint('object', more) : null, painted = performance.now() - t0;
      if (!cs[0] || !cs[1]) { this.liftWhy = '畫不出來'; return; }
      const [below, object, above, big] = await Promise.all([...cs, bigCanvas].map(send));
      if (!this.live || at !== this.version && this.host.busy()) return;
      const gen = ++this.liftGen, r = await this.api.lift({ gen, config: o, box: v.box, strip: v.strip, region: q.px.map(n => n / D), seams: v.seams, seam: v.seam, seamColor: stageHex(v.seamColor), back: stageHex(v.back), below, object: { ...object, at: at4 }, ...(above ? { above } : null), ...(big ? { big: { ...big, at: at4 } } : null) });
      this.held = r?.ok ? { gen, id: v.id, key: v.key + JSON.stringify([o.w, o.h, o.rot]), place, prints } : null; this.liftWhy = r?.ok ? '' : r?.why ?? '原生沒收';
      ((globalThis as any).__abaiStage ||= {}).lift = { size: `${cs[1]!.width}`, px: `${win.w}×${win.h}×${more.toFixed(1)}`, paint: painted, all: performance.now() - t0, native: r?.ms, mb: r?.mb, above: !!above };
    } catch (e) { this.liftWhy = String((e as Error)?.message ?? e); this.held = null; } finally { this.preparing = false; }
  }
  liftReady() { const v = this.host.lift(); return typeof v !== 'string' && this.held?.id === v.id && this.held.place === this.place(v) && this.held.key === v.key + JSON.stringify([v.config.w, v.config.h, v.config.rot]); }
  /** 手指按在選中的物件上：請原生接手。回 true＝已經在原生手上（多放一根手指） */
  grab(taken: () => void): boolean {
    if (this.holding) return true;
    if (this.asking) return false;   // 兩根手指幾乎同時放下：第一根已經在請原生接手，第二根原生自己看得到
    if (!this.api || !this.held || this.preparing) { this.liftWhy = this.preparing ? '圖還在準備' : this.liftWhy || '還沒有圖'; return false; }
    const v = this.host.lift(); if (typeof v === 'string') { this.liftWhy = v; return false; }
    const h = this.held; if (h.id !== v.id || !h.key.startsWith(v.key) || h.place !== this.place(v)) { this.liftWhy = '樣子或位置變了'; return false; }
    if (h.prints !== this.around(v)) { this.liftWhy = '旁邊的東西變了'; return false; }
    const seq = ++this.liftSeq; this.liftWhy = ''; this.asking = true;
    void this.api.grab({ gen: h.gen, seq, config: v.config }).then((r: any) => { this.asking = false; if (seq !== this.liftSeq) return; if (r?.ok) { this.holding = true; this.moving = false; taken(); } else { this.liftWhy = r?.why ?? '原生沒接'; this.held = null; this.dirty(); } }).catch(() => { this.asking = false; });
    return false;
  }
  /** 長按互換等別的動作要接手：原生馬上放開 */
  letGo() { if (!this.holding && !this.asking) return; if (!this.holding) this.liftSeq++; const seq = this.liftSeq; this.holding = this.moving = false; this.held = null; void this.api?.drop({ seq, force: true })?.catch?.(() => {}); this.dirty(); }
  private async objectEnd(d: LiftEnd & { seq: number; fingers: number }) {
    if (d.seq !== this.liftSeq || !this.holding) return;
    if (d.mode !== 'tap') this.host.dropped(d);
    if (d.fingers > 0 && d.mode !== 'tap') return;   // 還有手指：拖完接著縮放
    if (d.fingers > 0) return;
    const shown = this.moving; this.holding = this.moving = false;
    /* 只有大小、角度變了：手上的圖還是同一個物件，下一次可以接著用；停下來再換清楚的 */
    if (shown) { await raf(); await raf(); await raf(); if (d.seq === this.liftSeq && !this.holding) await this.api?.drop({ seq: d.seq }); }
    this.dirty();
  }

  /** 兩指按下、確定是縮放整個預覽：交給原生（接不到就由網頁照舊做完） */
  begin(startDist: number, colors: { seam: string; back: string }) {
    if (!this.api) { this.why = '沒有原生'; return; }
    const v = this.host.view(); if (!v) { this.why = '這時候不交給原生'; return; }
    if (!this.ready() && !this.same(v)) { this.why = '圖還沒準備好'; return; }
    const seq = ++this.seq, need = stagePages(v).map(p => v.ids[p.page]); this.why = '';
    void this.api.begin({ seq, ids: v.ids, need, pw: v.pw, ph: v.ph, l: v.l, t: v.t, w: v.w, h: v.h, cy: v.cy, anchorC: v.anchorC, anchorPx: v.anchorPx, plus: v.plus, base: v.k, startDist, min: v.min, max: v.max, seam: 1.3, seamColor: stageHex(colors.seam), back: stageHex(colors.back), controls: v.controls, lines: v.lines })
      .then((r: { ok: boolean; why?: string }) => { if (r?.ok) { this.showing = seq; if (seq !== this.seq) void this.api?.finish({ seq, force: true }); } else this.why = r?.why ?? '原生沒接'; }).catch(() => {});
  }
  private async ended(d: { seq: number; z: number }) {
    /* 新的一次縮放已經開始：畫面由新的那次接著管 */
    const t0 = performance.now(); while (this.live && d.seq === this.seq && !this.host.still() && performance.now() - t0 < 1500) await raf();
    if (d.seq === this.seq) { if (this.host.still()) this.host.settle(d.z); await raf(); await raf(); await raf(); }
    if (this.showing === d.seq) this.showing = 0;
    await this.api?.finish({ seq: d.seq }); this.dirty();
  }
}

/* 跨頁拼圖：整排頁面交給原生縮放（對應 ios/App/App/ABAICrossStage.swift）。
   停手一下下就先把每一頁照原樣畫成圖交給原生放著；兩指一縮放，原生把整排當成同一個畫面、每秒 120 格直接移動。
   網頁在底下照舊跟著動，所以原生沒準備好、沒接到，畫面就跟以前一樣，不會更差。
   為什麼要這樣：WebKit 在 iOS 畫圖片時把每張的邊各自取整到螢幕像素、而且關掉邊緣平滑（GraphicsContextCG::drawNativeImage），
   文字、線條不會取整 → 縮放途中每張照片各自跳半格到一格。只有整排是同一個畫面才不會。 */
import { isNative } from './isNative';
import { nativePlugin } from './nativeBridge';

export type StageView = {
  ids: string[]; pw: number; ph: number;
  /** 看得到的那一塊（CSS 點） */
  l: number; t: number; w: number; h: number;
  k: number; anchorC: number; anchorPx: number; cy: number; plus: boolean; min: number; max: number;
  controls: Record<string, [page: number, dx: number, dy: number]>;
  /** 空佈局的虛線（粗細永遠一個點，所以由原生另外畫）：每段 x1 y1 x2 y2，再來是虛線一段多長（都是整排頁面的座標） */
  lines: number[][];
};
export type StageHost = {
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
      this.subs.push(await p.addListener('end', (d: { seq: number; z: number }) => void this.ended(d)), await p.addListener('dropped', () => { this.sent.clear(); this.close = ''; this.dirty(1500); }));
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
    if (this.working || this.host.busy() || this.showing) { clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.sync(), 200); return; }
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
  /** 兩指按下、確定是縮放整個預覽：交給原生（接不到就由網頁照舊做完） */
  begin(startDist: number, colors: { seam: string; back: string }) {
    if (!this.ready()) { this.why = this.api ? '圖還沒準備好' : '沒有原生'; return; }
    const v = this.host.view(); if (!v) { this.why = '這時候不交給原生'; return; }
    const seq = ++this.seq, need = stagePages(v).map(p => v.ids[p.page]); this.why = '';
    void this.api.begin({ seq, ids: v.ids, need, pw: v.pw, ph: v.ph, l: v.l, t: v.t, w: v.w, h: v.h, cy: v.cy, anchorC: v.anchorC, anchorPx: v.anchorPx, plus: v.plus, base: v.k, startDist, min: v.min, max: v.max, seam: 1.3, seamColor: colors.seam, back: colors.back, controls: v.controls, lines: v.lines })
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

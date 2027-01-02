/* 跨頁拼圖：整排頁面交給原生縮放（對應 ios/App/App/ABAICrossStage.swift）。
   停手一下下就先把每一頁照原樣畫成圖交給原生放著；兩指一縮放，原生把整排當成同一個畫面、每秒 120 格直接移動。
   網頁在底下照舊跟著動，所以原生沒準備好、沒接到，畫面就跟以前一樣，不會更差。
   為什麼要這樣：WebKit 在 iOS 畫圖片時把每張的邊各自取整到螢幕像素、而且關掉邊緣平滑（GraphicsContextCG::drawNativeImage），
   文字、線條不會取整 → 縮放途中每張照片各自跳半格到一格。只有整排是同一個畫面才不會。 */
import type { Grip } from './objectGrip';
import { isNative } from './isNative';
import { nativePlugin } from './nativeBridge';
import { liftWindow } from './objectLift';
import { startFilmFeed, type FilmFeed } from './filmFeed';

export type StageView = {
  ids: string[]; pw: number; ph: number;
  /** 看得到的那一塊（CSS 點） */
  l: number; t: number; w: number; h: number;
  k: number; anchorC: number; anchorPx: number; cy: number; plus: boolean; min: number; max: number;
  controls: Record<string, [page: number, dx: number, dy: number]>;
  /** 空佈局的虛線（粗細永遠一個點，所以由原生另外畫）：每段 x1 y1 x2 y2，再來是虛線一段多長（都是整排頁面的座標） */
  lines: number[][];
  /** 畫面上有影片 */ film?: boolean;
  /** 縮放時影片照播：影片跟疊在它上下的東西拆成幾層，影片那一層每一格都換。沒有這個（例如格子裡有影片）＝影片先停在那一格 */
  films?: FilmGroup[];
};
/** 疊在一起的幾支影片。box＝這一塊在整排頁面的位置；mixed＝有玻璃、混合模式跟影片混在一起，整塊每一格重畫 */
export type FilmGroup = { id: string; box: Box; mixed: boolean; films: FilmSpot[] };
/** m＝影片自己的座標（w×h）→ 整排頁面；cut＝有裁切、圓角、外形 */
export type FilmSpot = { id: string; el: HTMLVideoElement; m: number[]; w: number; h: number; alpha: number; cut: boolean; box: Box };
/** 影片會碰到一起、或上面有玻璃／混合模式的併成一塊（由下往上疊） */
export function groupFilms(films: (FilmSpot & { z: number; mixes: boolean })[], above: { z: number; box: Box }[], W: number, H: number): FilmGroup[] {
  const meet = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  let list = films.map(f => ({ box: f.box, mixed: f.mixes, films: [f] }));
  for (let again = true; again;) {
    again = false;
    for (const g of list) for (const o of above) if (meet(g.box, o.box) && g.films.some(f => f.z < o.z)) { const u = boxUnion(g.box, o.box); if (!g.mixed || u.w > g.box.w + .01 || u.h > g.box.h + .01) { g.mixed = true; g.box = u; again = true; } }
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (meet(list[i].box, list[j].box)) { const [a, b] = [list[i], list[j]]; list = list.filter((_, n) => n !== j); list[i] = { box: boxUnion(a.box, b.box), mixed: a.mixed || b.mixed, films: [...a.films, ...b.films] }; again = true; j = i; }
  }
  return list.flatMap(g => {
    const x = Math.max(0, Math.floor(g.box.x)), y = Math.max(0, Math.floor(g.box.y)), r = Math.min(W, Math.ceil(g.box.x + g.box.w)), b = Math.min(H, Math.ceil(g.box.y + g.box.h)); if (r - x < 1 || b - y < 1) return [];
    const mine = g.films.sort((p, q) => p.z - q.z).map(({ z: _z, mixes: _m, ...f }) => f); return [{ id: mine[0].id, box: { x, y, w: r - x, h: b - y }, mixed: g.mixed, films: mine }];
  });
}
const filmsKey = (v: StageView) => !v.films?.length ? '' : JSON.stringify(v.films.map(g => [g.id, g.mixed, g.box, g.films.map(f => [f.id, f.cut, Math.round(f.alpha * 100), f.w, f.h, f.m.map((n, i) => i < 4 ? Math.round(n * 1000) : Math.round(n * 5))])]));
/** 選中的物件要交給原生自己移動、縮放、旋轉時需要的東西（單位：整排頁面的座標） */
export type LiftView = {
  id: string; key: string;
  /** cell＝格子裡的照片：物件那張是整張照片，形狀由遮罩那張決定 */
  config: { cell?: { x: number; y: number; w: number; h: number; pw: number; ph: number; rot: number };  id: string; cw: number; ch: number; cx: number; cy: number; w: number; h: number; rot: number; kMin: number; kMax: number; ink: number[]; xs: number[]; ys: number[]; seamXs: number[]; midXs: number[]; midYs: number[]; slop: number; snap: boolean; /** 縮放時不是等比變大（空格的虛線粗細固定）：途中要照目前大小重畫 */ redraw?: boolean };
  /** 有會透出底下東西的（玻璃、馬賽克、混合模式）：自己是哪一種、上面由下往上有哪些（pose＝中心、寬高、角度） */
  mix?: { glass?: number[]; blend?: string; above: { id: string; glass?: number[]; blend?: string; pose: number[]; wide: boolean }[] };
  /** 看得到的那一塊、整排頁面在它裡面的位置（CSS 點，對齊螢幕像素） */
  box: number[]; strip: number[]; k: number; wide: boolean; seams: number[]; seam: number; seamColor: string; back: string;
};
export type LiftEnd = { mode: 'drag' | 'pinch' | 'corner' | 'side' | 'tap'; cx: number; cy: number; k: number; rot: number; /** 放手時的寬高（已乘倍率） */ w: number; h: number };
/** 擠壓途中：中心、寬高（已乘倍率）、從原樣算起的寬高倍率 */
export interface Stretch { cx: number; cy: number; w: number; h: number; sx: number; sy: number }
type LiftSent = { gen: number; id: string; key: string; place: string; prints: string };
export type StageHost = {
  /** 選中的物件；字串＝這時候不能交給原生的原因 */
  lift(): LiftView | string;
  part(own: string, side: 'below' | 'object' | 'above' | 'mask', x: number, y: number, w: number, h: number, density: number): HTMLCanvasElement | null;
  /** 疊在 a（null＝own 自己）上面、b 下面的東西；沒有東西回 null */
  between(own: string, a: string | null, b: string | null, x: number, y: number, w: number, h: number, density: number): HTMLCanvasElement | null;
  /** 縮放途中：照這個倍率、角度把物件重畫在 x、y、w、h（整排頁面的座標） */
  resize(id: string, k: number, rot: number, stretch?: Stretch): boolean;
  /** 原生真的開始動了 */
  lifted(pinch: boolean): void;
  /** 原生那一層被收掉了：選中框、頁面都回到平常的樣子 */
  released(): void;
  /** 原生停好：寫進作品（要在回傳前畫好） */
  /** id：抓起來的那一個（不看現在選中誰，選取剛好變了也不會掉）。回 false＝找不到它 */
  dropped(r: LiftEnd, id: string): boolean | void;
  /** 放手後網頁那邊真的畫好新的樣子了沒（佈局的照片是另外一張畫布） */
  painted?(id: string): boolean;
  /** 排頁面時每一頁怎麼拆 */
  pieces(): ReturnType<typeof sortPieces>;
  /** 只畫指定的東西；base＝連頁面底色 */
  piece(own: string[] | null, base: boolean, x: number, y: number, w: number, h: number, density: number): HTMLCanvasElement | null;
  /** 原生接手了排頁面／放手了：換順序、捲到同一個位置（要在回傳前畫好） */
  sortHeld(id: string): void;
  sorted(from: number, to: number, scroll: number): void;
  /** 刪頁動畫停好：真的把那一頁拿掉、捲到同一個位置（要在回傳前畫好） */
  removed(idx: number): void;
  /** 現在的樣子；null＝這時候不能交給原生（影片在播、動畫頁、排頁面…） */
  view(): StageView | null;
  capture(x: number, y: number, w: number, h: number, density: number, copy?: boolean): HTMLCanvasElement | null;
  /** 影片底下、之間、上面的東西（slot 由下往上）；沒有東西回 null */
  filmSlab?(g: FilmGroup, slot: number, density: number): HTMLCanvasElement | null;
  /** 影片看得到的形狀 */
  filmShape?(f: FilmSpot, density: number): HTMLCanvasElement | null;
  /** 這一塊現在的完整樣子，連影片 */
  filmScene?(g: FilmGroup, density: number): HTMLCanvasElement | null;
  busy(): boolean;
  /** 影片先停在這一格／接著播 */
  film?(hold: boolean): void;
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
/** 排頁面時每一頁怎麼拆：plain＝整頁一張圖；不然是「頁面本身」＋「會超出頁面、要另外疊在上面的東西」 */
export type SortPiece = { below: string[]; above: string[]; box: { x: number; y: number; w: number; h: number } } | null;
export type SortThing = { id: string; page: number; z: number; box: { l: number; t: number; r: number; b: number }; /** 混合模式、玻璃：一定要跟後面的東西一起畫 */ mixes: boolean };
const hits = (a: SortThing['box'], b: SortThing['box']) => a.l < b.r - .01 && a.r > b.l + .01 && a.t < b.b - .01 && a.b > b.t + .01;
/** 有東西超出自己那一頁時，那一頁跟被它蓋到的頁要拆開。回傳每一頁的拆法、疊的順序；字串＝沒辦法照原樣拆（交給網頁） */
export function sortPieces(things: SortThing[], count: number, pw: number, ph: number): { pages: SortPiece[]; order: number[] } | string {
  const pages: SortPiece[] = Array.from({ length: count }, () => null), out = things.filter(t => t.box.l < t.page * pw - .3 || t.box.r > (t.page + 1) * pw + .3);
  if (!out.length) return { pages, order: pages.map((_, i) => i) };
  const touched = new Set<number>(); for (const t of out) for (let i = Math.max(0, Math.floor((t.box.l + .3) / pw)); i <= Math.min(count - 1, Math.floor((t.box.r - .3) / pw)); i++) touched.add(i).add(t.page);
  const tops = new Map<number, SortThing[]>();
  for (const i of touched) {
    const mine = things.filter(t => t.page === i).sort((a, b) => a.z - b.z), cut = mine.findIndex(t => out.includes(t) || out.some(o => o.page !== i && o.z < t.z && hits(o.box, t.box)));
    const above = cut < 0 ? [] : mine.slice(cut); if (above.some(t => t.mixes)) return '跨頁的東西有混合模式或玻璃';
    tops.set(i, above); const l = Math.min(...above.map(t => t.box.l)), r = Math.max(...above.map(t => t.box.r)), x = Math.max(0, l - 1), right = Math.min(count * pw, r + 1);
    pages[i] = { below: mine.filter(t => !above.includes(t)).map(t => t.id), above: above.map(t => t.id), box: above.length ? { x, y: 0, w: Math.max(1, right - x), h: ph } : { x: i * pw, y: 0, w: 1, h: 1 } };
  }
  /* 兩頁的東西疊在一起時，誰在上面要跟現在一樣 */
  const under = new Map<number, Set<number>>(), all = [...touched];
  for (const i of all) for (const j of all) if (i !== j) for (const a of tops.get(i)!) for (const b of tops.get(j)!) if (a.z < b.z && hits(a.box, b.box)) (under.get(j) ?? under.set(j, new Set()).get(j)!).add(i);
  const order: number[] = [], rest = new Set(pages.map((_, i) => i));
  while (rest.size) { const next = [...rest].find(i => ![...(under.get(i) ?? [])].some(j => rest.has(j))); if (next === undefined) return '兩頁的東西互相交疊'; rest.delete(next); order.push(next); }
  return { pages, order };
}
type Print = { hash: string; px: Uint8ClampedArray; w: number };
type Sent = { print: string; density: number; /** 補過一小塊：停下來再整張重畫一次 */ patched?: boolean; /** 畫這張的時候作品是第幾版、縮小看的樣子 */ content?: number; px?: Uint8ClampedArray };
/** 內容沒變、只是照片換了比較清楚的那份：兩張小圖幾乎一樣（真的多了、少了東西一定過不了） */
export function nearlySame(a: Uint8ClampedArray | undefined, b: Uint8ClampedArray) {
  if (!a || a.length !== b.length) return false; let sum = 0, bad = 0;
  for (let i = 0; i < b.length; i += 4) { const v = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); sum += v; if (v > 64) bad++; }
  const n = b.length / 4; return sum / n < 3 && bad / n < .002;
}
export type Box = { x: number; y: number; w: number; h: number };
export const boxUnion = (a: Box, b: Box): Box => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };
/** 1/2 改一個東西只重畫它那一塊：兩張小圖哪裡不一樣（回傳 0–1 的比例，四周多留 pad 點）。沒有舊的、大小不同、變了超過一半＝null（整張重畫） */
export function changedBox(a: Uint8ClampedArray | undefined, b: Uint8ClampedArray, w: number, pad = 3): Box | null {
  if (!a || a.length !== b.length || !w) return null; const h = b.length / 4 / w; let l = w, t = h, r = -1, d = -1;
  for (let i = 0, y = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > d) d = y; }
  if (r < 0) return null; l = Math.max(0, l - pad); t = Math.max(0, t - pad); r = Math.min(w, r + 1 + pad); d = Math.min(h, d + 1 + pad);
  return (r - l) * (d - t) > w * h * .5 ? null : { x: l / w, y: t / h, w: (r - l) / w, h: (d - t) / h };
}
/** 一塊範圍對齊到那張大圖的整數像素（補上去才不會有接縫）。W、H＝大圖的像素、full＝大圖在整排頁面裡的位置；碰不到＝null */
export function patchGrid(part: Box, full: Box, W: number, H: number) {
  const sx = W / full.w, sy = H / full.h, px = Math.max(0, Math.floor((part.x - full.x) * sx)), py = Math.max(0, Math.floor((part.y - full.y) * sy));
  const pr = Math.min(W, Math.ceil((part.x + part.w - full.x) * sx)), pb = Math.min(H, Math.ceil((part.y + part.h - full.y) * sy)); if (pr <= px || pb <= py) return null;
  return { px, py, pw: pr - px, ph: pb - py, box: { x: full.x + px / sx, y: full.y + py / sy, w: (pr - px) / sx, h: (pb - py) / sy }, density: sx };
}
/** 測試用：最近做了什麼（只在專業測試時記） */
const trace = (what: string) => { const g = globalThis as any; if (typeof g.__abaiQAFiles !== 'function') return; const l = (g.__abaiStageLog ||= []) as [number, string][]; l.push([Math.round(performance.now()), what]); if (l.length > 80) l.splice(0, l.length - 80); };
/** 測試用：兩次的小圖差在哪（最大差、平均差、範圍） */
const seenPics = new Map<string, { w: number; d: Uint8ClampedArray }>();
const traceDiff = (key: string, w: number, d: Uint8ClampedArray) => {
  if (typeof (globalThis as any).__abaiQAFiles !== 'function') { if (seenPics.size) seenPics.clear(); return; }
  const old = seenPics.get(key); seenPics.set(key, { w, d }); if (!old || old.d.length !== d.length) return;
  let most = 0, sum = 0, n = 0; const b = [1e9, 1e9, 0, 0]; for (let i = 0; i < d.length; i += 4) { const v = Math.max(Math.abs(d[i] - old.d[i]), Math.abs(d[i + 1] - old.d[i + 1]), Math.abs(d[i + 2] - old.d[i + 2]), Math.abs(d[i + 3] - old.d[i + 3])); if (!v) continue; most = Math.max(most, v); sum += v; n++; const x = i / 4 % w, y = Math.floor(i / 4 / w); b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
  if (n) trace(`${key} 變了：${n} 點、最多 ${most}、平均 ${(sum / n).toFixed(1)}、在 ${b.join(',')}／${w}`);
};
const raf = () => new Promise(r => requestAnimationFrame(r));

export class CrossStage {
  private api: any = null; private sent = new Map<string, Sent>(); private timer = 0; private again: number[] = [];
  private close: { q: ReturnType<typeof stageClose>; key: string } | null = null; /** 特寫哪裡過期了：'all'＝整張 */ private closeOld: Box | 'all' | null = null; private tidy = false; private version = 0; private readyAt = -1;
  /** 作品內容第幾版；手上整套圖是哪一版畫的（-1＝還不能用） */
  private content = 0; private readyContent = -1; private working = false; private seq = 0; private subs: { remove(): void }[] = []; private live = true;
  /** 現在這次手勢由原生顯示 */
  showing = 0; why = '';
  constructor(private host: StageHost) {}
  start() {
    this.live = true; if (!isNative()) return () => {};
    for (const t of ['touchend', 'touchcancel'] as const) window.addEventListener(t, this.handsUp, { capture: true, passive: true });
    void nativePlugin<any>('ABAICrossStage').then(async p => {
      if (!p || !this.live) return; await p.watch({ on: true }); this.api = p;
      this.subs.push(await p.addListener('end', (d: { seq: number; z: number }) => void this.ended(d)), await p.addListener('dropped', () => { this.sent.clear(); this.filmPics.clear(); this.filmDone = '-'; this.close = null; this.readyContent = -1; this.held = null; this.dirty(1500); }),
        await p.addListener('lifted', (d: any) => { if (d.seq === this.liftSeq) { this.moving = true; this.host.lifted(!!d.pinch); } }), await p.addListener('object', (d: any) => void this.objectEnd(d)), await p.addListener('redraw', (d: any) => void this.redraw(d)), await p.addListener('sorted', (d: any) => void this.sortEnded(d)));
      this.dirty();
    }).catch(() => { this.api = null; });
    return () => { this.live = false; this.film(false); this.feed?.stop(); this.feed = null; this.filmPics.clear(); this.filmDone = '-'; for (const t of ['touchend', 'touchcancel'] as const) window.removeEventListener(t, this.handsUp, { capture: true }); clearTimeout(this.timer); this.again.forEach(clearTimeout); this.subs.forEach(s => s.remove()); this.subs = []; this.sent.clear(); void this.api?.watch({ on: false })?.catch?.(() => {}); this.api = null; };
  }
  /** 內容可能變了：停手後重畫（真的有變的那幾頁才送） */
  /** view：只是看的方式變了（縮放、捲動、選取、欄位），作品內容沒動 —— 手上的圖還能用，不必等重送 */
  dirty(ms = 110, view = false) {
    this.version++; if (!view) this.content++; if (!this.api) return; trace(`內容可能變了 v${this.version}`);
    clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.sync(), ms);
    /* 照片解碼、字體、樣式有些晚一點才畫好，過一下再核對一次 */
    this.again.forEach(clearTimeout); this.again = [1100, 3200].map(t => window.setTimeout(() => { if (t > 3000) this.tidy = true; if (!this.working) void this.sync(); }, ms + t)); this.tidy = false;
  }
  private print(page: number, v: StageView): Print | null {
    const c = this.host.capture(page * v.pw, 0, v.pw, v.ph, 160 / v.pw); if (!c) return null;
    const px = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    /* 玻璃蓋著影片的那一塊每一格都在變、縮放時本來就整塊重畫：不算進來，不然會一直以為內容變了 */
    const s = c.width / v.pw; for (const f of v.films ?? []) if (f.mixed) { const x0 = Math.max(0, Math.floor((f.box.x - page * v.pw) * s) - 1), x1 = Math.min(c.width, Math.ceil((f.box.x + f.box.w - page * v.pw) * s) + 1), y0 = Math.max(0, Math.floor(f.box.y * s) - 1), y1 = Math.min(c.height, Math.ceil((f.box.y + f.box.h) * s) + 1); for (let y = y0; y < y1; y++) if (x1 > x0) px.fill(0, (y * c.width + x0) * 4, (y * c.width + x1) * 4); }
    const h = pixelHash(px) + '|' + v.lines.length; traceDiff('頁 ' + v.ids[page].slice(-4), c.width, px); const w = c.width; c.width = c.height = 1; return { hash: h, px, w };
  }
  /** 正中央那張特寫還蓋得住：位置只差一點點（四周本來就多畫了 6 點），頁面順序、分割線一樣 */
  private closeFits(v: StageView) {
    const c = this.close; if (!c || c.key !== JSON.stringify([v.ids, v.lines.length])) return false; const q = stageClose(v), n = 3;
    return q.x >= c.q.x - n && q.y >= c.q.y - n && q.x + q.w <= c.q.x + c.q.w + n && q.y + q.h <= c.q.y + c.q.h + n;
  }
  /** 1/2 手指已經在縮放、圖還沒好：網頁先跟著動，這邊趕著把圖補好，一好就在手勢途中交給原生（照手指距離算倍率，所以接上去的大小、位置一樣） */
  private late: { v: StageView; join: () => void } | null = null;
  private filmHeld = false;
  private film(hold: boolean) { if (this.filmHeld === hold) return; this.filmHeld = hold; this.host.film?.(hold); }
  private busy() { return !this.late && this.host.busy(); }
  private async sync(): Promise<void> {
    if (!this.api || !this.live) return;
    if (this.working || this.riding || this.busy() || this.showing || this.holding || this.sorting) { clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.sync(), 200); return; }
    if (!this.late) await this.prepare();
    const v = this.late?.v ?? this.host.view(); if (!v) { this.readyAt = -1; this.why = '這時候不交給原生'; return; }
    this.working = true; const at = this.version, D = Math.max(1, window.devicePixelRatio || 1);
    try {
      const { canvasRawOffMain } = await import('./nativeCollageLayer'), { blobToNativeFile } = await import('./nativeImage'), want = stagePages(v);
      const send = async (id: string, x: number, y: number, w: number, h: number, density: number, more: object = {}, draw = () => this.host.capture(x, y, w, h, density)) => {
        const t0 = performance.now(), c = draw(); if (!c) return false;
        const paint = performance.now() - t0, pw = c.width, ph = c.height, blob = await canvasRawOffMain(c).finally(() => { c.width = c.height = 1; }); if (!this.live) return false;
        const path = await blobToNativeFile(blob, 'raw'), r = await this.api.page({ id, path, w, h, x, y, pw, ph, ...more }); if (!r?.ok) return false;
        const g = globalThis as any; (g.__abaiStage ||= {})[id === 'close' ? 'close' : 'page'] = { size: `${pw}×${ph}`, paint, all: performance.now() - t0, native: r.ms, mb: r.mb }; return true;
      };
      /* 只補變了的那一塊：搬的資料少幾十倍，改完東西幾乎馬上就能由原生縮放。對不齊整數像素、原生那張不在了＝整張重畫 */
      const patch = async (id: string, part: Box, full: Box, density: number) => {
        const W = Math.round(full.w * density), H = Math.round(full.h * density), g = patchGrid(part, full, W, H); if (!g) return true;
        const t0 = performance.now(), c = this.host.capture(g.box.x, g.box.y, g.box.w, g.box.h, g.density); if (!c) return false; if (c.width !== g.pw || c.height !== g.ph) { c.width = c.height = 1; return false; }
        const paint = performance.now() - t0, blob = await canvasRawOffMain(c).finally(() => { c.width = c.height = 1; }); if (!this.live) return false;
        const path = await blobToNativeFile(blob, 'raw'), r = await this.api.patch({ id, path, x: g.px, y: g.py, pw: g.pw, ph: g.ph, W, H }); if (!r?.ok) return false;
        ((globalThis as any).__abaiStage ||= {})[id === 'close' ? 'closePatch' : 'pagePatch'] = { size: `${g.pw}×${g.ph}`, paint, all: performance.now() - t0, native: r.ms }; return true;
      };
      const tidy = this.tidy, old = (b: Box) => { this.closeOld = this.closeOld === 'all' ? 'all' : this.closeOld ? boxUnion(this.closeOld, b) : b; };
      for (const { page, zoom } of want) {
        if (!this.live || at !== this.version || this.busy()) return this.later();
        const id = v.ids[page], density = zoom * D, had = this.sent.get(id), now = this.print(page, v);
        if (!now) return this.later(); const print = now.hash, content = this.content;
        if (had?.print === print && had.density >= density - .01 && !(tidy && had.patched)) { had.content = content; continue; }
        /* 只是照片換了清楚的那份：舊的照樣能用，換好之前縮放還是原生接 */
        if (!(had && had.content === content && had.density >= density - .01 && nearlySame(had.px, now.px))) { this.readyAt = -1; this.readyContent = -1; }
        if (!this.late) await raf(); if (at !== this.version || this.busy()) return this.later();   // 手指已經在縮放：一刻都不等
        /* 內容變了，特寫同一塊一定要跟著重畫（途中被打斷也不會漏） */
        const full = { x: page * v.pw, y: 0, w: v.pw, h: v.ph }, part = had && had.print.split('|')[1] === print.split('|')[1] && Math.abs(had.density - density) < .01 ? changedBox(had.px, now.px, now.w) : null;
        const at2 = part && { x: full.x + part.x * full.w, y: part.y * full.h, w: part.w * full.w, h: part.h * full.h }; old(at2 ?? full); if (!at2) this.closeOld = 'all';
        const small = !!at2 && !!this.api.patch && await patch(id, at2, full, density);
        if (!small && !await send(id, full.x, 0, v.pw, v.ph, density)) return this.later();
        trace(`${small ? '補' : '送'}頁 ${id.slice(-4)}（${had ? had.print === print ? `不夠清楚 ${had.density.toFixed(2)}→${density.toFixed(2)}` : '內容不同' : '第一次'}）`); this.sent.set(id, { print, density, content, px: now.px, patched: small });
      }
      const q = stageClose(v), fits = this.closeFits(v);
      if (this.closeOld || !fits) {
        if (!fits) { this.readyAt = -1; this.readyContent = -1; this.closeOld = 'all'; } if (!this.late) await raf(); if (at !== this.version || this.busy()) return this.later();
        const part = this.closeOld, small = part !== 'all' && !!part && !!this.close && !!this.api.patch && await patch('close', part, this.close.q, v.max * D);
        if (!small) { if (!await send('close', q.x, q.y, q.w, q.h, v.max * D, { from: STAGE_PAGE_ZOOM })) return this.later(); this.close = { q, key: JSON.stringify([v.ids, v.lines.length]) }; }
        this.closeOld = null; trace(`${small ? '補' : '送'}特寫（${fits ? '頁有變' : '位置有變'}）`);
      }
      const filmIds = await this.syncFilms(v, D, send, () => at !== this.version || this.busy()); if (!filmIds) return this.later();
      if (this.late) { if (at !== this.version) return this.later(); this.readyAt = at; this.readyContent = this.content; const l = this.late; this.late = null; trace('手勢途中接手'); void l.join(); return this.later(); }
      /* 已經不需要的頁先忘掉：拆開的圖有沒有過期是看旁邊幾頁的紀錄，太晚清會把剛畫好的誤判成過期 */
      for (const id of [...this.sent.keys()]) if (!/^[so]:/.test(id) && !want.some(p => v.ids[p.page] === id)) this.sent.delete(id);
      /* 有東西跨到隔壁頁：排頁面時要拆開的那幾頁也先畫好 */
      const cut = this.host.pieces(), split: string[] = [];
      if (typeof cut !== 'string') for (const { page } of want) {
        for (const [key, box, draw] of this.pieceJobs(cut, page, v, D)) {
          split.push(key); const print = this.piecePrint(cut, page, v); if (this.sent.get(key)?.print === print) continue;
          await raf(); if (at !== this.version || this.busy()) return this.later();
          if (!await send(key, box.x, box.y, box.w, box.h, v.k * D, { single: true, alpha: key.startsWith('o:') }, draw)) return this.later(); this.sent.set(key, { print, density: v.k * D });
        }
      }
      const ids = [...want.map(p => v.ids[p.page]), ...split]; for (const id of [...this.sent.keys()]) if (!ids.includes(id)) this.sent.delete(id);
      await this.api.keep({ ids: [...ids, ...filmIds] });
      if (at === this.version) { this.readyAt = at; this.readyContent = this.content; trace(`準備好 v${at}`); } else this.later();
    } catch (e) { this.why = String((e as Error)?.message ?? e); this.readyAt = -1; } finally { this.working = false; }
  }
  // ── 縮放時影片照播 ──
  /** 影片那幾塊的圖：鑰匙 → 小圖的指紋；空字串＝那一層沒有東西 */
  private filmPics = new Map<string, string>(); private filmDone = ''; private feed: (FilmFeed & { seq: number }) | null = null;
  private filmsFit(v: StageView) { return filmsKey(v) === this.filmDone; }
  /** 每一塊要多清楚：跟放到最大一樣，總共不超過 800 萬點 */
  private filmDensity(v: StageView, D: number) { const area = (v.films ?? []).reduce((a, g) => a + (g.mixed ? 0 : g.box.w * g.box.h * (g.films.length + 1)), 0); return Math.min(v.max * D, Math.sqrt(8e6 / Math.max(1, area))); }
  private async syncFilms(v: StageView, D: number, send: (id: string, x: number, y: number, w: number, h: number, density: number, more: object, draw: () => HTMLCanvasElement | null) => Promise<boolean>, stale: () => boolean): Promise<string[] | null> {
    const keys: string[] = [], d = this.filmDensity(v, D), look = (c: HTMLCanvasElement | null, b: Box) => { if (!c) return ''; const px = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, any = px.some((n, i) => (i & 3) === 3 && n > 0), h = any ? pixelHash(px) + JSON.stringify([b, d]) : ''; c.width = c.height = 1; return h; };
    for (const g of v.films ?? []) {
      if (g.mixed) continue; const low = Math.min(D, 320 / Math.max(g.box.w, g.box.h)), jobs: [string, Box, (d: number) => HTMLCanvasElement | null][] = [];
      for (let i = 0; i <= g.films.length; i++) jobs.push([`f:${g.id}:${i}`, g.box, d => this.host.filmSlab?.(g, i, d) ?? null]);
      for (const f of g.films) if (f.cut) jobs.push([`m:${f.id}`, f.box, d => this.host.filmShape?.(f, d) ?? null]);
      for (const [key, b, draw] of jobs) {
        if (!this.late) await raf(); if (stale()) return null; const print = look(draw(low), b); if (print) keys.push(key);
        if (this.filmPics.get(key) === print) continue; this.filmPics.delete(key); this.filmDone = '-';
        if (print && !await send(key, b.x, b.y, b.w, b.h, d, { alpha: true, single: key.startsWith('m:') }, () => draw(d))) return null; this.filmPics.set(key, print);
      }
    }
    for (const key of [...this.filmPics.keys()]) if (!keys.includes(key) && this.filmPics.get(key)) this.filmPics.delete(key);
    this.filmDone = filmsKey(v); return keys;
  }
  private filmPlan(v: StageView) {
    const has = (k: string) => this.filmPics.get(k) ? k : '';
    return (v.films ?? []).map(g => ({ id: g.id, mixed: g.mixed, box: [g.box.x, g.box.y, g.box.w, g.box.h], slabs: g.mixed ? [] : Array.from({ length: g.films.length + 1 }, (_, i) => has(`f:${g.id}:${i}`)),
      films: g.mixed ? [] : g.films.map(f => ({ id: f.id, w: f.w, h: f.h, m: f.m, alpha: f.cut ? 1 : f.alpha, mask: f.cut ? has(`m:${f.id}`) || '-' : '', box: [f.box.x, f.box.y, f.box.w, f.box.h] })) }));
  }
  private startFeed(v: StageView, seq: number) {
    this.feed?.stop(); const D = Math.max(1, window.devicePixelRatio || 1);
    this.feed = Object.assign(startFilmFeed(v.k, v.films!.filter(g => !g.mixed).flatMap(g => g.films), v.films!.filter(g => g.mixed).map(g => ({ id: 'g:' + g.id, els: g.films.map(f => f.el), draw: (z: number) => {
      const c = this.host.filmScene?.(g, Math.min(z * D, Math.sqrt(1.2e6 / (g.box.w * g.box.h)))); if (!c) return null; const w = c.width, h = c.height, px = c.getContext('2d')!.getImageData(0, 0, w, h).data; c.width = c.height = 1; return { w, h, px, flip: false }; } }))), { seq });
    return this.feed.first;
  }
  private stopFeed(seq: number) { if (this.feed?.seq === seq) { this.feed.stop(); this.feed = null; } }

  // ── 切換比例的動畫（ABAICrossRide.swift、utils/crossRatio.ts）──
  /** 正在由原生走比例動畫：這段時間不接手勢、不準備別的圖 */
  riding = false;
  get canRide() { return !!this.api?.ride && !this.showing && !this.holding && !this.sorting; }
  async ride(o: Record<string, unknown>, limit = 400): Promise<any> {
    try { return await Promise.race([this.api.ride(o), new Promise(done => setTimeout(() => done({ ok: false, why: '原生沒回應' }), limit))]); } catch (e) { return { ok: false, why: String((e as Error)?.message ?? e) }; }
  }

  // ── 排頁面 ──
  /** 0＝沒有、1＝正在請原生接手、2＝原生拿著 */
  sorting = 0; sortWhy = ''; private sortSeq = 0; private sortX = 0; private sortUp = false;
  private pieceJobs(cut: Exclude<ReturnType<typeof sortPieces>, string>, page: number, v: StageView, D: number) {
    const p = cut.pages[page], id = v.ids[page], out: [string, { x: number; y: number; w: number; h: number }, () => HTMLCanvasElement | null][] = []; if (!p) return out;
    const a = { x: page * v.pw, y: 0, w: v.pw, h: v.ph }; out.push(['s:' + id, a, () => this.host.piece(p.below, true, a.x, a.y, a.w, a.h, v.k * D)]);
    if (p.above.length) out.push(['o:' + id, p.box, () => this.host.piece(p.above, false, p.box.x, p.box.y, p.box.w, p.box.h, v.k * D)]);
    return out;
  }
  private piecePrint(cut: Exclude<ReturnType<typeof sortPieces>, string>, page: number, v: StageView) {
    return JSON.stringify([cut.pages[page], v.k, page, [page - 1, page, page + 1].map(i => v.ids[i] ? this.sent.get(v.ids[i])?.print ?? '' : '')]);
  }
  /** 長按抓起一頁：請原生接手。回 false＝這次由網頁自己做；taken(false, x)＝原生沒接，手指還按著就由網頁從 x 接著做 */
  sort(idx: number, x: number, colors: { seam: string; back: string }, taken: (ok: boolean, x: number) => void, gone?: number): boolean {
    if (this.sorting) return gone === undefined; const no = (why: string) => { this.sortWhy = why; return false; };
    if (!this.api?.sort) return no('沒有原生'); if (this.riding) return no('正在換比例'); if (this.showing || this.holding) return no('正在縮放'); const v = this.host.view(); if (!v || v.film) return no('這時候不交給原生');
    if (v.k > STAGE_PAGE_ZOOM * 1.05) return no('放太大'); if (!this.ready() && !this.same(v)) return no('圖還沒準備好');
    const cut = this.host.pieces(); if (typeof cut === 'string') return no(cut);
    const D = Math.max(1, window.devicePixelRatio || 1), want = stagePages(v).map(p => p.page), need: string[] = [], late: { page: number; key: string; box: any; draw: () => HTMLCanvasElement | null }[] = [];
    const pages = v.ids.map((id, i) => {
      const jobs = this.pieceJobs(cut, i, v, D);
      if (!jobs.length) { if (this.sent.has(id)) { if (want.includes(i)) need.push(id); return { a: id }; } late.push({ page: i, key: 's:' + id, box: { x: i * v.pw, y: 0, w: v.pw, h: v.ph }, draw: () => this.host.piece(null, true, i * v.pw, 0, v.pw, v.ph, v.k * D) }); return { a: 's:' + id }; }
      const print = this.piecePrint(cut, i, v); for (const [key, box, draw] of jobs) { if (this.sent.get(key)?.print === print) { if (want.includes(i)) need.push(key); } else late.push({ page: i, key, box, draw }); }
      const b = jobs[1]; return { a: jobs[0][0], ...(b ? { b: b[0], box: [b[1].x, b[1].y, b[1].w, b[1].h] } : null) };
    });
    const near = v.w / 2 / v.k, seen = (i: number) => Math.abs((i + .5) * v.pw - v.anchorC) < near + v.pw * (gone === undefined ? .5 : 1.5); if (late.some(l => seen(l.page))) return no('跨頁的那幾頁還沒準備好');
    const seq = this.sortSeq = ++this.seq; this.sorting = 1; this.sortX = x; this.sortUp = false; this.sortWhy = '';
    const fail = (why: string) => { if (seq !== this.sortSeq) return; this.sorting = 0; this.sortWhy = why; if (!this.sortUp) taken(false, this.sortX); };
    void this.api.sort({ ...(gone === undefined ? null : { gone }), seq, idx, pages, order: cut.order, ids: v.ids, need, pw: v.pw, ph: v.ph, l: v.l, t: v.t, w: v.w, h: v.h, cy: v.cy, anchorC: v.anchorC, anchorPx: v.anchorPx, plus: v.plus, base: v.k, startDist: 1, min: v.min, max: v.max, seam: 1.3, seamColor: stageHex(colors.seam), back: stageHex(colors.back), lines: v.lines, controls: v.controls })
      .then((r: any) => { if (!r?.ok) return fail(r?.why ?? '原生沒接'); if (seq !== this.sortSeq || !this.sorting) return; this.sorting = 2; if (gone !== undefined) return taken(true, x); this.host.sortHeld(v.ids[idx]); taken(true, x); void this.sortRest(seq, late.sort((a, b) => Math.abs(a.page - idx) - Math.abs(b.page - idx))); }).catch(() => fail('原生沒接'));
    return true;
  }
  /** 刪頁：整段由原生動（gone＝同時要捲幾點）。回 false／ok=false＝網頁自己做 */
  remove(idx: number, scroll: number, colors: { seam: string; back: string }, taken: (ok: boolean) => void) { if (this.qaWeb) return false; return this.sort(idx, 0, colors, ok => taken(ok), scroll); }
  /** 測試用：假裝沒有原生，量網頁那一版 */
  qaWeb = false;
  sortMove(x: number) { this.sortX = x; }
  sortLift() { this.sortUp = true; }
  /** 比較遠的頁：抓起來之後才畫，近的先 */
  private async sortRest(seq: number, late: { key: string; box: any; draw: () => HTMLCanvasElement | null }[]) {
    const { canvasRawOffMain } = await import('./nativeCollageLayer'), { blobToNativeFile } = await import('./nativeImage');
    for (const l of late) {
      await raf(); if (this.sorting !== 2 || seq !== this.sortSeq || !this.live) return; const c = l.draw(); if (!c) continue; const pw = c.width, ph = c.height;
      const blob = await canvasRawOffMain(c).finally(() => { c.width = c.height = 1; }), path = await blobToNativeFile(blob, 'raw'); await this.api?.page({ id: l.key, path, ...l.box, pw, ph, single: true, alpha: l.key.startsWith('o:') });
    }
  }
  private async sortEnded(d: { seq: number; from: number; to: number; scroll: number }) {
    if (d.seq !== this.sortSeq) return; if (!this.sorting) { void this.api?.sortDone({ seq: d.seq }); return; }
    this.sorting = 0; if (d.to < 0) this.host.removed(d.from); else this.host.sorted(d.from, d.to, d.scroll); for (let i = 0; i < 4; i++) await raf();
    if (this.qaHold) { await this.api?.qaPatience?.({ s: 20 }); await this.qaHold; await this.api?.qaPatience?.({ s: 1 }); } await this.api?.sortDone({ seq: d.seq }); this.dirty();
  }
  /** 測試用：先不收掉原生那一層，好比對兩邊 */
  qaHold: Promise<void> | null = null;

  private later() { clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.sync(), 260); }
  ready() { return !!this.api && this.readyAt === this.version; }
  /** 剛取消選取、剛收起欄位：狀態變了但畫面沒變，當場核對一次就能用，不必等下一次整理 */
  private same(v: StageView) {
    if (!this.closeFits(v)) return false;
    const D = Math.max(1, window.devicePixelRatio || 1);
    return stagePages(v).every(({ page, zoom }) => { const had = this.sent.get(v.ids[page]); return !!had && had.density >= zoom * D - .01 && (this.readyContent === this.content || !this.closeOld && had.print === this.print(page, v)?.hash); });
  }

  // ── 選中的物件 ──
  private held: LiftSent | null = null; private liftGen = 0; private liftSeq = 0; private preparing = false;
  /** 現在的手勢由原生移動物件；moving＝已經真的動了 */
  holding = false; moving = false; liftWhy = ''; private asking = false;
  private place(v: LiftView) { return JSON.stringify([v.box, v.strip, v.k, v.seams]); }
  /** 下面、上面的東西有沒有變：各畫一張小的比對 */
  private around(v: LiftView) {
    const D = Math.max(1, window.devicePixelRatio || 1), q = this.region(v, D), d = 160 / q.w;
    return (['below', 'above'] as const).map(side => { const c = this.host.part(v.id, side, q.x, q.y, q.w, q.h, d); if (!c) return '-'; const px = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; if (side === 'below' && v.config.cell) this.leaveOut(px, c.width, c.height, this.host.part(v.id, 'mask', q.x, q.y, q.w, q.h, d)); const h = pixelHash(px); traceDiff(`${side} ${v.id.slice(-6)}`, c.width, px); c.width = c.height = 1; return h; }).join('|') + (v.mix ? JSON.stringify(v.mix) : '');   // 玻璃、混合的位置和設定在小圖上看不出來，一起比
  }
  /** 格子裡的照片：自己那一格不比（下面那張留著它原來的樣子，拿在手上時整格都被它蓋住）—— 剛移動完馬上再縮放才接得到 */
  private leaveOut(px: Uint8ClampedArray, w: number, h: number, mask: HTMLCanvasElement | null) {
    if (!mask) return; const m = mask.getContext('2d')!.getImageData(0, 0, w, h).data, row = new Uint8Array(w * h), R = 3; mask.width = mask.height = 1;
    for (let y = 0; y < h; y++) for (let x = 0, last = -99; x < w + R; x++) { if (x < w && m[(y * w + x) * 4 + 3]) last = x; const at = x - R; if (at >= 0 && last >= at - R) row[y * w + at] = 1; }
    for (let x = 0; x < w; x++) for (let y = 0, last = -99; y < h + R; y++) { if (y < h && row[y * w + x]) last = y; const at = y - R; if (at >= 0 && last >= at - R) px.fill(0, (at * w + x) * 4, (at * w + x) * 4 + 4); }
  }
  /** 看得到的範圍（整排頁面的座標），邊剛好在螢幕像素上 */
  /** 玻璃看得到自己外面一圈：合成用的圖四周多畫一點（跟網頁場景多畫的一樣最多 64 點），邊上才不會糊得不一樣 */
  private skirt(v: LiftView, D: number) {
    if (!v.mix) return 0; const s = v.k * D, all = [...(v.mix.glass ? [{ glass: v.mix.glass, pose: [0, 0, v.config.w * 1.5, v.config.h * 1.5] }] : []), ...v.mix.above];
    return Math.min(64 * D, Math.ceil(Math.max(0, ...all.map(o => !o.glass ? 0 : o.glass[0] === 2 ? Math.min(o.pose[2], o.pose[3]) * s * o.glass[6] * 4 + 4 : o.glass[0] === 0 ? o.pose[2] * s / o.glass[3] + 4 : 4))));
  }
  /** pad：四周多幾個像素（可以超出整排頁面，那裡是透明的） */
  private region(v: LiftView, D: number, pad = 0) {
    const s = v.k * D, x0 = Math.max(0, Math.round(-v.strip[0] * D)), y0 = Math.max(0, Math.round(-v.strip[1] * D)), x1 = Math.min(Math.round(v.strip[2] * D), x0 + Math.round((v.box[2] - Math.max(0, v.strip[0])) * D)), y1 = Math.min(Math.round(v.strip[3] * D), y0 + Math.round((v.box[3] - Math.max(0, v.strip[1])) * D));
    const w = Math.max(1, x1 - x0) + pad * 2, h = Math.max(1, y1 - y0) + pad * 2; return { px: [x0 - pad, y0 - pad, w, h], x: (x0 - pad) / s, y: (y0 - pad) / s, w: w / s, h: h / s };
  }
  private async prepare(): Promise<void> {
    if (this.preparing || this.holding || this.riding) return;
    const v = this.host.lift(); if (typeof v === 'string') { this.liftWhy = v; return; }
    const place = this.place(v), prints = this.around(v), old = this.held;
    if (old && old.id === v.id && old.key === v.key + JSON.stringify([v.config.w, v.config.h, v.config.rot]) && old.place === place && old.prints === prints) return;
    this.preparing = true; const at = this.version, t0 = performance.now();
    try {
      const { canvasRawOffMain } = await import('./nativeCollageLayer'), { blobToNativeFile } = await import('./nativeImage'), D = Math.max(1, window.devicePixelRatio || 1), s = v.k * D, q = this.region(v, D, this.skirt(v, D));
      const send = async (c: HTMLCanvasElement | null) => { if (!c) return null; const pw = c.width, ph = c.height, blob = await canvasRawOffMain(c).finally(() => { c.width = c.height = 1; }); return { path: await blobToNativeFile(blob, 'raw'), pw, ph }; };
      const o = v.config, win = liftWindow({ x: o.cx - o.w / 2, y: o.cy - o.h / 2, w: o.w, h: o.h, rot: o.rot }, s, v.wide), area = win.w * win.h;
      const thin = o.cell ? Math.min(1, Math.sqrt(1.2e7 / area), 4096 / Math.max(win.w, win.h)) : 1;   // 格子裡的照片放很大時：整張畫到夠清楚就好
      if (!o.cell && !v.mix?.glass && (area > 1.4e7 || Math.max(win.w, win.h) > 4096)) { this.liftWhy = '物件太大'; this.held = null; return; }
      const at4 = [win.x / (v.strip[2] * D), win.y / (v.strip[3] * D), win.w / (v.strip[2] * D), win.h / (v.strip[3] * D)], paint = (side: 'below' | 'object' | 'above' | 'mask', d = 1) => side === 'object' ? this.host.part(v.id, side, win.x / s, win.y / s, win.w / s, win.h / s, s * d) : this.host.part(v.id, side, q.x, q.y, q.w, q.h, s);
      const glass = !!v.mix?.glass, cs = [paint('below'), glass ? null : paint('object', thin), v.mix ? null : paint('above')], more = glass ? 1 : Math.min(3, Math.sqrt((v.mix ? 5e6 : 9e6) / area), 4096 / Math.max(win.w, win.h)), bigCanvas = more > 1.25 ? paint('object', more) : null, maskCanvas = o.cell ? paint('mask') : null, painted = performance.now() - t0;
      if (!cs[0] || !cs[1] && !glass || o.cell && !maskCanvas) { this.liftWhy = '畫不出來'; return; }
      const layers = v.mix && this.stack(v, q, s); if (typeof layers === 'string') { for (const c of [...cs, bigCanvas, maskCanvas]) if (c) c.width = c.height = 1; this.liftWhy = layers; this.held = null; return; }
      const [below, object, above, big, mask] = await Promise.all([...cs, bigCanvas, maskCanvas].map(send));
      if (!this.live || at !== this.version && this.host.busy()) return;
      const mix = v.mix && { ...(glass ? { glass: v.mix.glass } : { blend: v.mix.blend ?? 'normal' }), above: await Promise.all(layers!.map(async ({ canvas, ...m }) => canvas ? { ...m, ...(await send(canvas))! } : m)) };
      if (!this.live || at !== this.version && this.host.busy()) return;
      const gen = ++this.liftGen, r = await this.api.lift({ gen, config: o, ...(mix ? { mix } : null), box: v.box, strip: v.strip, region: q.px.map(n => n / D), seams: v.seams, seam: v.seam, seamColor: stageHex(v.seamColor), back: stageHex(v.back), below, object: { ...object, at: at4 }, ...(above ? { above } : null), ...(mask ? { mask } : null), ...(big ? { big: { ...big, at: at4 } } : null) });
      this.held = r?.ok ? { gen, id: v.id, key: v.key + JSON.stringify([o.w, o.h, o.rot]), place, prints } : null; this.liftWhy = r?.ok ? '' : r?.why ?? '原生沒收';
      ((globalThis as any).__abaiStage ||= {}).lift = { size: `${object?.pw ?? 0}`, px: `${win.w}×${win.h}×${more.toFixed(1)}`, paint: painted, all: performance.now() - t0, native: r?.ms, mb: r?.mb, above: !!above };
    } catch (e) { this.liftWhy = String((e as Error)?.message ?? e); this.held = null; } finally { this.preparing = false; }
  }
  /** 上面的東西由下往上拆：一般的併成一張，玻璃交參數（原生每格自己算），混合模式的各自一張。字串＝太多了，交給網頁 */
  private stack(v: LiftView, q: { px: number[]; x: number; y: number; w: number; h: number }, s: number) {
    type Layer = { canvas?: HTMLCanvasElement; at?: number[]; blend?: string; glass?: number[]; pose?: number[] };
    const out: Layer[] = [], quit = (why: string) => { for (const l of out) if (l.canvas) l.canvas.width = l.canvas.height = 1; return why; }, [X, Y, W, H] = q.px; let last: string | null = null, sum = 0;
    const flat = (next: string | null) => { const c = this.host.between(v.id, last, next, q.x, q.y, q.w, q.h, s); if (c) { out.push({ canvas: c, at: [0, 0, c.width, c.height] }); sum += c.width * c.height; } };
    for (const m of v.mix!.above) {
      flat(m.id); last = m.id; const [cx, cy, w, h, rot] = m.pose;
      if (m.glass) out.push({ glass: m.glass, pose: [cx * s - X, cy * s - Y, w * s, h * s, rot] });
      else { const a = liftWindow({ x: cx - w / 2, y: cy - h / 2, w, h, rot }, s, m.wide), l = Math.max(a.x, X), t = Math.max(a.y, Y), pw = Math.min(a.x + a.w, X + W) - l, ph = Math.min(a.y + a.h, Y + H) - t; if (pw < 1 || ph < 1) continue;
        const c = this.host.part(m.id, 'object', l / s, t / s, pw / s, ph / s, s); if (!c) return quit('上面的混合模式畫不出來'); out.push({ canvas: c, at: [l - X, t - Y, c.width, c.height], blend: m.blend }); sum += c.width * c.height; }
      if (sum > 1.6e7 || out.length > 16) return quit('上面疊了太多層');
    }
    flat(null); return out;
  }
  liftReady() { const v = this.host.lift(); return typeof v !== 'string' && this.held?.id === v.id && this.held.place === this.place(v) && this.held.key === v.key + JSON.stringify([v.config.w, v.config.h, v.config.rot]); }
  /** 手指按在選中的物件上：請原生接手。回 true＝已經在原生手上（多放一根手指） */
  grab(taken: () => void, grip?: Grip & { fx: number; fy: number }): boolean {
    if (this.holding) return true;
    if (this.asking) return false;   // 兩根手指幾乎同時放下：第一根已經在請原生接手，第二根原生自己看得到
    if (this.riding) { this.liftWhy = '正在換比例'; return false; }
    if (!this.api || !this.held || this.preparing) { this.liftWhy = this.preparing ? '圖還在準備' : this.liftWhy || '還沒有圖'; return false; }
    const v = this.host.lift(); if (typeof v === 'string') { this.liftWhy = v; return false; }
    const h = this.held; if (h.id !== v.id || !h.key.startsWith(v.key) || h.place !== this.place(v)) { this.liftWhy = '樣子或位置變了'; return false; }
    if (h.prints !== this.around(v)) { this.liftWhy = '旁邊的東西變了'; return false; }
    const seq = ++this.liftSeq; this.liftWhy = ''; this.asking = true; this.liftId = h.id;
    void this.api.grab({ gen: h.gen, seq, config: { ...v.config, grip: grip ?? null } }).then((r: any) => { this.asking = false; if (r?.ok) this.taken = seq; if (seq !== this.liftSeq) return; if (r?.ok) { if (!this.early) { this.holding = true; this.moving = false; taken(); } this.early = false; } else { this.liftWhy = r?.why ?? '原生沒接'; this.held = null; this.clear(); this.dirty(); } }).catch(() => { this.asking = false; });
    return false;
  }
  /** 收掉「拿在手上」那一層。原生自己會看：手指還抓著就不收 */
  private clear() { void this.api?.drop({ seq: this.taken })?.catch?.(() => {}); }
  /** 縮放途中重畫：一次一張，原生等這張回來才會要下一張；畫不出來也要回，不然它會白等 */
  redraws = 0;
  private async redraw(d: { seq: number; k: number; grown: number; rot: number; stretch?: Stretch }) {
    const id = this.liftId, v = this.host.lift(), reply = (object?: object) => this.api?.redrawn({ id, grown: d.grown, rot: d.rot, ...(d.stretch ? { stretch: d.stretch } : null), ...(object ? { object } : null) })?.catch?.(() => {});
    if (d.seq !== this.liftSeq || !this.holding || typeof v === 'string' || v.id !== id || !this.host.resize(id, d.k, d.rot, d.stretch)) return void reply();
    try {
      const D = Math.max(1, window.devicePixelRatio || 1), s = v.k * D, o = v.config, w = d.stretch?.w ?? o.w * d.k, h = d.stretch?.h ?? o.h * d.k, q = this.region(v, D, this.skirt(v, D)), all = liftWindow({ x: (d.stretch?.cx ?? o.cx) - w / 2, y: (d.stretch?.cy ?? o.cy) - h / 2, w, h, rot: d.rot }, s, v.wide);
      const x = Math.max(all.x, q.px[0]), y = Math.max(all.y, q.px[1]), pw = Math.min(all.x + all.w, q.px[0] + q.px[2]) - x, ph = Math.min(all.y + all.h, q.px[1] + q.px[3]) - y; if (pw < 1 || ph < 1) return void reply();
      const c = this.host.part(id, 'object', x / s, y / s, pw / s, ph / s, s); if (!c) return void reply();
      const { canvasRawOffMain } = await import('./nativeCollageLayer'), { blobToNativeFile } = await import('./nativeImage'), cw = c.width, ch = c.height, blob = await canvasRawOffMain(c).finally(() => { c.width = c.height = 1; });
      this.redraws++; void reply({ path: await blobToNativeFile(blob, 'raw'), pw: cw, ph: ch, at: [x / (v.strip[2] * D), y / (v.strip[3] * D), pw / (v.strip[2] * D), ph / (v.strip[3] * D)] });
    } catch { void reply(); }
  }
  private taken = 0;   // 原生最後一次答應接手的編號
  private turned = false; private liftId = '';
  private early = false;
  /** 動作沒寫回作品的次數和原因（測試會看，一定要是 0） */
  lost: string[] = [];
  /** 保險：手指全部離開 0.4 秒後還以為在原生手上，就放掉（不然圖片會整個動不了）。stuck 有幾次測試會看 */
  stuck = 0;
  private handsUp = (e: TouchEvent) => {
    if (e.touches.length < 2 && this.late) { this.late = null; this.film(false); }
    if (e.touches.length || (!this.holding && !this.asking)) return; const seq = this.liftSeq;
    window.setTimeout(() => { if (seq === this.liftSeq && (this.holding || this.asking)) { this.stuck++; this.asking = false; this.holding = true; this.letGo(); this.host.released(); } }, 400);
  };
  /** 長按互換等別的動作要接手：原生馬上放開 */
  letGo() { if (!this.holding && !this.asking) return; if (!this.holding) this.liftSeq++; const seq = this.liftSeq; this.holding = this.moving = false; this.held = null; void this.api?.drop({ seq, force: true })?.catch?.(() => {}); this.dirty(); }
  private async objectEnd(d: Omit<LiftEnd, 'mode'> & { mode: LiftEnd['mode'] | 'end'; seq: number; fingers: number }) {
    /* 手指很快就放開：原生已經接手又放完了，「答應接手」的回覆才到。動作一樣要算數 */
    if (d.seq === this.liftSeq && this.asking && !this.holding) { this.holding = true; this.early = true; this.taken = d.seq; }
    if (d.seq !== this.liftSeq || !this.holding) { if (d.mode !== 'tap' && d.mode !== 'end') this.lost.push(d.seq !== this.liftSeq ? '編號不同' : '已經放掉'); return; }
    if (d.mode !== 'tap' && d.mode !== 'end') { if (d.mode !== 'drag') this.turned = true; if (this.host.dropped(d as LiftEnd, this.liftId) === false) this.lost.push('物件不見了'); }
    if (d.fingers > 0) return;   // 還有手指：等全部放開（原生會再送一次 end）
    this.holding = this.moving = false; if (this.turned) { this.turned = false; this.held = null; }   // 原生手上那張已經是新的大小、角度：重新對過才能再用（例如馬上復原）
    /* 只有大小、角度變了：手上的圖還是同一個物件，下一次可以接著用；停下來再換清楚的 */
    /* 一定要收：上一次拖完的那一層可能還在，接著只是點一下（沒有移動）也不能留著它蓋住畫面。
       這時候又去抓別的東西也照收，除非原生已經答應接手新的那一次（編號不同就不會收） */
    const since = performance.now(); while (!this.holding && this.host.painted?.(this.liftId) === false && performance.now() - since < 700) await raf();
    await raf(); await raf(); await raf(); if (!this.holding) await this.api?.drop({ seq: d.seq });
    this.dirty();
  }

  /** 兩指按下、確定是縮放整個預覽：交給原生（接不到就由網頁照舊做完） */
  begin(startDist: number, colors: { seam: string; back: string }) {
    if (!this.api) { this.why = '沒有原生'; return; } if (this.riding) { this.why = '正在換比例'; return; }
    const v = this.host.view(); if (!v) { this.why = '這時候不交給原生'; return; }
    const seq = ++this.seq, need = stagePages(v).map(p => v.ids[p.page]); this.why = ''; this.late = null;
    const join = async () => { if (seq !== this.seq) return;
      if (v.films?.length && !await this.startFeed(v, seq)) { this.stopFeed(seq); this.why = '影片的畫面沒送到'; return; } if (seq !== this.seq) return this.stopFeed(seq);
      void this.api?.begin({ seq, ids: v.ids, need, pw: v.pw, ph: v.ph, l: v.l, t: v.t, w: v.w, h: v.h, cy: v.cy, anchorC: v.anchorC, anchorPx: v.anchorPx, plus: v.plus, base: v.k, startDist, min: v.min, max: v.max, seam: 1.3, seamColor: stageHex(colors.seam), back: stageHex(colors.back), controls: v.controls, lines: v.lines, films: this.filmPlan(v) })
        .then((r: { ok: boolean; why?: string }) => { if (r?.ok) { this.showing = seq; this.why = ''; if (seq !== this.seq) void this.api?.finish({ seq, force: true }); } else { this.why = r?.why ?? '原生沒接'; this.film(false); this.stopFeed(seq); } }).catch(() => { this.film(false); this.stopFeed(seq); }); };
    /* 影片照播（v.films）；只有格子裡的影片：停在這一格，只補影片那一塊（其他早就畫好了）再接 */
    if (v.film && !v.films) { this.film(true); this.content++; this.version++; } else if ((this.ready() || this.same(v)) && this.filmsFit(v)) return void join();
    this.why = '圖還沒準備好，途中再接'; trace(`縮放先由網頁跟 v${this.version}／準備好 v${this.readyAt}`); this.late = { v, join }; clearTimeout(this.timer); void this.sync();
  }
  private async ended(d: { seq: number; z: number }) {
    /* 新的一次縮放已經開始：畫面由新的那次接著管 */
    const t0 = performance.now(); while (this.live && d.seq === this.seq && !this.host.still() && performance.now() - t0 < 1500) await raf();
    if (d.seq === this.seq) { if (this.host.still()) this.host.settle(d.z); await raf(); await raf(); await raf(); }
    if (this.showing === d.seq) this.showing = 0;
    await this.api?.finish({ seq: d.seq }); this.stopFeed(d.seq); if (!this.showing && !this.late) this.film(false); this.dirty(260, true);
  }
}

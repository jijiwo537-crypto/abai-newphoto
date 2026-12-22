/* 整張由原生畫（第十九輪）的比對：瀏覽器裡沒有原生層，這裡做一個假的。
   網頁照 App 的走法把底色塊、照片位置交出來、自己那層變透明；這裡照 NativeCollageLayerPlugin.draw 的順序拼起來
   （底色 → 底色塊 → 多畫的那圈 → 墊在遮罩底下的照片 → 中間那張 → 網頁那層），跟「網頁自己畫整張」逐像素比。
   抓的是：交出去的資料對不對、網頁那層該透明的地方有沒有透明、多畫的那圈有沒有露出來。
   照片用網頁手上同一張、同一支畫法 → 有差就是位置或範圍錯，不是縮圖演算法不同。 */
import { rememberNativeFile } from '../../../utils/nativeBridge';
import { drawCoveredPhoto } from '../../../utils/coveredPhoto';

type Msg = any;
const listeners = new Map<string, Set<(d: any) => void>>();
const emit = (n: string, d: any) => listeners.get(n)?.forEach(f => f(d));
export const fake = {
  last: null as Msg | null, backs: null as any, sent: 0, empties: 0, hides: 0, log: [] as string[],
  /** 測試可以關掉回報（模擬原生還沒畫好） */
  mute: false,
  /** 正在比對：會故意讓網頁自己畫一次，看守的那一段不算這幾格 */
  comparing: false,
  async available() { return { available: true, anim: false, colour: false, slide: true }; },
  /** 測試模擬原生回報事件 */
  fire(n: string, d: any) { emit(n, d); },
  async show() {}, async animate() {},
  async hide() { fake.hides++; fake.last = null; },
  async update(o: Msg) {
    fake.sent++; if (!o.cells.length) fake.empties++;
    fake.last = o; if (o.backs) fake.backs = o.backs;
    if (!fake.mute) setTimeout(() => { emit('placed', { generation: o.generation }); emit('drawn', { generation: o.generation }); }, 20);
    return {};
  },
  addListener(n: string, f: (d: any) => void) { const s = listeners.get(n) ?? new Set(); listeners.set(n, s); s.add(f); return Promise.resolve({ remove: () => { s.delete(f); } }); },
};
const byPath = new Map<string, File>();
export function installFakeLayer(files: File[]) {
  files.forEach((f, i) => { const p = `/fake/p${i}.png`; byPath.set(p, f); rememberNativeFile(f, p); });
  (globalThis as any).__abaiFakeLayer = fake;
}
let quality: ImageSmoothingQuality = 'low';   // 跟主畫布同一種縮圖品質，不然整片差 1～2
let space: PredefinedColorSpace = 'srgb';   // 跟主畫布同一種色域（廣色域螢幕是 Display P3），不然讀出來的數字整片差十幾
const make = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { colorSpace: space }) as CanvasRenderingContext2D; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = quality; return { c, g }; };

/** 照原生的順序拼一張（主畫布像素）。bleedColour＝多畫的那圈塗這個顏色（查有沒有露出來）；null＝跟原生一樣畫照片本身 */
export function compose(web: HTMLCanvasElement, probe: any, bleedColour: string | null) {
  const wg = web.getContext('2d') as CanvasRenderingContext2D;
  space = (wg as any).getContextAttributes?.()?.colorSpace ?? 'srgb'; quality = wg.imageSmoothingQuality;
  const o = fake.last, r = web.getBoundingClientRect(), W = web.width, H = web.height, kx = W / r.width, ky = H / r.height;
  const { c, g } = make(W, H);
  const X = (v: number) => (v - r.left) * kx, Y = (v: number) => (v - r.top) * ky, R = (v: number) => Math.round(v + .001);   // R＝原生的 pixelEdge
  const box = (b: any) => ({ x: R(X(b.l)), y: R(Y(b.t)), w: R(X(b.r)) - R(X(b.l)), h: R(Y(b.b)) - R(Y(b.t)) });
  g.fillStyle = '#ff00ff'; g.fillRect(0, 0, W, H);   // 原生沒鋪到的地方：洋紅色，一眼看得出來
  const fill = (b: any, col: string) => { const q = box(b); g.fillStyle = col; g.fillRect(q.x, q.y, q.w, q.h); };
  if (o.solid) fill(o.solid, `rgb(${o.solid.cr},${o.solid.cg},${o.solid.cb})`);
  for (const f of o.fills ?? []) fill(f, `rgb(${f.cr},${f.cg},${f.cb})`);
  const photoOf = (path: string) => {
    const st = probe.state(), region = st.photoRegion;
    for (const p of region?.photos ?? []) if (p.src && probe.nativePath(p) === path) return { img: probe.decodedRegionPhotos.get(p.src) ?? (region.photos.length === 1 ? st.imageState?.img : null), p };
    return null;
  };
  const cellImage = (cell: any, q = box(cell)) => {   // 整張照片畫到它在畫面上的位置（只畫 q 那一塊）
    const hit = photoOf(cell.path); if (!hit?.img) return null;
    const t = make(W, H), iw = hit.img.naturalWidth || hit.img.width, ih = hit.img.naturalHeight || hit.img.height;
    drawCoveredPhoto(t.g, hit.img, 0, 0, iw, ih, X(cell.ix), Y(cell.iy), cell.iw * kx, cell.ih * ky, [q.x, q.y, q.w, q.h]);
    if (cell.dim) { t.g.globalCompositeOperation = 'source-atop'; t.g.fillStyle = 'rgba(0,0,0,.65)'; t.g.fillRect(0, 0, W, H); }
    return { q, c: t.c };
  };
  /* 無縫：同一組照片在自己的範圍外擴一圈融合帶、smoothstep 權重加權平均（跟原生 seamWeight／seamAdd／seamDiv 同一條式子） */
  const seamGroup = (cells: any[]) => {
    const q = box(cells[0]), sum = new Float32Array(W * H * 3), cov = new Float32Array(W * H);
    const ss = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (const cell of cells) {
      const s = cell.seam, L = X(s.ex), T = Y(s.ey), Rr = L + s.ew * kx, B = T + s.eh * ky, el = s.el * kx, et = s.et * ky, er = s.er * kx, eb = s.eb * ky;
      const im = cellImage({ ...cell }); if (!im) continue;
      const d = im.c.getContext('2d')!.getImageData(0, 0, W, H).data;
      for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) {
        const px = x + .5, py = y + .5; if (px < L || py < T || px > Rr || py > B) continue;
        let w = 1; if (el > 0) w *= ss(L, L + 2 * el, px); if (et > 0) w *= ss(T, T + 2 * et, py); if (er > 0) w *= 1 - ss(Rr - 2 * er, Rr, px); if (eb > 0) w *= 1 - ss(B - 2 * eb, B, py);
        const i = y * W + x; sum[i * 3] += d[i * 4] * w; sum[i * 3 + 1] += d[i * 4 + 1] * w; sum[i * 3 + 2] += d[i * 4 + 2] * w; cov[i] += w;
      }
    }
    const t = make(W, H), id = t.g.createImageData(W, H);
    for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) { const i = y * W + x, w = Math.max(cov[i], 1e-6); for (let k = 0; k < 3; k++) id.data[i * 4 + k] = sum[i * 3 + k] / w; id.data[i * 4 + 3] = 255; }
    t.g.putImageData(id, 0, 0); return { q, c: t.c };
  };
  const placed: { q: any; c: HTMLCanvasElement; part: number; cell?: any }[] = [];
  for (let i = 0; i < o.cells.length;) {
    const cell = o.cells[i];
    if (cell.seam) { let j = i; while (j < o.cells.length && o.cells[j].seam?.g === cell.seam.g) j++; const m = seamGroup(o.cells.slice(i, j)); placed.push({ ...m, part: cell.part ?? 0 }); i = j; }
    else { const m = cellImage(cell); if (m) placed.push({ ...m, part: cell.part ?? 0, cell }); i++; }
  }
  const put = (m: any) => g.drawImage(m.c, m.q.x, m.q.y, m.q.w, m.q.h, m.q.x, m.q.y, m.q.w, m.q.h);
  const bl = o.bleed, dpr = window.devicePixelRatio || 1;
  const bleed = () => {
    if (!bl) return;
    const fr = box({ l: bl.fl, t: bl.ft, r: bl.fr, b: bl.fb }), lim = box(bl), m = Math.max(1, Math.ceil(bl.pt * dpr));
    for (const p of placed) {
      if (p.part === 1) continue;
      let l = p.q.x, t = p.q.y, r2 = p.q.x + p.q.w, b2 = p.q.y + p.q.h;
      if (l <= fr.x + 1.5) l -= m; if (t <= fr.y + 1.5) t -= m; if (r2 >= fr.x + fr.w - 1.5) r2 += m; if (b2 >= fr.y + fr.h - 1.5) b2 += m;
      l = Math.max(l, lim.x); t = Math.max(t, lim.y); r2 = Math.min(r2, lim.x + lim.w); b2 = Math.min(b2, lim.y + lim.h);
      if (!(r2 > l && b2 > t)) continue;
      const q = { x: l, y: t, w: r2 - l, h: b2 - t };
      if (bleedColour) { g.fillStyle = bleedColour; g.fillRect(q.x, q.y, q.w, q.h); }
      else if (p.cell) { const m2 = cellImage(p.cell, q); if (m2) put(m2); }
      else put(p);   // 無縫的合成結果沒有格子外面的內容
    }
  };
  if (bl?.over) { placed.filter(p => p.part === 1).forEach(put); bleed(); placed.filter(p => p.part !== 1).forEach(put); }
  else { bleed(); placed.forEach(put); }
  g.drawImage(web, 0, 0);
  return g.getImageData(0, 0, W, H).data;
}

const diffOf = (a: Uint8ClampedArray, b: Uint8ClampedArray, W: number, tol: number) => {
  let over = 0, maxd = 0, sum = 0, at = '';
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
    sum += d; if (d > maxd) { maxd = d; at = `${(i / 4) % W},${Math.floor(i / 4 / W)}`; } if (d > tol) over++;
  }
  return { over, maxd, at, mean: sum / (a.length / 4) };
};
const url = (d: Uint8ClampedArray, W: number, H: number) => { const { c, g } = make(W, H); g.putImageData(new ImageData(new Uint8ClampedArray(d), W, H, { colorSpace: space }), 0, 0); return c.toDataURL(); };

/** 讀主畫布：先複製到一張用完就丟的畫布再讀。直接讀幾次之後瀏覽器會把主畫布改成 CPU 畫，取樣就跟原本不一樣了 */
const readMain = (web: HTMLCanvasElement) => { const { g } = make(web.width, web.height); g.drawImage(web, 0, 0); return g.getImageData(0, 0, web.width, web.height).data; };

/** 同一刻：A＝假原生層拼起來的、B＝網頁自己畫整張。回傳差多少、網頁那層是不是真的透明、多畫的那圈有沒有露出來 */
export async function soloCompare(probe: any, tol = 2, dump = false) {
  fake.comparing = true;
  try { return soloCompareNow(probe, tol, dump); }
  finally {   // 換回原生整張，等它接手才算比完
    for (let i = 0; i < 40; i++) { if (probe.layer()?.isSolo) break; if (i % 5 === 0) probe.paint(); await new Promise(r => setTimeout(r, 30)); }
    fake.comparing = false;
  }
}
function soloCompareNow(probe: any, tol: number, dump: boolean) {
  const web = probe.canvas() as HTMLCanvasElement, layer = probe.layer();
  if (!web || !layer) return { error: '沒有主畫布或原生層' };
  if (!layer.isSolo) return { error: `沒有進入「整張由原生畫」（${(globalThis as any).__abaiLayerWhy || JSON.stringify({ shown: layer.active })}）` };
  probe.fitBase?.();   // 照片一定蓋滿格子（App 拖曳／縮放時一直是這樣；測試的初始設定沒有給位置）
  probe.paint();
  if (!layer.isSolo) return { error: '重畫後退出「整張由原生畫」' };
  const W = web.width, H = web.height, cells = fake.last?.cells ?? [];
  const A = compose(web, probe, null), M = compose(web, probe, '#00ffff');
  const raw = readMain(web);
  let clear = 0; for (let i = 3; i < raw.length; i += 4) if (raw[i] === 0) clear++;
  const over = !!fake.last?.bleed?.over;
  const parts = [0, 1, 2].map(p => cells.filter((c: any) => (c.part ?? 0) === p).length);
  (globalThis as any).__abaiFakeLayer = null; (globalThis as any).__abaiExactCells = true;   // 網頁自己畫、照片位置也用精確值（原生就是這樣）
  let B: Uint8ClampedArray;
  try { probe.paint(); B = readMain(web); }
  finally { (globalThis as any).__abaiFakeLayer = fake; (globalThis as any).__abaiExactCells = false; }
  let opaque = 0; for (let i = 3; i < B.length; i += 4) if (B[i] === 255) opaque++;
  const d = diffOf(A, B, W, tol), bleed = over ? { over: 0, at: '' } : diffOf(A, M, W, 2);   // 四周包圍的那圈本來就要從遮罩的半透明邊透出來
  return { w: W, h: H, cells: cells.length, parts, clear: clear / (W * H), opaque: opaque / (W * H), ...d, bleed: bleed.over, bleedAt: bleed.at,
    ...(dump ? { a: url(A, W, H), b: url(B, W, H), m: url(M, W, H), web: url(raw, W, H), d: url(A.map((v, i) => i % 4 === 3 ? 255 : Math.min(255, Math.abs(v - B[i]) * 12)), W, H) } : {}) };
}

/** 存給 Mac 測試程式（tests/native-parity/layer）：原生收到的那一份資料、照片檔、網頁那層、正確答案（網頁自己畫整張）。
    座標全部改成「從主畫布左上角算起」，那邊的畫面就剛好是主畫布的像素 */
export async function soloDump(probe: any) {
  const web = probe.canvas() as HTMLCanvasElement, r = await soloCompare(probe, 2, true) as any;
  if (r.error) return r;
  probe.paint();
  const b = web.getBoundingClientRect(), o = JSON.parse(JSON.stringify(fake.last));
  if (!o.backs && fake.backs) o.backs = fake.backs;
  const mv = (q: any, xs: string[], ys: string[]) => { if (!q) return; for (const k of xs) if (typeof q[k] === 'number') q[k] -= b.left; for (const k of ys) if (typeof q[k] === 'number') q[k] -= b.top; };
  for (const c of o.cells) { mv(c, ['l', 'r', 'ix'], ['t', 'b', 'iy']); mv(c.seam, ['ex'], ['ey']); }
  for (const q of [o.solid, ...(o.fills ?? []), ...(o.backs ?? []), o.canvas, o.view, o.workspace, o.scene]) mv(q, ['l', 'r'], ['t', 'b']);
  mv(o.bleed, ['l', 'r', 'fl', 'fr'], ['t', 'b', 'ft', 'fb']);
  if (o.cam) { o.cam.cx -= b.left; o.cam.cy -= b.top; }
  /* 主畫布寬高各自取整，橫的直的「一點幾個像素」會差萬分之一：直的換算成跟橫的一樣，那邊只有一個倍率 */
  const kx = web.width / b.width, ky = web.height / b.height, q = ky / kx, ys = (z: any, ks: string[]) => { if (z) for (const k of ks) if (typeof z[k] === 'number') z[k] *= q; };
  for (const c of o.cells) { ys(c, ['t', 'b', 'iy', 'ih']); ys(c.seam, ['ey', 'eh', 'et', 'eb']); }
  for (const z of [o.solid, ...(o.fills ?? []), ...(o.backs ?? []), o.canvas, o.view, o.workspace, o.scene]) ys(z, ['t', 'b', 'h']);
  ys(o.bleed, ['t', 'b', 'ft', 'fb']); ys(o.cam, ['cy', 'h', 'ty']);
  const files: Record<string, string> = {};
  for (const c of o.cells) if (!files[c.path]) { const f = byPath.get(c.path); if (f) files[c.path] = await new Promise<string>(ok => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.readAsDataURL(f); }); }
  return { W: web.width, H: web.height, kx, ky, dpr: window.devicePixelRatio || 1, left: b.left, top: b.top, space, payload: o, files, a: r.a, b: r.b, web: r.web };
}

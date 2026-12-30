/* 創意拼圖切換比例的動畫（12/29 使用者：要純原生）：
   把整張拼圖拆成一件一件（每張照片、色塊、每顆圖案、每個物件），各自說明「從哪裡、到哪裡」，交給原生一起動（ABAICollageRatio.swift）。
   動的時候完全不經過網頁；全部用同一個時鐘、同一條曲線，照片和色塊不可能一個快一個慢。
   這支只算位置，不碰 React、不碰原生；畫法跟 collageScene 同一套規則（tests/native-parity/scene/ratio.cjs 逐像素比對）。 */
import { AROUND, FULL, resolveMaskPhotoTransform, type layoutGeometry } from './collageGeometry';
import { reframeBasePhoto } from './reframeBasePhoto';
import { regionRects, photoCrop, type PhotoRegion } from './creativePhotoLayout';
import { isTextHole, holeGlyph, glyphInk, fillShapePath, glowAmount, glowFromUi } from './holeShapes';
import { drawTextShape, linkEdges, nearestGlowSwatch, segDist } from './collagePatternPaint';
import { gingAngleUi, isStripeLikeTex, paintStripesRect, patternGlyph, stripeBand } from './pattern';
import { maskTextureScale, maskTextureVisibility } from './maskTexture';
import { spacedTextureRadius } from './textureSpacing';

export type Rect = [number, number, number, number];
/** a、b＝開始和結束的框（預覽區裡的 CSS 點）。kids、mask 裡的座標也是預覽區的座標，不是相對上一層 */
export type RatioNode = { id: string; a: Rect; b: Rect; clip?: boolean; color?: string; img?: number; plate?: { photo: number; part: 0 | 1; was: Rect; crop: Rect }; on?: number[]; /** 固定轉幾度（繞自己的中心；kids 的座標是還沒轉的） */ turn?: number; kids?: RatioNode[]; mask?: RatioNode[];
  /** 線：兩端自己走（預覽區座標），wide＝粗細從多少到多少；dash、gap＝虛線的實段、空段（0＝實線） */ lines?: { a: number[][]; b: number[][]; dash: [number, number]; gap: [number, number]; wide: [number, number]; round: boolean; color: string; /** 光：模糊從多少到多少（跟 canvas 的 shadowBlur 同一個單位） */ blur?: [number, number] } };
export const RATIO_MS = 400, RATIO_STEPS = 48;
/** 起步柔、到定位也柔。用系統動畫看得懂的曲線（原生用同樣四個數字），跟以前網頁那條（臨界阻尼）最多差 1% 左右 */
export const RATIO_CURVE = [0.216, 0.128, 0.188, 1.0] as const;
export const ratioEase = (u: number) => {
  if (u <= 0) return 0; if (u >= 1) return 1;
  const [x1, y1, x2, y2] = RATIO_CURVE, at = (a: number, b: number, t: number) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
  let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (at(x1, x2, m) < u) lo = m; else hi = m; }
  return at(y1, y2, (lo + hi) / 2);
};

type Geometry = ReturnType<typeof layoutGeometry>;
type Pose = { x: number; y: number; w: number; h: number };
/** 某一刻整張拼圖的樣子：g、image、holes、objects 是作品單位，box 是預覽區裡的 CSS 點 */
export type RatioPose = { box: Rect; g: Geometry; image: Pose; holes: Record<string, [number, number]>; objects: Record<string, [number, number]> };
/** 兩個樣子中間（e＝走了多少）。動到一半又按別的比例時，從這裡接著走 */
export function mixPose(p: RatioPose, q: RatioPose, e: number): RatioPose {
  const kp = p.box[2] / p.g.cw, kq = q.box[2] / q.g.cw, k = kp + (kq - kp) * e, len = (a: number, b: number) => (a * kp + (b * kq - a * kp) * e) / k;
  const each = <T extends object>(a: T, b: T): T => Object.fromEntries(Object.entries(a).map(([n, v]) => [n, typeof v === 'number' ? len(v, (b as any)[n]) : v])) as T;
  const list = (a: RatioPose['holes'], b: RatioPose['holes']) => Object.fromEntries(Object.keys(b).map(i => { const o = a[i] ?? b[i]; return [i, [len(o[0], b[i][0]), len(o[1], b[i][1])] as [number, number]]; }));
  return { box: p.box.map((v, i) => v + (q.box[i] - v) * e) as Rect, g: each(p.g, q.g), image: each(p.image, q.image), holes: list(p.holes, q.holes), objects: list(p.objects, q.objects) };
}
export type RatioScene = {
  layout: string; region: PhotoRegion | null; baseW: number; baseH: number; gs: number;
  /** 作品現在存著的樣子（box＝沒放大時的框，原生核對照片位置用） */ now: RatioPose;
  /** 畫面上現在的樣子：平常跟 now 一樣；放大著的、動到一半的才不同 */ seen: RatioPose;
  /** 要去的版面、要去的框 */ to: Geometry; boxB: Rect;
  /** 預覽區左上角在螢幕上的位置、螢幕倍率 */ origin: [number, number]; dpr: number;
  maskColor: string; /** 遮罩是照片：原圖和它的位置 */ maskPhoto?: { img: CanvasImageSource; w: number; h: number; t: any }; patternType: string; dotColor: string; dotGap: number; dotSize: number; dotSquash: number; stripeN: number; stripeDir: string; stripeA: string; stripeB: string;
  holes: any[]; holeType: string; customText: string; holeAngle: number; /** 圖案之間的連線；color＝沒選顏色是 null（照片上用遮罩的顏色、遮罩上挖穿） */ link?: { dash: boolean; color: string | null }; /** 圖案發光：0＝沒開；color＝沒有自己顏色的圖案用的 */ glow?: { amount: number; color: string }; sizeOf: (h: any) => number; inside: (h: any, mw: number, mh: number) => boolean;
  /** 物件（由下往上）；paint＝照這個倍率（一個作品單位幾個像素）畫好，shift＝先挪一點點（作品單位）讓像素對齊到螢幕；at＝在現在的版面裡的範圍（作品單位） */
  objects: { id: string; /** 壓在圖案底下的（色塊之上、圖案之下） */ below?: boolean; paint: (scale: number, shift: [number, number]) => { c: HTMLCanvasElement; at: number[] } | null }[];
};
export type RatioPlan = { start: RatioPose; end: RatioPose; more: number; nodes: RatioNode[]; sprites: { w: number; h: number; draw: (g: CanvasRenderingContext2D) => void }[] };

/** 哪些作品還不能這樣動（回傳原因）；這些照舊由網頁一格一格畫 */
export function ratioBlock(s: { layout: string; patternType: string; linkMode: string; glowMode: string; holes: any[]; region: PhotoRegion | null; video: boolean }): string {   // 發光、連線、格紋、照片遮罩都不用擋：各自拆成圖層一起走
  if (s.video) return '有影片';
  if (s.region?.seamless) return '無縫照片';
  if (s.region?.globalFx && Object.values(s.region.globalFx).some(v => !!v)) return '全部照片的效果';
  if (s.region && (s.region.multi || s.region.photos.length > 1) && s.region.photos.some(p => !p.src)) return '有空格子';
  return '';
}

export function planRatio(s: RatioScene): RatioPlan | string {
  const { layout, to: gb, boxB: B, dpr: D } = s, ga = s.seen.g, g0 = s.now.g, A = s.seen.box, sprites: RatioPlan['sprites'] = [];
  const ka = A[2] / ga.cw, kb = B[2] / gb.cw, z = ka / kb;           // 作品單位 → CSS 點
  const more = Math.min(2, Math.max(1, z)), P = D * more;            // 會越走越小的：照大的那頭畫，路上才不會糊
  const at = (box: Rect, k: number) => (x: number, y: number, w: number, h: number): Rect => [box[0] + x * k, box[1] + y * k, w * k, h * k];
  const RA = at(A, ka), RB = at(B, kb), R0 = at(s.now.box, s.now.box[2] / g0.cw);
  /* 停下來的那一格要跟真正的畫面一樣：格子、色塊的邊對齊到螢幕像素（跟 pixelEdge 同一條） */
  const edge = (v: number, o: number) => Math.round((v + o) * D + .001) / D - o;
  const snap = (r: Rect): Rect => { const x = edge(r[0], s.origin[0]), y = edge(r[1], s.origin[1]); return [x, y, edge(r[0] + r[2], s.origin[0]) - x, edge(r[1] + r[3], s.origin[1]) - y]; };
  const cut = (id: string, a: Rect, b: Rect, more: Partial<RatioNode>): RatioNode => ({ id, a: snap(a), b: snap(b), ...more });

  /* ── 照片 ── */
  const multi = !!s.region && (s.region.multi || s.region.photos.length > 1);
  const imageB = reframeBasePhoto(s.now.image, { ...g0, layout }, { ...gb, layout }, s.baseW, s.baseH, multi, AROUND);
  const cells = (g: Geometry, t: Pose, part: 0 | 1) => {
    const k = layout !== AROUND ? 1 : part ? Math.max(g.mw / s.baseW, g.mh / s.baseH) : Math.max(g.iw / s.baseW, g.ih / s.baseH);
    const ox = part ? g.mx : g.ix, oy = part ? g.my : g.iy, x = ox + t.x * k, y = oy + t.y * k, w = t.w * k, h = t.h * k;
    if (!multi) return [{ cell: [x, y, w, h] as Rect, place: [x, y, w, h] as Rect, over: false }];
    return regionRects(s.region!, w, h).map((r, i) => {
      const p = s.region!.photos[i], cw = r.w * w, ch = r.h * h; const c = photoCrop(p, cw, ch), cx = x + r.x * w, cy = y + r.y * h;
      return { cell: [cx, cy, cw, ch] as Rect, place: [cx - c.sx * cw / c.sw, cy - c.sy * ch / c.sh, p.width * cw / c.sw, p.height * ch / c.sh] as Rect, over: !!(r.squareOverlay || r.overlayAspect) };
    });
  };
  const photos = (part: 0 | 1): RatioNode[] => {
    const a = cells(ga, s.seen.image, part), b = cells(gb, imageB, part), c = cells(g0, s.now.image, part), hair = 1 / D;
    return a.map((q, i) => {
      const n = cut(`格${part}:${i}`, RA(...q.cell), RB(...b[i].cell), { clip: true });
      /* 相鄰兩格的邊動到半個像素時不能露出底色：先畫的往右、往下多一個像素，被後畫的蓋住（疊在上面的小照片不用） */
      if (!q.over && a.length > 1) for (const r of [n.a, n.b]) { r[2] += hair; r[3] += hair; }
      n.kids = [{ id: `照${part}:${i}`, a: RA(...q.place), b: RB(...b[i].place), plate: { photo: i, part, was: R0(...c[i].place), crop: [0, 0, 1, 1] } }];
      return n;
    });
  };
  const imageRect = (g: Geometry): Rect => [g.ix, g.iy, g.iw, g.ih], maskRect = (g: Geometry): Rect => [g.mx, g.my, g.mw, g.mh];
  const hasMask = layout !== FULL && gb.mw > 0 && gb.mh > 0;
  const picture = cut('照片區', RA(...imageRect(ga)), RB(...imageRect(gb)), { clip: true, color: '#1A1A1A', kids: photos(0) });
  /* 照片往色塊底下多伸一點（色塊畫在上面會蓋住），交界動到半個像素時不會有縫 */
  if (hasMask && layout !== AROUND) for (const [r, g] of [[picture.a, ga], [picture.b, gb]] as const) {
    const e = 1, was = [...r], grow = (q: Rect) => {
      if (g.mx > g.ix) { if (q[0] + q[2] > was[0] + was[2] - e) q[2] += e; } else if (g.mx < g.ix && q[0] < was[0] + e) { q[0] -= e; q[2] += e; }
      if (g.my > g.iy) { if (q[1] + q[3] > was[1] + was[3] - e) q[3] += e; } else if (g.my < g.iy && q[1] < was[1] + e) { q[1] -= e; q[3] += e; }
    };
    for (const n of picture.kids!) grow(r === picture.a ? n.a : n.b); grow(r);   // 格子也一起伸，照片邊緣的顏色往外延（原生畫照片時會補），底下才不會是深色底
  }

  /* ── 遮罩是照片：整張遮罩的底稿（底色＋照片）是一塊「磚」。色塊放一塊；照片上的圖案用同一塊磚填色（跟 collagePatternPaint 的 basePat 同一條規則） ── */
  const mp = hasMask ? s.maskPhoto : undefined; let tile: ((id: string, a: Rect, b: Rect) => RatioNode) | null = null;
  if (mp) {
    const ta = resolveMaskPhotoTransform(mp.t, mp.w, mp.h, ga.mw, ga.mh), tb = resolveMaskPhotoTransform(mp.t, mp.w, mp.h, gb.mw, gb.mh);
    /* 只畫一路上看得到的那一塊，四周多留一點點 */
    let l = 1, t = 1, r = 0, d = 0; for (let i = 0; i <= 16; i++) { const e = i / 16, v = (a: number, b: number) => a * ka + (b * kb - a * ka) * e, x = v(ta.x, tb.x), y = v(ta.y, tb.y), w = v(ta.w, tb.w), h = v(ta.h, tb.h); l = Math.min(l, -x / w); t = Math.min(t, -y / h); r = Math.max(r, (v(ga.mw, gb.mw) - x) / w); d = Math.max(d, (v(ga.mh, gb.mh) - y) / h); }
    l = Math.max(0, l - .02); t = Math.max(0, t - .02); r = Math.min(1, r + .02); d = Math.min(1, d + .02);
    const w = Math.max(1, Math.ceil((r - l) * tb.w * kb * P)), h = Math.max(1, Math.ceil((d - t) * tb.h * kb * P)), img = sprites.push({ w, h, draw: g => g.drawImage(mp.img, l * mp.w, t * mp.h, (r - l) * mp.w, (d - t) * mp.h, 0, 0, w, h) }) - 1;
    const at = (o: Rect, q: { x: number; y: number; w: number; h: number }, k: number): Rect => [o[0] + (q.x + l * q.w) * k, o[1] + (q.y + t * q.h) * k, (r - l) * q.w * k, (d - t) * q.h * k];
    tile = (id, a, b) => ({ id, a, b, clip: true, color: s.maskColor, kids: [{ id: id + '照', img, a: at(a, ta, ka), b: at(b, tb, kb) }] });
  }
  /** 從 oa／ob 開始一塊接一塊鋪滿 a→b 這個範圍（canvas 的 repeat） */
  const tiles = (id: string, a: Rect, b: Rect, oa: [number, number], ob: [number, number]) => {
    const wa = ga.mw * ka, ha = ga.mh * ka, wb = gb.mw * kb, hb = gb.mh * kb, out: RatioNode[] = [], lo = (i: 0 | 1, u: number, v: number) => Math.floor(Math.min((a[i] - oa[i]) / u, (b[i] - ob[i]) / v) + .001), hi = (i: 0 | 1, u: number, v: number) => Math.ceil(Math.max((a[i] + a[i + 2] - oa[i]) / u, (b[i] + b[i + 2] - ob[i]) / v) - .001);
    for (let y = lo(1, ha, hb); y < hi(1, ha, hb); y++) for (let x = lo(0, wa, wb); x < hi(0, wa, wb); x++) out.push(tile!(`${id}磚${x},${y}`, [oa[0] + x * wa, oa[1] + y * ha, wa, ha], [ob[0] + x * wb, ob[1] + y * hb, wb, hb]));
    return out;
  };

  /* ── 圖案 ── */
  const mix = (a: number, b: number, e: number) => a + (b - a) * e, eases = Array.from({ length: RATIO_STEPS + 1 }, (_, i) => ratioEase(i / RATIO_STEPS));
  const q = kb * P, side = (h: any) => h.side || 'both', split = hasMask && layout !== AROUND;
  const W0 = layout === AROUND ? g0.cw : g0.iw, H0 = layout === AROUND ? g0.ch : g0.ih, W1 = layout === AROUND ? gb.cw : gb.iw, H1 = layout === AROUND ? gb.ch : gb.ih;
  const ends: RatioPose = { box: B, g: gb, image: imageB as Pose, holes: Object.fromEntries(s.holes.map(h => [h.id, [h.x / W0 * W1, h.y / H0 * H1]])), objects: {} };
  const holesA = s.holes.map(h => { const v = s.seen.holes[h.id] ?? [h.x, h.y]; return { ...h, x: v[0], y: v[1] }; }), moved = s.holes.map(h => ({ ...h, x: ends.holes[h.id][0], y: ends.holes[h.id][1] }));
  const holeAt = (id: string, h: any, hb: any, oa: [number, number], ob: [number, number], ink: string | null): RatioNode => {
    const size = s.sizeOf(h), text = isTextHole(s.holeType), str = text ? holeGlyph(s.holeType, s.customText, h) : '', angle = h.angle !== undefined ? h.angle : s.holeAngle;
    const reach = text ? (() => { const i = glyphInk(s.holeType, str, size); return Math.max(size * .75, Math.hypot(i.w, i.h) / 2 + size * .15); })() : size * .8;
    const half = Math.ceil(reach * q) + 3, px = (B[0] + (ob[0] + hb.x) * kb + s.origin[0]) * P, py = (B[1] + (ob[1] + hb.y) * kb + s.origin[1]) * P, x0 = Math.floor(px) - half, y0 = Math.floor(py) - half, n = half * 2 + 1;
    const img = sprites.push({ w: n, h: n, draw: g => {
      const x = px - x0, y = py - y0; g.fillStyle = ink ?? '#000';
      if (text) { drawTextShape(g, s.holeType, str, x, y, size * q, ink ?? '#000', false, angle); return; }
      g.translate(x, y); g.rotate(angle * Math.PI / 180);
      if (ink) fillShapePath(g, s.holeType, 0, 0, size * q);
      else { g.strokeStyle = '#000'; g.lineJoin = 'round'; g.lineWidth = .8 * q; fillShapePath(g, s.holeType, 0, 0, size * q, () => g.stroke()); }
    } }) - 1;
    const b: Rect = [x0 / P - s.origin[0], y0 / P - s.origin[1], n / P, n / P];
    const cxb = B[0] + (ob[0] + hb.x) * kb, cyb = B[1] + (ob[1] + hb.y) * kb, cxa = A[0] + (oa[0] + h.x) * ka, cya = A[1] + (oa[1] + h.y) * ka;
    return { id, img, b, a: [cxa + (b[0] - cxb) * z, cya + (b[1] - cyb) * z, b[2] * z, b[3] * z] };
  };
  /* 發光：跟 collagePatternPaint 的 glowBmp 同一條式子（三段模糊、只留影子），墊在所有圖案底下。
     光只由形狀、字、大小、角度、顏色決定，一樣的共用同一張圖 */
  const amt = s.glow ? glowAmount(glowFromUi(s.glow.amount)) : 0, lights = new Map<string, number>();
  const lightAt = (body: RatioNode, h: any, hb: any, oa: [number, number], ob: [number, number]): RatioNode => {
    const size = s.sizeOf(h), text = isTextHole(s.holeType), str = text ? holeGlyph(s.holeType, s.customText, h) : '', angle = h.angle !== undefined ? h.angle : s.holeAngle, color = s.glow!.color;
    const n = Math.ceil(size * ((text ? .8 : .55) + .21 * amt) * q) * 2 + 8, key = `${str}|${size}|${angle}|${color}`;
    let img = lights.get(key);
    if (img === undefined) { img = sprites.push({ w: n, h: n, draw: g => {
      g.shadowColor = color; g.shadowOffsetX = n * 2; g.fillStyle = color;   // 實心的那顆畫在格子外面，只有影子落在格子裡
      for (const k of [1, 2, 3]) {
        g.shadowBlur = size * q * .045 * k * amt;
        if (text) drawTextShape(g, s.holeType, str, n / 2 - n * 2, n / 2, size * q, color, false, angle);
        else { g.save(); g.translate(n / 2 - n * 2, n / 2); g.rotate(angle * Math.PI / 180); fillShapePath(g, s.holeType, 0, 0, size * q); g.restore(); }
      }
    } }) - 1; lights.set(key, img); }
    const r = n / P / 2, cxb = B[0] + (ob[0] + hb.x) * kb, cyb = B[1] + (ob[1] + hb.y) * kb, cxa = A[0] + (oa[0] + h.x) * ka, cya = A[1] + (oa[1] + h.y) * ka;
    return { id: '光' + body.id, img, a: [cxa - r * z, cya - r * z, r * 2 * z, r * 2 * z], b: [cxb - r, cyb - r, r * 2, r * 2], ...(body.on ? { on: body.on } : null) };
  };
  /** 這顆圖案的顏色是照片：形狀當窗口，裡面鋪磚。pa、pb＝圖案中心對到遮罩上的哪一點 */
  const dress = (n: RatioNode, h: any, hb: any, oa: [number, number], ob: [number, number], pa: [number, number], pb: [number, number]): RatioNode => {
    /* 花色跟著圖案自己的角度轉（網頁是先轉再填色） */
    const around = (r: Rect, o: [number, number], q: any, box: Rect, k: number): Rect => { const x = box[0] + (o[0] + q.x) * k, y = box[1] + (o[1] + q.y) * k; return [x - r[2] / 2, y - r[3] / 2, r[2], r[3]]; };
    if (!tile) return n; const from = (o: [number, number], q: any, p: [number, number], box: Rect, k: number): [number, number] => [box[0] + (o[0] + q.x - p[0]) * k, box[1] + (o[1] + q.y - p[1]) * k];
    return { id: n.id, a: n.a, b: n.b, mask: [{ ...n, id: n.id + '形' }], kids: [{ id: n.id + '轉', a: around(n.a, oa, h, A, ka), b: around(n.b, ob, hb, B, kb), turn: h.angle !== undefined ? h.angle : s.holeAngle, kids: tiles(n.id, n.a, n.b, from(oa, h, pa, A, ka), from(ob, hb, pb, B, kb)) }] };
  };
  const onLight: RatioNode[] = [], overLight: RatioNode[] = [], lit = (list: RatioNode[], lights: RatioNode[], body: RatioNode, h: any, hb: any, oa: [number, number], ob: [number, number]) => { list.push(body); if (amt > 0) lights.push(lightAt(body, h, hb, oa, ob)); };
  const reachOf = (h: any) => s.sizeOf(h) * (isTextHole(s.holeType) ? 1.3 : .75);
  const touches = (h: any, ox: number, oy: number, r: Rect) => { const x = h.x + ox, y = h.y + oy, k = reachOf(h); return x + k > r[0] && x - k < r[0] + r[2] && y + k > r[1] && y - k < r[1] + r[3]; };
  const windows: RatioNode[] = [], onImage: RatioNode[] = [], overImage: RatioNode[] = [], im = (g: Geometry): [number, number] => [g.ix, g.iy], mk = (g: Geometry): [number, number] => [g.mx, g.my];
  for (let i = 0; i < s.holes.length; i++) {
    const h = holesA[i], hb = moved[i], sd = side(h);
    const seed = String(h.id).split('').reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0), ink = tile ? '#000' : isStripeLikeTex(s.patternType) ? (seed % 2 ? s.stripeA : s.stripeB) : s.maskColor;
    const onMask = hasMask && sd !== 'image', show = eases.map(e => { if (!onMask) return 0; if (layout === AROUND) return 1; const k = mix(ka, kb, e), f = (a: number, b: number) => mix(a * ka, b * kb, e) / k; return s.inside({ ...h, x: f(h.x, hb.x), y: f(h.y, hb.y) }, f(ga.mw, gb.mw), f(ga.mh, gb.mh)) ? 1 : 0; });
    /* 遮罩上的圖案超出遮罩就整顆不畫（原本的規則）：半路才進來或出去的，在同一個時間點出現、消失 */
    const seen = show.includes(1), some = show.includes(0) ? { on: show } : null;
    if (seen) windows.push({ ...holeAt(`洞:${h.id}`, h, hb, mk(ga), mk(gb), null), ...some });
    if (split && sd !== 'mask' && (touches(h, ...im(ga), maskRect(ga)) || touches(hb, ...im(gb), maskRect(gb)))) windows.push(holeAt(`洞伸:${h.id}`, h, hb, im(ga), im(gb), null));
    if (sd !== 'mask') lit(onImage, onLight, dress(holeAt(`圖:${h.id}`, h, hb, im(ga), im(gb), ink), h, hb, im(ga), im(gb), [h.x * ga.mw / ga.iw, h.y * ga.mh / ga.ih], [hb.x * gb.mw / gb.iw, hb.y * gb.mh / gb.ih]), h, hb, im(ga), im(gb));
    if (split && seen && (touches(h, ...mk(ga), imageRect(ga)) || touches(hb, ...mk(gb), imageRect(gb)))) lit(onImage, onLight, { ...dress(holeAt(`圖伸:${h.id}`, h, hb, mk(ga), mk(gb), ink), h, hb, mk(ga), mk(gb), [h.x, h.y], [hb.x, hb.y]), ...some }, h, hb, mk(ga), mk(gb));
    if (layout === AROUND && sd !== 'image') lit(overImage, overLight, dress(holeAt(`疊:${h.id}`, h, hb, mk(ga), mk(gb), tile ? '#000' : s.maskColor), h, hb, mk(ga), mk(gb), [h.x, h.y], [hb.x, hb.y]), h, hb, mk(ga), mk(gb));
  }
  /* 連線：跟 collagePatternPaint 的 linksFor 同一條規則。誰連誰看當下的位置，路上可能會換 → 每一步都算，換掉的在同一個時間點出現、消失 */
  const paint: RatioNode[] = [];
  if (s.link && s.holes.length) {
    const wide: [number, number] = [ga, gb].map((g, i) => Math.max(1, Math.min(g.cw, g.ch) * .0035 * .95) * (i ? kb : ka)) as [number, number], dash = s.link.dash;
    const when = (list: number[]) => { const out = new Map<string, { a: number; b: number; on: number[] }>();
      eases.forEach((e, t) => { const k = mix(ka, kb, e), f = (a: number, b: number) => mix(a * ka, b * kb, e) / k, now = list.map(i => ({ i, x: f(holesA[i].x, moved[i].x), y: f(holesA[i].y, moved[i].y), r: s.sizeOf(holesA[i]) / 2 }));
        for (const [p, q] of linkEdges(now)) { if (now.some(h => h.i !== p.i && h.i !== q.i && segDist(h.x, h.y, p.x, p.y, q.x, q.y) <= h.r)) continue;
          const id = `${p.i}-${q.i}`;   /* 從哪一頭畫起也算：虛線的空格是從起點數的 */ let v = out.get(id); if (!v) out.set(id, v = { a: p.i, b: q.i, on: eases.map(() => 0) }); v.on[t] = 1; } });
      return [...out.values()]; };
    const line = (id: string, v: { a: number; b: number; on: number[] }, oa: [number, number], ob: [number, number], color: string): RatioNode => {
      const at = (hs: any[], box: Rect, o: [number, number], k: number) => [v.a, v.b].flatMap(i => [box[0] + (o[0] + hs[i].x) * k, box[1] + (o[1] + hs[i].y) * k]);
      return { id: `線${id}:${s.holes[v.a].id}>${s.holes[v.b].id}`, a: [0, 0, 0, 0], b: [0, 0, 0, 0], ...(v.on.includes(0) ? { on: v.on } : null),
        lines: { a: [at(holesA, A, oa, ka)], b: [at(moved, B, ob, kb)], dash: dash ? [wide[0] * 3, wide[1] * 3] : [0, 0], gap: dash ? [wide[0] * 4, wide[1] * 4] : [0, 0], wide, round: !dash, color } };
    };
    /* 線也用遮罩的照片上色：全部的線合成一個窗口，磚從那一塊的左上角鋪起 */
    const wear = (id: string, list: RatioNode[], a: Rect, b: Rect): RatioNode[] => !tile || s.link!.color || !list.length ? list : [{ id, a, b, mask: list, kids: tiles(id, a, b, [a[0], a[1]], [b[0], b[1]]) }];
    const ids = s.holes.map((_, i) => i), color = s.link.color ?? s.maskColor;
    /* 線的光：三段模糊疊起來（跟 glowPass 同一組數字），墊在線底下。同時出現的線合成一個圖層，每段只模糊一次 */
    const shine = (list: RatioNode[], id: string): RatioNode[] => {
      if (!(amt > 0)) return []; const groups = new Map<string, RatioNode[]>(); for (const n of list) { const k = n.on?.join('') ?? ''; groups.set(k, [...groups.get(k) ?? [], n]); }
      return [...groups].flatMap(([k, ns]) => [1, 2, 3].map(m => ({ ...ns[0], id: `線光${id}${m}:${k}`, lines: { ...ns[0].lines!, a: ns.map(n => n.lines!.a[0]), b: ns.map(n => n.lines!.b[0]), color: s.link!.color ? nearestGlowSwatch(s.link!.color) : s.glow!.color, blur: [wide[0] * 3 * m * .9, wide[1] * 3 * m * .9] as [number, number] } })));
    };
    const onLines = when(ids.filter(i => side(s.holes[i]) !== 'mask')).map(v => line('圖', v, im(ga), im(gb), color)); onImage.unshift(...wear('連線的照片', onLines, RA(...imageRect(ga)), RB(...imageRect(gb)))); onLight.push(...shine(onLines, '圖'));
    if (hasMask) {
      const list = when(ids.filter(i => side(s.holes[i]) !== 'image'));
      if (layout === AROUND) { const over = list.map(v => line('疊', v, mk(ga), mk(gb), color)); overImage.unshift(...wear('疊著的連線的照片', over, RA(...maskRect(ga)), RB(...maskRect(gb)))); overLight.push(...shine(over, '疊')); }
      const inMask = layout === AROUND ? null : ids.map(i => eases.map(e => { const k = mix(ka, kb, e), f = (a: number, b: number) => mix(a * ka, b * kb, e) / k; return s.inside({ ...holesA[i], x: f(holesA[i].x, moved[i].x), y: f(holesA[i].y, moved[i].y) }, f(ga.mw, gb.mw), f(ga.mh, gb.mh)); }));
      for (const v of list) { if (inMask) v.on = v.on.map((o, t) => o && inMask[v.a][t] && inMask[v.b][t] ? 1 : 0); if (!v.on.includes(1)) continue; (s.link.color ? paint : windows).push(line('洞', v, mk(ga), mk(gb), s.link.color ?? '#000')); }
    }
    if (onImage.length + overImage.length + windows.length + paint.length > 1200) return '圖案和連線太多';
  }
  onImage.unshift(...onLight); overImage.unshift(...overLight);   // 光全部在最底下，再來才是圖案

  /* ── 色塊 ── */
  const block = hasMask ? cut('色塊', RA(...maskRect(ga)), RB(...maskRect(gb)), { clip: true, color: s.maskColor, kids: [] }) : null;
  if (block && tile && !isStripeLikeTex(s.patternType)) block.kids!.push(tile('遮罩照片', RA(...maskRect(ga)), RB(...maskRect(gb))));
  if (block && s.patternType === 'gingham') {
    /* 格紋（跟 paintGinghamAt 同一條規則）：直條、橫條各一張細長的圖拉開，交叉的那幾格＝直條只從橫條的形狀露出來。
       直向排幾條跟著長寬比走，路上會換：每種條數各一組，在同一個時間點換 */
    const angle = gingAngleUi(s.stripeDir) / 100 * 90, tilt = angle > .01, S = tilt ? 1 : 0, { n } = stripeBand(1, s.stripeN), T = 8, ends2 = [block.a, block.b], mid = ends2.map(r => [r[0] + r[2] / 2, r[1] + r[3] / 2]), diag = ends2.map(r => Math.hypot(r[2], r[3]));
    const at = eases.map(e => { const w = mix(block.a[2], block.b[2], e), h = mix(block.a[3], block.b[3], e), ny = Math.max(1, Math.round(h / (w / n))), D = Math.hypot(w, h); return { ny, k: S * Math.ceil((D - w) / 2 / (w / n) / 2) * 2, m: S * Math.ceil((D - h) / 2 / (h / ny) / 2) * 2 }; });
    const K = Math.max(0, ...at.map(v => v.k)), nx = n + K * 2, around = (i: number, w: number, h: number): Rect => [mid[i][0] - w / 2, mid[i][1] - h / 2, w, h], wide = [0, 1].map(i => ends2[i][2] / n * nx);
    /** 細長的那一邊放大到兩倍多，圖邊的漸淡永遠在看不到的地方 */
    const strip = (count: number, size: number, alpha: number, flat: boolean) => { const px = Math.max(1, Math.round(size * P)), u = px / count; return sprites.push({ w: flat ? T : px, h: flat ? px : T, draw: g => { g.globalAlpha = alpha; g.fillStyle = s.stripeA; for (let i = 1; i < count; i += 2) if (flat) g.fillRect(0, i * u, T, u); else g.fillRect(i * u, 0, u, T); } }) - 1; };
    const vr = [0, 1].map(i => around(i, wide[i], diag[i] * 2.4)), half = strip(nx, wide[1], .5, false), full = strip(nx, wide[1], 1, false), room = [0, 1].map(i => tilt ? around(i, wide[i], diag[i]) : [...ends2[i]] as Rect);
    const inner: RatioNode[] = [{ id: '格紋直', img: half, a: vr[0], b: vr[1] }], cross: RatioNode[] = [];
    for (const ny of [...new Set(at.map(v => v.ny))]) {
      const on = at.map(v => v.ny === ny ? 1 : 0), when = on.includes(0) ? { on } : null, rows = ny + Math.max(...at.filter(v => v.ny === ny).map(v => v.m)) * 2, tall = [0, 1].map(i => ends2[i][3] / ny * rows), r = [0, 1].map(i => around(i, Math.max(diag[i], wide[i]) * 2.4, tall[i]));
      inner.push({ id: `格紋橫${ny}`, img: strip(rows, tall[1], .5, true), a: r[0], b: r[1], ...when });
      cross.push({ id: `格紋交${ny}`, a: room[0], b: room[1], ...when, kids: [{ id: `格紋交直${ny}`, img: full, a: vr[0], b: vr[1] }], mask: [{ id: `格紋交橫${ny}`, img: strip(rows, tall[1], 1, true), a: r[0], b: r[1] }] });
    }
    block.color = s.stripeB; block.kids!.push({ id: '格紋', a: room[0], b: room[1], ...(tilt ? { turn: angle } : null), kids: [...inner, ...cross] });
  } else if (block && s.patternType === 'stripe') {
    const w = Math.max(1, Math.round(block.b[2] * P)), h = Math.max(1, Math.round(block.b[3] * P));
    block.kids!.push({ id: '條紋', a: [...block.a], b: [...block.b], img: sprites.push({ w, h, draw: g => paintStripesRect(g, w, h, s.stripeN, s.stripeDir === 'h' ? 'h' : 'v', s.stripeA, s.stripeB) }) - 1 });
  } else if (block && s.patternType !== 'none') {
    const gap = (40 + s.dotGap) * s.gs, size = (5 + s.dotSize / 100 * 15) * s.gs / 2, sq = maskTextureScale(s.dotSquash), dy = gap * Math.sqrt(3) / 2;
    const rOf = (g: Geometry) => spacedTextureRadius(size, gap, s.gs, g.mw, g.mh, s.patternType), ra = rOf(ga), rb = rOf(gb);
    const half = Math.ceil(rb * 1.5 * q) + 2, n = half * 2, img = sprites.push({ w: n, h: n, draw: g => { g.fillStyle = s.dotColor; g.translate(half, half); g.scale(sq.x, sq.y); patternGlyph(g, s.patternType, 0, 0, rb * q); } }) - 1;
    const ca = [A[0] + (ga.mx + ga.mw / 2) * ka, A[1] + (ga.my + ga.mh / 2) * ka], cb = [B[0] + (gb.mx + gb.mw / 2) * kb, B[1] + (gb.my + gb.mh / 2) * kb], zr = rb > 0 ? ra * ka / (rb * kb) : 1;
    const rows = Math.ceil(Math.max(ga.mh, gb.mh) / dy) + 2, cols = Math.ceil(Math.max(ga.mw, gb.mw) / gap) + 2;
    const steps = eases.map(e => { const k = mix(ka, kb, e); return { k, w: mix(ga.mw * ka, gb.mw * kb, e), h: mix(ga.mh * ka, gb.mh * kb, e), r: mix(ra * ka, rb * kb, e) }; });
    for (let j = -rows; j <= rows; j++) for (let i = -cols; i <= cols; i++) {
      const x = i * gap + (Math.abs(j) % 2 ? gap / 2 : 0), y = j * dy;
      const on = steps.map(t => { const px = t.w / 2 + x * t.k, py = t.h / 2 + y * t.k, rx = t.r * sq.x, ry = t.r * sq.y;
        return px + rx * 2 < 0 || px - rx * 2 > t.w || py + ry * 2 < 0 || py - ry * 2 > t.h || maskTextureVisibility(s.patternType, px, py, rx, ry, t.w, t.h) <= .500001 ? 0 : 1; });
      if (!on.includes(1)) continue;
      const hb = half / P, ha = hb * zr;
      block.kids!.push({ id: `紋${i},${j}`, img, a: [ca[0] + x * ka - ha, ca[1] + y * ka - ha, ha * 2, ha * 2], b: [cb[0] + x * kb - hb, cb[1] + y * kb - hb, hb * 2, hb * 2], ...(on.includes(0) ? { on } : null) });
      if (block.kids!.length > 900) return '紋理太密';
    }
  }

  /* ── 物件 ── */
  const above: RatioNode[] = [], under: RatioNode[] = [];
  for (const o of s.objects) {
    const c0 = s.now.objects[o.id]; if (!c0) return '有物件畫不出來';
    const go = (v: number, was: number, now: number) => Math.min(Math.max(v * now / was, 0), now), c1: [number, number] = ends.objects[o.id] = [go(c0[0], g0.cw, gb.cw), go(c0[1], g0.ch, gb.ch)], ca = s.seen.objects[o.id] ?? c0;
    const xb = B[0] + c1[0] * kb, yb = B[1] + c1[1] * kb, frac = (v: number) => v - Math.round(v), shift: [number, number] = [frac((xb + s.origin[0]) * P - c0[0] * q) / q, frac((yb + s.origin[1]) * P - c0[1] * q) / q];
    const p = o.paint(q, shift); if (!p) return '有物件畫不出來';
    const b: Rect = [xb + (p.at[0] - c0[0] - shift[0]) * kb, yb + (p.at[1] - c0[1] - shift[1]) * kb, p.at[2] * kb, p.at[3] * kb], xa = A[0] + ca[0] * ka, ya = A[1] + ca[1] * ka;
    (o.below ? under : above).push({ id: `物:${o.id}`, b, a: [xa + (b[0] - xb) * z, ya + (b[1] - yb) * z, b[2] * z, b[3] * z], img: sprites.push({ w: p.c.width, h: p.c.height, draw: g => { g.drawImage(p.c, 0, 0); p.c.width = p.c.height = 1; } }) - 1 });
  }
  /* ── 疊起來（順序跟 collageScene 一樣） ── */
  const page = cut('整張', A, B, { clip: true, color: '#0A0A0A', kids: [] }), put = page.kids!;
  const through = block && windows.length ? cut('洞裡的照片', RA(...maskRect(ga)), RB(...maskRect(gb)), { clip: true, color: '#1A1A1A', kids: photos(1), mask: windows }) : null;
  const drawn = paint.length ? cut('遮罩上的連線', RA(...maskRect(ga)), RB(...maskRect(gb)), { clip: true, kids: paint }) : null;   // 選了顏色的線：畫在挖好的洞上面
  if (layout === AROUND) {
    /* 有物件壓在圖案底下時，遮罩上的洞也要在物件上面（跟 collageScene 的 drawMaskHolesOnTop 一樣）；落在照片上的那一半由「疊在照片上」蓋住 */
    const holes = [through, drawn].filter(n => !!n) as RatioNode[];
    if (block) put.push(block); if (!under.length) put.push(...holes);
    put.push(picture, ...under); if (under.length) put.push(...holes);
    put.push(cut('疊在照片上', RA(...imageRect(ga)), RB(...imageRect(gb)), { clip: true, kids: overImage }), ...onImage);
  } else {
    put.push(picture); if (block) put.push(block); put.push(...under); if (through) put.push(through); if (drawn) put.push(drawn);
    if (split) put.push(cut('照片上的圖案', RA(...imageRect(ga)), RB(...imageRect(gb)), { clip: true, kids: onImage })); else put.push(...onImage);
  }
  put.push(...above);
  /* 每張照片一路上看得到的範圍（0～1）：原生只畫這一塊，格子只露出一角的大照片不用整張畫 */
  const trim = (n: RatioNode, over: RatioNode[]) => {
    if (n.plate) {
      let l = 1, t = 1, r = 0, b = 0;
      for (let i = 0; i <= 8; i++) { const e = i / 8, at = (m: RatioNode) => m.a.map((v, j) => v + (m.b[j] - v) * e), p = at(n); let x0 = -1e9, y0 = -1e9, x1 = 1e9, y1 = 1e9;
        for (const m of over) { const c = at(m); x0 = Math.max(x0, c[0]); y0 = Math.max(y0, c[1]); x1 = Math.min(x1, c[0] + c[2]); y1 = Math.min(y1, c[1] + c[3]); }
        if (x1 > x0 && y1 > y0) { l = Math.min(l, (x0 - p[0]) / p[2]); t = Math.min(t, (y0 - p[1]) / p[3]); r = Math.max(r, (x1 - p[0]) / p[2]); b = Math.max(b, (y1 - p[1]) / p[3]); } }
      /* 多留 2%；交界多伸出去的那一點點可以超出照片（用邊緣的顏色補），最多 3 點 */
      const e = .02, w = Math.min(n.a[2], n.b[2]), h = Math.min(n.a[3], n.b[3]), lo = (v: number, size: number) => v < 0 ? Math.max(v, -3 / size) : Math.max(0, v - e), hi = (v: number, size: number) => v > 1 ? Math.min(v, 1 + 3 / size) : Math.min(1, v + e);
      if (r > l && b > t) { l = lo(l, w); t = lo(t, h); n.plate.crop = [l, t, hi(r, w) - l, hi(b, h) - t]; } else n.plate.crop = [0, 0, 0, 0];
    }
    n.kids?.forEach(k => trim(k, n.clip ? [...over, n] : over));
  };
  trim(page, []);
  return { nodes: [page], sprites, start: s.seen, end: ends, more };
}

/** 所有小圖排進一張（省傳檔次數）。at＝每張在大圖裡的像素範圍 */
export function packRatio(sprites: RatioPlan['sprites'], make: (w: number, h: number) => HTMLCanvasElement, ctx: (c: HTMLCanvasElement) => CanvasRenderingContext2D | null): { canvas: HTMLCanvasElement; at: Rect[] } | null {
  const gap = 2, order = sprites.map((_, k) => k).sort((a, b) => sprites[b].h - sprites[a].h), least = Math.max(1024, ...sprites.map(s => s.w + gap * 2));
  /* 大的先放，剩下的空位（大圖右邊、下面）繼續塞小的 */
  const lay = (W: number) => { const at: Rect[] = [], free: Rect[] = [[gap, gap, W - gap, 4096 - gap]]; let H = 0;
    for (const i of order) { const w = sprites[i].w + gap, h = sprites[i].h + gap; let k = -1;
      free.forEach((f, j) => { if (f[2] >= w && f[3] >= h && (k < 0 || f[1] < free[k][1] || f[1] === free[k][1] && f[0] < free[k][0])) k = j; });
      if (k < 0) return { at, W, H: Infinity };
      const f = free.splice(k, 1)[0]; at[i] = [f[0], f[1], sprites[i].w, sprites[i].h]; H = Math.max(H, f[1] + h);
      free.push([f[0] + w, f[1], f[2] - w, h], [f[0], f[1] + h, f[2], f[3] - h]); }
    return { at, W, H }; };
  /* 幾種寬度都排排看，挑最省的：大小差很多的物件排在窄窄一條裡會浪費一大半，以前因此超過上限、整個退回網頁畫 */
  const best = [1, 1.15, 1.3, 1.5, 1.75, 2, 3, 4].map(k => Math.ceil(least * k)).filter(w => w <= 4096).map(lay).filter(l => l.H <= 4096 && l.W * l.H <= 12_000_000).sort((a, b) => a.W * a.H - b.W * b.H)[0];
  if (!best) return null; const { at, W, H } = best;
  const canvas = make(W, H), g = ctx(canvas); if (!g) return null;
  sprites.forEach((s, i) => { const r = at[i]; g.save(); g.beginPath(); g.rect(r[0], r[1], r[2], r[3]); g.clip(); g.translate(r[0], r[1]); s.draw(g); g.restore(); });
  return { canvas, at };
}

/** 走到一半（0～1，已經過曲線）時畫成一張：只給比對測試用，規則跟原生一樣 */
export function paintRatioPlan(g: CanvasRenderingContext2D, nodes: RatioNode[], e: number, scale: number, sheet: { canvas: HTMLCanvasElement; at: Rect[] }, photo: (i: number) => CanvasImageSource, step = Math.round(e * RATIO_STEPS)) {
  const box = (n: RatioNode) => n.a.map((v, i) => (v + (n.b[i] - v) * e) * scale) as Rect;
  const one = (g: CanvasRenderingContext2D, n: RatioNode) => {
    if (n.on && !n.on[step]) return; const r = box(n);
    if (n.lines) {
      const q = n.lines, m = (v: [number, number]) => (v[0] + (v[1] - v[0]) * e) * scale; g.save(); g.strokeStyle = q.color; g.lineWidth = m(q.wide); g.lineCap = q.round ? 'round' : 'butt'; g.setLineDash(q.dash[1] > 0 ? [m(q.dash), m(q.gap)] : []); if (q.blur) { g.shadowColor = q.color; g.shadowBlur = m(q.blur); }
      q.a.forEach((v, i) => { const c = v.map((x, j) => (x + (q.b[i][j] - x) * e) * scale); if (!i) g.beginPath(); g.moveTo(c[0], c[1]); g.lineTo(c[2], c[3]); }); g.stroke(); g.restore(); return;
    }
    if (n.mask) {
      const c = document.createElement('canvas'); c.width = g.canvas.width; c.height = g.canvas.height; const k = c.getContext('2d')!, now = g.getTransform(); k.setTransform(now); one(k, { ...n, mask: undefined });
      const m = document.createElement('canvas'); m.width = c.width; m.height = c.height; const mg = m.getContext('2d')!; mg.setTransform(now); n.mask.forEach(x => one(mg, x)); k.setTransform(1, 0, 0, 1, 0, 0); k.globalCompositeOperation = 'destination-in'; k.drawImage(m, 0, 0); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c, 0, 0); g.restore(); return;
    }
    g.save(); if (n.turn) { const x = r[0] + r[2] / 2, y = r[1] + r[3] / 2; g.translate(x, y); g.rotate(n.turn * Math.PI / 180); g.translate(-x, -y); } if (n.clip) { g.beginPath(); g.rect(...r); g.clip(); }
    if (n.color) { g.fillStyle = n.color; g.fillRect(...r); }
    if (n.img !== undefined) g.drawImage(sheet.canvas, ...sheet.at[n.img], ...r);
    if (n.plate) { const c = n.plate.crop, x = 3 * scale; if (c[0] < 0 || c[1] < 0 || c[0] + c[2] > 1 || c[1] + c[3] > 1) g.drawImage(photo(n.plate.photo), r[0] - x, r[1] - x, r[2] + x * 2, r[3] + x * 2); g.drawImage(photo(n.plate.photo), ...r); }
    n.kids?.forEach(k => one(g, k)); g.restore();
  };
  nodes.forEach(n => one(g, n));
}

/* 跨頁拼圖切換頁面比例、直式橫式的動畫（12/29 使用者：比例動畫要純原生）：
   把整排頁面拆成一件一件（每一頁的底、每張照片、佈局的每一格、文字、虛線、分割線），各自說明「從哪裡、到哪裡」，
   交給原生用同一個時鐘、同一條曲線一起動（ABAICrossRide.swift，圖層跟創意拼圖共用 ABAICollageRatio）。動的時候完全不經過網頁。
   這支只算位置，不碰 React、不碰原生。座標一律是預覽區裡的 CSS 點。 */
import type { Rect } from './ratioStage';

export const CROSS_RIDE_MS = 320;
/** 先快後慢（三次方），跟以前網頁那條 1-(1-t)³ 完全相同，只是寫成系統動畫看得懂的四個數字 */
export const CROSS_RIDE_CURVE = [1 / 3, 1, 2 / 3, 1] as const;

export type CrossNode = {
  id: string; a: Rect; b: Rect; clip?: boolean; color?: string; img?: number;
  /** a、b 說的是整件東西，圖只有其中這一塊（0～1，可以超出） */ crop?: Rect;
  /** 圓角：開始、結束 */ radius?: [number, number]; /** 固定的旋轉角度（度，繞自己的中心） */ turn?: number; shade?: boolean;
  /** 虛線：粗細永遠一個點 */ lines?: { a: number[][]; b: number[][]; dash: [number, number]; color: string };
  kids?: CrossNode[];
};
/** 一件會動的東西。place＝整件的框（沒轉的樣子），ink＝真正有顏色的範圍（整件的幾分之幾） */
export type CrossPart = {
  id: string; place: Rect; ink: Rect;
  /** 佈局的一格：只從這個框露出來；color＝空格的底色（沒有圖） */ cell?: Rect; radius?: number; color?: string;
  lines?: number[][]; dash?: number; ink2?: string;
  /** 貼著整排頁面外緣時，邊上的顏色往外延伸一點，移動途中才不會透出頁面底色 */ seal?: boolean;
};
export type CrossThing = { id: string; z: number; place: Rect; /** 只有「一格一格拆開」的佈局才有 */ rot?: number; parts: CrossPart[] };
export type CrossLook = {
  /** 預覽區多大 */ w: number; h: number; strip: Rect;
  pages: { id: string; color: string; pattern?: 'fill' | 'width'; patternKey?: string }[];
  things: CrossThing[]; controls: Record<string, [number, number]>;
};
export type CrossSprite = { w: number; h: number; draw: (g: CanvasRenderingContext2D) => boolean };
export type CrossPlan = { nodes: CrossNode[]; sprites: CrossSprite[]; controls: Record<string, [number, number, number, number]> };

const mix = (a: number, b: number, e: number) => a + (b - a) * e;
export const mixRect = (a: Rect, b: Rect, e: number) => a.map((v, i) => mix(v, b[i], e)) as Rect;
/** 視窗 win 在 place 裡是哪一塊（0～1） */
const within = (win: Rect, place: Rect): Rect => [(win[0] - place[0]) / place[2], (win[1] - place[1]) / place[3], win[2] / place[2], win[3] / place[3]];
const hull = (a: Rect, b: Rect): Rect => { const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]); return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y]; };
const cross = (a: Rect, b: Rect): Rect | null => { const x = Math.max(a[0], b[0]), y = Math.max(a[1], b[1]), w = Math.min(a[0] + a[2], b[0] + b[2]) - x, h = Math.min(a[1] + a[3], b[1] + b[3]) - y; return w > 1e-6 && h > 1e-6 ? [x, y, w, h] : null; };

/** 途中又按了別的比例：每一件從「現在在哪裡」接著走 */
export function crossNow(nodes: CrossNode[], e: number) {
  const at = new Map<string, Rect>(), walk = (list: CrossNode[]) => { for (const n of list) { at.set(n.id, mixRect(n.a, n.b, e)); if (n.kids) walk(n.kids); } };
  walk(nodes); return at;
}

/** 把最靠邊那排像素往外延伸到圖的邊（inner＝照片真正的邊在第幾個像素） */
function seal(g: CanvasRenderingContext2D, w: number, h: number, inner: { l?: number; t?: number; r?: number; b?: number }) {
  const m = g.getTransform(), ox = m.e, oy = m.f, c = g.canvas; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false; g.globalCompositeOperation = 'copy';
  const copy = (sx: number, sy: number, sw: number, sh: number, x: number, y: number, W: number, H: number) => { if (W < 1 || H < 1) return; g.save(); g.beginPath(); g.rect(ox + x, oy + y, W, H); g.clip(); g.globalCompositeOperation = 'source-over'; g.clearRect(ox + x, oy + y, W, H); g.drawImage(c, ox + sx, oy + sy, sw, sh, ox + x, oy + y, W, H); g.restore(); };
  if (inner.l !== undefined) copy(inner.l + 1, 0, 1, h, 0, 0, inner.l + 1, h);
  if (inner.r !== undefined) copy(inner.r - 2, 0, 1, h, inner.r - 1, 0, w - inner.r + 1, h);
  if (inner.t !== undefined) copy(0, inner.t + 1, w, 1, 0, 0, w, inner.t + 1);
  if (inner.b !== undefined) copy(0, inner.b - 2, w, 1, 0, inner.b - 1, w, h - inner.b + 1);
  g.restore();
}

export type CrossPaint = {
  /** 把這一件的 rect 這一塊（換好比例之後的預覽區座標）畫成 w×h 像素；畫不出來回 false */
  part(thing: CrossThing, part: CrossPart, rect: Rect, w: number, h: number, g: CanvasRenderingContext2D): boolean;
  /** 頁面底紋：以頁面為準的 rect（0～1 倍頁寬） */
  pattern(page: number, w: number, h: number, g: CanvasRenderingContext2D): boolean;
};
/** a＝切換前、b＝切換後量到的樣子；now＝動到一半時每一件現在的位置 */
export function planCross(a: CrossLook, b: CrossLook, o: { dpr: number; seam: number; seamColor: string; now?: Map<string, Rect>; paint: CrossPaint }): CrossPlan | string {
  const D = o.dpr, sprites: CrossSprite[] = [], view: Rect = [0, 0, b.w, b.h], from = (id: string, r: Rect) => o.now?.get(id) ?? r;
  if (a.pages.length !== b.pages.length || a.pages.some((p, i) => p.id !== b.pages[i].id)) return '頁面不同';
  const n = b.pages.length, SA = from('整排', a.strip), SB = b.strip, off = (p: Rect, q: Rect) => { const l = p[0] + p[2] < 0 && q[0] + q[2] < 0, r = p[0] > b.w && q[0] > b.w; return l || r; };
  const pageAt = (s: Rect, i: number): Rect => [s[0] + i * s[2] / n, s[1], s[2] / n, s[3]];
  const kids: CrossNode[] = [], patterns = new Map<string, number>();

  /* ── 每一頁的底 ── */
  for (let i = 0; i < n; i++) {
    const p = b.pages[i], id = `頁:${p.id}`, pa = from(id, pageAt(a.strip, i)), pb = pageAt(SB, i), page: CrossNode = { id, a: pa, b: pb, color: p.color, clip: !!p.pattern };
    kids.push(page); if (!p.pattern || off(pa, pb)) continue;
    /* 條紋：條數不變，跟著頁面一起拉。圓點、星星、愛心：大小照頁寬、從頁面正中央往外鋪，所以整片等比例縮放，多出來的高度也先鋪好 */
    const high = p.pattern === 'fill' ? pb[3] : Math.max(pa[3] / pa[2], pb[3] / pb[2]) * pb[2], tall = (q: Rect): Rect => p.pattern === 'fill' ? q : [q[0], q[1] + q[3] / 2 - high * q[2] / pb[2] / 2, q[2], high * q[2] / pb[2]];
    const w = Math.max(1, Math.round(pb[2] * D)), h = Math.max(1, Math.round(high * D)), key = `${p.patternKey}|${w}x${h}`; let img = patterns.get(key);
    if (img === undefined) { img = sprites.push({ w, h, draw: g => o.paint.pattern(i, w, h, g) }) - 1; patterns.set(key, img); }
    page.kids = [{ id: `紋:${p.id}`, a: tall(pa), b: tall(pb), img }];
  }

  /* ── 上面的每一件東西（由下往上） ── */
  const before = new Map(a.things.map(t => [t.id, t]));
  for (const t of [...b.things].sort((x, y) => x.z - y.z)) {
    const old = before.get(t.id); if (!old || old.parts.length !== t.parts.length) return '東西不一樣了';
    const list: CrossNode[] = [], ta = from(`組:${t.id}`, old.place), turned = !!t.rot;
    for (let i = 0; i < t.parts.length; i++) {
      const q = t.parts[i], p = old.parts[i]; if (p.id !== q.id) return '東西不一樣了';
      if (q.lines) {
        if (!p.lines || p.lines.length !== q.lines.length) return '空格的虛線不一樣了';
        list.push({ id: q.id, a: [0, 0, 0, 0], b: [0, 0, 0, 0], lines: { a: p.lines, b: q.lines, dash: [p.dash ?? 3, q.dash ?? 3], color: q.ink2 ?? '#FFFFFF1A' } }); continue;
      }
      const holder = q.cell && p.cell ? { id: `格:${q.id}`, a: from(`格:${q.id}`, p.cell), b: q.cell, clip: true, radius: [p.radius ?? 0, q.radius ?? 0] as [number, number] } as CrossNode : null;
      if (holder && !turned && off(holder.a, holder.b)) continue;
      if (q.color) { if (holder) list.push({ ...holder, clip: false, color: q.color }); continue; }
      const pa = from(q.id, p.place), pb = q.place; if (pa[2] < .01 || pb[2] < .01 || pa[3] < .01 || pb[3] < .01) continue;
      /* 途中看得到的只有這一塊：頭尾各看得到哪裡，合起來就是（兩邊都是等速走，中間不會超出） */
      let see: Rect | null = q.ink; if (holder) see = cross(see, hull(within(holder.a, pa), within(holder.b, pb)));
      if (see && !turned) see = cross(see, hull(within(view, pa), within(view, pb))); if (!see) continue;
      const more = Math.min(2, Math.max(1, pa[2] / pb[2])), P = D * more;   // 會越走越小的：照大的那頭畫，路上才不會糊
      /* 貼著整排外緣的邊（頭尾都貼著才算） */
      const tol = 1.5 / D, on = (s: Rect, r: Rect) => [Math.abs(r[0] - s[0]) < tol, Math.abs(r[1] - s[1]) < tol, Math.abs(r[0] + r[2] - s[0] - s[2]) < tol, Math.abs(r[1] + r[3] - s[1] - s[3]) < tol], ea = on(a.strip, p.place), eb = on(SB, pb), edge = q.seal ? eb.map((v, k) => v && ea[k]) : [false, false, false, false];
      /* 四周多留兩個透明像素：邊在圖裡面，慢慢走的時候才不會一格一格跳 */
      const x0 = Math.floor((pb[0] + see[0] * pb[2]) * P) - 2, y0 = Math.floor((pb[1] + see[1] * pb[3]) * P) - 2, x1 = Math.ceil((pb[0] + (see[0] + see[2]) * pb[2]) * P) + 2, y1 = Math.ceil((pb[1] + (see[1] + see[3]) * pb[3]) * P) + 2, w = x1 - x0, h = y1 - y0;
      const rect: Rect = [x0 / P, y0 / P, w / P, h / P], L = pb[0] * P - x0, T = pb[1] * P - y0, R = (pb[0] + pb[2]) * P - x0, B = (pb[1] + pb[3]) * P - y0;
      const img = sprites.push({ w, h, draw: g => {
        if (!o.paint.part(t, q, rect, w, h, g)) return false;
        if (edge.includes(true)) seal(g, w, h, { ...(edge[0] && L > 0 && L < w ? { l: Math.ceil(L) } : null), ...(edge[1] && T > 0 && T < h ? { t: Math.ceil(T) } : null), ...(edge[2] && R > 0 && R < w ? { r: Math.floor(R) } : null), ...(edge[3] && B > 0 && B < h ? { b: Math.floor(B) } : null) });
        return true;
      } }) - 1;
      const pic: CrossNode = { id: q.id, a: pa, b: pb, img, crop: within(rect, pb) };
      list.push(holder ? { ...holder, kids: [pic] } : pic);
    }
    if (turned && list.length) kids.push({ id: `組:${t.id}`, a: ta, b: t.place, turn: t.rot, kids: list.filter(v => !v.lines) }, ...list.filter(v => v.lines)); else kids.push(...list);
  }

  const seams: CrossNode[] = Array.from({ length: n - 1 }, (_, i) => { const id = `線:${i}`, line = (s: Rect): Rect => [s[0] + (i + 1) * s[2] / n - o.seam / 2, s[1], o.seam, s[3]]; return { id, a: from(id, line(a.strip)), b: line(SB), color: o.seamColor }; });
  const controls = Object.fromEntries(Object.entries(b.controls).filter(([id]) => a.controls[id]).map(([id, v]) => [id, [...a.controls[id], ...v] as [number, number, number, number]]));
  return { sprites, controls, nodes: [{ id: '影', a: SA, b: SB, shade: true }, { id: '整排', a: SA, b: SB, clip: true, kids }, ...seams.filter(s => !off(s.a, s.b))] };
}

/** 照片排在一張圖裡；太大張（怕記憶體）回 null，畫不出來回字串 */
export function packCross(sprites: CrossSprite[], make: (w: number, h: number) => HTMLCanvasElement): { canvas: HTMLCanvasElement; at: Rect[] } | string {
  const gap = 2, W = Math.max(512, Math.min(4096, Math.max(...sprites.map(s => s.w + gap * 2), Math.ceil(Math.sqrt(sprites.reduce((n, s) => n + s.w * s.h, 0)) * 1.1)))), at: Rect[] = []; let x = gap, y = gap, row = 0;
  for (const i of sprites.map((_, k) => k).sort((p, q) => sprites[q].h - sprites[p].h)) {
    const s = sprites[i]; if (s.w + gap * 2 > W) return '照片太大張'; if (x + s.w + gap > W) { x = gap; y += row + gap; row = 0; }
    at[i] = [x, y, s.w, s.h]; x += s.w + gap; row = Math.max(row, s.h);
  }
  const H = y + row + gap; if (H > 8192 || W * H > 14_000_000) return '東西太多';
  const canvas = make(W, H), g = canvas.getContext('2d'); if (!g) return '沒有畫布'; let ok = true;
  sprites.forEach((s, i) => { const r = at[i]; g.save(); g.beginPath(); g.rect(...r); g.clip(); g.translate(r[0], r[1]); ok = s.draw(g) && ok; g.restore(); });
  if (!ok) { canvas.width = canvas.height = 1; return '有東西畫不出來'; }
  return { canvas, at };
}

/** 走到一半（0～1，已經過曲線）時畫成一張：只給比對測試用，規則跟原生一樣 */
export function paintCross(g: CanvasRenderingContext2D, nodes: CrossNode[], e: number, scale: number, sheet: { canvas: HTMLCanvasElement; at: Rect[] }) {
  const one = (n: CrossNode) => {
    if (n.shade) return;
    if (n.lines) {
      const { a, b, dash, color } = n.lines, d = mix(dash[0], dash[1], e) * scale; g.save(); g.strokeStyle = color; g.lineWidth = scale; g.setLineDash([d, d]); g.beginPath();
      a.forEach((v, i) => { const p = v.map((x, k) => mix(x, b[i][k], e) * scale); g.moveTo(p[0], p[1]); g.lineTo(p[2], p[3]); }); g.stroke(); g.restore(); return;
    }
    const r = mixRect(n.a, n.b, e).map(v => v * scale) as Rect; g.save();
    if (n.turn) { g.translate(r[0] + r[2] / 2, r[1] + r[3] / 2); g.rotate(n.turn * Math.PI / 180); g.translate(-r[0] - r[2] / 2, -r[1] - r[3] / 2); }
    const round = n.radius ? mix(n.radius[0], n.radius[1], e) * scale : 0, shape = () => { g.beginPath(); if (round > .01) g.roundRect(...r, round); else g.rect(...r); };
    if (n.clip) { shape(); g.clip(); } if (n.color) { shape(); g.fillStyle = n.color; g.fill(); }
    if (n.img !== undefined) { const c = n.crop ?? [0, 0, 1, 1]; g.imageSmoothingQuality = 'high'; g.drawImage(sheet.canvas, ...sheet.at[n.img], r[0] + c[0] * r[2], r[1] + c[1] * r[3], c[2] * r[2], c[3] * r[3]); }
    n.kids?.forEach(one); g.restore();
  };
  nodes.forEach(one);
}

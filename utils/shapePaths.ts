/* 圖形的 SVG 路徑（d 字串）：從 components/GridLayoutTool.tsx 原樣搬出來的純幾何（不碰畫面）。
   網頁照舊用它；原生 App 用 JavaScriptCore 執行同一份（ios/App/App/ABAICore.swift），兩邊永遠同一份來源。 */
import { fancyPathD, isFancyKind } from './fancyShapes';
import { scorePathD, isScoreKind } from './scoreShapes';
import { bubblePathD, isNewBubbleKind } from './bubbleShapes';
import { unionOutlineD } from './pathUnion';
import { puzzlePathD, isPuzzleKind } from './puzzleShapes';
import { HEART_MAIN, HEART_ICON, unitShapeD, hexStarPoints, radialD } from './heartShapes';
import { blurShapeBaseD } from './blurShapes';
import { isFrameShape } from './frameShapes';
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** 選中框的小方塊在哪裡：四個角（track-select8 再加四邊中點） */
export const TRACK_SQUARE_KINDS = new Set(['track-select', 'track-select8']);
export const trackSquareCenters = (kind: string, w: number, h: number): [number, number][] => {
  const c: [number, number][] = [[0, 0], [w, 0], [w, h], [0, h]];
  return kind === 'track-select8' ? [...c, [w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]] : c;
};
/** 選中框的小方塊（每個都是一個封閉的正方形） */
export const trackSquaresD = (kind: string, w: number, h: number, gbw = w, gbh = h) => {
  const hs = Math.min(gbw, gbh) * 0.05;
  const f = (n: number) => Math.round(n * 1000) / 1000;
  return trackSquareCenters(kind, w, h).map(([x, y]) =>
    `M ${f(x - hs)} ${f(y - hs)} L ${f(x + hs)} ${f(y - hs)} L ${f(x + hs)} ${f(y + hs)} L ${f(x - hs)} ${f(y + hs)} Z`).join(' ');
};
export const shapePathD = (
  kind: string, w: number, h: number,
  gridBaseW = w, gridBaseH = h,
  gridDotRadius = Math.min(gridBaseW, gridBaseH) / 160 * 2.325,
  ringReveal = 1,
): string => {
  if(kind.startsWith('mask-'))kind=kind.includes('circle')||kind.includes('feather')?'circle':'square';
  // 霧白邊框的「形狀」就是它的框（選取、點選都照方形）
  if (isFrameShape(kind)) kind = 'square';
  if (kind.startsWith('blur-')) return blurShapeBaseD(kind, w, h, shapePathD);
  if (isPuzzleKind(kind)) return puzzlePathD(kind, w, h);
  /* 對話框：重疊的幾塊合成一條外輪廓（填滿一樣；空心描線才不會出現裡面的線） */
  if (isNewBubbleKind(kind)) return unionOutlineD(bubblePathD(kind, w, h, gridBaseW, gridBaseH), w, h);
  if (isScoreKind(kind)) return scorePathD(kind, w, h);
  if (isFancyKind(kind)) return fancyPathD(kind, w, h, gridBaseW, gridBaseH);
  const a = w / 2, b = h / 2, cx = a, cy = b;
  /* gridBaseW/H 會跟著「等比例縮放」一起變，但四邊擠壓時保持不動。
     因此縮放只會把整張網格等比放大；只有變形才會增加重複單位。 */
  const gbw = Math.max(1, gridBaseW), gbh = Math.max(1, gridBaseH);
  const P = (x: number, y: number) => `${r3(x)} ${r3(y)}`;
  const poly = (pts: [number, number][]) =>
    `M ${P(pts[0][0], pts[0][1])} ${pts.slice(1).map(p => `L ${P(p[0], p[1])}`).join(' ')} Z`;
  /** 正 n 邊形，start 是第一個頂點的角度 */
  const reg = (n: number, start: number) => {
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const t = start + (i / n) * Math.PI * 2;
      pts.push([cx + Math.cos(t) * a, cy + Math.sin(t) * b]);
    }
    return poly(pts);
  };
  { const [sk, sg] = kind.split('~'); if (STITCH_LINE_KINDS.has(sk)) return stitchLineD(sk, w, h, sg === undefined ? undefined : Number(sg)); }
  switch (kind) {
    case 'circle':
    case 'circle-star-dual':
    case 'circle-heart-dual':
    case 'circle-star-cutout':
    case 'circle-heart-cutout':
      // 兩段半橢圓弧接成一圈（單一 A 指令畫不了整圈）
      return `M ${P(0, cy)} A ${r3(a)} ${r3(b)} 0 1 1 ${P(w, cy)} A ${r3(a)} ${r3(b)} 0 1 1 ${P(0, cy)} Z`;
    case 'square':
    case 'square-star-dual':
    case 'square-heart-dual':
    case 'square-star-cutout':
    case 'square-heart-cutout':
      return poly([[0, 0], [w, 0], [w, h], [0, h]]);
    case 'rounded': {
      const r = Math.min(a, b) * 0.28;
      return `M ${P(r, 0)} L ${P(w - r, 0)} Q ${P(w, 0)} ${P(w, r)} `
        + `L ${P(w, h - r)} Q ${P(w, h)} ${P(w - r, h)} `
        + `L ${P(r, h)} Q ${P(0, h)} ${P(0, h - r)} `
        + `L ${P(0, r)} Q ${P(0, 0)} ${P(r, 0)} Z`;
    }
    case 'triangle': {
      // 四邊擠壓必須真正改變路徑本身；三角形直接佔滿當前 w×h，
      // 不能再強制維持正三角形後只在變大的外框裡重新置中。
      return poly([[w / 2, 0], [w, h], [0, h]]);
    }
    case 'diamond':
      return poly([[cx, 0], [w, cy], [cx, h], [0, cy]]);
    /* 弧形四角星：四個尖角之間用往中心彎的曲線連起來（之前十字星按鈕上那個樣子）。 */
    case 'sparkle4':
      return `M ${P(cx, 0)} Q ${P(cx, cy)} ${P(0, cy)} Q ${P(cx, cy)} ${P(cx, h)} Q ${P(cx, cy)} ${P(w, cy)} Q ${P(cx, cy)} ${P(cx, 0)} Z`;
    /* 箭頭：朝右。箭身佔中間 36% 高，箭頭從一半寬開始、撐滿整個高度。
       四邊擠壓時跟著外框一起變形（拉長就是細長箭頭）。 */
    /* 箭頭（單頭／雙頭）。gbw／gbh 是「沒被擠壓過」的原始框（等比例縮放會跟著變，四邊擠壓不會）：
       箭頭先照原始框畫好（箭頭長度＝原始高度的一半），再整支跟著擠壓一起變形 ——
       所以左右擠壓是整支箭頭一起變長變短，箭身只有「箭身長度」滑桿能改。 */
    case 'arrow':
    case 'arrow-double': {
      const n = kind === 'arrow-double' ? 2 : 1;
      const hl0 = Math.min(gbh * 0.5, gbw * (n === 2 ? 0.5 : 1));
      const kx = w / gbw, hl = hl0 * kx;
      if (n === 1) {
        const sx = w - hl;
        return poly([[0, h * 0.32], [sx, h * 0.32], [sx, 0], [w, cy], [sx, h], [sx, h * 0.68], [0, h * 0.68]]);
      }
      return poly([[0, cy], [hl, 0], [hl, h * 0.32], [w - hl, h * 0.32], [w - hl, 0], [w, cy], [w - hl, h], [w - hl, h * 0.68], [hl, h * 0.68], [hl, h]]);
    }
    /* 窄菱形：一樣的四個角，只是左右往內收 —— 直立、細長的那種 */
    case 'diamond-n':
      return poly([[cx, 0], [cx + w * 0.28, cy], [cx, h], [cx - w * 0.28, cy]]);
    case 'pentagon': return reg(5, -Math.PI / 2);
    case 'hexagon': return reg(6, -Math.PI / 2);
    case 'star':
    case 'star-double': {
      const n = 5, inner = 0.42;
      const pts: [number, number][] = [];
      for (let i = 0; i < n * 2; i++) {
        const t = -Math.PI / 2 + (i / (n * 2)) * Math.PI * 2;
        const k = i % 2 ? inner : 1;
        pts.push([cx + Math.cos(t) * a * k, cy + Math.sin(t) * b * k]);
      }
      return poly(pts);
    }
    case 'star-rounded': {
      const pts: [number, number][] = [];
      for (let i = 0; i < 10; i++) {
        const t = -Math.PI / 2 + (i / 10) * Math.PI * 2;
        const k = i % 2 ? 0.42 : 1;
        pts.push([cx + Math.cos(t) * a * k, cy + Math.sin(t) * b * k]);
      }
      /* 只磨圓向外凸出的五個尖角；凹進去的五個轉折仍直接穿過原始頂點，
         因此保持銳利，不會變成十個角都圓的軟星星。 */
      const cut = 0.38;
      const toward = (from: [number, number], to: [number, number]) =>
        [from[0] + (to[0] - from[0]) * cut, from[1] + (to[1] - from[1]) * cut] as [number, number];
      const first = toward(pts[0], pts[pts.length - 1]);
      let d = `M ${P(first[0], first[1])}`;
      for (let i = 0; i < pts.length; i += 2) {
        const tip = pts[i];
        const inner = pts[(i + 1) % pts.length];
        const nextTip = pts[(i + 2) % pts.length];
        const afterTip = toward(tip, inner);
        const beforeNextTip = toward(nextTip, inner);
        d += ` Q ${P(tip[0], tip[1])} ${P(afterTip[0], afterTip[1])}`;
        d += ` L ${P(inner[0], inner[1])} L ${P(beforeNextTip[0], beforeNextTip[1])}`;
      }
      return `${d} Z`;
    }
    case 'star8': {
      const pts: [number, number][] = [];
      for (let i = 0; i < 16; i++) {
        const t = -Math.PI / 2 + (i / 16) * Math.PI * 2;
        const k = i % 2 ? 0.46 : 1;
        pts.push([cx + Math.cos(t) * a * k, cy + Math.sin(t) * b * k]);
      }
      return poly(pts);
    }
    /* 藝術效果「視覺追蹤」裡的兩種框：
       選中框＝方框＋四個角的實心小方塊（track-select8 四邊中間也有）；交叉框＝方框＋兩條對角線。
       小方塊的大小照「沒被擠壓過」的框（gbw／gbh）算，四邊擠壓時維持正方形。
       這是邊框類（只描邊）的圖形：路徑只有方框和每個小方塊的「外框」，
       小方塊的裡面由 fillTrackSquares 另外填滿（不用一大一小兩圈加十字描出來，
       放大之後線條之間就露出縫，看得出是線拼的）。描邊沿著小方塊外框走，跟方框連成一圈。 */
    case 'track-select':
    case 'track-select8': {
      let d = `M 0 0 L ${P(w, 0)} L ${P(w, h)} L ${P(0, h)} Z`;
      return d + ' ' + trackSquaresD(kind, w, h, gbw, gbh);
    }
    case 'track-cross':
      return `M 0 0 L ${P(w, 0)} L ${P(w, h)} L ${P(0, h)} Z M 0 0 L ${P(w, h)} M ${P(w, 0)} L ${P(0, h)}`;
    case 'cloud-oval': {
      // 八瓣橢圓雲：以完全對稱的週期函數建立八個相同圓頂，
      // 谷底刻意加深，讓每一個凸起在小尺寸按鈕上也清楚可辨。
      const n = 96;
      const pts: [number, number][] = [];
      for (let i = 0; i < n; i++) {
        const t = -Math.PI / 2 + (i / n) * Math.PI * 2;
        const radius = 0.76 + 0.24 * Math.cos(8 * t);
        pts.push([cx + Math.cos(t) * a * radius, cy + Math.sin(t) * b * radius]);
      }
      const mid = (p0: [number, number], p1: [number, number]) =>
        [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2] as [number, number];
      const first = mid(pts[pts.length - 1], pts[0]);
      let d = `M ${P(first[0], first[1])}`;
      for (let i = 0; i < n; i++) {
        const next = mid(pts[i], pts[(i + 1) % n]);
        d += ` Q ${P(pts[i][0], pts[i][1])} ${P(next[0], next[1])}`;
      }
      return d + ' Z';
    }
    /* 愛心：主人提供的那張圖的樣子（utils/heartShapes.ts），撐滿整個框 */
    case 'heart':
    case 'heart-double':
      return unitShapeD(HEART_MAIN, 0, 0, w, h, true);
    /* 弧線比較尖、兩瓣比較窄的原本那顆愛心（保留下來當另一個選項） */
    case 'heart-classic':
      return `M ${P(cx, cy - b * 0.25)} `
        + `C ${P(cx + a * 0.6, cy - b)} ${P(cx + a * 1.3, cy - b * 0.1)} ${P(cx, cy + b * 0.9)} `
        + `C ${P(cx - a * 1.3, cy - b * 0.1)} ${P(cx - a * 0.6, cy - b)} ${P(cx, cy - b * 0.25)} Z`;
    /* 舊版圖案按鈕上那顆愛心（lucide 圖示）的樣子 */
    case 'heart-icon':
      return unitShapeD(HEART_ICON, 0, 0, w, h, true);
    /* 虛線星芒、轉圈圈：一根根圓頭膠囊（utils/heartShapes.ts） */
    case 'burst-dash':
    case 'spinner':
      return radialD(kind, cx, cy, a, b);
    /* 六角星：兩個正三角形疊起來 */
    case 'hexstar':
      return poly(hexStarPoints(cx, cy, a, b));
    /* 橢圓：跟圓形同一條路徑 —— 框不是正方形時它自然就是橢圓 */
    case 'ellipse':
      return `M ${P(0, cy)} A ${r3(a)} ${r3(b)} 0 1 1 ${P(w, cy)} A ${r3(a)} ${r3(b)} 0 1 1 ${P(0, cy)} Z`;
    /* 雲朵：平底、上面三個高低不同的圓駝峰。
       控制點是照著畫好的雲量出來的比例（0~1），所以框拉成什麼比例，
       雲就跟著等比例變形，兩邊也剛好貼齊框（0 與 1）。 */
    case 'cloud': {
      const C = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) =>
        `C ${P(x1 * w, y1 * h)} ${P(x2 * w, y2 * h)} ${P(x3 * w, y3 * h)}`;
      return `M ${P(0.196 * w, h)} `
        + `${C(0.065, 1, 0, 0.857, 0, 0.714)} `
        + `${C(0, 0.554, 0.076, 0.429, 0.174, 0.429)} `
        + `${C(0.196, 0.179, 0.326, 0, 0.478, 0)} `
        + `${C(0.630, 0, 0.761, 0.179, 0.783, 0.429)} `
        + `${C(0.913, 0.429, 1, 0.571, 1, 0.732)} `
        + `${C(1, 0.875, 0.924, 1, 0.826, 1)} Z`;
    }
    /* 對話框：橢圓本體，左下角伸出一支尾巴。
       本體佔上面 80%，剩下的 20% 留給尾巴，所以整條路徑剛好塞滿外框。 */
    case 'bubble': {
      const bb = h * 0.80;                        // 橢圓本體的高度
      const bx = w / 2, by = bb / 2;              // 本體的中心
      const ra = w / 2, rb = bb / 2;              // 本體的兩個半徑
      /** 本體上角度 t（度，順時針、0 是最右邊）的那一點 */
      const E = (t: number) => {
        const rad = t * Math.PI / 180;
        return P(bx + ra * Math.cos(rad), by + rb * Math.sin(rad));
      };
      /** 沿著本體從現在的位置畫到角度 t（large＝要不要走大的那一段弧） */
      const A = (t: number, large: 0 | 1) => `A ${r3(ra)} ${r3(rb)} 0 ${large} 1 ${E(t)}`;
      // 尾巴接在本體左下（115°～137°）—— 接口窄、尖端更靠左，斜得比較明顯
      return `M ${E(0)} ${A(115, 0)} L ${P(w * 0.04, h)} L ${E(137)} ${A(360, 1)} Z`;
    }
    case 'grid-h': {
      const stepY = gbh / 6; // 原密度的一半：初始六條
      let d = '';
      for (let y = stepY / 2; y < h; y += stepY) d += `M 0 ${r3(y)} L ${r3(w)} ${r3(y)} `;
      // 壓得比一個週期更窄時仍保留正中央一條，不會縮到完全消失。
      return d || `M 0 ${r3(h / 2)} L ${r3(w)} ${r3(h / 2)}`;
    }
    case 'grid-cross': {
      const stepX = gbw / 6, stepY = gbh / 6;
      let hd = '', vd = '';
      for (let y = stepY / 2; y < h; y += stepY) hd += `M 0 ${r3(y)} L ${r3(w)} ${r3(y)} `;
      for (let x = stepX / 2; x < w; x += stepX) vd += `M ${r3(x)} 0 L ${r3(x)} ${r3(h)} `;
      return (hd || `M 0 ${r3(h / 2)} L ${r3(w)} ${r3(h / 2)} `)
        + (vd || `M ${r3(w / 2)} 0 L ${r3(w / 2)} ${r3(h)}`);
    }
    case 'grid-frame': {
      /* 初始 6×6。每次以完整格數重新等分，
         所以四邊永遠剛好封口，不會在右側或底部留下比較窄的小格。 */
      const cols = Math.max(1, Math.round((w / gbw) * 6));
      const rows = Math.max(1, Math.round((h / gbh) * 6));
      let d = `M 0 0 H ${r3(w)} V ${r3(h)} H 0 Z `;
      for (let col = 1; col < cols; col++) {
        const x = w * col / cols; d += `M ${r3(x)} 0 L ${r3(x)} ${r3(h)} `;
      }
      for (let row = 1; row < rows; row++) {
        const y = h * row / rows; d += `M 0 ${r3(y)} L ${r3(w)} ${r3(y)} `;
      }
      return d;
    }
    case 'grid-dots':
    case 'grid-dots-staggered':
    case 'grid-dots-fade-diagonal':
    case 'grid-dots-fade': {
      /* 初始固定 8×8。縮放時 w 與 base 同比例變化，數量維持 8×8；
         單邊變形只改 w/h，才會自然增加或減少行列。 */
      const stepX = gbw / 8, stepY = gbh / 8;
      const cols = Math.max(1, Math.floor(w / stepX));
      const rows = Math.max(1, Math.floor(h / stepY));
      let d = '';
      for (let row = 0; row < rows; row++) {
        const y = rows === 1 ? h / 2 : (row + 0.5) * stepY;
        for (let col = 0; col < cols; col++) {
          const x = cols === 1 ? w / 2 : (col + 0.5 + (kind === 'grid-dots-staggered' && row % 2 ? .5 : 0)) * stepX;
          if (x + gridDotRadius > w) continue;
          const fade = kind === 'grid-dots-fade' ? (1 - 0.68 * (x / Math.max(1, w)))
            : kind === 'grid-dots-fade-diagonal' ? 1 - .68 * ((x / Math.max(1, w) + y / Math.max(1, h)) / 2) : 1;
          const rr = gridDotRadius * fade;
          d += `M ${r3(x - rr)} ${r3(y)} A ${r3(rr)} ${r3(rr)} 0 1 0 ${r3(x + rr)} ${r3(y)} A ${r3(rr)} ${r3(rr)} 0 1 0 ${r3(x - rr)} ${r3(y)} Z `;
        }
      }
      return d;
    }
    case 'grid-diag-cross':
    case 'grid-diag': {
      /* 預設斜線數量加倍；變形才在兩端增減完整線段。 */
      const step = Math.max(gbw, gbh) / 4;
      let d = '';
      for (let q = -h; q <= w; q += step) {
        const x1 = Math.max(0, q), y1 = Math.max(0, -q);
        const x2 = Math.min(w, q + h), y2 = Math.min(h, w - q);
        if (Math.hypot(x2 - x1, y2 - y1) > 0.5) {
          d += `M ${r3(x1)} ${r3(y1)} L ${r3(x2)} ${r3(y2)} `;
          if (kind === 'grid-diag-cross') d += `M ${r3(w-x1)} ${r3(y1)} L ${r3(w-x2)} ${r3(y2)} `;
        }
      }
      if (d) return d;
      const q = (w - h) / 2;
      return `M ${r3(Math.max(0, q))} ${r3(Math.max(0, -q))} L ${r3(Math.min(w, q + h))} ${r3(Math.min(h, w - q))}`;
    }
    case 'grid-plus': {
      const sx = gbw / 6, sy = gbh / 6, arm = Math.min(sx, sy) * .36;
      let d = '';
      for (let y = sy / 2; y < h; y += sy) for (let x = sx / 2; x < w; x += sx) {
        d += `M ${P(Math.max(0,x-arm),y)} H ${r3(Math.min(w,x+arm))} M ${P(x,Math.max(0,y-arm))} V ${r3(Math.min(h,y+arm))} `;
      }
      return d;
    }
    case 'grid-orbits': {
      const step = Math.min(gbw,gbh) / 12;
      // 一個圓環就是完整的一個單位。拉長時多露出幾個完整的圓環，絕不露出比短邊還大的圓被裁掉的弧
      const count = Math.max(1, Math.floor(Math.min(w,h) / 2 / step));
      let d = '';
      for (let i = 0; i < count; i++) {
        if (i >= Math.ceil(Math.max(0, Math.min(1, ringReveal)) * count)) continue;
        const r = Math.min(Math.min(w,h)/2, step * (i + 1));
        const angles = [0, Math.PI, Math.PI * 2];
        if (w / 2 < r) { const a = Math.acos(w / 2 / r); angles.push(a, Math.PI-a, Math.PI+a, 2*Math.PI-a); }
        if (h / 2 < r) { const a = Math.asin(h / 2 / r); angles.push(a, Math.PI-a, Math.PI+a, 2*Math.PI-a); }
        angles.sort((a,b)=>a-b);
        for (let j=1;j<angles.length;j++) {
          const a=angles[j-1], b=angles[j], m=(a+b)/2;
          if (Math.abs(r*Math.cos(m))>w/2+.001 || Math.abs(r*Math.sin(m))>h/2+.001) continue;
          d += `M ${P(cx+r*Math.cos(a),cy+r*Math.sin(a))} A ${r3(r)} ${r3(r)} 0 0 1 ${P(cx+r*Math.cos(b),cy+r*Math.sin(b))} `;
        }
      }
      return d;
    }
    case 'grid-chevron': {
      const sx = gbw / 4, sy = gbh / 6;
      let d = '';
      for (let y = sy/2; y < h; y += sy) {
        d += `M 0 ${r3(y)} `;
        for (let x = 0; x < w; x += sx) {
          d += `L ${P(Math.min(w,x+sx/2),Math.min(h,y+sy*.3))} L ${P(Math.min(w,x+sx),y)} `;
        }
      }
      return d;
    }
    case 'wave': {
      // 波長跟高度綁定；只增加寬度時會加入完整波峰，而不是把既有波形拉扁。
      const amp = h * 0.42;
      const count = Math.max(1, Math.round(w / Math.max(1, h * 1.2)));
      const step = w / count;
      let d = `M ${P(0, cy - amp)}`;
      for (let i = 0; i < count; i++) {
        const x = i * step;
        d += ` C ${P(x + step * 0.25, cy - amp)} ${P(x + step * 0.25, cy + amp)} ${P(x + step * 0.5, cy + amp)}`;
        d += ` C ${P(x + step * 0.75, cy + amp)} ${P(x + step * 0.75, cy - amp)} ${P(x + step, cy - amp)}`;
      }
      return d;
    }
    case 'lightning-wave': {
      // 稜角波浪同樣以完整週期增減；每一個週期保持固定的閃電折角比例。
      const count = Math.max(1, Math.round(w / Math.max(1, h * 0.9)));
      const step = w / count;
      // 每一段的水平距離與垂直距離相同，兩條 ±45° 線相交時正好是 90°。
      const amp = Math.min(h * 0.44, step / 4);
      let d = `M ${P(0, cy - amp)}`;
      for (let i = 0; i < count; i++) {
        const x = i * step;
        d += ` L ${P(x + step * 0.5, cy + amp)} L ${P(x + step, cy - amp)}`;
      }
      return d;
    }
    /* 直的對話框：跟 'bubble' 同一個形狀，沿反對角線翻過來 ——
       本體佔右邊 80%，尾巴從左下伸出去、尖端在左邊接近底部的地方 */
    case 'bubble-v': {
      const bb = w * 0.80, ra = h / 2, rb = bb / 2;
      const E = (t: number) => {
        const rad = t * Math.PI / 180;
        return P(w - (bb / 2 + rb * Math.sin(rad)), h - (h / 2 + ra * Math.cos(rad)));
      };
      const A = (t: number, large: 0 | 1) => `A ${r3(rb)} ${r3(ra)} 0 ${large} 0 ${E(t)}`;
      return `M ${E(0)} ${A(115, 0)} L ${P(0, h * 0.96)} L ${E(137)} ${A(360, 1)} Z`;
    }
    case 'bubble-mirror': {
      const bb = h * 0.80, bx = w / 2, by = bb / 2, ra = w / 2, rb = bb / 2;
      const E = (t: number) => {
        const rad = t * Math.PI / 180;
        return P(w - (bx + ra * Math.cos(rad)), by + rb * Math.sin(rad));
      };
      const A = (t: number, large: 0 | 1) => `A ${r3(ra)} ${r3(rb)} 0 ${large} 0 ${E(t)}`;
      return `M ${E(0)} ${A(115, 0)} L ${P(w * 0.96, h)} L ${E(137)} ${A(360, 1)} Z`;
    }
    case 'line':
      return `M ${P(0, cy)} L ${P(w, cy)}`;
    default:
      return poly([[0, 0], [w, 0], [w, h], [0, h]]);
  }
};
export const STITCH_LINE_KINDS = new Set(['stitch-plus', 'stitch-x', 'slash']);
export const stitchGapDefault = (_kind?: string) => 17;
export const stitchPitch = (kind: string, h: number, gapUi: number) =>
  kind === 'slash' ? h * .1 + gapUi / 100 * h : (kind === 'stitch-plus' ? h * .8 : h * .64) + gapUi / 100 * h;
export const stitchLineD = (kind: string, w: number, h: number, gapUi?: number) => {
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const seg = (x1: number, y1: number, x2: number, y2: number) => `M ${r3(x1)} ${r3(y1)} L ${r3(x2)} ${r3(y2)}`;
  const cy = h / 2, a = h * .4, parts: string[] = [];
  const gap = Math.max(0, Math.min(100, gapUi ?? stitchGapDefault(kind))) / 100 * h;
  if (kind === 'slash') {
    // 45° 斜線：間距是相鄰兩條的水平距離
    const pitch = stitchPitch(kind, h, gap / h * 100);
    const span = Math.max(0, w - a * 2), n = Math.max(1, Math.round(span / pitch) + 1), step = n > 1 ? span / (n - 1) : 0;
    for (let i = 0; i < n; i++) { const cx = n > 1 ? a + step * i : w / 2; parts.push(seg(cx - a, cy + a, cx + a, cy - a)); }
    return parts.join(' ');
  }
  // 十字、叉叉：元素大小固定，間距是兩個元素之間空出來的寬，格數取整數平均排滿
  const q = kind === 'stitch-plus' ? a : a * .8;
  const n = Math.max(1, Math.round(w / stitchPitch(kind, h, gap / h * 100))), cell = w / n;
  for (let i = 0; i < n; i++) {
    const cx = cell * (i + .5);
    if (kind === 'stitch-plus') { parts.push(seg(cx, cy - a, cx, cy + a)); parts.push(seg(cx - q, cy, cx + q, cy)); }
    else { parts.push(seg(cx - q, cy - q, cx + q, cy + q)); parts.push(seg(cx - q, cy + q, cx + q, cy - q)); }
  }
  return parts.join(' ');
};

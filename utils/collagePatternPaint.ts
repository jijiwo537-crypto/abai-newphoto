/* 創意拼圖的圖案（挖洞）、發光、連線、遮罩層繪製：從 components/CollageTool.tsx 原封搬出來。
   網頁（CollageTool）跟原生（共用核心 JavaScriptCore＋原生畫布）執行同一份，兩邊畫出來一定一樣。
   元件裡的狀態由呼叫端透過 env 傳進來；這個檔不碰 React。 */
import { selectedPatternOffset, selectedPatternPose, paintSelectedPattern, selectedPatternGlow, blurKey, type SelectedFrame } from './selectedAnimations';
import { LinkGlowTiles } from './linkGlowTiles';
import { shadowOnly } from './stableText';
import { get2dWide } from './colorSpace';
import { scenePixelEdge } from './scenePixelGrid';
import { isImageHole, isTextHole, holeGlyph, drawTextShape as drawTextShapeRaw, drawShapePath, fillShapePath, glowAmount, glowFromUi } from './holeShapes';
import { isStripeLikeTex } from './pattern';
import { AROUND, FULL } from './collageGeometry';
import { hashId } from './collageAnim';


export const drawTextShape: typeof drawTextShapeRaw = (ctx,type,text,x,y,size,fill,out=false,angle=0) =>
  drawTextShapeRaw(ctx,type,text,x,y,size,fill,out,angle,true);


/* ── 連線 ──────────────────────────────────────────────────────────
   每一種圖案都能連線。如果只開放前六種「單一封閉形狀」，理由會是字符類的
   中心點不明確、連起來會像亂畫 —— 但那個中心點的問題已經在 drawTextShape
   裡修掉了（改成對齊字真正的墨水中心），所以字符、數字、漩渦現在也都
   接得準，沒有理由再擋。 */
export const LINK_TYPES: string[] = [];

/** 這種圖案支援連線嗎（空陣列＝全部都支援） */
export const linkableType = (t: string) => LINK_TYPES.length === 0 || LINK_TYPES.includes(t);


/**
 * 每個圖案連到「離它最近、而且這一對還沒被連過」的那一個。
 * 例如離 B 最近的是 A，但 A 已經連過 B 了，B 就往下找第二近的 ——
 * 所以同一對不會被連兩次，線也不會疊在一起。
 */
/** 點到線段的最短距離。用來判斷一條連線有沒有壓到別的圖案 */
export const segDist = (px: number, py: number, x1: number, y1: number, x2: number, y2: number) => {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
};


export const linkEdges = (list: any[]): [any, any][] => {
  const used = new Set<string>();
  const out: [any, any][] = [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    const cands = list
      .map((b, j) => ({ b, j, d: Math.hypot(a.x - b.x, a.y - b.y) }))
      .filter(c => c.j !== i)
      .sort((u, v) => u.d - v.d);
    for (const c of cands) {
      const key = i < c.j ? `${i}-${c.j}` : `${c.j}-${i}`;
      if (used.has(key)) continue;
      used.add(key);
      out.push([a, c.b]);
      break;
    }
  }
  return out;
};


/* 發光用的色票：第一顆是純白，其餘 14 顆是把預設色 #9BD4C3 只轉色相
   （飽和度與亮度完全不動）之後，照色相由小到大排出來的一圈漸層。 */
export const GLOW_BASE = '#9BD4C3';

export const hslToHex = (h: number, sat: number, l: number) => {
  const c = (1 - Math.abs(2 * l - 1)) * sat;
  const hp = ((h % 360) + 360) % 360 / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r1, g1, b1] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x]
    : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = l - c / 2;
  const to = (v: number) => Math.round(Math.max(0, Math.min(1, v + m)) * 255).toString(16).padStart(2, '0');
  return `#${to(r1)}${to(g1)}${to(b1)}`.toUpperCase();
};

export const GLOW_SWATCHES: string[] = (() => {
  const r = parseInt(GLOW_BASE.slice(1, 3), 16) / 255;
  const g = parseInt(GLOW_BASE.slice(3, 5), 16) / 255;
  const b = parseInt(GLOW_BASE.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const l = (mx + mn) / 2;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h0 = 0;
  if (d !== 0) {
    h0 = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  }
  const step = 360 / 14;
  const hues: number[] = [];
  for (let i = 0; i < 14; i++) hues.push((((h0 + i * step) % 360) + 360) % 360);
  hues.sort((a, b2) => a - b2);                    // 照色相排 → 看起來就是一圈漸層
  return ['#FFFFFF', ...hues.map(h => hslToHex(h, sat, l))];
})();


/* 把任意顏色換成「發光色票裡同色系的那一顆」。
   比的是色相：飽和度與亮度一律用色票自己的（那正是發光看起來乾淨的原因），
   幾乎沒有顏色的（灰、白、黑）就配第一顆純白。 */
export const nearestGlowSwatch = (hex: string): string => {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return GLOW_SWATCHES[0];
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 0.06) return GLOW_SWATCHES[0];                 // 幾乎無彩度 → 白
  const hueOf = (rr: number, gg2: number, bb: number, mx2: number, d2: number) =>
    (((mx2 === rr ? 60 * (((gg2 - bb) / d2) % 6) : mx2 === gg2 ? 60 * ((bb - rr) / d2 + 2) : 60 * ((rr - gg2) / d2 + 4)) % 360) + 360) % 360;
  const h0 = hueOf(r, g, b, mx, d);
  let best = GLOW_SWATCHES[1], bestD = 1e9;
  for (let i = 1; i < GLOW_SWATCHES.length; i++) {
    const c = GLOW_SWATCHES[i];
    const r2 = parseInt(c.slice(1, 3), 16) / 255, g2 = parseInt(c.slice(3, 5), 16) / 255, b2 = parseInt(c.slice(5, 7), 16) / 255;
    const m2 = Math.max(r2, g2, b2), n2 = Math.min(r2, g2, b2), d2 = m2 - n2;
    if (d2 < 1e-6) continue;
    const h2 = hueOf(r2, g2, b2, m2, d2);
    const dh = Math.min(Math.abs(h0 - h2), 360 - Math.abs(h0 - h2));
    if (dh < bestD) { bestD = dh; best = c; }
  }
  return best;
};

/** 一次畫面需要的元件狀態（CollageTool 的 renderScene 傳進來） */
export type makePatternPainterEnv = { offs: any; holes: any; animRef: any; getHoleSize: any; moShapeCfgRef: any; maskW: any; moShapeAmpRef: any; glowMode: any; holeGlowColor: any; patternType: any; maskImageState: any; stripeA: any; stripeB: any; maskColor: any; glowLayerRef: any; holeType: any; customText: any; holeGlow: any; glowBmpRef: any; linkMode: any; s: any; isMain: any; viewTRef: any; maxZoomRef: any; linkColor: any; glowLayerCacheRef: any; linkGlowTilesRef: any; linkLightCacheRef: any; linkGlowScratchRef: any; maskHit: any; basePatRef: any; maskKey: any; ctx: any; bCanvas: any; layout: any; maskH: any; iw: any; ih: any; isHoleFullyInsideMask: any; plainMask: any; holeAngle: any; lowerMaskCanvasRef: any; directMaskPhotos: any; vp: any; windowed: any; hasBackdrop: any; regionHold: any; cutMaskCacheKeyRef: any; dirtyPatternRect: any; fCanvas: any };

export function makePatternPainter(env: makePatternPainterEnv) {
  const { offs, holes, animRef, getHoleSize, moShapeCfgRef, maskW, moShapeAmpRef, glowMode, holeGlowColor, patternType, maskImageState, stripeA, stripeB, maskColor, glowLayerRef, holeType, customText, holeGlow, glowBmpRef, linkMode, s, isMain, viewTRef, maxZoomRef, linkColor, glowLayerCacheRef, linkGlowTilesRef, linkLightCacheRef, linkGlowScratchRef, maskHit, basePatRef, maskKey, ctx, bCanvas, layout, maskH, iw, ih, isHoleFullyInsideMask, plainMask, holeAngle, lowerMaskCanvasRef, directMaskPhotos, vp, windowed, hasBackdrop, regionHold, cutMaskCacheKeyRef, dirtyPatternRect, fCanvas } = env;
    const LINK_W = Math.max(1, Math.min(offs.cw, offs.ch) * 0.0035 * 0.95);

    /* 播動態時，每顆圖案都有自己的一格：縮放、位移、旋轉、透明度。
       靜態時一律回「原樣」，所以平常這條完全不影響畫面。
       位移的單位是圖案自己的大小，所以大圖案飄得多、小圖案飄得少。 */
    const holeOrder = new Map<string, number>();
    [...holes].sort((a, b) => (a.x - b.x) || (a.y - b.y)).forEach((h, i) => holeOrder.set(h.id, i));
    type HA = { lab?: SelectedFrame; k: number; x: number; y: number; rot: number; a: number; fx: number; on: boolean; burst: number };
    const holeFrames = new Map<any, HA>();
    const calculateHoleFrame = (h: any): HA => {
      const a = animRef.current;
      if (!a) return { k: 1, x: h.x, y: h.y, rot: 0, a: 1, fx: 1, on: true, burst: 0 };
      const f = a.hole(h, holeOrder.get(h.id) ?? 0);
      const base = getHoleSize(h);
      /* 圖案的波浪不能把整張遮罩切片重採樣：那會在半透明邊緣留下
         一條一條橫向接縫。每顆圖案本來就是獨立單位，直接依它在遮罩中的
         x 位置做同一條連續正弦位移，視覺仍是由左到右的波浪，同時完全
         避免 Safari 動畫格上的切片縫與鋸齒。 */
      const rawShapeMo = moShapeCfgRef.current;
      /* 舊草稿曾經選過圖案波浪時直接遷移成呼吸，不讓已儲存專案又跑回舊效果。 */
      const shapeMo = rawShapeMo.idle === 'grid-wave'
        ? { ...rawShapeMo, idle: 'pattern-breathe' }
        : rawShapeMo;
      /* 常駐波浪是一整群小圖案共用的同一條時間軸。如果 composeMo 為每顆
         圖案加入 hash phase，加上每顆進場結束時間不同，結果相鄰兩顆也在
         不同波形上，看起來像亂飄。現在只讓 x 位置決定波峰／波谷；每顆仍
         是獨立單位、輪廓完全不變，只做自己的垂直位移。 */
      const groupIdleAt = shapeMo.in === 'none' ? 0 : shapeMo.delay + shapeMo.dur;
      const groupIdleT = Math.max(0, (a.t ?? 0) - groupIdleAt);
      const groupAttackP = Math.max(0, Math.min(1, groupIdleT / 0.72));
      /* 進場本身也是波浪時，結尾的 phase=1 與新循環 phase=0 是同一幀，
         不需要再把幅度降回 0；其餘進場才用柔和 attack 接入。 */
      const groupWaveMix = shapeMo.in === 'grid-wave'
        ? 1
        : groupAttackP * groupAttackP * (3 - 2 * groupAttackP);
      const isGroupIdleWave = shapeMo.idle === 'grid-wave' && (a.t ?? 0) >= groupIdleAt;
      const wavePhase = isGroupIdleWave
        ? groupIdleT * shapeMo.speed * 0.22
        : f.gridWave;
      const waveMix = isGroupIdleWave ? groupWaveMix : (f.waveMix ?? 1);
      const waveY = wavePhase === undefined || waveMix <= 1e-5
        ? 0
        : Math.sin((h.x / Math.max(1, maskW) - wavePhase) * Math.PI * 2)
          * Math.min(10, base * 0.065)
          * Math.max(0.15, (moShapeAmpRef.current ?? 50) / 100)
          * waveMix;
      /* 呼吸只改透明度，不位移、不縮放輪廓。每顆以 id 取得固定相位與些微
         不同節奏，畫面每次重播都一致，但相鄰圖案不會一起亮滅。交棒前
         0.72 秒由全亮平滑接入，第一幀和進場最後一幀完全相同。 */
      let patternAlpha = 1;
      if (shapeMo.idle === 'lab-P-L02' && groupIdleT > 0) {
        // 全體圖案共用一個時鐘；從完整顯示開始，等時長地消失、出現。
        patternAlpha = Math.cos(groupIdleT * Math.max(.05, shapeMo.speed) * 3.2) >= 0 ? 1 : 0;
      }
      if (shapeMo.idle === 'pattern-breathe' && f.idleT !== undefined) {
        /* 每顆依自己的隨機 id 取得獨立相位與速度，不再按照相鄰順序刻意
           排列。數值固定於 id，重播時不跳；單顆仍是對稱正弦，因此它自己的
           淡出、淡入時間完全相等。 */
        const rate = 0.82 + (hashId(`${h.id}:rate`) % 3600) / 10000;
        const cycle = Math.max(0.35, shapeMo.speed) * 1.75 * rate;
        /* 每顆速度仍依 id 隨機，但全部從「完整顯示」開始；第一輪便會由 1
           平滑走到 0，而不是從任意相位切進半輪呼吸。 */
        const pulse = (Math.cos(f.idleT * cycle) + 1) / 2;
        const strength = Math.max(0, Math.min(1, shapeMo.amp / 100));
        const attackP = Math.max(0, Math.min(1, f.idleT / 0.28));
        const attack = attackP * attackP * (3 - 2 * attackP);
        patternAlpha = 1 + ((1 - strength * (1 - pulse)) - 1) * attack;
      }
      /* 離開動畫頁：慢慢收回全亮（utils/motionOutro） */
      if (f.calm) patternAlpha += (1 - patternAlpha) * f.calm;
      return {
        lab: f.lab, k: f.k, x: h.x + f.dx * base, y: h.y + f.dy * base + waveY + selectedPatternOffset(f.lab, base), rot: f.rot, a: f.a * patternAlpha, fx: f.fx,
        burst: f.burst || 0,
        // 放射線還在的時候，就算圖案本身還沒亮起來也要留著這一格
        on: (f.k > 0.002 && f.a > 0.004) || (f.burst || 0) > 0.01,
      };
    };

    const hA = (h: any): HA => {
      let frame = holeFrames.get(h);
      if (!frame) { frame = calculateHoleFrame(h); holeFrames.set(h, frame); }
      return frame;
    };

    /* 泡泡破掉的那一圈放射線。以圖案中心為原點往外甩 12 條短線，
       破掉那一瞬間最長最實，接著一邊往外飛一邊變細變淡。
       每顆圖案的起始角度用 id 決定，所以不會整片一模一樣。 */
    const drawBurst = (
      g: CanvasRenderingContext2D, h: any, sz: number, gx: number, gy: number,
      amount: number, stroke: string | CanvasPattern | null,
    ) => {
      if (amount <= 0.01 || sz <= 0 || !stroke) return;
      const N = 12;
      const base = (hashId(h.id) % 360) * Math.PI / 180;
      const grow = 1 - amount;                       // 0（剛破）→ 1（散掉）
      const r0 = sz * (0.55 + grow * 0.75);          // 內端：一路往外飛
      const len = sz * 0.42 * amount;                // 線長：越飛越短
      g.save();
      g.strokeStyle = stroke as any;
      g.globalAlpha = Math.min(1, amount * 1.1);
      g.lineWidth = Math.max(1, sz * 0.06 * amount);
      g.lineCap = 'round';
      g.setLineDash([]);
      g.beginPath();
      for (let i = 0; i < N; i++) {
        // 長短交錯，看起來比較有爆開的感覺
        const ang = base + (i / N) * Math.PI * 2;
        const l = len * (i % 2 === 0 ? 1 : 0.62);
        const c = Math.cos(ang), sn = Math.sin(ang);
        g.moveTo(gx + c * r0, gy + sn * r0);
        g.lineTo(gx + c * (r0 + l), gy + sn * (r0 + l));
      }
      g.stroke();
      g.restore();
    };
    const glowOn = (side: 'image' | 'mask') =>
      (animRef.current && moShapeCfgRef.current.idle === 'lab-P-L04') || glowMode === 'both' || (glowMode === 'mask' && side === 'mask') || (glowMode === 'image' && side === 'image');
    // 與圖形一致，保留使用者選定的光暈色，不按背景改成白色。
    const glowColorOf = (_side: 'image' | 'mask', h?: any) => {
      if (moShapeCfgRef.current.idle !== 'lab-P-L04' || !animRef.current) return holeGlowColor;
      // 發光動畫的每顆光色與本體一致；條紋的兩色仍依圖案 ID 分配。
      if (h && isStripeLikeTex(patternType) && !maskImageState) {
        const seed = String(h.id).split('').reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0);
        return seed % 2 ? stripeA : stripeB;
      }
      return maskColor;
    };
    /* 三層疊起來的濃度不等於一層的濃度：0.2 疊三次會變成 0.49。
       把每一層開三次方根回去，疊完剛好等於本來要的那個值。 */
    const layerAlpha = (a: number) => (a >= 1 ? 1 : 1 - Math.pow(1 - Math.max(0, a), 1 / 3));
    /** 發光自己的常駐動畫（每顆圖案用自己的相位，'blink' 則一律同步） */
    const glowBeat = (h: any) => { if (moShapeCfgRef.current.idle === 'lab-P-L04' && animRef.current) return selectedPatternGlow(hA(h).lab); const an = animRef.current; return an?.glow ? an.glow(h) : 1; };
    const glowBeatLink = (h: any) => { const an = animRef.current; return an?.glowLink ? an.glowLink(h) : 1; };

    /* ── 發光為什麼一定要另外開一層畫 ────────────────────────────────
       canvas 的 shadow 是「本體＋影子」一起畫出來的，沒辦法只要影子。
       上一版直接畫在目標上，本體被後面的填色蓋掉才看不出來 —— 但那是
       「不透明的時候」才成立。進場淡入時圖案只有兩三成透明度，蓋不住，
       於是那個發光顏色的本體就直接露出來了：看起來就是「圖案還沒出現，
       下面的光已經在了」。

       改成畫在一張暫存層上：先疊三段模糊，再用 destination-out 把本體
       「整個挖掉」（挖的時候用滿透明度，跟圖案自己的進場無關），
       剩下的就是純粹的一圈光暈；最後整層貼回去。
       每一顆的透明度在畫進暫存層時就各自帶好了，所以錯開進場也對。 */
    /* ── 發光的暫存層：只做「真的有光的那一塊」那麼大 ──────────────────
       box 是這一趟可能有光的範圍（呼叫端算好，座標系跟 paint 一樣）。

       原本這張暫存層跟整個預覽一樣大（例如 1571×1350＝210 萬像素），
       每畫一格都要把它整張清空、整張再貼回目標。實測那一步就吃掉
       **每次 17.9ms**，是發光會卡的唯一原因（相對地，每顆圖案的光暈
       蓋上去總共只花 2.5ms —— 那個早就被快取解決了）。

       做法：把範圍換算成畫布上的實際像素，暫存層只開那麼大，
       畫的時候整個座標系往回平移，貼回去時再平移回原位。
       範圍外本來就是全透明、貼上去也不會有任何改變，所以**畫面完全一樣**，
       只是不再每格搬運兩百萬個像素。
       尺寸往上取到 64 的倍數，滑桿在拖的時候才不會每一格都重新配置。 */
    const withGlowLayer = (
      g: CanvasRenderingContext2D, w: number, h: number,
      paint: (gg: CanvasRenderingContext2D) => void,
      knock: (gg: CanvasRenderingContext2D) => void,
      box?: { x: number; y: number; w: number; h: number } | null,
    ) => {
      const W = Math.max(1, Math.ceil(w)), H = Math.max(1, Math.ceil(h));
      // 用目標當下的座標系去畫，位置才會一模一樣
      const tf = (g as any).getTransform ? (g as any).getTransform() : null;
      /* 把範圍換算到畫布的實際像素上。tf 可能有位移與縮放，
         所以拿四個角去換算再取外接矩形，斜的變換也不會算漏。 */
      let rx = 0, ry = 0, rw = W, rh = H;
      if (box) {
        const map = (px: number, py: number) => tf
          ? [tf.a * px + tf.c * py + tf.e, tf.b * px + tf.d * py + tf.f]
          : [px, py];
        const ps = [
          map(box.x, box.y), map(box.x + box.w, box.y),
          map(box.x, box.y + box.h), map(box.x + box.w, box.y + box.h),
        ];
        const xs = ps.map(q => q[0]), ys = ps.map(q => q[1]);
        rx = Math.max(0, Math.floor(Math.min(...xs)) - 2);
        ry = Math.max(0, Math.floor(Math.min(...ys)) - 2);
        rw = Math.min(W, Math.ceil(Math.max(...xs)) + 2) - rx;
        rh = Math.min(H, Math.ceil(Math.max(...ys)) + 2) - ry;
        if (rw <= 0 || rh <= 0) return;
      }
      let lay = glowLayerRef.current;
      if (!lay) { lay = document.createElement('canvas'); glowLayerRef.current = lay; }
      /* 往上取到 64 的倍數，滑桿在拖的時候才不會每一格都重新配置。
         **不能再夾 4096** —— 放大之後畫布會到六千多，這一層的範圍也跟著超過 4096，
         夾住的話貼回去時就會讀到畫布外面，畫面上出現一條直的或橫的條紋。
         （這就是「圖案上方有時候出現豎條線或橫條線」的原因。） */
      const need = (v: number) => Math.max(64, Math.ceil(v / 64) * 64);
      if (lay.width < rw || lay.height < rh
          || lay.width > need(rw) + 256 || lay.height > need(rh) + 256) {
        lay.width = need(rw); lay.height = need(rh);
      }
      // 保險：萬一還是配置不到那麼大，就把範圍縮到畫布裝得下的大小
      rw = Math.min(rw, lay.width); rh = Math.min(rh, lay.height);
      const gg = lay.getContext('2d');
      if (!gg) return;
      gg.setTransform(1, 0, 0, 1, 0, 0);
      gg.globalAlpha = 1;
      gg.globalCompositeOperation = 'source-over';
      gg.clearRect(0, 0, rw, rh);
      // 座標系整個往回平移，畫的內容才會落在這張小畫布的 (0,0) 起
      gg.setTransform(1, 0, 0, 1, -rx, -ry);
      if (tf) gg.transform(tf.a, tf.b, tf.c, tf.d, tf.e, tf.f);
      paint(gg);
      gg.globalCompositeOperation = 'destination-out';
      gg.globalAlpha = 1;
      gg.shadowBlur = 0;
      knock(gg);
      gg.globalCompositeOperation = 'source-over';
      gg.setTransform(1, 0, 0, 1, 0, 0);
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.shadowBlur = 0;
      g.globalCompositeOperation = 'source-over';
      g.drawImage(lay, 0, 0, rw, rh, rx, ry, rw, rh);
      g.restore();
      return { rx, ry, rw, rh, lay };
    };

    /** 一顆圖案的形狀（發光的三段模糊與挖本體都走這支，形狀一定一致） */
    const strokeHoleShape = (
      g: CanvasRenderingContext2D, h: any, sz: number, angle: number, gx: number, gy: number, fill: string | null,
    ) => {
      if (isTextHole(holeType)) {
        drawTextShape(g, holeType, holeGlyph(holeType, customText, h), gx, gy, sz, fill, false, angle);
      } else {
        g.save();
        g.translate(gx, gy);
        g.rotate((angle * Math.PI) / 180);
        if (fill) g.fillStyle = fill;
        fillShapePath(g, holeType, 0, 0, sz);
        g.restore();
      }
    };

    /* ── 為什麼要先畫在小畫布上、再整張按透明度貼過去 ──────────────
       光是「同一個形狀疊三段不同模糊」，三段的濃度不是單純相加：
       每一段直接用 alpha 畫的話，透明度低的時候三段幾乎是相加（≈3α），
       透明度高的時候會互相飽和（<3α）。結果就是進場淡入到一半時，
       光的相對亮度比圖案本身高一截 —— 那正是「發光沒有跟圖案同步」。

       改成：先在一張只夠裝這顆圖案的小畫布上，用「滿透明度」把三段疊好
       （形狀固定，濃度也就固定），再整張用這一格該有的透明度貼上去。
       這樣光的亮度對透明度是**嚴格線性**的，跟圖案本體完全同一條曲線。 */
    /* 這張小圖只由「形狀、字、大小、角度、顏色」決定 —— 位置與透明度都不影響它。
       所以照這五項當鍵存起來：同一格裡所有一樣大的圖案共用同一張，
       兩側（圖片／遮罩）也共用。不讓每顆圖案都重疊一次三段模糊，
       11 顆 × 2 側就是 22 次高斯；現在通常只算 1 次。
       畫出來的像素不變，不是降畫質的做法。 */
    /* 這張小圖只由「形狀、字、大小、顏色」決定 —— 位置、角度、透明度都不影響它。

       兩個關鍵設計，都是為了在手機上拖滑桿時**完全不用重算模糊**：

       ① 角度不進鍵，小圖一律以 0 度做好，蓋上去的時候才旋轉。
          三段模糊是各向同性的，先模糊再旋轉跟先旋轉再模糊是同一張圖 ——
          所以拖「角度」滑桿一次都不會重算。

       ② 大小往上取到 1.12 倍的等比階梯，蓋上去的時候再縮到實際尺寸。
          光是連續的漸層，縮小 0～12% 肉眼看不出來；
          但拖「大小」滑桿時，原本每一格都要重疊三段高斯模糊
          （shadowBlur 在手機上是最貴的一種繪製），
          現在**只有跨過階梯的那一格才算一次**，中間十幾格全部是現成的。
          刻意只往「上」取：小圖永遠比要用的大，縮下去不會糊。 */
    const SZ_STEP = 1.12;
    // 同一種形狀的所有實例每一邊共用一張高解析度的光暈母版。
    // 大小不一的圖案會在超過 24 張大點陣之間輪替、同一格裡互相擠掉，模糊一直重算。
    // 母版至少跟畫出來最大的那個一樣大
    let glowRasterSize = 0;
    /** 圖案發光的強度（跟圖形同一套：滑桿 100 ＝ 3） */
    const holeGlowAmt = moShapeCfgRef.current.idle === 'lab-P-L04' && animRef.current ? 1.5 : glowAmount(glowFromUi(holeGlow));
    /** 光暈的半邊要裝得下：本體 0.5×sz ＋ 3σ（σ ＝ 最大那段模糊的一半 ＝ 0.0675×強度×sz） */
    const glowHalf = (sz: number) => sz * ((isTextHole(holeType) ? 0.8 : 0.55) + 0.21 * holeGlowAmt);
    const glowBmp = (h: any, sz: number, gcol: string) => {
      const szQ = Math.pow(SZ_STEP, Math.ceil(Math.log(Math.max(sz, glowRasterSize)) / Math.log(SZ_STEP)));
      const key = `${holeType}|${isTextHole(holeType) ? holeGlyph(holeType, customText, h) : ''}|${szQ.toFixed(3)}|${gcol}|${holeGlowAmt.toFixed(3)}`;
      const cache = glowBmpRef.current;
      const hit = cache.get(key);
      if (hit) { cache.delete(key); cache.set(key, hit); return hit; }   // 用到就移到最後（LRU）
      /* 邊長只要裝得下「圖案本體 ＋ 模糊真正散得到的距離」。
         實測（圓形、三段模糊到 0.3×sz）：最遠那顆有顏色的像素在 0.89×sz，
         再往外**透明度就是 0**（Skia 的模糊是有限支撐的盒狀近似）。
         本體最寬到 sz/2，所以半邊 0.95×sz 已經多留 6% 的餘裕。
         文字類的字符可能比 sz 還寬，維持原本的寬鬆值。 */
      const half = glowHalf(szQ);
      const side = Math.ceil(half * 2) + 8;
      const tmp = document.createElement('canvas');
      tmp.width = side; tmp.height = side;
      const tg = get2dWide(tmp);
      if (!tg) return null;
      // 只畫陰影，把實心的投影物整個移到點陣外面。不用 destination-out 的邊，也不做第二次反鋸齒挖空：
      // 那些會在看得到的圖案周圍留下隨縮放變化的暗邊
      const casterOffset = side * 2;
      tg.shadowColor = gcol;
      tg.shadowOffsetX = casterOffset;
      for (const kk of [1, 2, 3]) {
        tg.shadowBlur = szQ * 0.045 * kk * holeGlowAmt;   // 跟圖形的 shapeGlowBlurs × 強度 同一條式子
        strokeHoleShape(tg, h, szQ, 0, side / 2 - casterOffset, side / 2, gcol);
      }
      /* 本體在這裡就先挖掉（滿透明度），剩下的才是純粹的一圈光暈。
         走暫存層時本體會再被挖一次 —— 挖已經是全透明的地方不會有任何改變。 */
      tg.shadowBlur = 0;
      tg.shadowOffsetX = 0;
      tg.globalCompositeOperation = 'source-over';
      (tmp as any).__sz = szQ;
      cache.set(key, tmp);
      // 用位元組數算，不只算筆數：放大後的一個字可能好幾百萬像素。淘汰只影響能不能重用，不會改到正在畫的像素
      let cachedPixels = 0;
      for (const bitmap of cache.values()) cachedPixels += bitmap.width * bitmap.height;
      while (cache.size > 1 && (cache.size > 24 || cachedPixels > 12_000_000)) {
        const k0 = cache.keys().next().value;
        if (k0 === undefined) break;
        const bitmap = cache.get(k0)!;
        cachedPixels -= bitmap.width * bitmap.height;
        cache.delete(k0);
        bitmap.width = bitmap.height = 1;
      }
      return tmp;
    };
    /** 把本體從光裡挖掉（只給還在淡入的圖案，見 glowPass） */
    const eraseGlowBody = (g: CanvasRenderingContext2D, h: any, sz: number, angle: number, gx: number, gy: number) =>
      strokeHoleShape(g, h, sz, angle, gx, gy, '#000');

    const glowInto = (
      gg: CanvasRenderingContext2D, h: any, alpha: number,
      sz: number, angle: number, gx: number, gy: number, gcol: string, sx = 1,
    ) => {
      const amp = glowBeat(h);
      const a = alpha * amp;
      if (sz <= 0 || a <= 0.004) return;
      const tmp = glowBmp(h, sz, gcol);
      if (!tmp) return;
      const side = tmp.width;
      const k = sz / ((tmp as any).__sz || sz);      // ≤ 1，只會縮不會放
      gg.save();
      gg.globalAlpha = Math.max(0, Math.min(1, a));
      // 與圖形使用相同的 alpha 合成，避免 screen 混色把色相沖淡。
      gg.globalCompositeOperation = 'source-over';
      /* 只縮不放、而且最多縮 12%，用預設的雙線性就夠了 ——
         'high' 在手機上會走比較貴的重取樣路徑，這裡不需要。 */
      gg.imageSmoothingEnabled = true;
      gg.translate(gx, gy);
      // 跟本體同一個姿態：翻面時一起壓扁（本體是在螢幕座標裡橫向縮放，再畫轉過角度的圖案）
      if (sx !== 1) gg.scale(sx, 1);
      if (angle) gg.rotate((angle * Math.PI) / 180);
      if (k !== 1) gg.scale(k, k);
      gg.drawImage(tmp, -side / 2, -side / 2);
      /* 圖案常駐「發光」的幅度最大是 2 倍：超過 1 的部分再疊一層同一張光暈，
         亮度與範圍真的加倍，不必每一格重做光暈貼圖。 */
      if (a > 1.004) { gg.globalAlpha = Math.min(1, a - 1); gg.drawImage(tmp, -side / 2, -side / 2); }
      gg.restore();
    };

    const linksFor = (side: 'image' | 'mask') => {
      if (linkMode === 'none' || !linkableType(holeType)) return [] as [any, any][];
      const list = holes.filter(h => { const sd = h.side || 'both'; return sd === 'both' || sd === side; });
      /* 會穿過別的圖案的線就整條不畫 —— 線從圖案身上壓過去很醜。
         判斷用的是圖案「靜止時」的位置與大小，所以結果是穩定的：
         把圖案挪到不擋路的地方，線自己就回來了。 */
      return linkEdges(list).filter(([a, b]) => list.every(h => {
        if (h.id === a.id || h.id === b.id) return true;
        return segDist(h.x, h.y, a.x, a.y, b.x, b.y) > getHoleSize(h) / 2;
      }));
    };
    /** 把連線描在目前的座標系上（呼叫端已經 translate 到正確的原點）。
        端點跟著圖案的動態走，所以圖案在飄的時候線也黏著它們。 */
    /** 把線畫一遍（發光、挖本體、真正描線都共用這支，形狀一定一致）。
        ox/oy：把線整個平移這麼多再畫。平常都是 0（呼叫端自己 translate 過了），
        只有「線要用 pattern 上色」的時候才用得到 —— pattern 是釘在
        目前座標系上的，座標系一旦推走，取到的顏色就跟著錯位。 */
    const linkPath = (
      g: CanvasRenderingContext2D, pairs: [any, any][], ox = 0, oy = 0,
    ) => {
      const a0 = animRef.current;
      pairs.forEach(([a, b]) => {
        const pa = hA(a), pb = hA(b);
        if (!pa.on || !pb.on) return;
        const local = a0 ? a0.link(holeOrder.get(a.id) ?? 0, holeOrder.get(b.id) ?? 0) : 1;
        if (local <= 0) return;
        g.beginPath();
        g.moveTo(pa.x * s + ox, pa.y * s + oy);
        g.lineTo(pa.x * s + ox + (pb.x - pa.x) * s * local, pa.y * s + oy + (pb.y - pa.y) * s * local);
        g.stroke();
      });
    };
    const linkStyle = (g: CanvasRenderingContext2D) => {
      g.lineWidth = LINK_W;
      g.lineCap = linkMode === 'dash' ? 'butt' : 'round';
      if (linkMode === 'dash') g.setLineDash([LINK_W * 3, LINK_W * 4]);
      else g.setLineDash([]);
    };

    /**
     * 一整側的發光（圖案＋連線）畫成一層再貼上去。
     * items 是這一側要發光的圖案（位置與大小都算好了），pairs 是這一側的線。
     * 線的光半徑比圖案小一成 —— 線本來就細，散得跟圖案一樣會糊成一片。
     */
    const glowPass = (
      g: CanvasRenderingContext2D,
      side: 'image' | 'mask',
      items: { h: any; a: number; sz: number; ang: number; x: number; y: number; sx?: number }[],
      pairs: [any, any][],
    ) => {
      if (!glowOn(side) || (!items.length && !pairs.length)) return;
      glowRasterSize = items.reduce((largest,it)=>Math.max(largest,it.sz),0);
      // 縮放前先用最大可能的畫面大小預留常用圖案的光暈。只快取柔光，形狀邊緣還是即時向量；需要的大小不設上限，
      // 超大圖案也維持密度
      if(isMain&&!animRef.current&&!isTextHole(holeType))glowRasterSize=Math.max(glowRasterSize,
        Math.min(768,glowRasterSize/Math.max(1,viewTRef.current.k)*maxZoomRef.current));
      const a0 = animRef.current;
      const linkGlowColor = linkColor ? nearestGlowSwatch(linkColor) : holeGlowColor;
      const linkAlpha = ([a, b]: [any, any]) =>
        Math.min(hA(a).a, hA(b).a) * Math.min(glowBeatLink(a), glowBeatLink(b));
      /* 這一趟真的可能有光的範圍。
           圖案：半張小圖＝ sz*1.2+4（跟 glowBmp 的 side 同一條式子）
           連線：線寬的 8 倍，實線的三段模糊與虛線的疊層都收在裡面 */
      let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
      const grow = (x: number, y: number, pad: number) => {
        if (x - pad < bx0) bx0 = x - pad;
        if (y - pad < by0) by0 = y - pad;
        if (x + pad > bx1) bx1 = x + pad;
        if (y + pad > by1) by1 = y + pad;
      };
      const halfOf = (sz: number) => glowHalf(sz) + 6;
      items.forEach(it => grow(it.x, it.y, halfOf(it.sz)));
      if (pairs.length) {
        const pad = LINK_W * 8;
        pairs.forEach(([a, b2]) => {
          const pa = hA(a), pb = hA(b2);
          grow(pa.x * s, pa.y * s, pad);
          grow(pb.x * s, pb.y * s, pad);
        });
      }
      const box = Number.isFinite(bx0)
        ? { x: bx0, y: by0, w: bx1 - bx0, h: by1 - by0 }
        : null;

      /* ── 這一層光「長什麼樣」的簽名 ──────────────────────────────────
         光只由：哪幾顆圖案在哪裡多大多斜多透明、哪幾條線連到哪裡、
         以及顏色／線型／線寬 決定。跟物件在哪裡、字級多大、遮罩什麼顏色
         通通無關。

         這正是「發光一開，連不相干的滑桿都變超卡」的原因 ——
         每一格都把整層光從頭算一次：虛線的光要疊 44 層描邊、再過一次高斯，
         實線要疊三段模糊，圖案還要一顆一顆蓋。明明畫出來跟上一格一模一樣。

         現在先算一個簽名，一樣就直接把上一次畫好的那一層貼回去（一次 drawImage）。
         圖案真的動了（大小／數量／角度）簽名才會變，那時候本來就該重算。 */
      const sig = `${side}|${glowMode}|${holeGlow}|${glowColorOf(side)}|${maskColor}|${stripeA}|${stripeB}|${linkMode}|${linkColor || ''}|${linkGlowColor}`
        + `|${LINK_W.toFixed(3)}|${holeType}|${isTextHole(holeType) ? customText : ''}|${s.toFixed(4)}`
        + `|${g.canvas.width}x${g.canvas.height}|${g.getTransform().e},${g.getTransform().f}`
        + '|I' + items.map(it => `${it.x.toFixed(1)},${it.y.toFixed(1)},${it.sz.toFixed(1)},${it.ang.toFixed(1)},${(it.sx ?? 1).toFixed(3)},${(it.a * glowBeat(it.h)).toFixed(3)}`).join(';')
        + '|P' + pairs.map(pr => {
          const pa = hA(pr[0]), pb = hA(pr[1]);
          // local＝進場時線「長到哪裡」，播動畫時每一格都不同，一定要進簽名
          const local = a0 ? a0.link(holeOrder.get(pr[0].id) ?? 0, holeOrder.get(pr[1].id) ?? 0) : 1;
          return `${pa.x.toFixed(1)},${pa.y.toFixed(1)},${pb.x.toFixed(1)},${pb.y.toFixed(1)},`
            + `${linkAlpha(pr).toFixed(3)},${local.toFixed(3)}`;
        }).join(';');
      const cacheSlot = glowLayerCacheRef.current;
      const cached = isMain ? cacheSlot[side] : null;
      if (cached && cached.key === sig) {
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalAlpha = 1;
        g.shadowBlur = 0;
        g.globalCompositeOperation = 'source-over';
        g.drawImage(cached.c, 0, 0, cached.rw, cached.rh, cached.rx, cached.ry, cached.rw, cached.rh);
        g.restore();
        return;
      }
      if (isMain) {
        // 過期的圖層還給暫存池，不重新配置、不複製
        if (cached) glowLayerRef.current = cached.c;
        cacheSlot[side] = null;
      }

      /* ── 快路徑：沒有連線、而且每顆圖案都已經完全不透明 ──────────────
         暫存層存在的理由只有一個：把本體從光裡挖掉。
         本體現在在小圖裡就先挖好了（見 glowBmp），而圖案的本體隨後又會用
         滿不透明度畫在同一個位置上 —— 這種情況直接把每顆的光蓋上去就好，
         省掉整層的清空、挖除、以及整塊矩形的合成（那正是會卡的那一步）。
         只要有一顆還在淡入（透明度 < 1）、或是有連線，就照原本的路走。

         實測拖「大小」滑桿（發光開著）：
           全部走暫存層　p90 51ms、25 格掉幀
           走這條快路徑　p90 23.6ms、0 格掉幀（跟發光關掉時一樣順） */
      if (!pairs.length) {
        items.forEach(it => glowInto(g, it.h, it.a, it.sz, it.ang, it.x, it.y, glowColorOf(side, it.h), it.sx));
        return;
      }
      const done = withGlowLayer(g, g.canvas.width, g.canvas.height,
        gg => {
          items.forEach(it => glowInto(gg, it.h, it.a, it.sz, it.ang, it.x, it.y, glowColorOf(side, it.h), it.sx));
          if (pairs.length) {
            /* 線也是同一個道理（見 glowInto）：先用滿透明度把三段疊好，
               再整張按透明度貼。透明度相同的線可以一起畫，
               所以進場全部亮完之後（大多數時候）只要做一輪。 */
            const buckets = new Map<number, [any, any][]>();
            pairs.forEach(pr => {
              const av = linkAlpha(pr);
              if (av <= 0.004) return;
              const key = Math.round(Math.max(0, Math.min(1, av)) * 20) / 20;
              const arr = buckets.get(key);
              if (arr) arr.push(pr); else buckets.set(key, [pr]);
            });
            if (buckets.size) {
              // 完全不透明的連結不需要群組透明度隔離。這裡 source-over 有結合律，直接畫同樣的三次陰影就好，
              // 不用再清空、複製一張縮放大小的畫布。有動畫或淡入淡出的群組照樣走下面隔離的合成
              if (buckets.size === 1 && buckets.has(1)) {
                // 靜態實心連結，每種長度只做一次三條窄條的陰影，物件大小變了不必重新模糊幾百萬像素
                if(!a0 && linkMode==='solid'){
                  const tiles=linkGlowTilesRef.current ||= new LinkGlowTiles();
                  gg.save();gg.globalAlpha=1;
                  for(const [a,b] of buckets.get(1)!){const pa=hA(a),pb=hA(b);tiles.draw(gg,pa.x*s,pa.y*s,pb.x*s,pb.y*s,LINK_W,linkGlowColor,false);}
                  gg.restore();return;
                }
                const matrix = gg.getTransform();
                const lightKey = `${linkMode}|${linkGlowColor}|${LINK_W}|${gg.canvas.width}|${gg.canvas.height}|${matrix.a},${matrix.b},${matrix.c},${matrix.d},${matrix.e},${matrix.f}|`
                  + buckets.get(1)!.map(([a,b]) => {
                    const pa=hA(a),pb=hA(b);
                    return `${pa.x},${pa.y},${pb.x},${pb.y}`;
                  }).join(';');
                // 絕不再多留一張縮放大小的完整畫布。這個快取只是加速用，記憶體成本高的時候直接跳過
                const retainLight = isMain && gg.canvas.width * gg.canvas.height <= 4_000_000;
                if (!retainLight && linkLightCacheRef.current[side]) {
                  const expired = linkLightCacheRef.current[side].canvas;
                  delete linkLightCacheRef.current[side];
                  expired.width = expired.height = 1;
                }
                const cache = retainLight ? linkLightCacheRef.current[side] : null;
                if (cache?.key === lightKey) {
                  gg.save(); gg.resetTransform(); gg.globalAlpha=1;
                  gg.drawImage(cache.canvas,0,0); gg.restore();
                  return;
                }
                const light = retainLight ? (cache?.canvas || document.createElement('canvas')) : null;
                if (light) {
                  if(light.width!==gg.canvas.width)light.width=gg.canvas.width;
                  if(light.height!==gg.canvas.height)light.height=gg.canvas.height;
                }
                const lg = light?.getContext('2d') || gg;
                if(light){lg.resetTransform();lg.clearRect(0,0,light.width,light.height);lg.setTransform(matrix);}
                lg.save();
                lg.globalAlpha = 1;
                linkStyle(lg);
                lg.strokeStyle = linkGlowColor;
                lg.shadowColor = linkGlowColor;
                for (const kk of [1, 2, 3]) {
                  lg.shadowBlur = LINK_W * 3 * kk * .9;
                  shadowOnly(lg, () => linkPath(lg, buckets.get(1)!));
                }
                lg.restore();
                if(light){
                  linkLightCacheRef.current[side]={key:lightKey,canvas:light};
                  gg.save();gg.resetTransform();gg.globalAlpha=1;gg.drawImage(light,0,0);gg.restore();
                }
                return;
              }
              const W2 = gg.canvas.width, H2 = gg.canvas.height;
              const lt = isMain
                ? (linkGlowScratchRef.current ||= document.createElement('canvas'))
                : document.createElement('canvas');
              if (lt.width !== W2 || lt.height !== H2) { lt.width = W2; lt.height = H2; }
              const lg = lt.getContext('2d');
              if (lg) {
                const tf2 = (gg as any).getTransform ? (gg as any).getTransform() : null;
                const base = LINK_W * 3;
                buckets.forEach((arr, av) => {
                  lg.setTransform(1, 0, 0, 1, 0, 0);
                  lg.globalAlpha = 1;
                  lg.globalCompositeOperation = 'source-over';
                  lg.clearRect(0, 0, W2, H2);
                  if (tf2) lg.setTransform(tf2);
                  linkStyle(lg);
                  /* 線的光跟著線自己的顏色走（換算成發光色票裡同色系的那一顆）；
                     沒有指定連線顏色時就沿用圖案發光的顏色。 */
                  lg.strokeStyle = linkGlowColor;
                  lg.shadowColor = linkGlowColor;
                  for (const kk of [1, 2, 3]) {
                    lg.shadowBlur = base * kk * 0.9;
                    shadowOnly(lg, () => linkPath(lg, arr));
                  }
                  gg.save();
                  gg.setTransform(1, 0, 0, 1, 0, 0);
                  gg.globalAlpha = av;
                  gg.drawImage(lt, 0, 0);
                  gg.restore();
                });
              }
            }
          }
        },
        gg => {
          /* 本體不透明時完全不挖：光鋪到底，圖案和線直接蓋在上面，邊緣就是「圖案接著光」。
             以前一律挖掉再蓋：兩個半透明的邊相疊，底下的照片會漏出來，圖案周圍就是一圈深色鋸齒（使用者 12/27）。
             還在淡入（半透明）的才要挖，不然會先看到圖案裡面的光；而且只挖到離邊緣一個像素多的地方，邊緣底下的光保持連續。
             圖片遮罩的剪影邊緣本來就有半透明，一律不挖。 */
          const inset = Math.max(1, s) * 1.5;
          if (!isImageHole(holeType)) items.forEach(it => {
            if (it.a < .999 && it.sz > inset * 3) eraseGlowBody(gg, it.h, it.sz - inset * 2, it.ang, it.x, it.y);
          });
          const fading = pairs.filter(pr => { const av = Math.min(hA(pr[0]).a, hA(pr[1]).a); return av > .004 && av < .999; });
          if (fading.length && LINK_W > inset * 2) {
            gg.save();
            linkStyle(gg);
            gg.lineWidth = LINK_W - inset * 2;
            gg.strokeStyle = '#000';
            linkPath(gg, fading);
            gg.restore();
          }
        }, box);
      /* 保留這張完整解析度圖層並移交所有權；下次內容變動再收回重用。
         避免大倍率超過舊快取上限後，每次無關操作都重新計算發光。 */
      if (isMain && done && done.rw > 0 && done.rh > 0) {
        // 直接轉移擁有權；不再複製一份原解析度，也沒有大縮放時的快取上限
        cacheSlot[side] = { key: sig, c: done.lay, rx: done.rx, ry: done.ry, rw: done.rw, rh: done.rh };
        if (glowLayerRef.current === done.lay) glowLayerRef.current = null;
      }
    };

    /* 線只負責描線；光是另外一層（見 glowPass）。
       線一定畫在圖案「之前」，圖層才會比圖案低、不會蓋過圖案。 */
    const strokeLinks = (
      g: CanvasRenderingContext2D, pairs: [any, any][], ox = 0, oy = 0,
    ) => {
      if (!pairs.length) return;
      g.save();
      linkStyle(g);
      linkPath(g, pairs, ox, oy);
      g.restore();
    };

    /* 圖案在圖片那一側是「填上遮罩的花色」，靠的是拿遮罩底稿做的 pattern。
       createPattern 會對來源畫布拍一份快照（等於再複製一整片遮罩），
       播動畫時一秒 30 次同樣是白白的記憶體來回。
       遮罩底稿沒變就沿用同一顆 pattern —— 條件跟底稿本身的快取完全一致，
       所以只要底稿重畫過，這顆一定跟著重做，畫面不可能對不上。 */
    let basePatCached: CanvasPattern | null = null;
    if (isMain) {
      if (maskHit && basePatRef.current.key === maskKey && basePatRef.current.pat) {
        basePatCached = basePatRef.current.pat;
      } else {
        basePatCached = ctx.createPattern(bCanvas, 'repeat');
        basePatRef.current = { key: maskKey, pat: basePatCached };
      }
    }

    /* ── 並排的四種排版（2～5）：圖案跨過兩邊交界時切成一半一半 ──────────
       每顆圖案還是成對的（遮罩上挖空一顆、圖片上實心一顆，位置一樣）。
       但一顆碰到交界時，越過去的那一半要換成「另一邊」的樣子：
       遮罩上那顆伸進圖片的部分畫成實心，圖片上那顆伸進遮罩的部分挖空。
       做法：每一側除了畫自己那一顆，也把另一側那一顆「伸過來的部分」畫上去，
       各自剪在自己那一塊裡面 —— 兩半剛好在交界接起來。
       四周包圍（6）本來就是這樣，滿版（1）沒有遮罩，兩個都不走這裡。 */
    const seamSplit = layout !== AROUND && layout !== FULL && maskW > 0 && maskH > 0 && iw > 0 && ih > 0;
    const reachOf = (sz: number) => isTextHole(holeType) ? sz * 1.3 : sz * 0.75;
    /** 這顆圖案在「遮罩那一側」要畫在哪些位置（遮罩自己的座標，回傳的是位移量） */
    const maskPlacements = (h: any, sz: number, x: number, y: number) => {
      const out: [number, number][] = [];
      const side = h.side || 'both';
      if ((side === 'both' || side === 'mask') && (layout === AROUND || isHoleFullyInsideMask(h, s, maskW, maskH))) out.push([0, 0]);
      if (seamSplit && (side === 'both' || side === 'image')) {
        const dx = offs.ix - offs.mx, dy = offs.iy - offs.my, r = reachOf(sz);
        const cx = x + dx, cy = y + dy;
        if (cx + r > 0 && cx - r < maskW && cy + r > 0 && cy - r < maskH) out.push([dx, dy]);
      }
      return out;
    };
    /** 這顆圖案在「圖片那一側」要畫在哪些位置（圖片自己的座標，回傳的是位移量） */
    const imagePlacements = (h: any, sz: number, x: number, y: number) => {
      const out: [number, number][] = [];
      const side = h.side || 'both';
      if (side === 'both' || side === 'image') out.push([0, 0]);
      if (seamSplit && (side === 'both' || side === 'mask') && isHoleFullyInsideMask(h, s, maskW, maskH)) {
        const dx = offs.mx - offs.ix, dy = offs.my - offs.iy, r = reachOf(sz);
        const cx = x + dx, cy = y + dy;
        if (cx + r > 0 && cx - r < iw && cy + r > 0 && cy - r < ih) out.push([dx, dy]);
      }
      return out;
    };

    const drawImageSideHoles = () => {
    ctx.save(); ctx.translate(offs.ix, offs.iy);
    // 並排排版：圖片這一側的圖案只畫在圖片那一塊裡（伸出去的那一半交給遮罩那一側挖空）
    if (seamSplit) { ctx.beginPath(); ctx.rect(0, 0, iw, ih); ctx.clip(); }
    const basePat = plainMask ? maskColor : basePatCached || ctx.createPattern(bCanvas, 'repeat');
    if (basePat) {
      ctx.fillStyle = basePat;
      /* 圖片側的圖案要顯示「遮罩上同一個相對位置」的那一塊。
         遮罩跟圖片不一定一樣大（例如下方那條只有一半高），直接貼的話
         pattern 會 repeat，圖案就會拿到繞回去的、對不上的那一段。
         這裡把圖案的位置從圖片座標換算成遮罩座標，再把 pattern 平移過去。 */
      /* 滿版沒有遮罩尺寸（maskW/maskH 都是 0），但圖案仍屬於完整的圖片區。
         不能把 0 當成映射倍率，否則每顆圖案會先被折回遮罩原點，Mobile
         Safari 對零尺寸 pattern 的轉換更可能直接略過填色。滿版明確使用
         圖片自身的 1:1 座標，顏色仍沿用既有遮罩色／自訂遮罩 pattern。 */
      const rx = layout === FULL ? 1 : (iw > 0 ? maskW / iw : 1);
      const ry = layout === FULL ? 1 : (ih > 0 ? maskH / ih : 1);
      const imgItems: { h: any; a: number; sz: number; ang: number; x: number; y: number; sx?: number }[] = [];
      holes.forEach(h => {
        const A0 = hA(h);
        if (!A0.on) return;
        const sz0 = getHoleSize(h) * A0.k * s;
        const pose0 = selectedPatternPose(A0.lab, sz0);
        imagePlacements(h, sz0, A0.x * s, A0.y * s).forEach(([dx, dy]) => imgItems.push({
          h, a: A0.a, sz: sz0, sx: pose0.sx,
          ang: (h.angle !== undefined ? h.angle : holeAngle) + A0.rot + pose0.rotDeg,
          x: A0.x * s + dx, y: A0.y * s + dy,
        }));
      });
      const imgPairs = linksFor('image');
      // 光在最底下（自成一層，本體已經挖掉），接著是線，最後才是圖案本體
      glowPass(ctx, 'image', imgItems, imgPairs);
      ctx.strokeStyle = linkColor || basePat;
      strokeLinks(ctx, imgPairs);
      holes.forEach(h => {
        const A = hA(h);
        if (!A.on) return;
        const sz = getHoleSize(h) * A.k * s;
        // 五角星與十字星的可見墨水重心略偏上，方形選中框同步上提一點。
        const currentAngle = (h.angle !== undefined ? h.angle : holeAngle) + A.rot;
        imagePlacements(h, sz, A.x * s, A.y * s).forEach(([dx, dy]) => {
        const hx = A.x * s + dx, hy = A.y * s + dy;
        /* 遮罩上的對應點。從遮罩那一側伸過來的那一半（dx/dy 不是 0）要接上遮罩的花色：
           它在遮罩上的位置就是自己原本的座標，花色才會跟旁邊的遮罩連在一起。 */
        const mxp = dx || dy ? A.x * s : hx * rx, myp = dx || dy ? A.y * s : hy * ry;
        ctx.save();
        ctx.globalAlpha = A.a;
        paintSelectedPattern(ctx, A.lab, sz, hx, hy, g => {
        // 每個圖案固定分配顏色：換縮放或重畫都不能重新亂數配色
        const stripeSeed = String(h.id).split('').reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0);
        const patternFill = isStripeLikeTex(patternType) && !maskImageState ? (stripeSeed % 2 ? stripeA : stripeB) : basePat;
        g.fillStyle = patternFill;
        // pattern 錨在目前的原點，所以先位移，讓遮罩上的 (mxp,myp) 正好落在圖案位置
        g.translate(hx - mxp, hy - myp);
        if (isTextHole(holeType)) {
          const tText = holeGlyph(holeType, customText, h);
          drawTextShape(g, holeType, tText, mxp, myp, sz, patternFill, false, currentAngle);
        } else {
          // 以圖案自己的中心為軸旋轉，但不動到 pattern 的錨點
          g.translate(mxp, myp);
          g.rotate(currentAngle * Math.PI / 180);
          g.translate(-mxp, -myp);
          fillShapePath(g, holeType, mxp, myp, sz);
        }
        drawBurst(g, h, sz, mxp, myp, A.burst, patternFill);
        }, blurKey(h, `c|${dx},${dy}|${holeType}|${String(customText)}|${sz.toFixed(2)}|${currentAngle}|${A.burst.toFixed(2)}|${patternType}|${maskImageState ? 1 : 0}|${stripeA}|${stripeB}|${maskKey}|${plainMask ? maskColor : ''}`));
        ctx.restore();
        });
      });
    }
    ctx.restore();
    };

    let lmc: HTMLCanvasElement = isMain ? lowerMaskCanvasRef.current : document.createElement('canvas');
    const drawMaskLayer = () => {
    if(directMaskPhotos){const rect=[offs.mx-vp.x,offs.my-vp.y,maskW,maskH];directMaskPhotos.push({source:bCanvas,key:`mask-solid-${maskColor}`,rect,uv:[0,0,1,1],clip:rect});}
    /* ── 這裡是動畫閃退的關鍵 ───────────────────────────────────────
       原本每一格都寫一次 lmc.width / lmc.height。指派 canvas.width 就算值
       完全一樣，瀏覽器也會把整塊點陣**重新配置**一次。播動畫時一秒 30 格、
       這張又是整片遮罩那麼大，實測是每秒 77.9MB 的畫布記憶體丟掉重開 ——
       iOS 的畫布記憶體一碰到上限就把整頁收掉，那就是「播一播回到主畫面」。

       尺寸沒變就沿用同一塊：用 copy 把底稿蓋上去，一次就等於「清空＋畫好」，
       畫出來的每一個像素跟原本完全一樣，一點畫質都沒動到。
       （設寬高會順便把 context 狀態全部重置，所以改成沿用之後，
         transform／alpha／合成模式要自己歸位。） */
    /* ── 拖「比例」滑桿為什麼會頓 ────────────────────────────────────
       四邊那幾種排版的遮罩大小是跟著比例走的，所以滑桿每動一格，
       這張畫布的寬高就變一次 —— 而指派 canvas.width／height 會讓瀏覽器
       把整塊點陣**重新配置**（上面那段註解講的就是這件事，動畫那邊也是
       栽在同一個坑）。滑桿一秒可以動幾十格，等於一秒重開幾十張大畫布。

       改成「只長不縮」：畫布保持在看過的最大尺寸，每一格只用左上角
       maskW×maskH 那一塊，貼回去時也只貼那一塊。
       尺寸不再每格重配，畫出來的像素完全一樣。 */
    /* 只畫看得到的那一段時，起點取整數：遮罩這張畫布的像素格才會跟整張畫時完全對齊（同一個小數位移貼回去），
       放大中、分塊存檔的每一塊畫出來都跟整張畫的一模一樣（以前小數起點會讓圖案邊緣的反鋸齒差一點點） */
    const maskX = windowed ? Math.max(0, Math.floor(vp.x-offs.mx)) : 0;
    const maskY = windowed ? Math.max(0, Math.floor(vp.y-offs.my)) : 0;
    const lmW = windowed ? Math.max(0,Math.ceil(Math.min(maskW,vp.x+vp.w-offs.mx)-maskX)) : Math.ceil(maskW);
    const lmH = windowed ? Math.max(0,Math.ceil(Math.min(maskH,vp.y+vp.h-offs.my)-maskY)) : Math.ceil(maskH);
    if(lmW<1 || lmH<1) return;
    // 來源點陣要超出邏輯邊緣一點。不然就算整數裁切，drawImage 也會對自己的小數矩形做反鋸齒，
    // 在共用邊界裡留下透明像素。補邊只改儲存，所有圖案的座標不變
    const maskGuard=2,maskStorageW=lmW+maskGuard*2,maskStorageH=lmH+maskGuard*2;
    const pasteMask=()=>{
      ctx.save();
      const matrix=ctx.getTransform();
      if(isMain&&!animRef.current&&layout!==AROUND&&!hasBackdrop&&!regionHold.current?.active&&matrix.b===0&&matrix.c===0&&matrix.a>0&&matrix.d>0){
        // 跟 drawImg 一樣用半開區間分像素：圖片和遮罩共用的邊用同一條規則取整一次，不各自用不同寬度
        const left=scenePixelEdge(offs.mx,matrix.a,matrix.e),top=scenePixelEdge(offs.my,matrix.d,matrix.f);
        const right=scenePixelEdge(offs.mx+maskW,matrix.a,matrix.e),bottom=scenePixelEdge(offs.my+maskH,matrix.d,matrix.f);
        ctx.setTransform(1,0,0,1,0,0);ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();ctx.setTransform(matrix);
      }else{ctx.beginPath();ctx.rect(offs.mx,offs.my,maskW,maskH);ctx.clip();}
      ctx.drawImage(lmc,0,0,maskStorageW,maskStorageH,offs.mx+maskX-maskGuard,offs.my+maskY-maskGuard,maskStorageW,maskStorageH);
      ctx.restore();
    };
    const cutMaskKey = isMain ? JSON.stringify([maskKey, maskX,maskY,lmW,lmH,layout, iw, ih, s, holeType, customText, holeAngle, linkMode, linkColor, glowMode, holeGlow, holeGlowColor,
      linkMode !== 'none' ? animRef.current?.t : null,
      /* 並排排版的圖片側圖案伸進遮罩時也要挖遮罩（maskPlacements），所以那些也要算進來，
         不然拖圖片上的圖案時遮罩這一層一直用舊的快取，伸過去的那一半就不會被挖空。 */
      /* 只算「真的會在遮罩上畫東西」的那些：圖片上的圖案只有伸進遮罩時才算。
         不然放大圖片上的圖案時（就算離交界很遠），遮罩這一層每一格都要整片重挖一次 —— 那就是卡頓。 */
      holes.filter(h => {
        if (!seamSplit) return !h.side || h.side === 'both' || h.side === 'mask';
        if (h.side === 'mask' || h.side === 'both' || !h.side) return true;
        const A = hA(h);
        return A.on && maskPlacements(h, getHoleSize(h) * A.k * s, A.x * s, A.y * s).length > 0;
      })
        .map(h => [h.id,h.side,h.manuallyPlaced,h.randomNumber,getHoleSize(h),h.angle,hA(h),glowBeat(h),glowBeatLink(h)])]) : '';
    if (isMain && cutMaskKey === cutMaskCacheKeyRef.current && lmc.width === maskStorageW && lmc.height === maskStorageH) {
      pasteMask();
      return;
    }
    if (lmc.width !== maskStorageW || lmc.height !== maskStorageH) {
      lmc.width = maskStorageW;
      lmc.height = maskStorageH;
    }
    const lmx = get2dWide(lmc)!;
    lmx.setTransform(1, 0, 0, 1, maskGuard-maskX, maskGuard-maskY);
    lmx.save();
    /* 局部重畫的裁切框要對齊遮罩這張畫布的像素（它本身有 maskGuard-maskX 的小數位移），
       不然框的邊落在半個像素上，拖過的地方會留一條淡淡的線（跟主畫布那邊同一個問題）。 */
    if(dirtyPatternRect){const r=dirtyPatternRect,tx=maskGuard-maskX-offs.mx,ty=maskGuard-maskY-offs.my;
      const x0=Math.floor(r.x+tx),y0=Math.floor(r.y+ty),x1=Math.ceil(r.x+r.w+tx),y1=Math.ceil(r.y+r.h+ty);
      lmx.setTransform(1,0,0,1,0,0);lmx.beginPath();lmx.rect(x0,y0,x1-x0,y1-y0);lmx.clip();lmx.setTransform(1,0,0,1,maskGuard-maskX,maskGuard-maskY);}
    lmx.globalAlpha = 1;
    lmx.globalCompositeOperation = 'copy';
    // 純色的底稿只有 8×8（見上面 plainMask），這裡直接填色，不要把小塊拉大
    // 儲存往外取整，最後的邊緣由上面的邏輯裁切決定。整個儲存區都要填滿，
    // 小數的最後一個像素才不會露出底下的深色頁面；貼圖座標不拉伸
    lmx.fillStyle=maskColor;lmx.fillRect(-maskGuard,-maskGuard,Math.ceil(maskW)+maskGuard*2,Math.ceil(maskH)+maskGuard*2);
    if(!plainMask){lmx.globalCompositeOperation='source-over';lmx.drawImage(fCanvas,0,0);}
    const maskPairs = linksFor('mask').filter(([a, b]) =>
      layout === AROUND
      || (isHoleFullyInsideMask(a, s, maskW, maskH) && isHoleFullyInsideMask(b, s, maskW, maskH)));
    /* 遮罩上的圖案是「挖穿」的，所以光要在挖之前、用一般的疊加畫在遮罩上 ——
       挖掉中間之後，留在遮罩上的就是沿著洞口散出來的一圈光。 */
    if (glowOn('mask')) {
      /* 上面那段底稿是用 'copy' 畫的（一次把整張換掉）。
         這裡一定要先切回一般疊加，不然每畫一顆光就會把整張遮罩洗掉一次，
         最後只剩最後那顆光 —— 畫面上看起來就是「遮罩整個不見了」。 */
      lmx.globalCompositeOperation = 'source-over';
      const mskItems: { h: any; a: number; sz: number; ang: number; x: number; y: number; sx?: number }[] = [];
      holes.forEach(h => {
        const A = hA(h);
        if (!A.on) return;
        const sz0 = getHoleSize(h) * A.k * s;
        const pose0 = selectedPatternPose(A.lab, sz0);
        maskPlacements(h, sz0, A.x * s, A.y * s).forEach(([dx, dy]) => mskItems.push({
          h, a: A.a, sz: sz0, sx: pose0.sx,
          ang: (h.angle !== undefined ? h.angle : holeAngle) + A.rot + pose0.rotDeg,
          x: A.x * s + dx, y: A.y * s + dy,
        }));
      });
      glowPass(lmx, 'mask', mskItems, maskPairs);
    }
    lmx.globalCompositeOperation = 'destination-out';
    // 線先挖 —— 圖層比圖案低。（有指定顏色時不挖，改成下面用顏色畫）
    if (!linkColor) {
      lmx.strokeStyle = '#000';
      strokeLinks(lmx, maskPairs);
    }
    holes.forEach(h => {
      const A = hA(h);
      if (!A.on) return;
      const sz = getHoleSize(h) * A.k * s;
      const currentAngle = (h.angle !== undefined ? h.angle : holeAngle) + A.rot;
      // 自己這一顆，加上圖片那一顆伸進遮罩的那一半（見 maskPlacements）
      maskPlacements(h, sz, A.x * s, A.y * s).forEach(([dx, dy]) => {
      const px = A.x * s + dx, py = A.y * s + dy;
      lmx.save();
      lmx.globalAlpha = A.a;
      paintSelectedPattern(lmx, A.lab, sz, px, py, g => {
      if (isTextHole(holeType)) {
        const tText = holeGlyph(holeType, customText, h);
        drawTextShape(g, holeType, tText, px, py, sz, null, true, currentAngle);
      } else {
        g.translate(px, py);
        g.rotate(currentAngle * Math.PI / 180);
        /* 填色挖孔的反鋸齒邊緣會殘留約半個像素的遮罩色，
           預覽倍率改變時那圈殘色就像多出邊框。用同一路徑擦掉
           極細外緣，只消除殘色，不改圖案本身的幾何大小。 */
        g.lineWidth = Math.max(0.75, 0.8 * s);
        g.lineJoin = 'round';
        g.strokeStyle = '#000';
        fillShapePath(g, holeType, 0, 0, sz, () => g.stroke());
      }
      }, blurKey(h, `m|${dx},${dy}|${holeType}|${String(customText)}|${sz.toFixed(2)}|${currentAngle}|${A.burst.toFixed(2)}|${s}`));
      lmx.restore();
      if (A.burst > 0.01) {
        lmx.save();
        lmx.globalAlpha = 1;
        drawBurst(lmx, h, sz, px, py, A.burst, '#000');
        lmx.restore();
      }
      });
    });
    lmx.globalCompositeOperation = 'source-over';
    /* 指定了顏色的線：在遮罩上是「畫上去」而不是挖穿，
       而且要畫在圖案挖完之後 —— 圖層一樣比圖案低（圖案是洞，本來就在上面）。 */
    if (linkColor) {
      lmx.strokeStyle = linkColor;
      strokeLinks(lmx, maskPairs);
    }
    // 只貼「這一格真正用到」的那一塊（畫布可能比它大，見上面的說明）
    lmx.restore();
    pasteMask();
    if (isMain) cutMaskCacheKeyRef.current = cutMaskKey;
    };

    /* 一般四邊那四種是「圖跟遮罩並排」，誰先誰後都蓋不到對方；
       四周包圍是「遮罩鋪滿整張、原圖疊在正中央」，順序必須反過來。 */
    /* 四周包圍時遮罩鋪滿整張、原圖疊在正中央，所以落在圖片上的那些洞
       會被原圖蓋掉、整個看不見。這裡在原圖之上、只在圖片框內，
       再用「遮罩本身」把那些洞畫一次 ——
       於是同一個圖案跨在交界上時：框那一段是挖穿的（看到放大的底圖），
       圖片那一段是遮罩顏色的實心圖案，兩種樣式同時成立。 */
    const drawHolesOverImage = () => {
      const pat = basePatCached || ctx.createPattern(bCanvas, 'repeat');
      if (!pat) return;
      ctx.save();
      ctx.beginPath(); ctx.rect(offs.ix, offs.iy, iw, ih); ctx.clip();
      ctx.translate(offs.mx, offs.my);      // 洞的座標是遮罩座標系
      ctx.fillStyle = pat;
      const ovItems: { h: any; a: number; sz: number; ang: number; x: number; y: number; sx?: number }[] = [];
      holes.forEach(h => {
        const sd0 = h.side || 'both';
        if (sd0 !== 'both' && sd0 !== 'mask') return;
        const A0 = hA(h);
        if (!A0.on) return;
        const ovSz = getHoleSize(h) * A0.k * s, pose0 = selectedPatternPose(A0.lab, ovSz);
        ovItems.push({
          h, a: A0.a, sz: ovSz, sx: pose0.sx,
          ang: (h.angle !== undefined ? h.angle : holeAngle) + A0.rot + pose0.rotDeg,
          x: A0.x * s, y: A0.y * s,
        });
      });
      const ovPairs = linksFor('mask');
      /* 這一份是「畫在圖片上的那一段」（上面已經 clip 在圖片框裡），
         所以它算圖片側 —— 選「僅圖片」時，跨在交界上的圖案就會
         只有圖片那一半發光、外面那一半沒有。 */
      glowPass(ctx, 'image', ovItems, ovPairs);
      ctx.strokeStyle = linkColor || pat;
      strokeLinks(ctx, ovPairs);
      ctx.fillStyle = pat;
      holes.forEach(h => {
        const sd = h.side || 'both';
        if (sd !== 'both' && sd !== 'mask') return;
        const A = hA(h);
        if (!A.on) return;
        const sz = getHoleSize(h) * A.k * s;
        const currentAngle = (h.angle !== undefined ? h.angle : holeAngle) + A.rot;
        const hx = A.x * s, hy = A.y * s;
        // 四周包圍的洞本來就是遮罩座標，對應點就是自己
        ctx.save();
        ctx.globalAlpha = A.a;
        paintSelectedPattern(ctx, A.lab, sz, hx, hy, g => {
        if (isTextHole(holeType)) {
          drawTextShape(g, holeType, holeGlyph(holeType, customText, h), hx, hy, sz, pat, false, currentAngle);
        } else {
          g.translate(hx, hy);
          g.rotate(currentAngle * Math.PI / 180);
          g.translate(-hx, -hy);
          fillShapePath(g, holeType, hx, hy, sz);
        }
        drawBurst(g, h, sz, hx, hy, A.burst, pat);
        }, blurKey(h, `w|${holeType}|${String(customText)}|${sz.toFixed(2)}|${currentAngle}|${A.burst.toFixed(2)}|${maskKey}`));
        ctx.restore();
      });
      ctx.restore();
    };
  return { LINK_W, holeOrder, hA, linksFor, strokeLinks, seamSplit, maskPlacements, drawImageSideHoles, lmc, drawMaskLayer, drawHolesOverImage };
}

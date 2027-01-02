/* 由 components/CollageTool.tsx 搬出（scripts 搬移工具）：純繪圖／幾何，不碰 React，網頁與原生共用 */
import { patternEntranceRanks } from './patternEntrance';
import { isFancyKind } from './fancyShapes';
import { fancyMotionTag } from './fancyMotion';
import { isFancyMotion } from './fancyMotion';
import { countSymbolAnimationBeats } from './symbolGeometry';
import { scoreCanRandom } from './scoreShapes';
import { isScatterFrame } from './frameShapes';
import { moOf } from './collageObjectPaint';
import { durFromSpeed } from './collageObjectPaint';
import { selectedFrame, type SelectedFrame } from './selectedAnimations';
import { glintBreath, glintBlink } from './objectMotion';
import { idleClock, fancyGroupMotion } from './fancyMotion';
import { easeOutBack, MoCfg } from './collageObjectPaint';


export const hashId = (id: string) => {
  let x = 0;
  for (let i = 0; i < (id || '').length; i++) x = (x * 31 + id.charCodeAt(i)) >>> 0;
  return x;
};

/* ── 動態 ──────────────────────────────────────────────────────────
   整套動畫是「純函式」：給一個時間 t，算出每個元素當下的
   縮放、位移、旋轉、透明度。畫布只負責照著畫，所以預覽跟輸出
   一定長得一模一樣，也不需要先錄成影片才看得到。 */

/** 動畫的一格：k=縮放倍率，dx/dy=位移（單位是元素自己的大小），rot=角度，a=透明度 */
/** burst：泡泡破掉的那一圈放射線畫到幾成（0＝沒有、1＝剛破）。只有「泡泡」會用到。 */
export type MoFrame = { lab?: SelectedFrame; /** 離開動畫頁時常駐收回多少（0～1） */ calm?: number; k: number; dx: number; dy: number; rot: number; a: number; burst?: number; draw?: number; seq?: number; gridWave?: number; gridReveal?: number; ringReveal?: number; waveMix?: number; idleT?: number; rayK?: number };
export const FLAT: MoFrame = { k: 1, dx: 0, dy: 0, rot: 0, a: 1 };
export const GONE: MoFrame = { k: 0, dx: 0, dy: 0, rot: 0, a: 0 };
export const easeOutCubic = (p: number) => 1 - Math.pow(1 - p, 3);
export const easeInOut = (p: number) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
/** 彈跳落地：標準的四段拋物線 */
export const easeOutBounce = (p: number) => {
  const n1 = 7.5625, d1 = 2.75;
  if (p < 1 / d1) return n1 * p * p;
  if (p < 2 / d1) return n1 * (p -= 1.5 / d1) * p + 0.75;
  if (p < 2.5 / d1) return n1 * (p -= 2.25 / d1) * p + 0.9375;
  return n1 * (p -= 2.625 / d1) * p + 0.984375;
};

/** 連線的「曲線變速」：同一段時間，線往前長的快慢曲線不一樣 */
export const LINK_EASES: { id: string; name: string; fn: (p: number) => number }[] = [
  { id: 'linear', name: '等速', fn: p => p },
  // 兩頭慢＝中間衝很快、頭尾拖很慢，就是子彈時間那種感覺
  { id: 'ease', name: '子彈時間', fn: easeInOut },
];
export const linkEase = (id: string) => (LINK_EASES.find(e => e.id === id) || LINK_EASES[1]).fn;

/**
 * 發光在時間 t 的亮度倍率（0～1）。
 *   twinkle（呼吸）：平滑的漸強漸弱，每個元素用自己的相位，所以彼此錯開
 *   blink （閃爍）  ：方波，亮與暗各佔一半；預設速度是「每 0.5 秒暗一次」
 *   glitch（故障）  ：平常全亮，每隔幾秒來一小段高頻閃爍
 * amp 是幅度（0～100，決定最暗會暗到哪裡）、speed 是速度倍率、
 * gain 讓不同對象吃不同強度（圖案的故障比較兇、線比較收斂）。
 */
export const glowIdleAmp = (
  kind: string, t: number, phase: number,
  amp: number = 100, speed: number = 1, gain: number = 1,
): number => {
  const A = Math.max(0, Math.min(1, amp / 100));
  const sp = Math.max(0.05, speed);
  if (A <= 0.001) return 1;
  if (kind === 'breath' || kind === 'breath2') {
    /* 呼吸燈的標準做法：exp(sin)。
       為什麼不是三角波、也不是純正弦 —— 眼睛對亮度不是線性的，
       用線性的量去掃，看起來就是「亮很久，然後啪一下掉下去」。
       exp(sin) 在暗的那一端變化很慢、亮的那一端也收得住，
       整條曲線沒有轉折點（無限可微），所以是真的「慢慢亮、慢慢暗」。
       正規化成 0～1：sin 從 -1 走到 1，對應 e^-1 → e^1。
       呼吸I 全部同時；呼吸II 每顆用自己的相位，時機隨機錯開。 */
    const CYCLE = 3.2 / sp;                                  // 一次完整的吸吐
    const off = kind === 'breath2' ? (phase / (Math.PI * 2)) * CYCLE : 0;
    const w = ((((t + off) % CYCLE) + CYCLE) % CYCLE) / CYCLE * Math.PI * 2;
    const E = Math.E, IE = 1 / Math.E;
    const e = (Math.exp(Math.sin(w - Math.PI / 2)) - IE) / (E - IE);   // 0 → 1 → 0
    return 1 - A * (1 - e) * gain;
  }
  if (kind === 'twinkle') {
    // 故障I：正弦，一直在動、不會停 —— 比較像訊號不穩，不是呼吸
    const v = (Math.sin(t * 2.4 * sp + phase) + 1) / 2;
    return 1 - A * (1 - v) * gain;
  }
  if (kind === 'blink') {
    /* 方波：亮一半、暗一半。預設速度（sp=1）時週期 0.5 秒 ——
       也就是每 0.5 秒暗一次，亮 0.25 秒、暗 0.25 秒，兩段一樣長。 */
    const CYCLE = 0.5 / sp;
    const q = ((t % CYCLE) + CYCLE) % CYCLE;
    return q < CYCLE / 2 ? 1 : Math.max(0, 1 - A * gain);
  }
  if (kind === 'glitch') {
    const CYCLE = 3.4 / sp, BURST = 0.45 / sp;
    const q = ((t % CYCLE) + CYCLE) % CYCLE;
    if (q > BURST) return 1;
    // 一段裡面閃四下，收尾回到全亮
    return Math.sin((q / BURST) * Math.PI * 4) > 0 ? 1 : Math.max(0, 1 - A * 0.95 * gain);
  }
  return 1;
};

/** 進場動畫在進度 p（0～1）時的樣子 */
export const inFrame = (kind: string, p: number): MoFrame => {
  if (p <= 0) return GONE;
  if (p >= 1) return FLAT;
  const fade = Math.max(0, Math.min(1, p * 1.6));
  const e = easeOutCubic(p);
  switch (kind) {
    case 'signal': return { ...FLAT, ringReveal: p };
    case 'grid-wave': return { ...FLAT, gridWave: p, gridReveal: easeOutCubic(p) };
    case 'fade':   return { k: 1, dx: 0, dy: 0, rot: 0, a: p };
    case 'rise':   return { k: 1, dx: 0, dy: (1 - e) * 0.9, rot: 0, a: fade };
    case 'drop':   return { k: 1, dx: 0, dy: -(1 - e) * 0.9, rot: 0, a: fade };
    case 'spin':   return { k: e, dx: 0, dy: 0, rot: -(1 - e) * 200, a: fade };
    // 翻轉用「橫向壓扁」模擬（見下面的 inFlipX），不需要真的 3D
    case 'flip':   return { k: 1, dx: 0, dy: 0, rot: 0, a: fade };
    case 'bounce': return { k: 1, dx: 0, dy: -(1 - easeOutBounce(p)) * 1.1, rot: 0, a: Math.min(1, p * 4) };
    case 'spring': { const q = easeOutCubic(Math.min(1, p / 0.62)); const z = Math.max(0, (p - 0.62) / 0.38); const over = z > 0 ? Math.sin(z * Math.PI) * 0.06 : 0; const d = (1 - q) * 1.15; const stretch = (1 - q) * 0.55; return { k: (1 + over) / (1 + stretch), dx: -d, dy: -d * 0.72, rot: -(1 - q) * 28, a: Math.min(1, p * 4), burst: 0 }; }
    case 'draw': return { k: 1, dx: 0, dy: 0, rot: 0, a: 1, draw: e };
    case 'bubble': return { k: 1, dx: 0, dy: 0, rot: 0, a: 1, seq: p };
    case 'none':   return FLAT;
    default:       return { k: easeOutBack(p), dx: 0, dy: 0, rot: 0, a: fade };   // pop
  }
};
/** 橫向要另外縮放的兩種：翻轉是「只壓 X 軸」，彈簧是「跟 Y 軸反著來」 */
export const inFlipX = (kind: string, p: number) => {
  if (p <= 0 || p >= 1) return 1;
  if (kind === 'flip') return Math.max(0.02, Math.abs(Math.cos((1 - easeOutCubic(p)) * Math.PI)));
  if (kind === 'spring') { const q = easeOutCubic(Math.min(1, p / 0.62)); return 1 + (1 - q) * 0.55; }
  return 1;
};

/**
 * 常駐動畫在時間 t 的樣子。amp 是幅度（0～100），speed 是快慢倍率。
 * phase 讓每個元素錯開，不然全部一起上下擺會像整片在抖。
 */
export const idleFrame = (kind: string, t: number, amp: number, speed: number, phase: number): MoFrame => {
  if (kind === 'none' || amp <= 0) return FLAT;
  const A = amp / 100, w = t * speed + phase;
  switch (kind) {
    case 'float':   return { k: 1, dx: 0, dy: Math.sin(w * 2.0) * A * 0.28, rot: 0, a: 1 };
    case 'sway':    return { k: 1, dx: Math.sin(w * 1.7) * A * 0.28, dy: 0, rot: 0, a: 1 };
    case 'signal': return { ...FLAT, ringReveal: (1 + Math.cos(t * speed * Math.PI / 2)) / 2 };
    case 'grid-wave': return { ...FLAT, gridWave: (t * speed * 0.22 + phase / (Math.PI * 2)) };
    /* 縮放：單純一顆正弦，大…小…大…小，在兩個固定大小之間來回。
       （兩個不同週期的正弦疊起來的話，每一次的最大最小都不一樣 ——
         看起來就是「不規則」，那不是要的。）

       同時要「每個圖案的節奏不一樣，但各自看都是規律的」，
       所以只動兩件事、不動波形：
         · 起點：phase（呼叫端已經依 id 給了各自不同的值）
         · 快慢：由同一個 phase 推出來的 ±17% 倍率
       於是兩顆圖案不會同時最大，但單看任何一顆，都是等速的一大一小。 */
    case 'breathe': {
      const rate = 1 + (((phase * 0.6180339887) % 1) - 0.5) * 0.34;   // 0.83 ~ 1.17
      return { k: 1 + Math.sin(t * speed * 1.9 * rate + phase) * A * 0.44, dx: 0, dy: 0, rot: 0, a: 1 };
    }
    /* 圖片呼吸只改透明度。正弦的亮→暗與暗→亮各佔完全相同的半週期，
       不套 ease、不停頓，因此不會有子彈時間的忽快忽慢。 */
    case 'image-breathe': {
      /* 呼吸第一幀必須承接靜止狀態的全亮，再完整淡到 0。若混入物件的
         隨機 phase，第一個最低點可能在交接尚未完成前就經過，幅度 100
         看起來也只會半透明。從 cos(0)=1 起步便沒有跳幀，也不會漏掉首輪。 */
      const pulse = (Math.cos(t * speed * 1.75) + 1) / 2;
      return { k: 1, dx: 0, dy: 0, rot: 0, a: 1 - A * (1 - pulse) };
    }
    /* 旋轉是「累積量」不是「來回擺」，所以不能吃 phase ——
       phase 最大 6.28，乘上去等於一開場就先轉掉大半圈，
       那正是主人看到的「開頭莫名其妙轉很多圈」。這裡一律從 0 開始轉。 */
    case 'spin':    return { k: 1, dx: 0, dy: 0, rot: t * speed * A * 90, a: 1 };
    case 'wobble':  return { k: 1, dx: 0, dy: 0, rot: Math.sin(w * 2.4) * A * 22, a: 1 };
    // 星芒：跟發光一樣的呼吸（透明度），以及芒忽長忽短（縮放II），兩個同一個節奏
    case 'glint-breathe': return { ...FLAT, a: 1 - A * (1 - glintBreath(t, speed)) };
    case 'glint-blink': return { ...FLAT, a: glintBlink(t, speed, A) };
    case 'glint-rays': return { ...FLAT, rayK: 1 - Math.min(1, A) * 0.55 * (1 - glintBreath(t, speed)) };
    case 'orbit':   return { k: 1, dx: Math.cos(w * 1.6) * A * 0.2, dy: Math.sin(w * 1.6) * A * 0.2, rot: 0, a: 1 };
    /* 抖動：三個互為無理數比的高頻正弦疊起來，永遠不會回到同一個位置，
       所以看起來是真的在抖，不是在打拍子。 */
    case 'jitter':  return {
      k: 1,
      dx: (Math.sin(w * 7.3) + Math.sin(w * 11.72)) * A * 0.05,
      dy: (Math.sin(w * 9.13 + 2.1) + Math.sin(w * 13.31)) * A * 0.05,
      rot: (Math.sin(w * 8.7 + 1.3) + Math.sin(w * 15.1)) * A * 2.4,
      a: 1,
    };
    default:        return FLAT;
  }
};

/**
 * 把進場 → 常駐 → 離場疊起來。
 * 交棒處用 0.35 秒淡入接上常駐，不然從進場切到常駐會跳一下。
 */
export const composeMo = (cfg0: MoCfg, t0: number, phase: number): MoFrame & { fx: number } => {
  // 花式排列一顆一顆分開動的動畫不是整組動畫：整組這邊當作「無／靜止」（見 utils/fancyMotion）
  const fg = fancyGroupMotion(cfg0, t0), cfg = fg.cfg, t = fg.time;
  const lab = selectedFrame(cfg, t, phase);
  if (lab) return { ...FLAT, fx: 1, lab };
  /* 「無」不是一段看不見的進場動畫：它沒有 delay、也沒有 duration。
     舊版仍先空等 cfg.delay + cfg.dur，使用者就會看到畫面靜止幾秒才開始常駐。 */
  const hasIntro = cfg.in !== 'none';
  const introEnd = hasIntro ? cfg.delay + Math.max(0, cfg.dur) : 0;
  const p = hasIntro
    ? (cfg.dur > 0 ? (t - cfg.delay) / cfg.dur : (t >= cfg.delay ? 1 : 0))
    : 1;
  /* 進場與常駐都選波浪時共用同一條 phase：進場跑完一個完整週期，
     接著直接循環，不會同時疊上兩個波形。 */
  if (cfg.in === 'grid-wave' && cfg.idle === 'grid-wave') {
    /* 進場波浪走到 phase=1 後，常駐波浪必須從同一幀接著走，不能繼續
       沿用進場的 dur。舊寫法直接回傳 p，因此常駐速度永遠被「進場速度」
       綁死，面板上的速度滑桿看似有變、實際畫面卻完全不理它。 */
    const introP = Math.max(0, p);
    if (introP < 1) {
      return { ...FLAT, fx: 1, burst: 0, gridWave: introP, gridReveal: easeOutCubic(introP) };
    }
    const after = Math.max(0, t - introEnd);
    return { ...FLAT, fx: 1, burst: 0, gridWave: 1 + after * cfg.speed * 0.22, waveMix: 1 };
  }
  const f = inFrame(cfg.in, Math.max(0, Math.min(1, p)));
  const fx = inFlipX(cfg.in, Math.max(0, Math.min(1, p)));
  if (p < 1) return { ...f, fx, burst: f.burst || 0 };
  const after = Math.max(0, t - introEnd);
  /* 交棒不再用短促的 420ms smootherstep（中段速度峰值很高，手機上看起來
     就是前 0.x 秒突然加速）。改成 720ms smoothstep：第一格位置與速度都是 0，
     中段不會暴衝，結束時速度也能平順接上完整的常駐曲線。沒有進場時同樣
     從第 0 秒開始漸進，並沒有額外等待。 */
  /* 常駐剛開始：幅度慢慢長出來的同時，時鐘也從慢速平順加速（見 idleClock）——
     不然擺到一半的物件會被快速拉過去，看起來一開始特別快 */
  const attackP = Math.max(0, Math.min(1, after / 1.0));
  const blend = attackP * attackP * (3 - 2 * attackP);
  const g = idleFrame(cfg.idle, idleClock(after), cfg.amp, cfg.speed, phase);
  return {
    k: 1 + (g.k - 1) * blend,
    dx: g.dx * blend, dy: g.dy * blend, rot: g.rot * blend,
    /* 圖片呼吸本身從 a=1 起步，不需要再套第二層 attack。直接採用其 alpha
       才能讓幅度 100 的第一個低點真正到 0；其他動畫維持既有交接。 */
    /* 星芒的呼吸、閃爍本身就從全亮開始，跟圖片呼吸一樣直接用，不再套交接（套了閃爍頭一秒像在淡出） */
    a: cfg.idle === 'image-breathe' || cfg.idle === 'glint-blink' || cfg.idle === 'glint-breathe' ? g.a : 1 + (g.a - 1) * blend, fx: 1, burst: 0,
    gridWave: g.gridWave, waveMix: blend, ringReveal: g.ringReveal,
    rayK: g.rayK === undefined ? undefined : 1 + (g.rayK - 1) * blend,
    /* 常駐的本地時間明確交給符號分單位動畫；進場期間不存在，交棒第一幀為 0。 */
    idleT: after,
  };
};

/** 創意拼圖一格的動畫狀態（圖案、連線、物件、發光）：從 CollageTool 的 buildAnim 原封搬出來，網頁與原生共用 */
export type CollageAnimParams = { holes: any[]; moShape: MoCfg & { direction?: any }; moLink: any; hasLink: boolean; glowIdle: string; glowAmp: number; glowSpeed: number; glowMoImg: any; glowMoText: any };
export function buildCollageAnim(p: CollageAnimParams, t: number) {
  const { moShape, moLink, hasLink, glowIdle, glowAmp, glowSpeed, glowMoImg, glowMoText } = p;
    const nHole = Math.max(1, p.holes.length);
    const ranks=patternEntranceRanks(p.holes,moShape.direction);
    // 圖案是一群，進場要在 moShape.dur 之內一顆一顆錯開
    const POP = Math.min(0.5, moShape.dur * 0.45);
    const stepH = nHole > 1 ? Math.max(0, (moShape.dur - POP) / (nHole - 1)) : 0;
    const orderedHoles=[...p.holes].sort((a,b)=>(a.x-b.x)||(a.y-b.y));
      const shapeCfg = (h: {id:string}): MoCfg => ({
        ...moShape,
        idle: moShape.idle === 'grid-wave' ? 'pattern-breathe' : moShape.idle,
        delay: moShape.delay + (ranks.get(h.id) ?? 0) * stepH,
        dur: POP,
      });
    /** 第 i 顆圖案「已經看得出來」的時間（POP 的兩成）——線從這一刻就能接上去 */
    const holeUpAt = (i: number) => moShape.in === 'none'
      ? 0 : moShape.delay + (ranks.get(orderedHoles[i]?.id) ?? i) * stepH + POP * 0.2;
    const ez = linkEase(moLink.ease);
    return {
      hole: (h: any, _i: number) => {
        const fr = composeMo(shapeCfg(h), t, moShape.idle.startsWith('lab-') ? _i * 2.39996 : hashId(h.id) % 628 / 100);
        /* 失焦依由左到右的順序分成 2～3 組時機；其他動畫忽略這兩個欄位。 */
        return fr.lab ? { ...fr, lab: { ...fr.lab, slot: ranks.get(h.id) ?? _i, slots: nHole } } : fr;
      },
      /* 每條線各自等自己的兩端冒出來才開始畫，而且「每條線畫的時間都一樣長」。
         不讓所有線在同一個時間點收工，不然晚開始的那幾條會被壓縮成很短的時間，
         看起來就是「畫到後面突然變快」。現在速度從頭到尾一致。 */
      link: (ia: number, ib: number) => {
        if (!hasLink) return 1;
        const st = Math.max(holeUpAt(ia), holeUpAt(ib)) + Math.max(0, moLink.delay);
        const span = Math.max(0.1, moLink.dur);
        return ez(Math.max(0, Math.min(1, (t - st) / span)));
      },
      obj: (o: any, i: number) => {
        /* 花式排列一顆一顆分開動的動畫：整組那一套照跑（新設計的那一半當「無／靜止」），
           每顆星星的樣子接在 kind 後面交給 fancyPathD 畫（借用樂譜的 scoreAnim 欄位） */
        if (o.type === 'shape' && isFancyKind(o.kind)) {
          const c0 = moOf(o), tag = fancyMotionTag(c0, t);
          if (isFancyMotion(c0.in) || isFancyMotion(c0.idle)) {
            const g = fancyGroupMotion(c0, t), fr = composeMo(g.cfg, g.time, (hashId(o.id) % 628) / 100 + i * 0.7);
            return (tag ? { ...fr, scoreAnim: tag } : fr) as any;
          }
        }
        const cfg = moOf(o);
        const units = o.sym && cfg.in === 'bubble' ? Math.max(1, countSymbolAnimationBeats(o.text || '')) : 1;
        const bubbleSpan = 1 + Math.max(0, units - 1) * 0.2;
        const timed = units > 1 ? { ...cfg, dur: cfg.dur * bubbleSpan } : cfg;
        const phase = (hashId(o.id) % 628) / 100 + i * 0.7;
        /* 散落圖形邊框：整個邊框不動，改成每一顆圖形各自跑同一套進場／常駐。
           果凍I＝每顆同時各自果凍；果凍II＝從左上開始順時針一顆接一顆（跟圖案那組錯開的算法一樣） */
        /* 樂譜果凍ll：整張不動（常駐動畫照跑），進度交給樂譜自己畫 —— 前四成畫五線譜，後面音符一顆一顆彈出來。
           總長＝速度給的時間的 4.5 倍（筆從左畫到右、畫到哪音符就彈到哪，太快看不清楚） */
        if (o.type === 'shape' && cfg.in === 'score-seq' && scoreCanRandom(o.kind)) {
          // 滑桿 50 的實際速度＝舊刻度 90（看起來仍是 50）
          const total = Math.max(.8, cfg.dur * 4.5 * durFromSpeed(90) / durFromSpeed(50));
          const fr = composeMo({ ...cfg, in: 'none' }, t, phase);
          // 進場跑完就不要再帶進度（帶著的話會被當成「物件本身還在變」，每格都重畫）
          const sa = Math.max(0, Math.min(1, (t - cfg.delay) / total));
          return (sa < 1 ? { ...fr, scoreAnim: sa } : fr) as any;
        }
        if (o.type === 'shape' && isScatterFrame(o.kind) && !cfg.in.startsWith('lab-') && !cfg.idle.startsWith('lab-')) {
          const seq = cfg.in === 'pop-seq';
          const POP = Math.min(0.5, cfg.dur * 0.45);
          return { ...FLAT, fx: 1, burst: 0, scatterItem: (rank: number, n: number, idx: number) => {
            const step = seq && n > 1 ? Math.max(0, (cfg.dur - POP) / (n - 1)) : 0;
            const breathe = cfg.idle === 'scatter-breathe';
            const c: MoCfg = { ...(seq ? { ...cfg, in: 'pop', delay: cfg.delay + rank * step, dur: POP } : cfg), ...(breathe ? { idle: 'none' } : {}) };
            const fr = composeMo(c, t, phase + idx * 0.7 + (idx * 2.399) % 6.28);
            if (!breathe) return fr;
            // 呼吸：只改透明度；每顆自己的快慢，從全亮開始（跟圖案的呼吸同一套）
            const end = c.in === 'none' ? 0 : c.delay + c.dur;
            if (t < end) return fr;
            const rate = 0.82 + (((idx * 2654435761) >>> 0) % 3600) / 10000;
            const pulse = (Math.cos((t - end) * Math.max(0.35, cfg.speed) * 1.75 * rate) + 1) / 2;
            return { ...fr, a: fr.a * (1 - Math.min(1, cfg.amp / 100) * (1 - pulse)) };
          } } as any;
        }
        const frame = composeMo(timed, t, phase);
        return frame;
      },
      /* 發光的常駐動畫跟圖案那組是分開的：圖案可以完全靜止，光自己在閃。 */
      /* gain：故障那一款，圖案要更兇（+50%）、線要收斂一點（−10%）。
         其他款不受影響（gain 只在 twinkle/blink/glitch 的暗度上相乘，
         而 twinkle/blink 的 gain 一律傳 1）。 */
      glow: (h: any) => glowIdleAmp(glowIdle, t, (hashId(h.id) % 628) / 100, glowAmp, glowSpeed / 100,
        glowIdle === 'glitch' ? 1.5 : 1),
      glowLink: (h: any) => glowIdleAmp(glowIdle, t, (hashId(h.id) % 628) / 100, glowAmp, glowSpeed / 100,
        glowIdle === 'glitch' ? 0.9 : 1),
      /** 這一格的時間，畫布端要拿它算虛線描邊的動畫 */
      t,
      /** 文字（含符號）與圖片的發光動畫：照動畫頁「發光動畫」選的那一款（跟圖案同一套曲線）。
          以前這裡固定回傳 1 —— 面板選了也不會動，就是「發光無法套用動畫」。 */
      glowObj: (o: any) => {
        const g = o?.type === 'text' ? glowMoText : o?.imgGlow ? glowMoImg : null;
        if (!g || !g.idle || g.idle === 'none') return 1;
        return glowIdleAmp(g.idle, t, (hashId(o.id) % 628) / 100, g.amp ?? 100, (g.speed ?? 100) / 100,
          g.idle === 'glitch' ? 1.5 : 1);
      },
    };
}

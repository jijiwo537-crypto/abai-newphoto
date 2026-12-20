/* 從 utils/creativeLogic.ts 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { selectedKinds } from './selectedAnimations';
import { idleDefaults, idleSpeedToUi, idleSpeedFromUi, glintSpeedToUi, glintSpeedFromUi, glintZoomSpeedToUi, glintZoomSpeedFromUi, blinkSpeedToUi, blinkSpeedFromUi, delayToUi, delayFromUi, hasSpeedRange, rangedSpeedToUi, rangedSpeedFromUi, entrySpeedDefaultUi, SHARED_MID, toShared, fromShared, actualOnScale, floorActual, PATTERN_IDLE_DEFAULTS } from './animationDefaults';
import { GLINT_IDLE_KINDS } from './objectMotion';
import { isScatterFrame } from './frameShapes';
import { scoreCanRandom } from './scoreShapes';
import { isFancyMotion, fancyEntryDur, fancyMotionLists } from './fancyMotion';
import { isFancyKind } from './fancyShapes';
import { SPECIAL_LINE_KINDS, GRID_SHAPE_KINDS } from './gridShapePaint';
import { SPEED_SLOW, SPEED_FAST, durFromSpeed, MoCfg, MO_DEFAULT } from './collageObjectPaint';
export const easeOutElastic = (p: number) => {
  if (p <= 0 || p >= 1) return p <= 0 ? 0 : 1;
  const c4 = (2 * Math.PI) / 3;
  return Math.pow(2, -10 * p) * Math.sin((p * 10 - 0.75) * c4) + 1;
};

/**
 * 進場／離場動畫。第一個是最普通的「淡入」——大部分時候就是要它，
 * 所以放在第一顆，不用每次都往後找。離場用的是同一份清單，只是倒著跑。
 */
export const IN_KINDS: { id: string; name: string }[] = [
  { id: 'none', name: '無' },
  { id: 'pop', name: '果凍' },
  { id: 'fade', name: '淡入' },
  { id: 'rise', name: '升起' },
  { id: 'drop', name: '落下' },
  { id: 'spin', name: '旋轉' },
  { id: 'flip', name: '翻轉' },
  // 這兩個是特別做的：一個會落地彈兩下，一個是從側邊甩進來再晃回正
  { id: 'bounce', name: '彈跳' },
  { id: 'spring', name: '流星' },
];
/* 散落圖形邊框：沒有翻轉；果凍分成 I（每顆同時）和 II（從左上順時針一顆一顆） */
export const SCATTER_IN_KINDS = IN_KINDS.filter(k => k.id !== 'flip' && k.id !== 'bounce')
  .flatMap(k => k.id === 'pop' ? [{ id: 'pop', name: '果凍I' }, { id: 'pop-seq', name: '果凍II' }] : [k]);
/* 果凍II 的速度：滑桿 0～100 對應舊刻度約 3～70（預設 70 ＝ 舊的 50） */
export const seqSpeedToUi = (sp: number) => Math.round(Math.max(0, Math.min(100, (sp - 10 / 3) * 1.5)));
export const seqSpeedFromUi = (ui: number) => 10 / 3 + Math.max(0, Math.min(100, ui)) * 2 / 3;
/* 樂譜 3～6：沒有旋轉；果凍分成 l（整張一起）和 ll（先從左到右畫出五線譜，再一顆一顆音符果凍出場） */
export const SCORE_IN_KINDS = IN_KINDS.filter(k => k.id !== 'spin' && k.id !== 'bounce')
  .flatMap(k => k.id === 'pop' ? [{ id: 'pop', name: '果凍l' }, { id: 'score-seq', name: '果凍ll' }] : [k]);
export const LINE_IN_KINDS = [...IN_KINDS.filter(k => k.id !== 'spring'), { id: 'draw', name: '畫筆' }];
export const GRID_IN_KINDS = IN_KINDS.map(k => k.id === 'spring' ? { id: 'grid-wave', name: '波浪' } : k);
export const SYMBOL_IN_KINDS = IN_KINDS.map(k => k.id === 'fade' ? { id: 'bubble', name: '泡泡' } : k.id === 'spring' ? { id: 'fade', name: '淡入' } : k);

/** 發光自己的常駐動畫（只有常駐，沒有離場） */
/* 排列順序＝畫面上的順序。面板是兩欄，所以每兩個一列：
     靜止 ｜ 閃爍
     呼吸I ｜ 呼吸II      ← 兩顆呼吸並排
     故障I ｜ 故障II      ← 兩顆故障並排 */
/* 發光速度：滑桿上一律顯示 0～100，內部用的是 20～340 的倍率（÷100 才是倍率）。
   刻度是這樣配的：滑桿 50 剛好等於內部 180 —— 也就是呼吸與故障那四款的
   預設效果一點都沒變，只是數字從 100 變成 50，上面還留了一半可以再加快。 */
export const glowSpeedToUi = (v: number) => Math.round((v - 20) / 3.2);
export const glowSpeedFromUi = (u: number) => Math.round(20 + u * 3.2);
/**
 * 符號「縮放 II」的面板固定顯示 0～100，但動畫仍使用原本的速度倍率：
 * UI 0 → 0.70、UI 100 → 1.80。預設的 1.20 因此完全不會被改快或改慢。
 */
export const symbolBreathe2SpeedToUi = (speed: number) =>
  Math.round(Math.max(0, Math.min(100, (speed * 100 - 70) / 1.1)));
export const symbolBreathe2SpeedFromUi = (ui: number) =>
  (70 + Math.max(0, Math.min(100, ui)) * 1.1) / 100;
/** 每一種發光動畫自己的預設速度（內部值；括號是滑桿上看到的數字） */
export const GLOW_SPEED_DEFAULT: Record<string, number> = {
  none: 180,          // (50)
  blink: 84,          // (20)
  breath: 180,        // (50) 效果跟之前完全一樣
  breath2: 180,       // (50)
  twinkle: 180,       // (50)
  glitch: 180,        // (50)
};

export const GLOW_IDLES: { id: string; name: string }[] = [
  { id: 'none', name: '靜止' },
  { id: 'blink', name: '閃爍' },
  { id: 'breath', name: '呼吸I' },
  { id: 'breath2', name: '呼吸II' },
  { id: 'twinkle', name: '呼吸III' },
  { id: 'glitch', name: '故障' },
];

/** 圖片、文字與圖形物件的發光動畫和圖案使用完全相同的完整清單。 */
export const GLOW_IDLES_OBJ: { id: string; name: string }[] = GLOW_IDLES;

/** 虛線描邊的常駐動畫 */
export const DASH_ANIMS: { id: string; name: string }[] = [
  { id: 'none', name: '靜止' },
  { id: 'march', name: '跑馬燈' },
  { id: 'draw', name: '描繪' },
  { id: 'breath', name: '呼吸' },
];

/** 常駐動畫：進場之後、離場之前一直在動的那一層 */
export const IDLE_KINDS: { id: string; name: string }[] = [
  { id: 'none', name: '靜止' },
  { id: 'float', name: '漂浮' },
  { id: 'grid-wave', name: '波浪' },
  { id: 'breathe', name: '縮放' },
  { id: 'spin', name: '旋轉' },
  { id: 'wobble', name: '搖擺' },
  { id: 'orbit', name: '繞圈' },
  // 特別做的：高頻又不規則的細微抖動，像手持鏡頭
  { id: 'jitter', name: '抖動' },
];
export const GRID_IDLE_KINDS = IDLE_KINDS;
/* 散落圖形的常駐：波浪換成呼吸（每顆各自的透明度呼吸，跟圖案那組同一種） */
export const SCATTER_IDLE_KINDS = IDLE_KINDS.map(k => k.id === 'grid-wave' ? { id: 'scatter-breathe', name: '呼吸' } : k);
/* 星芒：沒有繞圈、抖動；波浪的位置換成呼吸，縮放旁邊多一個縮放II（芒忽長忽短） */
export const GLINT_IDLE_KINDS_C = GLINT_IDLE_KINDS.map(([id, name]) => ({ id, name }));
/* 圖案是一群遮罩圖案，不再提供位置波浪；改成每顆各自錯開時間的透明度呼吸。 */
export const PATTERN_IDLE_KINDS = IDLE_KINDS.map(k =>
  k.id === 'grid-wave' ? { id: 'pattern-breathe', name: '呼吸' } : k
);
/* 圖片的原「旋轉」位置改成和圖案同款的透明度呼吸。 */
export const IMAGE_IDLE_KINDS = IDLE_KINDS.map(k =>
  k.id === 'spin' ? { id: 'image-breathe', name: '呼吸' } : k
);
/* 圖案呼吸的面板仍顯示 0～100，但實際有效範圍依設計鎖在：
   幅度 50～100、速度 70～250。 */
export const patternBreathAmpToUi = (amp: number) => Math.round(Math.max(0, Math.min(100, (amp - 50) * 2)));
export const patternBreathAmpFromUi = (ui: number) => 50 + Math.max(0, Math.min(100, ui)) * 0.5;
export const patternBreathSpeedToUi = (speed: number) => Math.round(Math.max(0, Math.min(100, (speed * 100 - 70) / 1.8)));
export const patternBreathSpeedFromUi = (ui: number) => (70 + Math.max(0, Math.min(100, ui)) * 1.8) / 100;
export const SYMBOL_IDLE_KINDS = IDLE_KINDS.filter(k => k.id !== 'grid-wave').flatMap(k => k.id === 'breathe' ? [{ ...k, name: '縮放I' }, { id: 'symbol-breathe2', name: '縮放II' }] : [k]);
/* 一般文字不再提供旋轉，原位置換成符號同款的縮放 II。 */
export const TEXT_IDLE_KINDS = IDLE_KINDS.filter(k => k.id !== 'spin')
  .flatMap(k => k.id === 'breathe' ? [k, { id: 'symbol-breathe2', name: '縮放II' }] : [k]);
export const speedFromDur = (d: number) =>
  Math.max(0, Math.min(100, Math.round(100 * Math.log(Math.max(1e-4, d) / SPEED_SLOW) / Math.log(SPEED_FAST / SPEED_SLOW))));
export const GRID_WAVE_DEFAULT = { amp: 50, speed: 0.9 } as const;
/* 非網格物件的波浪滑桿仍映射 100～250 的實際速度；介面 50 對應 175。 */
export const NON_GRID_WAVE_DEFAULT = { amp: 50, speed: 1.75 } as const;
export const nonGridWaveSpeedToUi = (speed: number) =>
  Math.round(Math.max(0, Math.min(100, (speed * 100 - 100) / 1.5)));
export const nonGridWaveSpeedFromUi = (ui: number) =>
  (100 + Math.max(0, Math.min(100, ui)) * 1.5) / 100;
/** 動畫面板判斷預設值與刻度時需要的「目標是什麼」。
    App 的動畫頁與「動畫預設值調整網站」都用同一份，兩邊數字才會完全一致。 */
export type MotionTargetCtx = {
  /** 圖案那一群（moTarget === 'shape'） */
  pattern: boolean;
  type?: 'text' | 'image' | 'shape';
  sym: boolean; grid: boolean; line: boolean; glint: boolean; scatter: boolean;
  /** 樂譜 3～6（可以隨機的那幾種）：進場多一個「果凍ll」 */
  score?: boolean;
  /** 花式排列：哪一種（每一種的動畫清單不一樣，見 utils/fancyMotion） */
  fancy?: string;
};
export const motionTargetCtxOf = (o: any | null): MotionTargetCtx => o ? {
  pattern: false, type: o.type, sym: !!o.sym,
  grid: o.type === 'shape' && GRID_SHAPE_KINDS.has(o.kind),
  line: o.type === 'shape' && SPECIAL_LINE_KINDS.has(o.kind),
  glint: o.type === 'shape' && o.kind === 'hole' && String(o.hole || '').startsWith('sb-'),
  scatter: o.type === 'shape' && isScatterFrame(o.kind),
  score: o.type === 'shape' && scoreCanRandom(o.kind),
  fancy: o.type === 'shape' && isFancyKind(o.kind) ? o.kind : undefined,
} : { pattern: true, sym: false, grid: false, line: false, glint: false, scatter: false };
/** 圖案那一群剛開啟時的動畫設定（也就是圖案的預設值） */
export const PATTERN_MO_DEFAULT: MoCfg = {
  ...MO_DEFAULT, dur: durFromSpeed(30), idle: 'pattern-breathe', amp: 100, speed: patternBreathSpeedFromUi(70),
};
/** 在動畫面板點一個進場／常駐種類時，實際寫進設定的內容（含那個種類的預設參數） */
export const motionPickPatch = (d: Partial<MoCfg>, c: MotionTargetCtx, curIn: string): Partial<MoCfg> => {
  const obj = !c.pattern && !!c.type;
  if (d.idle && obj) return { ...d, ...idleDefaults(d.idle, { symbol: c.sym, text: c.type === 'text', image: c.type === 'image', shape: c.type === 'shape', grid: c.grid, line: c.line, glint: c.glint, scatter: c.scatter }) };
  /* 圖案各常駐動畫自己的預設（表在 utils/animationDefaults）；沒列的欄位沿用圖案一開始的設定 */
  if (d.idle && c.pattern && PATTERN_IDLE_DEFAULTS[d.idle]) {
    const t = PATTERN_IDLE_DEFAULTS[d.idle];
    return { ...d, amp: t.amp ?? PATTERN_MO_DEFAULT.amp, speed: t.speed ?? PATTERN_MO_DEFAULT.speed };
  }
  if (d.in === 'bubble' && obj && c.sym) return { ...d, dur: durFromSpeed(80) };
  /* 散落圖形：果凍II 預設速度＝舊刻度 50（滑桿顯示 70）；換回其他進場時回到一般預設 */
  if (d.in === 'pop-seq' && c.scatter) return { ...d, dur: durFromSpeed(50) };
  /* 樂譜果凍ll：預設速度滑桿 50；換回其他進場時回到一般預設 */
  if (d.in === 'score-seq' && c.score) return { ...d, dur: durFromSpeed(50) };
  if (d.in && c.score && curIn === 'score-seq') return { ...d, dur: MO_DEFAULT.dur };
  if (d.in && c.scatter && curIn === 'pop-seq') return { ...d, dur: MO_DEFAULT.dur };
  /* 個別進場動畫自己的速度預設（符號足跡／旋轉／淡入、線條畫筆、星芒淡入）；
     從這些動畫換到其他進場時回到一般預設，不把特別的速度帶過去。 */
  if (d.in && obj) {
    const et = { symbol: c.sym, line: c.line, glint: c.glint, image: c.type === 'image', plainShape: c.type === 'shape' && !c.grid && !c.line && !c.glint && !c.scatter };
    const ui = entrySpeedDefaultUi(d.in, et);
    if (ui !== undefined) return { ...d, dur: durFromSpeed(ui) };
    if (entrySpeedDefaultUi(curIn, et) !== undefined && d.in !== 'bubble') return { ...d, dur: MO_DEFAULT.dur };
  }
  if (d.idle === 'scatter-breathe') return { ...d, amp: 100, speed: patternBreathSpeedFromUi(70) };
  if (d.idle === 'symbol-breathe2' && obj && c.type === 'text') return { ...d, amp: 60, speed: 1.2 };
  if (d.idle === 'breathe' && obj && c.sym) return { ...d, amp: 30 };
  if (d.idle === 'pattern-breathe' && c.pattern) return { ...d, amp: 100, speed: patternBreathSpeedFromUi(70) };
  if (d.idle === 'image-breathe' && obj && c.type === 'image') return { ...d, amp: 100, speed: patternBreathSpeedFromUi(70) };
  /* 非網格物件也使用網格波浪的同一組預設參數；滑桿範圍本來
     就共用同一套，切換種類時也不能沿用上一個動畫的怪速度。 */
  if (d.idle === 'grid-wave') return { ...d, ...(c.grid ? GRID_WAVE_DEFAULT : NON_GRID_WAVE_DEFAULT), ...(obj && c.type === 'shape' ? { speed: 1.8 } : {}) };
  if (d.idle && c.line) return { ...d, amp: 20 };
  return d;
};
/** 某個動畫自己的預設，換算成它自己刻度上的面板數字（共用滑桿在中間時就是這組） */
export const motionDefaultUi = (c: MotionTargetCtx, phase: 'in' | 'idle', id: string) => {
  const base = c.pattern ? PATTERN_MO_DEFAULT : MO_DEFAULT;
  return motionUi({ ...base, ...motionPickPatch(phase === 'in' ? { in: id } : { idle: id }, c, 'pop') } as MoCfg, c);
};
export type SharedField = 'inSpeed' | 'amp' | 'speed';
export const SH_KEY = { inSpeed: 'shIn', amp: 'shAmp', speed: 'shSpeed' } as const;
/** 面板上共用滑桿要顯示的數字（存了就用存的，舊作品由實際值推回） */
export const sharedUi = (cur: MoCfg, c: MotionTargetCtx) => {
  const ui = motionUi(cur, c);
  const di = cur.in !== 'none' ? motionDefaultUi(c, 'in', cur.in) : ui;
  const dd = cur.idle !== 'none' ? motionDefaultUi(c, 'idle', cur.idle) : ui;
  return {
    inSpeed: cur.shIn ?? (cur.in === 'none' ? SHARED_MID : Math.round(toShared(ui.inSpeed, di.inSpeed))),
    amp: cur.shAmp ?? (cur.idle === 'none' ? SHARED_MID : Math.round(toShared(ui.amp, dd.amp))),
    speed: cur.shSpeed ?? (cur.idle === 'none' ? SHARED_MID : Math.round(toShared(ui.speed, dd.speed))),
  };
};
/** 共用滑桿的數字 → 寫進設定（實際值依這個動畫自己的預設與刻度換算，並記住共用滑桿的位置） */
export const sharedFromUi = (f: SharedField, s: number, cur: MoCfg, c: MotionTargetCtx): Partial<MoCfg> => {
  const def = (f === 'inSpeed' ? motionDefaultUi(c, 'in', cur.in) : motionDefaultUi(c, 'idle', cur.idle))[f];
  const key = f === 'inSpeed' ? 'dur' : f;
  const at = (v: number) => (({ ...cur, ...motionFromUi(f, v, cur, c) }) as any)[key] as number;
  const val = floorActual(f, actualOnScale(fromShared(s, def), at, f === 'inSpeed'));
  return { [key]: val, [SH_KEY[f]]: s } as Partial<MoCfg>;
};
/** 換動畫種類時寫進設定的內容。
    共用滑桿：已經有動畫時換成別的，面板上的數字不變，新動畫依「自己的預設＋同一個共用位置」換算；
    從「無」第一次選動畫時，共用滑桿回到中間（＝那個動畫自己的預設）。 */
export const motionSwitchPatch = (d: Partial<MoCfg>, c: MotionTargetCtx, cur: MoCfg): Partial<MoCfg> => {
  /* 共用滑桿的位置屬於物件本身：選任何動畫（包括從「無」第一次選）都不會改變它的數字，
     只會換成「新動畫在這個位置的程度」。從沒調過的物件，位置是中間 50（＝各動畫的預設程度）。 */
  const sh = sharedUi(cur, c);
  if (d.idle !== undefined) {
    if (d.idle === 'none') return { idle: 'none' };
    const next = { ...cur, ...motionPickPatch({ idle: d.idle }, c, cur.in) } as MoCfg;
    return { ...motionPickPatch({ idle: d.idle }, c, cur.in), ...sharedFromUi('amp', sh.amp, next, c), ...sharedFromUi('speed', sh.speed, next, c) };
  }
  if (d.in !== undefined) {
    if (d.in === 'none') return { in: 'none' };
    const next = { ...cur, ...motionPickPatch({ in: d.in }, c, cur.in) } as MoCfg;
    return { ...motionPickPatch({ in: d.in }, c, cur.in), ...sharedFromUi('inSpeed', sh.inSpeed, next, c) };
  }
  return motionPickPatch(d, c, cur.in);
};
/** 新物件一開始就帶的動畫：照「從無選這個動畫」同一套算（共用滑桿都在 50＝各動畫自己的預設），
    不手寫數字 —— 手寫的值跟動畫預設對不上，滑桿一打開就不是 50 */
export const startMotion = (o: any, pick: { in?: string; idle?: string }): MoCfg => {
  const c = motionTargetCtxOf(o);
  let cur = { ...(c.pattern ? PATTERN_MO_DEFAULT : MO_DEFAULT), in: 'none', idle: 'none' } as MoCfg;
  if (pick.in && pick.in !== 'none') cur = { ...cur, ...motionSwitchPatch({ in: pick.in }, c, cur) } as MoCfg;
  if (pick.idle && pick.idle !== 'none') cur = { ...cur, ...motionSwitchPatch({ idle: pick.idle }, c, cur) } as MoCfg;
  return cur;
};
/** 設定 → 面板上滑桿顯示的 0～100 數字 */
export const motionUi = (cur: MoCfg, c: MotionTargetCtx) => {
  const breathScale = (cur.idle === 'pattern-breathe' && c.pattern) || (cur.idle === 'image-breathe' && c.type === 'image') || cur.idle === 'scatter-breathe';
  return {
    delay: delayToUi(cur.delay),
    inSpeed: cur.in === 'bubble' ? Math.round((speedFromDur(cur.dur) - 50) * 2) : cur.in === 'pop-seq' && c.scatter ? seqSpeedToUi(speedFromDur(cur.dur)) : speedFromDur(cur.dur),
    amp: breathScale ? patternBreathAmpToUi(cur.amp) : cur.amp,
    speed: breathScale ? patternBreathSpeedToUi(cur.speed)
      : cur.idle === 'symbol-breathe2' && (c.sym || (c.type === 'text' && !c.sym)) ? symbolBreathe2SpeedToUi(cur.speed)
      : cur.idle === 'grid-wave' && c.type !== 'shape' && !c.grid ? nonGridWaveSpeedToUi(cur.speed)
      : cur.idle === 'grid-wave' ? Math.round(Math.max(0, Math.min(100, (cur.speed - .2) / 1.8 * 100)))
      : cur.idle === 'glint-breathe' || cur.idle === 'glint-rays' ? glintSpeedToUi(cur.speed)
      : cur.idle === 'breathe' && c.glint ? glintZoomSpeedToUi(cur.speed)
      : cur.idle === 'glint-blink' ? blinkSpeedToUi(cur.speed)
      : hasSpeedRange(cur.idle) ? rangedSpeedToUi(cur.idle, cur.speed)
      : idleSpeedToUi(cur.speed),
  };
};
/** 面板上滑桿的 0～100 數字 → 寫進設定的值（motionUi 的反函數；App 面板與預設值網站共用） */
export const motionFromUi = (field: 'delay' | 'inSpeed' | 'amp' | 'speed', v: number, cur: MoCfg, c: MotionTargetCtx): Partial<MoCfg> => {
  const breathScale = (cur.idle === 'pattern-breathe' && c.pattern) || (cur.idle === 'image-breathe' && c.type === 'image') || cur.idle === 'scatter-breathe';
  if (field === 'delay') return { delay: delayFromUi(v) };
  if (field === 'inSpeed') return { dur: durFromSpeed(cur.in === 'bubble' ? 50 + v / 2 : cur.in === 'pop-seq' && c.scatter ? seqSpeedFromUi(v) : v) };
  if (field === 'amp') return { amp: breathScale ? patternBreathAmpFromUi(v) : v };
  return {
    speed: breathScale ? patternBreathSpeedFromUi(v)
      : cur.idle === 'symbol-breathe2' && (c.sym || c.type === 'text') ? symbolBreathe2SpeedFromUi(v)
      : cur.idle === 'grid-wave' && c.type !== 'shape' && !c.grid ? nonGridWaveSpeedFromUi(v)
      : cur.idle === 'grid-wave' ? .2 + v * .018
      : cur.idle === 'glint-breathe' || cur.idle === 'glint-rays' ? glintSpeedFromUi(v)
      : cur.idle === 'breathe' && c.glint ? glintZoomSpeedFromUi(v)
      : cur.idle === 'glint-blink' ? blinkSpeedFromUi(v)
      : hasSpeedRange(cur.idle) ? rangedSpeedFromUi(cur.idle, v)
      : idleSpeedFromUi(v),
  };
};
/** 某個目標在動畫面板上列出的進場／常駐種類（App 與動畫預設值網站共用） */
export const motionKindLists = (c: MotionTargetCtx) => {
  const isText = c.type === 'text' && !c.sym;
  const legacyKinds = c.score ? SCORE_IN_KINDS : c.scatter ? SCATTER_IN_KINDS : c.pattern ? IN_KINDS.filter(k => k.id !== 'flip') : c.sym ? SYMBOL_IN_KINDS.filter(k => k.id !== 'bounce') : c.grid ? GRID_IN_KINDS.filter(k => k.id !== 'bounce') : c.line ? LINE_IN_KINDS.filter(k => k.id !== 'bounce') : IN_KINDS.filter(k => k.id !== 'bounce');
  const labTarget = c.pattern ? 'pattern' : c.sym ? 'symbol' : isText ? 'text' : c.type === 'shape' ? 'shape' : null;
  const kinds = isText
    ? [{id:'none',name:'無'},{id:'bounce',name:'彈跳'},{id:'fade',name:'淡入l'},{id:'lab-T-E03',name:'淡入ll'},
       {id:'rise',name:'升起'},{id:'drop',name:'落下'},{id:'pop',name:'果凍l'},{id:'lab-T-E07',name:'果凍ll'}]
    : [...(c.sym ? legacyKinds.filter(k => !['spin','flip','fade'].includes(k.id)) : legacyKinds),
       ...(labTarget ? selectedKinds(labTarget, 'entry').filter(k => !(c.score && k.name === '旋轉')) : [])];
  const baseIdleKinds = c.scatter ? SCATTER_IDLE_KINDS : c.pattern ? PATTERN_IDLE_KINDS : c.sym ? SYMBOL_IDLE_KINDS : isText ? TEXT_IDLE_KINDS : c.type === 'image' ? IMAGE_IDLE_KINDS : c.grid ? GRID_IDLE_KINDS : c.glint ? GLINT_IDLE_KINDS_C : IDLE_KINDS;
  const idleKinds = isText
    ? [...baseIdleKinds.filter(k => k.id === 'none' || k.id === 'float'),
       {id:'grid-wave',name:'波浪l'},{id:'lab-T-L15',name:'波浪ll'},
       ...baseIdleKinds.filter(k => !['none','float','grid-wave','breathe','symbol-breathe2'].includes(k.id)),
       ...selectedKinds('text','idle').filter(k => k.code !== 'T-L15'),
       {id:'breathe',name:'縮放l'},{id:'symbol-breathe2',name:'縮放ll'}]
    : [...(c.sym ? baseIdleKinds.filter(k => ['none','float','breathe','symbol-breathe2'].includes(k.id)) : baseIdleKinds),
       ...(labTarget ? selectedKinds(labTarget, 'idle') : [])];
  const fl = c.fancy ? fancyMotionLists(c.fancy, kinds as { id: string; name: string }[], idleKinds as { id: string; name: string }[], (id, name) => ({ id, name })) : null;
  if (fl) return fl as { kinds: typeof kinds; idleKinds: typeof idleKinds };
  return { kinds, idleKinds };
};

/** 這個元素整段動畫在什麼時候結束（排時間軸用） */
export const moEnd = (cfg: MoCfg) => cfg.in === 'none' ? 0 : cfg.delay + (isFancyMotion(cfg.in) ? fancyEntryDur(cfg.dur) : cfg.dur);

/* 離開動畫頁：正在播的動畫快速、平順地播到結尾，剛好停在靜止的樣子，再整張移回編輯的位置。
   12/29 使用者：退出動畫頁時，原本在播的東西被硬退回靜態。以前是 0.16 秒的淡入淡出（字還沒出場就直接浮現、轉到一半直接換成正的）。
   現在分兩件事：還沒出場完的，時鐘加速走到出場結束（一開始是原本的速度，中間變快，最後慢慢停）；
   已經在常駐動作（飄、轉、呼吸、閃）的，動作幅度收到 0。最後三分之一混進真正靜止的那張，結尾一定一模一樣 */
import { FLAT, type MoFrame } from './collageAnim';

const smooth = (p: number) => { const t = Math.max(0, Math.min(1, p)); return t * t * (3 - 2 * t); };
type Frame = MoFrame & { fx?: number; scatterItem?: (rank: number, n: number, idx: number) => any; scoreAnim?: any };
export type CollageAnim = { hole: (h: any, i: number) => any; link: (a: number, b: number) => number; obj: (o: any, i: number) => any; glow: (h: any) => number; glowLink: (h: any) => number; glowObj: (o: any) => number; t: number };

const mix = (a: number, b: number, s: number) => a + (b - a) * s;
/** 花式排列的常駐寫成「名稱:時間,幅度,醒來多久,進場」：只把幅度收小；進場（只有一個進度）不動 */
export const settleTag = (tag: string, s: number) => tag.split(';').map(part => {
  const at = part.indexOf(':'), v = part.slice(at + 1).split(','); if (at < 0 || v.length < 2) return part;
  v[1] = (Number(v[1]) * (1 - s)).toFixed(4); return part.slice(0, at + 1) + v.join(',');
}).join(';');
/** 常駐動作收回原位：s＝0 原樣、1 靜止。出場還沒播完的（沒有 idleT）不動，交給時鐘播完 */
export function settleFrame<T extends Frame>(f: T, s: number): T {
  if (!f || s <= 0) return f;
  if (f.scatterItem) { const item = f.scatterItem; return { ...f, scatterItem: (r: number, n: number, i: number) => settleFrame(item(r, n, i), s) }; }
  if (f.lab) return f.lab.id.includes('-L') ? { ...f, calm: s, lab: { ...f.lab, amount: f.lab.amount * (1 - s) } } : f;
  /* 有些常駐動作不在這幾個數字裡，是畫的時候另外算的，一樣要收：波浪與縮放II（waveMix）、花式排列每一顆（字串裡的幅度）、
     圖案的呼吸（calm，見 collagePatternPaint）。漏掉的話會動到最後才被靜止的那張蓋掉 */
  if (f.waveMix !== undefined) f = { ...f, waveMix: f.waveMix * (1 - s) };
  if (typeof f.scoreAnim === 'string') f = { ...f, scoreAnim: settleTag(f.scoreAnim, s) };
  if (f.idleT === undefined) return f;
  /* 轉圈是一直累積的：回到最近的整圈，不會倒轉好幾圈 */
  const turn = Math.round(f.rot / 360) * 360;
  return { ...f, calm: s, k: mix(f.k, 1, s), dx: f.dx * (1 - s), dy: f.dy * (1 - s), rot: mix(f.rot, turn, s), a: mix(f.a, 1, s), ...(f.rayK === undefined ? null : { rayK: mix(f.rayK, 1, s) }), ...(f.ringReveal === undefined ? null : { ringReveal: mix(f.ringReveal, 1, s) }) };
}
export function settleAnim<A extends CollageAnim>(a: A, s: number): A {
  if (s <= 0) return a;
  return { ...a, hole: (h: any, i: number) => settleFrame(a.hole(h, i), s), obj: (o: any, i: number) => settleFrame(a.obj(o, i), s), glow: (h: any) => mix(a.glow(h), 1, s), glowLink: (h: any) => mix(a.glowLink(h), 1, s), glowObj: (o: any) => mix(a.glowObj(o), 1, s) };
}
const still = (f: Frame) => !f || (!f.lab && !f.scatterItem && f.scoreAnim === undefined && f.gridWave === undefined && f.ringReveal === undefined && f.draw === undefined && f.seq === undefined
  && Math.abs(f.k - FLAT.k) < 1e-3 && Math.abs(f.dx) < 1e-3 && Math.abs(f.dy) < 1e-3 && Math.abs(f.rot) < .05 && Math.abs(f.a - 1) < 2e-3 && (f.fx ?? 1) === 1 && (f.rayK ?? 1) > .999);
/** 這一刻本來就是靜止的樣子（沒有東西要收） */
export function atRest(a: CollageAnim, end: number, holes: any[], objects: any[], shapeIdle = 'none'): boolean {
  /* 圖案的呼吸、文字的縮放II 是畫的時候才算的，從這些數字看不出來正在動 */
  if (holes.length && (shapeIdle === 'pattern-breathe' || shapeIdle === 'grid-wave') || objects.some(o => o?.mo?.idle === 'symbol-breathe2')) return false;
  return a.t >= end && holes.every((h, i) => still(a.hole(h, i)) && Math.abs(a.glow(h) - 1) < 2e-3 && Math.abs(a.glowLink(h) - 1) < 2e-3) && objects.every((o, i) => still(a.obj(o, i)) && Math.abs(a.glowObj(o) - 1) < 2e-3);
}
/** t＝離開那一刻播到第幾秒、end＝所有東西都出場完的時間。at(p)：進度 p（0～1）要畫動畫的第幾秒、常駐收回多少、靜止那張佔多少 */
export function planOutro(t: number, end: number) {
  const left = Math.max(0, end - t), ms = left > 0 ? Math.min(640, 320 + left * 160) : 320;
  /* 一開始跟播放中同一個速度（不會突然一衝），最後速度 0 */
  const v0 = left > 0 ? Math.min(3, ms / 1000 / left) : 0;
  return { ms, at: (p: number) => {
    const q = Math.max(0, Math.min(1, p)), run = v0 * (q * q * q - 2 * q * q + q) + q * q * (3 - 2 * q);
    return { t: left > 0 ? t + left * Math.max(0, Math.min(1, run)) : t + q * ms / 1000, settle: smooth(q / .9), still: smooth((q - .66) / .34) };
  } };
}

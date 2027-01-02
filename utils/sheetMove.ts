import { nativePlugin } from './nativeBridge';
import { CROSS_SHEET_EASE, CROSS_SHEET_MS } from './crosspageSheetMotion';

/* 欄位開關時整排頁面的縮放、位移（12/30 使用者：展開欄位一格一格、加號跟頁面不同步）。
   以前每一格由網頁重排、重畫整張頁面，剛好跟「欄位內容第一次建立」搶同一條主執行緒 → 掉格。
   現在：先一次擺好、畫好終點，再請系統的合成器從「剛剛看到的樣子」滑過去。主執行緒再忙也不會停格。
   原生的加號拿到同一組起點、終點、曲線與開始時間，由系統自己走（NativeGlass.reposition 的 slide）。 */
type Box = { left: number; top: number; width: number };
type Run = { shell: HTMLElement; anims: Animation[]; done: () => void; at: number };
let run: Run | null = null;

/** 欄位剛開始升降：請原生把這段系統動畫用 120 播（ABAISheetClock）；網頁或沒有這個外掛就照舊 */
let fast: ((o: { ms: number }) => Promise<unknown>) | null | undefined;
if (typeof document !== 'undefined') {
  const hurry = () => { void fast?.({ ms: CROSS_SHEET_MS }).catch(() => {}); };
  document.addEventListener('animationstart', e => {
    if (e.animationName !== 'cross-v14-enter' && e.animationName !== 'cross-v14-exit') return;
    if (fast !== undefined) { hurry(); return; }
    fast = null; void nativePlugin<any>('NativeGlass').then(p => { if (p?.sheetFast) { fast = o => p.sheetFast(o); hurry(); } }).catch(() => {});
  }, true);
}
export const sheetMoving = () => !!run;
/** 外殼現在在畫面上是「版面大小」的幾倍（沒在動＝1）。場景重畫時要乘上，位置才會對 */
export const sheetMoveScale = () => {
  if (!run) return 1;
  const w = run.shell.offsetWidth; return w > 0 ? run.shell.getBoundingClientRect().width / w : 1;
};
export const boxOf = (el: Element): Box => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width }; };
/** 馬上到終點（手指下來了、換成別的動作） */
export const finishSheetMove = () => { const r = run; if (!r) return; run = null; for (const a of r.anims) a.cancel(); r.done(); };
/** 停在現在看到的樣子之前先拿掉動畫，給下一段接手（呼叫的人已經量好 from） */
export const dropSheetMove = () => { const r = run; if (!r) return; run = null; for (const a of r.anims) a.cancel(); };

/** from 是動之前量到的；這時版面已經是終點 */
export function startSheetMove(shell: HTMLElement, from: Box, follow: { el: HTMLElement; dx: number; dy: number }[], done: () => void) {
  dropSheetMove();
  const to = boxOf(shell), s = to.width > 0 ? from.width / to.width : 1, dx = from.left - to.left, dy = from.top - to.top;
  if (Math.abs(s - 1) < 1e-4 && Math.hypot(dx, dy) < .05) { done(); return false; }
  const time: KeyframeAnimationOptions = { duration: CROSS_SHEET_MS, easing: CROSS_SHEET_EASE, fill: 'backwards' };
  shell.style.transformOrigin = '0 0';
  const anims = [shell.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${s})` }, { transform: 'translate(0px, 0px) scale(1)' }], time)];
  for (const f of follow) { const end = f.el.style.transform || 'none'; anims.push(f.el.animate([{ transform: `translate(${f.dx}px, ${f.dy}px) ${end === 'none' ? '' : end}` }, { transform: end }], time)); }
  const mine: Run = run = { shell, anims, done, at: performance.now() };
  const end = () => { if (run === mine) { run = null; done(); } };
  anims[0].onfinish = end; window.setTimeout(end, CROSS_SHEET_MS + 400);   // 保險：系統沒回報也要收尾
  return true;
}

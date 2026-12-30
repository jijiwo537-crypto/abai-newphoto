/* 從 components/ImageEditor.tsx 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { copyPixelDither } from '../utils/photoPixelCore';
import { SRC_IDS, patternIds } from '../utils/editorPixels';
import { thumbWorkerLuts } from '../utils/editorThumbs';
/* 編號一直往上加、不重複使用：編輯器關掉時整張表清掉（data: 網址當鍵會把好幾 MB 的字串一直留在記憶體裡，
   每導入一次就多留一份），之後同一個網址拿到新編號 —— 舊快取只會對不上、不會拿錯 */
export let srcSeq = 0;
export const srcIdOf = (src: string) => { let id = SRC_IDS.get(src); if (id === undefined) { id = ++srcSeq; SRC_IDS.set(src, id); } return id; };
export let nextPatternId = 1;
export const patternIdOf = (c: HTMLCanvasElement | null) => { if (!c) return 0; let id = patternIds.get(c); if (!id) { id = nextPatternId++; patternIds.set(c, id); } return id; };
/* 濾鏡縮圖的背景執行緒（整個 App 共用一個）。開不起來就回到主執行緒算 */
export let thumbWorker: Worker | null | undefined;
export function getThumbWorker(): Worker | null {
  if (thumbWorker !== undefined) return thumbWorker;
  try {
    thumbWorker = new Worker(new URL('../utils/filterThumbs.worker.ts', import.meta.url), { type: 'module' });
    thumbWorker.postMessage({ dither: copyPixelDither() });
  } catch { thumbWorker = null; }
  return thumbWorker;
}
export function releaseThumbWorker() {
  if (!thumbWorker) return;
  try { thumbWorker.terminate(); } catch { /* 已經停了 */ }
  thumbWorker = undefined;
  thumbWorkerLuts.clear();
}

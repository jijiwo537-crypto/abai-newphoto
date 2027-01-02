import { useEffect, useState } from 'react';
import { nativePlugin } from './nativeBridge';
import { isNative } from './native';

/** 欄位玻璃的形狀與濃度：網頁內容的裁切圓角、原生玻璃讀同一份。
 *  只有上面兩個角是圓的；左右兩邊一路直直往下、伸到螢幕外面（below），所以下面沒有角、也看不到底線 */
export const CROSS_GLASS = { inset: 8, top: 34, bottom: 0, below: 40, alpha: .6 } as const;
/** 底層那塊空的捲動區內容剛好比框高這麼多：原生靠這個數字認出它（不會認到別的捲動區） */
export const CROSS_GLASS_EXTRA = 37;
type GlassAPI = { crosspageGlass(o: { extra: number; alpha: number; top: number; bottom: number }): Promise<{ attached: boolean; liquid?: boolean; w?: number; h?: number }> };

/** 把真正的系統玻璃放進欄位最底層。進跨頁拼圖就先放好、一直留著，欄位升起的第一格就已經是玻璃，不會中途換材質。
 * 回傳 true＝原生玻璃在了，網頁自己的底就不畫；電腦上或放不進去時一律 false，用網頁的毛玻璃。 */
export function useCrosspageGlass(version: string) {
  const [attached, setAttached] = useState(false);
  useEffect(() => {
    if (!isNative()) return;
    let live = true, timer = 0, left = 30;
    const work = async () => {
      const p = await nativePlugin<GlassAPI>('NativeGlass').catch(() => null);
      if (!live || !p?.crosspageGlass) return;
      const r = await p.crosspageGlass({ extra: CROSS_GLASS_EXTRA, alpha: CROSS_GLASS.alpha, top: CROSS_GLASS.top, bottom: CROSS_GLASS.bottom }).catch(() => ({ attached: false }));
      if (!live) return;
      (window as any).__abaiCrossGlass = r;
      if (r.attached) { setAttached(true); return; }
      /* 網頁的捲動區要等系統把那一格畫出來才會有：晚一點再找 */
      if (--left > 0) timer = window.setTimeout(work, 60); else setAttached(false);
    };
    void work();
    return () => { live = false; clearTimeout(timer); };
  }, [version]);
  return attached;
}

/** 預覽區本身的留白；多出來的內距都是往標題列、欄位後面延伸的 */
const EDGE = 8;
/** 標題列以下、欄位以上：排版用的那一塊 */
export function workRect(el: Element) {
  const r = previewRect(el), up = Math.max(0, (parseFloat(getComputedStyle(el).paddingTop) || 0) - EDGE);
  return new DOMRect(r.left, r.top + up, r.width, Math.max(0, r.height - up));
}
/** 預覽區會往上延伸到標題列、狀態列後面，往下延伸到欄位後面（玻璃才有東西可以透）；要「看得到的那一塊」時用這個 */
/** 交給原生畫的範圍：一直到螢幕底，包括下面那排原生按鈕後面。
 *  按鈕本身不擋畫面，少了這一條，縮放時按鈕後面看到的是網頁還沒跟上的舊樣子，上下對不起來（1/1 使用者錄影） */
export const stageRect = (el: Element) => el.getBoundingClientRect();
export function previewRect(el: Element) {
  const r = el.getBoundingClientRect(), s = getComputedStyle(el), under = Math.max(0, (parseFloat(s.paddingBottom) || 0) - EDGE);
  return new DOMRect(r.left, r.top, r.width, Math.max(0, r.height - under));
}

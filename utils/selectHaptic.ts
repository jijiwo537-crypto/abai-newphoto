/* 12/28 拼圖裡選中一個物件：輕輕一下。只有手指在畫面上點選才震；
   從欄位新增、復原、程式自己選的都不震，同一下手指裡「先取消又選回同一個」也不震。 */
import { useLayoutEffect, useRef } from 'react';
import { haptic } from './haptics';

const STAGE = '[data-grid-preview-viewport],[data-creative-stage]';
/** 純判斷（單元測試用）：這次的選取變化要不要震 */
export function selectionFeels(o: { prev: string | null; next: string | null; last: string | null; clearedAt: number; touchDownAt: number; touchedAt: number; now: number }) {
  if (!o.next || o.next === o.prev || o.now - o.touchedAt > 700) return false;
  if (o.prev && o.prev.startsWith(o.next)) return false;                        // 從某一格退回整個佈局，不是新的選取
  return !(o.prev === null && o.next === o.last && o.clearedAt >= o.touchDownAt); // 同一下手指裡取消又選回來
}

/** key：現在選中的東西（沒有＝null）。on＝false 時完全不作用 */
export function useSelectHaptic(key: string | null, on = true) {
  const s = useRef({ prev: null as string | null, last: null as string | null, clearedAt: -1e9, touchDownAt: -1e9, touchedAt: -1e9 });
  useLayoutEffect(() => {
    if (!on) return;
    const mark = (e: Event) => {
      if (!(e.target instanceof Element) || !e.target.closest(STAGE)) return;
      const now = performance.now(); s.current.touchedAt = now;
      if (e.type === 'pointerdown' || e.type === 'touchstart') s.current.touchDownAt = now;
    };
    const kinds = ['pointerdown', 'touchstart', 'pointerup', 'touchend'];
    kinds.forEach(k => window.addEventListener(k, mark, { capture: true, passive: true }));
    return () => kinds.forEach(k => window.removeEventListener(k, mark, true));
  }, [on]);
  useLayoutEffect(() => {
    const v = s.current, now = performance.now();
    if (on && selectionFeels({ ...v, next: key, now })) haptic('select');
    if (!key && v.prev) { v.last = v.prev; v.clearedAt = now; }
    v.prev = key;
  }, [key, on]);
}

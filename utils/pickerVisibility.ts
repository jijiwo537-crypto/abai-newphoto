import type { DockExit } from './dockReturnTiming';
// Keep the home dock hidden for the full lifetime of every intercepted
// media picker, including native fallback, cancellation and file handoff.
let pending = 0;
let kind: 'gallery' | 'systemPicker' = 'gallery';
let pickerExit: DockExit | null = null;
export const mediaPickerExit = () => pickerExit;
export function markMediaPickerExit(key: 'gallery' | 'systemPicker', duration: number) {
  if (!pending || key !== kind || pickerExit) return;
  pickerExit = { key, duration, start: performance.now() };
  listeners.forEach(listener => listener());
}
export const markSystemMediaPicker = () => {
  if (!pending) return;
  kind = 'systemPicker';
  pickerExit = null;
  listeners.forEach(listener => listener());
};
const listeners = new Set<() => void>();
export const isMediaPickerOpen = () => pending > 0;
/** 自己的相簿開著（網頁畫的，原生按鈕會疊在它上面，要先收起來）。系統的選擇器本來就蓋在最上面，底下什麼都不用動 */
export const isWebPickerOpen = () => pending > 0 && kind === 'gallery';
export const watchMediaPicker = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export function beginMediaPicker(opening: 'gallery' | 'systemPicker' = 'gallery') {
  if (++pending === 1) {
    kind = opening;
    pickerExit = null;
    listeners.forEach(listener => listener());
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--pending === 0) {
      pickerExit = null;
      listeners.forEach(listener => listener());
    }
  };
}

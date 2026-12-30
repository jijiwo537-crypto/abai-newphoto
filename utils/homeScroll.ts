export const clampHomeScroll = (position: number, extent: number) => Math.max(0, Math.min(Math.max(0, extent), position));

/** 保留 WebKit 原生的觸控追蹤和慣性，只擋往外拉的邊緣回彈 */
export function installHomeScroll(el: HTMLElement) {
  const stop = () => { el.scrollTop = clampHomeScroll(el.scrollTop, el.scrollHeight - el.clientHeight); };
  // The scroll surface already has overscroll-behavior:none. Modern WebKit
  // can track touch natively without consulting a non-passive listener.
  if (typeof CSS !== 'undefined' && CSS.supports('overscroll-behavior-y', 'none')) {
    return { stop, destroy: () => {} };
  }
  let x = 0, y = 0;
  let axis: 'x' | 'y' | null = null;
  const start = (e: TouchEvent) => {
    axis = null;
    if (e.touches.length !== 1) return;
    x = e.touches[0].clientX; y = e.touches[0].clientY;
  };
  const move = (e: TouchEvent) => {
    if (e.touches.length !== 1) return;
    const point = e.touches[0], dx = point.clientX - x, dy = point.clientY - y;
    if (!axis && Math.max(Math.abs(dx), Math.abs(dy)) < 4) return;
    axis ||= Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    const extent = Math.max(0, el.scrollHeight - el.clientHeight);
    if (axis === 'y' && e.cancelable &&
      ((el.scrollTop <= 0 && dy > 0) || (el.scrollTop >= extent && dy < 0))) e.preventDefault();
    x = point.clientX; y = point.clientY;
  };
  el.addEventListener('touchstart', start, { passive: true });
  el.addEventListener('touchmove', move, { passive: false });
  const destroy = () => {
    el.removeEventListener('touchstart', start);
    el.removeEventListener('touchmove', move);
  };
  return { stop, destroy };
}

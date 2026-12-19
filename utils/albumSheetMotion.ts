// The app's full-screen album is the source of truth for vertical sheets.
export const ALBUM_SHEET_OPEN_MS = 560;
export const ALBUM_SHEET_CLOSE_MS = 460;
export const ALBUM_SHEET_CURVE = [0.32, 0.72, 0, 1] as const;
export const ALBUM_SHEET_EASE = 'cubic-bezier(' + ALBUM_SHEET_CURVE.join(', ') + ')';

export function albumSheetStyle(shown: boolean, reducedMotion: boolean) {
  return {
    transform: shown ? 'translateY(0)' : 'translateY(100%)',
    transition: reducedMotion ? 'none' : `transform ${shown ? ALBUM_SHEET_OPEN_MS : ALBUM_SHEET_CLOSE_MS}ms ${ALBUM_SHEET_EASE}`,
  };
}

export function albumBackdropStyle(shown: boolean, reducedMotion: boolean) {
  return {
    opacity: shown ? 0.6 : 0,
    transition: reducedMotion ? 'none' : `opacity ${shown ? '.48s' : '.4s'} ease`,
  };
}

export function albumSheetHasExited(element: HTMLElement | null) {
  if (!element?.isConnected) return true;
  const offscreen = element.getBoundingClientRect().top + (element.parentElement?.scrollTop ?? 0) >=
    (element.parentElement?.getBoundingClientRect().bottom ?? window.innerHeight) - 0.02;
  return offscreen && !element.getAnimations?.().some(animation =>
    (animation as CSSTransition).transitionProperty === 'transform' &&
    (animation.pending || animation.playState === 'running'));
}

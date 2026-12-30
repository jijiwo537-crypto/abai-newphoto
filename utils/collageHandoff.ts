// The web mask contains apertures, not the crops inside them. Native
// workingComposer tracks placement and colour for each punched photo.
export function aperturePhoto<T extends { zoom?: number; offsetX?: number; offsetY?: number; fx?: unknown }>(photo: T, native: boolean) {
  return native
    ? { ...photo, fx: undefined, zoom: undefined, offsetX: undefined, offsetY: undefined }
    : { ...photo, fx: undefined };
}

// Capture-phase release must run after the target saw the event, but never
// after the next pointerdown (touchend may clear the entire pointer map).
export function releaseQueue() {
  const pending = new Map<number, () => void>();
  const cancel = () => {
    pending.forEach((_, id) => window.clearTimeout(id));
    pending.clear();
  };
  return {
    enqueue(action: () => void) {
      const id = window.setTimeout(() => {
        if (pending.delete(id)) action();
      }, 0);
      pending.set(id, action);
    },
    flush() {
      if (!pending.size) return;
      const actions = [...pending.values()];
      cancel();
      for (const action of actions) action();
    },
    cancel,
  };
}

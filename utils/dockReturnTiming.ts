import { useLayoutEffect, useState } from 'react';

// Approved return timing, in milliseconds relative to dismissal.
const dockReturnOffset = {
  gallery: -350, systemPicker: 0, camera: -350,
  editor: -300, collage: -300, layout: -300, beauty: -300,
  match: -300, art: -300, dotart: -300,
  account: 0, settings: 0, dialog: 0,
} as const;
export type DockReturnCase = keyof typeof dockReturnOffset;
export type DockExit = { key: DockReturnCase; start: number; duration: number };

/** A negative offset only plays during an exit that is already committed.
 * Keep taps disabled until the previous screen has fully gone away. */
export function useDockReturnReady(blocked: boolean, exit: DockExit | null) {
  const [earlyExit, setEarlyExit] = useState<DockExit | null>(null);
  useLayoutEffect(() => {
    if (!blocked || !exit || exit.duration <= 0) return;
    const lead = dockReturnOffset[exit.key];
    if (lead >= 0) return;
    const remaining = Math.max(0, exit.duration + lead) - (performance.now() - exit.start);
    if (remaining <= 0) { setEarlyExit(exit); return; }
    const timer = window.setTimeout(() => setEarlyExit(exit), remaining);
    return () => window.clearTimeout(timer);
  }, [blocked, exit]);
  return { ready: !blocked || (!!exit && earlyExit === exit), interactive: !blocked };
}

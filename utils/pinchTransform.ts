const normalize = (degrees: number) => ((degrees % 360) + 360) % 360;

/** Always measure from touch-down. A stored signed bias makes a return trip
 * end eight degrees away from its start. Keep the initial noise guard, then
 * recover the discarded angle continuously over the next 24 degrees. */
export function pinchRotation(base: number, travel: number) {
  const delta = normalize(travel + 180) - 180;
  const distance = Math.abs(delta);
  if (distance <= 8) return { rotation: base, straight: false };
  const offset = Math.sign(delta) * Math.max(0, (32 - distance) / 3);
  const angle = normalize(base + delta - offset);
  const nearest = Math.round(angle / 90) * 90;
  // Don't snap an intentionally tilted starting angle just because scale changed.
  const straight = Math.abs(angle - nearest) <= 6 &&
    (distance >= 14 || Math.abs(normalize(base - nearest + 180) - 180) > 6 || base % 90 === 0);
  return { rotation: straight ? normalize(nearest) : angle, straight };
}

/** Reject sensor noise without leaving a fraction of the last move unpainted. */
export function pinchScale(raw: number, previous: number | undefined, initial: number) {
  return previous !== undefined && raw !== initial && Math.abs(raw - previous) < 0.0005
    ? previous : raw;
}

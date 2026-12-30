/** Offsets are fractions of the aperture, measured from its centre.
 * Preserve the photo point under the starting centroid until cover clamps it. */
export function regionPinchAxis(offset: number, start: number, current: number,
  centre: number, size: number, ratio: number, bound: number) {
  const value = offset * ratio + ((current - start) + (start - centre) * (1 - ratio)) / size;
  const limit = Math.max(0, bound);
  return Math.max(-limit, Math.min(limit, value));
}

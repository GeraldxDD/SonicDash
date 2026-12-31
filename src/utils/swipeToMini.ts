/** Short taps and mostly horizontal gestures belong to the playback controls. */
export function isSwipeToMini(dx: number, dy: number): boolean {
  return dy >= 56 && dy >= Math.abs(dx) * 1.4;
}

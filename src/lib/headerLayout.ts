/**
 * Horizontal offset of the inline bar title inside its free region (the space
 * between the leading and trailing bar buttons, in row coordinates).
 *
 * Like UIKit: centred on the whole bar when it fits, shifted towards the free
 * side when wide buttons would cover it, and left at the region start (and
 * truncated by the caller) when it is wider than the region.
 */
export function inlineTitleOffset(rowWidth: number, regionStart: number, regionEnd: number, titleWidth: number): number {
  const free = regionEnd - regionStart;
  if (free <= 0 || titleWidth <= 0 || titleWidth >= free) return 0;
  const centred = rowWidth / 2 - titleWidth / 2;
  return Math.min(Math.max(centred, regionStart), regionEnd - titleWidth) - regionStart;
}

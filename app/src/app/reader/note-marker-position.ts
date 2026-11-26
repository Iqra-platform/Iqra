import type { Rect } from '../core/models';

export interface NoteMarkerPosition {
  x: number;
  y: number;
  size: number;
}

/** Half the visible 12px marker, with one pixel of clearance on each side. */
const CLEARANCE = 7;

/** Find a gap beside the anchor line, in pixels relative to this page. */
export function noteMarkerPosition(anchor: Rect, text: Rect[], width: number, height: number, rtl: boolean): NoteMarkerPosition | undefined {
  if (width < 2 * CLEARANCE || height < 2 * CLEARANCE) return undefined;
  const edge = rtl ? anchor.x : anchor.x + anchor.w;
  const preferred = Math.max(CLEARANCE, Math.min(edge, width - CLEARANCE));
  const middle = anchor.y + anchor.h / 2;
  for (const x of [preferred, ...(rtl ? [CLEARANCE, width - CLEARANCE] : [width - CLEARANCE, CLEARANCE])]) {
    let aboveStart = 0;
    let aboveEnd = anchor.y;
    let belowStart = anchor.y + anchor.h;
    let belowEnd = height;
    for (const box of text) {
      if (box.x >= x + CLEARANCE || box.x + box.w <= x - CLEARANCE) continue;
      const bottom = box.y + box.h;
      if (bottom <= middle) aboveStart = Math.max(aboveStart, bottom);
      else if (box.y >= middle) belowEnd = Math.min(belowEnd, box.y);
      else {
        aboveEnd = Math.min(aboveEnd, box.y);
        belowStart = Math.max(belowStart, bottom);
      }
    }
    const above = aboveEnd - aboveStart;
    const below = belowEnd - belowStart;
    // Use the closest line gap, shrinking the glyph when necessary while keeping the full tap target.
    if (above >= 10 && (above >= 2 * CLEARANCE || above >= below)) {
      return { x, y: Math.max((aboveStart + aboveEnd) / 2, aboveEnd - 12), size: Math.min(10, above - 4) };
    }
    if (below >= 10) {
      return { x, y: Math.min((belowStart + belowEnd) / 2, belowStart + 12), size: Math.min(10, below - 4) };
    }
  }
  return undefined;
}

import type { Rect } from '../core/models';

export interface NoteMarkerPosition {
  x: number;
  y: number;
  size: number;
}

/** Place the marker over the first selected fragment, in pixels relative to the page. */
export function noteMarkerPosition(anchor: Rect, text: Rect[]): NoteMarkerPosition {
  const x = anchor.x + anchor.w / 2;
  const middle = anchor.y + anchor.h / 2;
  let previousBottom = 0;
  let lineTop = anchor.y;
  for (const box of text) {
    if (box.x >= x + 7 || box.x + box.w <= x - 7) continue;
    const bottom = box.y + box.h;
    if (box.y + box.h / 2 < anchor.y) {
      previousBottom = Math.max(previousBottom, bottom);
    } else if (box.y <= middle && bottom >= anchor.y) {
      lineTop = Math.min(lineTop, box.y);
    }
  }
  const gap = Math.max(0, lineTop - previousBottom);
  const size = Math.max(4, Math.min(10, gap - 2));
  // Keep the glyph visible at the top of the page, even when the text boxes touch.
  return { x, y: Math.max((size + 2) / 2, lineTop - Math.min(gap / 2, 12)), size };
}

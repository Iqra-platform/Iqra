import type { Rect } from '../core/models';

export interface NoteMarkerPosition {
  x: number;
  y: number;
}

/** Visible note icon including its background padding, in CSS pixels. */
export const NOTE_MARKER_SIZE = 10;
export const NOTE_MARKER_LINE_GAP = 1;

export const NOTE_MARKER_STYLES = `
  .note-marker {
    position: absolute; z-index: 2; pointer-events: auto; display: grid; place-items: center;
    width: 28px; height: 24px; padding: 0; border: 0; background: none; color: var(--accent-fg); cursor: pointer;
    left: var(--note-x); top: var(--note-y); transform: translate(-50%, -50%);
  }
  .note-marker:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
`;

export const NOTE_MARKER_GLYPH_STYLE = `
  width: ${NOTE_MARKER_SIZE}px; height: ${NOTE_MARKER_SIZE}px; box-sizing: border-box;
  padding: 1px; border-radius: 2px; background: var(--accent);
`;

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
  // Keep the glyph visible at the top of the page, even when the text boxes touch.
  const offset = Math.min(gap / 2, NOTE_MARKER_SIZE / 2 + NOTE_MARKER_LINE_GAP);
  return { x, y: Math.max(NOTE_MARKER_SIZE / 2, lineTop - offset) };
}

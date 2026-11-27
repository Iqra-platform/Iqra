import { expect, it } from 'vitest';
import { noteMarkerPosition } from './note-marker-position';

const line = (y: number, h = 16) => ({ x: 20, y, w: 250, h });
const anchor = { x: 50, y: 48, w: 70, h: 16 };

it('leaves only one pixel between the marker and text when the gap is wide', () => {
  expect(noteMarkerPosition(anchor, [line(15), line(48), line(80)]))
    .toEqual({ x: 85, y: 42 });
  expect(noteMarkerPosition(anchor, [line(48)])).toEqual({ x: 85, y: 42 });
});

it('stays over the selected fragment when more room is available below or in the margin', () => {
  expect(noteMarkerPosition(anchor, [line(24), line(48), line(80)]))
    .toEqual({ x: 85, y: 44 });
});

it('keeps the marker at the line boundary when the text boxes touch', () => {
  expect(noteMarkerPosition(anchor, [line(32), line(48)]))
    .toEqual({ x: 85, y: 48 });
});

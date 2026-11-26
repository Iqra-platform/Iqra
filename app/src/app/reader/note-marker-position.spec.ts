import { expect, it } from 'vitest';
import { noteMarkerPosition } from './note-marker-position';

const line = (y: number, h = 16) => ({ x: 20, y, w: 250, h });
const anchor = { x: 50, y: 48, w: 70, h: 16 };

it('centers the marker in the gap above the selected line', () => {
  expect(noteMarkerPosition(anchor, [line(15), line(48), line(80)], 320, 120, false))
    .toEqual({ x: 120, y: 39.5, size: 10 });
});

it('uses the gap below when the line above is too close', () => {
  expect(noteMarkerPosition(anchor, [line(30), line(48), line(80)], 320, 120, true))
    .toEqual({ x: 50, y: 72, size: 10 });
});

it('shrinks the visible icon to fit a narrow gap before moving it to the margin', () => {
  expect(noteMarkerPosition(anchor, [line(22), line(48), line(66)], 320, 120, false))
    .toEqual({ x: 120, y: 43, size: 6 });
  expect(noteMarkerPosition(anchor, [line(31), line(48), line(66)], 320, 120, false)?.x).toBe(313);
});

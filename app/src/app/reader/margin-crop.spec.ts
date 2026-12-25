import { describe, expect, it, vi } from 'vitest';
import type { PageCrop } from '../core/models';
import {
  cropForPage,
  detectBookCrop,
  detectMarginsFromPixels,
  NO_CROP,
  resolveMarginCrop,
  samplePagesForAutoCrop,
  sanitizeCrop,
  unionPageCrops,
  ZERO_CROP,
} from './margin-crop';
import type { PageRenderer } from './pdf-session';

function makeBuffer(w: number, h: number, bg: [number, number, number] = [255, 255, 255]): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    buf[i * 4] = bg[0];
    buf[i * 4 + 1] = bg[1];
    buf[i * 4 + 2] = bg[2];
    buf[i * 4 + 3] = 255;
  }
  return buf;
}

function fillRect(
  buf: Uint8ClampedArray,
  w: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: [number, number, number],
): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y * w + x) * 4;
      buf[i] = color[0];
      buf[i + 1] = color[1];
      buf[i + 2] = color[2];
      buf[i + 3] = 255;
    }
  }
}

describe('margin-crop', () => {
  describe('sanitizeCrop', () => {
    it('clamps individual edges to 0.35 and handles non-finite or negative values', () => {
      expect(sanitizeCrop({ top: -0.2, right: 0.9, bottom: Number.NaN, left: 0.1 })).toEqual({
        top: 0,
        right: 0.35,
        bottom: 0,
        left: 0.1,
      });
    });

    it('proportionally caps opposite edges to 0.6', () => {
      const out = sanitizeCrop({ left: 0.35, right: 0.35, top: 0.35, bottom: 0.35 });
      expect(out.left + out.right).toBeLessThanOrEqual(0.6);
      expect(out.top + out.bottom).toBeLessThanOrEqual(0.6);
      expect(out).toEqual({ top: 0.3, right: 0.3, bottom: 0.3, left: 0.3 });
    });
  });

  describe('detectMarginsFromPixels', () => {
    it('detects clean white page margins minus breathing padding', () => {
      const buf = makeBuffer(200, 200);
      fillRect(buf, 200, 40, 30, 159, 169, [20, 20, 20]);
      const crop = detectMarginsFromPixels(buf, 200, 200)!;
      expect(crop.left).toBeCloseTo(0.2 - 0.015, 2);
      expect(crop.right).toBeCloseTo(0.2 - 0.015, 2);
      expect(crop.top).toBeCloseTo(0.15 - 0.015, 2);
      expect(crop.bottom).toBeCloseTo(0.15 - 0.015, 2);
    });

    it('ignores thin dark outer scanner border on a yellowed scanned page', () => {
      const buf = makeBuffer(200, 200, [235, 228, 210]);
      // 2px dark scanner border around the outside edge
      fillRect(buf, 200, 0, 0, 199, 1, [15, 15, 15]);
      fillRect(buf, 200, 0, 198, 199, 199, [15, 15, 15]);
      fillRect(buf, 200, 0, 0, 1, 199, [15, 15, 15]);
      fillRect(buf, 200, 198, 0, 199, 199, [15, 15, 15]);
      // Actual text block
      fillRect(buf, 200, 36, 28, 163, 171, [40, 36, 30]);
      const crop = detectMarginsFromPixels(buf, 200, 200)!;
      expect(crop.left).toBeCloseTo(0.18 - 0.015, 2);
      expect(crop.right).toBeCloseTo(0.18 - 0.015, 2);
      expect(crop.top).toBeCloseTo(0.14 - 0.015, 2);
      expect(crop.bottom).toBeCloseTo(0.14 - 0.015, 2);
    });

    it('returns null for blank pages, dark covers, and full-bleed pages', () => {
      expect(detectMarginsFromPixels(makeBuffer(200, 200), 200, 200)).toBeNull();
      expect(detectMarginsFromPixels(makeBuffer(200, 200, [25, 25, 30]), 200, 200)).toBeNull();

      const fullBleed = makeBuffer(200, 200);
      fillRect(fullBleed, 200, 4, 4, 195, 195, [20, 20, 20]);
      expect(detectMarginsFromPixels(fullBleed, 200, 200)).toBeNull();
    });
  });

  describe('sampling, union, and resolution', () => {
    it('skips page 1 cover when numPages >= 4 and collects up to 3 odd and 3 even pages', () => {
      const s = samplePagesForAutoCrop(20, 1);
      expect(s.odd).toHaveLength(3);
      expect(s.even).toHaveLength(3);
      expect(s.odd).not.toContain(1);
      expect(s.odd.every((p) => p % 2 === 1)).toBe(true);
      expect(s.even.every((p) => p % 2 === 0)).toBe(true);

      expect(samplePagesForAutoCrop(1, 1)).toEqual({ odd: [1], even: [] });
      expect(samplePagesForAutoCrop(2, 1)).toEqual({ odd: [1], even: [2] });
    });

    it('unionPageCrops keeps the safest (smallest) margin on each edge and skips nulls', () => {
      const a: PageCrop = { top: 0.12, right: 0.08, bottom: 0.1, left: 0.2 };
      const b: PageCrop = { top: 0.09, right: 0.14, bottom: 0.15, left: 0.16 };
      expect(unionPageCrops([null, a, b, null])).toEqual({ top: 0.09, right: 0.08, bottom: 0.1, left: 0.16 });
      expect(unionPageCrops([null, null])).toBeNull();
    });

    it('detectBookCrop detects odd and even pages separately and falls back across parity for 1-page docs', async () => {
      const oddCrop: PageCrop = { top: 0.1, right: 0.08, bottom: 0.1, left: 0.2 };
      const evenCrop: PageCrop = { top: 0.1, right: 0.2, bottom: 0.1, left: 0.08 };
      const renderer = {
        numPages: 10,
        detectPageCrop: vi.fn(async (p: number) => (p % 2 === 1 ? oddCrop : evenCrop)),
      } as unknown as PageRenderer;
      expect(await detectBookCrop(renderer, 3)).toEqual({ odd: oddCrop, even: evenCrop });

      const onePage = {
        numPages: 1,
        detectPageCrop: vi.fn(async () => oddCrop),
      } as unknown as PageRenderer;
      expect(await detectBookCrop(onePage, 1)).toEqual({ odd: oddCrop, even: oddCrop });
    });

    it('resolveMarginCrop and cropForPage handle off, auto, and manual modes', () => {
      const auto = { odd: { top: 0.1, right: 0.05, bottom: 0.1, left: 0.15 }, even: { top: 0.1, right: 0.15, bottom: 0.1, left: 0.05 } };
      expect(resolveMarginCrop(undefined, auto)).toEqual(NO_CROP);
      expect(resolveMarginCrop({ mode: 'off' }, auto)).toEqual(NO_CROP);
      expect(resolveMarginCrop({ mode: 'auto' }, null)).toEqual(NO_CROP);
      expect(resolveMarginCrop({ mode: 'auto' }, auto)).toEqual(auto);

      const uniform = resolveMarginCrop({ mode: 'manual', all: auto.odd }, auto);
      expect(cropForPage(uniform, 1)).toEqual(auto.odd);
      expect(cropForPage(uniform, 2)).toEqual(auto.odd);

      const split = resolveMarginCrop({ mode: 'manual', oddEven: true, all: auto.odd, even: auto.even }, null);
      expect(cropForPage(split, 3)).toEqual(auto.odd);
      expect(cropForPage(split, 4)).toEqual(auto.even);
      expect(cropForPage(resolveMarginCrop({ mode: 'manual' }, null), 1)).toEqual(ZERO_CROP);
    });
  });
});

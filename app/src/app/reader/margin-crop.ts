import type { MarginCrop, PageCrop } from '../core/models';
import type { PageRenderer } from './pdf-session';

export const MAX_EDGE_CROP = 0.35;
export const MAX_AXIS_CROP = 0.6;
export const MANUAL_MAX_PCT = 30;
const EDGE_PADDING = 0.015;
const SCAN_IGNORE_FRAC = 0.015;
const RING_INSET_FRAC = 0.025;
const MIN_BG_LUMA = 150;
const LUMA_DROP = 24;
const CHROMA_DELTA = 35;

export const ZERO_CROP: PageCrop = { top: 0, right: 0, bottom: 0, left: 0 };

export interface ResolvedCrop {
  odd: PageCrop;
  even: PageCrop;
}

export const NO_CROP: ResolvedCrop = { odd: ZERO_CROP, even: ZERO_CROP };

const round3 = (v: number): number => Math.round(v * 1000) / 1000;
const clampEdge = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(MAX_EDGE_CROP, Math.max(0, v)) : 0;

/** Clamps each edge to [0, 0.35] and proportionally caps opposite pairs to <= 0.6. */
export function sanitizeCrop(c?: Partial<PageCrop>): PageCrop {
  if (!c) return { ...ZERO_CROP };
  let top = clampEdge(c.top);
  let right = clampEdge(c.right);
  let bottom = clampEdge(c.bottom);
  let left = clampEdge(c.left);
  const h = left + right;
  if (h > MAX_AXIS_CROP) {
    const k = MAX_AXIS_CROP / h;
    left *= k;
    right *= k;
  }
  const v = top + bottom;
  if (v > MAX_AXIS_CROP) {
    const k = MAX_AXIS_CROP / v;
    top *= k;
    bottom *= k;
  }
  return { top: round3(top), right: round3(right), bottom: round3(bottom), left: round3(left) };
}

export function isZeroCrop(c: PageCrop): boolean {
  return c.top <= 0.001 && c.right <= 0.001 && c.bottom <= 0.001 && c.left <= 0.001;
}

export function cropsEqual(a: PageCrop, b: PageCrop, tol = 0.005): boolean {
  return (
    Math.abs(a.top - b.top) <= tol &&
    Math.abs(a.right - b.right) <= tol &&
    Math.abs(a.bottom - b.bottom) <= tol &&
    Math.abs(a.left - b.left) <= tol
  );
}

/** 1-indexed page number -> odd/even crop. */
export function cropForPage(resolved: ResolvedCrop, page: number): PageCrop {
  return page % 2 === 1 ? resolved.odd : resolved.even;
}

export function resolveMarginCrop(setting: MarginCrop | undefined, auto: ResolvedCrop | null): ResolvedCrop {
  if (!setting || setting.mode === 'off') return NO_CROP;
  if (setting.mode === 'auto') {
    return auto ? { odd: sanitizeCrop(auto.odd), even: sanitizeCrop(auto.even) } : NO_CROP;
  }
  const odd = sanitizeCrop(setting.all);
  const even = setting.oddEven ? sanitizeCrop(setting.even) : odd;
  return { odd, even };
}

function pixelLuma(rgba: Uint8ClampedArray, idx: number): number {
  if (rgba[idx + 3] < 16) return 255;
  return 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
}

function isInk(rgba: Uint8ClampedArray, idx: number, threshold: number): boolean {
  if (rgba[idx + 3] < 16) return false;
  const r = rgba[idx];
  const g = rgba[idx + 1];
  const b = rgba[idx + 2];
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  if (luma < threshold) return true;
  const chroma = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
  return chroma > CHROMA_DELTA;
}

/**
 * Estimates blank margins around page content from an RGBA pixel buffer.
 * Returns null for blank pages, dark covers, or full-bleed pages touching the edges.
 */
export function detectMarginsFromPixels(rgba: Uint8ClampedArray, width: number, height: number): PageCrop | null {
  if (width < 16 || height < 16 || rgba.length < width * height * 4) return null;

  const ringInset = Math.max(2, Math.round(Math.min(width, height) * RING_INSET_FRAC));
  const ringLuma: number[] = [];
  const x0 = ringInset;
  const x1 = width - 1 - ringInset;
  const y0 = ringInset;
  const y1 = height - 1 - ringInset;
  for (let x = x0; x <= x1; x++) {
    ringLuma.push(pixelLuma(rgba, (y0 * width + x) * 4));
    ringLuma.push(pixelLuma(rgba, (y1 * width + x) * 4));
  }
  for (let y = y0 + 1; y < y1; y++) {
    ringLuma.push(pixelLuma(rgba, (y * width + x0) * 4));
    ringLuma.push(pixelLuma(rgba, (y * width + x1) * 4));
  }
  if (ringLuma.length === 0) return null;
  ringLuma.sort((a, b) => a - b);
  const bgLuma = ringLuma[Math.floor((ringLuma.length - 1) * 0.75)];
  if (bgLuma < MIN_BG_LUMA) return null;

  const threshold = bgLuma - LUMA_DROP;
  const ignoreX = Math.max(1, Math.round(width * SCAN_IGNORE_FRAC));
  const ignoreY = Math.max(1, Math.round(height * SCAN_IGNORE_FRAC));
  const scanX0 = ignoreX;
  const scanX1 = width - 1 - ignoreX;
  const scanY0 = ignoreY;
  const scanY1 = height - 1 - ignoreY;

  const rowInk = new Uint16Array(height);
  const colInk = new Uint16Array(width);
  for (let y = scanY0; y <= scanY1; y++) {
    const rowOff = y * width;
    for (let x = scanX0; x <= scanX1; x++) {
      if (isInk(rgba, (rowOff + x) * 4, threshold)) {
        rowInk[y]++;
        colInk[x]++;
      }
    }
  }

  const minRowInk = Math.max(2, Math.round(width * 0.006));
  const minColInk = Math.max(2, Math.round(height * 0.006));

  let firstY = -1;
  let lastY = -1;
  for (let y = scanY0; y <= scanY1; y++) {
    if (rowInk[y] >= minRowInk) {
      if (firstY < 0) firstY = y;
      lastY = y;
    }
  }
  let firstX = -1;
  let lastX = -1;
  for (let x = scanX0; x <= scanX1; x++) {
    if (colInk[x] >= minColInk) {
      if (firstX < 0) firstX = x;
      lastX = x;
    }
  }
  if (firstX < 0 || firstY < 0) return null;

  const left = Math.max(0, firstX / width - EDGE_PADDING);
  const right = Math.max(0, (width - 1 - lastX) / width - EDGE_PADDING);
  const top = Math.max(0, firstY / height - EDGE_PADDING);
  const bottom = Math.max(0, (height - 1 - lastY) / height - EDGE_PADDING);
  if (left + right < 0.03 && top + bottom < 0.03) return null;

  return sanitizeCrop({ top, right, bottom, left });
}

/** Picks up to 3 odd and 3 even representative pages, skipping page 1 (likely cover) when numPages >= 4. */
export function samplePagesForAutoCrop(numPages: number, currentPage: number): { odd: number[]; even: number[] } {
  if (numPages <= 0) return { odd: [], even: [] };
  if (numPages === 1) return { odd: [1], even: [] };

  const minPage = numPages >= 4 ? 2 : 1;
  const raw = [
    currentPage >= minPage ? currentPage : -1,
    currentPage + 1,
    currentPage - 1,
    currentPage + 2,
    Math.round(numPages * 0.25),
    Math.round(numPages * 0.5),
    Math.round(numPages * 0.75),
    2,
    3,
    4,
    5,
    1,
  ];
  const seen = new Set<number>();
  const odd: number[] = [];
  const even: number[] = [];
  for (const candidate of raw) {
    if (candidate < minPage || candidate > numPages) continue;
    const p = Math.round(candidate);
    if (seen.has(p)) continue;
    seen.add(p);
    if (p % 2 === 1 && odd.length < 3) odd.push(p);
    else if (p % 2 === 0 && even.length < 3) even.push(p);
    if (odd.length >= 3 && even.length >= 3) break;
  }
  return { odd, even };
}

/** Combines multiple page crops safely by keeping the smallest margin on every edge. */
export function unionPageCrops(crops: (PageCrop | null)[]): PageCrop | null {
  const valid = crops.filter((c): c is PageCrop => c !== null);
  if (valid.length === 0) return null;
  return sanitizeCrop({
    top: Math.min(...valid.map((c) => c.top)),
    right: Math.min(...valid.map((c) => c.right)),
    bottom: Math.min(...valid.map((c) => c.bottom)),
    left: Math.min(...valid.map((c) => c.left)),
  });
}

/** Samples representative odd and even pages sequentially and returns safe union bounds for each parity. */
export async function detectBookCrop(renderer: PageRenderer, currentPage: number): Promise<ResolvedCrop> {
  if (!renderer.detectPageCrop) return NO_CROP;
  const { odd: oddPages, even: evenPages } = samplePagesForAutoCrop(renderer.numPages, currentPage);
  const sample = async (pages: number[]): Promise<(PageCrop | null)[]> => {
    const out: (PageCrop | null)[] = [];
    for (const page of pages) {
      try {
        out.push(await renderer.detectPageCrop!(page));
      } catch {
        out.push(null);
      }
    }
    return out;
  };
  const oddResults = await sample(oddPages);
  const evenResults = await sample(evenPages);
  const oddCrop = unionPageCrops(oddResults);
  const evenCrop = unionPageCrops(evenResults);
  const odd = oddCrop ?? evenCrop ?? ZERO_CROP;
  const even = evenCrop ?? oddCrop ?? ZERO_CROP;
  return { odd, even };
}

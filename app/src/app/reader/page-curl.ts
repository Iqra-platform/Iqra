export const PAGE_CURL_MS = 220;

export interface FoldPoint { x: number; y: number }
export interface FoldPaper { width: number; height: number; pickup: FoldPoint }
export interface CornerFold { front: string; back: string; shading: string }

export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function foldPaper(width: number, height: number, pickupY: number, fromRight: boolean): FoldPaper {
  const y = Math.max(0, Math.min(height, pickupY));
  return { width, height, pickup: { x: fromRight ? width : 0, y: y < 26 ? 0 : height - y < 26 ? height : y } };
}

export function foldAt(paper: FoldPaper, delta: FoldPoint): CornerFold | null {
  const { width, height, pickup } = paper;
  const lengthSquared = delta.x * delta.x + delta.y * delta.y;
  if (!lengthSquared || width <= 0 || height <= 0) return null;
  const spineX = pickup.x === 0 ? width : 0;
  // Each hinge end must be at least as close to the dragged edge as to the original pickup.
  const limit = (y: number) => 2 * ((spineX - pickup.x) * delta.x + (y - pickup.y) * delta.y) / lengthSquared;
  const distance = Math.sqrt(lengthSquared) * Math.max(0, Math.min(1, limit(0), limit(height)));
  if (distance < 1) return null;
  const normal = { x: -delta.x / Math.sqrt(lengthSquared), y: -delta.y / Math.sqrt(lengthSquared) };
  const crease = { x: pickup.x - normal.x * distance / 2, y: pickup.y - normal.y * distance / 2 };
  const signed = (p: FoldPoint) => (p.x - crease.x) * normal.x + (p.y - crease.y) * normal.y;
  const corners = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
  const front = clip(corners, (p) => -signed(p));
  const back = clip(corners, signed).map((p) => ({
    x: p.x - 2 * signed(p) * normal.x, y: p.y - 2 * signed(p) * normal.y,
  }));
  // Place the shaded part of the paper relative to the crease, not the viewport.
  const projection = (p: FoldPoint) => -p.x * normal.x - p.y * normal.y;
  const start = Math.min(...corners.map(projection));
  const extent = Math.abs(normal.x) * width + Math.abs(normal.y) * height;
  const stop = (offset: number) => ((projection(crease) - start + offset) / extent * 100).toFixed(2) + '%';
  const angle = Math.atan2(-normal.x, normal.y) * 180 / Math.PI;
  return {
    front: polygon(front), back: polygon(back),
    shading: `linear-gradient(${angle}deg, #0005 ${stop(0)}, #0002 ${stop(Math.min(10, distance * .12))}, #fff2 ${stop(distance * .32)}, transparent ${stop(distance * .5)})`,
  };
}

function clip(points: FoldPoint[], distance: (point: FoldPoint) => number): FoldPoint[] {
  const result: FoldPoint[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const da = distance(a), db = distance(b);
    if (da >= 0) result.push(a);
    if ((da >= 0) !== (db >= 0)) result.push(interpolate(a, b, da / (da - db)));
  }
  return result;
}

function polygon(points: FoldPoint[]): string {
  if (points.length < 3) return 'polygon(0 0, 0 0, 0 0)';
  return 'polygon(' + points.map(({x,y}) => `${x.toFixed(2)}px ${y.toFixed(2)}px`).join(', ') + ')';
}

function interpolate(a: FoldPoint, b: FoldPoint, progress: number): FoldPoint {
  return { x: a.x + (b.x - a.x) * progress, y: a.y + (b.y - a.y) * progress };
}

export function animateFold(from: FoldPoint, to: FoldPoint, paint: (delta: FoldPoint) => void, finish: () => void): () => void {
  let frame: number;
  let then: number | undefined;
  const tick = (time: number) => {
    then ??= time;
    const progress = Math.min(1, (time - then) / PAGE_CURL_MS);
    if (progress === 1) { finish(); return; }
    paint(interpolate(from, to, 1 - (1 - progress) ** 2));
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}

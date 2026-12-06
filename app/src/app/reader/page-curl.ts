export const PAGE_CURL_MS = 220;

export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function curlAngle(offset: number, width: number): number {
  return width > 0 ? Math.max(-90, Math.min(90, 90 * offset / width)) : 0;
}

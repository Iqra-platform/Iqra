/** Where Back goes when there is no app page behind (a reload or a deep link): one level up, else the Library. */
export function backFallback(url: string): string {
  const path = url.split(/[?#]/)[0];
  if (path === '/settings/downloads') return '/settings?section=storage';
  if (path === '/privacy' || (path === '/settings' && /[?&]section=/.test(url))) return '/settings';
  if (path.startsWith('/settings/')) return '/settings';
  if (path === '/settings' || path.startsWith('/profile/')) return '/profile';
  return '/library';
}

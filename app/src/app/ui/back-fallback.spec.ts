import { describe, expect, it } from 'vitest';
import { backFallback } from './back-fallback';

describe('backFallback', () => {
  it('steps up one level from pages under Settings and Profile', () => {
    expect(backFallback('/settings/downloads')).toBe('/settings?section=storage');
    expect(backFallback('/settings?section=data')).toBe('/settings');
    expect(backFallback('/privacy')).toBe('/settings');
    expect(backFallback('/settings')).toBe('/profile');
    expect(backFallback('/settings?legal=terms')).toBe('/profile');
    expect(backFallback('/profile/stats')).toBe('/profile');
    expect(backFallback('/profile/stats?x=1')).toBe('/profile');
  });

  it('falls back to the Library elsewhere', () => {
    expect(backFallback('/notes')).toBe('/library');
    expect(backFallback('/profile')).toBe('/library');
    expect(backFallback('/community')).toBe('/library');
    expect(backFallback('/settingsx')).toBe('/library');
  });
});

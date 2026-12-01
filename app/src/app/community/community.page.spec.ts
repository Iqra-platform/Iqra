import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { signedInGuard } from '../auth/auth.guard';
import { routes } from '../app.routes';
import { CommunityPage } from './community.page';

describe('community route', () => {
  it('is a lazy page behind the signed-in guard', () => {
    const route = routes.find((r) => r.path === 'community')!;
    expect(typeof route.loadComponent).toBe('function');
    expect(route.canActivate).toEqual([signedInGuard]);
  });
});

describe('CommunityPage', () => {
  let fixture: ComponentFixture<CommunityPage>;
  let el: HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(CommunityPage);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    TestBed.resetTestingModule();
  });

  const tabs = () => Array.from(el.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const panel = () => el.querySelector('[data-testid="community-panel"]')!.textContent!.replace(/\s+/g, ' ');

  it('defaults to Circles, marked Coming soon', () => {
    expect(tabs().map((t) => [t.textContent!.trim(), t.getAttribute('aria-selected')])).toEqual([['Circles', 'true'], ['Leaderboard', 'false']]);
    expect(panel()).toContain('Coming soon');
    expect(panel()).toContain('Small groups reading the same book');
    expect(panel()).toContain('Preview');
  });

  it('switching to Leaderboard shows its panel', () => {
    tabs()[1].click();
    fixture.detectChanges();
    expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
    expect(panel()).toContain('See how your reading time compares');
    expect(el.querySelector('[role="tabpanel"]')!.getAttribute('aria-labelledby')).toBe('tab-leaderboard');
  });

  it('has no controls besides the two tabs', () => {
    expect(el.querySelectorAll('a, input, select, textarea').length).toBe(0);
    expect(el.querySelectorAll('button').length).toBe(2);
  });
});

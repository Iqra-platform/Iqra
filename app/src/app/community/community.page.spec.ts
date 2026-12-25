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

  const panel = () => el.querySelector('[data-testid="community-panel"]')!.textContent!.replace(/\s+/g, ' ');

  it('shows the calm Reading Circles preview marked Coming soon without a leaderboard or BYOB jargon', () => {
    expect(panel()).toContain('Coming soon');
    expect(panel()).toContain('Reading Circles');
    expect(panel()).toContain('Early preview');
    expect(panel().toLowerCase()).not.toContain('leaderboard');
    expect(panel().toLowerCase()).not.toContain('byob');
  });

  it('keeps the coming-soon page completely offline and static with no controls', () => {
    expect(el.querySelectorAll('a, button, input, select, textarea').length).toBe(0);
    expect(el.textContent).toContain('private');
  });
});

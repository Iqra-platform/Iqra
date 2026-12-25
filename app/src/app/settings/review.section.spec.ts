import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DB, IqraDb } from '../core/db';
import { devicePrefKey } from '../core/device-prefs';
import { newId } from '../core/ids';
import { SettingsService } from '../core/settings.service';
import { ReviewSection } from './review.section';

describe('ReviewSection', () => {
  let db: IqraDb;
  let fixture: ComponentFixture<ReviewSection>;
  let settings: SettingsService;

  beforeEach(async () => {
    localStorage.removeItem(devicePrefKey('reviewDailyLimit'));
    db = new IqraDb(`iqra-test-${newId()}`);
    TestBed.configureTestingModule({ providers: [{ provide: DB, useValue: db }] });
    settings = TestBed.inject(SettingsService);
    fixture = TestBed.createComponent(ReviewSection);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(async () => {
    fixture.destroy();
    localStorage.removeItem(devicePrefKey('reviewDailyLimit'));
    TestBed.resetTestingModule();
    await db.delete();
  });

  const toggle = () => fixture.nativeElement.querySelector('[data-testid="delete-review-with-note"]') as HTMLInputElement;

  it('defaults deleteReviewWithNote to checked and persists toggling off and back on', async () => {
    expect(toggle().checked).toBe(true);

    toggle().checked = false;
    toggle().dispatchEvent(new Event('change'));
    await vi.waitFor(async () => expect((await db.settings.get('settings'))?.deleteReviewWithNote).toBe(false));
    fixture.detectChanges();
    expect(toggle().checked).toBe(false);

    toggle().checked = true;
    toggle().dispatchEvent(new Event('change'));
    await vi.waitFor(async () => expect((await db.settings.get('settings'))?.deleteReviewWithNote).toBe(true));
    fixture.detectChanges();
    expect(toggle().checked).toBe(true);
  });

  it('reverts the toggle and shows an error alert if saving fails', async () => {
    vi.spyOn(settings, 'update').mockRejectedValueOnce(new Error('disk full'));
    toggle().checked = false;
    toggle().dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
    });
    expect(toggle().checked).toBe(true);
  });
});

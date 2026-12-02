import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { PAGE_RELOAD } from '../core/chunk-reload';
import type { Settings } from '../core/models';
import { SettingsService } from '../core/settings.service';
import { AppearanceSection } from './appearance.section';

describe('AppearanceSection', () => {
  const settings = signal<Partial<Settings>>({});
  const update = vi.fn(async (patch: Partial<Settings>) => { settings.update((s) => ({ ...s, ...patch })); });

  function render(initial: Partial<Settings>) {
    settings.set(initial);
    update.mockClear();
    TestBed.configureTestingModule({
      providers: [
        { provide: SettingsService, useValue: { settings, update } },
        { provide: PAGE_RELOAD, useValue: () => undefined },
      ],
    });
    const fixture = TestBed.createComponent(AppearanceSection);
    fixture.detectChanges();
    const radios = () => [...fixture.nativeElement.querySelectorAll('input[name="iqra-theme"]')] as HTMLInputElement[];
    return { fixture, radios };
  }

  it('offers Modern, Calm, Dark and System, in that order', () => {
    const { fixture } = render({ appTheme: 'calm' });
    const labels = [...fixture.nativeElement.querySelectorAll('fieldset:first-of-type .option span:not([aria-hidden])')].map((s) => (s as HTMLElement).textContent?.trim());
    expect(labels).toEqual(['Modern', 'Calm', 'Dark', 'System']);
  });

  it('shows an old Light selection as Modern and a record without a theme as System', () => {
    expect(render({ appTheme: 'light' }).radios().find((r) => r.checked)?.value).toBe('light');
    TestBed.resetTestingModule();
    expect(render({}).radios().find((r) => r.checked)?.value).toBe('system');
  });

  it('remembers Modern or Calm as the light theme System uses by day', () => {
    const { radios } = render({ appTheme: 'system' });
    radios().find((r) => r.value === 'calm')!.dispatchEvent(new Event('change'));
    expect(update).toHaveBeenLastCalledWith({ appTheme: 'calm', appLightTheme: 'calm' });
    radios().find((r) => r.value === 'light')!.dispatchEvent(new Event('change'));
    expect(update).toHaveBeenLastCalledWith({ appTheme: 'light', appLightTheme: 'light' });
  });

  it('leaves the light theme alone when Dark or System is chosen', () => {
    const { radios } = render({ appTheme: 'calm', appLightTheme: 'calm' });
    radios().find((r) => r.value === 'dark')!.dispatchEvent(new Event('change'));
    expect(update).toHaveBeenLastCalledWith({ appTheme: 'dark' });
    radios().find((r) => r.value === 'system')!.dispatchEvent(new Event('change'));
    expect(update).toHaveBeenLastCalledWith({ appTheme: 'system' });
  });
});

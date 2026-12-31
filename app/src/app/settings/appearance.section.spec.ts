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
    const paletteRadios = () => [...fixture.nativeElement.querySelectorAll('input[name="iqra-palette"]')] as HTMLInputElement[];
    const modeRadios = () => [...fixture.nativeElement.querySelectorAll('input[name="iqra-theme"]')] as HTMLInputElement[];
    return { fixture, paletteRadios, modeRadios };
  }

  afterEach(() => TestBed.resetTestingModule());

  it('offers Warm Linen, Andalusian Emerald, and Reading Lamp palettes plus Light, Dark and System modes', () => {
    const { fixture, paletteRadios, modeRadios } = render({ appTheme: 'calm', appPalette: 'linen' });
    const paletteNames = [...fixture.nativeElement.querySelectorAll('.palette-name')].map((s) => (s as HTMLElement).textContent?.trim());
    expect(paletteNames).toEqual(['Warm Linen', 'Andalusian Emerald', 'Reading Lamp']);
    expect(paletteRadios().find((r) => r.checked)?.value).toBe('linen');
    expect(modeRadios().map((r) => r.value)).toEqual(['light', 'dark', 'system']);
    expect(modeRadios().find((r) => r.checked)?.value).toBe('light');
  });

  it('defaults missing palette to Warm Linen, preserves emerald, maps legacy atelier to modern, and maps legacy Calm to Light and missing theme to System', () => {
    expect(render({ appTheme: 'calm' }).modeRadios().find((r) => r.checked)?.value).toBe('light');
    TestBed.resetTestingModule();
    expect(render({ appPalette: 'emerald' }).paletteRadios().find((r) => r.checked)?.value).toBe('emerald');
    TestBed.resetTestingModule();
    expect(render({ appPalette: 'atelier' }).paletteRadios().find((r) => r.checked)?.value).toBe('modern');
    TestBed.resetTestingModule();
    const empty = render({});
    expect(empty.paletteRadios().find((r) => r.checked)?.value).toBe('linen');
    expect(empty.modeRadios().find((r) => r.checked)?.value).toBe('system');
  });

  it('saves palette changes independently of Light, Dark and System modes', () => {
    const { paletteRadios, modeRadios } = render({ appTheme: 'system', appPalette: 'linen' });
    paletteRadios().find((r) => r.value === 'emerald')!.dispatchEvent(new Event('change'));
    expect(update).toHaveBeenLastCalledWith({ appPalette: 'emerald' });
    paletteRadios().find((r) => r.value === 'modern')!.dispatchEvent(new Event('change'));
    expect(update).toHaveBeenLastCalledWith({ appPalette: 'modern' });
    paletteRadios().find((r) => r.value === 'linen')!.dispatchEvent(new Event('change'));
    expect(update).toHaveBeenLastCalledWith({ appPalette: 'linen' });

    modeRadios().find((r) => r.value === 'light')!.dispatchEvent(new Event('change'));
    expect(update).toHaveBeenLastCalledWith({ appTheme: 'light', appLightTheme: 'light' });
    modeRadios().find((r) => r.value === 'dark')!.dispatchEvent(new Event('change'));
    expect(update).toHaveBeenLastCalledWith({ appTheme: 'dark' });
    modeRadios().find((r) => r.value === 'system')!.dispatchEvent(new Event('change'));
    expect(update).toHaveBeenLastCalledWith({ appTheme: 'system' });
  });
});

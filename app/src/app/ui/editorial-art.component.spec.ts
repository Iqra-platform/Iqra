import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { EditorialArtComponent, type EditorialArtName } from './editorial-art.component';
import { icon, type IconName } from './icons';

describe('Iqra custom vectors', () => {
  it('renders an accessible hidden SVG for every EditorialArtName variant', () => {
    const names: EditorialArtName[] = ['library', 'notes', 'review', 'community'];
    for (const name of names) {
      const fixture = TestBed.createComponent(EditorialArtComponent);
      fixture.componentRef.setInput('name', name);
      fixture.detectChanges();
      const svg = (fixture.nativeElement as HTMLElement).querySelector('svg.art');
      expect(svg).not.toBeNull();
      expect(svg!.getAttribute('aria-hidden')).toBe('true');
      fixture.destroy();
    }
  });

  it('renders bespoke SVG markup for core navigation and action icons', () => {
    const names: IconName[] = ['library', 'notes', 'cards', 'community', 'user', 'share', 'snooze', 'bookOpen', 'highlighter'];
    for (const name of names) {
      const markup = icon(name, 20);
      expect(markup).toContain('class="ic"');
      expect(markup).toContain('width="20"');
      expect(markup).toContain('viewBox="0 0 24 24"');
    }
  });
});

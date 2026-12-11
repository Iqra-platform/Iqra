import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { DonutComponent, type DonutSlice } from './donut.component';

const SLICES: DonutSlice[] = [
  { key: 'a', label: 'كتاب الصلاة', pct: 60, color: 'red' },
  { key: 'b', label: 'English Title', pct: 30, color: 'blue' },
  { key: 'other', label: 'Other (2)', pct: 10, color: 'gray', count: 2 },
];

function render(slices: DonutSlice[], expanded = false) {
  const fixture = TestBed.createComponent(DonutComponent);
  fixture.componentRef.setInput('slices', slices);
  fixture.componentRef.setInput('expanded', expanded);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('DonutComponent', () => {
  it('isolates every label in a bdi inside a row that follows the UI direction', () => {
    const { el } = render(SLICES);
    const names = [...el.querySelectorAll('.leg li .n')];
    expect(names).toHaveLength(3);
    for (const n of names) {
      expect(n.hasAttribute('dir')).toBe(false);
      expect(n.querySelector('bdi')).not.toBeNull();
    }
  });

  it('asks to open Other into its own slices, and offers to group them again once open', () => {
    const { fixture, el } = render(SLICES);
    let expanded = 0;
    let collapsed = 0;
    fixture.componentInstance.expand.subscribe(() => expanded++);
    fixture.componentInstance.collapse.subscribe(() => collapsed++);
    const other = el.querySelector<HTMLButtonElement>('[data-testid="donut-other"]')!;
    expect(other.getAttribute('aria-label')).toBe('Show the 2 in Other');
    expect(el.querySelector('[data-testid="donut-group"]')).toBeNull();
    other.click();
    expect(expanded).toBe(1);

    fixture.componentRef.setInput('slices', SLICES.slice(0, 2));
    fixture.componentRef.setInput('expanded', true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="donut-other"]')).toBeNull();
    el.querySelector<HTMLButtonElement>('[data-testid="donut-group"]')!.click();
    expect(collapsed).toBe(1);
  });
});

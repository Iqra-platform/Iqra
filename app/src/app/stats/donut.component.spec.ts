import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { DonutComponent, type DonutSlice } from './donut.component';

const SLICES: DonutSlice[] = [
  { key: 'a', label: 'كتاب الصلاة', pct: 60, color: 'red' },
  { key: 'b', label: 'English Title', pct: 30, color: 'blue' },
  {
    key: 'other', label: 'Other (2)', pct: 10, color: 'gray',
    members: [{ key: 'c', label: 'Third', pct: 9 }, { key: 'd', label: 'Fourth', pct: 0 }],
  },
];

function render(slices: DonutSlice[]) {
  const fixture = TestBed.createComponent(DonutComponent);
  fixture.componentRef.setInput('slices', slices);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('DonutComponent', () => {
  it('isolates every label in a bdi inside a row that follows the UI direction', () => {
    const { el } = render(SLICES);
    const names = [...el.querySelectorAll('.leg > li .n')];
    expect(names).toHaveLength(3);
    for (const n of names) {
      expect(n.hasAttribute('dir')).toBe(false);
      expect(n.querySelector('bdi')).not.toBeNull();
    }
  });

  it('opens Other to list the books it holds, and closes it again', () => {
    const { fixture, el } = render(SLICES);
    const other = el.querySelector<HTMLButtonElement>('[data-testid="donut-other"]')!;
    expect(other.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('[data-testid="donut-members"]')).toBeNull();
    other.click();
    fixture.detectChanges();
    expect(other.getAttribute('aria-expanded')).toBe('true');
    const rows = [...el.querySelectorAll('[data-testid="donut-members"] li')].map((li) => li.textContent!.replace(/\s+/g, ' ').trim());
    expect(rows).toEqual(['Third 9%', 'Fourth <1%']);
    other.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="donut-members"]')).toBeNull();
  });

  it('keeps a plain Other row when it has no members', () => {
    const { el } = render([{ key: 'other', label: 'Other (3)', pct: 100, color: 'gray' }]);
    expect(el.querySelector('[data-testid="donut-other"]')).toBeNull();
    expect(el.textContent).toContain('Other (3)');
  });
});

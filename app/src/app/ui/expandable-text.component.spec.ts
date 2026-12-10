import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExpandableTextComponent } from './expandable-text.component';

/** jsdom has no layout: fake the paragraph's heights to say whether it overflows. */
function fakeHeights(scroll: number, client: number) {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(scroll);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(client);
}

async function render(text: string, clampLines: number | null) {
  const fixture = TestBed.createComponent(ExpandableTextComponent);
  fixture.componentRef.setInput('text', text);
  fixture.componentRef.setInput('clampLines', clampLines);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('ExpandableTextComponent line clamp', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows the whole text clamped and offers Show more only when it overflows', async () => {
    fakeHeights(120, 40);
    const { fixture, el } = await render('A long note. '.repeat(30), 2);
    const p = el.querySelector('p')!;
    expect(p.classList.contains('clamped')).toBe(true);
    expect(p.textContent).not.toContain('\u2026');
    const more = el.querySelector<HTMLButtonElement>('button.more')!;
    expect(more.getAttribute('aria-expanded')).toBe('false');
    more.click();
    fixture.detectChanges();
    expect(p.classList.contains('open')).toBe(true);
    expect(more.getAttribute('aria-expanded')).toBe('true');
  });

  it('has no toggle when the text fits in its lines', async () => {
    fakeHeights(40, 40);
    const { el } = await render('Short note', 2);
    expect(el.querySelector('button.more')).toBeNull();
  });

  it('keeps the character preview when no clamp is asked for', async () => {
    const { el } = await render('word '.repeat(60), null);
    expect(el.querySelector('p')!.classList.contains('clamped')).toBe(false);
    expect(el.querySelector('p')!.textContent).toContain('\u2026');
  });
});

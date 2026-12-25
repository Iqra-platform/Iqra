import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MouseSelectionDirective } from './mouse-selection.directive';
import { SelectionService } from './selection.service';

@Component({
  imports: [MouseSelectionDirective],
  template: `<div class="text-layer" iqraMouseSelection></div>`,
})
class HostComponent {}

function ptr(type: string, x: number, y: number, pointerType = 'mouse', buttons = 1): MouseEvent {
  const e = new MouseEvent(type, { clientX: x, clientY: y, button: 0, buttons, bubbles: true, cancelable: true });
  Object.defineProperties(e, { pointerType: { value: pointerType }, pointerId: { value: 1 } });
  return e;
}

describe('MouseSelectionDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let layer: HTMLElement;
  let selection: { beginMouseDrag: ReturnType<typeof vi.fn>; endMouseDrag: ReturnType<typeof vi.fn> };
  let first: HTMLElement;
  let second: HTMLElement;

  beforeEach(() => {
    selection = { beginMouseDrag: vi.fn(), endMouseDrag: vi.fn() };
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [{ provide: SelectionService, useValue: selection }],
    });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    layer = (fixture.nativeElement as HTMLElement).querySelector('.text-layer')!;
    document.body.appendChild(layer);

    first = document.createElement('span');
    first.dataset['item'] = '0';
    first.textContent = 'Hello';
    vi.spyOn(first, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 60, 16));

    second = document.createElement('span');
    second.dataset['item'] = '1';
    second.textContent = 'world';
    vi.spyOn(second, 'getBoundingClientRect').mockReturnValue(new DOMRect(172, 100, 60, 16));

    layer.append(first, second);
    window.getSelection()?.removeAllRanges();
  });

  afterEach(() => {
    fixture.destroy();
    window.getSelection()?.removeAllRanges();
    layer.remove();
  });

  it('selects between spans when dragging directly from a span', () => {
    first.dispatchEvent(ptr('pointerdown', 100, 108));
    document.dispatchEvent(ptr('pointermove', 232, 108));
    document.dispatchEvent(ptr('pointerup', 232, 108, 'mouse', 0));
    expect(selection.beginMouseDrag).toHaveBeenCalledTimes(1);
    expect(selection.endMouseDrag).toHaveBeenCalledTimes(1);
    expect(window.getSelection()?.toString()).toContain('Hello');
    expect(window.getSelection()?.toString()).toContain('world');
  });

  it('snaps a drag starting in a small inter-word gap to the nearest span', () => {
    const down = ptr('pointerdown', 166, 108); // 6px from both spans
    layer.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(selection.beginMouseDrag).not.toHaveBeenCalled();

    document.dispatchEvent(ptr('pointermove', 228, 108));
    document.dispatchEvent(ptr('pointerup', 228, 108, 'mouse', 0));
    expect(selection.beginMouseDrag).toHaveBeenCalledTimes(1);
    expect(selection.endMouseDrag).toHaveBeenCalledTimes(1);
    expect(window.getSelection()?.toString()).toContain('world');
  });

  it('does not treat a plain click in an inter-word gap as a drag', () => {
    layer.dispatchEvent(ptr('pointerdown', 166, 108));
    document.dispatchEvent(ptr('pointermove', 167, 108));
    document.dispatchEvent(ptr('pointerup', 167, 108, 'mouse', 0));
    expect(selection.beginMouseDrag).not.toHaveBeenCalled();
    expect(selection.endMouseDrag).not.toHaveBeenCalled();
  });

  it('ignores a drag starting in a far empty margin', () => {
    const down = ptr('pointerdown', 40, 108); // 60px away from first span
    layer.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(false);
    document.dispatchEvent(ptr('pointermove', 200, 108));
    document.dispatchEvent(ptr('pointerup', 200, 108, 'mouse', 0));
    expect(selection.beginMouseDrag).not.toHaveBeenCalled();
    expect(selection.endMouseDrag).not.toHaveBeenCalled();
  });
});

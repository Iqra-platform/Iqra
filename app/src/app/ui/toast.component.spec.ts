import { TestBed } from '@angular/core/testing';
import { ToastComponent, SWIPE_DISMISS_PX } from './toast.component';
import { ToastService } from './toast.service';

function pointer(type: string, clientX: number): PointerEvent {
  const event = new MouseEvent(type, { bubbles: true, clientX, button: 0 }) as PointerEvent;
  Object.defineProperty(event, 'pointerId', { value: 1 });
  return event;
}

describe('ToastComponent swipe', () => {
  function setup() {
    const fixture = TestBed.createComponent(ToastComponent);
    const toast = TestBed.inject(ToastService);
    toast.show('Moved to Finished', { undo: () => undefined });
    fixture.detectChanges();
    const el = fixture.nativeElement.querySelector('[data-testid="toast"]') as HTMLElement;
    return { fixture, toast, el };
  }

  function drag(el: HTMLElement, to: number) {
    el.dispatchEvent(pointer('pointerdown', 200));
    el.dispatchEvent(pointer('pointermove', 200 + to / 2));
    el.dispatchEvent(pointer('pointermove', 200 + to));
    el.dispatchEvent(pointer('pointerup', 200 + to));
  }

  it('dismisses when swiped far enough to the right or to the left', () => {
    const right = setup();
    drag(right.el, SWIPE_DISMISS_PX + 10);
    expect(right.toast.current()).toBeNull();

    const left = setup();
    drag(left.el, -(SWIPE_DISMISS_PX + 10));
    expect(left.toast.current()).toBeNull();
  });

  it('springs back and stays after a short drag', () => {
    const { toast, el, fixture } = setup();
    drag(el, 30);
    fixture.detectChanges();
    expect(toast.current()?.message).toBe('Moved to Finished');
    expect(el.style.getPropertyValue('--dx')).toBe('0px');
  });
});

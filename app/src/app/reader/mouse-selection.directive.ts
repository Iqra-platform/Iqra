import { Directive, ElementRef, HostListener, OnDestroy, inject } from '@angular/core';
import { SelectionService } from './selection.service';

interface TextBox {
  node: Text;
  rect: DOMRect;
  rtl: boolean;
}

interface TextPoint {
  node: Text;
  offset: number;
}

/** Prefer the nearest line, then the closest text run on that line. */
function nearestBox(boxes: TextBox[], x: number, y: number): TextBox | undefined {
  let best: TextBox | undefined;
  let vertical = Infinity;
  let horizontal = Infinity;
  for (const box of boxes) {
    const rect = box.rect;
    const dy = Math.max(rect.top - y, y - rect.bottom, 0);
    const dx = Math.max(rect.left - x, x - rect.right, 0);
    if (dy < vertical || (dy === vertical && dx < horizontal)) {
      best = box;
      vertical = dy;
      horizontal = dx;
    }
  }
  return best;
}

/** Finds the closest text run within the given horizontal and vertical gap tolerances. */
function nearestBoxWithin(boxes: TextBox[], x: number, y: number, maxDx: number, maxDy: number): TextBox | undefined {
  let best: TextBox | undefined;
  let vertical = Infinity;
  let horizontal = Infinity;
  for (const box of boxes) {
    const rect = box.rect;
    const dy = Math.max(rect.top - y, y - rect.bottom, 0);
    const dx = Math.max(rect.left - x, x - rect.right, 0);
    if (dy > maxDy || dx > maxDx) continue;
    if (dy < vertical || (dy === vertical && dx < horizontal)) {
      best = box;
      vertical = dy;
      horizontal = dx;
    }
  }
  return best;
}

function pointIn(box: TextBox, x: number, y: number): TextPoint {
  const { node, rect, rtl } = box;
  if (x <= rect.left) return { node, offset: rtl ? node.length : 0 };
  if (x >= rect.right) return { node, offset: rtl ? 0 : node.length };
  const lineY = Math.min(Math.max(y, rect.top + 1), rect.bottom - 1);
  const doc = node.ownerDocument;
  const caret = doc.caretPositionFromPoint?.(x, lineY);
  if (caret?.offsetNode === node) return { node, offset: caret.offset };
  const range = doc.caretRangeFromPoint?.(x, lineY);
  if (range?.startContainer === node) return { node, offset: range.startOffset };
  const fraction = (x - rect.left) / rect.width;
  return { node, offset: Math.round(node.length * (rtl ? 1 - fraction : fraction)) };
}

function textBox(span: HTMLElement): TextBox | undefined {
  const node = span.firstChild;
  if (!(node instanceof Text) || !node.length) return;
  const rect = span.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  return { node, rect, rtl: span.dir === 'rtl' };
}

const GAP_MAX_DX_PX = 16;
const GAP_MAX_DY_PX = 14;

/** Constrains desktop drags to real text carets. Touch keeps the platform's selection handles. */
@Directive({ selector: '[iqraMouseSelection]' })
export class MouseSelectionDirective implements OnDestroy {
  private readonly layer = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly selection = inject(SelectionService, { optional: true });
  private drag?: { id: number; x: number; y: number; start: TextPoint; fromGap: boolean; started: boolean; boxes?: TextBox[] };

  private collectBoxes(): TextBox[] {
    return Array.from(this.layer.querySelectorAll<HTMLElement>('span[data-item]'))
      .flatMap((span) => textBox(span) ?? []);
  }

  @HostListener('pointerdown', ['$event'])
  protected down(e: PointerEvent): void {
    if (!this.selection || (e.pointerType !== 'mouse' && e.pointerType !== 'pen') || e.button !== 0 || e.shiftKey ||
        e.altKey || e.ctrlKey || e.metaKey || !(e.target instanceof HTMLElement)) return;
    const span = e.target.closest<HTMLElement>('span[data-item]');
    let box = span && textBox(span);
    const fromGap = !box;
    let boxes: TextBox[] | undefined;
    if (!box) {
      boxes = this.collectBoxes();
      box = nearestBoxWithin(boxes, e.clientX, e.clientY, GAP_MAX_DX_PX, GAP_MAX_DY_PX);
      if (!box) return;
    } else {
      window.getSelection()?.removeAllRanges();
    }
    this.drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      start: pointIn(box, e.clientX, e.clientY),
      fromGap,
      started: false,
      boxes,
    };
    document.addEventListener('pointermove', this.move);
    document.addEventListener('pointerup', this.up);
    document.addEventListener('pointercancel', this.up);
    window.addEventListener('blur', this.cancel);
    e.preventDefault();
  }

  private readonly move = (e: PointerEvent): void => {
    const drag = this.drag;
    if (!drag || drag.id !== e.pointerId) return;
    if (!(e.buttons & 1) || !this.layer.contains(drag.start.node)) {
      this.finish();
      return;
    }
    if (!drag.started) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
      drag.started = true;
      drag.boxes ??= this.collectBoxes();
      if (drag.fromGap) window.getSelection()?.removeAllRanges();
      this.selection?.beginMouseDrag();
    }
    const box = nearestBox(drag.boxes!, e.clientX, e.clientY);
    if (!box || !this.layer.contains(box.node)) return;
    const end = pointIn(box, e.clientX, e.clientY);
    window.getSelection()?.setBaseAndExtent(drag.start.node, drag.start.offset, end.node, end.offset);
  };

  private readonly up = (e: PointerEvent): void => {
    if (e.pointerId === this.drag?.id) this.finish();
  };

  private readonly cancel = (): void => this.finish();

  ngOnDestroy(): void {
    this.finish();
  }

  private finish(): void {
    const dragged = !!this.drag?.started;
    this.drag = undefined;
    document.removeEventListener('pointermove', this.move);
    document.removeEventListener('pointerup', this.up);
    document.removeEventListener('pointercancel', this.up);
    window.removeEventListener('blur', this.cancel);
    if (dragged) this.selection?.endMouseDrag();
  }
}

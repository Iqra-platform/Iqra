import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import type { Annotation, Rect } from '../core/models';
import { hasDetail } from '../annotations/anchor';
import { icon } from '../ui/icons';
import { isArabicParagraph } from './text';
import type { NoteMarkerPosition } from './note-marker-position';

interface Mark {
  key: string;
  id: string;
  kind: 'fill' | 'underline';
  color: string;
  rect: Rect;
  note: Annotation | null;
}

/** Draws every text and area rect of a page's annotations, positioned in percent so zoom never matters. */
@Component({
  selector: 'iqra-highlight-layer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (m of marks(); track m.key) {
      <div
        [class]="m.kind"
        [class.flash]="m.id === flashId()"
        [attr.data-id]="m.id"
        [style.left.%]="m.rect.x * 100"
        [style.top.%]="m.rect.y * 100"
        [style.width.%]="m.rect.w * 100"
        [style.height.%]="m.rect.h * 100"
        [style.background]="m.kind === 'fill' ? m.color : null"
      ></div>
      @if (m.note; as note) {
        @if (interactive()) {
          @let position = markerPositions().get(note.id);
          <button type="button" class="note-marker" aria-label="Open note" [innerHTML]="noteIcon"
            [attr.data-note-preview]="note.body || null"
            [style.--note-x]="position ? position.x * 100 + '%' : markerEdge(note, m.rect)"
            [style.--note-y]="position ? position.y * 100 + '%' : 'max(12px, ' + m.rect.y * 100 + '% - 14px)'"
            [style.--note-size]="(position?.size ?? 10) + 'px'"
            (pointerdown)="$event.stopPropagation()" (click)="noteTap.emit(note)"></button>
        }
      }
    }
  `,
  styles: `
    :host { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
    .fill, .underline { position: absolute; }
    .fill { mix-blend-mode: multiply; }
    :host-context([data-rt='night']) .fill { mix-blend-mode: normal; }
    .underline::after { content: ''; position: absolute; inset-inline: 0; top: calc(100% + 1px); height: 1px; border-radius: 1px; background: var(--accent); }
    .note-marker {
      position: absolute; z-index: 2; pointer-events: auto; display: grid; place-items: center;
      width: 28px; height: 24px; padding: 0; border: 0; background: none; color: var(--accent-fg); cursor: pointer;
      left: var(--note-x); top: var(--note-y); transform: translate(-50%, -50%);
    }
    .note-marker ::ng-deep svg {
      width: var(--note-size); height: var(--note-size); box-sizing: content-box;
      padding: 1px; border-radius: 3px; background: var(--accent);
    }
    .note-marker:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    .flash { animation: flash 900ms ease-out; }
    @keyframes flash { 0%, 60% { outline: 2px solid var(--accent); outline-offset: 1px; } 100% { outline: 2px solid transparent; } }
    @media (prefers-reduced-motion: reduce) { .flash { animation: none; outline: 2px solid var(--accent); } }
  `,
})
export class HighlightLayerComponent {
  readonly annotations = input<Annotation[]>([]);
  readonly flashId = input<string | null>(null);
  readonly interactive = input(true);
  readonly markerPositions = input<ReadonlyMap<string, NoteMarkerPosition>>(new Map());
  readonly noteTap = output<Annotation>();
  protected readonly noteIcon = inject(DomSanitizer).bypassSecurityTrustHtml(icon('note', 10));

  protected markerEdge(note: Annotation, rect: Rect): string {
    const edge = note.text && isArabicParagraph(note.text.quote) ? rect.x : rect.x + rect.w;
    return `clamp(7px, ${edge * 100}%, 100% - 7px)`;
  }

  protected readonly marks = computed<Mark[]>(() => {
    const out: Mark[] = [];
    for (const a of this.annotations()) {
      const rects =
        a.type === 'area' ? (a.rect ? [a.rect] : []) : a.type === 'highlight' || a.type === 'note' ? (a.text?.rects ?? []) : [];
      const kind = a.type === 'note' ? 'underline' : 'fill';
      const color = `var(--hl-${a.color ?? 'yellow'})`;
      const detail = hasDetail(a);
      rects.forEach((rect, i) => {
        out.push({ key: `${a.id}:${i}`, id: a.id, kind, color, rect, note: detail && i === rects.length - 1 ? a : null });
      });
    }
    return out;
  });
}

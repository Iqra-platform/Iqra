import { translate } from '../core/app-language';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import type { Annotation, Rect } from '../core/models';
import { hasDetail } from '../annotations/anchor';
import { icon } from '../ui/icons';
import { NOTE_MARKER_LINE_GAP, NOTE_MARKER_SIZE, type NoteMarkerPosition } from './note-marker-position';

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
          @let anchor = note.text?.rects?.[0] ?? m.rect;
          <button type="button" class="note-marker" [attr.aria-label]="translate('Open note', 'فتح الملاحظة')" [innerHTML]="noteIcon"
            [attr.data-note-preview]="note.body || null"
            [style.--note-x]="note.text ? (position?.x ?? anchor.x + anchor.w / 2) * 100 + '%'
              : 'clamp(7px, ' + (m.rect.x + m.rect.w) * 100 + '%, 100% - 7px)'"
            [style.--note-y]="position ? position.y * 100 + '%' : fallbackMarkerY(anchor)"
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
      width: ${NOTE_MARKER_SIZE}px; height: ${NOTE_MARKER_SIZE}px; box-sizing: border-box;
      padding: 1px; border-radius: 2px; background: var(--accent);
    }
    .note-marker:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    .flash { animation: flash 900ms ease-out; }
    @keyframes flash { 0%, 60% { outline: 2px solid var(--accent); outline-offset: 1px; } 100% { outline: 2px solid transparent; } }
    @media (prefers-reduced-motion: reduce) { .flash { animation: none; outline: 2px solid var(--accent); } }
  `,
})
export class HighlightLayerComponent {
  protected readonly translate = translate;
  readonly annotations = input<Annotation[]>([]);
  readonly flashId = input<string | null>(null);
  readonly interactive = input(true);
  readonly markerPositions = input<ReadonlyMap<string, NoteMarkerPosition>>(new Map());
  readonly noteTap = output<Annotation>();
  protected readonly noteIcon = inject(DomSanitizer).bypassSecurityTrustHtml(icon('note', NOTE_MARKER_SIZE));

  protected fallbackMarkerY(anchor: Rect): string {
    const radius = NOTE_MARKER_SIZE / 2;
    return `max(${radius}px, ${anchor.y * 100}% - ${radius + NOTE_MARKER_LINE_GAP}px)`;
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

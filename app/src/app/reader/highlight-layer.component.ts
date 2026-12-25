import { translate } from '../core/app-language';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import type { Annotation, Rect } from '../core/models';
import { hasDetail } from '../annotations/anchor';
import { icon } from '../ui/icons';
import { NOTE_MARKER_GLYPH_STYLE, NOTE_MARKER_LINE_GAP, NOTE_MARKER_SIZE, NOTE_MARKER_STYLES, type NoteMarkerPosition } from './note-marker-position';

interface FillGroup {
  id: string;
  fillColor: string;
  alpha: string;
  flash: boolean;
  rects: { key: string; rect: Rect }[];
}

interface Mark {
  key: string;
  id: string;
  kind: 'underline' | 'embedded';
  rect: Rect;
}

interface NoteMarker {
  key: string;
  note: Annotation;
  anchor: Rect;
  rect: Rect;
}

/** Draws every text and area rect of a page's annotations, positioned in percent so zoom never matters. */
@Component({
  selector: 'iqra-highlight-layer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (g of layout().fillGroups; track g.id) {
      <div class="hl-group" [attr.data-group]="g.id" [style.opacity]="g.alpha">
        @for (r of g.rects; track r.key) {
          <div
            class="fill"
            [class.flash]="g.flash"
            [attr.data-id]="g.id"
            [style.left.%]="r.rect.x * 100"
            [style.top.%]="r.rect.y * 100"
            [style.width.%]="r.rect.w * 100"
            [style.height.%]="r.rect.h * 100"
            [style.background]="g.fillColor"
          ></div>
        }
      </div>
    }
    @for (m of layout().otherMarks; track m.key) {
      <div
        [class]="m.kind"
        [class.flash]="m.id === flashId()"
        [attr.data-id]="m.id"
        [style.left.%]="m.rect.x * 100"
        [style.top.%]="m.rect.y * 100"
        [style.width.%]="m.rect.w * 100"
        [style.height.%]="m.rect.h * 100"
      ></div>
    }
    @if (interactive()) {
      @for (nm of layout().noteMarkers; track nm.key) {
        @let position = markerPositions().get(nm.note.id);
        <button type="button" class="note-marker" [attr.aria-label]="translate('Open note', 'فتح الملاحظة')" [innerHTML]="noteIcon"
          [attr.data-note-preview]="nm.note.body || null"
          [style.--note-x]="nm.note.text ? (position?.x ?? nm.anchor.x + nm.anchor.w / 2) * 100 + '%'
            : 'clamp(7px, ' + (nm.rect.x + nm.rect.w) * 100 + '%, 100% - 7px)'"
          [style.--note-y]="position ? position.y * 100 + '%' : fallbackMarkerY(nm.anchor)"
          (pointerdown)="$event.stopPropagation()" (click)="noteTap.emit(nm.note)"></button>
      }
    }
  `,
  styles: `
    :host { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
    .hl-group { position: absolute; inset: 0; pointer-events: none; mix-blend-mode: multiply; }
    :host-context([data-rt='night']) .hl-group { mix-blend-mode: normal; }
    .fill, .underline, .embedded { position: absolute; }
    .underline::after { content: ''; position: absolute; inset-inline: 0; top: calc(100% + 1px); height: 1px; border-radius: 1px; background: var(--accent); }
    ${NOTE_MARKER_STYLES}
    .note-marker ::ng-deep svg { ${NOTE_MARKER_GLYPH_STYLE} }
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

  protected readonly layout = computed(() => {
    const fillGroups: FillGroup[] = [];
    const otherMarks: Mark[] = [];
    const noteMarkers: NoteMarker[] = [];
    const flash = this.flashId();
    for (const a of this.annotations()) {
      const rects = a.embeddedRects ?? (
        a.type === 'area' ? (a.rect ? [a.rect] : []) : a.type === 'highlight' || a.type === 'note' ? (a.text?.rects ?? []) : []);
      if (rects.length === 0) continue;
      const kind = a.embeddedRects ? 'embedded' : a.type === 'note' ? 'underline' : 'fill';
      if (kind === 'fill') {
        const c = a.color ?? 'yellow';
        fillGroups.push({
          id: a.id,
          fillColor: `var(--hl-${c}-fill, var(--hl-${c}))`,
          alpha: `var(--hl-${c}-alpha, 1)`,
          flash: a.id === flash,
          rects: rects.map((rect, i) => ({ key: `${a.id}:${i}`, rect })),
        });
      } else {
        rects.forEach((rect, i) => {
          otherMarks.push({ key: `${a.id}:${i}`, id: a.id, kind, rect });
        });
      }
      if (hasDetail(a)) {
        const lastRect = rects[rects.length - 1];
        noteMarkers.push({
          key: `${a.id}:marker`,
          note: a,
          anchor: a.text?.rects?.[0] ?? lastRect,
          rect: lastRect,
        });
      }
    }
    return { fillGroups, otherMarks, noteMarkers };
  });
}

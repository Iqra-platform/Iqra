import { Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { foldText } from '../../books/library/library-query';
import { COPY } from '../../ui/copy';
import { SheetComponent } from '../../ui/sheet.component';
import type { BookSubject } from '../../core/models';
import type { FilterValue } from './library-state';

interface SubjectOption {
  id: BookSubject;
  name: string;
}

const RATING_STEPS: readonly (number | null)[] = [null, 5, 6, 7, 8, 9];

function copyOf(value: FilterValue): FilterValue {
  return { ...value, subjects: [...value.subjects], authors: [...value.authors], tags: [...value.tags] };
}

function toggled<T>(list: readonly T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

/**
 * The Filter sheet. Edits a draft that starts from `value` each time the sheet opens.
 * Show books commits the draft; closing without it discards it.
 */
@Component({
  selector: 'iqra-filter-sheet',
  imports: [SheetComponent],
  template: `
    <f-sheet [roomyDesktop]="true" [open]="open()" [title]="filterCopy.title" (closed)="closed.emit()">
      <div class="switch-row">
        <span id="filter-favorites-label">{{ filterCopy.favoritesOnly }}</span>
        <button type="button" role="switch" class="switch" aria-labelledby="filter-favorites-label"
          [attr.aria-checked]="draft().favoritesOnly" (click)="toggleFavorites()"></button>
      </div>

      @if (authors().length > 0) {
        <h4 class="label" id="filter-authors-label">{{ filterCopy.authors }}</h4>
        <div role="group" aria-labelledby="filter-authors-label">
          <input #authorSearch class="author-search" type="search" dir="auto"
            [attr.aria-label]="filterCopy.searchAuthors" [placeholder]="filterCopy.searchAuthors"
            [value]="authorQuery()" (input)="authorQuery.set(authorSearch.value)" />
          <div class="author-list">
            @for (author of matchingAuthors(); track author) {
              <label class="author-option">
                <input type="checkbox" [checked]="draft().authors.includes(author)" (change)="toggleAuthor(author)" />
                <span dir="auto">{{ author }}</span>
              </label>
            } @empty {
              <p class="no-authors" role="status">{{ filterCopy.noAuthorsFound }}</p>
            }
          </div>
        </div>
      }

      @if (subjects().length > 0) {
        <h4 class="label">{{ filterCopy.genres }}</h4>
        <!-- Two rows that scroll sideways together, so a long subject list stays short. -->
        <div class="chips rows2 scroll-rail" role="group" [attr.aria-label]="filterCopy.genres" data-testid="filter-subjects">
          @for (subject of subjects(); track subject.id) {
            <button type="button" class="chip" [attr.aria-pressed]="draft().subjects.includes(subject.id)"
              (click)="toggleSubject(subject.id)">{{ subject.name }}</button>
          }
        </div>
      }
      @if (tags().length > 0) {
        <h4 class="label">{{ filterCopy.tags }}</h4>
        <div class="chips">
          @for (tag of tags(); track tag) {
            <button
              type="button"
              class="chip"
              [attr.aria-pressed]="draft().tags.includes(tag)"
              (click)="toggleTag(tag)"
            >#{{ tag }}</button>
          }
        </div>
      }

      <h4 class="label">{{ filterCopy.minRating }}</h4>
      <div class="chips">
        @for (step of ratingSteps; track step) {
          <button
            type="button"
            class="chip"
            [attr.aria-pressed]="draft().minRating === step"
            (click)="setRating(step)"
          >{{ step === null ? filterCopy.any : step + '+' }}</button>
        }
      </div>

      <div class="switch-row">
        <span id="filter-downloaded-label">{{ filterCopy.downloadedOnly }}</span>
        <button
          type="button"
          role="switch"
          class="switch"
          aria-labelledby="filter-downloaded-label"
          [attr.aria-checked]="draft().downloadedOnly"
          (click)="toggleDownloaded()"
        ></button>
      </div>

      <div sheet-foot class="foot">
        <button type="button" class="btn-ghost" (click)="reset()">{{ filterCopy.reset }}</button>
        <span class="spacer"></span>
        <button type="button" class="btn-primary" (click)="commit()">{{ filterCopy.apply }}</button>
      </div>
    </f-sheet>
  `,
  styles: `
    .label {
      margin: 14px 0 8px;
      color: var(--muted);
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.07em;
      text-transform: uppercase;
    }
    .author-search {
      width: 100%;
      min-height: 40px;
      padding: 6px 12px;
      border: 1px solid var(--line);
      border-radius: var(--radius-control);
      background: var(--surface);
      color: var(--fg);
      font: inherit;
    }
    .author-list { max-block-size: 168px; overflow-y: auto; margin-block-start: 4px; }
    .author-option { display: flex; gap: 10px; align-items: center; min-height: 40px; padding-inline: 4px; }
    .author-option input { flex: none; width: 17px; height: 17px; accent-color: var(--accent); }
    .author-option span { overflow-wrap: anywhere; }
    .no-authors { margin: 8px 4px; color: var(--muted); font-size: 13px; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .chips.rows2 {
      display: grid;
      grid-auto-flow: column;
      grid-template-rows: repeat(2, auto);
      grid-auto-columns: max-content;
      overflow-x: auto;
      padding-bottom: 2px;
    }
    .rows2 .chip { white-space: nowrap; }
    .chip {
      max-width: 100%;
      min-height: 40px;
      padding: 6px 12px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--surface);
      font-size: 13px;
      overflow-wrap: anywhere;
    }
    .chip[aria-pressed='true'] { background: var(--fg); border-color: var(--fg); color: var(--surface); }
    .switch-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-top: 18px;
      font-size: 14px;
    }
    /* The button is 40px tall for touch; the 26px track is drawn inside it. */
    .switch {
      position: relative;
      flex: none;
      width: 44px;
      height: 40px;
      padding: 0;
      border: 0;
      background: none;
    }
    .switch-row:first-child { margin-top: 0; }
    .switch::before {
      content: '';
      position: absolute;
      inset-inline: 0;
      top: 7px;
      height: 26px;
      border-radius: 999px;
      background: var(--line);
      transition: background 0.2s;
    }
    .switch::after {
      content: '';
      position: absolute;
      top: 10px;
      inset-inline-start: 3px;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: var(--surface);
      box-shadow: 0 1px 3px color-mix(in srgb, var(--fg) 25%, transparent);
      transition: transform 0.2s;
    }
    .switch[aria-checked='true']::before { background: var(--accent); }
    .switch[aria-checked='true']::after { transform: translateX(18px); }
    .switch[aria-checked='true']:dir(rtl)::after { transform: translateX(-18px); }
    .foot { display: flex; align-items: center; gap: 6px; width: 100%; }
    .spacer { flex: 1; }
    .btn-primary, .btn-ghost {
      border: 0;
      border-radius: var(--radius-control);
      padding: 10px 16px;
      font-weight: 600;
      white-space: nowrap;
    }
    .btn-primary { background: var(--accent); color: var(--accent-fg); }
    .btn-ghost { background: none; color: var(--muted); }
    .btn-ghost:hover { background: var(--surface-2); color: var(--fg); }
  `,
})
export class FilterSheetComponent {
  readonly open = input(false);
  readonly value = input.required<FilterValue>();
  readonly tags = input<string[]>([]);
  readonly authors = input<string[]>([]);
  /** The subjects to offer: only those some book has. */
  readonly subjects = input<SubjectOption[]>([]);
  readonly apply = output<FilterValue>();
  readonly closed = output<void>();

  protected readonly copy = COPY.library;
  protected readonly filterCopy = COPY.filter;
  protected readonly ratingSteps = RATING_STEPS;
  protected readonly draft = signal<FilterValue>({ subjects: [], authors: [], favoritesOnly: false, tags: [], minRating: null, downloadedOnly: false });

  protected readonly authorQuery = signal('');
  protected readonly matchingAuthors = computed(() => {
    const query = foldText(this.authorQuery().trim());
    return this.authors().filter((author) => foldText(author).includes(query));
  });

  constructor() {
    // Each opening starts from the applied filters, so an abandoned draft leaves no trace.
    // Tracks only the open state. A change to `value` while open must not discard the draft.
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.authorQuery.set('');
        this.draft.set(copyOf(this.value()));
      });
    });
  }

  protected toggleAuthor(author: string): void {
    this.draft.update((d) => ({ ...d, authors: toggled(d.authors, author) }));
  }

  protected toggleFavorites(): void {
    this.draft.update((d) => ({ ...d, favoritesOnly: !d.favoritesOnly }));
  }

  protected toggleSubject(id: BookSubject): void {
    this.draft.update((d) => ({ ...d, subjects: toggled(d.subjects, id) }));
  }

  protected toggleTag(tag: string): void {
    this.draft.update((d) => ({ ...d, tags: toggled(d.tags, tag) }));
  }

  protected setRating(step: number | null): void {
    this.draft.update((d) => ({ ...d, minRating: step }));
  }

  protected toggleDownloaded(): void {
    this.draft.update((d) => ({ ...d, downloadedOnly: !d.downloadedOnly }));
  }

  protected reset(): void {
    this.authorQuery.set('');
    this.draft.set({ subjects: [], authors: [], favoritesOnly: false, tags: [], minRating: null, downloadedOnly: false });
  }

  protected commit(): void {
    this.apply.emit(copyOf(this.draft()));
  }
}

import { translate } from '../core/app-language';
import { ChangeDetectionStrategy, Component, ElementRef, computed, input, model, signal, viewChild } from '@angular/core';
import { COPY } from '../ui/copy';

const MAX_SUGGESTIONS = 6;

type Tagged = { tags?: readonly string[]; deleted?: boolean; updatedAt?: number };

/** Live tags, most recently used first. */
export function tagSuggestionsFrom(records: readonly Tagged[] | undefined): string[] {
  const tags = new Map<string, { time: number; count: number }>();
  for (const record of records ?? []) {
    if (record.deleted) continue;
    for (const tag of record.tags ?? []) {
      const old = tags.get(tag);
      tags.set(tag, { time: Math.max(old?.time ?? 0, record.updatedAt ?? 0), count: (old?.count ?? 0) + 1 });
    }
  }
  return [...tags].sort(([a, x], [b, y]) => y.time - x.time || y.count - x.count || a.localeCompare(b)).map(([tag]) => tag);
}

/** Lowercase-kebab with no `#`, or '' when nothing is left. */
function normalizeTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/#/g, '')
    .replace(/\s+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

@Component({
  selector: 'iqra-tag-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="picker" (focusin)="open.set(true)" (focusout)="onBlur($event)" (keydown.escape)="dismiss($event)">
    <div class="box">
      @for (t of tags(); track t) {
        <span class="chip">
          <span dir="auto">{{ t }}</span>
          <button type="button" class="rm" [attr.aria-label]="copy.removeTag(t)" (click)="remove(t)">×</button>
        </span>
      }
      <input
        #field
        type="text"
        dir="auto"
        autocomplete="off"
        [placeholder]="translate('Add tags', 'إضافة وسوم')"
        [attr.aria-label]="translate('Add tags', 'إضافة وسوم')"
        [value]="text()"
        (input)="text.set(field.value); open.set(true)"
        (keydown)="onKey($event)"
      />
    </div>
    @if (open() && (shown().length || createTag())) {
      <ul class="sugs" [attr.aria-label]="translate('Tag suggestions', 'الوسوم المقترحة')">
        @for (s of shown(); track s) {
          <li><button type="button" class="sug" dir="auto" (mousedown)="$event.preventDefault()" (click)="add(s)">{{ s }}</button></li>
        }
        @if (createTag(); as tag) {
          <li><button type="button" class="sug create" dir="auto" (mousedown)="$event.preventDefault()" (click)="add(tag)">Create &ldquo;{{ tag }}&rdquo;</button></li>
        }
      </ul>
    }
    </div>
  `,
  styles: `
    :host { display: block; }
    .box { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 4px 8px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface); }
    .box:focus-within { outline: 2px solid var(--accent); outline-offset: 1px; }
    .chip { display: inline-flex; align-items: center; padding-inline-start: 10px; border-radius: 999px; background: var(--accent-soft); color: var(--fg); font-size: 13px; }
    .rm { min-width: 40px; min-height: 40px; border: 0; background: none; color: inherit; font-size: 18px; cursor: pointer; border-radius: 999px; }
    .rm:focus-visible, .sug:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    input { flex: 1; min-width: 96px; min-height: 40px; border: 0; background: none; color: var(--fg); font: 15px var(--ui); outline: none; }
    .sugs { list-style: none; margin: 4px 0 0; padding: 4px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface); max-height: 200px; overflow-y: auto; }
    .sug { width: 100%; min-height: 40px; padding: 0 10px; border: 0; border-radius: 8px; background: none; color: var(--fg); font: 13px var(--ui); text-align: start; overflow-wrap: anywhere; }
    .sug:hover { background: var(--accent-soft); }
    .sug.create { color: var(--accent); font-weight: 600; }
  `,
})
export class TagInputComponent {
  protected readonly translate = translate;
  readonly tags = model<string[]>([]);
  readonly suggestions = input<string[]>([]);

  protected readonly copy = COPY.annotations;
  protected readonly text = signal('');
  protected readonly open = signal(false);
  protected readonly createTag = computed(() => {
    const tag = normalizeTag(this.text());
    return tag && !this.tags().includes(tag) && !this.suggestions().includes(tag) ? tag : '';
  });
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  protected readonly shown = computed(() => {
    const prefix = normalizeTag(this.text());
    const have = new Set(this.tags());
    return this.suggestions()
      .filter((s) => !have.has(s) && s.includes(prefix))
      .slice(0, MAX_SUGGESTIONS);
  });

  protected onKey(e: KeyboardEvent): void {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' || e.key === ',' || e.key === '،') {
      e.preventDefault();
      this.add(this.text());
    }
  }

  protected onBlur(event: FocusEvent): void {
    if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) this.open.set(false);
  }

  protected dismiss(event: Event): void {
    if (!this.open()) return;
    event.stopPropagation();
    this.field()?.nativeElement.focus();
    this.open.set(false);
  }

  protected add(raw: string): void {
    const tag = normalizeTag(raw);
    this.text.set('');
    const field = this.field();
    if (field) field.nativeElement.value = '';
    if (tag === '' || this.tags().includes(tag)) return;
    this.tags.set([...this.tags(), tag]);
    field?.nativeElement.focus();
  }

  protected remove(tag: string): void {
    this.tags.set(this.tags().filter((t) => t !== tag));
  }
}

import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import type { Book, Category, Goal, ID, ReadingSession } from '../core/models';
import { CLOCK } from '../core/clock';
import { ViewportLayout } from '../core/viewport-layout';
import { amountText, goalSentence, quickTargets, suggestTarget } from './goal-insight';
import type { WeekStartsOn } from './week';
import { SheetComponent } from '../ui/sheet.component';
import { ToastService } from '../ui/toast.service';
import { formatMinutes } from './format';
import { goalPeriod, periodsFor, type GoalPeriod } from './goal-period';
import { GoalService } from './goal.service';
import { STATS_COPY } from './stats-copy';

/**
 * Creates or edits a goal: minutes or pages per day, week or month, or books finished per week, month or year.
 * `goal` null with `open` set means a new goal. Pull the top of the sheet down to close it.
 */
@Component({
  selector: 'iqra-goal-editor-sheet',
  imports: [SheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <f-sheet [desktopSwipeToClose]="true" [open]="open()" [title]="goal() ? c.editTitle : c.newTitle" (closed)="closed.emit()">
      @if (wide()) {
      <div class="calm" data-testid="goal-editor-wide">
        <p class="preview" data-testid="goal-preview" aria-live="polite">{{ sentence() }}</p>

        <span class="lbl" id="gw-measure">{{ c.track }}</span>
        <div class="seg" role="group" aria-labelledby="gw-measure">
          <button type="button" [attr.aria-pressed]="measure() === 'time'" (click)="setMeasure('time')">{{ c.timeShort }}</button>
          <button type="button" [attr.aria-pressed]="measure() === 'pages'" (click)="setMeasure('pages')">{{ c.pagesShort }}</button>
          <button type="button" data-measure="books" [attr.aria-pressed]="measure() === 'books'" (click)="setMeasure('books')">{{ c.booksShort }}</button>
        </div>

        <span class="lbl" id="gw-period">{{ c.period }}</span>
        <div class="seg" role="group" aria-labelledby="gw-period">
          @for (p of periods(); track p) {
            <button type="button" [attr.data-period]="p" [attr.aria-pressed]="period() === p" (click)="period.set(p)">{{ periodLabel(p) }}</button>
          }
        </div>

        <label class="lbl" for="goal-target">{{ targetLabel() }}</label>
        <div class="target-row">
          <div class="stepper">
            <button type="button" class="step" [attr.aria-label]="c.less" [disabled]="(target() ?? 0) <= stepSize()" (click)="nudge(-1)">−</button>
            <input id="goal-target" class="field num" type="text" inputmode="numeric" autocomplete="off" [value]="targetText()" (input)="onTarget($event)" [attr.aria-invalid]="valid() || targetText() === '' ? null : 'true'" />
            <button type="button" class="step" [attr.aria-label]="c.more" (click)="nudge(1)">+</button>
          </div>
          <div class="quick" role="group" [attr.aria-label]="c.quickLabel">
            @for (q of quick(); track q) {
              <button type="button" class="chip" [attr.aria-pressed]="target() === q" (click)="targetText.set('' + q)">{{ amount(q) }}</button>
            }
          </div>
        </div>
        @if (targetText() !== '' && !valid()) {
          <p class="hint err">{{ c.invalid }}</p>
        }
        @if (suggestion(); as n) {
          @if (n !== target()) {
            <button type="button" class="suggest" data-testid="goal-suggestion" (click)="targetText.set('' + n)">{{ c.suggest(amount(n)) }}</button>
          }
        }

        <span class="lbl" id="gw-books">{{ c.which }}</span>
        <div class="chips wrap" role="group" aria-labelledby="gw-books" data-testid="goal-categories">
          <button type="button" class="chip" [attr.aria-pressed]="categoryId() === null" (click)="categoryId.set(null)">{{ allBooks }}</button>
          @for (cat of categories(); track cat.id) {
            <button type="button" class="chip" dir="auto" [attr.aria-pressed]="categoryId() === cat.id" (click)="categoryId.set(cat.id)">{{ cat.name }}</button>
          }
        </div>
      </div>
      } @else {
      <span class="lbl" id="ge-books">{{ c.books }}</span>
      <div class="chips scroll-rail" role="group" aria-labelledby="ge-books" data-testid="goal-categories">
        <button type="button" class="chip" [attr.aria-pressed]="categoryId() === null" (click)="categoryId.set(null)">{{ allBooks }}</button>
        @for (cat of categories(); track cat.id) {
          <button type="button" class="chip" dir="auto" [attr.aria-pressed]="categoryId() === cat.id" (click)="categoryId.set(cat.id)">{{ cat.name }}</button>
        }
      </div>

      <span class="lbl" id="ge-measure">{{ c.measure }}</span>
      <div class="seg" role="group" aria-labelledby="ge-measure">
        <button type="button" [attr.aria-pressed]="measure() === 'time'" (click)="setMeasure('time')">{{ c.time }}</button>
        <button type="button" [attr.aria-pressed]="measure() === 'pages'" (click)="setMeasure('pages')">{{ c.pages }}</button>
        <button type="button" data-measure="books" [attr.aria-pressed]="measure() === 'books'" (click)="setMeasure('books')">{{ c.booksMeasure }}</button>
      </div>

      <span class="lbl" id="ge-period">{{ c.period }}</span>
      <div class="seg" role="group" aria-labelledby="ge-period">
        @for (p of periods(); track p) {
          <button type="button" [attr.data-period]="p" [attr.aria-pressed]="period() === p" (click)="period.set(p)">{{ periodLabel(p) }}</button>
        }
      </div>

      <label class="lbl" for="goal-target">{{ targetLabel() }}</label>
      <input id="goal-target" class="field" type="text" inputmode="numeric" autocomplete="off" [value]="targetText()" (input)="onTarget($event)" [attr.aria-invalid]="valid() || targetText() === '' ? null : 'true'" />
      @if (targetText() !== '' && !valid()) {
        <p class="hint err">{{ c.invalid }}</p>
      } @else if (valid() && measure() === 'time') {
        <p class="hint">{{ c.hint(hours(), per()) }}</p>
      }
      }

      <div sheet-foot class="foot-row">
        @if (goal()) {
          <button type="button" class="btn-ghost danger" (click)="remove()">{{ c.delete }}</button>
        }
        <span class="spacer"></span>
        <button type="button" class="btn-primary" [disabled]="!valid()" (click)="save()">{{ c.save }}</button>
      </div>
    </f-sheet>
  `,
  styles: `
    .calm .preview { margin: 0 0 6px; padding: 14px 16px; border-radius: 14px; background: var(--accent-soft); color: var(--fg); font: 600 17px/1.4 var(--book); overflow-wrap: anywhere; }
    .calm .lbl { margin-top: 18px; }
    .chips.wrap { flex-wrap: wrap; overflow: visible; }
    .target-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; }
    .stepper { display: inline-flex; align-items: stretch; flex: none; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; background: var(--surface-2); }
    .stepper .step { width: 44px; min-height: 44px; border: 0; background: none; color: var(--fg); font: 600 20px var(--ui); cursor: pointer; }
    .stepper .step:disabled { opacity: .35; cursor: default; }
    .stepper .num { width: 88px; border: 0; border-inline: 1px solid var(--line); border-radius: 0; text-align: center; font-variant-numeric: tabular-nums; }
    .quick { display: flex; flex-wrap: wrap; gap: 6px; }
    .suggest { display: block; margin-top: 10px; padding: 0; border: 0; background: none; color: var(--accent); font: 600 13.5px var(--ui); text-align: start; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
    .lbl { display: block; margin: 14px 0 6px; font-size: 12px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
    .chips { display: flex; flex-wrap: nowrap; gap: 6px; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; }
    .chips::-webkit-scrollbar { display: none; }
    .chip { flex: none; white-space: nowrap; min-height: 40px; padding: 6px 12px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); color: var(--fg); font-size: 13px; }
    .chip[aria-pressed="true"] { background: var(--fg); color: var(--surface); border-color: var(--fg); }
    .seg { display: flex; background: var(--surface-2); border: 1px solid var(--line); border-radius: 12px; padding: 3px; gap: 2px; }
    .seg button { flex: 1; min-height: 40px; border: 0; background: none; border-radius: 9px; font-size: 13px; font-weight: 500; color: var(--muted); }
    .seg button[aria-pressed="true"] { background: var(--surface); color: var(--fg); box-shadow: var(--shadow-sm); }
    .field { box-sizing: border-box; width: 100%; min-height: 44px; border: 1px solid var(--line); border-radius: 12px; padding: 0 12px; font: 16px var(--ui); background: var(--surface-2); color: var(--fg); }
    .hint { margin: 6px 2px 0; font-size: 13px; color: var(--muted); }
    .hint.err { color: var(--danger); }
    button:focus-visible, .field:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .btn-primary, .btn-ghost { min-height: 40px; border: 0; border-radius: 12px; padding: 10px 14px; font-weight: 600; }
    .btn-primary { background: var(--accent); color: var(--accent-fg); }
    .btn-primary:disabled { opacity: .55; }
    .btn-ghost { background: none; color: var(--muted); }
    .btn-ghost.danger { color: var(--danger); }
    .foot-row { display: flex; align-items: center; gap: 6px; width: 100%; }
    .spacer { flex: 1; }
  `,
})
export class GoalEditorSheet {
  readonly open = input(false);
  readonly goal = input<Goal | null>(null);
  readonly categories = input<Category[]>([]);
  readonly closed = output<void>();
  /** Recent reading, for the suggestion on wide screens. */
  readonly sessions = input<ReadingSession[]>([]);
  readonly books = input<Book[]>([]);
  readonly weekStartsOn = input<WeekStartsOn>(1);

  protected readonly wide = inject(ViewportLayout).wideWeb;
  private readonly clock = inject(CLOCK);

  protected readonly c = STATS_COPY.goals;
  protected readonly allBooks = STATS_COPY.allBooks;
  protected readonly categoryId = signal<ID | null>(null);
  protected readonly measure = signal<Goal['measure']>('time');
  protected readonly period = signal<GoalPeriod>('week');
  protected readonly periods = computed(() => periodsFor(this.measure()));
  protected readonly targetText = signal('');
  protected readonly per = computed(() => ({ day: this.c.perDay, week: this.c.perWeek, month: this.c.perMonth, year: this.c.perYear })[this.period()]);
  protected readonly targetLabel = computed(() => {
    const per = this.per();
    return { time: this.c.targetTime(per), pages: this.c.targetPages(per), books: this.c.targetBooks(per) }[this.measure()];
  });

  private readonly goals = inject(GoalService);
  private readonly toast = inject(ToastService);

  /** The typed target as a whole number above 0, or null. */
  private readonly target = computed(() => {
    const t = this.targetText().trim();
    return /^\d+$/.test(t) && Number(t) > 0 ? Number(t) : null;
  });
  protected readonly valid = computed(() => this.target() !== null);
  protected readonly stepSize = computed(() => (this.measure() === 'books' ? 1 : 5));
  protected readonly quick = computed(() => quickTargets(this.measure(), this.period()));
  protected readonly sentence = computed(() => {
    const id = this.categoryId();
    const scope = id === null ? null : (this.categories().find((c) => c.id === id)?.name ?? null);
    return goalSentence(this.measure(), this.target() ?? 0, this.period(), scope);
  });
  protected readonly suggestion = computed(() =>
    this.open() ? suggestTarget(this.measure(), this.period(), this.categoryId(), this.sessions(), this.books(), this.clock.now(), this.weekStartsOn()) : null,
  );
  protected readonly hours = computed(() => formatMinutes(this.target() ?? 0));

  constructor() {
    // Loads the draft each time the sheet opens or the goal being edited changes.
    effect(() => {
      const open = this.open();
      const g = this.goal();
      if (!open) return;
      untracked(() => {
        this.categoryId.set(g?.categoryId ?? null);
        this.measure.set(g?.measure ?? 'time');
        this.period.set(g ? goalPeriod(g) : 'week');
        // Wide screens start a new goal at a middle quick target, so the preview reads as a whole sentence.
        this.targetText.set(g ? String(g.target) : this.wide() ? String(quickTargets(this.measure(), this.period())[1]) : '');
      });
    });
  }

  protected periodLabel(p: GoalPeriod): string {
    return { day: this.c.periodDay, week: this.c.periodWeek, month: this.c.periodMonth, year: this.c.periodYear }[p];
  }

  /** Books cannot repeat daily and time or pages cannot repeat yearly: an unavailable period moves to the nearest one. */
  protected setMeasure(measure: Goal['measure']): void {
    this.measure.set(measure);
    const allowed = periodsFor(measure);
    if (!allowed.includes(this.period())) this.period.set(this.period() === 'day' ? 'week' : 'month');
  }

  protected amount(n: number): string {
    return amountText(this.measure(), n);
  }

  /** Steps the target by 5 minutes or pages, or by 1 book, never below one step. */
  protected nudge(dir: 1 | -1): void {
    const step = this.stepSize();
    const now = this.target() ?? 0;
    const next = dir > 0 ? Math.floor(now / step) * step + step : Math.ceil(now / step) * step - step;
    this.targetText.set(String(Math.max(step, next)));
  }

  protected onTarget(ev: Event): void {
    this.targetText.set((ev.target as HTMLInputElement).value);
  }

  protected async save(): Promise<void> {
    const target = this.target();
    if (target === null) return;
    const g = this.goal();
    const fields = { categoryId: this.categoryId(), measure: this.measure(), target, period: this.period() };
    try {
      if (g) await this.goals.update(g.id, fields);
      else await this.goals.create(fields);
    } catch (err) {
      console.warn('Could not save the goal', err);
      this.toast.show(this.c.saveFailed);
      return;
    }
    this.closed.emit();
  }

  protected async remove(): Promise<void> {
    const g = this.goal();
    if (!g) return;
    let removed: Goal | undefined;
    try {
      removed = await this.goals.remove(g.id);
    } catch (err) {
      console.warn('Could not delete the goal', err);
      this.toast.show(this.c.saveFailed);
      return;
    }
    this.closed.emit();
    if (removed) this.toast.show(this.c.deleted, { undo: () => void this.goals.restore(removed) });
  }
}

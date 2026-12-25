import { translate } from '../core/app-language';
import { practiceCompleted, operationFailed, operationStarted, networkReason } from '../analytics/events';
import { normalizeArabicForms } from '../reader/arabic-text';
import { ChangeDetectionStrategy, Component, HostListener, computed, inject, input, output, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import type { ReviewItem } from '../core/models';
import { DB } from '../core/db';
import { Repo } from '../core/repo';
import { icon } from '../ui/icons';
import { cardFor, isWholeCard, type Grade } from './review-logic';
import { askReversed, questionOf } from './review-view';
import { REVIEW_COPY } from './review-copy';
import { ReviewAreaComponent } from './review-area.component';
import { ReviewDailyLimitReached, ReviewService } from './review.service';
import { canSpeak, speak } from './translation';

const GRADES: readonly Grade[] = ['again', 'hard', 'good', 'easy'];

/**
 * A flashcard session. The queue is fixed when it starts; a card graded Again returns to the end of it.
 * A word or sentence shows the saved text and flips to its translation (Space); a highlight or note shows
 * whole, with no flip. 1 to 4 grade a card (Again, Hard, Good, Easy).
 */
@Component({
  selector: 'iqra-practice',
  imports: [ReviewAreaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="practice" [attr.aria-label]="translate('Practice', 'تدرّب')">
      <header class="top">
        <button type="button" class="link" data-testid="exit-practice" (click)="exit.emit()">{{ c.exit }}</button>
        <span class="count" data-testid="progress">{{ c.progress(done(), total()) }}</span>
      </header>
      <div class="bar" role="progressbar" [attr.aria-valuemin]="0" [attr.aria-valuemax]="total()" [attr.aria-valuenow]="done()">
        <span [style.width.%]="total() ? (done() / total()) * 100 : 0"></span>
      </div>
      @if (gradeError(); as error) {
        <p role="alert">{{ error }}</p>
      }
      @if (card(); as k) {
        @if (whole() && question() && !flipped()) {
          <div class="card ask" data-testid="card" data-question="true">
            <span class="q-label">{{ c.questionLabel }}</span>
            <p class="question" dir="auto" data-testid="question">{{ question() }}</p>
            <p class="src"><span dir="auto">{{ bookTitle() }}</span> · {{ pageLabel() }}</p>
          </div>
        } @else if (whole()) {
          <div class="card whole" data-testid="card" data-whole="true">
            @if (question()) {
              <p class="asked" dir="auto">{{ question() }}</p>
            }
            @if (k.area) {
              <iqra-review-area [item]="k" [auto]="true" />
            } @else {
              <p class="quote" dir="auto" [attr.lang]="k.sourceLang" data-testid="whole-text">{{ readableQuote(k.text) }}</p>
            }
            @if (k.note) {
              <p class="wnote" dir="auto" data-testid="whole-note">{{ k.note }}</p>
            }
            <p class="src" data-testid="whole-source"><span dir="auto">{{ bookTitle() }}</span> · {{ pageLabel() }}</p>
          </div>
        } @else {
        <div class="card" data-testid="card" [attr.data-flipped]="flipped()" [attr.data-reversed]="reversed()">
          @if (reversed()) { <span class="q-label">{{ c.recallOriginal }}</span> }
          <div class="side">
            <p class="front" dir="auto" [attr.lang]="face().frontLang" data-testid="front">{{ face().front }}</p>
            @if (speech) {
              <button type="button" class="ico" [attr.aria-label]="c.speak(face().frontLang)" (click)="say(face().front, face().frontLang)" [innerHTML]="speakerIcon"></button>
            }
          </div>
          @if (flipped()) {
            <hr />
            <div class="side">
              <p class="back" dir="auto" [attr.lang]="face().backLang" data-testid="back" aria-live="polite">{{ face().back }}</p>
              @if (speech) {
                <button type="button" class="ico" [attr.aria-label]="c.speak(face().backLang)" (click)="say(face().back, face().backLang)" [innerHTML]="speakerIcon"></button>
              }
            </div>
            @if (k.context) {
              <p class="ctx" dir="auto">{{ k.context }}</p>
            }
          }
        </div>
        }
        @if (needsFlip() && !flipped()) {
          <button type="button" class="flip" data-testid="flip" (click)="flip()">{{ c.flip }}</button>
          <p class="hint">{{ c.flipHint }}</p>
        } @else {
          <div class="grades" role="group" [attr.aria-label]="translate('Grade', 'التقييم')">
            @for (g of grades; track g; let i = $index) {
              <button type="button" class="grade" [attr.data-grade]="g" [disabled]="savingGrade()" (click)="grade(g)"><span>{{ c.grades[g] }}</span><kbd>{{ i + 1 }}</kbd></button>
            }
          </div>
        }
      } @else {
        <div class="finish" data-testid="finished">
          <h2>{{ c.doneTitle }}</h2>
          <p>{{ c.doneBody(total()) }}</p>
          <button type="button" class="flip" (click)="exit.emit()">{{ c.back }}</button>
        </div>
      }
    </section>
  `,
  styles: `
    :host { display: block; }
    .practice { display: grid; gap: 12px; }
    .top { display: flex; align-items: center; justify-content: space-between; }
    .link { min-height: 40px; padding: 0 4px; border: 0; background: none; color: var(--accent); font: 600 14px var(--ui); cursor: pointer; }
    .count { color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; }
    .bar { height: 5px; border-radius: 999px; background: var(--surface-2); overflow: hidden; }
    .bar span { display: block; height: 100%; border-radius: 999px; background: var(--accent); transition: width 260ms var(--ease-out); }
    .card {
      position: relative; display: grid; gap: 12px; min-height: 224px; align-content: center;
      padding: 24px 20px; border: 1px solid var(--line); border-radius: var(--radius-card);
      background: var(--surface-elev, var(--surface)); box-shadow: var(--shadow-sm);
      transition: transform 200ms var(--ease-out), box-shadow 200ms var(--ease-out);
    }
    .card::after {
      content: ''; position: absolute; inset: 6px 10px -7px; z-index: -1;
      border: 1px solid var(--line); border-radius: calc(var(--radius-card) - 2px);
      background: var(--surface); opacity: .72; pointer-events: none;
    }
    .card.whole { gap: 12px; justify-items: stretch; }
    .quote { margin: 0; padding-inline-start: 14px; border-inline-start: 3.5px solid var(--accent); font: 22px/1.6 var(--book); overflow-wrap: anywhere; }
    .wnote { margin: 0; font: 16px/1.55 var(--ui); overflow-wrap: anywhere; white-space: pre-wrap; }
    .card.ask { justify-items: center; text-align: center; }
    .q-label { justify-self: center; padding: 3px 10px; border-radius: 999px; background: var(--accent-soft); color: var(--accent); font: 600 12px var(--ui); }
    .question { margin: 0; font: 600 22px/1.55 var(--ui); overflow-wrap: anywhere; }
    .asked { margin: 0; color: var(--muted); font: 600 15px/1.5 var(--ui); overflow-wrap: anywhere; }
    .src { margin: 0; color: var(--muted); font: 13px var(--ui); }
    .side { display: flex; align-items: flex-start; gap: 6px; }
    .front, .back { flex: 1; min-width: 0; margin: 0; text-align: center; overflow-wrap: anywhere; font: 26px/1.5 var(--book); }
    .back { color: var(--accent); }
    hr { width: 100%; margin: 0; border: 0; border-top: 1px solid var(--line); }
    .ctx { margin: 0; color: var(--muted); font: 14px/1.5 var(--ui); text-align: center; overflow-wrap: anywhere; }
    .ico { display: grid; place-items: center; flex: none; width: 40px; height: 40px; border: 0; border-radius: var(--radius-control); background: none; color: var(--accent); cursor: pointer; }
    .ico:hover { background: var(--accent-soft); }
    .flip {
      min-height: 48px; border: 0; border-radius: var(--radius-control); background: var(--accent);
      color: var(--accent-fg); font: 600 15px var(--ui); cursor: pointer; padding: 0 18px;
      box-shadow: var(--shadow-sm); transition: transform 140ms var(--ease-out), filter 140ms;
    }
    .flip:hover { filter: brightness(1.06); }
    .flip:active { transform: scale(.985); }
    .hint { margin: -4px 0 0; text-align: center; color: var(--muted); font-size: 12px; }
    .grades { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
    .grade {
      display: grid; justify-items: center; gap: 2px; min-height: 54px; padding: 6px 4px;
      border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface);
      color: var(--fg); font: 600 13px var(--ui); cursor: pointer;
      transition: transform 140ms var(--ease-out), background-color 140ms, border-color 140ms;
    }
    .grade kbd { color: var(--muted); font: 11px var(--ui); }
    .grade:hover { background: var(--surface-2); transform: translateY(-1px); }
    .grade[data-grade='again']:hover { border-color: color-mix(in srgb, var(--danger) 45%, var(--line)); color: var(--danger); }
    .grade[data-grade='hard']:hover { border-color: color-mix(in srgb, var(--warn) 50%, var(--line)); }
    .grade[data-grade='good']:hover { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
    .grade[data-grade='easy']:hover { border-color: color-mix(in srgb, var(--ok) 55%, var(--line)); color: var(--ok); }
    .finish { display: grid; gap: 10px; justify-items: center; text-align: center; padding: 24px 0; }
    .finish h2 { margin: 0; font: 600 22px var(--book); }
    .finish p { margin: 0; color: var(--muted); }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  `,
})
export class PracticeComponent {
  protected readonly translate = translate;
  protected readonly readableQuote = normalizeArabicForms;
  readonly cards = input.required<ReviewItem[]>();
  readonly exit = output<void>();

  protected readonly c = REVIEW_COPY.practice;
  protected readonly grades = GRADES;
  protected readonly speech = canSpeak();
  protected readonly speakerIcon = inject(DomSanitizer).bypassSecurityTrustHtml(icon('speaker', 20));
  private readonly reviews = inject(ReviewService);
  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly bookRecs = this.repo.live(() => this.db.books.filter((b) => !b.deleted).toArray());

  private fixed: ReviewItem[] | undefined;
  private readonly queue = computed(() => this.fixed ?? (this.cards().length > 0 ? (this.fixed = [...this.cards()]) : []));
  protected readonly flipped = signal(false);
  protected readonly savingGrade = signal(false);
  protected readonly gradeError = signal('');
  private readonly doneCount = signal(0);
  private readonly pos = signal(0);
  /** Cards returned by Again, appended to the queue. */
  private readonly extra = signal<ReviewItem[]>([]);

  protected readonly total = computed(() => this.queue().length);
  protected readonly done = this.doneCount.asReadonly();
  protected readonly card = computed(() => [...this.queue(), ...this.extra()][this.pos()] ?? null);
  protected readonly whole = computed(() => {
    const k = this.card();
    return !!k && isWholeCard(k);
  });
  /** A highlight's or note's question, asked before the saved text; '' when it has none. */
  protected readonly question = computed(() => {
    const k = this.card();
    return k ? questionOf(k) : '';
  });
  /** Whether this word or sentence is asked from its translation this time. */
  protected readonly reversed = computed(() => {
    const k = this.card();
    return !!k && askReversed(k);
  });
  protected readonly needsFlip = computed(() => !!this.card() && (!this.whole() || !!this.question()));
  protected readonly face = computed(() => {
    const k = this.card();
    if (!k) return { front: '', back: '', frontLang: 'en' as const, backLang: 'ar' as const };
    const f = cardFor(k);
    return this.reversed() ? { front: f.back, back: f.front, frontLang: f.backLang, backLang: f.frontLang } : f;
  });
  protected readonly bookTitle = computed(() => (this.bookRecs() ?? []).find((b) => b.id === this.card()?.bookId)?.title ?? '');
  protected readonly pageLabel = computed(() => REVIEW_COPY.list.page(this.card()?.page ?? 0));

  protected flip(): void {
    if (this.needsFlip()) this.flipped.set(true);
  }

  protected async grade(g: Grade): Promise<void> {
    const k = this.card();
    if (!k || this.savingGrade() || (this.needsFlip() && !this.flipped())) return;
    this.savingGrade.set(true);
    this.gradeError.set('');
    operationStarted('practice');
    try {
      if (!await this.reviews.gradeItem(k.id, g)) {
        this.gradeError.set(translate('This card is no longer available. Go back to Review to refresh the batch.',
          'البطاقة دي مش متاحة. ارجع للمراجعة عشان تحدّث الدفعة.'));
        return;
      }
      this.flipped.set(false);
      if (g === 'again') this.extra.update((extra) => [...extra, k]);
      else this.doneCount.update((count) => count + 1);
      this.pos.update((pos) => pos + 1);
      if (!this.card()) practiceCompleted();
    } catch (error) {
      if (error instanceof ReviewDailyLimitReached) {
        this.gradeError.set(translate('Daily limit reached. Go back to Review for the current batch.',
          'وصلت لسقف المراجعة النهارده. ارجع للمراجعة عشان تشوف الدفعة الحالية.'));
      } else {
        this.gradeError.set(translate('Could not save the grade. Try again.', 'التقييم ما اتحفظش. جرّب تاني.'));
        operationFailed('practice', networkReason(error));
      }
    } finally {
      this.savingGrade.set(false);
    }
  }

  protected say(text: string, lang: 'en' | 'ar'): void {
    speak(text, lang);
  }

  @HostListener('document:keydown', ['$event'])
  protected onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target as HTMLElement | null;
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
    if (!this.card()) return;
    if (e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault();
      if (!this.flipped()) this.flip();
      return;
    }
    const n = Number(e.key);
    if (n >= 1 && n <= 4 && (this.flipped() || !this.needsFlip())) {
      e.preventDefault();
      void this.grade(GRADES[n - 1]);
    }
  }
}

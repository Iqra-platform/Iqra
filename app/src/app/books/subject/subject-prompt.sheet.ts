import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { translate } from '../../core/app-language';
import type { BookSubject } from '../../core/models';
import { SheetComponent } from '../../ui/sheet.component';
import { ToastService } from '../../ui/toast.service';
import { SubjectPromptService } from './subject-prompt.service';
import { SUBJECTS } from './subjects';

/** One-tap subject choice for a finished book, shown once the reader closes, never over the page. Mounted once in AppComponent. */
@Component({
  imports: [SheetComponent],
  selector: 'iqra-subject-prompt-sheet',
  template: `
    @let b = shown();
    <f-sheet [open]="!!b" [title]="translate('What is this book about?', 'عن أي مجال هذا الكتاب؟')" (closed)="prompt.dismiss()">
      @if (b) {
        <p class="lead" dir="auto">{{ b.title }}</p>
        <p class="hint">{{ translate('Pick one subject. It helps your subject badges, and you can change it in Book details.', 'اختر مجالًا واحدًا. يساعد ذلك في أوسمة المجالات، ويمكنك تغييره من تفاصيل الكتاب.') }}</p>
        <div class="chips" role="group" [attr.aria-label]="translate('Subject', 'المجال')">
          @for (s of subjects; track s.id) {
            <button type="button" class="chip" (click)="choose(s.id)">{{ translate(s.en, s.ar) }}</button>
          }
        </div>
        <div class="actions">
          <button type="button" class="btn-ghost" (click)="prompt.skip()">{{ translate('Skip', 'تخطٍّ') }}</button>
        </div>
      }
    </f-sheet>
  `,
  styles: `
    .lead { margin: 0 0 4px; font-weight: 600; color: var(--fg); }
    .hint { margin: 0 0 14px; font-size: 13px; color: var(--muted); line-height: 1.5; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .chip {
      min-height: 40px;
      border: 1px solid var(--line);
      border-radius: 999px;
      padding: 6px 14px;
      font: inherit;
      font-size: 13.5px;
      background: var(--surface);
      color: var(--fg);
    }
    .chip:hover { border-color: var(--accent); }
    .actions { display: flex; justify-content: flex-end; margin-top: 16px; }
    .btn-ghost { border: 0; background: none; color: var(--muted); font: inherit; font-size: 14px; min-height: 40px; padding: 0 12px; }
  `,
})
export class SubjectPromptSheet {
  protected readonly prompt = inject(SubjectPromptService);
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), map((e) => e.urlAfterRedirects)),
    { initialValue: this.router.url },
  );
  protected readonly shown = computed(() => (this.url().startsWith('/read/') ? null : this.prompt.book()));
  private readonly toast = inject(ToastService);
  protected readonly subjects = SUBJECTS;
  protected readonly translate = translate;

  protected async choose(id: BookSubject): Promise<void> {
    try {
      await this.prompt.choose(id);
    } catch (error) {
      console.warn('Could not save the subject', error);
      this.toast.show(translate('Couldn’t save the subject. Try again.', 'تعذّر حفظ المجال. حاول مرة أخرى.'));
    }
  }
}

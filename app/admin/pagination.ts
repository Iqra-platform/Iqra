import { Component, computed, input, output, signal } from '@angular/core';
import type { Language } from './settings';

@Component({
  selector: 'iqra-admin-pagination',
  templateUrl: './pagination.html',
})
export class AdminPagination {
  readonly count = input.required<number>();
  readonly page = input.required<number>();
  readonly size = input.required<number>();
  readonly language = input.required<Language>();
  readonly pageChange = output<number>();
  readonly sizeChange = output<number>();
  readonly jump = signal('');
  readonly pages = computed(() => Math.ceil(this.count() / this.size()));
  readonly numbers = computed(() => {
    const last = this.pages();
    const page = this.page();
    return [...new Set([1, page - 1, page, page + 1, last])]
      .filter(number => number >= 1 && number <= last).sort((a, b) => a - b);
  });
  readonly range = computed(() => ({
    start: this.count() ? (this.page() - 1) * this.size() + 1 : 0,
    end: Math.min(this.count(), this.page() * this.size()),
  }));

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }

  go(value: number) {
    if (Number.isInteger(value) && value >= 1 && value <= this.pages()) {
      this.pageChange.emit(value);
      this.jump.set('');
    }
  }
}

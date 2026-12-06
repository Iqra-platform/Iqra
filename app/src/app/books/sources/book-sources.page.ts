import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { appLanguage, translate, type AppLanguage } from '../../core/app-language';
import { BackLinkDirective } from '../../ui/back-link.directive';
import { icon } from '../../ui/icons';
import { BOOK_SOURCES, filterSources, groupSources, type BookSource, type PriceFilter, type SourcePrice } from './book-sources';

/** A curated list of legal places to get books, opened from Library's Add sheet and empty state. */
@Component({
  selector: 'iqra-book-sources-page',
  imports: [BackLinkDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="hdr">
        <a class="back" iqraBack="/library" data-testid="sources-back" [attr.aria-label]="t('Back', 'رجوع')" [innerHTML]="backIcon"></a>
        <h1>{{ title }}</h1>
      </header>
      <p class="sub">{{ t('Download a PDF or EPUB from the site, then add it to Iqra.', 'نزّل ملف PDF أو EPUB من الموقع، ثم أضفه إلى اقرأ.') }}</p>

      <div class="filters">
        <div class="seg" role="radiogroup" [attr.aria-label]="t('Price', 'السعر')">
          @for (p of priceOptions; track p.id) {
            <button type="button" role="radio" [attr.aria-checked]="price() === p.id" [attr.data-testid]="'price-' + p.id"
              (click)="price.set(p.id)">{{ p.label }}</button>
          }
        </div>
        <label class="lang">
          <span class="sr">{{ t('Book language', 'لغة الكتب') }}</span>
          <select data-testid="sources-language" [value]="language()" (change)="setLanguage($event)">
            <option value="ar">عربي</option>
            <option value="en">English</option>
          </select>
        </label>
      </div>

      @for (g of groups(); track g.price) {
        <h2 class="grp">{{ groupLabel[g.price] }}</h2>
        <ul class="list">
          @for (s of g.sources; track s.id) {
            <li>
              <a class="src" [href]="s.url" target="_blank" rel="noopener noreferrer" [attr.data-testid]="'source-' + s.id">
                <span class="mono" aria-hidden="true" [style.background]="s.tint">{{ s.mark }}</span>
                <span class="body">
                  <span class="name" [attr.lang]="nameLang(s)" dir="auto">{{ name(s) }}</span>
                  <span class="desc">{{ describe(s) }}</span>
                  <span class="tags">
                    <span class="tag">{{ priceLabel[s.price] }}</span>
                    <span class="tag" dir="ltr">{{ s.formats.join(' · ') }}</span>
                    @if (s.compatibility === 'yes') {
                      <span class="tag ok">✓ {{ t('Opens in Iqra', 'يُفتح في اقرأ') }}</span>
                    } @else {
                      <span class="tag some">◐ {{ t('Some books only', 'بعض الكتب فقط') }}</span>
                    }
                  </span>
                </span>
                <span class="ext" [innerHTML]="externalIcon"></span>
                <span class="sr">{{ t('(opens the site)', '(يفتح الموقع)') }}</span>
              </a>
            </li>
          }
        </ul>
      } @empty {
        <p class="none">{{ t('No sources match this filter yet.', 'لا توجد مصادر تطابق هذا الاختيار بعد.') }}</p>
      }

      <p class="foot">
        {{ t(
          'These are independent sites. Iqra isn’t affiliated with them and lists only legal sources. Books marked “Some books only” may be locked (DRM) to the seller’s app.',
          'هذه مواقع مستقلة، واقرأ غير تابع لها ويعرض المصادر القانونية فقط. الكتب في المصادر الموسومة «بعض الكتب فقط» قد تكون مقفولة (DRM) على تطبيق البائع.'
        ) }}
      </p>
    </section>
  `,
  styles: `
    .page { padding: 16px var(--gutter) 32px; max-width: 720px; margin: 0 auto; }
    .hdr { display: flex; align-items: center; gap: 8px; }
    h1 { flex: 1; margin: 0; font-family: var(--book); font-size: 28px; font-weight: 600; }
    .back { display: grid; place-items: center; width: 40px; height: 40px; margin-inline-start: -8px; border-radius: var(--radius-control); color: var(--fg); }
    .back:hover { background: var(--surface-2); }
    :host-context([dir='rtl']) .back { transform: scaleX(-1); }
    .sub { margin: 6px 0 16px; color: var(--muted); font-size: 14px; line-height: 1.6; }
    .filters { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
    .seg { display: flex; padding: 3px; border-radius: var(--radius-control); background: var(--surface-2); }
    .seg button {
      min-height: 34px; padding: 0 14px; border: 0; border-radius: 9px; background: none;
      color: var(--muted); font: 600 13px var(--ui); cursor: pointer;
    }
    .seg button[aria-checked='true'] { background: var(--surface); color: var(--fg); box-shadow: 0 1px 2px rgba(0, 0, 0, .08); }
    .lang { margin-inline-start: auto; }
    .lang select {
      min-height: 40px; padding: 0 10px; border: 1px solid var(--line); border-radius: var(--radius-control);
      background: var(--surface); color: var(--fg); font: 600 13px var(--ui);
    }
    .grp { margin: 18px 4px 8px; color: var(--muted); font-size: 13px; font-weight: 600; letter-spacing: .02em; }
    .list { margin: 0; padding: 0; list-style: none; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); overflow: hidden; }
    li + li { border-top: 1px solid var(--line); }
    .src { display: flex; align-items: flex-start; gap: 12px; padding: 14px; color: inherit; text-decoration: none; }
    .src:hover { background: var(--surface-2); }
    .src:focus-visible, .seg button:focus-visible, .lang select:focus-visible, .back:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    .mono { flex: none; display: grid; place-items: center; width: 42px; height: 42px; border-radius: 11px; color: #fff; font: 700 17px var(--ui); }
    .body { flex: 1; min-width: 0; display: grid; gap: 3px; }
    .name { font-size: 15px; font-weight: 600; }
    .desc { color: var(--muted); font-size: 13px; line-height: 1.5; }
    .tags { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 4px; }
    .tag { padding: 2px 8px; border-radius: 7px; background: var(--surface-2); color: var(--muted); font-size: 11.5px; font-weight: 600; }
    .tag.ok { background: var(--accent-soft); color: var(--accent); }
    .tag.some { background: color-mix(in srgb, var(--warn) 16%, var(--surface)); color: color-mix(in srgb, var(--warn) 70%, var(--fg)); }
    .ext { flex: none; color: var(--muted); line-height: 0; }
    :host-context([dir='rtl']) .ext { transform: scaleX(-1); }
    .none { margin: 24px 4px; color: var(--muted); }
    .foot { margin: 18px 4px 0; color: var(--muted); font-size: 12px; line-height: 1.7; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  `,
})
export class BookSourcesPage {
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly t = translate;
  protected readonly title = translate('Where to find books', 'أماكن تجد فيها كتبًا');
  protected readonly backIcon = this.sanitizer.bypassSecurityTrustHtml(icon('back'));
  protected readonly externalIcon = this.sanitizer.bypassSecurityTrustHtml(icon('external', 18));
  protected readonly language = signal<AppLanguage>(appLanguage);
  protected readonly price = signal<PriceFilter>('all');
  protected readonly priceOptions: { id: PriceFilter; label: string }[] = [
    { id: 'all', label: translate('All', 'الكل') },
    { id: 'free', label: translate('Free', 'مجاني') },
    { id: 'paid', label: translate('Paid', 'مدفوع') },
  ];
  protected readonly priceLabel: Record<SourcePrice, string> = {
    free: translate('Free', 'مجاني'),
    both: translate('Free and paid', 'مجاني ومدفوع'),
    paid: translate('Paid', 'مدفوع'),
  };
  protected readonly groupLabel: Record<SourcePrice, string> = {
    free: translate('Free and legal', 'مجاني وقانوني'),
    both: translate('Free and paid', 'مجاني ومدفوع'),
    paid: translate('Paid', 'مدفوع'),
  };
  protected readonly groups = computed(() => groupSources(filterSources(BOOK_SOURCES, this.language(), this.price())));

  protected setLanguage(event: Event): void {
    this.language.set((event.target as HTMLSelectElement).value === 'ar' ? 'ar' : 'en');
  }

  protected name(s: BookSource): string {
    return appLanguage === 'ar' ? s.name.ar : s.name.en;
  }

  protected nameLang(s: BookSource): string {
    return /[؀-ۿ]/.test(this.name(s)) ? 'ar' : 'en';
  }

  protected describe(s: BookSource): string {
    return appLanguage === 'ar' ? s.description.ar : s.description.en;
  }
}

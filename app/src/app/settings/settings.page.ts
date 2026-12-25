import {
  ChangeDetectionStrategy, Component, DestroyRef, Directive, ElementRef, Injector, OnInit,
  ViewContainerRef, afterNextRender, computed, effect, inject, input, signal, viewChild, type Type,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DomSanitizer } from '@angular/platform-browser';
import { Communication } from '../communication/communication';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { translate } from '../core/app-language';
import { ViewportLayout } from '../core/viewport-layout';
import { BackLinkDirective } from '../ui/back-link.directive';
import { COPY } from '../ui/copy';
import { icon, type IconName } from '../ui/icons';
import { SETTINGS_COPY } from './settings-copy';

interface SettingsEntry {
  id: string;
  title: string;
  description: string;
  keywords: string;
  icon: IconName;
}

type SectionDef = SettingsEntry & { load: () => Promise<Type<unknown>> };
type SectionLink = SettingsEntry & { route: string };

interface SectionGroup {
  title: string;
  sections: readonly (SectionDef | SectionLink)[];
}

const GROUPS: readonly SectionGroup[] = [
  {
    title: translate('Preferences', 'التفضيلات'),
    sections: [
      { id: 'appearance', title: translate('Appearance and language', 'المظهر واللغة'),
        description: translate('Theme and app language', 'ألوان الواجهة ولغة القوائم'), keywords: 'dark theme font اللغة الثيم داكن',
        icon: 'textSettings', load: () => import('./appearance.section').then((m) => m.AppearanceSection) },
      { id: 'reading', title: translate('Reading preferences', 'تفضيلات القراءة'),
        description: translate('Defaults for new books', 'الإعدادات الافتراضية للكتب الجديدة'),
        keywords: 'pdf epub realistic page turn scroll progress page color layout view reading session summary stats ملخص جلسة القراءة تقليب صفحات تمرير تقدم لون العرض',
        icon: 'bookOpen', load: () => import('./reading.section').then((m) => m.ReadingSection) },
      { id: 'review', title: translate('Review preferences', 'تفضيلات المراجعة'),
        description: translate('Daily card limit and linked cards', 'الحد اليومي والبطاقات المرتبطة'), keywords: 'practice cards daily delete note highlight linked مراجعة بطاقات حد يومي حذف ملاحظة تظليل مرتبطة',
        icon: 'checkCircle', load: () => import('./review.section').then((m) => m.ReviewSection) },
      { id: 'reminders', title: SETTINGS_COPY.sections.reminders,
        description: translate('Reading schedule and calendar', 'جدول القراءة والتقويم'), keywords: 'notification time إشعارات وقت تنبيه',
        icon: 'bell', load: () => import('./reminders.section').then((m) => m.RemindersSection) },
    ],
  },
  {
    title: translate('Account', 'الحساب'),
    sections: [
      { id: 'account', title: SETTINGS_COPY.sections.account,
        description: translate('Google Drive and sign out', 'Google Drive وتسجيل الخروج'), keywords: 'sync wifi logout مزامنة خروج',
        icon: 'cloud', load: () => import('./account.section').then((m) => m.AccountSection) },
      { id: 'coupon', title: translate('Redeem coupon', 'استخدام قسيمة'),
        description: translate('Apply complimentary subscriber access', 'تفعيل اشتراك مجاني'), keywords: 'coupon subscription قسيمة اشتراك',
        icon: 'checkCircle', route: '/settings/coupon' },
      { id: 'privacy', title: COPY.welcome.privacy,
        description: translate('Usage analytics and privacy policy', 'إحصاءات الاستخدام وسياسة الخصوصية'), keywords: 'analytics consent permission الأذونات مشاركة',
        icon: 'lock', load: () => import('./about.section').then((m) => m.AboutSection) },
    ],
  },
  {
    title: COPY.nav.library,
    sections: [
      { id: 'storage', title: SETTINGS_COPY.sections.storage,
        description: translate('Device, Google Drive and downloads', 'الجهاز وGoogle Drive والتنزيلات'), keywords: 'offline space download مساحة دون اتصال',
        icon: 'download', load: () => import('./storage.section').then((m) => m.StorageSection) },
      { id: 'data', title: SETTINGS_COPY.sections.data,
        description: translate('Import, export and backup', 'الاستيراد والتصدير والنسخ الاحتياطي'), keywords: 'backup restore markdown kindle نسخة استعادة',
        icon: 'upload', load: () => import('./data.section').then((m) => m.DataSection) },
    ],
  },
  {
    title: translate('Help', 'المساعدة'),
    sections: [
      { id: 'contact', title: translate('Contact us', 'تواصل معنا'),
        description: translate('Report a bug or suggest an improvement', 'أبلغ عن مشكلة أو اقترح تحسينًا'),
        keywords: 'support bug suggestion مساعدة بلاغ اقتراح', icon: 'help', load: () => import('../communication/contact.page').then(m => m.ContactPage) },
      { id: 'about', title: translate('About Iqra', 'عن اقرأ'),
        description: translate('Version, updates and introduction', 'الإصدار والتحديثات والمقدمة'), keywords: 'version terms tour الشروط تحديث نسخة',
        icon: 'bookOpen', load: () => import('./about.section').then((m) => m.AboutSection) },
    ],
  },
];
const SECTIONS = GROUPS.flatMap((group) => group.sections).filter((entry): entry is SectionDef => 'load' in entry);

function searchKey(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ـ/g, '');
}

/** Loads the selected section and discards the result if the user leaves it during import. */
@Directive({ selector: '[iqraSectionHost]' })
class SectionHost implements OnInit {
  readonly section = input.required<SectionDef>({ alias: 'iqraSectionHost' });
  private readonly host = inject(ViewContainerRef);
  private readonly destroy = inject(DestroyRef);

  async ngOnInit(): Promise<void> {
    const section = this.section();
    const component = await section.load();
    if (this.destroy.destroyed) return;
    const ref = this.host.createComponent(component);
    if (section.id === 'privacy') ref.setInput('privacyOnly', true);
  }
}

@Component({
  selector: 'iqra-settings-page',
  imports: [SectionHost, BackLinkDirective, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="page" [class.wide]="wide()" [class.detail-only]="!wide() && active()">
      <header class="hdr">
        <a class="back profile-back" iqraBack="/profile" data-testid="settings-back" [attr.aria-label]="c.backToProfile"
          [innerHTML]="backIcon"></a>
        <h1>{{ c.settingsTitle }}</h1>
      </header>
      <div class="layout">
        <nav #index class="index" [attr.aria-label]="sectionsLabel">
          <label class="search">
            <span [innerHTML]="searchIcon"></span>
            <input #search type="search" [attr.aria-label]="searchLabel" [placeholder]="searchLabel"
              [value]="query()" (input)="query.set(search.value)" autocomplete="off" />
          </label>
          @for (group of filtered(); track group.title) {
            <section class="group">
              <h2>{{ group.title }}</h2>
              @for (item of group.sections; track item.id) {
                <a class="entry" [routerLink]="sectionRoute(item)"
                  [queryParams]="item.id === 'privacy' || item.id === 'coupon' ? null : { section: item.id }"
                  (click)="item.id === 'contact' && communication.connect()" [attr.data-settings-link]="item.id" [attr.aria-current]="active()?.id === item.id ? 'page' : null">
                  <span class="entry-icon" [innerHTML]="markup(item.icon)"></span>
                  <span class="entry-label"><strong>{{ item.title }}</strong><small>{{ item.description }}</small></span>
                  <span class="chevron" [innerHTML]="chevronIcon"></span>
                </a>
              }
            </section>
          } @empty {
            <p class="empty" role="status">{{ noMatches }}</p>
          }
        </nav>
        @if (active(); as section) {
          @for (s of [section]; track s.id) {
            <section class="detail" [attr.data-section]="s.id" aria-labelledby="settings-detail-title">
              @if (!wide()) {
                <a class="back detail-back" routerLink="/settings" [attr.aria-label]="backLabel">
                  <span [innerHTML]="backIcon"></span>{{ c.settingsTitle }}
                </a>
              }
              <h2 #detailHeading id="settings-detail-title" [attr.aria-level]="wide() ? 2 : 1" tabindex="-1">{{ s.title }}</h2>
              <ng-container [iqraSectionHost]="s" />
            </section>
          }
        }
      </div>
    </main>
  `,
  styleUrl: './settings.desktop.css',
})
export class SettingsPage {
  private readonly route = inject(ActivatedRoute);
  protected readonly communication = inject(Communication);
  private readonly injector = inject(Injector);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly icons = new Map<IconName, ReturnType<DomSanitizer['bypassSecurityTrustHtml']>>();
  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  private readonly heading = viewChild<ElementRef<HTMLElement>>('detailHeading');
  private readonly index = viewChild<ElementRef<HTMLElement>>('index');
  protected readonly wide = inject(ViewportLayout).wideWeb;
  protected readonly query = signal('');
  protected readonly c = SETTINGS_COPY;
  protected readonly searchLabel = translate('Search settings', 'ابحث في الإعدادات');
  protected readonly sectionsLabel = translate('Settings sections', 'أقسام الإعدادات');
  protected readonly noMatches = translate('Try another word, such as backup or theme.', 'جرّب كلمة أخرى، مثل النسخ الاحتياطي أو المظهر.');
  protected readonly backLabel = translate('Back to settings', 'العودة إلى الإعدادات');
  protected readonly backIcon = this.markup('back');
  protected readonly chevronIcon = this.markup('chevR');
  protected readonly searchIcon = this.markup('search');

  protected readonly active = computed(() => {
    const params = this.params();
    const legal = params.get('legal');
    const section = legal === 'terms' ? 'about' : legal === 'privacy' ? 'privacy' :
      params.get('section') ?? this.route.snapshot.data['section'];
    return SECTIONS.find((item) => (item.id !== 'contact' || this.communication.contact()) && item.id === (section === 'reading-session' ? 'reading' : section)) ?? (this.wide() ? SECTIONS[0] : undefined);
  });

  protected readonly filtered = computed(() => {
    const terms = searchKey(this.query()).trim().split(/\s+/).filter(Boolean);
    return GROUPS.map((group) => ({
      title: group.title,
      sections: group.sections.filter((item) => {
        if (item.id === 'contact' && !this.communication.contact()) return false;
        if (item.id === 'coupon' && !this.communication.coupons()) return false;
        const words = searchKey([item.title, item.description, item.keywords].join(' '));
        return terms.every((term) => words.includes(term));
      }),
    })).filter((group) => group.sections.length);
  });

  constructor() {
    let previous: string | undefined;
    effect(() => {
      const section = this.active()?.id;
      if (section === previous) return;
      const lastSection = previous;
      previous = section;
      if (this.params().has('legal')) return;
      afterNextRender(() => {
        const target = section ? this.heading()?.nativeElement :
          this.index()?.nativeElement.querySelector<HTMLElement>('[data-settings-link="' + lastSection + '"]');
        target?.focus({ preventScroll: true });
        if (!this.wide()) target?.scrollIntoView({ block: 'nearest' });
      }, { injector: this.injector });
    });
  }

  protected sectionRoute(item: SectionDef | SectionLink): string {
    return 'route' in item ? item.route : item.id === 'privacy' ? '/settings/privacy' : '/settings';
  }

  protected markup(name: IconName) {
    let markup = this.icons.get(name);
    if (!markup) {
      markup = this.sanitizer.bypassSecurityTrustHtml(icon(name, 18));
      this.icons.set(name, markup);
    }
    return markup;
  }
}

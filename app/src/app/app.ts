import { SheetStack } from './ui/sheet-stack.service';
import { Component, DOCUMENT, HostListener, afterNextRender, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { ViewportLayout } from './core/viewport-layout';
import { BookDetailsSheetComponent } from './books/details/book-details.sheet';
import { SubjectPromptSheet } from './books/subject/subject-prompt.sheet';
import { BadgeCelebrationComponent } from './badges/badge-celebration';
import { OpenBookSheetComponent } from './books/open-book.sheet';
import { RemoveBookSheetComponent } from './books/remove-book.sheet';
import { ReviewService } from './review/review.service';
import { loadNotesPage, loadReviewPage } from './app.routes';
import { ANDROID_RELEASE } from './core/app-version';
import { AccountMenuComponent } from './profile/account-menu.component';
import { NotificationBellComponent } from './communication/notification-bell.component';
import { translate } from './core/app-language';
import { CLOCK } from './core/clock';
import { getDevicePref, setDevicePref } from './core/device-prefs';
import { fullQuoteOfTheDay } from './pages/library/quotes';
import { UpdateNotice } from './core/update-notice';
import { SettingsService } from './core/settings.service';
import { effectivePalette } from './settings/appearance-options';
import { COPY } from './ui/copy';
import { icon, IconName } from './ui/icons';
import { ReconnectBannerComponent } from './sync/reconnect-banner.component';
import { SyncStatusComponent } from './sync/sync-status.component';
import { ToastComponent } from './ui/toast.component';
import { NavHistory } from './ui/nav-history.service';
import { backFallback } from './ui/back-fallback';
import { TooltipService } from './ui/tooltip.service';
import { DebugTrigger } from './debug/debug-trigger';
import { DebugPanelComponent } from './debug/debug-panel.component';
import { DevMetricsService } from './debug/dev-metrics.service';

interface Tab {
  path: string;
  label: string;
  icon: IconName;
  /** Drawn after a divider in the wide sidebar. */
  divider?: boolean;
}

// Welcome and the reader are full-screen: no tab bar there.
const TABLESS_ROUTE = /^\/(welcome|read)(?:[/?#]|$)/;

@Component({
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    ToastComponent,
    ReconnectBannerComponent,
    SyncStatusComponent,
    OpenBookSheetComponent,
    RemoveBookSheetComponent,
    BookDetailsSheetComponent,
    SubjectPromptSheet,
    BadgeCelebrationComponent,
    AccountMenuComponent,
    NotificationBellComponent,
    DebugPanelComponent,
  ],
  selector: 'app-root',
  styleUrls: ['./app.css', './app.desktop.css'],
  host: { '[attr.data-wide-web]': 'wideWeb() ? "" : null' },
  templateUrl: './app.html',
})
export class App {
  protected readonly translate = translate;
  private readonly doc = inject(DOCUMENT);
  private readonly clock = inject(CLOCK);
  private readonly router = inject(Router);
  private readonly desktopFits = inject(ViewportLayout).wideWeb;
  private readonly history = inject(NavHistory);
  private readonly sheets = inject(SheetStack);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly tabIcons = new Map<string, SafeHtml>();
  private readonly settings = inject(SettingsService);
  /** Items due now, shown as a badge on the Review tab. */
  protected readonly updates = inject(UpdateNotice);
  protected readonly androidRelease = ANDROID_RELEASE;
  protected readonly due = inject(ReviewService).dueCount();
  protected readonly showDueBadge = this.settings.showReviewDueBadge;
  protected readonly sidebarQuoteHidden = signal(getDevicePref('hideSidebarQuote', false));
  protected readonly quoteTitle = translate('Today\u2019s quote', 'اقتباس اليوم');
  protected readonly hideQuoteLabel = translate('Hide today\u2019s quote', 'إخفاء اقتباس اليوم');
  protected readonly showQuoteLabel = translate('Show today\u2019s quote', 'إظهار اقتباس اليوم');
  protected readonly brandTagline = translate('Your personal library', 'مكتبتك الشخصية');
  protected readonly sidebarQuote = computed(() => {
    const [text, author] = fullQuoteOfTheDay(this.clock.now()).split(/\s+\u2014\s+/);
    return { text, author: author ?? '' };
  });

  protected toggleSidebarQuote(): void {
    const next = !this.sidebarQuoteHidden();
    this.sidebarQuoteHidden.set(next);
    setDevicePref('hideSidebarQuote', next);
  }
  /** Dev builds only: shake, `?debug=1` or seven taps on the version open the debug screen. */
  protected readonly debug = inject(DebugTrigger);

  constructor() {
    const root = this.doc.documentElement;
    effect(() => {
      const { appTheme, appLightTheme, appPalette } = this.settings.settings();
      root.dataset['theme'] = appTheme ?? 'system';
      root.dataset['lightTheme'] = appLightTheme ?? 'light';
      root.dataset['palette'] = effectivePalette(appPalette);
    });
    // Hover and focus labels for every icon-only button, from one place.
    inject(TooltipService).install();
    // Dev-only usage lab telemetry; no-op in production builds.
    inject(DevMetricsService);
    // Warm the lazy reading tabs once the main screen is available.
    afterNextRender(() => {
      const warm = () => { this.preloadTab('/notes'); this.preloadTab('/review'); };
      if (typeof requestIdleCallback === 'function') requestIdleCallback(warm, { timeout: 1200 });
      else setTimeout(warm, 0);
    });
  }

  protected readonly loadingTab = computed(() => this.router.currentNavigation()?.extractedUrl.toString());

  protected preloadTab(path: string): void {
    if (path === '/notes') void loadNotesPage().catch(() => undefined);
    else if (path === '/review') void loadReviewPage().catch(() => undefined);
  }
  protected readonly tabs: readonly Tab[] = [
    { path: '/library', label: COPY.nav.library, icon: 'library' },
    { path: '/notes', label: COPY.nav.notes, icon: 'notes' },
    { path: '/review', label: COPY.nav.review, icon: 'cards' },
    { path: '/community', label: COPY.nav.community, icon: 'community' },
    { path: '/profile', label: COPY.nav.profileTab, icon: 'user' },
  ];

  /** Wide screens place Settings next to the other sidebar destinations. */
  protected readonly desktopTabs: readonly Tab[] = [
    this.tabs[0], this.tabs[1], this.tabs[2], this.tabs[3],
    { path: '/profile/stats', label: COPY.nav.stats, icon: 'stats', divider: true },
    { path: '/settings', label: COPY.nav.settings, icon: 'gear' },
  ];
  protected readonly visibleTabs = computed(() => this.wideWeb() ? this.desktopTabs : this.tabs);
  protected readonly exactProfile = { exact: true };
  protected readonly inclusiveRoute = { exact: false };

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  protected readonly showTabs = computed(() => !TABLESS_ROUTE.test(this.url()));
  protected readonly wideWeb = computed(() => this.showTabs() && this.desktopFits());

  /** Settings opens from Profile, so the Profile tab stays lit there. */
  protected readonly inSettings = computed(() => /^\/(?:settings|privacy)(?:[/?#]|$)/.test(this.url()));

  @HostListener('window:iqra-back', ['$event'])
  protected onNativeBack(event: Event): void {
    const dialog = this.doc.querySelector<HTMLDialogElement>('dialog[open]');
    if (dialog) {
      event.preventDefault();
      dialog.close();
      return;
    }
    if (this.sheets.closeTop()) {
      event.preventDefault();
      return;
    }
    const route = this.router.url;
    const fallback = backFallback(route);
    if (!this.history.canGoBack() && /^\/(library|welcome)(?:[?#]|$)/.test(route)) return;
    event.preventDefault();
    this.history.back(fallback);
  }

  protected dueLabel(n: number): string {
    return translate(`${n} due today`, `${n} للمراجعة اليوم`);
  }

  /** Icon markup comes from the static ICON table in icons.ts, so it is safe to trust. */
  protected iconMarkup(name: IconName, size = 22) {
    const key = `${name}:${size}`;
    let markup = this.tabIcons.get(key);
    if (!markup) {
      markup = this.sanitizer.bypassSecurityTrustHtml(icon(name, size));
      this.tabIcons.set(key, markup);
    }
    return markup;
  }
}

import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ElementRef,
  HostListener,
  DestroyRef,
  Injector,
  ViewContainerRef,
  afterEveryRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CatalogService } from '../../books/catalog.service';
import { FilesService } from '../../books/files.service';
import { ImportService } from '../../books/import/import.service';
import { BOOK_FILE_ACCEPT, bookFileFormat } from '../../books/book-format';
import { translate } from '../../core/app-language';
import { isNativeApp } from '../../core/platform';
import { ToastService } from '../../ui/toast.service';
import {
  activeFilterCount,
  bookProgress,
  categoryCounts,
  recentBooks,
  queryLibrary,
  tabCounts,
  UNCATEGORIZED,
  type LibraryCtx,
  type LibraryState,
  type LibraryTab,
  type SortKey,
} from '../../books/library/library-query';
import { UploadQueue } from '../../books/upload-queue';
import { environment, FAKE_DRIVE } from '../../../environments/environment';
import { AuthApi, AuthCancelledError } from '../../auth/auth.service';
import { drivePickerKey, importManyFromGoogleDrive } from '../../books/import/google-drive-import';
import { DRIVE_ADAPTER } from '../../sync/drive-adapter';
import { ViewportLayout } from '../../core/viewport-layout';
import { SheetComponent } from '../../ui/sheet.component';
import { introDue } from '../../onboarding/intro-due';
import { openIntro } from '../../onboarding/open-intro';
import { DB } from '../../core/db';
import type { Book, ID } from '../../core/models';
import { Repo } from '../../core/repo';
import { BookCompletionService } from '../../progress/book-completion.service';
import { COPY } from '../../ui/copy';
import { EditorialArtComponent } from '../../ui/editorial-art.component';
import { icon, type IconName } from '../../ui/icons';
import { SUBJECTS } from '../../books/subject/subjects';
import { BookCardComponent, type BookView } from './book-card.component';
import { FilterSheetComponent } from './filter-sheet.component';
import { DEFAULT_DIR, loadLibraryState, saveLibraryState, type FilterValue } from './library-state';
import { SortMenuComponent } from './sort-menu.component';

const TABS: readonly LibraryTab[] = ['all', 'reading', 'to-read', 'finished'];
const RECENT_LIMIT = 5;
/** Wide web: the hero plus a calm "Recently read" rail of up to four more. */
const WIDE_RECENT_LIMIT = 5;

/** The palette slot (1 to 8) of a category, the same rule Stats uses (its `order` modulo eight), so colours match. */
const categoryHue = (order: number): number => (((Math.trunc(order) % 8) + 8) % 8) + 1;

type BarComponentType = typeof import('../../books/library/category-bar.component').CategoryBarComponent;

function hasFiles(e: DragEvent): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes('Files');
}

/** The library: status tabs, filters, sort, the continue card and the grid. */
@Component({
  selector: 'f-library-page',
  imports: [
    RouterLink,
    NgTemplateOutlet,
    BookCardComponent,
    FilterSheetComponent,
    SortMenuComponent,
    SheetComponent,
    EditorialArtComponent,
  ],
  template: `
    <section class="page">
      <!-- The greeting and Continue reading row load on demand (see mountTop), so their code stays out of the initial bundle. -->
      <div class="top-slot"><ng-container #topHost /></div>

      <section class="card">
      <div class="lib-head">
        <h2 class="sec-h">{{ copy.section }}</h2>
        <div class="actions">
          @if (!wideWeb()) {
          <button
            type="button"
            class="icon-btn"
            [attr.aria-label]="copy.search"
            [attr.aria-pressed]="searchOpen()"
            (click)="toggleSearch()"
            [innerHTML]="searchIcon"
          ></button>
          }
          <button type="button" class="add" data-tour-target="add-pdf" (click)="pickFiles()" [disabled]="picking()">
            <span class="add-icon" aria-hidden="true" [innerHTML]="addIcon"></span>{{ copy.add }}
          </button>
          <input #fileInput type="file" [accept]="acceptedFiles" multiple hidden (change)="onPicked($event)" />
        </div>
      </div>

      @if (importer.progress(); as p) {
        <div class="import-progress" role="status" aria-live="polite" data-testid="import-progress">
          <div class="ip-head">
            <span class="ip-text">
              {{ importProgressText(p) }}
              <bdi class="ip-file">{{ p.fileName }}</bdi>
            </span>
            <button type="button" class="ip-cancel" data-testid="import-cancel" (click)="importer.cancel()">{{ cancelImportLabel }}</button>
          </div>
          <span class="ip-bar" aria-hidden="true"><i [style.width.%]="(p.current / p.total) * 100"></i></span>
        </div>
      }

      <div class="library-controls">
      @if (wideWeb() || searchOpen()) {
        <label class="search">
          <span [innerHTML]="searchIcon"></span>
          <input
            #searchInput
            type="search"
            [attr.aria-label]="copy.search"
            autocomplete="off"
            [attr.placeholder]="copy.searchPlaceholder"
            [value]="state().query"
            (input)="onSearchInput($event)"
          />
        </label>
      }

      <div class="seg" role="tablist" [attr.aria-label]="copy.title">
        @for (tab of tabs; track tab; let i = $index) {
          <button
            type="button"
            role="tab"
            class="seg-tab"
            [attr.aria-selected]="state().tab === tab"
            [attr.tabindex]="state().tab === tab ? 0 : -1"
            (click)="selectTab(tab)"
            (keydown)="onTabKey($event, i)"
          >{{ copy.tabs[tab] }} <span class="ct">{{ counts()[tab] }}</span></button>
        }
      </div>

        @if (wideWeb()) { <ng-container [ngTemplateOutlet]="libraryTools" /> }

      </div>
      @if (showCategoryBar()) {
        <!-- The bar's code loads on demand (see mountBar), so it stays out of the initial bundle. -->
        <div class="bar-slot">
          <ng-container #barHost />
          @if (barFailed()) {
            <p class="bar-failed" role="status" data-testid="bar-failed">
              <span>{{ barCopy.loadFailed }}</span> ·
              <button type="button" class="retry" data-testid="bar-retry" (click)="retryBar()">{{ barCopy.retry }}</button>
            </p>
          }
        </div>
      }
      @if (!wideWeb()) { <ng-container [ngTemplateOutlet]="libraryTools" /> }
      <ng-template #libraryTools>
        <div class="tools">
          <button
            #filterBtn
            type="button"
            class="pill"
            aria-haspopup="dialog"
            [attr.aria-expanded]="filterOpen()"
            (click)="toggleFilter(filterBtn)"
          >
            <span [innerHTML]="filterIcon"></span>{{ copy.filter }}
            @if (sheetFilterCount() > 0) {
              <span class="badge">{{ sheetFilterCount() }}</span>
            }
          </button>
          <button
            #sortBtn
            type="button"
            class="pill"
            [attr.aria-haspopup]="wideWeb() ? 'menu' : 'dialog'"
            [attr.aria-expanded]="sortOpen()"
            (click)="toggleSort(sortBtn)"
          >
            <span>{{ sortLabel() }}</span>
            <span aria-hidden="true">{{ state().dir === 'desc' ? '↓' : '↑' }}</span>
          </button>
        </div>
      </ng-template>

      @if (mainViews().length > 0) {
        <ul class="grid" data-grid="main">
          @for (v of mainViews(); track v.book.id) {
            <li><iqra-book-card [view]="v" /></li>
          }
        </ul>
      }

      @if (state().tab === 'reading' && pausedViews().length > 0) {
        <h2 class="section-title">{{ copy.paused }}</h2>
        <ul class="grid" data-grid="paused">
          @for (v of pausedViews(); track v.book.id) {
            <li><iqra-book-card [view]="v" /></li>
          }
        </ul>
      }

      @if (noBooks()) {
        <div class="empty first">
          <iqra-art name="library" style="margin-bottom:18px" />
          <h2>{{ copy.emptyTitle }}</h2>
          <p>{{ copy.emptyBody }}</p>
          <button type="button" class="add big" (click)="pickFiles()" [disabled]="picking()">
            <span class="add-icon" aria-hidden="true" [innerHTML]="addIcon"></span>{{ copy.addFirst }}
          </button>
          <button type="button" class="welcome-book-btn" data-testid="try-welcome-book" [disabled]="picking()" (click)="openWelcomeBook()">
            {{ welcomeBookLabel }}
          </button>
          <a class="link" routerLink="/library/sources" data-testid="find-books">{{ findBooksLink }}</a>
        </div>
      } @else if (noMatches()) {
        <div class="empty">
          <p>{{ copy.emptyFiltered }}</p>
          @if (hasActiveFilters()) {
            <button type="button" class="link" (click)="clearFilters()">{{ copy.clearFilters }}</button>
          }
        </div>
      }
      </section>
    </section>

    <f-sheet [title]="copy.add" [open]="importMenu()" (closed)="importMenu.set(false)">
      <div class="import-sources" data-testid="add-sheet">
        <button type="button" class="opt" data-testid="add-device" (click)="pickDeviceFiles()">
          <span class="opt-ic" aria-hidden="true" [innerHTML]="deviceIcon"></span>
          <span class="opt-text"><b>{{ localFilesLabel }}</b><span>PDF · EPUB</span></span>
        </button>
        @if (native || driveKey()) {
          <button type="button" class="opt" data-testid="add-drive" (click)="pickDriveFile()">
            <span class="opt-ic" aria-hidden="true" [innerHTML]="cloudIcon"></span>
            <span class="opt-text"><b>{{ driveLabel }}</b><span>{{ native ? nativeDriveHint : driveHint }}</span></span>
          </button>
        } @else {
          <a class="opt" data-testid="add-drive" href="https://drive.google.com/" target="_blank" rel="noopener noreferrer" (click)="importMenu.set(false)">
            <span class="opt-ic" aria-hidden="true" [innerHTML]="cloudIcon"></span>
            <span class="opt-text"><b>{{ driveLabel }}</b><span>{{ webDriveHint }}</span></span>
          </a>
        }
        <button type="button" class="opt" data-testid="add-welcome-book" (click)="openWelcomeBook()">
          <span class="opt-ic" aria-hidden="true" [innerHTML]="bookGuideIcon"></span>
          <span class="opt-text"><b>{{ welcomeBookLabel }}</b><span>{{ welcomeBookHint }}</span></span>
        </button>
        <a class="opt find" routerLink="/library/sources" data-testid="add-find-books" (click)="importMenu.set(false)">
          <span class="opt-ic" aria-hidden="true" [innerHTML]="searchIcon"></span>
          <span class="opt-text"><b>{{ findBooksTitle }}</b><span>{{ findBooksHint }}</span></span>
          <span class="opt-chev" aria-hidden="true" [innerHTML]="chevIcon"></span>
        </a>
      </div>
    </f-sheet>

    @if (dropActive()) {
      <div class="drop" aria-hidden="true">{{ copy.dropHint }}</div>
    }

    <iqra-filter-sheet
      [open]="filterOpen()"
      [anchor]="filterAnchor()"
      [value]="filterValue()"
      [tags]="allTags()"
      [subjects]="filterSubjects()"
      (apply)="applyFilters($event)"
      (closed)="filterOpen.set(false)"
    />
    <iqra-sort-menu
      [open]="sortOpen()"
      [anchor]="sortAnchor()"
      [sort]="state().sort"
      [dir]="state().dir"
      (choose)="chooseSort($event)"
      (closed)="sortOpen.set(false)"
    />
  `,
  styleUrl: './library.desktop.css',
  styles: `
    :host { position: relative; display: block; min-height: 100%; }
    .page {
      max-width: 1080px;
      margin: 0 auto;
      padding: 20px var(--gutter) 24px;
    }
    .top-slot { min-height: 120px; }
    .card { padding: 14px 16px; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); }
    .sec-h { margin: 0; font-size: 17px; font-weight: 600; letter-spacing: -0.01em; }
    .lib-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
    .actions { display: flex; align-items: center; gap: 2px; }
    .icon-btn {
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      border: 0;
      border-radius: var(--radius-control);
      background: none;
      color: var(--fg);
    }
    .icon-btn:hover, .icon-btn[aria-pressed='true'] { background: var(--surface-2); }
    .import-sources { display: grid; }
    .opt {
      display: flex; align-items: center; gap: 12px; width: 100%; min-height: 60px; padding: 10px 4px;
      border: 0; border-top: 1px solid var(--line); background: none; color: var(--fg);
      font: inherit; text-align: start; text-decoration: none; cursor: pointer;
    }
    .opt:first-child { border-top: 0; }
    .opt:hover { background: var(--surface-2); }
    .opt:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    .opt.find { margin-top: 8px; border-top: 8px solid var(--surface-2); padding-top: 14px; }
    .opt-ic { display: grid; place-items: center; flex: none; width: 38px; height: 38px; border-radius: 10px; background: var(--accent-soft); color: var(--accent); }
    .opt.find .opt-ic { background: color-mix(in srgb, var(--warn) 14%, var(--surface)); color: color-mix(in srgb, var(--warn) 75%, var(--fg)); }
    .opt-text { display: grid; gap: 2px; flex: 1; min-width: 0; }
    .opt-text b { font-size: 15px; font-weight: 600; }
    .opt-text span { color: var(--muted); font-size: 12.5px; line-height: 1.4; }
    .opt-chev { flex: none; color: var(--muted); line-height: 0; }
    :host-context([dir='rtl']) .opt-chev { transform: scaleX(-1); }
    .add {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 38px;
      margin-inline-start: 4px;
      padding: 0 16px;
      border: 0;
      border-radius: 999px;
      background: var(--accent);
      color: var(--accent-fg);
      font-size: 13.5px;
      font-weight: 700;
      white-space: nowrap;
      box-shadow: var(--shadow-sm);
      cursor: pointer;
      transition: filter 150ms var(--ease-out), transform 150ms var(--ease-out);
    }
    .add:hover:not(:disabled) { filter: brightness(1.06); transform: translateY(-1px); }

    .add-icon {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: 20px;
      block-size: 20px;
      line-height: 0;
    }

    .search {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 36px;
      margin-bottom: 12px;
      padding: 0 12px;
      border: 1px solid var(--line);
      border-radius: var(--radius-control);
      background: var(--surface);
      color: var(--muted);
      box-shadow: var(--shadow-sm);
      transition: border-color 150ms var(--ease-out), box-shadow 150ms var(--ease-out);
    }
    .search > span {
      display: inline-grid;
      place-items: center;
      flex: none;
      line-height: 0;
    }
    .search input {
      flex: 1;
      min-width: 0;
      padding: 8px 0;
      border: 0;
      background: none;
      color: var(--fg);
      font: inherit;
      font-size: 13px;
      line-height: 1.3;
      outline: none;
    }
    .search:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); outline: none; }

    .seg {
      display: flex;
      gap: 2px;
      margin-bottom: 12px;
      padding: 3px;
      border: 1px solid var(--line);
      border-radius: var(--radius-control);
      background: var(--surface-2);
    }
    .seg-tab {
      flex: 1;
      min-width: 0;
      min-height: 36px;
      padding: 6px 4px;
      border: 0;
      border-radius: 9px;
      background: none;
      color: var(--muted);
      font-size: 13px;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
    }
    .seg-tab[aria-selected='true'] {
      background: var(--surface);
      color: var(--fg);
      box-shadow: var(--shadow-sm);
    }
    .ct {
      margin-inline-start: 3px;
      color: var(--muted);
      font-size: 11px;
      font-variant-numeric: tabular-nums;
    }
    .seg-tab[aria-selected='true'] .ct {
      background: var(--accent-soft);
      color: var(--accent);
    }

    /* Holds the row's height while the bar's code loads. */
    .bar-slot { min-height: 52px; }
    .bar-slot:empty { min-height: 0; }
    .bar-failed { display: flex; align-items: center; gap: 6px; min-height: 40px; margin: 0 0 12px; color: var(--muted); font-size: 13px; }
    .retry { min-height: 40px; padding: 0 8px; border: 0; background: none; color: var(--accent); font: 600 13px var(--ui); cursor: pointer; }
    .retry:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .library-controls { display: contents; }
    /* Filter and Sort sit together at the start of the line, under the category bar. */
    .tools {
      display: flex;
      flex: none;
      gap: 6px;
      margin-bottom: 10px;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 36px;
      padding: 0 12px;
      border: 1px solid var(--line);
      border-radius: var(--radius-control);
      background: var(--surface);
      color: var(--fg);
      font-size: 13px;
      font-weight: 600;
      white-space: nowrap;
      box-shadow: var(--shadow-sm);
      cursor: pointer;
      transition: background-color 150ms var(--ease-out), border-color 150ms var(--ease-out);
    }
    .pill > span:first-child {
      display: inline-grid;
      place-items: center;
      flex: none;
      line-height: 0;
    }
    .pill:hover { background: var(--surface-2); border-color: var(--line-strong); }
    .pill[aria-expanded='true'] { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
    .pill:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .badge {
      display: inline-grid;
      place-items: center;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      border-radius: 999px;
      background: var(--accent);
      color: var(--accent-fg);
      font-size: 11px;
      font-weight: 700;
    }

    .section-title {
      margin: 6px 0 8px;
      font-size: 15px;
      font-weight: 600;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px 12px;
      margin: 0 0 24px;
      padding: 0;
      list-style: none;
    }
    @media (min-width: 480px) { .grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
    @media (min-width: 640px) { .grid { grid-template-columns: repeat(5, minmax(0, 1fr)); } }
    @media (min-width: 900px) { .grid { grid-template-columns: repeat(7, minmax(0, 1fr)); } }

    .empty {
      padding: 40px 24px;
      color: var(--muted);
      line-height: 1.5;
      text-align: center;
    }
    .empty p { margin: 0 0 14px; }
    .first { display: flex; flex-direction: column; align-items: center; padding-top: 32px; }
    .first h2 { margin: 0 0 8px; color: var(--fg); font-family: var(--book); font-size: 22px; font-weight: 600; }
    .first p { max-width: 36ch; }
    .big { min-height: 48px; padding: 10px 20px; margin: 4px 0 10px; font-size: 15px; }
    .welcome-book-btn {
      min-height: 42px; padding: 0 18px; margin: 0 0 10px;
      border: 1px solid var(--line-strong, var(--line)); border-radius: 999px;
      background: var(--surface); color: var(--fg); font: 600 13.5px var(--ui); cursor: pointer;
      transition: background-color 150ms var(--ease-out), border-color 150ms var(--ease-out);
    }
    .welcome-book-btn:hover:not(:disabled) { background: var(--surface-2); border-color: var(--accent); color: var(--accent); }
    .welcome-book-btn:disabled { opacity: 0.6; cursor: default; }
    .import-progress {
      display: grid; gap: 8px; margin-bottom: 12px; padding: 10px 14px;
      border: 1px solid var(--line); border-radius: var(--radius-control);
      background: var(--surface-2);
    }
    .ip-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .ip-text { min-width: 0; font-size: 12.5px; font-weight: 600; color: var(--fg); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ip-file { margin-inline-start: 6px; font-weight: 400; color: var(--muted); }
    .ip-cancel {
      flex: none; min-height: 28px; padding: 0 10px; border: 1px solid var(--line-strong, var(--line));
      border-radius: 999px; background: var(--surface); color: var(--fg); font: 600 12px var(--ui); cursor: pointer;
    }
    .ip-cancel:hover { border-color: var(--danger); color: var(--danger); }
    .ip-bar { display: block; height: 5px; border-radius: 999px; background: color-mix(in srgb, var(--fg) 10%, transparent); overflow: hidden; }
    .ip-bar i { display: block; height: 100%; border-radius: inherit; background: var(--accent); transition: width 180ms var(--ease-out); }
    .link {
      min-height: 40px;
      padding: 8px;
      border: 0;
      background: none;
      color: var(--accent);
      font-weight: 600;
    }

    .drop {
      position: fixed;
      inset: 12px;
      z-index: 20;
      display: grid;
      place-items: center;
      border: 2px dashed var(--accent);
      border-radius: var(--radius-card);
      background: color-mix(in srgb, var(--accent) 8%, var(--bg));
      color: var(--accent);
      font-weight: 600;
      pointer-events: none;
    }
  `,
})
export class LibraryPage {
  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly completion = inject(BookCompletionService);
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly files = inject(FilesService);
  private readonly catalog = inject(CatalogService);
  protected readonly importer = inject(ImportService);
  private readonly auth = inject(AuthApi);
  private readonly drive = inject(DRIVE_ADAPTER);
  private readonly toast = inject(ToastService);
  private readonly uploads = inject(UploadQueue);

  protected readonly copy = COPY.library;
  protected readonly acceptedFiles = BOOK_FILE_ACCEPT;
  protected readonly localFilesLabel = translate('Device files', 'ملفات الجهاز');
  protected readonly native = isNativeApp();
  protected readonly driveLabel = translate('From Google Drive', 'من Google Drive');
  protected readonly driveHint = translate('Choose a book from Drive', 'اختر كتابًا من Drive');
  protected readonly nativeDriveHint = translate('Choose Drive in the file picker', 'اختر Drive من منتقي الملفات');
  protected readonly webDriveHint = translate('Open Drive to download a book', 'افتح Drive لتنزيل كتاب');
  protected readonly findBooksTitle = translate('Need books?', 'تبحث عن كتب؟');
  protected readonly findBooksHint = translate('Trusted places for free and paid books', 'أماكن موثوقة لكتب مجانية ومدفوعة');
  protected readonly findBooksLink = translate('No books yet? See where to find some', 'ليس لديك كتب؟ اعرف أين تجدها');
  protected readonly welcomeBookLabel = translate('Try 3-page interactive guide', 'جرّب كتاب الترحيب التفاعلي (3 صفحات)');
  protected readonly welcomeBookHint = translate('Practice highlighting, notes, and review offline', 'جرّب التظليل والملاحظات والمراجعة بدون إنترنت');
  protected readonly cancelImportLabel = translate('Cancel', 'إلغاء');
  protected readonly picking = signal(false);
  protected readonly importMenu = signal(false);
  protected readonly driveKey = signal('');
  protected readonly barCopy = COPY.categoryBar;
  protected readonly tabs = TABS;
  private focusSearch = false;

  protected readonly searchIcon = this.svg('search', 22);
  protected readonly addIcon = this.svg('plus', 20);
  protected readonly deviceIcon = this.svg('device', 20);
  protected readonly cloudIcon = this.svg('cloud', 20);
  protected readonly chevIcon = this.svg('chevR', 18);
  protected readonly filterIcon = this.svg('filter', 16);
  protected readonly bookGuideIcon = this.svg('bookOpen', 20);

  private readonly fileInput = viewChild.required<ElementRef<HTMLInputElement>>('fileInput');
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  private readonly barHost = viewChild('barHost', { read: ViewContainerRef });
  private readonly topHost = viewChild('topHost', { read: ViewContainerRef });
  /** The bar's code could not be loaded. */
  protected readonly barFailed = signal(false);
  private readonly injector = inject(Injector);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private gone = false;

  private readonly booksRec = this.repo.live(() => this.db.books.filter((b) => !b.deleted).toArray());
  private readonly readMarksRec = this.repo.live(() =>
    this.db.readMarks.filter((r) => !r.deleted && r.read).toArray(),
  );
  protected readonly loaded = computed(() => this.booksRec() !== undefined);
  private readonly books = computed<Book[]>(() => this.booksRec() ?? []);
  protected readonly categories = this.catalog.categories;
  protected readonly allTags = computed(() =>
    [...new Set(this.books().flatMap((b) => b.tags))].sort((a, b) => a.localeCompare(b)),
  );

  private readonly markedCounts = computed(() => {
    const pages = new Map<ID, Set<number>>();
    const pageCounts = new Map(this.books().map((book) => [book.id, book.pageCount]));
    for (const mark of this.readMarksRec() ?? []) {
      if (Number.isInteger(mark.page) && mark.page >= 1 && mark.page <= (pageCounts.get(mark.bookId) ?? 0)) {
        let marked = pages.get(mark.bookId);
        if (!marked) pages.set(mark.bookId, marked = new Set());
        marked.add(mark.page);
      }
    }
    return new Map([...pages].map(([id, marked]) => [id, marked.size]));
  });
  private readonly ctx = computed<LibraryCtx>(() => ({
    liveCategories: new Set(this.categories().map((c) => c.id)),
    downloaded: this.files.downloaded(),
    markedCounts: this.markedCounts(),
  }));

  /** Saved state, as the user last left it. */
  protected readonly state = signal<LibraryState>(loadLibraryState());
  /** Ignore selections that no longer have a corresponding filter control. */
  protected readonly effective = computed<LibraryState>(() => {
    const s = this.state();
    const known = new Set(this.categories().map((c) => c.id));
    return { ...s, categoryIds: s.categoryIds.filter((id) => id === UNCATEGORIZED || known.has(id)) };
  });

  protected readonly counts = computed(() => tabCounts(this.books()));
  protected readonly catCounts = computed(() =>
    categoryCounts(
      this.books(),
      this.categories().map((c) => c.id),
    ),
  );
  /** The bar is for managing categories too, so it stays once any exist; with nothing at all there is nothing to filter. */
  protected readonly showCategoryBar = computed(() => this.books().length > 0 || this.categories().length > 0);
  private readonly result = computed(() => queryLibrary(this.books(), this.effective(), this.ctx()));
  protected readonly recentViews = computed(() => recentBooks(this.books(), this.wideWeb() ? WIDE_RECENT_LIMIT : RECENT_LIMIT).map((b) => this.viewOf(b)));
  protected readonly finishedCount = computed(() => this.books().filter((b) => b.status === 'finished').length);
  protected readonly mainViews = computed(() => this.result().main.map((b) => this.viewOf(b)));
  protected readonly pausedViews = computed(() => this.result().paused.map((b) => this.viewOf(b)));

  protected readonly activeCount = computed(() => activeFilterCount(this.effective()));
  protected readonly hasActiveFilters = computed(() => this.activeCount() > 0 || this.effective().query.trim() !== '');
  protected readonly filterValue = computed<FilterValue>(() => {
    const s = this.effective();
    return { subjects: s.subjects, favoritesOnly: s.favoritesOnly, tags: s.tags, minRating: s.minRating, downloadedOnly: s.downloadedOnly };
  });
  /** Counts the filters set in the sheet. Categories are chosen on the bar, so they are not counted. */
  protected readonly sheetFilterCount = computed(() => activeFilterCount({ ...this.effective(), categoryIds: [] }));
  protected readonly sortLabel = computed(() => COPY.sort[this.state().sort]);
  protected readonly noBooks = computed(() => this.loaded() && this.books().length === 0);
  protected readonly noMatches = computed(
    () =>
      this.loaded() &&
      this.books().length > 0 &&
      this.mainViews().length + this.pausedViews().length === 0,
  );

  protected readonly searching = signal(false);
  protected readonly searchOpen = computed(() => this.searching() || this.state().query !== '');
  protected readonly wideWeb = inject(ViewportLayout).wideWeb;
  /** The subjects some book has, in the fixed list order, plus any still selected. */
  protected readonly filterSubjects = computed(() => {
    const used = new Set<string>([...this.books().map((b) => b.subject ?? ''), ...this.state().subjects]);
    return SUBJECTS.filter((s) => used.has(s.id)).map((s) => ({ id: s.id, name: translate(s.en, s.ar) }));
  });
  protected readonly filterOpen = signal(false);
  protected readonly sortOpen = signal(false);
  protected readonly filterAnchor = signal<HTMLElement | null>(null);
  protected readonly sortAnchor = signal<HTMLElement | null>(null);
  protected readonly dropActive = signal(false);
  private readonly vcr = inject(ViewContainerRef);
  private readonly destroyRef = inject(DestroyRef);
  private dragDepth = 0;

  /** Opens the intro for someone new. A failed read just leaves it closed; Profile can still open it. */
  private async checkIntro(): Promise<void> {
    if (this.route.snapshot.queryParamMap.get('tour') === '1') {
      void this.router.navigate([], { relativeTo: this.route, queryParams: { tour: null }, queryParamsHandling: 'merge', replaceUrl: true });
      void openIntro(this.vcr, this.destroyRef);
      return;
    }
    try {
      const settings = await this.db.settings.get('settings');
      const books = await this.db.books.filter((b) => !b.deleted).count();
      const suppressed = FAKE_DRIVE && !location.search.includes('intro=1');
      if (!this.gone && introDue(settings?.introSeen, books, suppressed)) void openIntro(this.vcr, this.destroyRef);
    } catch (err) {
      console.warn('Could not check whether to show the intro', err);
    }
  }

  constructor() {
    if (!FAKE_DRIVE && !isNativeApp()) void drivePickerKey().then((key) => this.driveKey.set(key));
    effect(() => {
      const counts = this.markedCounts();
      for (const book of this.books()) {
        const markedPages = counts.get(book.id) ?? 0;
        if (book.status === 'finished' || bookProgress(book, markedPages) !== 1) continue;
        void this.completion.finish(book, book.lastPageReached, markedPages).catch((error) =>
          console.warn('Could not mark the book finished', error));
      }
    });
    inject(DestroyRef).onDestroy(() => (this.gone = true));
    void this.checkIntro();
    effect(() => {
      const host = this.topHost();
      if (host && host.length === 0) void this.mountTop(host);
    });
    effect(() => {
      const host = this.barHost();
      if (host && host.length === 0) void this.mountBar(host);
    });
    // Focuses the search field once it has rendered.
    afterEveryRender(() => {
      if (this.focusSearch) {
        this.focusSearch = false;
        this.searchInput()?.nativeElement.focus();
      }
    });
  }

  /** The lazy import, on its own so a failed load can be retried (and tested). */
  protected loadBarComponent(): Promise<BarComponentType> {
    return import('../../books/library/category-bar.component').then((m) => m.CategoryBarComponent);
  }

  protected retryBar(): void {
    const host = this.barHost();
    if (host && host.length === 0) void this.mountBar(host);
  }

  /** Loads the greeting and Continue reading row on first need and keeps its inputs in step with the page. */
  private async mountTop(host: ViewContainerRef): Promise<void> {
    let LibraryTopComponent: typeof import('./top.component').LibraryTopComponent;
    try {
      LibraryTopComponent = await import('./top.component').then((m) => m.LibraryTopComponent);
    } catch {
      return; // A stale deploy or no connection: the Library works without its greeting.
    }
    if (this.gone || host.length > 0 || this.topHost() !== host) return;
    const ref = host.createComponent(LibraryTopComponent);
    const inputs = effect(
      () => {
        ref.setInput('recent', this.recentViews());
        ref.setInput('finished', this.finishedCount());
      },
      { injector: this.injector },
    );
    ref.onDestroy(() => inputs.destroy());
  }

  /** Loads the category bar's code on first need and keeps its inputs in step with the page. */
  private async mountBar(host: ViewContainerRef): Promise<void> {
    let CategoryBarComponent: BarComponentType;
    try {
      CategoryBarComponent = await this.loadBarComponent();
    } catch {
      // A stale deploy or no connection: say so and offer a retry instead of leaving an empty slot.
      if (!this.gone) this.barFailed.set(true);
      return;
    }
    this.barFailed.set(false);
    // The page or the slot may have gone, or another load may have filled it, while the code was loading.
    if (this.gone || host.length > 0 || this.barHost() !== host) return;
    const ref = host.createComponent(CategoryBarComponent);
    const sub = ref.instance.selectedChange.subscribe((ids) => this.setState({ categoryIds: ids }));
    const inputs = effect(
      () => {
        ref.setInput('categories', this.categories());
        ref.setInput('counts', this.catCounts());
        ref.setInput('selected', this.effective().categoryIds);
      },
      { injector: this.injector },
    );
    ref.onDestroy(() => {
      sub.unsubscribe();
      inputs.destroy();
    });
  }

  @HostListener('dragenter', ['$event'])
  protected onDragEnter(e: DragEvent): void {
    if (!hasFiles(e)) return;
    e.preventDefault();
    this.dragDepth += 1;
    this.dropActive.set(true);
  }

  @HostListener('dragover', ['$event'])
  protected onDragOver(e: DragEvent): void {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  }

  @HostListener('dragleave', ['$event'])
  protected onDragLeave(e: DragEvent): void {
    if (!hasFiles(e)) return;
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (this.dragDepth === 0) this.dropActive.set(false);
  }

  @HostListener('drop', ['$event'])
  protected onDrop(e: DragEvent): void {
    if (!hasFiles(e)) return;
    e.preventDefault();
    this.dragDepth = 0;
    this.dropActive.set(false);
    const books = Array.from(e.dataTransfer?.files ?? []).filter(bookFileFormat);
    if (books.length > 0) void this.importer.importFiles(books);
  }

  /** Add opens a short sheet: device files, Google Drive when available, and where to find books. */
  protected pickFiles(): void {
    this.importMenu.set(true);
  }

  protected pickDeviceFiles(): void {
    if (isNativeApp()) {
      this.importMenu.set(false);
      void this.pickAndroidFiles(true);
    } else {
      this.pickLocalFiles();
    }
  }

  protected pickLocalFiles(): void {
    this.importMenu.set(false);
    this.fileInput().nativeElement.click();
  }

  protected importProgressText(p: { current: number; total: number; phase: 'downloading' | 'importing' }): string {
    return p.phase === 'downloading'
      ? translate(`Downloading ${p.current} of ${p.total} ·`, `جارٍ تنزيل ${p.current} من ${p.total} ·`)
      : translate(`Importing ${p.current} of ${p.total} ·`, `جارٍ استيراد ${p.current} من ${p.total} ·`);
  }

  protected async openWelcomeBook(): Promise<void> {
    if (this.picking()) return;
    this.importMenu.set(false);
    this.picking.set(true);
    try {
      const { buildWelcomeBookFile } = await import('../../onboarding/welcome-book');
      const file = await buildWelcomeBookFile();
      const id = await this.importer.importForReading(file);
      if (id) await this.router.navigate(['/read', id]);
    } catch {
      this.toast.show(translate('Couldn’t open the guide book. Try again.', 'تعذّر فتح كتاب الترحيب. حاول مرة أخرى.'));
    } finally {
      this.picking.set(false);
    }
  }

  protected async pickDriveFile(): Promise<void> {
    if (this.native) {
      // Android has no Drive-only picker yet: the system picker, which includes Drive.
      this.importMenu.set(false);
      void this.pickAndroidFiles(false);
      return;
    }
    if (this.picking()) return;
    this.importMenu.set(false);
    this.picking.set(true);
    const controller = new AbortController();
    try {
      const projectNumber = environment.googleClientId.split('-')[0];
      const result = await importManyFromGoogleDrive(this.driveKey(), projectNumber, this.auth, this.drive, {
        signal: controller.signal,
        onProgress: ({ current, total, fileName }) => {
          this.importer.setExternalProgress({ current, total, fileName, added: 0, skipped: 0, phase: 'downloading' }, controller);
        },
      });
      this.importer.setExternalProgress(null);
      if (result.files.length && this.auth.state() !== 'signed-out') {
        await this.importer.importFiles(result.files, 'drive');
      }
      if (result.failed.length) {
        this.toast.show(COPY.import.importFailedMany(result.failed), { tone: 'error' });
      } else if (result.cancelled && result.files.length === 0) {
        this.toast.show(translate('Import cancelled', 'تم إلغاء الاستيراد'));
      }
    } catch (error) {
      this.importer.setExternalProgress(null);
      if (!(error instanceof AuthCancelledError)) {
        this.toast.show(translate('Couldn’t import from Google Drive. Try again.', 'تعذّر الاستيراد من Google Drive. حاول مرة أخرى.'));
      }
    } finally {
      this.importer.setExternalProgress(null);
      this.picking.set(false);
    }
  }

  private async pickAndroidFiles(localOnly: boolean): Promise<void> {
    if (this.picking()) return;
    this.picking.set(true);
    try {
      const { androidBookFiles, readAndroidBook } = await import('../../books/import/android-book-files');
      const { files } = await androidBookFiles.pick({ localOnly });
      const readable: File[] = [];
      const failed: string[] = [];
      for (const file of files) {
        try {
          readable.push(await readAndroidBook(file));
        } catch {
          failed.push(file.name);
        }
      }
      if (readable.length) await this.importer.importFiles(readable);
      if (failed.length) this.toast.show(COPY.import.importFailedMany(failed));
    } catch {
      this.toast.show(translate('Couldn’t open the file picker.', 'تعذّر فتح منتقي الملفات.'));
    } finally {
      this.picking.set(false);
    }
  }

  protected onPicked(e: Event): void {
    const input = e.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (files.length > 0) void this.importer.importFiles(files);
  }

  protected toggleSearch(): void {
    if (this.searchOpen()) {
      this.searching.set(false);
      this.setState({ query: '' });
      return;
    }
    this.searching.set(true);
    this.focusSearch = true;
  }

  protected onSearchInput(e: Event): void {
    this.setState({ query: (e.target as HTMLInputElement).value });
  }

  protected selectTab(tab: LibraryTab): void {
    this.setState({ tab });
  }

  protected onTabKey(e: KeyboardEvent, index: number): void {
    const el = e.currentTarget as HTMLElement;
    const rtl = getComputedStyle(el).direction === 'rtl';
    const count = TABS.length;
    let next = -1;
    if (e.key === 'ArrowRight') next = (index + (rtl ? -1 : 1) + count) % count;
    else if (e.key === 'ArrowLeft') next = (index + (rtl ? 1 : -1) + count) % count;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = count - 1;
    if (next < 0) return;
    e.preventDefault();
    this.selectTab(TABS[next]);
    (el.parentElement?.children[next] as HTMLElement | undefined)?.focus();
  }

  protected toggleFilter(anchor: HTMLElement): void {
    this.filterAnchor.set(anchor);
    if (this.filterOpen()) {
      this.filterOpen.set(false);
      return;
    }
    this.sortOpen.set(false);
    this.filterOpen.set(true);
  }

  protected toggleSort(anchor: HTMLElement): void {
    this.sortAnchor.set(anchor);
    if (this.sortOpen()) {
      this.sortOpen.set(false);
      return;
    }
    this.filterOpen.set(false);
    this.sortOpen.set(true);
  }

  protected applyFilters(value: FilterValue): void {
    this.setState(value);
    this.filterOpen.set(false);
  }

  protected clearFilters(): void {
    this.searching.set(false);
    this.setState({ categoryIds: [], subjects: [], favoritesOnly: false, tags: [], minRating: null, downloadedOnly: false, query: '' });
  }

  /** Picking the current key flips the direction. Picking another key starts it in its default direction. */
  protected chooseSort(key: SortKey): void {
    const s = this.state();
    if (key === s.sort) {
      this.setState({ dir: s.dir === 'desc' ? 'asc' : 'desc' });
    } else {
      this.setState({ sort: key, dir: DEFAULT_DIR[key] });
    }
    this.sortOpen.set(false);
  }

  private categoryOf(book: Book): BookView['category'] {
    const cat = this.categories().find((c) => book.categoryIds.includes(c.id));
    return cat ? { name: cat.name, hue: categoryHue(cat.order) } : null;
  }

  private viewOf(book: Book): BookView {
    return {
      book,
      progress: bookProgress(book, this.markedCounts().get(book.id) ?? 0),
      downloaded: this.files.downloaded().has(book.id),
      uploading: this.uploads.progress().get(book.id) ?? null,
      category: this.categoryOf(book),
    };
  }

  private setState(patch: Partial<LibraryState>): void {
    const next = { ...this.state(), ...patch };
    this.state.set(next);
    saveLibraryState(next);
  }

  private svg(name: IconName, size: number): SafeHtml {
    // Icon markup comes from the static table in icons.ts, so bypassing the sanitizer is safe.
    return this.sanitizer.bypassSecurityTrustHtml(icon(name, size));
  }
}

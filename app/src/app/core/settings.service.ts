import { Injectable, Signal, computed, inject } from '@angular/core';
import { DB } from './db';
import { DEFAULT_PAGE_MODE, DEFAULT_PROGRESS_MODE, DEFAULT_SHOW_READING_SUMMARY } from './defaults';
import type { Book, Settings, SyncMeta } from './models';
import { readingDefaults } from './reading-preferences';
import { Repo } from './repo';

const SETTINGS_ID = 'settings';

export const DEFAULT_SETTINGS: Omit<Settings, keyof SyncMeta> = {
  defaultProgressMode: DEFAULT_PROGRESS_MODE,
  defaultPageMode: DEFAULT_PAGE_MODE,
  defaultView: 'page',
  readerTheme: 'paper',
  // New readers start on Warm Linen in Light mode. Existing records keep their stored theme/palette.
  appTheme: 'calm',
  appLightTheme: 'calm',
  appPalette: 'linen',
  weekStartsOn: 6,
  reminders: {},
  cardDirection: 'en-ar',
};

function defaultSettings(): Settings {
  const prefersDark =
    typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  return {
    ...DEFAULT_SETTINGS,
    id: SETTINGS_ID,
    readerTheme: prefersDark ? 'night' : DEFAULT_SETTINGS.readerTheme,
    updatedAt: 0,
    deviceId: '',
  };
}

/** App settings. Serves the defaults until a settings record is written. */
@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly stored = this.repo.live(() => this.db.settings.get(SETTINGS_ID));
  private readonly fallback = defaultSettings();

  readonly settings: Signal<Settings> = computed(() => this.stored() ?? this.fallback);

  readonly readingSummaryEnabled = computed(() =>
    this.settings().showReadingSessionSummary ?? DEFAULT_SHOW_READING_SUMMARY
  );

  readonly deleteReviewWithNote = computed(() =>
    this.settings().deleteReviewWithNote ?? true
  );

  readonly showReviewDueBadge = computed(() =>
    this.settings().showReviewDueBadge ?? true
  );

  /** Saves the given fields over the current settings. */
  async update(patch: Partial<Omit<Settings, keyof SyncMeta>>): Promise<void> {
    await this.repo.upsert<Settings>('settings', this.fallback, patch);
  }

  /** Apply the saved preferences without writing positions, marks, or annotations. */
  async applyReadingDefaults(): Promise<number> {
    const settings = await this.db.settings.get(SETTINGS_ID) ?? this.fallback;
    const pdf = readingDefaults('pdf', settings);
    const epub = readingDefaults('epub', settings);
    return this.repo.updateAll<Book>('books', (book) => {
      const target = book.format === 'epub' ? epub : pdf;
      const turnChanged = book.pageMode !== target.pageMode || !!book.pageCurl !== !!target.pageCurl;
      const progressChanged = book.format !== 'epub' && book.progressMode !== target.progressMode;
      if (!turnChanged && !progressChanged) return null;
      return {
        ...(turnChanged && { pageMode: target.pageMode, pageCurl: !!target.pageCurl }),
        ...(progressChanged && { progressMode: target.progressMode }),
      };
    });
  }
}

import { isSubject } from '../../books/subject/subjects';
import { DEFAULT_LIBRARY_STATE, type LibraryState, type LibraryTab, type SortKey } from '../../books/library/library-query';

const STORAGE_KEY = 'iqra.library';
const TABS: readonly LibraryTab[] = ['all', 'reading', 'to-read', 'finished'];
export const SORTS: readonly SortKey[] = ['recent-added', 'progress', 'rating', 'title'];

/** The filters the Filter sheet edits. Categories are chosen on the category bar instead. */
export type FilterValue = Pick<LibraryState, 'subjects' | 'authors' | 'favoritesOnly' | 'tags' | 'minRating' | 'downloadedOnly'>;

/** Direction a sort key starts in when it is picked from the Sort menu. */
export const DEFAULT_DIR: Record<SortKey, LibraryState['dir']> = {
  'recent-added': 'desc',
  progress: 'desc',
  rating: 'desc',
  title: 'asc',
};

/** Reads the saved state. Anything malformed falls back to the default for that field. */
export function loadLibraryState(): LibraryState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LIBRARY_STATE };
    const saved: unknown = JSON.parse(raw);
    return sanitize(saved);
  } catch {
    return { ...DEFAULT_LIBRARY_STATE };
  }
}

/** Saves the state. Storage can be blocked or full; the page works without saving. */
export function saveLibraryState(state: LibraryState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Not saved: the state still lasts for this visit.
  }
}

function sanitize(value: unknown): LibraryState {
  const v = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<keyof LibraryState, unknown>>;
  const d = DEFAULT_LIBRARY_STATE;
  const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : []);
  return {
    tab: TABS.includes(v.tab as LibraryTab) ? (v.tab as LibraryTab) : d.tab,
    categoryIds: strings(v.categoryIds),
    subjects: strings(v.subjects).filter(isSubject),
    authors: strings(v.authors),
    favoritesOnly: v.favoritesOnly === true,
    tags: strings(v.tags),
    minRating: typeof v.minRating === 'number' && v.minRating >= 1 && v.minRating <= 10 ? v.minRating : null,
    downloadedOnly: v.downloadedOnly === true,
    sort: SORTS.includes(v.sort as SortKey) ? (v.sort as SortKey) : d.sort,
    dir: v.dir === 'asc' || v.dir === 'desc' ? v.dir : d.dir,
    query: typeof v.query === 'string' ? v.query : d.query,
  };
}

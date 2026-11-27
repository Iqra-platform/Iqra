import { translate } from '../core/app-language';
import { COPY } from '../ui/copy';
import { CHROME_COPY } from './chrome-copy';

/** What a reader key press asks for. */
export type ShortcutAction =
  | 'bookmark'
  | 'mark'
  | 'area'
  | 'mode'
  | 'search'
  | 'contents'
  | 'notes'
  | 'fullscreen'
  | 'undo'
  | 'redo'
  | 'goto'
  | 'help'
  | 'menu'
  | 'historyBack'
  | 'historyForward';

/** The cheat-sheet: one row per action, in the order the toolbar shows them. */
export const SHORTCUT_LIST: readonly { action: ShortcutAction | 'turn'; keys: string; label: string }[] = [
  { action: 'turn', keys: '← → / PgUp PgDn / Space', label: translate('Turn the page', 'تقليب الصفحة') },
  { action: 'contents', keys: 'C', label: COPY.reader.contents },
  { action: 'notes', keys: 'N', label: COPY.reader.notes },
  { action: 'search', keys: '/ or Ctrl+F', label: COPY.reader.search },
  { action: 'goto', keys: 'G', label: CHROME_COPY.goToPage },
  { action: 'bookmark', keys: 'B', label: COPY.annotations.addBookmark },
  { action: 'mark', keys: 'M', label: CHROME_COPY.markPageRead },
  { action: 'area', keys: 'A', label: COPY.annotations.area },
  { action: 'mode', keys: 'R', label: COPY.reader.readingMode },
  { action: 'fullscreen', keys: 'F', label: CHROME_COPY.fullScreen },
  { action: 'undo', keys: 'Ctrl+Z', label: CHROME_COPY.undo },
  { action: 'redo', keys: 'Ctrl+Shift+Z / Ctrl+Y', label: CHROME_COPY.redo },
  { action: 'historyBack', keys: 'Alt+← / Alt+→', label: translate('Back / forward through jumps', 'الرجوع أو التقدّم بين مواضع القراءة') },
  { action: 'menu', keys: 'Shift+F10 / Menu key', label: translate('Page actions menu', 'قائمة إجراءات الصفحة') },
  { action: 'help', keys: '?', label: translate('This list', 'هذه القائمة') },
];

/**
 * The reader action a key press asks for, or null. Pure: whether the press belongs to a field is
 * `isReaderKeyIgnored`'s call, made first. Browser shortcuts are left alone: only Ctrl/Cmd+F, +Z, +Shift+Z and
 * +Y are taken, and only the reader calls this.
 */
export function shortcutFor(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat'> & { code?: string }): ShortcutAction | null {
  const key = e.key.toLowerCase();
  if (e.key === 'ContextMenu' && !e.ctrlKey && !e.metaKey && !e.altKey) return 'menu';
  if (e.key === 'F10' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) return 'menu';
  const mod = e.ctrlKey || e.metaKey;
  if (mod && !e.altKey) {
    // Held keys must not run Undo or Redo through the whole history. The physical key (`code`) decides, so the
    // combos also work on an Arabic layout, where `key` is a different letter.
    if (e.repeat) return null;
    const physical = e.code?.startsWith('Key') ? e.code.slice(3).toLowerCase() : key;
    if (physical === 'f' && !e.shiftKey) return 'search';
    if (physical === 'z') return e.shiftKey ? 'redo' : 'undo';
    if (physical === 'y' && !e.shiftKey) return 'redo';
    return null;
  }
  if (e.altKey) {
    if (e.key === 'ArrowLeft') return 'historyBack';
    if (e.key === 'ArrowRight') return 'historyForward';
    return null;
  }
  if (e.repeat) return null;
  if (e.key === '?') return 'help';
  if (e.key === '/') return 'search';
  switch (key) {
    case 'b': return 'bookmark';
    case 'm': return 'mark';
    case 'a': return 'area';
    case 'r': return 'mode';
    case 'c': return 'contents';
    case 'n': return 'notes';
    case 'f': return 'fullscreen';
    case 'g': return 'goto';
    default: return null;
  }
}

import { DEBUG_TOOLS } from './debug-flag';

/**
 * A small diagnostics log for Dev builds, shown on the debug screen and copied as text by the tester.
 * Entries carry counts, ids, states and error messages only: never tokens, emails, book titles or note text.
 * It survives a reload (localStorage), because the problems it is meant to explain often need one.
 */
export interface DiagEntry {
  at: number;
  area: string;
  message: string;
  data?: Record<string, DiagValue>;
}
export type DiagValue = string | number | boolean | null | undefined | readonly (string | number)[];

export const DIAG_LIMIT = 500;
const STORAGE_KEY = 'iqra.diag';
const SAVE_DELAY_MS = 1_000;

let entries: DiagEntry[] = load();
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function load(): DiagEntry[] {
  if (!DEBUG_TOOLS) return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as DiagEntry[]).slice(-DIAG_LIMIT) : [];
  } catch {
    return [];
  }
}

function save(): void {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // Storage full or blocked: the log then lasts for this page load only.
    }
  }, SAVE_DELAY_MS);
}

/** Records one line. Does nothing in production builds. */
export function diag(area: string, message: string, data?: Record<string, DiagValue>): void {
  if (!DEBUG_TOOLS) return;
  entries.push(data ? { at: Date.now(), area, message, data } : { at: Date.now(), area, message });
  if (entries.length > DIAG_LIMIT) entries = entries.slice(-DIAG_LIMIT);
  save();
  for (const listener of listeners) listener();
}

/** A short, secret-free description of an error. */
export function errorText(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`.slice(0, 300);
  return String(error).slice(0, 300);
}

export function diagEntries(): readonly DiagEntry[] {
  return entries;
}

export function clearDiag(): void {
  entries = [];
  save();
  for (const listener of listeners) listener();
}

export function onDiag(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** One line per entry, with the time since the first entry shown, for pasting into a chat. */
export function formatDiag(list: readonly DiagEntry[]): string {
  return list
    .map((e) => {
      const time = new Date(e.at).toISOString().slice(11, 23);
      const data = e.data
        ? ' ' + Object.entries(e.data).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${Array.isArray(v) ? `[${v.join(',')}]` : String(v)}`).join(' ')
        : '';
      return `${time} [${e.area}] ${e.message}${data}`;
    })
    .join('\n');
}

let captureInstalled = false;

/** Records uncaught errors and rejected promises. Dev builds only; installed once. */
export function installDiagCapture(win: Window = window): void {
  if (!DEBUG_TOOLS || captureInstalled) return;
  captureInstalled = true;
  win.addEventListener('error', (event) => diag('error', 'uncaught', { error: errorText(event.error ?? event.message) }));
  win.addEventListener('unhandledrejection', (event) => diag('error', 'unhandled rejection', { error: errorText(event.reason) }));
  win.addEventListener('online', () => diag('net', 'online'));
  win.addEventListener('offline', () => diag('net', 'offline'));
  win.document?.addEventListener('visibilitychange', () => diag('page', win.document.visibilityState));
  diag('page', 'loaded', { ua: navigator.userAgent.slice(0, 160), online: navigator.onLine });
}

import { DEBUG_TOOLS } from './debug-flag';

/**
 * A small diagnostics log for Dev builds, shown on the debug screen and copied as text by the tester.
 * Besides sync and auth steps it records every console error and warning, failed network requests, taps on buttons
 * and links, page changes and toasts, so any flow can be traced. It never records tokens, request headers or query
 * strings. It survives a reload (localStorage), because the problems it is meant to explain often need one.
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

/** A short text for one console argument. */
export function argText(arg: unknown): string {
  if (arg instanceof Error) return errorText(arg);
  if (typeof arg === 'string') return arg.slice(0, 300);
  if (arg === null || typeof arg !== 'object') return String(arg);
  try {
    return JSON.stringify(arg).slice(0, 300);
  } catch {
    return Object.prototype.toString.call(arg);
  }
}

/** A request's method, host and path, without the query string (which can carry a token). */
export function requestText(input: RequestInfo | URL, init?: RequestInit): string {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET');
  try {
    const url = new URL(raw, globalThis.location?.href);
    return `${method} ${url.host}${url.pathname}`.slice(0, 200);
  } catch {
    return `${method} ${raw.split('?')[0]}`.slice(0, 200);
  }
}

/** The label of the control a tap landed on: its test id, its accessible name, or its text. */
export function tapTarget(target: EventTarget | null): string | null {
  const el = (target as Element | null)?.closest?.('button, a, [role="button"], [role="tab"], [role="menuitem"], input, select, label');
  if (!el) return null;
  const name =
    el.getAttribute('data-testid') ??
    el.getAttribute('aria-label') ??
    el.getAttribute('title') ??
    (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  return `${el.tagName.toLowerCase()} "${name.slice(0, 60)}"`;
}

/**
 * Records uncaught errors, rejected promises, console errors and warnings, failed requests, taps and connectivity.
 * Dev builds only; installed once.
 */
export function installDiagCapture(win: Window = window): void {
  if (!DEBUG_TOOLS || captureInstalled) return;
  captureInstalled = true;
  win.addEventListener('error', (event) => diag('error', 'uncaught', { error: errorText(event.error ?? event.message) }));
  win.addEventListener('unhandledrejection', (event) => diag('error', 'unhandled rejection', { error: errorText(event.reason) }));
  win.addEventListener('online', () => diag('net', 'online'));
  win.addEventListener('offline', () => diag('net', 'offline'));
  win.document?.addEventListener('visibilitychange', () => diag('page', win.document.visibilityState));
  win.document?.addEventListener(
    'click',
    (event) => {
      const target = tapTarget(event.target);
      if (target) diag('tap', target);
    },
    { capture: true, passive: true },
  );
  captureConsole((win as Window & { console: Console }).console ?? console);
  captureFetch(win);
  diag('page', 'loaded', { ua: navigator.userAgent.slice(0, 160), online: navigator.onLine });
}

/** Copies console errors and warnings into the log; they still reach the console. */
export function captureConsole(target: Console): void {
  for (const level of ['error', 'warn'] as const) {
    const original = target[level].bind(target);
    target[level] = (...args: unknown[]) => {
      diag(`console.${level}`, args.map(argText).join(' ').slice(0, 600));
      original(...args);
    };
  }
}

/** Logs requests that fail or answer with an error status. */
export function captureFetch(win: Pick<Window, 'fetch'>): void {
  const original = win.fetch?.bind(win);
  if (!original) return;
  win.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const started = Date.now();
    try {
      const response = await original(input, init);
      if (!response.ok) diag('http', `${requestText(input, init)} → ${response.status}`, { ms: Date.now() - started });
      return response;
    } catch (error) {
      diag('http', `${requestText(input, init)} failed`, { error: errorText(error), ms: Date.now() - started });
      throw error;
    }
  };
}

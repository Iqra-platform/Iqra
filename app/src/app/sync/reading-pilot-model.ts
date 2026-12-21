import type { Annotation, Position, SyncRecord, TableName } from '../core/models';
import { getDevicePref } from '../core/device-prefs';

export interface ReadingPilotSelection {
  reader: string;
  email: string;
  bookId: string;
  startedAt: number;
}

export const readingPilotPreference = 'devReadingPilot';

export function selectedReadingPilot(email: string | undefined): ReadingPilotSelection | null {
  if (!email) return null;
  const pilot = getDevicePref<ReadingPilotSelection | null>(readingPilotPreference, null);
  return pilot?.email === email.trim().toLowerCase() && isPdfPilotBook(pilot.bookId) ? pilot : null;
}

export function isPdfPilotBook(id: string): boolean {
  return /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id);
}

export type ReadingPilotKind = 'position' | 'annotation';
type PdfPosition = Pick<Position, 'page' | 'offset' | 'zoom' | 'view'> & { format: 'pdf' };
type PdfAnnotation = Omit<Annotation, 'type' | 'id' | 'bookId' | 'deleted' | 'deviceId' | 'updatedAt' |
  'epub' | 'rect' | 'scope'> & { type: 'highlight' | 'note' };

type ReadingValue = { bookId: string; recordId: string; modifiedAt: number } & (
  { kind: ReadingPilotKind; deleted: true } |
  { kind: 'position'; deleted: false; payload: PdfPosition } |
  { kind: 'annotation'; deleted: false; payload: PdfAnnotation }
);

export type ReadingPilotOperation = ReadingValue & { opId: string };
export type ReadingPilotRecord = ReadingValue & { writerId: string };
export type ReadingPilotCursor = { value: string; kind: 'snapshot' | 'changes' };
export type PendingReadingEdit = { record: ReadingPilotOperation; dueAt: number; dispatched: boolean; rejected?: boolean };

export interface ReadingPilotState {
  scope: [string, string];
  cursor?: ReadingPilotCursor;
  seen: Record<string, string>;
  published: Record<string, true>;
  positionReset?: { updatedAt: number; deviceId: string };
  pending: PendingReadingEdit[];
  /** Durable bridge state; no new IndexedDB store or schema change is needed. */
  migration?: { cursor?: ReadingPilotCursor; imported: boolean; shards?: string[] };
}

export function gatewayOwnsReadingRecord(selection: ReadingPilotSelection | null, table: TableName, rec: SyncRecord): boolean {
  return selection !== null && rec['bookId'] === selection.bookId &&
    (table === 'positions' || (table === 'annotations' && (rec['type'] === 'highlight' || rec['type'] === 'note')));
}

export function readingValue(rec: Position | Annotation): ReadingValue | null {
  const base = { bookId: rec.bookId, recordId: rec.id, modifiedAt: rec.updatedAt };
  if ('zoom' in rec) {
    const position = { ...base, recordId: rec.bookId, kind: 'position' as const };
    return rec.deleted ? { ...position, deleted: true } : {
      ...position, deleted: false, payload: { format: 'pdf', page: rec.page, offset: rec.offset, zoom: rec.zoom, view: rec.view },
    };
  }
  if (rec.type !== 'highlight' && rec.type !== 'note') return null;
  if (rec.deleted) return { ...base, kind: 'annotation', deleted: true };
  const { type, tags, createdAt, page, text, body, color, embeddedPdf, embeddedRects, importedQuote } = rec;
  return { ...base, kind: 'annotation', deleted: false, payload: {
    type, tags, createdAt, page, text, body, color, embeddedPdf, embeddedRects, importedQuote,
  } };
}

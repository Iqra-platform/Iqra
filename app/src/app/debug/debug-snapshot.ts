import { IqraDb } from '../core/db';
import { TableName } from '../core/models';

const SNAPSHOT_TABLES: TableName[] = [
  'books', 'categories', 'upNext', 'goals', 'settings', 'annotations', 'positions', 'readMarks', 'sessions', 'readingImports', 'review',
];

export interface SnapshotContext {
  db: IqraDb;
  version: string;
  deviceId: string;
  native: boolean;
  authState: string;
  authLapsed: boolean;
  gateway?: 'connected' | 'disconnected' | 'connecting' | 'revoked' | 'none';
  syncStatus: string;
  syncError: string | null;
  lastSyncedAt: number | null;
}

/**
 * A point-in-time report of the local state: counts only (live and deleted per table, each shard's sync state),
 * the environment, and storage. No titles, notes, emails or tokens.
 */
export async function buildSnapshot(ctx: SnapshotContext): Promise<string> {
  const lines: string[] = [];
  const at = new Date().toISOString();
  lines.push(`Iqra diagnostics ${at}`);
  lines.push(`version=${ctx.version} native=${ctx.native} device=${ctx.deviceId.slice(0, 8)} online=${navigator.onLine}`);
  lines.push(`ua=${navigator.userAgent}`);
  lines.push(`viewport=${innerWidth}x${innerHeight} dpr=${devicePixelRatio} standalone=${matchMedia?.('(display-mode: standalone)').matches ?? false}`);
  lines.push(`auth=${ctx.authState} lapsed=${ctx.authLapsed}${ctx.gateway ? ` gateway=${ctx.gateway}` : ''} sync=${ctx.syncStatus} lastSynced=${ctx.lastSyncedAt ? new Date(ctx.lastSyncedAt).toISOString() : 'never'}`);
  if (ctx.syncError) lines.push(`syncError=${ctx.syncError.slice(0, 200)}`);
  lines.push(`serviceWorker=${'serviceWorker' in navigator ? (navigator.serviceWorker.controller ? 'controlling' : 'none') : 'unsupported'}`);
  try {
    const estimate = await navigator.storage?.estimate?.();
    const persisted = await navigator.storage?.persisted?.();
    if (estimate) lines.push(`storage used=${mb(estimate.usage)} quota=${mb(estimate.quota)} persisted=${persisted ?? 'unknown'}`);
  } catch (error) {
    lines.push(`storage error=${String(error)}`);
  }
  try {
    lines.push(`db open=${ctx.db.isOpen()} version=${ctx.db.verno}`);
    for (const table of SNAPSHOT_TABLES) {
      const all = (await ctx.db.table(table).toArray()) as { deleted?: boolean }[];
      const deleted = all.filter((r) => r.deleted).length;
      lines.push(`table ${table}: live=${all.length - deleted} deleted=${deleted}`);
    }
    const files = await ctx.db.bookFiles.count();
    lines.push(`bookFiles=${files} pendingUploads=${await ctx.db.pendingUploads.count()} pendingDriveDeletes=${await ctx.db.pendingDriveDeletes.count()}`);
    for (const s of await ctx.db.syncState.toArray()) {
      lines.push(`shard ${s.shard}: dirty=${!!s.dirty} remote=${s.remoteId ? 'yes' : 'no'} modified=${s.remoteModified ?? '-'}${s.error ? ` error=${s.error.slice(0, 120)}` : ''}`);
    }
  } catch (error) {
    lines.push(`db error=${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`);
  }
  return lines.join('\n');
}

function mb(bytes: number | undefined): string {
  return bytes === undefined ? '?' : `${(bytes / 1048576).toFixed(1)}MB`;
}

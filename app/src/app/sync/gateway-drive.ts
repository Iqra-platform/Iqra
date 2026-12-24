import { DEV_GATEWAY_CHECK } from '../../environments/dev-gateway';
import type { CommunicationSession } from '../communication/communication';
import { recordDevBookTransfer } from '../debug/dev-metrics.service';
import {
  DriveAuthError,
  DriveConflictError,
  DriveTimeoutError,
  DriveTransientError,
  type CasDriveAdapter,
  type DriveShardWrite,
  type DriveShardWriteResult,
  type DriveFileInfo,
} from './drive-adapter';

/** Parses a weak or strong numeric ETag (e.g. `"3"` -> `3`). */
function parseEtagRev(value: string | null): number | null {
  if (!value) return null;
  const match = /^(?:W\/)?"?([0-9]+)"?$/.exec(value.trim());
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isSafeInteger(num) && num >= 0 ? num : null;
}

async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * DriveAdapter backed by the Iqra Drive Gateway (`/v1/sync/*` and `/v1/books/*`).
 * Never holds a Google token and never calls `googleapis.com` directly.
 */
export class GatewayDrive implements CasDriveAdapter {
  readonly supportsCas = true;
  private readonly shardRevs = new Map<string, number>();
  private account: string | null = null;
  private cachedState: { revision: number; listing: DriveFileInfo[] } | null = null;

  constructor(
    private readonly session: CommunicationSession,
    private readonly downloadsEnabled: () => boolean = () => true,
    private readonly apiOrigin: string = DEV_GATEWAY_CHECK.apiOrigin,
    private readonly fetchFn: typeof fetch = (input, init) => fetch(input, init),
    private readonly onConfigVersion?: (version: string) => void,
    private readonly onPresence?: (accountId: string, peers: string | null) => void,
  ) {}

  private requireSession(): string {
    const account = this.session.accountId();
    if (account !== this.account) {
      this.account = account;
      this.clearSyncCache();
    }
    if (!account) throw new DriveAuthError(null);
    return account;
  }

  clearSyncCache(): void {
    this.cachedState = null;
    this.shardRevs.clear();
  }

  private async mapError(res: Response): Promise<never> {
    if (res.status === 401) throw new DriveAuthError(null);
    if (res.status === 429) throw new DriveTransientError('Drive Gateway rate limit reached', true);
    if (res.status === 403) {
      const json = (await res.clone().json().catch(() => null)) as { error?: string } | null;
      if (json?.error === 'feature_disabled') {
        throw new DriveTransientError('Sync or transfers are temporarily disabled');
      }
      throw new DriveAuthError(null);
    }
    if (res.status >= 500) throw new DriveTransientError('Drive Gateway is busy, try again later');
    throw new Error(`Drive Gateway request failed: ${res.status}`);
  }

  private async call(path: string, init?: RequestInit): Promise<Response> {
    const account = this.requireSession();
    try {
      const response = await this.session.request(path, init);
      if (account !== this.requireSession()) throw new DriveAuthError(null);
      const configVersion = response.headers.get('Iqra-Config-Version') || response.headers.get('X-Iqra-Config-Version');
      if (configVersion) this.onConfigVersion?.(configVersion);
      if (path.startsWith('/v1/sync/')) this.onPresence?.(account, response.headers.get('X-Iqra-Active-Peers'));
      return response;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') throw new DriveTimeoutError();
      throw error;
    }
  }

  async listAppData(): Promise<DriveFileInfo[]> {
    const account = this.requireSession();
    const cached = this.cachedState;
    const res = await this.call('/v1/sync/state', {
      method: 'GET',
      ...(cached && { headers: { 'If-None-Match': `"${cached.revision}"` } }),
    });
    if (res.status === 304 && cached) return cached.listing;
    if (!res.ok) await this.mapError(res);
    const data = (await res.json()) as { revision: number; shards: Record<string, { rev: number; size: number }> };
    if (account !== this.requireSession()) throw new DriveAuthError(null);
    const listing: DriveFileInfo[] = [];
    this.shardRevs.clear();
    for (const [name, meta] of Object.entries(data.shards ?? {})) {
      this.shardRevs.set(name, meta.rev);
      listing.push({ id: name, name, modifiedTime: String(meta.rev), size: meta.size });
    }
    this.cachedState = { revision: data.revision, listing };
    return listing;
  }

  async readText(fileId: string): Promise<string> {
    return (await this.readShard(fileId)).text;
  }

  async readShard(fileId: string): Promise<{ text: string; rev: number }> {
    const account = this.requireSession();
    const res = await this.call(`/v1/sync/shards/${encodeURIComponent(fileId)}`, { method: 'GET' });
    if (!res.ok) await this.mapError(res);
    const rev = parseEtagRev(res.headers.get('ETag'));
    if (rev === null) throw new DriveTransientError('Missing shard revision');
    const text = await res.text();
    if (account !== this.requireSession()) throw new DriveAuthError(null);
    this.shardRevs.set(fileId, rev);
    return { text, rev };
  }

  async writeAppDataJson(name: string, json: string): Promise<DriveFileInfo> {
    this.requireSession();
    return this.writeShard({ name, json, baseRev: this.shardRevs.get(name) ?? 0 });
  }

  async writeShard(write: DriveShardWrite): Promise<DriveFileInfo> {
    const account = this.requireSession();
    const { name, json, baseRev } = write;
    const res = await this.call(`/v1/sync/shards/${encodeURIComponent(name)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'If-Match': `"${baseRev}"` },
      body: json,
    });
    if (res.status === 409) {
      const conflict = (await res.json().catch(() => null)) as { rev?: number } | null;
      throw this.shardError(409, conflict?.rev);
    }
    if (!res.ok) await this.mapError(res);
    const data = (await res.json()) as { rev: number; revision: number };
    if (account !== this.requireSession()) throw new DriveAuthError(null);
    return this.written(write, data.rev);
  }

  /** Bound the complete UTF-8 JSON request, including the envelope, and preserve individual outcomes. */
  async writeBatch(writes: DriveShardWrite[]): Promise<DriveShardWriteResult[]> {
    const account = this.requireSession();
    const maxBytes = 7_500_000;
    const encoder = new TextEncoder();
    const results: DriveShardWriteResult[] = [];
    let chunk: DriveShardWrite[] = [];
    let entries: string[] = [];
    let bytes = encoder.encode('{"writes":[]}').byteLength;
    const sendChunk = async () => {
      if (!chunk.length) return;
      if (account !== this.requireSession()) throw new DriveAuthError(null);
      results.push(...await this.sendBatch(chunk, `{"writes":[${entries.join(',')}]}`));
      chunk = [];
      entries = [];
      bytes = encoder.encode('{"writes":[]}').byteLength;
    };
    for (const write of writes) {
      const entry = JSON.stringify({ name: write.name, baseRev: write.baseRev, content: JSON.parse(write.json) });
      const size = encoder.encode(entry).byteLength;
      if (chunk.length === 10 || bytes + size + (chunk.length ? 1 : 0) > maxBytes) await sendChunk();
      if (bytes + size > maxBytes) {
        if (account !== this.requireSession()) throw new DriveAuthError(null);
        // A single valid 8 MB shard may exceed the batch safety margin. Use its ordinary CAS PUT.
        try {
          results.push({ name: write.name, info: await this.writeShard(write) });
        } catch (error) {
          results.push({ name: write.name, error });
        }
        continue;
      }
      bytes += size + (chunk.length ? 1 : 0);
      chunk.push(write);
      entries.push(entry);
    }
    await sendChunk();
    return results;
  }

  private async sendBatch(writes: DriveShardWrite[], body: string): Promise<DriveShardWriteResult[]> {
    const account = this.requireSession();
    try {
      const res = await this.call('/v1/sync/batch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
      });
      if (!res.ok) await this.mapError(res);
      const data = await res.json() as { results: { name: string; status: number; rev?: number }[] };
      if (account !== this.requireSession()) throw new DriveAuthError(null);
      return writes.map((write) => {
        const result = data.results.find((entry) => entry.name === write.name);
        try {
          if (result?.status === 200) return { name: write.name, info: this.written(write, result.rev) };
          return { name: write.name, error: this.shardError(result?.status, result?.rev) };
        } catch (error) {
          return { name: write.name, error };
        }
      });
    } catch (error) {
      // A request failure may hide successful earlier writes. Keep all unacknowledged shards dirty;
      // the next state check will discover their actual revisions before retrying.
      return writes.map((write) => ({ name: write.name, error }));
    }
  }

  private written(write: DriveShardWrite, rev: number | undefined): DriveFileInfo {
    if (rev === undefined || !Number.isSafeInteger(rev) || rev <= write.baseRev) {
      throw new DriveTransientError('Missing or invalid committed shard revision');
    }
    this.shardRevs.set(write.name, rev);
    // Leave the state cache at the revision of its complete listing, rather than guessing the
    // account revision from a write which may have raced changes to unrelated shards.
    return { id: write.name, name: write.name, modifiedTime: String(rev), size: new TextEncoder().encode(write.json).byteLength };
  }

  private shardError(status?: number, rev?: number): Error {
    if (status === 409 && rev !== undefined && Number.isSafeInteger(rev) && rev >= 0) return new DriveConflictError(rev);
    if (status === 401) return new DriveAuthError(null);
    if (status === 429) return new DriveTransientError('Drive Gateway rate limit reached', true);
    if (status === 409 || status === 403 || status === undefined || status >= 500) {
      return new DriveTransientError('Drive Gateway is busy, try again later');
    }
    return new Error(`Drive Gateway shard write failed: ${status}`);
  }
  async writeAppDataBlob(name: string, blob: Blob): Promise<DriveFileInfo> {
    return this.uploadViaGateway(blob, name, 'cover');
  }

  async ensureBooksFolder(): Promise<string> {
    return 'gateway';
  }

  async uploadBook(
    blob: Blob,
    name: string,
    _folderId: string,
    _bookId: string,
    onProgress?: (fraction: number) => void,
  ): Promise<DriveFileInfo> {
    return this.uploadViaGateway(blob, name, 'book', onProgress);
  }

  private async uploadViaGateway(
    blob: Blob,
    name: string,
    kind: 'book' | 'cover',
    onProgress?: (fraction: number) => void,
  ): Promise<DriveFileInfo> {
    const sha256 = await sha256Hex(blob);
    const mimeType = blob.type || 'application/octet-stream';
    const startRes = await this.call('/v1/books/uploads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType, sizeBytes: blob.size, sha256, kind }),
    });
    if (!startRes.ok) await this.mapError(startRes);
    const { uploadUrl } = (await startRes.json()) as { uploadUrl: string };

    const putRes = await this.fetchFn(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': mimeType },
      body: blob,
    });
    if (!putRes.ok) await this.mapError(putRes);
    onProgress?.(0.95);
    const uploaded = (await putRes.json()) as { id: string; size?: string | number };

    const doneRes = await this.call(`/v1/books/uploads/${encodeURIComponent(uploaded.id)}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sizeBytes: blob.size }),
    });
    if (!doneRes.ok) await this.mapError(doneRes);
    recordDevBookTransfer('upload', blob.size, kind);
    onProgress?.(1);
    return {
      id: uploaded.id,
      name,
      modifiedTime: new Date().toISOString(),
      size: blob.size,
    };
  }

  async downloadBlob(
    fileId: string,
    onProgress?: (fraction: number) => void,
    signal?: AbortSignal,
    expectedBytes?: number,
  ): Promise<Blob> {
    if (!this.downloadsEnabled()) throw new DriveTransientError('Downloads are temporarily disabled');
    const res = await this.call(`/v1/books/files/${encodeURIComponent(fileId)}`, { method: 'GET', signal });
    if (!res.ok) await this.mapError(res);
    const total = Number(res.headers.get('Content-Length') ?? 0) || expectedBytes || 0;
    const type = res.headers.get('Content-Type') ?? 'application/octet-stream';
    if (!res.body || !onProgress) {
      const downloaded = await res.blob();
      recordDevBookTransfer('download', downloaded.size);
      return downloaded;
    }
    const reader = res.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(new Uint8Array(value));
      received += value.byteLength;
      if (total > 0) onProgress(Math.min(1, received / total));
    }
    recordDevBookTransfer('download', received);
    onProgress(1);
    return new Blob(chunks, { type });
  }

  async deleteFile(fileId: string): Promise<void> {
    const res = await this.call(`/v1/books/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
    if (res.status === 404 || res.ok) return;
    await this.mapError(res);
  }

  async storageQuota(): Promise<{ limit: number; usage: number }> {
    return { limit: 0, usage: 0 };
  }

  mediaRequest(fileId: string): { url: string; httpHeaders: Record<string, string> } {
    return { url: `${this.apiOrigin}/v1/books/files/${encodeURIComponent(fileId)}`, httpHeaders: {} };
  }
}

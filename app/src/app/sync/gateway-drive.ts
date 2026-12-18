import { DEV_GATEWAY_CHECK } from '../../environments/dev-gateway';
import type { CommunicationSession } from '../communication/communication';
import {
  DriveAuthError,
  DriveTimeoutError,
  DriveTransientError,
  type DriveAdapter,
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
export class GatewayDrive implements DriveAdapter {
  private readonly shardRevs = new Map<string, number>();

  constructor(
    private readonly session: CommunicationSession,
    private readonly downloadsEnabled: () => boolean = () => true,
    private readonly apiOrigin: string = DEV_GATEWAY_CHECK.apiOrigin,
    private readonly fetchFn: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  private requireSession(): void {
    if (!this.session.accountId()) throw new DriveAuthError(null);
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
    this.requireSession();
    try {
      return await this.session.request(path, init);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') throw new DriveTimeoutError();
      throw error;
    }
  }

  async listAppData(): Promise<DriveFileInfo[]> {
    const res = await this.call('/v1/sync/state', { method: 'GET' });
    if (!res.ok) await this.mapError(res);
    const data = (await res.json()) as { revision: number; shards: Record<string, { rev: number; size: number }> };
    const out: DriveFileInfo[] = [];
    for (const [name, meta] of Object.entries(data.shards ?? {})) {
      this.shardRevs.set(name, meta.rev);
      out.push({ id: name, name, modifiedTime: String(meta.rev), size: meta.size });
    }
    return out;
  }

  async readText(fileId: string): Promise<string> {
    const res = await this.call(`/v1/sync/shards/${encodeURIComponent(fileId)}`, { method: 'GET' });
    if (!res.ok) await this.mapError(res);
    const rev = parseEtagRev(res.headers.get('ETag'));
    if (rev !== null) this.shardRevs.set(fileId, rev);
    return res.text();
  }

  async writeAppDataJson(name: string, json: string): Promise<DriveFileInfo> {
    const expectedRev = this.shardRevs.get(name) ?? 0;
    const res = await this.call(`/v1/sync/shards/${encodeURIComponent(name)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'If-Match': `"${expectedRev}"` },
      body: json,
    });
    if (res.status === 409) {
      const conflict = (await res.json().catch(() => null)) as { rev?: number } | null;
      if (typeof conflict?.rev === 'number') this.shardRevs.set(name, conflict.rev);
      throw new DriveTransientError('Sync conflict, retrying');
    }
    if (!res.ok) await this.mapError(res);
    const data = (await res.json()) as { rev: number; revision: number };
    this.shardRevs.set(name, data.rev);
    return {
      id: name,
      name,
      modifiedTime: String(data.rev),
      size: new TextEncoder().encode(json).byteLength,
    };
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
    if (!res.body || !onProgress) return res.blob();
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

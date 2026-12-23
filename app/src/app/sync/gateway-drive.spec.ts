import { describe, expect, it, vi } from 'vitest';
import type { CommunicationSession } from '../communication/communication';
import { DriveAuthError, DriveConflictError } from './drive-adapter';
import { GatewayDrive } from './gateway-drive';

function makeSession(accountId: string | null, handler: (path: string, init?: RequestInit) => Promise<Response>) {
  const request = vi.fn(handler);
  const session: CommunicationSession = {
    accountId: () => accountId,
    request,
  };
  return { session, request };
}

describe('GatewayDrive', () => {
  it('throws DriveAuthError without calling any remote API when session is missing', async () => {
    const { session, request } = makeSession(null, async () => new Response());
    const drive = new GatewayDrive(session);
    await expect(drive.listAppData()).rejects.toBeInstanceOf(DriveAuthError);
    expect(request).not.toHaveBeenCalled();
  });

  it('reports a config version header even when a Gateway shard response is rate limited', async () => {
    const { session } = makeSession('acc', async () => Response.json({ error: 'rate_limited' }, {
      status: 429, headers: { 'Iqra-Config-Version': 'config-2' },
    }));
    const notify = vi.fn();
    const drive = new GatewayDrive(session, undefined, undefined, undefined, notify);
    await expect(drive.listAppData()).rejects.toMatchObject({ rateLimited: true });
    expect(notify).toHaveBeenCalledExactlyOnceWith('config-2');
  });
  it('reports active peers from both a full listing and a conditional 304', async () => {
    const { session, request } = makeSession('reader', async () => Response.json({ revision: 4, shards: {} }, { headers: { 'X-Iqra-Active-Peers': '0' } }));
    const notify = vi.fn();
    const drive = new GatewayDrive(session, undefined, undefined, undefined, undefined, notify);
    await drive.listAppData();
    request.mockResolvedValueOnce(new Response(null, { status: 304, headers: { 'X-Iqra-Active-Peers': '1' } }));
    await drive.listAppData();
    expect(notify.mock.calls).toEqual([['reader', '0'], ['reader', '1']]);
  });

  it('lists shards, reads with ETag, and writes with If-Match (and handles 409 conflicts)', async () => {
    const { session, request } = makeSession('acc-1', async (path, init) => {
      if (path === '/v1/sync/state') {
        return Response.json({ revision: 2, shards: { 'library.json': { rev: 2, size: 15 } } });
      }
      if (path === '/v1/sync/shards/library.json' && init?.method === 'GET') {
        return new Response('{"books":[]}', { status: 200, headers: { ETag: '"2"' } });
      }
      if (path === '/v1/sync/shards/library.json' && init?.method === 'PUT') {
        const ifMatch = new Headers(init.headers).get('If-Match');
        if (ifMatch === '"2"') {
          return Response.json({ rev: 3, revision: 3 });
        }
        return Response.json({ error: 'conflict', rev: 4 }, { status: 409 });
      }
      throw new Error('Unexpected path: ' + path);
    });

    const drive = new GatewayDrive(session);
    const listed = await drive.listAppData();
    expect(listed).toEqual([{ id: 'library.json', name: 'library.json', modifiedTime: '2', size: 15 }]);

    const text = await drive.readText('library.json');
    expect(text).toBe('{"books":[]}');

    const written = await drive.writeAppDataJson('library.json', '{"books":["a"]}');
    expect(written.modifiedTime).toBe('3');

    // Simulate stale revision returning 409
    request.mockResolvedValueOnce(Response.json({ error: 'conflict', rev: 4 }, { status: 409 }));
    await expect(drive.writeAppDataJson('library.json', '{"books":["b"]}')).rejects.toBeInstanceOf(DriveConflictError);
    request.mockResolvedValueOnce(Response.json({ error: 'shard_locked' }, { status: 409 }));
    await expect(drive.writeShard({ name: 'library.json', json: '{}', baseRev: 3 })).rejects.toMatchObject({ name: 'DriveTransientError' });
  });

  it('reuses the complete 304 listing and clears cached revisions on account changes and sign-out', async () => {
    let account: string | null = 'first';
    const request = vi.fn(async (_path: string, init?: RequestInit) => {
      const rev = new Headers(init?.headers).get('If-None-Match');
      if (rev === '"8"') return new Response(null, { status: 304 });
      return Response.json({ revision: 8, shards: { [`book-${account}.json`]: { rev: 2, size: 40 } } });
    });
    const drive = new GatewayDrive({ accountId: () => account, request });
    const first = await drive.listAppData();
    expect(await drive.listAppData()).toEqual(first);
    expect(new Headers(request.mock.calls[1][1]?.headers).get('If-None-Match')).toBe('"8"');
    account = 'second';
    expect(await drive.listAppData()).toMatchObject([{ name: 'book-second.json' }]);
    expect(new Headers(request.mock.calls[2][1]?.headers).has('If-None-Match')).toBe(false);
    account = null;
    await expect(drive.listAppData()).rejects.toBeInstanceOf(DriveAuthError);
    account = 'second';
    await drive.listAppData();
    expect(new Headers(request.mock.calls[3][1]?.headers).has('If-None-Match')).toBe(false);
    drive.clearSyncCache();
    await drive.listAppData();
    expect(new Headers(request.mock.calls[4][1]?.headers).has('If-None-Match')).toBe(false);
  });

  it('uses an explicitly merged revision for CAS and leaves the conditional listing revision intact after a write', async () => {
    const { session, request } = makeSession('acc', async (path, init) => {
      if (path === '/v1/sync/state') return Response.json({ revision: 8, shards: { 'library.json': { rev: 3, size: 7 } } });
      expect(new Headers(init?.headers).get('If-Match')).toBe('"2"');
      return Response.json({ rev: 4, revision: 9 });
    });
    const drive = new GatewayDrive(session);
    await drive.listAppData();
    await drive.writeShard({ name: 'library.json', json: '{}', baseRev: 2 });
    await drive.listAppData();
    expect(new Headers(request.mock.calls[2][1]?.headers).get('If-None-Match')).toBe('"8"');
  });

  it('returns each batch shard outcome including revision conflicts and rate limits', async () => {
    const { session, request } = makeSession('acc', async (path, init) => {
      expect(path).toBe('/v1/sync/batch');
      expect(init?.method).toBe('POST');
      expect(JSON.parse(String(init?.body))).toEqual({ writes: [
        { name: 'library.json', baseRev: 1, content: { schemaVersion: 1 } },
        { name: 'book-a.json', baseRev: 2, content: { schemaVersion: 1 } },
        { name: 'book-b.json', baseRev: 0, content: { schemaVersion: 1 } },
      ] });
      return Response.json({ revision: 10, results: [
        { name: 'library.json', status: 200, rev: 2 },
        { name: 'book-a.json', status: 409, rev: 4 },
        { name: 'book-b.json', status: 429 },
      ] });
    });
    const drive = new GatewayDrive(session);
    const json = '{"schemaVersion":1}';
    const results = await drive.writeBatch([
      { name: 'library.json', json, baseRev: 1 }, { name: 'book-a.json', json, baseRev: 2 }, { name: 'book-b.json', json, baseRev: 0 },
    ]);
    expect(results[0]).toMatchObject({ name: 'library.json', info: { modifiedTime: '2' } });
    expect(results[1]).toMatchObject({ name: 'book-a.json', error: expect.any(DriveConflictError) });
    expect(results[1]).toMatchObject({ error: { currentRev: 4 } });
    expect(results[2]).toMatchObject({ name: 'book-b.json', error: { rateLimited: true } });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('bounds batch count and encoded UTF-8 size, using PUT for an individually large shard', async () => {
    const batches: { count: number; bytes: number }[] = [];
    const { session, request } = makeSession('acc', async (path, init) => {
      if (init?.method === 'PUT') return Response.json({ rev: 1, revision: 1 });
      const body = String(init?.body);
      const { writes } = JSON.parse(body) as { writes: { name: string; baseRev: number }[] };
      batches.push({ count: writes.length, bytes: new TextEncoder().encode(body).byteLength });
      expect(path).toBe('/v1/sync/batch');
      return Response.json({ revision: 1, results: writes.map((write) => ({ name: write.name, status: 200, rev: write.baseRev + 1 })) });
    });
    const drive = new GatewayDrive(session);
    const tiny = Array.from({ length: 11 }, (_, i) => ({ name: `book-small-${i}.json`, json: '{}', baseRev: 0 }));
    const medium = JSON.stringify({ text: 'ع'.repeat(2_000_000) }); // 4 MB encoded, fits individually but not twice.
    const large = JSON.stringify({ text: 'ع'.repeat(3_800_000) });
    const results = await drive.writeBatch([...tiny, { name: 'book-medium-a.json', json: medium, baseRev: 0 },
      { name: 'book-medium-b.json', json: medium, baseRev: 0 }, { name: 'book-large.json', json: large, baseRev: 0 }]);
    expect(results).toHaveLength(14);
    expect(results.every((result) => 'info' in result)).toBe(true);
    expect(batches.map((batch) => batch.count)).toEqual([10, 2, 1]);
    expect(batches.every((batch) => batch.bytes <= 7_500_000)).toBe(true);
    expect(request).toHaveBeenCalledWith('/v1/sync/shards/book-large.json', expect.objectContaining({ method: 'PUT' }));
  });

  it('retains unacknowledged batch results on a request-level 429', async () => {
    const { session } = makeSession('acc', async () => Response.json({ error: 'rate_limited' }, { status: 429 }));
    const drive = new GatewayDrive(session);
    const results = await drive.writeBatch([{ name: 'library.json', json: '{}', baseRev: 3 }, { name: 'book-a.json', json: '{}', baseRev: 1 }]);
    expect(results).toEqual([
      { name: 'library.json', error: expect.objectContaining({ rateLimited: true }) },
      { name: 'book-a.json', error: expect.objectContaining({ rateLimited: true }) },
    ]);
  });
  it('uploads books through resumable Gateway sessions and completes them', async () => {
    const uploadPut = vi.fn<typeof fetch>(async () => Response.json({ id: 'file_123' }));
    const { session, request } = makeSession('acc-1', async (path, init) => {
      if (path === '/v1/books/uploads' && init?.method === 'POST') {
        return Response.json({ uploadUrl: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=x' });
      }
      if (path === '/v1/books/uploads/file_123/complete' && init?.method === 'POST') {
        return Response.json({ fileId: 'file_123' });
      }
      throw new Error('Unexpected path: ' + path);
    });

    const drive = new GatewayDrive(session, () => true, 'https://api.example.test', uploadPut);
    const info = await drive.uploadBook(new Blob(['hello pdf'], { type: 'application/pdf' }), 'book.pdf', 'gateway', 'b1');
    expect(info.id).toBe('file_123');
    expect(request).toHaveBeenCalledTimes(2);
    expect(uploadPut).toHaveBeenCalledTimes(1);
  });

  it('downloads and deletes book files through the Gateway only', async () => {
    const { session, request } = makeSession('acc-1', async (path, init) => {
      if (path === '/v1/books/files/file_123' && init?.method === 'GET') {
        return new Response('pdf-bytes', { status: 200, headers: { 'Content-Type': 'application/pdf', 'Content-Length': '9' } });
      }
      if (path === '/v1/books/files/file_123' && init?.method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      throw new Error('Unexpected path: ' + path);
    });

    const drive = new GatewayDrive(session, () => true, 'https://api.example.test');
    const progress: number[] = [];
    const blob = await drive.downloadBlob('file_123', (p) => progress.push(p));
    expect(await blob.text()).toBe('pdf-bytes');
    expect(progress.at(-1)).toBe(1);

    await drive.deleteFile('file_123');
    expect(request).toHaveBeenCalledTimes(2);
  });
});

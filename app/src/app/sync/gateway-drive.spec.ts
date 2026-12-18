import { describe, expect, it, vi } from 'vitest';
import type { CommunicationSession } from '../communication/communication';
import { DriveAuthError, DriveTransientError } from './drive-adapter';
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
    await expect(drive.writeAppDataJson('library.json', '{"books":["b"]}')).rejects.toBeInstanceOf(DriveTransientError);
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

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthApi, type AuthState, type Profile } from '../auth/auth.service';
import { BadgeInbox } from './badge-inbox';
import { RemoteConfig } from '../core/remote-config';
import { COMMUNICATION_SESSION, Communication, codePointCount, validSubject } from './communication';
import { ContactPage } from './contact.page';
import { NotificationsPage } from './notifications.page';
import { gatewayReaderSession } from './gateway-session';

describe('Reader communication', () => {
  const account = signal<string | null>('account-a');
  const profile = signal<Profile | null>(null);
  const authState = signal<AuthState>('signed-in');
  const request = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
  const response = (value: unknown, status = 200, headers?: HeadersInit) =>
    new Response(JSON.stringify(value), { status, headers });

  beforeEach(() => {
    account.set('account-a');
    profile.set(null);
    authState.set('signed-in');
    request.mockReset();
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: RemoteConfig, useValue: { flag: () => true } },
        { provide: AuthApi, useValue: { profile, state: authState } },
        { provide: COMMUNICATION_SESSION, useValue: { accountId: account, request } }],
    });
  });

  afterEach(() => TestBed.resetTestingModule());

  it('forwards only Iqra auth to the configured reader endpoint', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    const session = gatewayReaderSession({ apiOrigin: 'http://localhost:8080', accountId: account,
      gatewayAccessToken: () => 'iqra-session-token', installId: () => 'install', fetch: fetcher });
    await session.request('/v1/me/tickets', { method: 'POST', headers: { 'Idempotency-Key': 'stable-key' } });
    const [url, request] = fetcher.mock.calls[0];
    expect(String(url)).toBe('http://localhost:8080/v1/me/tickets?ngsw-bypass=1');
    expect(request).toMatchObject({ credentials: 'omit', redirect: 'error' });
    expect(Object.fromEntries(new Headers(request?.headers))).toMatchObject({
      authorization: 'Bearer iqra-session-token', 'x-iqra-csrf': '1',
      'iqra-install-id': 'install', 'idempotency-key': 'stable-key',
    });
    expect(() => session.request('/v1/me/../../admin')).toThrow();
    expect(() => session.request('/v1/admin/readers')).toThrow();
    expect(() => session.request('/v1/internal/ingest')).toThrow();
    await session.request('/v1/sync/state');
    await session.request('/v1/books/files/abc');
    await session.request('/v1/calendar/events');
    account.set(null);
    expect((await session.request('/v1/me/tickets')).status).toBe(401);
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it('redeems a coupon through the authenticated reader session and isolates account changes', async () => {
    const api = TestBed.inject(Communication);
    request.mockResolvedValueOnce(response({ grantId: 'fixture', status: 'pending', expiresAt: '2030-01-01T00:00:00Z' }));
    expect(await api.redeemCoupon('FIXTURE-5')).toMatchObject({ status: 'pending' });
    expect(request.mock.calls[0][0]).toBe('/v1/me/coupons/redeem');
    expect(request.mock.calls[0][1]).toMatchObject({ method: 'POST', body: JSON.stringify({ code: 'FIXTURE-5' }) });
    let reply!: (value: Response) => void;
    request.mockImplementationOnce(() => new Promise(resolve => { reply = resolve; }));
    const pending = api.redeemCoupon('FIXTURE-5');
    account.set('account-b');
    reply(response({ grantId: 'fixture', status: 'applied', expiresAt: '2030-01-01T00:00:00Z' }));
    await expect(pending).rejects.toMatchObject({ status: 401 });
  });

  it('shows both Dev features during connection but protects reader requests until verified', async () => {
    const available = signal(true);
    const connect = vi.fn().mockResolvedValue(undefined);
    account.set(null);
    TestBed.overrideProvider(COMMUNICATION_SESSION, { useValue: {
      accountId: account, request, availableToReader: available, connect,
    } });
    TestBed.overrideProvider(RemoteConfig, { useValue: { flag: () => false } });
    const api = TestBed.inject(Communication);
    expect(api.contact()).toBe(true);
    expect(api.notifications()).toBe(true);
    expect(api.connectionRequired()).toBe(true);
    await expect(api.tickets()).rejects.toMatchObject({ status: 401 });
    expect(request).not.toHaveBeenCalled();
    await api.connect();
    expect(connect).toHaveBeenCalledOnce();
    account.set('account-a');
    expect(api.connectionRequired()).toBe(false);
    available.set(false);
    account.set(null);
    expect(api.contact()).toBe(false);
    expect(api.notifications()).toBe(false);
  });

  it('normalizes the subject before counting code points, without accepting multiline input', () => {
    expect(codePointCount(' A\u0308 🌿 ')).toBe(3);
    expect(validSubject('ع'.repeat(80))).toBe(true);
    expect(validSubject('ع'.repeat(81))).toBe(false);
    expect(validSubject('a\nb')).toBe(false);
  });

  it('honors the 429 retry time and does not expose payload from a switched account', async () => {
    const api = TestBed.inject(Communication);
    request.mockResolvedValueOnce(response({}, 429, { 'Retry-After': '30' }));
    await expect(api.tickets()).rejects.toMatchObject({ status: 429, retryAt: expect.any(Date) });
    let reply!: (value: Response) => void;
    request.mockImplementationOnce(() => new Promise(resolve => { reply = resolve; }));
    const pending = api.tickets();
    account.set('account-b');
    reply(response({ items: [{ subject: 'private' }], nextCursor: null }));
    await expect(pending).rejects.toMatchObject({ status: 401 });
  });

  it('discloses diagnostics on a bug and retries the same payload and key after a lost reply', async () => {
    request.mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(response({ id: 'id', reference: 10 }, 201))
      .mockResolvedValueOnce(response({ items: [], nextCursor: null }));
    const fixture = TestBed.createComponent(ContactPage);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const write = (selector: string, value: string) => {
      const field = root.querySelector<HTMLInputElement>(selector)!;
      field.value = value;
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    root.querySelectorAll<HTMLButtonElement>('form .tabs button')[1].click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelector('.summary')!.textContent).toContain('OS version');
    write('input[aria-describedby="subject-count"]', 'ع'.repeat(81));
    expect(root.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true);
    write('input[aria-describedby="subject-count"]', 'ع'.repeat(80));
    write('textarea', 'Steps from the reader');
    expect(root.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(false);
    const submit = () => root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    submit();
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    fixture.detectChanges();
    await fixture.whenStable();
    const [path, first] = request.mock.calls[0];
    expect(path).toBe('/v1/me/tickets');
    expect(JSON.parse(String(first?.body))).toMatchObject({ kind: 'bug', diagnostics: { platform: 'web', osVersion: 'unknown' } });
    submit();
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(3));
    const [_, second] = request.mock.calls[1];
    expect(second?.body).toBe(first?.body);
    expect(new Headers(second?.headers).get('Idempotency-Key')).toBe(new Headers(first?.headers).get('Idempotency-Key'));
    fixture.detectChanges();
    expect(root.textContent).toContain('#10');
  });

  it('keeps earned badges on this device, de-duplicates them and isolates switched accounts', async () => {
    account.set(null);
    profile.set({ name: 'Fixture', email: 'a@example.test', subject: 'reader-a' });
    const inbox = TestBed.inject(BadgeInbox);
    const fixture = TestBed.createComponent(NotificationsPage);
    fixture.detectChanges();
    const first = { id: 'library:1', earnedAt: 1_800_000_000_000 };
    inbox.record('reader-a', [first, first]);
    expect(inbox.unread()).toBe(1);
    const root: HTMLElement = fixture.nativeElement;
    root.querySelectorAll<HTMLButtonElement>('.tabs button')[1].click();
    inbox.record('reader-a', [{ id: 'library:2', earnedAt: first.earnedAt + 1 }]);
    fixture.detectChanges();
    [...root.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.includes('Mark all as read'))!.click();
    expect(inbox.unread()).toBe(1);
    expect(inbox.items().find(item => item.id.endsWith(':2'))?.readAt).toBeNull();
    expect(request).not.toHaveBeenCalled();
    profile.set({ name: 'Other', email: 'b@example.test', subject: 'reader-b' });
    fixture.detectChanges();
    expect(inbox.items()).toEqual([]);
    inbox.record('reader-a', [{ id: 'library:3', earnedAt: first.earnedAt + 2 }]);
    profile.set({ name: 'Fixture', email: 'a@example.test', subject: 'reader-a' });
    fixture.detectChanges();
    expect(inbox.items()).toHaveLength(2);
    authState.set('signed-out');
    fixture.detectChanges();
    expect(inbox.items()).toEqual([]);
  });

  it('offers only All and Unread and marks through the reviewed server cutoff', async () => {
    const items = [{ id: 'notice', title: 'Support reply', body: 'Your request was updated', readAt: null,
      createdAt: new Date(Date.now() - 3_600_000).toISOString(), source: 'support' }];
    const page = { items, nextCursor: null, unreadCount: 1, cutoff: 'known-cutoff' };
    request.mockResolvedValueOnce(response(page))
      .mockResolvedValueOnce(response(page))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(response({ ...page, items: [], unreadCount: 0 }));
    const fixture = TestBed.createComponent(NotificationsPage);
    fixture.componentRef.setInput('embedded', true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('time')?.textContent).toBe('1 hour ago');
    });
    expect(root.querySelector('.back')).toBeNull();
    const close = vi.fn();
    fixture.componentInstance.dismissed.subscribe(close);
    root.querySelector<HTMLButtonElement>('button[aria-label="Close notifications"]')!.click();
    expect(close).toHaveBeenCalledOnce();
    const filters = [...root.querySelectorAll<HTMLButtonElement>('.tabs button')];
    expect(filters.map(button => button.textContent?.trim())).toEqual(['All', 'Unread']);
    expect(filters[1].getAttribute('aria-pressed')).toBe('true');
    expect(request.mock.calls[0][0]).toContain('unread=true');
    filters[0].click();
    await fixture.whenStable();
    fixture.detectChanges();
    [...root.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.includes('Mark all as read'))!.click();
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(4));
    expect(request.mock.calls[2][0]).toBe('/v1/me/notifications/read');
    expect(JSON.parse(String(request.mock.calls[2][1]?.body))).toEqual({ through: 'known-cutoff' });
  });
});

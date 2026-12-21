import type { GatewayCapabilities } from './gateway-capabilities';
import { Injectable, InjectionToken, computed, effect, inject, signal } from '@angular/core';
import { RemoteConfig } from '../core/remote-config';
import { appLanguage } from '../core/app-language';
import { BadgeInbox } from './badge-inbox';
import { getDevicePref, setDevicePref } from '../core/device-prefs';

export const supportDraftKey = 'readerSupportDraft';

export type TicketKind = 'idea' | 'bug';
export type TicketStatus = 'new' | 'in_review' | 'needs_details' | 'closed';
export type Diagnostics = {
  appVersion: string;
  platform: 'android' | 'web' | 'unknown';
  deviceClass: 'phone' | 'tablet' | 'desktop' | 'unknown';
  osVersion: string;
};

export type Ticket = { id: string; reference: number; subject: string; status: TicketStatus; revision: number };
export type TicketDetail = Ticket & {
  messages: { id: string; authorKind: 'reader' | 'staff'; body: string; createdAt: string }[];
};

export type Notice = {
  id: string;
  title: string;
  body: string;
  source: 'badge' | 'campaign' | 'support';
  target?: { kind: 'badge' | 'badges' | 'support' | 'library' | 'contact'; ticketId?: string };
  readAt: string | null;
  createdAt: string;
};

export type Slice<T> = { items: T[]; nextCursor: string | null };
export type Inbox = Slice<Notice> & { unreadCount: number; cutoff: string };

/** Deployment supplies an Iqra Gateway session. Drive OAuth tokens must never be used in this port. */
export interface CommunicationSession {
  accountId(): string | null;
  capabilities?(): GatewayCapabilities | null;
  revokedSession?(): { maxDevices: number | null } | null;
  devPilotEnabled?(): boolean;
  availableToReader?(): boolean;
  connecting?(): boolean;
  connect?(): Promise<void>;
  accessHelpUrl?: string;
  request(path: string, init?: RequestInit): Promise<Response>;
}

export const COMMUNICATION_SESSION = new InjectionToken<CommunicationSession>('Iqra Gateway reader session');

export class CommunicationHttpError extends Error {
  constructor(readonly status: number, readonly retryAt?: Date) {
    super('Reader communication request failed');
  }
}

export function normalizedText(value: string): string {
  return value.trim().normalize('NFC');
}

export function codePointCount(value: string): number {
  return Array.from(normalizedText(value)).length;
}

export function validSubject(value: string): boolean {
  return codePointCount(value) > 0 && codePointCount(value) <= 80 &&
    !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(value);
}

export function validParagraph(value: string, max: number): boolean {
  return codePointCount(value) <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(value);
}

@Injectable({ providedIn: 'root' })
export class Communication {
  private readonly session = inject(COMMUNICATION_SESSION, { optional: true });
  private readonly config = inject(RemoteConfig);
  readonly badges = inject(BadgeInbox);
  readonly account = computed(() => this.session?.accountId() ?? null);
  private readonly pilotEnabled = computed(() => this.account() !== null && this.session?.devPilotEnabled?.() === true);
  private readonly devAvailable = computed(() => this.session?.availableToReader?.() === true);
  readonly connectionRequired = computed(() => this.devAvailable() && this.account() === null);
  readonly accessHelpUrl = this.session?.accessHelpUrl;
  readonly connecting = computed(() => this.session?.connecting?.() === true);
  async connect(): Promise<void> {
    if (!this.connectionRequired()) return;
    try { await this.session?.connect?.(); }
    catch { /* Feature stays visible; the reader can retry. */ }
  }
  readonly coupons = computed(() => this.account() !== null && this.config.flag('reader.coupons.enabled'));
  readonly contact = computed(() => this.devAvailable() || (this.account() !== null &&
    (this.pilotEnabled() || this.config.flag('reader.contact.enabled'))));
  readonly notifications = computed(() => this.devAvailable() || this.pilotEnabled() ||
    ((this.account() !== null || this.badges.scope() !== null) && this.config.flag('reader.notifications.enabled')));
  readonly notificationPreferences = computed(() => this.account() !== null && this.notifications() &&
    this.config.flag('reader.notifications.preferences.enabled'));
  private readonly remoteUnread = signal(0);
  readonly unreadCount = computed(() => this.remoteUnread() + this.badges.unread());
  private counterAccount: string | null = null;
  private readAt = 0;
  private pendingAccount: string | null = null;

  constructor() {
    effect(() => {
      const account = this.account();
      if (this.counterAccount !== account) {
        this.remoteUnread.set(0);
        this.counterAccount = account;
        this.readAt = 0;
      }
      // The reader may sign out while the contact page is closed.
      const draft = getDevicePref<{ account: string } | null>(supportDraftKey, null);
      if (this.session && draft && !this.connectionRequired() && draft.account !== account) setDevicePref(supportDraftKey, null);
    });
  }

  private async request<T>(path: string, method = 'GET', body?: unknown, key?: string): Promise<T> {
    const account = this.account();
    if (!this.session || !account) throw new CommunicationHttpError(401);
    const headers = new Headers({ 'Accept-Language': appLanguage });
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    if (key) headers.set('Idempotency-Key', key);
    const response = await this.session.request('/v1/me/' + path, {
      method, headers, cache: 'no-store', body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (account !== this.account()) throw new CommunicationHttpError(401);
    if (!response.ok) {
      const retry = response.headers.get('Retry-After');
      const seconds = retry === null ? NaN : Number(retry);
      throw new CommunicationHttpError(response.status, Number.isFinite(seconds) && seconds >= 0 ?
        new Date(Date.now() + 1_000 * seconds) : undefined);
    }
    if (response.status === 204) return undefined as T;
    const data = await response.json() as T;
    if (account !== this.account()) throw new CommunicationHttpError(401);
    return data;
  }

  redeemCoupon(code: string): Promise<{ grantId: string; expiresAt: string; status: 'applied' | 'pending' | 'expired' }> {
    if (!this.coupons()) return Promise.reject(new CommunicationHttpError(404));
    return this.request('coupons/redeem', 'POST', { code });
  }

  tickets(cursor?: string): Promise<Slice<Ticket>> {
    return this.request('tickets' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
  }

  ticket(id: string): Promise<TicketDetail> {
    return this.request('tickets/' + encodeURIComponent(id));
  }

  createTicket(input: { kind: TicketKind; subject: string; body: string; steps?: string; diagnostics?: Diagnostics },
    key: string): Promise<{ id: string; reference: number }> {
    return this.request('tickets', 'POST', input, key);
  }

  respond(id: string, input: { body: string; revision: number }, key: string): Promise<void> {
    return this.request('tickets/' + encodeURIComponent(id) + '/messages', 'POST', input, key);
  }

  async inbox(unread: boolean, cursor?: string): Promise<Inbox> {
    const query = new URLSearchParams({ locale: appLanguage });
    if (unread) query.set('unread', 'true');
    if (cursor) query.set('cursor', cursor);
    const result = await this.request<Inbox>('notifications?' + query);
    this.counterAccount = this.account();
    this.readAt = Date.now();
    this.remoteUnread.set(result.unreadCount);
    return result;
  }

  async refreshUnread(): Promise<void> {
    const account = this.account();
    if (!account || !this.notifications() || this.pendingAccount === account ||
      (this.counterAccount === account && Date.now() - this.readAt < 300_000)) return;
    this.pendingAccount = account;
    try {
      await this.inbox(true);
    } catch {
      // Keep the last unread indicator during a temporary network failure.
    } finally {
      if (this.pendingAccount === account) this.pendingAccount = null;
    }
  }

  markRead(input: { ids: string[] } | { through: string }): Promise<void> {
    return this.request('notifications/read', 'POST', input);
  }

  preferences(): Promise<{ newsEnabled: boolean; revision: number }> {
    return this.request('notifications/preferences');
  }

  savePreferences(input: { newsEnabled: boolean; revision: number; locale: 'ar' | 'en' }): Promise<void> {
    return this.request('notifications/preferences', 'PUT', input);
  }
}

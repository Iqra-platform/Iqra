import { Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { AdminRequestError } from './plans';
import { CustomerPrivateDetails, type LinkedSubscription } from './customer-private-details';
import type { Language } from './settings';

type Customer = {
  accountId: string;
  joinedAt: string;
  planCode: string;
  state: string;
  accessSource?: string;
  accessExpiresAt?: string | null;
  country?: string | null;
  countryObservedOn?: string | null;
  subscriptions: LinkedSubscription[];
  hasMoreSubscriptions: boolean;
};
type State =
  | { kind: 'idle' | 'loading' | 'unavailable' | 'denied' | 'failed' }
  | { kind: 'ready'; customer: Customer };

@Component({
  selector: 'iqra-ticket-customer',
  imports: [CustomerPrivateDetails],
  templateUrl: './ticket-customer.html',
})
export class TicketCustomer {
  readonly ticketId = input.required<string>();
  readonly language = input.required<Language>();
  readonly state = signal<State>({ kind: 'idle' });
  readonly customer = computed(() => {
    const state = this.state();
    return state.kind === 'ready' ? state.customer : null;
  });
  private request?: AbortController;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request?.abort());
    effect(() => {
      const id = this.ticketId();
      this.request?.abort();
      if (id) void this.load();
    });
  }

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }

  country(code: string | null | undefined) {
    return code ? new Intl.DisplayNames([this.language()], { type: 'region' }).of(code) ?? code : this.t('Unknown', 'غير معروفة');
  }

  async load() {
    this.request?.abort();
    const controller = new AbortController();
    this.request = controller;
    const id = this.ticketId();
    this.state.set({ kind: 'loading' });
    try {
      const response = await fetch('/admin/tickets/' + encodeURIComponent(id) + '/customer', {
        credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
      });
      if (!response.ok) throw new AdminRequestError(response.status);
      const customer = await response.json() as Customer;
      if (!controller.signal.aborted && this.ticketId() === id) this.state.set({ kind: 'ready', customer });
    } catch (error) {
      if (controller.signal.aborted || this.ticketId() !== id) return;
      const status = error instanceof AdminRequestError ? error.status : undefined;
      this.state.set({ kind: status === 401 || status === 403 ? 'denied' : status === 404 ? 'unavailable' : 'failed' });
    }
  }
}

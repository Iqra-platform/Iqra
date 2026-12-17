import { Component, computed, input, signal } from '@angular/core';
import { AdminRequestError, type PlanEntry } from './plans';
import { type Language } from './settings';

type Channel = 'in_app' | 'push' | 'both';
type Age = 'all' | 'under_7_days' | 'days_7_to_29' | 'at_least_30_days';
type Destination = 'library' | 'badges' | 'support';
type Copy = { titleAr: string; bodyAr: string; titleEn: string; bodyEn: string };
type Form = Copy & { channel: Channel; planCode: string | null; accountAge: Age; destination: Destination };
type Draft = Form & { id: string; revision: number; updatedAt: string };
type Preview = {
  revision: number;
  cutoff: string;
  matchingAccounts: number;
  deliveryEstimateAvailable: boolean;
  confirmation?: string | null;
  eligibleAccounts?: number;
  withinLimit?: boolean;
};

const blankForm: Form = {
  titleAr: '', bodyAr: '', titleEn: '', bodyEn: '', channel: 'in_app', planCode: null, accountAge: 'all', destination: 'library',
};

function formFrom(draft: Draft): Form {
  const { titleAr, bodyAr, titleEn, bodyEn, channel, planCode, accountAge, destination } = draft;
  return { titleAr, bodyAr, titleEn, bodyEn, channel, planCode, accountAge, destination };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', credentials: 'same-origin', ...init });
  if (!response.ok) throw new AdminRequestError(response.status);
  return response.json() as Promise<T>;
}

@Component({ selector: 'iqra-admin-campaigns', templateUrl: './campaigns.html' })
export class AdminCampaigns {
  readonly language = input.required<Language>();
  readonly plans = input.required<PlanEntry[]>();
  readonly available = signal(false);
  readonly busy = signal(false);
  readonly drafts = signal<Draft[]>([]);
  readonly cursor = signal<string | null>(null);
  readonly selected = signal<Draft | null>(null);
  readonly form = signal<Form>(blankForm);
  readonly preview = signal<Preview | null>(null);
  readonly message = signal('');
  readonly reviewing = signal(false);
  readonly confirmAll = signal(false);
  readonly previewLanguage = signal<Language>('ar');
  readonly isBroadcast = computed(() => this.form().planCode === null && this.form().accountAge === 'all');
  readonly canSend = computed(() => {
    const preview = this.preview();
    return this.form().channel === 'in_app' && !!preview?.confirmation && preview.withinLimit === true &&
      (preview.eligibleAccounts ?? 0) > 0 && !this.dirty() && !this.conflict();
  });
  readonly conflict = signal(false);
  readonly dirty = computed(() => JSON.stringify(this.form()) !== JSON.stringify(this.selected() ? formFrom(this.selected()!) : blankForm));
  readonly valid = computed(() => {
    const { titleAr, titleEn, bodyAr, bodyEn } = this.form();
    return [titleAr, titleEn].every(title => this.length(title) >= 1 && this.length(title) <= 60 && !/[\r\n]/.test(title))
      && [bodyAr, bodyEn].every(body => this.length(body) >= 1 && this.length(body) <= 240);
  });
  private retry: { payload: string; key: string } | null = null;

  constructor() { void this.load(); }

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }
  length(text: string) { return Array.from(text.trim().normalize('NFC')).length; }

  edit(patch: Partial<Form>) {
    this.form.update(form => ({ ...form, ...patch }));
    this.resetPreview();
  }

  choose(draft: Draft | null) {
    this.selected.set(draft);
    this.form.set(draft ? formFrom(draft) : blankForm);
    this.resetPreview();
    this.conflict.set(false);
    this.retry = null;
    this.message.set('');
  }

  async load(append = false) {
    if (this.busy()) return;
    this.busy.set(true);
    const query = new URLSearchParams({ limit: '20' });
    if (append && this.cursor()) query.set('cursor', this.cursor()!);
    try {
      const page = await request<{items: Draft[]; nextCursor: string | null}>('/admin/campaigns?' + query);
      this.available.set(true);
      const known = new Set(this.drafts().map(draft => draft.id));
      this.drafts.set(append ? [...this.drafts(), ...page.items.filter(draft => !known.has(draft.id))] : page.items);
      this.cursor.set(page.nextCursor);
      this.message.set('');
    } catch (error) {
      if (error instanceof AdminRequestError && (error.status === 404 || error.status === 501)) this.available.set(false);
      this.message.set(this.t('Campaigns could not be loaded. Refresh to try again.', 'تعذّر تحميل الحملات. حدّث وحاول مرة أخرى.'));
    } finally { this.busy.set(false); }
  }

  async save() {
    if (this.busy() || !this.available() || !this.valid() || !this.dirty() || this.conflict()) return;
    const selected = this.selected();
    const form = this.form();
    const payload = JSON.stringify({
      ...form,
      titleAr: form.titleAr.trim().normalize('NFC'), bodyAr: form.bodyAr.trim().normalize('NFC'),
      titleEn: form.titleEn.trim().normalize('NFC'), bodyEn: form.bodyEn.trim().normalize('NFC'),
      ...(selected ? { revision: selected.revision } : {}),
    });
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (!selected) {
      if (this.retry?.payload !== payload) this.retry = { payload, key: crypto.randomUUID() };
      headers['Idempotency-Key'] = this.retry.key;
    }
    this.busy.set(true);
    try {
      const path = '/admin/campaigns' + (selected ? '/' + encodeURIComponent(selected.id) : '');
      const draft = await request<Draft>(path, { method: selected ? 'PUT' : 'POST', headers, body: payload });
      this.drafts.update(drafts => [draft, ...drafts.filter(item => item.id !== draft.id)]);
      this.choose(draft);
      this.message.set(this.t('Draft saved.', 'تم حفظ المسودة.'));
    } catch (error) { this.showWriteError(error); }
    finally { this.busy.set(false); }
  }

  async createPreview() {
    const selected = this.selected();
    if (!selected || this.busy() || this.dirty() || this.conflict()) return;
    this.busy.set(true);
    this.resetPreview();
    this.message.set('');
    try {
      const preview = await request<Preview>('/admin/campaigns/' + encodeURIComponent(selected.id) + '/preview', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: selected.revision }),
      });
      this.preview.set(preview);
    } catch (error) { this.showWriteError(error); }
    finally { this.busy.set(false); }
  }

  async send() {
    const draft = this.selected();
    const confirmation = this.preview();
    if (!draft || !confirmation?.confirmation || !this.reviewing() || !this.canSend() || this.busy() ||
      (this.isBroadcast() && !this.confirmAll())) return;
    this.busy.set(true);
    this.message.set('');
    try {
      const result = await request<{ deliveredAccounts: number }>('/admin/campaigns/' + encodeURIComponent(draft.id) + '/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': confirmation.confirmation },
        body: JSON.stringify({
          revision: confirmation.revision, confirmation: confirmation.confirmation,
          confirmAll: this.isBroadcast() && this.confirmAll(),
        }),
      });
      this.resetPreview();
      this.message.set(this.t('Added to ' + result.deliveredAccounts + ' reader inboxes.',
        'اتضاف الإشعار لصندوق ' + result.deliveredAccounts + ' قارئ.'));
    } catch (error) {
      if (error instanceof AdminRequestError && error.status === 409) {
        this.resetPreview();
        this.message.set(this.t('The preview expired or the campaign changed. Preview the audience again.',
          'المعاينة انتهت أو الحملة اتغيّرت. اعمل معاينة للجمهور تاني.'));
      } else {
        this.showWriteError(error);
      }
    } finally { this.busy.set(false); }
  }

  private resetPreview() {
    this.preview.set(null);
    this.reviewing.set(false);
    this.confirmAll.set(false);
  }

  private showWriteError(error: unknown) {
    const collision = error instanceof AdminRequestError && error.status === 409;
    this.conflict.set(collision);
    this.message.set(collision
      ? this.t('The draft changed. Copy pending changes, refresh and reopen the latest draft.', 'تم تعديل المسودة. انسخ تعديلاتك المعلّقة، وحدّث القائمة وافتح أحدث نسخة.')
      : this.t('The campaign request failed. Your edits are still here.', 'تعذّر إكمال طلب الحملة. تعديلاتك ما زالت موجودة.'));
  }
}

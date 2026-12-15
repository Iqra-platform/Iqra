import { Component, computed, input, signal } from '@angular/core';
import { AdminRequestError } from './plans';
import { type Language } from './settings';

type Values = { cooldownSeconds: number; perHour: number; perDay: number };
type Snapshot = Values & { revision: number };
type Field = keyof Values;
const path = '/admin/support/policy';

async function policyRequest(init?: RequestInit): Promise<Snapshot> {
  const response = await fetch(path, { cache: 'no-store', credentials: 'same-origin', ...init });
  if (!response.ok) throw new AdminRequestError(response.status);
  return response.json() as Promise<Snapshot>;
}

@Component({
  selector: 'iqra-support-policy',
  templateUrl: './support-policy.html',
})
export class AdminSupportPolicy {
  readonly language = input.required<Language>();
  readonly current = signal<Snapshot | null>(null);
  readonly draft = signal<Values | null>(null);
  readonly reason = signal('');
  readonly busy = signal(false);
  readonly unavailable = signal(false);
  readonly conflict = signal(false);
  readonly message = signal('');
  readonly fields = [
    { key: 'cooldownSeconds', en: 'Cooldown in seconds', ar: 'الفاصل بين الرسائل بالثواني', min: 10, max: 3600 },
    { key: 'perHour', en: 'Maximum per hour', ar: 'الحد الأقصى في الساعة', min: 1, max: 60 },
    { key: 'perDay', en: 'Maximum per day', ar: 'الحد الأقصى في اليوم', min: 1, max: 200 },
  ] as const;

  readonly valid = computed(() => {
    const draft = this.draft();
    return !!draft && draft.perHour <= draft.perDay && this.fields.every(field =>
      Number.isInteger(draft[field.key]) && draft[field.key] >= field.min && draft[field.key] <= field.max);
  });

  readonly changed = computed(() => {
    const current = this.current();
    const draft = this.draft();
    return !!current && !!draft && this.fields.some(({ key }) => current[key] !== draft[key]);
  });

  constructor() { void this.load(); }

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }

  edit(key: Field, value: number): void {
    const draft = this.draft();
    if (draft) this.draft.set({ ...draft, [key]: value });
  }

  async load(keepDraft = false): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const snapshot = await policyRequest();
      this.current.set(snapshot);
      if (!keepDraft) this.resetDraft(snapshot);
      this.conflict.set(false);
      this.message.set(keepDraft ? this.t('Review the latest settings below before saving again.', 'راجع أحدث الإعدادات أدناه قبل الحفظ مرة أخرى.') : '');
    } catch (error) {
      if (error instanceof AdminRequestError && [403, 404, 501].includes(error.status)) this.unavailable.set(true);
      this.message.set(this.t('Could not load the support limits.', 'تعذّر تحميل حدود الدعم.'));
    } finally {
      this.busy.set(false);
    }
  }

  async save(): Promise<void> {
    const current = this.current();
    const draft = this.draft();
    const reason = this.reason().trim();
    if (!current || !draft || !reason || !this.valid() || !this.changed() || this.busy() || this.conflict()) return;
    this.busy.set(true);
    try {
      const snapshot = await policyRequest({
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, reason, revision: current.revision }),
      });
      this.current.set(snapshot);
      this.resetDraft(snapshot);
      this.message.set(this.t('Support limits saved.', 'تم حفظ حدود الدعم.'));
    } catch (error) {
      const conflict = error instanceof AdminRequestError && error.status === 409;
      this.conflict.set(conflict);
      this.message.set(conflict
        ? this.t('Another edit changed these limits. Load the latest values to review your draft.', 'تغيّرت الحدود. حمّل أحدث القيم لمراجعة مسودتك.')
        : this.t('Could not save the limits. Your draft is still available.', 'تعذّر حفظ الحدود. مسودتك ما زالت موجودة.'));
    } finally {
      this.busy.set(false);
    }
  }

  private resetDraft({ cooldownSeconds, perHour, perDay }: Snapshot) {
    this.draft.set({ cooldownSeconds, perHour, perDay });
    this.reason.set('');
  }
}

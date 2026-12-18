import { Component, computed, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { AdminCampaigns } from './campaigns';
import { AdminSupport } from './support';
import { AdminReports, type ReportPage } from './reports';
import { AdminPagination } from './pagination';
import { AdminRequestError, getPlans, legacyPlans, mutatePlan, savePlanLimits, validPlanCode, validPlanName,
  type PlanCatalog, type PlanEntry, type PlanOperation } from './plans';
import { current, definitions, getCheckpoint, getSettings, helpFor, labelFor, parseValue, readWithRetry, saveSettings, sections, unitFor,
  type Change, type CheckpointStatus, type Language, type Settings } from './settings';

type PlanEdit = {
  kind: PlanOperation['kind'];
  code: string;
  nameAr: string;
  nameEn: string;
  templateCode: string;
  active: boolean;
  reason: string;
  confirmed: boolean;
};

@Component({
  selector: 'iqra-admin-settings',
  templateUrl: './settings.html',
  imports: [AdminCampaigns, AdminSupport, AdminReports, AdminPagination],
})
class AdminSettings {
  readonly language = signal<Language>('en');
  readonly settings = signal<Settings | null>(null);
  readonly catalog = signal<PlanCatalog | null>(null);
  readonly plan = signal('free');
  readonly panel = signal<'settings' | 'plans' | 'support' | 'campaigns' | ReportPage>('overview');
  readonly settingIndex = signal(0);
  readonly settingSection = computed(() => sections[this.settingIndex()]);
  readonly navigation = [
    { panel: 'overview', en: 'Overview', ar: 'نظرة عامة', path: 'M3 3h7v9H3zM14 3h7v5h-7zM3 16h7v5H3zM14 12h7v9h-7z' },
    { panel: 'customers', en: 'Users', ar: 'المستخدمون', path: 'M15 21v-2a6 5 0 0 0-12 0v2M9 3a4 4 0 1 0 .01 0M16 4q6 4 0 7M17 15q5 1 4 6' },
    { panel: 'payments', en: 'Payments', ar: 'المدفوعات', path: 'M2 5h20v14H2zM2 10h20M6 15h4' },
    { panel: 'usage', en: 'Usage', ar: 'الاستخدام', path: 'M3 20V4m0 16h18M8 15V9m5 6V5m5 10v-3' },
    { panel: 'coupons', en: 'Coupons', ar: 'القسائم', path: 'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4zM14 6v2m0 3v2m0 3v2' },
    { panel: 'audit', en: 'Audit log', ar: 'سجل التغييرات', path: 'M3 12a9 9 0 1 0 2-6L3 9m0-6v6h6m3-2v6l4 2' },
    { panel: 'plans', en: 'Plans', ar: 'الباقات', path: 'M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4' },
    { panel: 'settings', group: 0, en: 'Drive backups', ar: 'النسخ الاحتياطي', path: 'M5 17a4 4 0 0 1 0-8 7 7 0 0 1 14 1 4 4 0 0 1 0 8H5 M12 15V8m-3 3 3-3 3 3' },
    { panel: 'settings', group: 1, en: 'Reading sync', ar: 'مزامنة القراءة', path: 'M3 11a9 9 0 0 1 16-5l2 3m0-6v6h-6M21 13a9 9 0 0 1-16 5l-2-3m0 6v-6h6' },
    { panel: 'settings', group: 2, en: 'Usage limits', ar: 'حدود الاستخدام', path: 'M3 20V4m0 16h18M8 15V9m5 6V5m5 10v-3' },
    { panel: 'settings', group: 3, en: 'Feature switches', ar: 'مفاتيح التشغيل', path: 'M4 6h9m4 0h3M4 18h3m4 0h9M15 4a2 2 0 1 0 .01 0M9 16a2 2 0 1 0 .01 0' },
    { panel: 'campaigns', en: 'Campaigns', ar: 'إرسال إشعار', path: 'M3 10 21 3l-7 18-4-7-7-4Zm7 4L21 3' },
    { panel: 'support', en: 'Support', ar: 'رسائل القرّاء', path: 'M3 5h18v14H3zM3 6l9 7 9-7' },
  ] as const;
  readonly pageInfo = computed(() => this.navigation.find(item =>
    item.panel === this.panel() && (!('group' in item) || item.group === this.settingIndex()))!);
  readonly supportOpened = signal(false);
  readonly campaignsOpened = signal(false);
  readonly reason = signal('');
  readonly edits = signal<Record<string, string>>({});
  readonly planEdit = signal<PlanEdit | null>(null);
  readonly status = signal('');
  readonly busy = signal(false);
  readonly definitions = definitions;
  readonly checkpoint = signal<CheckpointStatus | null>(null);
  readonly checkpointReason = signal('');
  readonly checkpointBusy = signal(false);
  readonly checkpointMessage = signal('');
  private checkpointRequest: { reason: string; key: string } | null = null;
  readonly plans = computed(() => this.catalog()?.plans ?? legacyPlans);
  readonly planPage = signal(1);
  readonly plansPerPage = signal(5);
  readonly currentPlanPage = computed(() => Math.min(this.planPage(), Math.max(1, Math.ceil(this.plans().length / this.plansPerPage()))));
  readonly visiblePlans = computed(() => {
    const size = this.plansPerPage();
    const start = (this.currentPlanPage() - 1) * size;
    return this.plans().slice(start, start + size);
  });
  readonly reportPage = computed(() => {
    const panel = this.panel();
    return panel === 'settings' || panel === 'plans' || panel === 'support' || panel === 'campaigns' ? null : panel;
  });
  readonly catalogWritable = computed(() => this.catalog()?.writable === true);
  readonly selected = computed(() => this.plans().find(entry => entry.code === this.plan()));
  readonly backupSummary = computed(() => {
    if (!this.settings() || !this.canEditLimits()) return null;
    const numeric = (key: string) => {
      const value = this.editsInfo().changes.find(change => change.key === key)?.value;
      return Number(value ?? current(this.settings()!, this.plan(), key));
    };
    const start = numeric('readingSync.checkpointHourUtc') * 60;
    const end = start + numeric('readingSync.jitterMinutes');
    const clock = (minutes: number) =>
      [Math.floor(minutes / 60) % 24, minutes % 60].map(value => String(value).padStart(2, '0')).join(':');
    const bytes = numeric('readingSync.checkpointMaxBytes');
    return { window: start === end ? clock(start) : clock(start) + ' – ' + clock(end),
      days: numeric('readingSync.checkpointIntervalDays'),
      mib: bytes / 1_048_576, fraction: bytes / definitions['readingSync.checkpointMaxBytes'].max! };
  });
  private retry: { signature: string; key: string } | null = null;

  readonly canEditLimits = computed(() => {
    const settings = this.settings();
    const code = this.plan();
    const writable = this.catalogWritable() || code === 'free' || code === 'subscriber';
    return writable && !!settings && Object.keys(definitions).every(key => current(settings, code, key) !== undefined);
  });

  readonly editsInfo = computed(() => {
    const changes: Change[] = [];
    const errors: Record<string, string> = {};
    const settings = this.settings();
    if (!settings) return { changes, errors };
    for (const [key, raw] of Object.entries(this.edits())) {
      try {
        const value = parseValue(key, raw, this.language());
        const before = current(settings, this.plan(), key);
        if (before !== undefined && JSON.stringify(value) !== JSON.stringify(before)) changes.push({ key, value, before });
      } catch (error) {
        errors[key] = (error as Error).message;
      }
    }
    return { changes, errors };
  });

  readonly mixedScope = computed(() => this.catalogWritable() &&
    this.editsInfo().changes.some(change => typeof change.value === 'boolean') &&
    this.editsInfo().changes.some(change => typeof change.value !== 'boolean'));

  private loaded = false;

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }
  label(key: string) { return labelFor(key, this.language()); }
  explanation(key: string) { return helpFor(key, this.language()); }
  unit(unit: string) { return unitFor(unit, this.language()); }
  planName(plan: PlanEntry) { return this.t(plan.nameEn, plan.nameAr); }
  openReportDestination(destination: string) {
    const item=this.navigation.find(entry=>destination==="usage-limits" ? entry.panel==="settings" && "group" in entry && entry.group===2 : entry.panel===destination);
    if(item) this.openPage(item);
  }

  async refreshCheckpoint() {
    if (this.checkpointBusy()) return;
    this.checkpointBusy.set(true);
    try { this.checkpoint.set(await getCheckpoint()); }
    catch {
      if (this.checkpoint()) this.checkpointMessage.set(this.t('Could not refresh the backup status.', 'تعذر تحديث حالة النسخة.'));
    } finally {
      this.checkpointBusy.set(false);
    }
  }

  async runCheckpoint(dialog: HTMLDialogElement) {
    const reason = this.checkpointReason().trim();
    if (!reason || reason.length > 500 || this.checkpointBusy()) return;
    if (this.checkpointRequest?.reason !== reason) this.checkpointRequest = { reason, key: crypto.randomUUID() };
    this.checkpointBusy.set(true);
    this.checkpointMessage.set('');
    try {
      const result = await getCheckpoint(reason, this.checkpointRequest.key);
      this.checkpoint.set(result);
      this.checkpointReason.set('');
      this.checkpointRequest = null;
      this.checkpointMessage.set(result.outcome === 'up_to_date'
        ? this.t('Drive is up to date.', 'آخر التغييرات محفوظة على Drive.')
        : this.t('Backup queued. Refresh to check the result.', 'النسخة في الانتظار. حدّث الحالة لمتابعة النتيجة.'));
      dialog.close();
    } catch {
      this.checkpointMessage.set(this.t('Could not confirm the request. Retry with the same reason.', 'تعذر تأكيد الطلب. أعد المحاولة بنفس السبب.'));
    } finally {
      this.checkpointBusy.set(false);
    }
  }

  openPage(item: typeof this.navigation[number]) {
    if ('group' in item) this.settingIndex.set(item.group);
    if (item.panel === 'support') this.supportOpened.set(true);
    if (item.panel === 'campaigns') this.campaignsOpened.set(true);
    this.panel.set(item.panel);
    if ('group' in item && item.group === 0 && !this.checkpoint()) void this.refreshCheckpoint();
    if (!this.loaded && (item.panel === 'settings' || item.panel === 'plans' || item.panel === 'campaigns')) void this.load();
  }
  toggleLanguage() {
    const saved = this.status() === this.t('Settings saved.', 'تم حفظ الإعدادات.');
    this.language.update(value => value === 'ar' ? 'en' : 'ar');
    if (saved) this.status.set(this.t('Settings saved.', 'تم حفظ الإعدادات.'));
    document.documentElement.lang = this.language();
    document.documentElement.dir = this.language() === 'ar' ? 'rtl' : 'ltr';
  }

  private async reload() {
    const [settings, catalog] = await Promise.all([readWithRetry(getSettings), readWithRetry(getPlans)]);
    this.settings.set(settings);
    this.catalog.set(catalog);
    if (!this.plans().some(entry => entry.code === this.plan())) this.plan.set('free');
  }

  async load() {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await this.reload();
      this.loaded = true;
      this.status.set('');
    } catch (error) {
      this.showError(error);
    } finally {
      this.busy.set(false);
    }
  }

  field(key: string) { return this.edits()[key] ?? String(current(this.settings()!, this.plan(), key) ?? ''); }
  hasErrors() { return Object.keys(this.editsInfo().errors).length > 0; }
  hasEdits() { return Object.keys(this.edits()).length > 0; }
  edit(key: string, value: string) {
    this.edits.update(edits => {
      const next = { ...edits };
      if (value === String(current(this.settings()!, this.plan(), key))) delete next[key];
      else next[key] = value;
      return next;
    });
  }
  selectPlan(value: string) {
    if (this.plans().some(entry => entry.code === value) && !this.hasEdits()) this.plan.set(value);
  }

  openLimits(code: string) {
    this.selectPlan(code);
    if (this.plan() === code) {
      this.settingIndex.set(0);
      this.panel.set('settings');
      if (!this.checkpoint()) void this.refreshCheckpoint();
    }
  }

  reset() { this.edits.set({}); this.reason.set(''); this.status.set(''); }

  private requestKey(signature: string) {
    if (this.retry?.signature !== signature) this.retry = { signature, key: crypto.randomUUID() };
    return this.retry.key;
  }

  private showError(error: unknown) {
    const code = error instanceof AdminRequestError ? error.status : null;
    this.status.set(code === 409
      ? this.t('The plan changed or still has references. Review the latest values before retrying.', 'تغيّرت الباقة أو ما زالت مرتبطة بحسابات أو عمليات. راجع أحدث القيم قبل المحاولة.')
      : this.t('The request failed. Your draft is still available.', 'الطلب لم يكتمل. مسودتك ما زالت موجودة.') + (code ? ' (' + code + ')' : ''));
  }

  private async afterWrite(pending: boolean) {
    this.retry = null;
    this.status.set(pending ? this.t('Publication pending. Refresh to check its status.', 'النشر قيد الانتظار. حدّث الصفحة لمراجعة الحالة.')
      : this.t('Settings saved.', 'تم حفظ الإعدادات.'));
    try { await this.reload(); }
    catch { this.status.update(message => message + ' ' + this.t('Could not refresh the current values.', 'تعذّر تحديث القيم الحالية.')); }
  }

  async save(review?: HTMLDialogElement) {
    if (review && !review.open) return;
    const { changes, errors } = this.editsInfo();
    const reason = this.reason().trim();
    if (this.busy() || !changes.length || Object.keys(errors).length || !reason || this.mixedScope()) return;
    this.busy.set(true);
    try {
      const catalog = this.catalog();
      const plan = this.plan();
      let pending = false;
      if (catalog?.writable && changes.every(change => typeof change.value !== 'boolean')) {
        const limits: Record<string, number | number[]> = {};
        for (const change of changes) if (typeof change.value !== 'boolean') limits[change.key] = change.value;
        pending = await savePlanLimits(plan, limits, catalog.revision, reason,
          this.requestKey(JSON.stringify(['limits', plan, limits, catalog.revision, reason])));
      } else {
        await saveSettings(plan, changes, reason);
      }
      this.reset();
      review?.close();
      await this.afterWrite(pending);
    } catch (error) {
      this.showError(error);
    } finally {
      this.busy.set(false);
    }
  }

  beginPlanEdit(kind: PlanEdit['kind'], plan?: PlanEntry) {
    if (!this.catalogWritable() || this.busy() || this.hasEdits()) return;
    this.planEdit.set({
      kind, code: plan?.code ?? '', nameAr: plan?.nameAr ?? '', nameEn: plan?.nameEn ?? '',
      active: !plan?.active, templateCode: this.plans().find(entry => entry.code === 'subscriber')?.code ?? 'free',
      reason: '', confirmed: false,
    });
    this.status.set('');
  }

  updatePlanEdit(values: Partial<PlanEdit>) {
    this.planEdit.update(edit => edit ? { ...edit, ...values } : null);
  }

  validEdit(edit: PlanEdit) {
    if (!edit.reason.trim()) return false;
    if (edit.kind === 'archive') return edit.confirmed;
    if (edit.kind === 'toggle') return true;
    const nameAr = edit.nameAr.trim().normalize('NFC');
    const nameEn = edit.nameEn.trim().normalize('NFC');
    return (edit.kind === 'rename' || (validPlanCode(edit.code) && !this.plans().some(plan => plan.code === edit.code))) &&
      validPlanName(nameAr) && validPlanName(nameEn) &&
      !this.plans().some(plan => plan.code !== edit.code &&
        (plan.nameAr === nameAr || plan.nameEn.toLowerCase() === nameEn.toLowerCase()));
  }

  async savePlan() {
    const edit = this.planEdit();
    const revision = this.catalog()?.revision;
    if (this.busy() || !this.catalogWritable() || !edit || revision === undefined || !this.validEdit(edit)) return;
    const { code, kind, templateCode, active } = edit;
    const nameAr = edit.nameAr.trim().normalize('NFC');
    const nameEn = edit.nameEn.trim().normalize('NFC');
    const reason = edit.reason.trim();
    let operation: PlanOperation;
    if (kind === 'create') operation = { kind, code, nameAr, nameEn, templateCode };
    else if (kind === 'rename') operation = { kind, code, nameAr, nameEn };
    else if (kind === 'toggle') operation = { kind, code, active };
    else operation = { kind, code };
    this.busy.set(true);
    try {
      const pending = await mutatePlan(operation, revision, reason, this.requestKey(JSON.stringify([operation, revision, reason])));
      this.planEdit.set(null);
      await this.afterWrite(pending);
    } catch (error) {
      this.showError(error);
    } finally {
      this.busy.set(false);
    }
  }
}

void bootstrapApplication(AdminSettings, { providers: [] });

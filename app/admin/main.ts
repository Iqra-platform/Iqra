import { Component, computed, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { AdminAudit } from './audit';
import { AdminCampaigns } from './campaigns';
import { AdminCapacity } from './capacity';
import { AdminDevUsageLab } from './dev-usage-lab';
import { AdminPagination } from './pagination';
import { AdminProtection } from './protection';
import { AdminReports, type ReportPage } from './reports';
import { AdminSupport } from './support';
import { AdminToday, type TodayDestination } from './today';
import {
  deleteCustomProfile, diffProfile, exportProfileJson, importProfileJson, loadProfiles, matchesProfile, profileKeyCount,
  saveCustomProfile, snapshotFromSettings, type SettingsProfile,
} from './profiles';
import {
  AdminRequestError, getPlans, legacyPlans, mutatePlan, savePlanLimits, validPlanCode, validPlanName,
  type PlanCatalog, type PlanEntry, type PlanOperation,
} from './plans';
import {
  advancedGroups, current, defaultValueFor, definitions, getSettings, helpFor, isModifiedFromDefault, labelFor,
  parseValue, readWithRetry, saveSettings, switchKeys, unitFor, type Change, type Language, type Settings,
} from './settings';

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

type NavPanel = 'today' | 'support' | 'customers' | 'protection' | 'growth' | 'capacity' | 'devLab' | 'settings';
type SettingsTab = 'profiles' | 'plans' | 'switches' | 'advanced' | 'team' | 'audit';

const EMERGENCY_SWITCHES = new Set(['sync.enabled', 'transfer.uploads.enabled', 'transfer.downloads.enabled']);

@Component({
  selector: 'iqra-admin-settings',
  templateUrl: './settings.html',
  imports: [
    AdminAudit,
    AdminCampaigns,
    AdminCapacity,
    AdminDevUsageLab,
    AdminPagination,
    AdminProtection,
    AdminReports,
    AdminSupport,
    AdminToday,
  ],
})
class AdminSettings {
  readonly language = signal<Language>(readStoredLanguage());
  readonly settings = signal<Settings | null>(null);
  readonly catalog = signal<PlanCatalog | null>(null);
  readonly plan = signal('free');
  readonly panel = signal<NavPanel>('today');
  readonly messageTab = signal<'inbox' | 'campaigns'>('inbox');
  readonly settingsTab = signal<SettingsTab>('profiles');
  readonly growthInitialTab = signal(0);
  readonly protectionInitialTab = signal<'accounts' | 'fit' | 'reach'>('accounts');
  readonly protectionInitialState = signal('');
  readonly protectionInitialLimitKey = signal('');

  readonly navigation = [
    { panel: 'today' as const, groupLabel: ['Daily work', 'العمل اليومي'], en: 'Today', ar: 'اليوم', path: 'M3 3h7v9H3zM14 3h7v5h-7zM3 16h7v5H3zM14 12h7v9h-7z' },
    { panel: 'support' as const, en: 'Messages', ar: 'الرسائل', path: 'M3 5h18v14H3zM3 6l9 7 9-7' },
    { panel: 'customers' as const, en: 'Readers', ar: 'القرّاء', path: 'M15 21v-2a6 6 0 0 0-12 0v2M9 3a4 4 0 1 0 .01 0M16 4q6 4 0 7M17 15q5 1 4 6' },
    { panel: 'protection' as const, en: 'Protection', ar: 'الحماية', path: 'M12 2l7 4v6c0 5-3.5 9.5-7 10-3.5-.5-7-5-7-10V6l7-4z' },
    { panel: 'growth' as const, groupLabel: ['Business', 'الأعمال'], en: 'Growth & revenue', ar: 'النمو والإيرادات', path: 'M3 20V4m0 16h18M8 15V9m5 6V5m5 10v-3' },
    { panel: 'capacity' as const, en: 'Capacity & cost', ar: 'السعة والتكلفة', path: 'M4 6h16M4 12h16M4 18h16M8 6v12' },
    { panel: 'devLab' as const, groupLabel: ['Operations', 'العمليات'], en: 'Usage lab', ar: 'معمل القياس', dev: true, path: 'M9 3h6m-5 0v6l-4.5 8.2A2 2 0 0 0 7.2 20h9.6a2 2 0 0 0 1.7-2.8L14 9V3M8.5 14h7' },
    { panel: 'settings' as const, groupLabel: ['Settings', 'الإعدادات'], en: 'Settings', ar: 'الإعدادات', path: 'M4 6h9m4 0h3M4 18h3m4 0h9M15 4a2 2 0 1 0 .01 0M9 16a2 2 0 1 0 .01 0' },
  ] as const;

  readonly pageInfo = computed(() => this.navigation.find(item => item.panel === this.panel())!);
  readonly supportOpened = signal(false);
  readonly campaignsOpened = signal(false);
  readonly devLabOpened = signal(false);

  readonly reason = signal('');
  readonly emergencyConfirm = signal('');
  readonly edits = signal<Record<string, string>>({});
  readonly planEdit = signal<PlanEdit | null>(null);
  readonly status = signal('');
  readonly busy = signal(false);
  readonly definitions = definitions;
  readonly plans = computed(() => this.catalog()?.plans ?? legacyPlans);
  readonly planPage = signal(1);
  readonly plansPerPage = signal(5);
  readonly currentPlanPage = computed(() => Math.min(this.planPage(), Math.max(1, Math.ceil(this.plans().length / this.plansPerPage()))));
  readonly visiblePlans = computed(() => {
    const size = this.plansPerPage();
    const start = (this.currentPlanPage() - 1) * size;
    return this.plans().slice(start, start + size);
  });

  readonly advancedSearch = signal('');
  readonly advancedGroupFilter = signal('');
  readonly advancedModifiedOnly = signal(false);
  readonly allAdvancedGroups = advancedGroups();
  readonly allSwitchKeys = switchKeys();

  readonly filteredAdvancedGroups = computed(() => {
    const query = this.advancedSearch().trim().toLowerCase();
    const groupFilter = this.advancedGroupFilter();
    const modifiedOnly = this.advancedModifiedOnly();
    const settings = this.settings();
    const plan = this.plan();
    return this.allAdvancedGroups
      .filter(group => !groupFilter || group.id === groupFilter)
      .map(group => ({
        ...group,
        keys: group.keys.filter(key => {
          if (modifiedOnly && settings && !isModifiedFromDefault(settings, plan, key)) return false;
          if (!query) return true;
          return key.toLowerCase().includes(query)
            || labelFor(key, 'en').toLowerCase().includes(query)
            || labelFor(key, 'ar').toLowerCase().includes(query);
        }),
      }))
      .filter(group => group.keys.length > 0);
  });

  readonly profiles = signal<SettingsProfile[]>(loadProfiles());
  readonly selectedProfileId = signal<string | null>(null);
  readonly profileReason = signal('');
  readonly profileScope = signal<'all' | string>('all');
  readonly newProfileOpen = signal(false);
  readonly newProfileNameEn = signal('');
  readonly newProfileNameAr = signal('');
  readonly newProfileDescEn = signal('');
  readonly newProfileDescAr = signal('');
  readonly profileStatus = signal('');

  readonly selectedProfile = computed(() => this.profiles().find(profile => profile.id === this.selectedProfileId()) ?? null);
  readonly activeProfileName = computed(() => {
    const settings = this.settings();
    if (!settings) return null;
    const match = this.profiles().find(profile => matchesProfile(profile, settings, this.plans()));
    return match ? this.t(match.nameEn, match.nameAr) : null;
  });
  readonly selectedProfileDiff = computed(() => {
    const profile = this.selectedProfile();
    const settings = this.settings();
    if (!profile || !settings) return null;
    return diffProfile(profile, settings, this.plans(), this.profileScope() === 'all' ? 'all' : this.profileScope());
  });
  readonly diffPlanCodes = computed(() => Object.keys(this.selectedProfileDiff()?.planLimits ?? {}));

  readonly reportPage = computed<ReportPage | null>(() => {
    const panel = this.panel();
    return panel === 'growth' || panel === 'customers' ? panel : null;
  });
  readonly catalogWritable = computed(() => this.catalog()?.writable === true);
  readonly selected = computed(() => this.plans().find(entry => entry.code === this.plan()));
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

  readonly disablingEmergencySwitch = computed(() =>
    this.editsInfo().changes.some(change =>
      EMERGENCY_SWITCHES.has(change.key) && change.before === true && change.value === false,
    ));

  readonly emergencyConfirmed = computed(() => {
    if (!this.disablingEmergencySwitch()) return true;
    const text = this.emergencyConfirm().trim().toLowerCase();
    return text === 'off' || text === 'إيقاف';
  });

  readonly roleMatrix = [
    { en: 'Today page', ar: 'صفحة اليوم', owner: '✓', support: 'Readers only', supportAr: 'قسم القرّاء فقط', viewer: 'Aggregates', viewerAr: 'أرقام مجمّعة' },
    { en: 'Reader search & Reader 360', ar: 'البحث عن قارئ وملف القارئ', owner: '✓', support: 'Masked email', supportAr: 'بريد مخفي', viewer: '—', viewerAr: '—' },
    { en: 'Reveal full email (audited)', ar: 'إظهار البريد الكامل (مُسجَّل)', owner: '✓', support: '—', supportAr: '—', viewer: '—', viewerAr: '—' },
    { en: 'Reply to support messages', ar: 'الرد على رسائل الدعم', owner: '✓', support: '✓', supportAr: '✓', viewer: '—', viewerAr: '—' },
    { en: 'Suspend / unsuspend / limit override', ar: 'إيقاف / رفع إيقاف / استثناء حد', owner: '✓', support: 'Request only', supportAr: 'طلب للاعتماد', viewer: '—', viewerAr: '—' },
    { en: 'Block account & revoke sessions', ar: 'الحظر وإنهاء الجلسات', owner: '✓', support: '—', supportAr: '—', viewer: '—', viewerAr: '—' },
    { en: 'Growth, revenue & capacity', ar: 'النمو والإيرادات والسعة والتكلفة', owner: '✓', support: '—', supportAr: '—', viewer: '✓', viewerAr: '✓' },
    { en: 'Settings, profiles, plans & coupons', ar: 'الإعدادات والملفات والباقات والقسائم', owner: '✓', support: '—', supportAr: '—', viewer: '—', viewerAr: '—' },
    { en: 'Broadcast campaigns', ar: 'إرسال إشعار جماعي', owner: '✓', support: '—', supportAr: '—', viewer: '—', viewerAr: '—' },
    { en: 'Team management & Usage lab', ar: 'إدارة الفريق ومعمل القياس', owner: '✓', support: '—', supportAr: '—', viewer: '—', viewerAr: '—' },
    { en: 'Audit log', ar: 'سجل التغييرات', owner: '✓', support: 'Own actions', supportAr: 'إجراءاته فقط', viewer: '—', viewerAr: '—' },
  ] as const;

  isEmergencySwitch(key: string) { return EMERGENCY_SWITCHES.has(key); }

  private loaded = false;

  constructor() {
    applyDocumentLanguage(this.language());
  }

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }
  label(key: string) { return labelFor(key, this.language()); }
  explanation(key: string) { return helpFor(key, this.language()); }
  unit(unit: string) { return unitFor(unit, this.language()); }
  planName(plan: PlanEntry) { return this.t(plan.nameEn, plan.nameAr); }
  profileCounts(profile: SettingsProfile) { return profileKeyCount(profile); }
  isProfileActive(profile: SettingsProfile) {
    const settings = this.settings();
    return !!settings && matchesProfile(profile, settings, this.plans());
  }
  defaultFor(key: string) { return defaultValueFor(this.plan(), key); }
  isModified(key: string) {
    const settings = this.settings();
    return !!settings && isModifiedFromDefault(settings, this.plan(), key);
  }
  resetToDefault(key: string) {
    const def = defaultValueFor(this.plan(), key);
    this.edit(key, Array.isArray(def) ? def.join(',') : String(def));
  }

  openTodayDestination(dest: TodayDestination) {
    if (dest.target === 'support') {
      this.supportOpened.set(true);
      this.messageTab.set('inbox');
      this.panel.set('support');
    } else if (dest.target === 'customers') {
      this.panel.set('customers');
    } else if (dest.target === 'protection') {
      this.protectionInitialTab.set(dest.tab === 'fit' ? 'fit' : dest.tab === 'reach' ? 'reach' : 'accounts');
      this.protectionInitialState.set(dest.state ?? '');
      this.protectionInitialLimitKey.set(dest.limitKey ?? '');
      this.panel.set('protection');
    } else if (dest.target === 'growth') {
      this.growthInitialTab.set(dest.tab === 'subscriptions' ? 3 : 0);
      this.panel.set('growth');
    } else if (dest.target === 'revenue') {
      this.growthInitialTab.set(2);
      this.panel.set('growth');
    } else if (dest.target === 'capacity') {
      this.panel.set('capacity');
    } else if (dest.target === 'settings-profiles') {
      this.openSettingsTab('profiles');
    } else if (dest.target === 'settings-audit') {
      this.openSettingsTab('audit');
    }
  }

  openReportDestination(destination: string) {
    if (destination === 'usage-limits') this.openSettingsTab('advanced');
    else if (destination === 'payments') { this.growthInitialTab.set(2); this.panel.set('growth'); }
    else if (destination === 'subscriptions') { this.growthInitialTab.set(3); this.panel.set('growth'); }
    else if (destination === 'usage') { this.protectionInitialTab.set('reach'); this.panel.set('protection'); }
    else if (destination === 'support') { this.supportOpened.set(true); this.messageTab.set('inbox'); this.panel.set('support'); }
    else if (destination === 'customers') this.panel.set('customers');
  }

  openSettingsTab(tab: SettingsTab) {
    this.settingsTab.set(tab);
    this.panel.set('settings');
    if (!this.loaded && tab !== 'audit') void this.load();
  }

  openMessageTab(tab: 'inbox' | 'campaigns') {
    this.messageTab.set(tab);
    if (tab === 'inbox') this.supportOpened.set(true);
    if (tab === 'campaigns') {
      this.campaignsOpened.set(true);
      if (!this.loaded) void this.load();
    }
  }

  openPage(item: typeof this.navigation[number]) {
    if (item.panel === 'support') {
      this.supportOpened.set(true);
      if (this.messageTab() === 'campaigns') {
        this.campaignsOpened.set(true);
        if (!this.loaded) void this.load();
      }
    }
    if (item.panel === 'devLab') this.devLabOpened.set(true);
    this.panel.set(item.panel);
    if (item.panel === 'settings' && !this.loaded && this.settingsTab() !== 'audit') void this.load();
  }

  toggleLanguage() {
    const saved = this.status() === this.t('Settings saved.', 'تم حفظ الإعدادات.');
    this.language.update(value => value === 'ar' ? 'en' : 'ar');
    const next = this.language();
    try { localStorage.setItem(ADMIN_LANG_KEY, next); } catch { /* ignore storage errors */ }
    if (saved) this.status.set(this.t('Settings saved.', 'تم حفظ الإعدادات.'));
    applyDocumentLanguage(next);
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
      this.settingsTab.set('advanced');
      this.panel.set('settings');
    }
  }

  reset() { this.edits.set({}); this.reason.set(''); this.emergencyConfirm.set(''); this.status.set(''); }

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
    this.status.set(pending
      ? this.t('Publication pending. Refresh to check its status.', 'النشر قيد الانتظار. حدّث الصفحة لمراجعة الحالة.')
      : this.t('Settings saved.', 'تم حفظ الإعدادات.'));
    try { await this.reload(); }
    catch { this.status.update(message => message + ' ' + this.t('Could not refresh the current values.', 'تعذّر تحديث القيم الحالية.')); }
  }

  async save(review?: HTMLDialogElement) {
    if (review && !review.open) return;
    const { changes, errors } = this.editsInfo();
    const reason = this.reason().trim();
    if (this.busy() || !changes.length || Object.keys(errors).length || !reason || this.mixedScope() || !this.emergencyConfirmed()) return;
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

  selectProfile(id: string | null) {
    this.selectedProfileId.set(id);
    this.profileReason.set('');
    this.profileStatus.set('');
  }

  createProfileFromCurrent() {
    const settings = this.settings();
    const nameEn = this.newProfileNameEn().trim();
    const nameAr = this.newProfileNameAr().trim();
    if (!settings || (!nameEn && !nameAr)) return;
    const profile = snapshotFromSettings(settings, this.plans(), {
      nameEn: nameEn || nameAr,
      nameAr: nameAr || nameEn,
      descriptionEn: this.newProfileDescEn() || 'Saved from current live settings.',
      descriptionAr: this.newProfileDescAr() || 'محفوظ من الإعدادات الحالية.',
    });
    this.profiles.set(saveCustomProfile(profile));
    this.selectedProfileId.set(profile.id);
    this.newProfileNameEn.set('');
    this.newProfileNameAr.set('');
    this.newProfileDescEn.set('');
    this.newProfileDescAr.set('');
    this.newProfileOpen.set(false);
    this.profileStatus.set(this.t('Profile saved locally in this browser.', 'تم حفظ ملف الإعدادات محليًا في هذا المتصفح.'));
  }

  duplicateProfile(profile: SettingsProfile) {
    const copy = {
      ...profile,
      id: 'custom-' + (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : String(Date.now())),
      nameEn: profile.nameEn + ' (copy)',
      nameAr: profile.nameAr + ' (نسخة)',
      builtIn: false,
      updatedAt: new Date().toISOString(),
    };
    this.profiles.set(saveCustomProfile(copy));
    this.selectedProfileId.set(copy.id);
    this.profileStatus.set(this.t('Profile duplicated locally.', 'تم نسخ ملف الإعدادات محليًا.'));
  }

  removeProfile(profile: SettingsProfile) {
    if (profile.builtIn) return;
    this.profiles.set(deleteCustomProfile(profile.id));
    if (this.selectedProfileId() === profile.id) this.selectedProfileId.set(null);
    this.profileStatus.set(this.t('Profile deleted.', 'تم حذف ملف الإعدادات.'));
  }

  updateProfileFromCurrent(profile: SettingsProfile) {
    const settings = this.settings();
    if (profile.builtIn || !settings) return;
    const refreshed = snapshotFromSettings(settings, this.plans(), {
      nameEn: profile.nameEn,
      nameAr: profile.nameAr,
      descriptionEn: profile.descriptionEn,
      descriptionAr: profile.descriptionAr,
    });
    this.profiles.set(saveCustomProfile({ ...refreshed, id: profile.id }));
    this.profileStatus.set(this.t('Profile updated from current live settings.', 'تم تحديث ملف الإعدادات من القيم الحالية.'));
  }

  exportProfile(profile: SettingsProfile) {
    try {
      const blob = new Blob([exportProfileJson(profile)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `iqra-profile-${profile.id}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      this.profileStatus.set(this.t('Could not export profile.', 'تعذّر تصدير الملف.'));
    }
  }

  async importProfile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const profile = importProfileJson(await file.text());
      this.profiles.set(saveCustomProfile(profile));
      this.selectedProfileId.set(profile.id);
      this.profileStatus.set(this.t('Profile imported locally.', 'تم استيراد ملف الإعدادات محليًا.'));
    } catch {
      this.profileStatus.set(this.t('Invalid profile JSON file.', 'ملف JSON غير صالح.'));
    } finally {
      input.value = '';
    }
  }

  async applySelectedProfile() {
    const profile = this.selectedProfile();
    const diff = this.selectedProfileDiff();
    const reason = this.profileReason().trim();
    if (!profile || !diff || !diff.totalChanges || !reason || this.busy()) return;
    this.busy.set(true);
    this.profileStatus.set('');
    try {
      let pending = false;
      const taggedReason = `[Profile: ${profile.nameEn}] ${reason}`;
      if (diff.switches.length) {
        await saveSettings('free', diff.switches, taggedReason);
      }
      const catalog = this.catalog();
      let revision = catalog?.revision ?? 0;
      for (const [planCode, changes] of Object.entries(diff.planLimits)) {
        if (catalog?.writable) {
          const limits: Record<string, number | number[]> = {};
          for (const change of changes) if (typeof change.value !== 'boolean') limits[change.key] = change.value;
          const isPending = await savePlanLimits(planCode, limits, revision, taggedReason,
            this.requestKey(JSON.stringify(['profile-limits', profile.id, planCode, limits, revision, taggedReason])));
          pending = pending || isPending;
          const refreshed = await readWithRetry(getPlans);
          if (refreshed) {
            this.catalog.set(refreshed);
            revision = refreshed.revision;
          }
        } else {
          await saveSettings(planCode, changes, taggedReason);
        }
      }
      this.profileReason.set('');
      this.selectedProfileId.set(null);
      await this.afterWrite(pending);
      this.profileStatus.set(this.t('Profile applied and recorded in the audit log.', 'تم تطبيق ملف الإعدادات وتسجيله في سجل التغييرات.'));
    } catch (error) {
      this.showError(error);
      this.profileStatus.set(this.t('Could not finish applying the profile. Review current values and retry.', 'تعذّر إكمال تطبيق الملف. راجع القيم الحالية ثم أعد المحاولة.'));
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

const ADMIN_LANG_KEY = 'iqra-admin-language';

function readStoredLanguage(): Language {
  try {
    return localStorage.getItem(ADMIN_LANG_KEY) === 'ar' ? 'ar' : 'en';
  } catch {
    return 'en';
  }
}

function applyDocumentLanguage(lang: Language) {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

bootstrapApplication(AdminSettings);

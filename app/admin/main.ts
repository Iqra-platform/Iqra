import { Component, computed, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { AdminAudit } from './audit';
import { AdminCampaigns } from './campaigns';
import { AdminCapacity } from './capacity';
import { AdminCustomers } from './customers';
import { AdminDevUsageLab } from './dev-usage-lab';
import { AdminPagination } from './pagination';
import { AdminProtection } from './protection';
import { AdminReports, type ReportPage } from './reports';
import { AdminSupport } from './support';
import { AdminSupportPolicy } from './support-policy';
import { AdminToday, type TodayCounts, type TodayDestination } from './today';
import {
  builtInProfiles, deleteCustomProfile, diffProfile, exportProfileJson, importProfileJson, loadProfiles, matchesProfile, profileKeyCount,
  saveCustomProfile, snapshotFromSettings, type SettingsProfile,
} from './profiles';
import {
  AdminRequestError, getPlans, legacyPlans, mutatePlan, savePlanLimits, validPlanCode, validPlanName,
  type PlanCatalog, type PlanEntry, type PlanOperation,
} from './plans';
import {
  advancedGroups, current, defaultValueFor, definitions, formatHumanRange, formatHumanValue, getSettings, helpFor,
  inputUnitBadge, isByteSetting, isModifiedFromDefault, labelFor, parseInputDisplay, readWithRetry, saveSettings,
  switchKeys, toInputDisplay, unitFor, type Change, type Language, type Settings, type Value,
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

type TeamMember = { email: string; role: 'owner' | 'support' | 'viewer'; lastActiveAt?: string | null };
type ScopedChange = Change & { scope: string };
type NavPanel = 'today' | 'support' | 'customers' | 'protection' | 'growth' | 'capacity' | 'devLab' | 'settings';
type SettingsTab = 'profiles' | 'plans' | 'switches' | 'advanced' | 'team' | 'audit';
type MessageTab = 'inbox' | 'campaigns' | 'policy';

const EMERGENCY_SWITCHES = new Set(['sync.enabled', 'transfer.uploads.enabled', 'transfer.downloads.enabled']);
const SWITCH_IMPACTS: Record<string, readonly [string, string]> = {
  'sync.enabled': ['Stops cloud sync for all readers until re-enabled. Local edits remain saved on device.', 'تتوقف المزامنة السحابية لجميع القرّاء حتى إعادة التفعيل، وتُحفظ التعديلات على الجهاز.'],
  'sync.live.switch': ['Disables real-time peer sync. Devices fall back to scheduled sync checks.', 'تتعطّل المزامنة اللحظية وتعود الأجهزة إلى الفحص الدوري للمزامنة.'],
  'transfer.uploads.enabled': ['Stops new book uploads to Google Drive.', 'يتوقف رفع الكتب الجديدة إلى Google Drive.'],
  'transfer.downloads.enabled': ['Prevents readers from downloading new books from Google Drive.', 'يتعذّر على القرّاء تنزيل كتب جديدة من Google Drive.'],
};

@Component({
  selector: 'iqra-admin-settings',
  templateUrl: './settings.html',
  imports: [
    AdminAudit,
    AdminCampaigns,
    AdminCapacity,
    AdminCustomers,
    AdminDevUsageLab,
    AdminPagination,
    AdminProtection,
    AdminReports,
    AdminSupport,
    AdminSupportPolicy,
    AdminToday,
  ],
})
class AdminSettings {
  readonly language = signal<Language>(readStoredLanguage());
  readonly settings = signal<Settings | null>(null);
  readonly catalog = signal<PlanCatalog | null>(null);
  readonly plan = signal('free');
  readonly extraPlan = signal('');
  readonly panel = signal<NavPanel>('today');
  readonly messageTab = signal<MessageTab>('inbox');
  readonly settingsTab = signal<SettingsTab>('profiles');
  readonly capacityInitialTab = signal<'quotas' | 'health' | 'costs'>('quotas');
  readonly capacityTabVersion = signal(0);
  readonly growthInitialTab = signal(0);
  readonly productSubTab = signal<'overview' | 'operations' | 'features' | 'countries'>('overview');
  readonly productSubTabVersion = signal(0);
  readonly protectionInitialTab = signal<'accounts' | 'limits'>('accounts');
  readonly customersInitialState = signal('');
  readonly customersInitialLimitKey = signal('');
  readonly customersInitialThreshold = signal(90);
  readonly customersFilterVersion = signal(0);
  readonly badges = signal<TodayCounts>({ attention: 0, openMessages: 0, protection: 0 });
  readonly caller = signal<{ email: string; role: 'owner' | 'support' | 'viewer' } | null>(null);
  readonly profilesSource = signal<'local' | 'server'>('local');
  readonly teamMembers = signal<TeamMember[]>([]);
  readonly teamState = signal<'idle' | 'loading' | 'live' | 'pending' | 'failed'>('idle');
  readonly inviteEmail = signal('');
  readonly inviteRole = signal<'support' | 'viewer'>('support');
  readonly teamMessage = signal('');
  readonly teamBusy = signal(false);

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
  readonly policyOpened = signal(false);
  readonly devLabOpened = signal(false);
  readonly customersOpened = signal(false);

  readonly reason = signal('');
  readonly emergencyConfirm = signal('');
  readonly edits = signal<Record<string, string>>({});
  readonly planEdit = signal<PlanEdit | null>(null);
  readonly status = signal('');
  readonly busy = signal(false);
  readonly definitions = definitions;
  readonly plans = computed(() => this.catalog()?.plans ?? legacyPlans);
  readonly customPlans = computed(() => this.plans().filter(p => p.code !== 'free' && p.code !== 'subscriber'));
  readonly visibleMatrixPlans = computed(() => {
    const base = ['free', 'subscriber'].filter(code => this.plans().some(p => p.code === code));
    const extra = this.extraPlan();
    if (extra && !base.includes(extra) && this.plans().some(p => p.code === extra)) base.push(extra);
    return base;
  });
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
    const shownPlans = this.visibleMatrixPlans();
    return this.allAdvancedGroups
      .filter(group => !groupFilter || group.id === groupFilter)
      .map(group => ({
        ...group,
        keys: group.keys.filter(key => {
          if (modifiedOnly && settings && !shownPlans.some(p => isModifiedFromDefault(settings, p, key))) return false;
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

  readonly reportPage = computed<ReportPage | null>(() => this.panel() === 'growth' ? 'growth' : null);
  readonly catalogWritable = computed(() => this.catalog()?.writable === true);
  private retry: { signature: string; key: string } | null = null;

  readonly canEditLimits = computed(() => {
    const settings = this.settings();
    return !!settings && this.plans().some(p => p.code === 'free') && this.plans().some(p => p.code === 'subscriber');
  });

  readonly editsInfo = computed(() => {
    const changes: ScopedChange[] = [];
    const errors: Record<string, string> = {};
    const settings = this.settings();
    if (!settings) return { changes, errors };
    for (const [token, raw] of Object.entries(this.edits())) {
      const sep = token.indexOf('::');
      const scope = sep > -1 ? token.slice(0, sep) : 'switch';
      const key = sep > -1 ? token.slice(sep + 2) : token;
      try {
        const value = parseInputDisplay(key, raw, this.language());
        const before = current(settings, scope === 'switch' ? 'free' : scope, key);
        if (before !== undefined && JSON.stringify(value) !== JSON.stringify(before)) {
          changes.push({ scope, key, value, before });
        }
      } catch (error) {
        errors[token] = (error as Error).message;
      }
    }
    return { changes, errors };
  });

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

  private loaded = false;

  constructor() {
    applyDocumentLanguage(this.language());
    void this.loadCaller();
  }

  async loadCaller() {
    try {
      const res = await fetch('/admin/me', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json() as { email: string; role: 'owner' | 'support' | 'viewer' };
      if (data?.role) this.caller.set(data);
    } catch { /* fallback silently when endpoint is not deployed */ }
  }

  roleLabel(role: 'owner' | 'support' | 'viewer') {
    if (role === 'owner') return this.t('Owner', 'المالك');
    if (role === 'support') return this.t('Support', 'الدعم');
    return this.t('Viewer', 'مُطّلع');
  }

  async loadTeam() {
    this.teamState.set('loading');
    this.teamMessage.set('');
    try {
      const res = await fetch('/admin/team', { credentials: 'same-origin', cache: 'no-store' });
      if (res.status === 404 || res.status === 204) {
        this.teamState.set('pending');
        return;
      }
      if (!res.ok) {
        this.teamState.set('failed');
        return;
      }
      const data = await res.json() as { items?: TeamMember[] } | TeamMember[];
      this.teamMembers.set(Array.isArray(data) ? data : (data.items ?? []));
      this.teamState.set('live');
    } catch {
      this.teamState.set('pending');
    }
  }

  async inviteMember() {
    const email = this.inviteEmail().trim().toLowerCase();
    if (!email || this.teamBusy()) return;
    this.teamBusy.set(true);
    this.teamMessage.set('');
    try {
      const res = await fetch('/admin/team', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, role: this.inviteRole() }),
      });
      if (!res.ok) {
        this.teamMessage.set(this.t('Could not invite team member.', 'تعذّرت دعوة العضو.'));
        return;
      }
      this.inviteEmail.set('');
      this.teamMessage.set(this.t('Team member invited.', 'تمت دعوة العضو.'));
      await this.loadTeam();
    } catch {
      this.teamMessage.set(this.t('Could not invite team member.', 'تعذّرت دعوة العضو.'));
    } finally {
      this.teamBusy.set(false);
    }
  }

  async changeMemberRole(member: TeamMember, role: 'support' | 'viewer') {
    if (this.teamBusy() || member.role === 'owner') return;
    this.teamBusy.set(true);
    this.teamMessage.set('');
    try {
      const res = await fetch('/admin/team/' + encodeURIComponent(member.email), {
        method: 'PATCH', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      if (!res.ok) {
        this.teamMessage.set(this.t('Could not update role.', 'تعذّر تحديث الدور.'));
        return;
      }
      this.teamMessage.set(this.t('Role updated.', 'تم تحديث الدور.'));
      await this.loadTeam();
    } finally {
      this.teamBusy.set(false);
    }
  }

  async removeMember(member: TeamMember) {
    if (this.teamBusy() || member.role === 'owner') return;
    this.teamBusy.set(true);
    this.teamMessage.set('');
    try {
      const res = await fetch('/admin/team/' + encodeURIComponent(member.email), {
        method: 'DELETE', credentials: 'same-origin', cache: 'no-store',
      });
      if (!res.ok) {
        this.teamMessage.set(this.t('Could not remove member.', 'تعذّرت إزالة العضو.'));
        return;
      }
      this.teamMessage.set(this.t('Member removed.', 'تمت إزالة العضو.'));
      await this.loadTeam();
    } finally {
      this.teamBusy.set(false);
    }
  }

  async loadServerProfiles() {
    try {
      const res = await fetch('/admin/profiles', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json() as { items?: SettingsProfile[] } | SettingsProfile[];
      const custom = (Array.isArray(data) ? data : (data.items ?? [])).map(p => ({ ...p, builtIn: false }));
      this.profiles.set([...builtInProfiles(), ...custom]);
      this.profilesSource.set('server');
    } catch {
      this.profilesSource.set('local');
    }
  }

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }
  label(key: string) { return labelFor(key, this.language()); }
  explanation(key: string) { return helpFor(key, this.language()); }
  unit(unit: string) { return unitFor(unit, this.language()); }
  planName(plan: PlanEntry) { return this.t(plan.nameEn, plan.nameAr); }
  planLabelByCode(code: string) {
    if (code === 'switch') return this.t('Global switch', 'مفتاح عام');
    const found = this.plans().find(p => p.code === code);
    return found ? this.planName(found) : code;
  }
  isEmergencySwitch(key: string) { return EMERGENCY_SWITCHES.has(key); }
  switchImpact(key: string) {
    const pair = SWITCH_IMPACTS[key];
    return pair ? this.t(pair[0], pair[1]) : this.t('Applies across all reader plans.', 'ينطبق على جميع باقات القرّاء.');
  }
  profileCounts(profile: SettingsProfile) { return profileKeyCount(profile); }
  isProfileActive(profile: SettingsProfile) {
    const settings = this.settings();
    return !!settings && matchesProfile(profile, settings, this.plans());
  }
  badgeFor(panel: NavPanel): number {
    const b = this.badges();
    if (panel === 'today') return b.attention;
    if (panel === 'support') return b.openMessages;
    if (panel === 'protection') return b.protection;
    return 0;
  }
  rangeText(key: string) { return formatHumanRange(key, this.language()); }
  unitBadge(key: string) { return inputUnitBadge(key, this.language()); }
  displayValue(key: string, value: Value | undefined) { return formatHumanValue(key, value, this.language()); }
  humanHint(scope: string, key: string): string {
    const raw = this.field(scope, key);
    if (!raw.trim()) return '';
    try {
      const parsed = parseInputDisplay(key, raw, this.language());
      const unit = definitions[key]?.unit;
      if (typeof parsed !== 'number') return '';
      if (unit === 'bytes' && parsed >= 1_000_000_000) return `= ${formatHumanValue(key, parsed, this.language())}`;
      if (unit === 'seconds' && parsed >= 60) return `= ${formatHumanValue(key, parsed, this.language())}`;
      if (unit === 'ratio' || unit === 'hours') return `= ${formatHumanValue(key, parsed, this.language())}`;
      if (parsed >= 1000 && unit !== 'bytes') return `= ${formatHumanValue(key, parsed, this.language())}`;
      return '';
    } catch { return ''; }
  }
  fieldToken(scope: string, key: string) { return `${scope}::${key}`; }
  field(scope: string, key: string) {
    const token = this.fieldToken(scope, key);
    if (token in this.edits()) return this.edits()[token];
    return toInputDisplay(key, current(this.settings()!, scope === 'switch' ? 'free' : scope, key));
  }
  fieldError(scope: string, key: string) { return this.editsInfo().errors[this.fieldToken(scope, key)]; }
  isModified(scope: string, key: string) {
    const settings = this.settings();
    return !!settings && isModifiedFromDefault(settings, scope, key);
  }
  isEdited(scope: string, key: string) { return this.fieldToken(scope, key) in this.edits(); }
  hasErrors() { return Object.keys(this.editsInfo().errors).length > 0; }
  hasEdits() { return Object.keys(this.edits()).length > 0; }
  edit(scope: string, key: string, value: string) {
    const token = this.fieldToken(scope, key);
    this.edits.update(edits => {
      const next = { ...edits };
      const origDisplay = toInputDisplay(key, current(this.settings()!, scope === 'switch' ? 'free' : scope, key));
      if (value === origDisplay) delete next[token];
      else next[token] = value;
      return next;
    });
  }
  resetKeyToDefault(scope: string, key: string) {
    this.edit(scope, key, toInputDisplay(key, defaultValueFor(scope, key)));
  }
  isBytes(key: string) { return isByteSetting(key); }

  openTodayDestination(dest: TodayDestination) {
    if (dest.target === 'support') {
      this.supportOpened.set(true);
      this.messageTab.set('inbox');
      this.panel.set('support');
    } else if (dest.target === 'customers') {
      this.customersOpened.set(true);
      if (dest.state || dest.limitKey) {
        this.customersInitialState.set(dest.state ?? '');
        this.customersInitialLimitKey.set(dest.limitKey ?? '');
        this.customersInitialThreshold.set(90);
        this.customersFilterVersion.update(v => v + 1);
      }
      this.panel.set('customers');
    } else if (dest.target === 'protection') {
      this.protectionInitialTab.set(dest.tab === 'fit' || dest.tab === 'reach' || dest.tab === 'limits' ? 'limits' : 'accounts');
      this.panel.set('protection');
    } else if (dest.target === 'growth') {
      this.growthInitialTab.set(dest.tab === 'subscriptions' ? 1 : 0);
      this.productSubTab.set('overview');
      this.productSubTabVersion.update(v => v + 1);
      this.panel.set('growth');
    } else if (dest.target === 'revenue') {
      this.growthInitialTab.set(3);
      this.panel.set('growth');
    } else if (dest.target === 'capacity') {
      this.capacityInitialTab.set(dest.tab === 'health' ? 'health' : dest.tab === 'costs' ? 'costs' : 'quotas');
      this.capacityTabVersion.update(v => v + 1);
      this.panel.set('capacity');
    } else if (dest.target === 'settings-profiles') {
      this.openSettingsTab('profiles');
    } else if (dest.target === 'settings-audit') {
      this.openSettingsTab('audit');
    }
  }

  openReportDestination(destination: string) {
    if (destination === 'usage-limits') this.openSettingsTab('advanced');
    else if (destination === 'countries') {
      this.growthInitialTab.set(0);
      this.productSubTab.set('countries');
      this.productSubTabVersion.update(v => v + 1);
      this.panel.set('growth');
    }
    else if (destination === 'payments') { this.growthInitialTab.set(3); this.panel.set('growth'); }
    else if (destination === 'subscriptions') { this.growthInitialTab.set(1); this.panel.set('growth'); }
    else if (destination === 'usage') { this.protectionInitialTab.set('limits'); this.panel.set('protection'); }
    else if (destination === 'support') { this.supportOpened.set(true); this.messageTab.set('inbox'); this.panel.set('support'); }
    else if (destination === 'customers') { this.customersOpened.set(true); this.panel.set('customers'); }
    else if (destination.startsWith('readers-state:')) {
      this.customersOpened.set(true);
      this.customersInitialState.set(destination.slice('readers-state:'.length));
      this.customersInitialLimitKey.set('');
      this.customersInitialThreshold.set(90);
      this.customersFilterVersion.update(v => v + 1);
      this.panel.set('customers');
    } else if (destination.startsWith('readers-limit:')) {
      const parts = destination.slice('readers-limit:'.length).split(':');
      this.customersOpened.set(true);
      this.customersInitialState.set('');
      this.customersInitialLimitKey.set(parts[0] ?? '');
      this.customersInitialThreshold.set(Number(parts[1] || 90));
      this.customersFilterVersion.update(v => v + 1);
      this.panel.set('customers');
    }
  }

  openSettingsTab(tab: SettingsTab) {
    this.settingsTab.set(tab);
    this.selectedProfileId.set(null);
    this.panel.set('settings');
    if (tab === 'team' && this.teamState() === 'idle') void this.loadTeam();
    if (!this.loaded && tab !== 'audit' && tab !== 'team') void this.load();
  }

  openMessageTab(tab: MessageTab) {
    this.messageTab.set(tab);
    if (tab === 'inbox') this.supportOpened.set(true);
    if (tab === 'policy') this.policyOpened.set(true);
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
      if (this.messageTab() === 'policy') this.policyOpened.set(true);
    }
    if (item.panel === 'customers') this.customersOpened.set(true);
    if (item.panel === 'devLab') this.devLabOpened.set(true);
    this.panel.set(item.panel);
    if (item.panel === 'settings' && !this.loaded && this.settingsTab() !== 'audit' && this.settingsTab() !== 'team') void this.load();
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
    if (this.extraPlan() && !this.plans().some(entry => entry.code === this.extraPlan())) this.extraPlan.set('');
    void this.loadServerProfiles();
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

  openLimits(code: string) {
    if (code !== 'free' && code !== 'subscriber') this.extraPlan.set(code);
    this.plan.set(code);
    this.settingsTab.set('advanced');
    this.panel.set('settings');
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
    if (this.busy() || !changes.length || Object.keys(errors).length || !reason || !this.emergencyConfirmed()) return;
    this.busy.set(true);
    try {
      const switchChanges = changes.filter(c => c.scope === 'switch');
      const byPlan = new Map<string, Change[]>();
      for (const c of changes) {
        if (c.scope === 'switch') continue;
        const list = byPlan.get(c.scope) ?? [];
        list.push({ key: c.key, value: c.value, before: c.before });
        byPlan.set(c.scope, list);
      }

      let pending = false;
      if (switchChanges.length) {
        await saveSettings('free', switchChanges.map(c => ({ key: c.key, value: c.value, before: c.before })), reason);
      }
      const catalog = this.catalog();
      let revision = catalog?.revision ?? 0;
      for (const [planCode, planChanges] of byPlan.entries()) {
        if (catalog?.writable) {
          const limits: Record<string, number | number[]> = {};
          for (const change of planChanges) if (typeof change.value !== 'boolean') limits[change.key] = change.value;
          const isPending = await savePlanLimits(planCode, limits, revision, reason,
            this.requestKey(JSON.stringify(['limits', planCode, limits, revision, reason])));
          pending = pending || isPending;
          const refreshed = await readWithRetry(getPlans);
          if (refreshed) {
            this.catalog.set(refreshed);
            revision = refreshed.revision;
          }
        } else {
          await saveSettings(planCode, planChanges, reason);
        }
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

  async createProfileFromCurrent() {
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
    if (this.profilesSource() === 'server') {
      try {
        const res = await fetch('/admin/profiles', {
          method: 'POST', credentials: 'same-origin', cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(profile),
        });
        if (res.ok) {
          await this.loadServerProfiles();
          this.profileStatus.set(this.t('Profile saved on server.', 'تم حفظ ملف الإعدادات على الخادم.'));
        } else {
          this.profileStatus.set(this.t('Could not save profile on server.', 'تعذّر حفظ الملف على الخادم.'));
          return;
        }
      } catch {
        this.profileStatus.set(this.t('Could not save profile on server.', 'تعذّر حفظ الملف على الخادم.'));
        return;
      }
    } else {
      this.profiles.set(saveCustomProfile(profile));
      this.profileStatus.set(this.t('Profile saved locally in this browser.', 'تم حفظ ملف الإعدادات محليًا في هذا المتصفح.'));
    }
    this.newProfileNameEn.set('');
    this.newProfileNameAr.set('');
    this.newProfileDescEn.set('');
    this.newProfileDescAr.set('');
    this.newProfileOpen.set(false);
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

  async updateProfileFromCurrent(profile: SettingsProfile) {
    const settings = this.settings();
    if (profile.builtIn || !settings) return;
    const refreshed = snapshotFromSettings(settings, this.plans(), {
      nameEn: profile.nameEn,
      nameAr: profile.nameAr,
      descriptionEn: profile.descriptionEn,
      descriptionAr: profile.descriptionAr,
    });
    const updated = { ...refreshed, id: profile.id };
    if (this.profilesSource() === 'server') {
      try {
        const res = await fetch('/admin/profiles/' + encodeURIComponent(profile.id), {
          method: 'PUT', credentials: 'same-origin', cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updated),
        });
        if (!res.ok) { this.profileStatus.set(this.t('Could not update profile on server.', 'تعذّر تحديث الملف على الخادم.')); return; }
        await this.loadServerProfiles();
      } catch { this.profileStatus.set(this.t('Could not update profile on server.', 'تعذّر تحديث الملف على الخادم.')); return; }
    } else {
      this.profiles.set(saveCustomProfile(updated));
    }
    this.profileStatus.set(this.t('Profile updated from current live settings.', 'تم تحديث ملف الإعدادات من القيم الحالية.'));
  }

  async removeProfile(profile: SettingsProfile) {
    if (profile.builtIn) return;
    if (this.profilesSource() === 'server') {
      try {
        const res = await fetch('/admin/profiles/' + encodeURIComponent(profile.id), {
          method: 'DELETE', credentials: 'same-origin', cache: 'no-store',
        });
        if (!res.ok) { this.profileStatus.set(this.t('Could not delete profile on server.', 'تعذّر حذف الملف على الخادم.')); return; }
        await this.loadServerProfiles();
      } catch { this.profileStatus.set(this.t('Could not delete profile on server.', 'تعذّر حذف الملف على الخادم.')); return; }
    } else {
      this.profiles.set(deleteCustomProfile(profile.id));
    }
    if (this.selectedProfileId() === profile.id) this.selectedProfileId.set(null);
    this.profileStatus.set(this.t('Profile deleted.', 'تم حذف ملف الإعدادات.'));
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

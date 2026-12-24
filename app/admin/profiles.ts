import { current, definitions, defaultValueFor, numericKeys, switchKeys, type Change, type Plan, type Settings } from './settings';
import type { PlanEntry } from './plans';

export type ProfileValue = number | number[];
export type SettingsProfile = {
  id: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  highlightsEn?: string[];
  highlightsAr?: string[];
  builtIn?: boolean;
  planOverrides: Record<string, Record<string, ProfileValue>>;
  switches: Record<string, boolean>;
  updatedAt: string;
};

export type ProfileDiff = {
  switches: Change[];
  planLimits: Record<string, Change[]>;
  totalChanges: number;
};

const STORAGE_KEY = 'iqra-admin-settings-profiles-v1';

function fullDefaultsFor(plan: 'free' | 'subscriber'): Record<string, ProfileValue> {
  const result: Record<string, ProfileValue> = {};
  for (const key of numericKeys()) {
    const value = defaultValueFor(plan, key);
    if (typeof value !== 'boolean') result[key] = Array.isArray(value) ? [...value] : value;
  }
  return result;
}

function allSwitches(value: boolean): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  for (const key of switchKeys()) result[key] = value;
  return result;
}

export function builtInProfiles(): SettingsProfile[] {
  const freeDefaults = fullDefaultsFor('free');
  const subscriberDefaults = fullDefaultsFor('subscriber');
  const baseSwitches = allSwitches(true);

  return [
    {
      id: 'builtin-defaults',
      nameEn: 'Catalog defaults',
      nameAr: 'القيم الافتراضية',
      descriptionEn: 'Matches the catalog defaults across all sync, transfer, session, protection, analytics, and feature-switch settings.',
      descriptionAr: 'تطابق القيم الافتراضية للكتالوج في جميع إعدادات المزامنة والنقل والجلسات والحماية والتحليلات ومفاتيح التشغيل.',
      highlightsEn: ['Live sync enabled for all plans', 'Sync checks: 30/min (Free)', 'Daily download: 300 MB (Free)'],
      highlightsAr: ['المزامنة اللحظية مفعّلة لجميع الباقات', 'فحص المزامنة: 30/دقيقة (المجانية)', 'التنزيل اليومي: 300 MB (المجانية)'],
      builtIn: true,
      planOverrides: { free: { ...freeDefaults }, subscriber: { ...subscriberDefaults } },
      switches: { ...baseSwitches },
      updatedAt: '2026-12-24T00:00:00Z',
    },
    {
      id: 'builtin-balanced',
      nameEn: 'Balanced',
      nameAr: 'متوازن',
      descriptionEn: 'Reduces free-tier sync checks, live sockets, and daily downloads slightly while preserving full subscriber allowances.',
      descriptionAr: 'يخفف فحوص المزامنة والاتصالات الحية والتنزيل اليومي للباقة المجانية مع الحفاظ الكامل على مزايا المشتركين.',
      highlightsEn: ['1 live socket (Free) · 10 (Subscriber)', 'Sync checks: 15/min (Free)', 'Daily download: 200 MB (Free)'],
      highlightsAr: ['اتصال حي واحد (المجانية) · 10 (مشترك)', 'فحص المزامنة: 15/دقيقة (المجانية)', 'التنزيل اليومي: 200 MB (المجانية)'],
      builtIn: true,
      planOverrides: {
        free: {
          ...freeDefaults,
          ...(definitions['sync.checks.perMinute'] ? { 'sync.checks.perMinute': 15 } : {}),
          ...(definitions['sync.writes.perMinute'] ? { 'sync.writes.perMinute': 6 } : {}),
          ...(definitions['sync.live.maxSocketsPerReader'] ? { 'sync.live.maxSocketsPerReader': 1 } : {}),
          ...(definitions['books.down.bytesPerDay'] ? { 'books.down.bytesPerDay': 200_000_000 } : {}),
          ...(definitions['books.down.bytesPer7Days'] ? { 'books.down.bytesPer7Days': 750_000_000 } : {}),
        },
        subscriber: { ...subscriberDefaults },
      },
      switches: { ...baseSwitches },
      updatedAt: '2026-12-24T00:00:00Z',
    },
    {
      id: 'builtin-conservative',
      nameEn: 'Conservative',
      nameAr: 'توفير',
      descriptionEn: 'Tighter free-tier sync and transfer limits and disables live sync globally to conserve quotas without blocking reading.',
      descriptionAr: 'حدود أكثر تحفظًا للباقة المجانية وإيقاف المزامنة اللحظية مؤقتًا للحفاظ على الحصص دون إيقاف القراءة.',
      highlightsEn: ['Live sync switch disabled globally', 'Sync checks: 6/min · writes: 60/day (Free)', 'Daily download: 120 MB (Free)'],
      highlightsAr: ['إيقاف المزامنة اللحظية مؤقتًا', 'فحص: 6/دقيقة · كتابة: 60/يوم (المجانية)', 'التنزيل اليومي: 120 MB (المجانية)'],
      builtIn: true,
      planOverrides: {
        free: {
          ...freeDefaults,
          ...(definitions['sync.checks.perMinute'] ? { 'sync.checks.perMinute': 6 } : {}),
          ...(definitions['sync.writes.perMinute'] ? { 'sync.writes.perMinute': 4 } : {}),
          ...(definitions['sync.writes.perDay'] ? { 'sync.writes.perDay': 60 } : {}),
          ...(definitions['sync.live.maxSocketsPerReader'] ? { 'sync.live.maxSocketsPerReader': 0 } : {}),
          ...(definitions['books.down.bytesPerDay'] ? { 'books.down.bytesPerDay': 120_000_000 } : {}),
          ...(definitions['books.down.bytesPer7Days'] ? { 'books.down.bytesPer7Days': 400_000_000 } : {}),
          ...(definitions['books.up.bytesPerDay'] ? { 'books.up.bytesPerDay': 300_000_000 } : {}),
        },
        subscriber: { ...subscriberDefaults },
      },
      switches: {
        ...baseSwitches,
        ...(definitions['sync.live.switch'] ? { 'sync.live.switch': false } : {}),
      },
      updatedAt: '2026-12-24T00:00:00Z',
    },
  ];
}

export function loadCustomProfiles(): SettingsProfile[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidProfile).map(profile => ({ ...profile, builtIn: false }));
  } catch {
    return [];
  }
}

export function loadProfiles(): SettingsProfile[] {
  return [...builtInProfiles(), ...loadCustomProfiles()];
}

export function persistCustomProfiles(profiles: SettingsProfile[]) {
  try {
    const custom = profiles.filter(profile => !profile.builtIn);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(custom));
  } catch {
    // Ignore storage quota errors in restricted browsers.
  }
}

export function saveCustomProfile(profile: SettingsProfile): SettingsProfile[] {
  const existing = loadCustomProfiles().filter(item => item.id !== profile.id);
  const next = [{ ...profile, builtIn: false, updatedAt: new Date().toISOString() }, ...existing];
  persistCustomProfiles(next);
  return [...builtInProfiles(), ...next];
}

export function deleteCustomProfile(id: string): SettingsProfile[] {
  const next = loadCustomProfiles().filter(item => item.id !== id);
  persistCustomProfiles(next);
  return [...builtInProfiles(), ...next];
}

export function snapshotFromSettings(
  settings: Settings,
  plans: readonly PlanEntry[],
  meta: { nameEn: string; nameAr: string; descriptionEn: string; descriptionAr: string },
): SettingsProfile {
  const planOverrides: Record<string, Record<string, ProfileValue>> = {};
  for (const plan of plans) {
    const values: Record<string, ProfileValue> = {};
    for (const key of numericKeys()) {
      const value = current(settings, plan.code, key);
      if (value !== undefined && typeof value !== 'boolean') {
        values[key] = Array.isArray(value) ? [...value] : value;
      }
    }
    planOverrides[plan.code] = values;
  }
  const switches: Record<string, boolean> = {};
  for (const key of switchKeys()) {
    const value = current(settings, 'free', key);
    if (typeof value === 'boolean') switches[key] = value;
  }
  return {
    id: 'custom-' + (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : String(Date.now())),
    nameEn: meta.nameEn.trim(),
    nameAr: meta.nameAr.trim(),
    descriptionEn: meta.descriptionEn.trim(),
    descriptionAr: meta.descriptionAr.trim(),
    builtIn: false,
    planOverrides,
    switches,
    updatedAt: new Date().toISOString(),
  };
}

export function diffProfile(profile: SettingsProfile, settings: Settings, plans: readonly PlanEntry[], targetPlan: Plan | 'all' = 'all'): ProfileDiff {
  const switches: Change[] = [];
  for (const key of switchKeys()) {
    if (!(key in profile.switches)) continue;
    const before = current(settings, 'free', key);
    const after = profile.switches[key];
    if (typeof before === 'boolean' && before !== after) {
      switches.push({ key, before, value: after });
    }
  }
  const planLimits: Record<string, Change[]> = {};
  let limitCount = 0;
  const planCodes = targetPlan === 'all' ? Object.keys(profile.planOverrides) : [targetPlan];
  for (const code of planCodes) {
    if (!plans.some(plan => plan.code === code)) continue;
    const overrides = profile.planOverrides[code];
    if (!overrides) continue;
    const changes: Change[] = [];
    for (const key of numericKeys()) {
      if (!(key in overrides)) continue;
      const before = current(settings, code, key);
      const after = overrides[key];
      if (before !== undefined && JSON.stringify(before) !== JSON.stringify(after)) {
        changes.push({ key, before, value: Array.isArray(after) ? [...after] : after });
      }
    }
    if (changes.length) {
      planLimits[code] = changes;
      limitCount += changes.length;
    }
  }
  return { switches, planLimits, totalChanges: switches.length + limitCount };
}

export function matchesProfile(profile: SettingsProfile, settings: Settings, plans: readonly PlanEntry[]): boolean {
  return diffProfile(profile, settings, plans, 'all').totalChanges === 0;
}

export function profileKeyCount(profile: SettingsProfile): { switches: number; limits: number; plans: number } {
  const planCodes = Object.keys(profile.planOverrides);
  const limitKeys = new Set<string>();
  for (const code of planCodes) {
    Object.keys(profile.planOverrides[code] ?? {}).forEach(key => limitKeys.add(key));
  }
  return { switches: Object.keys(profile.switches).length, limits: limitKeys.size, plans: planCodes.length };
}

export function exportProfileJson(profile: SettingsProfile): string {
  return JSON.stringify({ ...profile, builtIn: false }, null, 2);
}

export function importProfileJson(raw: string): SettingsProfile {
  const parsed = JSON.parse(raw);
  if (!isValidProfile(parsed)) throw new Error('Invalid profile JSON.');
  return {
    ...parsed,
    id: 'custom-' + (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : String(Date.now())),
    builtIn: false,
    updatedAt: new Date().toISOString(),
  };
}

function isValidProfile(value: unknown): value is SettingsProfile {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<SettingsProfile>;
  return typeof item.id === 'string' && typeof item.nameEn === 'string' && typeof item.nameAr === 'string'
    && !!item.planOverrides && typeof item.planOverrides === 'object'
    && !!item.switches && typeof item.switches === 'object';
}

import catalog from './settings-catalog.json';
import settingCopy from './settings-copy.json';
import { AdminRequestError } from './plans';

export type Language = 'en' | 'ar';
type DefaultPlan = 'free' | 'subscriber';
export type Plan = string;
export type Value = boolean | number | number[];
type Definition = { type: string; unit?: string; min?: number; max?: number; defaults: Record<DefaultPlan, Value> };
export type Settings = { switches: Record<string, boolean>; limits: Record<Plan, Record<string, Value>> };
export type Change = { key: string; value: Value; before: Value };
export const definitions: Record<string, Definition> = catalog;

export type AdvancedGroup = { id: string; titleEn: string; titleAr: string; sensitive?: boolean; keys: string[] };

export function switchKeys(): string[] {
  return Object.keys(definitions).filter(key => definitions[key].type === 'boolean');
}

export function numericKeys(): string[] {
  return Object.keys(definitions).filter(key => definitions[key].type !== 'boolean');
}

export function advancedGroups(): AdvancedGroup[] {
  const keys = numericKeys();
  const used = new Set<string>();
  const take = (predicate: (key: string) => boolean) => {
    const matched = keys.filter(key => !used.has(key) && predicate(key));
    matched.forEach(key => used.add(key));
    return matched;
  };
  const groups: AdvancedGroup[] = [
    { id: 'sync', titleEn: 'Reading sync', titleAr: 'مزامنة القراءة', keys: take(key => key.startsWith('sync.') || key.startsWith('readingSync.')) },
    { id: 'books', titleEn: 'Books, transfers and Drive', titleAr: 'الكتب والنقل وDrive', keys: take(key => key.startsWith('books.') || key.startsWith('drive.') || key.startsWith('picker.') || key.startsWith('calendar.')) },
    { id: 'sessions', titleEn: 'Sessions and devices', titleAr: 'الجلسات والأجهزة', keys: take(key => key.startsWith('session.') || key.startsWith('signup.')) },
    { id: 'protection', titleEn: 'Governor and protection ladder', titleAr: 'المنظّم وسلّم الحماية', sensitive: true, keys: take(key => key.startsWith('governor.') || key.startsWith('ladder.')) },
    { id: 'analytics', titleEn: 'Usage thresholds, overage and analytics', titleAr: 'عتبات الاستخدام والتجاوز والتحليلات', keys: take(key => key.startsWith('usage.') || key.startsWith('analytics.')) },
  ];
  const remaining = keys.filter(key => !used.has(key));
  if (remaining.length) {
    groups.push({ id: 'other', titleEn: 'Other plan features and limits', titleAr: 'مزايا وحدود الباقات الأخرى', keys: remaining });
  }
  return groups.filter(group => group.keys.length > 0);
}

export function defaultValueFor(plan: Plan, key: string): Value {
  const definition = definitions[key];
  if (definition.type === 'boolean') return definition.defaults.free;
  return plan === 'subscriber' ? definition.defaults.subscriber : definition.defaults.free;
}

export function isModifiedFromDefault(settings: Settings, plan: Plan, key: string): boolean {
  const value = current(settings, plan, key);
  return value !== undefined && JSON.stringify(value) !== JSON.stringify(defaultValueFor(plan, key));
}

export const sections = [
  { title: 'Reading sync', ar: 'مزامنة القراءة', keys: Object.keys(definitions).filter(key => key.startsWith('sync.') && definitions[key].type !== 'boolean') },
  { title: 'Usage, protection and sessions', ar: 'الاستخدام والحماية والجلسات', keys: Object.keys(definitions).filter(key => !key.startsWith('sync.') && definitions[key].type !== 'boolean') },
  { title: 'Feature switches', ar: 'مفاتيح التشغيل', keys: Object.keys(definitions).filter(key => definitions[key].type === 'boolean') },
];
const copy: Record<string, { nameAr: string; nameEn: string; helpAr: string; helpEn: string }> = settingCopy;
export const labelFor = (key: string, lang: Language) => (lang === 'ar' ? copy[key]?.nameAr : copy[key]?.nameEn) ?? key;
export const helpFor = (key: string, lang: Language) => lang === 'ar' ? copy[key]?.helpAr : copy[key]?.helpEn;

const arabicUnits: Record<string, string> = {
  writes: 'عملية كتابة', checks: 'فحص', 'Drive quota units': 'وحدات حصة Drive', bytes: 'بايت',
  seconds: 'ثوانٍ', sockets: 'اتصالات', tokens: 'رموز', calls: 'طلبات', installs: 'أجهزة', days: 'أيام',
  'accounts per 30 days': 'حسابات لكل ٣٠ يومًا', ratio: 'نسبة', events: 'أحداث',
  hours: 'ساعات', percent: 'بالمئة', months: 'أشهر', milliseconds: 'مللي ثانية',
  'UTC hour': 'ساعة بالتوقيت العالمي', minutes: 'دقائق', operations: 'عمليات',
};
export const unitFor = (unit: string, lang: Language) => lang === 'ar' ? arabicUnits[unit] ?? unit : unit;

export function current(settings: Settings, plan: Plan, key: string) {
  const definition = definitions[key];
  const defaultPlan = plan === 'free' || plan === 'subscriber' ? plan : null;
  return definition.type === 'boolean'
    ? settings.switches[key] ?? definition.defaults.free
    : settings.limits[plan]?.[key] ?? (defaultPlan ? definition.defaults[defaultPlan] : key.startsWith('sync.live.') ? definition.defaults.free : undefined);
}

export function parseValue(key: string, raw: string, lang: Language = 'en'): Value {
  const definition = definitions[key];
  if (definition.type === 'boolean') {
    if (raw === 'true' || raw === 'false') return raw === 'true';
    throw new Error(lang === 'ar' ? 'اختر مفعّل أو متوقف.' : 'Choose on or off.');
  }
  const rawValues = definition.type === 'integer[]' ? raw.split(',') : [raw];
  const values = rawValues.map(value => value.trim() ? Number(value) : NaN);
  if (values.some(value => !Number.isFinite(value) || value < definition.min! || value > definition.max!
    || (definition.type !== 'number' && !Number.isInteger(value)))) {
    const range = definition.min + ' إلى ' + definition.max + '.';
    throw new Error(lang === 'ar'
      ? (definition.type === 'integer[]' ? 'أدخل قيمًا مفصولة بفواصل من ' : 'أدخل قيمة من ') + range
      : 'Enter ' + (definition.type === 'integer[]' ? 'comma-separated values ' : 'a value ') + 'from ' + definition.min + ' to ' + definition.max + '.');
  }
  if (definition.type === 'integer[]' && values.some((value, i) => i > 0 && value <= values[i - 1])) {
    throw new Error(lang === 'ar' ? 'أدخل القيم بترتيب تصاعدي دون تكرار.' : 'Enter increasing values without duplicates.');
  }
  return definition.type === 'integer[]' ? values : values[0];
}

export function changePayload(plan: Plan, changes: readonly Change[], reason: string) {
  if (!reason.trim() || reason.trim().length > 2000 || !changes.length) throw new Error('Add a reason and at least one change.');
  const switches: Record<string, boolean> = {};
  const limits: Record<string, Value> = {};
  for (const change of changes) {
    if (typeof change.value === 'boolean') switches[change.key] = change.value;
    else limits[change.key] = change.value;
  }
  return { reason: reason.trim(), ...(Object.keys(switches).length ? { switches } : {}),
    ...(Object.keys(limits).length ? { limits: { [plan]: limits } } : {}) };
}

export async function getSettings(): Promise<Settings> {
  const reply = await fetch('/admin/switches', { cache: 'no-store', credentials: 'same-origin' });
  if (!reply.ok) throw new AdminRequestError(reply.status);
  const result = await reply.json() as Settings;
  if (!result?.switches || !result.limits?.['free'] || !result.limits?.['subscriber']) throw new Error('The server returned incomplete settings.');
  return result;
}

export async function readWithRetry<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    const temporary = error instanceof TypeError ||
      error instanceof AdminRequestError && [500, 502, 503, 504].includes(error.status);
    if (!temporary) throw error;
    await new Promise(resolve => setTimeout(resolve, 750));
    return read();
  }
}

export async function saveSettings(plan: Plan, changes: readonly Change[], reason: string) {
  const reply = await fetch('/admin/switches', { method: 'PUT', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changePayload(plan, changes, reason)) });
  if (reply.status !== 204) throw new Error('Could not save settings (' + reply.status + ').');
}

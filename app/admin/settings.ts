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

export const isByteSetting = (key: string) => definitions[key]?.unit === 'bytes';

function trimNumber(n: number, maxDecimals = 3): string {
  const fixed = n.toFixed(maxDecimals);
  return fixed.replace(/\.?0+$/, '');
}

export function formatBytesHuman(bytes: number): string {
  if (!Number.isFinite(bytes)) return String(bytes);
  const abs = Math.abs(bytes);
  if (abs >= 1_000_000_000) return `${trimNumber(bytes / 1_000_000_000, 2)} GB`;
  if (abs >= 1_000_000) return `${trimNumber(bytes / 1_000_000, 2)} MB`;
  if (abs >= 1_000) return `${trimNumber(bytes / 1_000, 2)} KB`;
  return `${bytes} B`;
}

export function formatSecondsHuman(sec: number, lang: Language): string {
  if (!Number.isFinite(sec)) return String(sec);
  if (sec >= 3600 && sec % 60 === 0) {
    const hrs = trimNumber(sec / 3600, 1);
    return lang === 'ar' ? `${hrs} ساعة` : `${hrs} hr`;
  }
  if (sec >= 60) {
    const mins = trimNumber(sec / 60, 1);
    return lang === 'ar' ? `${mins} دقيقة` : `${mins} min`;
  }
  return lang === 'ar' ? `${sec} ث` : `${sec}s`;
}

export function inputUnitBadge(key: string, lang: Language): string {
  const unit = definitions[key]?.unit;
  if (!unit) return '';
  if (unit === 'bytes') return 'MB';
  if (unit === 'seconds') return lang === 'ar' ? 'ث' : 's';
  if (unit === 'minutes') return lang === 'ar' ? 'د' : 'm';
  if (unit === 'hours') return lang === 'ar' ? 'س' : 'h';
  if (unit === 'percent') return '%';
  if (unit === 'milliseconds') return 'ms';
  return '';
}

export function toInputDisplay(key: string, value: Value | undefined): string {
  if (value === undefined) return '';
  if (typeof value === 'number' && isByteSetting(key)) {
    return trimNumber(value / 1_000_000, 6);
  }
  return Array.isArray(value) ? value.join(',') : String(value);
}

export function formatHumanValue(key: string, value: Value | undefined, lang: Language): string {
  if (value === undefined) return '—';
  if (typeof value === 'boolean') return value ? (lang === 'ar' ? 'مفعّل' : 'On') : (lang === 'ar' ? 'متوقف' : 'Off');
  if (Array.isArray(value)) {
    const suffix = definitions[key]?.unit === 'percent' ? '%' : '';
    return value.map(v => `${v}${suffix}`).join(', ');
  }
  const unit = definitions[key]?.unit;
  if (unit === 'bytes') return formatBytesHuman(value);
  if (unit === 'seconds') return formatSecondsHuman(value, lang);
  if (unit === 'ratio') return `${trimNumber(value * 100, 1)}%`;
  if (unit === 'percent') return `${value}%`;
  if (unit === 'hours') return lang === 'ar' ? `${value} ساعة` : `${value} hr`;
  if (unit === 'minutes') return lang === 'ar' ? `${value} د` : `${value} min`;
  if (unit === 'days') return lang === 'ar' ? `${value} يوم` : `${value}d`;
  if (unit === 'months') return lang === 'ar' ? `${value} شهر` : `${value} mo`;
  if (value >= 1000) return new Intl.NumberFormat('en-US').format(value);
  return String(value);
}

export function formatHumanRange(key: string, lang: Language): string {
  const def = definitions[key];
  if (!def || def.min === undefined || def.max === undefined) return '—';
  if (def.unit === 'bytes') return `${formatBytesHuman(def.min)} – ${formatBytesHuman(def.max)}`;
  if (def.unit === 'seconds') return `${formatSecondsHuman(def.min, lang)} – ${formatSecondsHuman(def.max, lang)}`;
  if (def.unit === 'percent') return `${def.min}% – ${def.max}%`;
  if (def.unit === 'hours') return lang === 'ar' ? `${def.min} – ${def.max} ساعة` : `${def.min} – ${def.max} hr`;
  if (def.unit === 'days') return lang === 'ar' ? `${def.min} – ${def.max} يوم` : `${def.min} – ${def.max}d`;
  const fmt = new Intl.NumberFormat('en-US');
  return `${fmt.format(def.min)} – ${fmt.format(def.max)}`;
}

export function parseInputDisplay(key: string, raw: string, lang: Language = 'en'): Value {
  if (!isByteSetting(key)) return parseValue(key, raw, lang);
  const definition = definitions[key];
  const mb = raw.trim() ? Number(raw.trim()) : NaN;
  const bytes = Number.isFinite(mb) ? Math.round(mb * 1_000_000) : NaN;
  if (!Number.isFinite(bytes) || bytes < definition.min! || bytes > definition.max!) {
    const minText = formatBytesHuman(definition.min!);
    const maxText = formatBytesHuman(definition.max!);
    throw new Error(lang === 'ar'
      ? `أدخل قيمة من ${minText} إلى ${maxText}.`
      : `Enter a value from ${minText} to ${maxText}.`);
  }
  return bytes;
}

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

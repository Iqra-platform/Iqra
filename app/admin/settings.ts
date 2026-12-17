import catalog from './settings-catalog.json';
import settingCopy from './settings-copy.json';
import { AdminRequestError } from './plans';

export type Language = 'en' | 'ar';
type DefaultPlan = 'free' | 'subscriber';
export type Plan = string;
type Value = boolean | number | number[];
type Definition = { type: string; unit?: string; min?: number; max?: number; defaults: Record<DefaultPlan, Value> };
export type Settings = { switches: Record<string, boolean>; limits: Record<Plan, Record<string, Value>> };
export type Change = { key: string; value: Value; before: Value };
export const definitions: Record<string, Definition> = catalog;

export const sections = [
  { title: 'Drive backups', ar: 'النسخ الاحتياطي على Drive', keys: ['readingSync.checkpointIntervalDays', 'readingSync.checkpointMaxBytes', 'readingSync.checkpointHourUtc', 'readingSync.jitterMinutes', 'readingSync.retryMaxSec', 'readingSync.journalDays'] },
  { title: 'Reading sync', ar: 'مزامنة القراءة', keys: Object.keys(definitions).filter(key => key.startsWith('readingSync.') && !/checkpoint|jitter|retry|journal/.test(key)) },
  { title: 'Usage, protection and sessions', ar: 'الاستخدام والحماية والجلسات', keys: Object.keys(definitions).filter(key => !key.startsWith('readingSync.') && definitions[key].type !== 'boolean') },
  { title: 'Feature switches', ar: 'مفاتيح التشغيل', keys: Object.keys(definitions).filter(key => definitions[key].type === 'boolean') },
];
const copy: Record<string, { nameAr: string; nameEn: string; helpAr: string; helpEn: string }> = settingCopy;
export const labelFor = (key: string, lang: Language) => (lang === 'ar' ? copy[key]?.nameAr : copy[key]?.nameEn) ?? key;
export const helpFor = (key: string, lang: Language) => lang === 'ar' ? copy[key]?.helpAr : copy[key]?.helpEn;

const arabicUnits: Record<string, string> = {
  writes: 'عملية كتابة', checks: 'فحص', 'Drive quota units': 'وحدات حصة Drive', bytes: 'بايت',
  seconds: 'ثوانٍ', tokens: 'رموز', calls: 'طلبات', installs: 'أجهزة', days: 'أيام',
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
    : settings.limits[plan]?.[key] ?? (defaultPlan ? definition.defaults[defaultPlan] : undefined);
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

export type CheckpointStatus = {
  revision: number;
  backedUpRevision: number;
  nextRunAt: number | null;
  failures: number;
  outcome?: 'accepted' | 'up_to_date' | 'pending';
};

export async function getCheckpoint(reason?: string, key?: string): Promise<CheckpointStatus> {
  const reply = await fetch('/admin/checkpoint', {
    method: reason === undefined ? 'GET' : 'POST', cache: 'no-store', credentials: 'same-origin',
    ...(reason === undefined ? {} : {
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key! },
      body: JSON.stringify({ reason }),
    }),
  });
  if (!reply.ok) throw new AdminRequestError(reply.status);
  return await reply.json() as CheckpointStatus;
}

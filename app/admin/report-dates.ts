export const periods = ['today', 'week', 'month', 'quarter', 'all', 'custom'] as const;
export type Period = typeof periods[number];
export type DateRange = { start: string; end: string };

export function cairoToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find(item => item.type === type)?.value;
  return [part('year'), part('month'), part('day')].join('-');
}

export function presetRange(period: Exclude<Period, 'all' | 'custom'>, today: string): DateRange {
  const days = { today: 1, week: 7, month: 30, quarter: 90 };
  const start = new Date(today + 'T00:00:00Z');
  start.setUTCDate(start.getUTCDate() - days[period] + 1);
  return { start: start.toISOString().slice(0, 10), end: today };
}

function validDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validRange(start: string, end: string, today: string): boolean {
  return validDay(start) && validDay(end) && start <= end && end <= today;
}

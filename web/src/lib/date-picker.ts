import type { Lang } from './i18n/core.ts';
import { khmerCalendarDate } from './i18n/core.ts';

export type CalendarDay = {
  date: string;
  day: number;
  inMonth: boolean;
};

const pad2 = (n: number) => String(n).padStart(2, '0');

export function parseIsoDate(value: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return { year, month, day };
}

export function parseLocalDateTime(value: string): { date: string; hour: number; minute: number } | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  if (!parseIsoDate(m[1])) return null;
  const hour = Number(m[2]);
  const minute = Number(m[3]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { date: m[1], hour, minute };
}

export function composeLocalDateTime(date: string, hour: number, minute: number): string {
  const clampedH = Math.max(0, Math.min(23, Math.trunc(hour)));
  const clampedM = Math.max(0, Math.min(59, Math.trunc(minute)));
  return `${date}T${pad2(clampedH)}:${pad2(clampedM)}`;
}

/** 42-cell Sunday-first calendar grid for any 1-indexed (year, month). */
export function getCalendarDays(year: number, month: number): CalendarDay[] {
  const firstDay = new Date(Date.UTC(year, month - 1, 1));
  const startOffset = firstDay.getUTCDay(); // 0 = Sunday
  const cursor = new Date(Date.UTC(year, month - 1, 1 - startOffset));
  const cells: CalendarDay[] = [];

  for (let i = 0; i < 42; i++) {
    const cy = cursor.getUTCFullYear();
    const cm = cursor.getUTCMonth() + 1;
    const cd = cursor.getUTCDate();
    cells.push({
      date: `${cy}-${pad2(cm)}-${pad2(cd)}`,
      day: cd,
      inMonth: cy === year && cm === month,
    });
    cursor.setUTCDate(cd + 1);
  }
  return cells;
}

export function formatMonthYear(year: number, month: number, lang: Lang): string {
  if (lang === 'km') return khmerCalendarDate(year, month);
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}

export function formatDisplayDate(isoDate: string, lang: Lang): string {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) return '';
  if (lang === 'km') return khmerCalendarDate(parsed.year, parsed.month, pad2(parsed.day));
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)));
}

export function formatDisplayDateTime(localDt: string, lang: Lang): string {
  const parsed = parseLocalDateTime(localDt);
  if (!parsed) return '';
  const d = formatDisplayDate(parsed.date, lang);
  return `${d}, ${pad2(parsed.hour)}:${pad2(parsed.minute)}`;
}

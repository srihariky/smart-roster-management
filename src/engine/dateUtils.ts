import type { DayOfWeek, ISODate, YearMonth } from './types';

const MONTH_RE = /^(\d{4})-(\d{2})$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseMonth(month: YearMonth): { year: number; month: number } {
  const match = MONTH_RE.exec(month);
  if (!match) {
    throw new Error(`Invalid YearMonth "${month}". Expected YYYY-MM.`);
  }
  const year = Number(match[1]);
  const mon = Number(match[2]);
  if (mon < 1 || mon > 12) {
    throw new Error(`Invalid month number in "${month}". Expected 01..12.`);
  }
  return { year, month: mon };
}

export function parseISODate(date: ISODate): { year: number; month: number; day: number } {
  const match = DATE_RE.exec(date);
  if (!match) {
    throw new Error(`Invalid ISODate "${date}". Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return { year, month, day };
}

export function formatISODate(year: number, month: number, day: number): ISODate {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getMonthDates(monthStr: YearMonth): ISODate[] {
  const { year, month } = parseMonth(monthStr);
  const count = getDaysInMonth(year, month);
  const dates: ISODate[] = [];
  for (let d = 1; d <= count; d++) {
    dates.push(formatISODate(year, month, d));
  }
  return dates;
}

export function getDayOfWeek(date: ISODate): DayOfWeek {
  const { year, month, day } = parseISODate(date);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay() as DayOfWeek;
}

export function isDateInRange(date: ISODate, startDate?: ISODate, endDate?: ISODate): boolean {
  if (startDate && date < startDate) return false;
  if (endDate && date > endDate) return false;
  return true;
}

/**
 * Groups an ordered list of dates in a month into Monday-to-Sunday calendar weeks.
 * Partial weeks at the start or end of the month are preserved as shorter arrays.
 */
export function groupDatesIntoWeeks(dates: ISODate[]): ISODate[][] {
  if (dates.length === 0) return [];
  const weeks: ISODate[][] = [];
  let current: ISODate[] = [];

  for (const date of dates) {
    const dow = getDayOfWeek(date);
    // Start a new week on Monday (1) if current already has dates
    if (dow === 1 && current.length > 0) {
      weeks.push(current);
      current = [];
    }
    current.push(date);
  }
  if (current.length > 0) {
    weeks.push(current);
  }
  return weeks;
}

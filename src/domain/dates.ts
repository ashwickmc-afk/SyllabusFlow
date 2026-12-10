import type { IsoTimestamp, LocalDate } from '../types/models';

/**
 * Date rules used across SyllabusFlow:
 * - Calendar dates (due dates, exam dates) are `YYYY-MM-DD` strings in the
 *   user's local calendar. They are never parsed through UTC to avoid the
 *   classic "date shifts by one day" timezone bug.
 * - Instants (createdAt, reviewedAt, nextRevisionAt) are UTC ISO strings with
 *   milliseconds, exactly as produced by Date#toISOString().
 * Lexicographic ordering of both formats matches chronological ordering.
 */

const LOCAL_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export function isValidLocalDate(value: unknown): value is LocalDate {
  if (typeof value !== 'string') return false;
  const match = LOCAL_DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
  );
}

export function isValidIsoTimestamp(value: unknown): value is IsoTimestamp {
  if (typeof value !== 'string' || !ISO_TIMESTAMP_PATTERN.test(value)) return false;
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && date.toISOString() === value;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Formats a Date using its local calendar components (not UTC). */
export function toLocalDate(date: Date = new Date()): LocalDate {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayLocalDate(clock: () => Date = () => new Date()): LocalDate {
  return toLocalDate(clock());
}

/** Parses a valid YYYY-MM-DD into local midnight. Throws on invalid input. */
export function parseLocalDate(value: LocalDate): Date {
  if (!isValidLocalDate(value)) {
    throw new TypeError(`Invalid local date: ${String(value)}`);
  }
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  return new Date(year, month - 1, day);
}

/** Adds whole calendar days in local time, which is DST-safe. */
export function addLocalDays(value: LocalDate, days: number): LocalDate {
  if (!Number.isInteger(days)) throw new TypeError('days must be an integer');
  const date = parseLocalDate(value);
  date.setDate(date.getDate() + days);
  return toLocalDate(date);
}

/** Whole-day difference using UTC arithmetic so DST cannot skew the result. */
export function daysBetweenLocalDates(from: LocalDate, to: LocalDate): number {
  const fromParts = splitLocalDate(from);
  const toParts = splitLocalDate(to);
  const fromUtc = Date.UTC(fromParts.year, fromParts.month - 1, fromParts.day);
  const toUtc = Date.UTC(toParts.year, toParts.month - 1, toParts.day);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

function splitLocalDate(value: LocalDate): { year: number; month: number; day: number } {
  if (!isValidLocalDate(value)) {
    throw new TypeError(`Invalid local date: ${String(value)}`);
  }
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  return { year, month, day };
}

export function compareLocalDates(a: LocalDate, b: LocalDate): number {
  if (!isValidLocalDate(a) || !isValidLocalDate(b)) {
    throw new TypeError('compareLocalDates requires two valid YYYY-MM-DD dates');
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Local calendar date of an ISO instant. Used for "due today" checks. */
export function timestampLocalDate(timestamp: IsoTimestamp): LocalDate {
  if (!isValidIsoTimestamp(timestamp)) {
    throw new TypeError(`Invalid ISO timestamp: ${String(timestamp)}`);
  }
  return toLocalDate(new Date(timestamp));
}

/** True when the instant falls on or before the end of `date` in local time. */
export function isTimestampDueBy(timestamp: IsoTimestamp, date: LocalDate): boolean {
  return timestampLocalDate(timestamp) <= date;
}

/**
 * Adds calendar days while preserving the local wall-clock time of the
 * instant. Used by the revision scheduler; DST transitions do not shift the
 * intended review time by an hour.
 */
export function addDaysToIsoTimestamp(timestamp: IsoTimestamp, days: number): IsoTimestamp {
  if (!isValidIsoTimestamp(timestamp)) {
    throw new TypeError(`Invalid ISO timestamp: ${String(timestamp)}`);
  }
  if (!Number.isInteger(days)) throw new TypeError('days must be an integer');
  const date = new Date(timestamp);
  date.setDate(date.getDate() + days);
  return date.toISOString();
}

export function formatLocalDate(value: LocalDate, locale?: string): string {
  const { year, month, day } = splitLocalDate(value);
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeZone: 'UTC'
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function formatIsoTimestamp(timestamp: IsoTimestamp, locale?: string): string {
  if (!isValidIsoTimestamp(timestamp)) {
    throw new TypeError(`Invalid ISO timestamp: ${String(timestamp)}`);
  }
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(timestamp));
}

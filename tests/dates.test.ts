import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysToIsoTimestamp,
  addLocalDays,
  compareLocalDates,
  daysBetweenLocalDates,
  formatIsoTimestamp,
  formatLocalDate,
  isValidIsoTimestamp,
  isValidLocalDate,
  parseLocalDate,
  timestampLocalDate,
  toLocalDate,
  isTimestampDueBy
} from '../src/domain/dates';

function localNoon(year: number, month: number, day: number): string {
  return new Date(year, month - 1, day, 12, 0, 0).toISOString();
}

test('validates real local calendar dates only', () => {
  assert.equal(isValidLocalDate('2024-02-29'), true);
  assert.equal(isValidLocalDate('2023-02-29'), false);
  assert.equal(isValidLocalDate('2024-13-01'), false);
  assert.equal(isValidLocalDate('2024-01-32'), false);
  assert.equal(isValidLocalDate('2024-1-01'), false);
  assert.equal(isValidLocalDate(' 2024-01-01'), false);
  assert.equal(isValidLocalDate(20240101), false);
});

test('accepts only canonical UTC ISO timestamps', () => {
  assert.equal(isValidIsoTimestamp('2026-01-01T09:00:00.000Z'), true);
  assert.equal(isValidIsoTimestamp('2026-01-01T09:00:00Z'), false);
  assert.equal(isValidIsoTimestamp('2026-01-01T09:00:00.000+00:00'), false);
  assert.equal(isValidIsoTimestamp('2026-02-30T09:00:00.000Z'), false);
});

test('formats local dates without UTC shifting', () => {
  assert.equal(toLocalDate(new Date(2026, 0, 1, 23, 30)), '2026-01-01');
  assert.equal(parseLocalDate('2026-01-01').getDate(), 1);
  assert.equal(formatLocalDate('2026-01-01', 'en-US').includes('2026'), true);
  assert.equal(formatIsoTimestamp('2026-01-01T09:00:00.000Z', 'en-US').includes('2026'), true);
});

test('adds and compares calendar days safely across month boundaries', () => {
  assert.equal(addLocalDays('2026-01-31', 1), '2026-02-01');
  assert.equal(addLocalDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addLocalDays('2024-02-29', 1), '2024-03-01');
  assert.equal(daysBetweenLocalDates('2026-01-31', '2026-02-02'), 2);
  assert.equal(daysBetweenLocalDates('2026-02-02', '2026-01-31'), -2);
  assert.equal(compareLocalDates('2026-01-01', '2026-01-02'), -1);
  assert.equal(compareLocalDates('2026-01-02', '2026-01-02'), 0);
  assert.throws(() => addLocalDays('2026-02-30', 1), TypeError);
});

test('derives the local day from an ISO instant and respects due dates', () => {
  const timestamp = localNoon(2026, 6, 15);
  assert.equal(timestampLocalDate(timestamp), '2026-06-15');
  assert.equal(isTimestampDueBy(timestamp, '2026-06-15'), true);
  assert.equal(isTimestampDueBy(timestamp, '2026-06-14'), false);
  assert.equal(isTimestampDueBy(timestamp, '2026-06-16'), true);
});

test('adds days to an instant while preserving local wall-clock time', () => {
  const start = new Date(2026, 0, 31, 18, 30, 0).toISOString();
  const next = new Date(addDaysToIsoTimestamp(start, 1));
  assert.equal(toLocalDate(next), '2026-02-01');
  assert.equal(next.getHours(), 18);
  assert.equal(next.getMinutes(), 30);
  assert.throws(() => addDaysToIsoTimestamp(start, 1.5), TypeError);
  assert.throws(() => addDaysToIsoTimestamp('not-a-timestamp', 1), TypeError);
});

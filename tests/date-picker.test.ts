import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  composeLocalDateTime,
  formatDisplayDate,
  formatDisplayDateTime,
  getCalendarDays,
  parseIsoDate,
  parseLocalDateTime,
} from '../web/src/lib/date-picker.ts';

test('parseIsoDate parses valid YYYY-MM-DD strings and rejects invalid ones', () => {
  assert.deepEqual(parseIsoDate('2026-12-10'), { year: 2026, month: 12, day: 10 });
  assert.deepEqual(parseIsoDate('2026-02-28'), { year: 2026, month: 2, day: 28 });
  assert.equal(parseIsoDate(''), null);
  assert.equal(parseIsoDate('2026-13-01'), null);
  assert.equal(parseIsoDate('2026-02-30'), null);
  assert.equal(parseIsoDate('not-a-date'), null);
});

test('parseLocalDateTime and composeLocalDateTime round-trip cleanly', () => {
  assert.deepEqual(parseLocalDateTime('2026-12-10T09:05'), { date: '2026-12-10', hour: 9, minute: 5 });
  assert.equal(composeLocalDateTime('2026-12-10', 9, 5), '2026-12-10T09:05');
  assert.equal(composeLocalDateTime('2026-12-10', 23, 59), '2026-12-10T23:59');
  assert.equal(parseLocalDateTime('2026-12-10T25:00'), null);
});

test('getCalendarDays generates a 42-cell Sunday-start grid with accurate month flags', () => {
  // December 2026 starts on Tuesday (weekday index 2) and has 31 days
  const days = getCalendarDays(2026, 12);
  assert.equal(days.length, 42);
  assert.equal(days[0].date, '2026-11-29');
  assert.equal(days[0].inMonth, false);
  assert.equal(days[2].date, '2026-12-01');
  assert.equal(days[2].inMonth, true);
  assert.equal(days[32].date, '2026-12-31');
  assert.equal(days[32].inMonth, true);
  assert.equal(days[33].date, '2027-01-01');
  assert.equal(days[33].inMonth, false);
});

test('formatDisplayDate and formatDisplayDateTime format valid strings for en and km', () => {
  assert.ok(formatDisplayDate('2026-12-10', 'en').includes('2026'));
  assert.equal(formatDisplayDate('2026-12-10', 'km'), '10 ធ្នូ 2026');
  assert.match(formatDisplayDateTime('2026-12-10T14:35', 'en'), /14:35/);
  assert.match(formatDisplayDateTime('2026-12-10T14:35', 'km'), /14:35/);
  assert.equal(formatDisplayDate('', 'en'), '');
});

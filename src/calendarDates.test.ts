import { afterEach, describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  addWeeks,
  countDays,
  formatDayMonth,
  formatLongDate,
  formatWeekday,
  getWeekDays,
  isSameWeekday,
  isValidIsoDate,
  startOfWeek,
  toIsoDate,
} from './calendarDates';

const originalTimeZone = process.env.TZ;

describe('calendar dates', () => {
  afterEach(() => {
    process.env.TZ = originalTimeZone ?? '';
  });

  // The edges of the time zone range break any conversion that goes through UTC.
  it.each(['Pacific/Kiritimati', 'Etc/GMT+12', 'America/New_York', 'Europe/Moscow'])(
    'keeps calendar days intact in the %s time zone',
    (timeZone) => {
      process.env.TZ = timeZone;

      expect(startOfWeek('2026-08-16')).toBe('2026-08-10');
      expect(startOfWeek('2026-08-10')).toBe('2026-08-10');
      expect(getWeekDays('2026-08-10').map(formatWeekday)).toEqual(['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс']);
      expect(toIsoDate(new Date(2026, 7, 10, 23, 59))).toBe('2026-08-10');
      expect(formatDayMonth('2026-08-10')).toBe('10.08');
      expect(formatLongDate('2026-08-10')).toContain('10 августа 2026');
    },
  );

  it('goes to the first day of another month', () => {
    // A month later than the 31st there may be no such day.
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-01');
    expect(addMonths('2026-12-05', 1)).toBe('2027-01-01');
    expect(addMonths('2026-01-05', -1)).toBe('2025-12-01');
  });

  it('counts days across daylight saving changes', () => {
    process.env.TZ = 'America/New_York';

    expect(countDays('2026-03-01', '2026-03-31')).toBe(30);
    expect(countDays('2026-11-30', '2026-10-31')).toBe(-30);
  });

  it('steps over month ends, leap days and daylight saving changes', () => {
    process.env.TZ = 'America/New_York';

    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addWeeks('2026-03-02', 1)).toBe('2026-03-09');
    expect(addWeeks('2026-11-02', -1)).toBe('2026-10-26');
    expect(isSameWeekday('2026-03-02', '2026-03-09')).toBe(true);
    expect(isSameWeekday('2026-03-02', '2026-03-03')).toBe(false);
  });

  it.each(['', '2026-13-01', '12026-08-10', '10.08.2026'])('rejects %j as a date', (value) => {
    expect(isValidIsoDate(value)).toBe(false);
  });

  it('accepts a complete date', () => {
    expect(isValidIsoDate('2026-08-10')).toBe(true);
  });
});

/**
 * Calendar dates travel through the app as ISO strings (`YYYY-MM-DD`). This module owns every
 * conversion between those strings, `Date` objects and visible labels.
 *
 * Only `toIsoDate` depends on the user's time zone: it answers which day it is for them. Everything
 * else calculates in UTC, where days have no daylight saving shifts and never change their number.
 */

const DAYS_IN_WEEK = 7;
const MILLISECONDS_IN_DAY = 24 * 60 * 60 * 1000;

const weekdayFormatter = createFormatter({ weekday: 'short' });
const fullWeekdayFormatter = createFormatter({ weekday: 'long' });
const monthFormatter = createFormatter({ month: 'long' });
const monthAndYearFormatter = createFormatter({ month: 'long', year: 'numeric' });
const dayMonthFormatter = createFormatter({ day: '2-digit', month: '2-digit' });
const numericDateFormatter = createFormatter({ day: '2-digit', month: '2-digit', year: 'numeric' });
const longDateFormatter = createFormatter({ day: 'numeric', month: 'long', year: 'numeric' });

function createFormatter(options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('ru-RU', { ...options, timeZone: 'UTC' });
}

function parseIsoDate(isoDate: string) {
  return new Date(`${isoDate}T00:00:00Z`);
}

function formatIsoDate(utcDate: Date) {
  return utcDate.toISOString().slice(0, 'YYYY-MM-DD'.length);
}

/** A date field reports an empty string while it is incomplete and allows years above 9999. */
export function isValidIsoDate(isoDate: string) {
  const date = parseIsoDate(isoDate);
  return !Number.isNaN(date.getTime()) && formatIsoDate(date) === isoDate;
}

/** The calendar day of a moment in the user's time zone. */
export function toIsoDate(moment: Date) {
  return formatIsoDate(new Date(Date.UTC(moment.getFullYear(), moment.getMonth(), moment.getDate())));
}

export function getTodayIso() {
  return toIsoDate(new Date());
}

export function addDays(isoDate: string, amount: number) {
  const date = parseIsoDate(isoDate);
  date.setUTCDate(date.getUTCDate() + amount);
  return formatIsoDate(date);
}

export function addWeeks(isoDate: string, amount: number) {
  return addDays(isoDate, amount * DAYS_IN_WEEK);
}

/** Returns the first day of a month before or after the month of the date. */
export function addMonths(isoDate: string, amount: number) {
  const date = parseIsoDate(isoDate);
  return formatIsoDate(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + amount, 1)));
}

/** How many days have to be added to the first date to get the second one. */
export function countDays(from: string, to: string) {
  return (parseIsoDate(to).getTime() - parseIsoDate(from).getTime()) / MILLISECONDS_IN_DAY;
}

/** Returns the Monday of the week that contains the date. */
export function startOfWeek(isoDate: string) {
  const dayNumber = parseIsoDate(isoDate).getUTCDay() || DAYS_IN_WEEK;
  return addDays(isoDate, 1 - dayNumber);
}

export function getWeekDays(weekStart: string) {
  return Array.from({ length: DAYS_IN_WEEK }, (_, index) => addDays(weekStart, index));
}

export function isSameWeekday(first: string, second: string) {
  return parseIsoDate(first).getUTCDay() === parseIsoDate(second).getUTCDay();
}

/** `пн` */
export function formatWeekday(isoDate: string) {
  return weekdayFormatter.format(parseIsoDate(isoDate));
}

/** `понедельник` */
export function formatFullWeekday(isoDate: string) {
  return fullWeekdayFormatter.format(parseIsoDate(isoDate));
}

/** `август` */
export function formatMonth(isoDate: string) {
  return monthFormatter.format(parseIsoDate(isoDate));
}

/** `август 2026 г.` */
export function formatMonthAndYear(isoDate: string) {
  return monthAndYearFormatter.format(parseIsoDate(isoDate));
}

/** The number of the day in its month: `10`. */
export function getDayOfMonth(isoDate: string) {
  return parseIsoDate(isoDate).getUTCDate();
}

/** `2026-08` */
export function getMonthKey(isoDate: string) {
  return isoDate.slice(0, 'YYYY-MM'.length);
}

/** Whether both dates belong to the same month of the same year. */
export function isSameMonth(first: string, second: string) {
  return getMonthKey(first) === getMonthKey(second);
}

/** `10.08` */
export function formatDayMonth(isoDate: string) {
  return dayMonthFormatter.format(parseIsoDate(isoDate));
}

/** `10.08.2026` */
export function formatNumericDate(isoDate: string) {
  return numericDateFormatter.format(parseIsoDate(isoDate));
}

/** `10 августа 2026 г.` */
export function formatLongDate(isoDate: string) {
  return longDateFormatter.format(parseIsoDate(isoDate));
}

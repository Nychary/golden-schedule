import { addDays, formatDayMonth, formatWeekday } from './calendarDates';
import { minutesToTime, timeToMinutes } from './clockTime';
import { hasLessonStarted, type Moment } from './currentMoment';
import {
  getLessonEndTime,
  getLessonTotalPriceKopecks,
  SCHEDULE_END_MINUTES,
  SCHEDULE_START_MINUTES,
} from './lessonRules';
import { sortLessons } from './lessons';
import { getStudentKey } from './students';
import type { Lesson } from './types';

/** What the views tell about lessons besides their list: totals, the next lesson and free time. */

const SHORTEST_WINDOW_MINUTES = 60;
const WINDOW_START_STEP_MINUTES = 30;

export type LessonState = 'past' | 'current' | 'upcoming';

export type FreeWindow = { from: string; to: string };

export function summarizeLessons(lessons: Lesson[]) {
  return {
    lessonCount: lessons.length,
    studentCount: new Set(lessons.map((lesson) => getStudentKey(lesson.subject, lesson.student))).size,
    totalPriceKopecks: lessons.reduce((total, lesson) => total + getLessonTotalPriceKopecks(lesson), 0),
  };
}

/** Lessons of one day by start time. */
export function getDayLessons(lessons: Lesson[], date: string) {
  return sortLessons(lessons.filter((lesson) => lesson.date === date));
}

export function getLessonState(lesson: Pick<Lesson, 'date' | 'time' | 'durationMinutes'>, now: Moment): LessonState {
  if (!hasLessonStarted(lesson, now)) {
    return 'upcoming';
  }
  return hasLessonStarted({ date: lesson.date, time: getLessonEndTime(lesson) }, now) ? 'past' : 'current';
}

/** The lesson that is running now or, when there is none, the closest one ahead. */
export function findNextLesson(lessons: Lesson[], now: Moment) {
  return sortLessons(lessons).find((lesson) => getLessonState(lesson, now) !== 'past');
}

/** The last lesson of the same student in the same subject before the given one. */
export function findPreviousLesson(lessons: Lesson[], target: Lesson) {
  const studentKey = getStudentKey(target.subject, target.student);
  const earlierLessons = lessons.filter((lesson) => (
    getStudentKey(lesson.subject, lesson.student) === studentKey
    && `${lesson.date}${lesson.time}` < `${target.date}${target.time}`
  ));
  return sortLessons(earlierLessons).pop();
}

/**
 * Free time of one day that is long enough for a lesson. `fromMinutes` leaves out the part of the
 * day that has passed: the rest starts at the next half hour, because lessons do.
 */
export function findFreeWindows(dayLessons: Lesson[], fromMinutes = SCHEDULE_START_MINUTES): FreeWindow[] {
  const windows: FreeWindow[] = [];
  let freeFrom = Math.max(
    SCHEDULE_START_MINUTES,
    Math.ceil(fromMinutes / WINDOW_START_STEP_MINUTES) * WINDOW_START_STEP_MINUTES,
  );

  function addWindowUntil(end: number) {
    if (end - freeFrom >= SHORTEST_WINDOW_MINUTES) {
      windows.push({ from: minutesToTime(freeFrom), to: minutesToTime(end) });
    }
  }

  for (const lesson of sortLessons(dayLessons)) {
    // Old lessons may lie outside working hours, free time does not.
    addWindowUntil(Math.min(timeToMinutes(lesson.time), SCHEDULE_END_MINUTES));
    freeFrom = Math.max(freeFrom, timeToMinutes(getLessonEndTime(lesson)));
  }
  addWindowUntil(SCHEDULE_END_MINUTES);
  return windows;
}

/** Free windows of a day, without the hours of today that have passed. */
export function getDayWindows(lessons: Lesson[], date: string, now: Moment) {
  return findFreeWindows(getDayLessons(lessons, date), date === now.date ? now.minutes : undefined);
}

/** Where a lesson of the given length can start inside a window: at its beginning and at every half hour. */
export function getWindowStarts({ from, to }: FreeWindow, durationMinutes: number) {
  const windowStart = timeToMinutes(from);
  const lastStart = timeToMinutes(to) - durationMinutes;
  const nextHalfHour = (Math.floor(windowStart / WINDOW_START_STEP_MINUTES) + 1) * WINDOW_START_STEP_MINUTES;
  const starts = [windowStart];
  for (let start = nextHalfHour; start <= lastStart; start += WINDOW_START_STEP_MINUTES) {
    starts.push(start);
  }
  return starts.filter((start) => start <= lastStart).map(minutesToTime);
}

/** Free time of the days that are not over yet, in words; days without any are left out. */
export function describeFreeDays(lessons: Lesson[], days: string[], now: Moment) {
  return days.filter((day) => day >= now.date).flatMap((day) => {
    const windows = getDayWindows(lessons, day, now);
    return windows.length ? [{ day, windows: windows.map(describeWindow) }] : [];
  });
}

/** Continues the words "the next lesson": `через 1 ч 30 мин`, `идёт до 16:00`, `завтра в 15:00`. */
export function describeLessonStart(lesson: Lesson, now: Moment) {
  if (getLessonState(lesson, now) === 'current') {
    return `идёт до ${getLessonEndTime(lesson)}`;
  }
  if (lesson.date === now.date) {
    return `через ${formatDuration(timeToMinutes(lesson.time) - now.minutes)}`;
  }
  const day = lesson.date === addDays(now.date, 1)
    ? 'завтра'
    : `${formatWeekday(lesson.date)}, ${formatDayMonth(lesson.date)}`;
  return `${day} в ${lesson.time}`;
}

function describeWindow({ from, to }: FreeWindow) {
  const isWholeDay = timeToMinutes(from) === SCHEDULE_START_MINUTES && timeToMinutes(to) === SCHEDULE_END_MINUTES;
  return isWholeDay ? 'весь день' : `${from}–${to}`;
}

function formatDuration(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return [hours && `${hours} ч`, minutes && `${minutes} мин`].filter(Boolean).join(' ');
}

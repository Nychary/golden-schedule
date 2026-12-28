import type { CSSProperties } from 'react';
import { getHourPart, getMinutePart, minutesToTime, toFullHour } from './clockTime';
import { SCHEDULE_END_MINUTES, SCHEDULE_START_MINUTES } from './lessonRules';
import type { Lesson } from './types';

/** Geometry shared by the editable calendar and the public read-only one: one row is one hour. */
const ROW_MINUTES = 60;

/** Row start times: `09:00` … `20:00`. */
export const HOUR_ROWS = Array.from(
  { length: (SCHEDULE_END_MINUTES - SCHEDULE_START_MINUTES) / ROW_MINUTES },
  (_, index) => minutesToTime(SCHEDULE_START_MINUTES + index * ROW_MINUTES),
);

const LAST_HOUR_ROW = HOUR_ROWS[HOUR_ROWS.length - 1];

export function getSlotKey(date: string, rowTime: string) {
  return `${date}-${rowTime}`;
}

/** Groups lessons by the day and the hour row they start in, ordered by start time. */
export function groupLessonsBySlot<SlotLesson extends Pick<Lesson, 'date' | 'time'>>(lessons: SlotLesson[]) {
  const slots: Partial<Record<string, SlotLesson[]>> = {};
  for (const lesson of [...lessons].sort((first, second) => first.time.localeCompare(second.time))) {
    (slots[getSlotKey(lesson.date, toFullHour(lesson.time))] ??= []).push(lesson);
  }
  return slots;
}

/** Positions a card inside its row: the offset is the start minute, the height is the duration. */
export function getLessonCardStyle(lesson: Pick<Lesson, 'time' | 'durationMinutes'>) {
  return {
    '--lesson-offset': `${(Number(getMinutePart(lesson.time)) / ROW_MINUTES) * 100}%`,
    '--lesson-height': `${(lesson.durationMinutes / ROW_MINUTES) * 100}%`,
  } as CSSProperties;
}

/**
 * Where a minute of the day lies on a horizontal line that covers the working hours: 0 at its
 * beginning, 1 at its end. An earlier minute counts as the beginning.
 */
export function getTrackShare(minutes: number) {
  return Math.max(minutes - SCHEDULE_START_MINUTES, 0) / (SCHEDULE_END_MINUTES - SCHEDULE_START_MINUTES);
}

/** The hour that starts closest to a share of that line. */
export function getNearestHourRow(share: number) {
  const index = Math.round(share * HOUR_ROWS.length);
  return HOUR_ROWS[Math.min(Math.max(index, 0), HOUR_ROWS.length - 1)];
}

/**
 * A dragged lesson keeps its start minute in the new row. The last row is the exception:
 * even the shortest lesson fits there only when it starts on the hour.
 */
export function getDropTime(lesson: Pick<Lesson, 'time'>, rowTime: string) {
  return rowTime === LAST_HOUR_ROW ? rowTime : `${getHourPart(rowTime)}:${getMinutePart(lesson.time)}`;
}

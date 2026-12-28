import { addWeeks, isSameWeekday } from './calendarDates';
import type { DraftLesson, Lesson } from './types';

export type LessonRepeatMode = 'single' | 'weekly';

/** A repeating lesson is stored as separate lessons covering half a year. */
const WEEKLY_SERIES_LENGTH = 26;

export function createEmptyLesson(date: string, time: string): DraftLesson {
  return {
    student: '',
    subject: 'english',
    date,
    time,
    durationMinutes: 60,
    basePriceKopecks: 0,
    note: '',
  };
}

/** Builds the lessons to store. Only a new lesson can become a series; editing always changes one lesson. */
export function createLessonsFromDraft(draft: DraftLesson, repeatMode: LessonRepeatMode): Lesson[] {
  const lesson = { ...draft, student: draft.student.trim(), note: draft.note.trim() };

  if (draft.id || repeatMode === 'single') {
    return [{ ...lesson, id: draft.id ?? crypto.randomUUID() }];
  }

  return Array.from({ length: WEEKLY_SERIES_LENGTH }, (_, index) => ({
    ...lesson,
    id: crypto.randomUUID(),
    date: addWeeks(draft.date, index),
  }));
}

export function sortLessons(lessons: Lesson[]) {
  return [...lessons].sort((first, second) => (
    `${first.date}${first.time}`.localeCompare(`${second.date}${second.time}`)
  ));
}

/** Applies updates to lessons that are still present; an update never brings a deleted lesson back. */
export function mergeLessonUpdates(currentLessons: Lesson[], updates: Lesson[]) {
  const updatesById = new Map(updates.map((lesson) => [lesson.id, lesson]));
  return sortLessons(currentLessons.map((lesson) => updatesById.get(lesson.id) ?? lesson));
}

/**
 * Lessons of a series are not linked in storage, so the rest of a series is found by
 * the same student, subject, weekday and time on or after the target date.
 */
export function findWeeklySeriesFrom(lessons: Lesson[], target: Lesson) {
  return lessons.filter((lesson) => (
    lesson.date >= target.date
    && lesson.time === target.time
    && lesson.subject === target.subject
    && lesson.student === target.student
    && isSameWeekday(lesson.date, target.date)
  ));
}

import { addWeeks, isSameWeekday } from './calendarDates';
import type { DraftLesson, Lesson, LessonChanges } from './types';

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
    topic: '',
    homework: '',
    isHeld: false,
    isPaid: false,
  };
}

/** What belongs to one lesson and not to the whole series. */
const UNTOUCHED_LESSON = { topic: '', homework: '', isHeld: false, isPaid: false };

/** Removes spaces around the typed texts. */
export function trimDraft<Draft extends DraftLesson>(draft: Draft): Draft {
  return {
    ...draft,
    student: draft.student.trim(),
    note: draft.note.trim(),
    topic: draft.topic.trim(),
    homework: draft.homework.trim(),
  };
}

/** Builds new lessons: one, or a weekly series. */
export function createLessonsFromDraft(draft: DraftLesson, repeatMode: LessonRepeatMode): Lesson[] {
  const lesson = trimDraft(draft);

  return Array.from({ length: repeatMode === 'weekly' ? WEEKLY_SERIES_LENGTH : 1 }, (_, index) => ({
    ...lesson,
    ...(index > 0 && UNTOUCHED_LESSON),
    id: crypto.randomUUID(),
    date: addWeeks(draft.date, index),
  }));
}

/** The fields that differ between two versions of a lesson. */
export function getChangedFields(before: DraftLesson, after: DraftLesson): Partial<Lesson> {
  const fields = Object.keys(after) as Array<keyof Lesson>;
  return Object.fromEntries(
    fields.filter((field) => after[field] !== before[field]).map((field) => [field, after[field]]),
  );
}

export function sortLessons(lessons: Lesson[]) {
  return [...lessons].sort((first, second) => (
    `${first.date}${first.time}`.localeCompare(`${second.date}${second.time}`)
  ));
}

/** Applies updates to lessons that are still present; an update never brings a deleted lesson back. */
export function mergeLessonUpdates(currentLessons: Lesson[], updates: LessonChanges[]) {
  const updatesById = new Map(updates.map((changes) => [changes.id, changes]));
  return sortLessons(currentLessons.map((lesson) => {
    const changes = updatesById.get(lesson.id);
    return changes ? { ...lesson, ...changes } : lesson;
  }));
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

import type { Moment } from './currentMoment';
import { getLessonState, summarizeLessons } from './scheduleOverview';
import { getStudentKey } from './students';
import type { Lesson, Subject } from './types';

/** What the marks on lessons say about work and money. The month of a sum is the month of its lesson. */

export type StudentLessons = { key: string; student: string; subject: Subject; lessons: Lesson[] };

/** Only a held lesson can be owed for: one that has just passed may have been cancelled. */
export function isAwaitingPayment(lesson: Lesson) {
  return lesson.isHeld && !lesson.isPaid;
}

/** Puts the marks into words; a lesson without marks gets an empty string. */
export function describeMarks(lesson: Lesson) {
  if (isAwaitingPayment(lesson)) return 'Ждёт оплаты';
  if (lesson.isPaid) return lesson.isHeld ? 'Проведён и оплачен' : 'Оплачен';
  return '';
}

export function summarizeIncome(lessons: Lesson[]) {
  return {
    planned: summarizeLessons(lessons),
    held: summarizeLessons(lessons.filter((lesson) => lesson.isHeld)),
    paid: summarizeLessons(lessons.filter((lesson) => lesson.isPaid)),
    awaiting: summarizeLessons(lessons.filter(isAwaitingPayment)),
  };
}

/** Lessons that are over but were not marked as held, forgotten or cancelled. */
export function findUnmarkedLessons(lessons: Lesson[], now: Moment) {
  return lessons.filter((lesson) => !lesson.isHeld && getLessonState(lesson, now) === 'past');
}

/** Splits lessons between students, in the order of their names. */
export function groupByStudent(lessons: Lesson[]): StudentLessons[] {
  const groups = new Map<string, StudentLessons>();
  for (const lesson of lessons) {
    const { student, subject } = lesson;
    const key = getStudentKey(subject, student);
    const group = groups.get(key) ?? { key, student, subject, lessons: [] };
    group.lessons.push(lesson);
    groups.set(key, group);
  }
  return [...groups.values()].sort((first, second) => first.student.localeCompare(second.student, 'ru'));
}

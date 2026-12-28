import { hasLessonStarted, toMoment } from './currentMoment';
import { formatStudentName } from './students';
import type { Lesson, LessonChanges, Student, Subject } from './types';

/**
 * Every lesson stores its own price. Lessons that have not started yet follow the current price
 * of their student; past lessons and lessons paid in advance keep the price they were given.
 */

/** Returns `undefined` when the student is unknown or the stored price is not a whole non-negative number. */
export function getStudentBasePriceKopecks(
  students: Student[],
  subject: Subject,
  studentName: string,
) {
  const student = students.find(
    (candidate) => candidate.subject === subject && formatStudentName(candidate) === studentName,
  );
  if (!student) {
    return undefined;
  }

  const price = Number(student.pricePerLesson);
  if (!Number.isInteger(price) || price < 0) {
    return undefined;
  }

  return price * 100;
}

/** Returns the same object when nothing changes, which lets callers detect updates by reference. */
export function synchronizeUpcomingLessonPrice(
  lesson: Lesson,
  students: Student[],
  now = new Date(),
) {
  if (lesson.isPaid || hasLessonStarted(lesson, toMoment(now))) {
    return lesson;
  }

  const currentPrice = getStudentBasePriceKopecks(
    students,
    lesson.subject,
    lesson.student,
  );
  if (currentPrice === undefined || currentPrice === lesson.basePriceKopecks) {
    return lesson;
  }

  return { ...lesson, basePriceKopecks: currentPrice };
}

/** Lists only the lessons whose stored price has to change, with nothing but the new price. */
export function collectFutureLessonPriceUpdates(
  lessons: Lesson[],
  students: Student[],
  now = new Date(),
): LessonChanges[] {
  return lessons.flatMap((lesson) => {
    const synchronizedLesson = synchronizeUpcomingLessonPrice(lesson, students, now);
    return synchronizedLesson === lesson
      ? []
      : [{ id: lesson.id, basePriceKopecks: synchronizedLesson.basePriceKopecks }];
  });
}

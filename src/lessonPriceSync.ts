import { toIsoDate } from './calendarDates';
import { minutesToTime } from './clockTime';
import { formatStudentName } from './students';
import type { Lesson, Student, Subject } from './types';

/**
 * Every lesson stores its own price. Lessons that have not started yet follow the current price
 * of their student; past lessons keep the price they were given.
 */

/** ISO strings of equal length sort chronologically, so they can be compared as text. */
function getLocalMinuteKey(now: Date) {
  return `${toIsoDate(now)}T${minutesToTime(now.getHours() * 60 + now.getMinutes())}`;
}

/** A lesson that starts in the current minute has already begun. */
export function isLessonUpcoming(
  lesson: Pick<Lesson, 'date' | 'time'>,
  now = new Date(),
) {
  return `${lesson.date}T${lesson.time}` > getLocalMinuteKey(now);
}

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
  if (!isLessonUpcoming(lesson, now)) {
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

/** Lists only the lessons whose stored price has to change. */
export function collectFutureLessonPriceUpdates(
  lessons: Lesson[],
  students: Student[],
  now = new Date(),
) {
  return lessons.flatMap((lesson) => {
    const synchronizedLesson = synchronizeUpcomingLessonPrice(lesson, students, now);
    return synchronizedLesson === lesson ? [] : [synchronizedLesson];
  });
}

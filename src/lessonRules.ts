import { isValidIsoDate } from './calendarDates';
import { minutesToTime, timeToMinutes } from './clockTime';
import type { DraftLesson, Lesson } from './types';

/**
 * Scheduling and price rules. The end-of-day and overlap rules are repeated by the
 * `validate_lesson_interval` trigger in `supabase/schema.sql`, which stays the final authority.
 */
export const SCHEDULE_START_MINUTES = 9 * 60;
export const SCHEDULE_END_MINUTES = 21 * 60;

export const LESSON_OUT_OF_BOUNDS_MESSAGE =
  `Урок должен закончиться не позднее ${minutesToTime(SCHEDULE_END_MINUTES)}.`;
const OUTDATED_DATABASE_MESSAGE = 'Сначала нужно обновить базу: выполни файл supabase/schema.sql в Supabase.';
export const LESSON_CONFLICT_MESSAGE = 'В это время уже есть другой урок.';

type LessonInterval = Pick<Lesson, 'id' | 'date' | 'time' | 'durationMinutes'>;

export type LessonConflict = {
  candidateId: string;
  date: string;
  time: string;
  conflictingLessonId: string;
  conflictingTime: string;
};

export function getLessonEndTime(lesson: Pick<Lesson, 'time' | 'durationMinutes'>) {
  return minutesToTime(timeToMinutes(lesson.time) + lesson.durationMinutes);
}

export function isLessonWithinSchedule(lesson: Pick<Lesson, 'time' | 'durationMinutes'>) {
  return timeToMinutes(lesson.time) + lesson.durationMinutes <= SCHEDULE_END_MINUTES;
}

/** Lessons that only touch, such as 10:00–11:00 and 11:00–12:00, do not overlap. */
export function doLessonsOverlap(first: LessonInterval, second: LessonInterval) {
  if (first.date !== second.date) return false;
  const firstStart = timeToMinutes(first.time);
  const secondStart = timeToMinutes(second.time);
  return firstStart < secondStart + second.durationMinutes && secondStart < firstStart + first.durationMinutes;
}

/** Lists every overlap between the candidates and other stored lessons. A lesson never conflicts with itself. */
export function findLessonConflicts(candidates: LessonInterval[], existingLessons: LessonInterval[]): LessonConflict[] {
  return candidates.flatMap((candidate) =>
    existingLessons
      .filter((existing) => existing.id !== candidate.id && doLessonsOverlap(candidate, existing))
      .map((existing) => ({
        candidateId: candidate.id,
        date: candidate.date,
        time: candidate.time,
        conflictingLessonId: existing.id,
        conflictingTime: existing.time,
      })),
  );
}

/** Explains which required field of the lesson form is missing, or returns `null`. */
export function getLessonDraftError(draft: DraftLesson) {
  if (!draft.student.trim()) return 'Выбери адепта.';
  if (!isValidIsoDate(draft.date)) return 'Выбери дату урока.';
  return null;
}

/** Explains an error the database gives a reason for; any other error gets the fallback text. */
export function describeLessonSaveError(error: unknown, fallback: string) {
  const message = typeof error === 'object' && error !== null && 'message' in error
    ? String(error.message)
    : String(error);

  if (message.includes('lesson_out_of_bounds')) return LESSON_OUT_OF_BOUNDS_MESSAGE;
  if (message.includes('lesson_time_conflict')) return LESSON_CONFLICT_MESSAGE;
  // The site is published at once, while the database is updated by hand and can lag behind it.
  if (message.includes('schema cache')) return OUTDATED_DATABASE_MESSAGE;
  return fallback;
}

/** `basePriceKopecks` is the price of 60 minutes, so a 90 minute lesson costs one and a half times as much. */
export function getLessonTotalPriceKopecks(lesson: Pick<Lesson, 'basePriceKopecks' | 'durationMinutes'>) {
  const totalPriceKopecks = (lesson.basePriceKopecks * lesson.durationMinutes) / 60;
  if (!Number.isInteger(totalPriceKopecks)) {
    throw new RangeError('Lesson total price must be a whole number of kopecks.');
  }
  return totalPriceKopecks;
}

/** Kopecks are shown only when the amount is not a whole number of units: `325 моры`, `487,50 моры`. */
export function formatPriceKopecks(priceKopecks: number) {
  const hasKopecks = priceKopecks % 100 !== 0;
  const priceFormatter = new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: hasKopecks ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return `${priceFormatter.format(priceKopecks / 100)} моры`;
}

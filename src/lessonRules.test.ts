import { describe, expect, it } from 'vitest';
import { createEmptyLesson } from './lessons';
import type { Lesson } from './types';
import {
  doLessonsOverlap,
  findLessonConflicts,
  formatPriceKopecks,
  getLessonEndTime,
  getLessonTotalPriceKopecks,
  isLessonWithinSchedule,
} from './lessonRules';

function lesson(overrides: Partial<Lesson> = {}): Lesson {
  return {
    ...createEmptyLesson('2026-08-10', '15:30'),
    id: 'lesson-1',
    student: 'Маша',
    subject: 'english',
    durationMinutes: 90,
    basePriceKopecks: 32_500,
    ...overrides,
  };
}

describe('lesson time rules', () => {
  it('calculates the end of 60 and 90 minute lessons', () => {
    expect(getLessonEndTime(lesson({ time: '15:30', durationMinutes: 60 }))).toBe('16:30');
    expect(getLessonEndTime(lesson({ time: '15:30', durationMinutes: 90 }))).toBe('17:00');
  });

  it('allows lessons ending at 21:00 and rejects later endings', () => {
    expect(isLessonWithinSchedule(lesson({ time: '19:30', durationMinutes: 90 }))).toBe(true);
    expect(isLessonWithinSchedule(lesson({ time: '20:00', durationMinutes: 90 }))).toBe(false);
    expect(isLessonWithinSchedule(lesson({ time: '20:30', durationMinutes: 60 }))).toBe(false);
  });

  it('allows adjacent intervals and rejects overlapping intervals', () => {
    const first = lesson({ id: 'first', time: '15:30', durationMinutes: 90 });
    expect(doLessonsOverlap(first, lesson({ id: 'adjacent', time: '17:00', durationMinutes: 60 }))).toBe(false);
    expect(doLessonsOverlap(first, lesson({ id: 'overlap', time: '16:00', durationMinutes: 60 }))).toBe(true);
  });

  it('ignores the same lesson id while editing and reports every series conflict', () => {
    const candidate = lesson({ id: 'edited' });
    const conflicts = findLessonConflicts(
      [candidate, lesson({ id: 'series-2', date: '2026-08-17' })],
      [
        lesson({ id: 'edited' }),
        lesson({ id: 'other-1', time: '16:00' }),
        lesson({ id: 'other-2', date: '2026-08-17', time: '16:30' }),
      ],
    );
    expect(conflicts.map(({ candidateId, conflictingLessonId }) => [candidateId, conflictingLessonId])).toEqual([
      ['edited', 'other-1'],
      ['series-2', 'other-2'],
    ]);
  });
});

describe('lesson price rules', () => {
  it('calculates 325 rubles for 90 minutes as exactly 487 rubles 50 kopecks', () => {
    expect(getLessonTotalPriceKopecks(lesson())).toBe(48_750);
    expect(formatPriceKopecks(48_750)).toBe('487,50 моры');
    expect(formatPriceKopecks(32_500)).toBe('325 моры');
  });

  it('rejects a duration total that cannot be represented in whole kopecks', () => {
    expect(() => getLessonTotalPriceKopecks(lesson({ basePriceKopecks: 1, durationMinutes: 90 }))).toThrow(
      new RangeError('Lesson total price must be a whole number of kopecks.'),
    );
  });
});

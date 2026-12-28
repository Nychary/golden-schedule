import { describe, expect, it } from 'vitest';
import {
  describeFreeDays,
  describeLessonStart,
  findFreeWindows,
  getWindowStarts,
  findNextLesson,
  findPreviousLesson,
  getLessonState,
  summarizeLessons,
} from './scheduleOverview';
import { createEmptyLesson } from './lessons';
import type { Lesson } from './types';

function lesson(overrides: Partial<Lesson>): Lesson {
  return {
    ...createEmptyLesson('2026-08-10', '10:00'),
    id: `${overrides.date ?? '2026-08-10'}-${overrides.time ?? '10:00'}`,
    student: 'Маша',
    subject: 'english',
    basePriceKopecks: 120_000,
    ...overrides,
  };
}

/** Monday, 10 August 2026. */
const at = (time: string, date = '2026-08-10') => ({
  date,
  minutes: Number(time.slice(0, 2)) * 60 + Number(time.slice(3)),
});

describe('schedule overview', () => {
  it('counts lessons, students and money of a period', () => {
    const summary = summarizeLessons([
      lesson({ student: 'Маша' }),
      lesson({ student: 'маша', time: '12:00', durationMinutes: 90 }),
      lesson({ student: 'Миша', subject: 'physics', time: '15:00' }),
    ]);

    expect(summary).toEqual({ lessonCount: 3, studentCount: 2, totalPriceKopecks: 420_000 });
  });

  it('keeps a lesson current until its last minute', () => {
    const longLesson = lesson({ time: '15:00', durationMinutes: 90 });

    expect(getLessonState(longLesson, at('14:59'))).toBe('upcoming');
    expect(getLessonState(longLesson, at('15:00'))).toBe('current');
    expect(getLessonState(longLesson, at('16:29'))).toBe('current');
    expect(getLessonState(longLesson, at('16:30'))).toBe('past');
    expect(getLessonState(longLesson, at('09:00', '2026-08-11'))).toBe('past');
    expect(getLessonState(longLesson, at('20:00', '2026-08-09'))).toBe('upcoming');
  });

  it('finds the lesson that is running or comes next, whatever the order of the list', () => {
    const morning = lesson({ time: '10:00' });
    const evening = lesson({ time: '18:00' });
    const tomorrow = lesson({ date: '2026-08-11', time: '09:00' });
    const lessons = [tomorrow, evening, morning];

    expect(findNextLesson(lessons, at('10:30'))).toBe(morning);
    expect(findNextLesson(lessons, at('11:00'))).toBe(evening);
    expect(findNextLesson(lessons, at('19:00'))).toBe(tomorrow);
    expect(findNextLesson(lessons, at('10:00', '2026-08-12'))).toBeUndefined();
  });

  it('finds the previous lesson of the same student and subject', () => {
    const current = lesson({ date: '2026-08-10', time: '15:00' });
    const lastWeek = lesson({ date: '2026-08-03', time: '15:00' });
    const lessons = [
      lesson({ date: '2026-07-27' }),
      lastWeek,
      lesson({ date: '2026-08-04', subject: 'physics' }),
      lesson({ date: '2026-08-05', student: 'Миша' }),
      current,
      lesson({ date: '2026-08-17' }),
    ];

    expect(findPreviousLesson(lessons, current)).toBe(lastWeek);
    expect(findPreviousLesson([current], current)).toBeUndefined();
  });

  it('lists free time of at least an hour between lessons', () => {
    const lessons = [
      lesson({ time: '14:30', durationMinutes: 90 }),
      lesson({ time: '10:00' }),
      lesson({ time: '11:30' }),
    ];

    expect(findFreeWindows(lessons)).toEqual([
      { from: '09:00', to: '10:00' },
      { from: '12:30', to: '14:30' },
      { from: '16:00', to: '21:00' },
    ]);
    expect(findFreeWindows([])).toEqual([{ from: '09:00', to: '21:00' }]);
  });

  it('stays within working hours when an old lesson does not', () => {
    expect(findFreeWindows([lesson({ time: '08:00' }), lesson({ time: '22:00' })])).toEqual([
      { from: '09:00', to: '21:00' },
    ]);
  });

  it('offers only the rest of a day that has begun, from the next half hour', () => {
    expect(findFreeWindows([lesson({ time: '15:00' })], 13 * 60 + 10)).toEqual([
      { from: '13:30', to: '15:00' },
      { from: '16:00', to: '21:00' },
    ]);
    expect(findFreeWindows([], 20 * 60 + 5)).toEqual([]);
    expect(findFreeWindows([], 7 * 60)).toEqual([{ from: '09:00', to: '21:00' }]);
  });

  it.each([
    [{ from: '09:00', to: '11:00' }, 60, ['09:00', '09:30', '10:00']],
    [{ from: '10:20', to: '12:10' }, 60, ['10:20', '10:30', '11:00']],
    [{ from: '09:00', to: '10:30' }, 90, ['09:00']],
    [{ from: '09:00', to: '10:00' }, 90, []],
  ])('lists where a lesson can start in %o when it takes %i minutes', (window, durationMinutes, starts) => {
    expect(getWindowStarts(window, durationMinutes)).toEqual(starts);
  });

  it('describes the free time of the days that are left', () => {
    const lessons = [
      lesson({ date: '2026-08-11', time: '10:00' }),
      ...Array.from({ length: 12 }, (_, hour) => (
        lesson({ date: '2026-08-12', time: `${String(hour + 9).padStart(2, '0')}:00` })
      )),
    ];
    const days = ['2026-08-09', '2026-08-10', '2026-08-11', '2026-08-12', '2026-08-13'];

    expect(describeFreeDays(lessons, days, at('18:40'))).toEqual([
      { day: '2026-08-10', windows: ['19:00–21:00'] },
      { day: '2026-08-11', windows: ['09:00–10:00', '11:00–21:00'] },
      { day: '2026-08-13', windows: ['весь день'] },
    ]);
  });

  it('says in words when a lesson starts', () => {
    const start = (time: string, date?: string) => describeLessonStart(lesson({ time: '15:00' }), at(time, date));

    expect(start('14:59')).toBe('через 1 мин');
    expect(start('14:00')).toBe('через 1 ч');
    expect(start('13:30')).toBe('через 1 ч 30 мин');
    expect(start('15:20')).toBe('идёт до 16:00');
    expect(start('20:00', '2026-08-09')).toBe('завтра в 15:00');
    expect(start('20:00', '2026-08-07')).toBe('пн, 10.08 в 15:00');
  });
});

import { describe, expect, it } from 'vitest';
import {
  collectFutureLessonPriceUpdates,
  getStudentBasePriceKopecks,
  synchronizeUpcomingLessonPrice,
} from './lessonPriceSync';
import { createEmptyLesson } from './lessons';
import type { Lesson, Student } from './types';

const maryam: Student = {
  id: 'student-maryam',
  firstName: 'Марьям',
  lastName: '',
  subject: 'english',
  pricePerLesson: 350,
};

function lesson(overrides: Partial<Lesson> = {}): Lesson {
  return {
    ...createEmptyLesson('2026-08-11', '12:00'),
    id: 'lesson-1',
    student: 'Марьям',
    subject: 'english',
    basePriceKopecks: 32_500,
    ...overrides,
  };
}

describe('future lesson price synchronization', () => {
  const now = new Date(2026, 7, 11, 12, 0, 30);

  it('treats the current minute and earlier starts as historical', () => {
    const maryamLesson = (time: string) => synchronizeUpcomingLessonPrice(lesson({ time }), [maryam], now);

    expect(maryamLesson('11:59').basePriceKopecks).toBe(32_500);
    expect(maryamLesson('12:00').basePriceKopecks).toBe(32_500);
    expect(maryamLesson('12:01').basePriceKopecks).toBe(35_000);
  });

  it('resolves a matched student price in kopecks', () => {
    expect(getStudentBasePriceKopecks([maryam], 'english', 'Марьям')).toBe(35_000);
    expect(getStudentBasePriceKopecks([maryam], 'physics', 'Марьям')).toBeUndefined();
  });

  it('accepts a zero price and rejects invalid student prices', () => {
    const zeroPriceStudent = { ...maryam, pricePerLesson: 0 };
    const fractionalPriceStudent = { ...maryam, pricePerLesson: 350.5 };
    const negativePriceStudent = { ...maryam, pricePerLesson: -350 };
    const infinitePriceStudent = { ...maryam, pricePerLesson: Infinity };

    expect(getStudentBasePriceKopecks([zeroPriceStudent], 'english', 'Марьям')).toBe(0);
    expect(getStudentBasePriceKopecks([fractionalPriceStudent], 'english', 'Марьям')).toBeUndefined();
    expect(getStudentBasePriceKopecks([negativePriceStudent], 'english', 'Марьям')).toBeUndefined();
    expect(getStudentBasePriceKopecks([infinitePriceStudent], 'english', 'Марьям')).toBeUndefined();

    const upcoming = lesson({ time: '13:00' });
    expect(synchronizeUpcomingLessonPrice(upcoming, [fractionalPriceStudent], now)).toBe(upcoming);
  });

  it('updates stale and zero future prices but preserves history', () => {
    const lessons = [
      lesson({ id: 'past', time: '11:00', basePriceKopecks: 32_500 }),
      lesson({ id: 'stale', time: '13:00', basePriceKopecks: 32_500 }),
      lesson({ id: 'zero', time: '14:00', basePriceKopecks: 0 }),
    ];

    expect(collectFutureLessonPriceUpdates(lessons, [maryam], now)).toEqual([
      { id: 'stale', basePriceKopecks: 35_000 },
      { id: 'zero', basePriceKopecks: 35_000 },
    ]);
    expect(synchronizeUpcomingLessonPrice(lessons[0], [maryam], now)).toBe(lessons[0]);
  });

  it('keeps the price of a lesson that is already paid', () => {
    const paid = lesson({ time: '13:00', isPaid: true });
    expect(collectFutureLessonPriceUpdates([paid], [maryam], now)).toEqual([]);
  });

  it('preserves a future lesson when no student matches', () => {
    const unmatched = lesson({ student: 'Неизвестный ученик', time: '13:00', basePriceKopecks: 12_300 });
    expect(synchronizeUpcomingLessonPrice(unmatched, [maryam], now)).toBe(unmatched);
    expect(collectFutureLessonPriceUpdates([unmatched], [maryam], now)).toEqual([]);
  });
});

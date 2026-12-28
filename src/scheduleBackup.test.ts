import { describe, expect, it } from 'vitest';
import { createEmptyLesson } from './lessons';
import { compareRecords, parseBackup, serializeBackup } from './scheduleBackup';
import type { Lesson, Student } from './types';

const lesson: Lesson = {
  ...createEmptyLesson('2026-08-10', '15:30'), id: 'lesson-1', student: 'Маша', basePriceKopecks: 50_000, isPaid: true,
};
const student: Student = { id: 'student-1', firstName: 'Маша', lastName: '', subject: 'english', pricePerLesson: 500 };
const createdAt = new Date(2026, 7, 11, 9, 5);

/** A correct file with one part replaced. */
function brokenBackup(changes: object) {
  return JSON.stringify({ ...JSON.parse(serializeBackup({ lessons: [lesson], students: [student] }, createdAt)), ...changes });
}

describe('schedule backup', () => {
  it('returns exactly what was saved', () => {
    const contents = { lessons: [lesson], students: [student] };
    expect(parseBackup(serializeBackup(contents, createdAt))).toEqual({ ...contents, createdAt });
  });

  it('reads a copy made before lessons had topics and marks', () => {
    // Fields without a value do not get into the file.
    const earlierLesson = { ...lesson, topic: undefined, homework: undefined, isHeld: undefined, isPaid: undefined };
    expect(parseBackup(brokenBackup({ lessons: [earlierLesson] })).lessons).toEqual([{ ...lesson, isPaid: false }]);
  });

  it.each([
    ['is not JSON', 'расписание', 'не резервная копия'],
    ['belongs to another program', JSON.stringify({ lessons: [], students: [] }), 'не резервная копия'],
    ['comes from a newer version', brokenBackup({ version: 2 }), 'более новой версии'],
    ['has no lessons', brokenBackup({ lessons: undefined }), 'повреждён'],
    ['has a lesson without a date', brokenBackup({ lessons: [{ ...lesson, date: '2026-02-30' }] }), 'повреждён'],
    ['has an impossible time', brokenBackup({ lessons: [{ ...lesson, time: '25:00' }] }), 'повреждён'],
    ['has an unknown duration', brokenBackup({ lessons: [{ ...lesson, durationMinutes: 45 }] }), 'повреждён'],
    ['has a price that gives a part of a kopeck', brokenBackup({ lessons: [{ ...lesson, durationMinutes: 90, basePriceKopecks: 33 }] }), 'повреждён'],
    ['has a negative price', brokenBackup({ students: [{ ...student, pricePerLesson: -5 }] }), 'повреждён'],
    ['has a mark that is not a mark', brokenBackup({ lessons: [{ ...lesson, isHeld: 'нет' }] }), 'повреждён'],
    ['repeats a record', brokenBackup({ lessons: [lesson, lesson] }), 'повреждён'],
  ])('refuses a file that %s', (_description, text, message) => {
    expect(() => parseBackup(text)).toThrow(message);
  });

  it('counts what restoring adds, changes and removes', () => {
    const stored = [lesson, { ...lesson, id: 'extra' }, { ...lesson, id: 'edited', note: 'новая' }];
    const copied = [lesson, { ...lesson, id: 'edited' }, { ...lesson, id: 'lost' }];
    expect(compareRecords(stored, copied)).toEqual({ added: 1, changed: 1, removed: 1 });
  });
});

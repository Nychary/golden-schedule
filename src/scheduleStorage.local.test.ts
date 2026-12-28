import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyLesson } from './lessons';

vi.mock('./supabaseClient', () => ({ supabase: null }));

import {
  createLessons,
  loadLessons,
  loadStudents,
  MissingRecordError,
  removeStudent,
  restoreSchedule,
  saveStudentPrice,
  updateLessons,
} from './scheduleStorage';
import type { Lesson } from './types';

const LESSONS_KEY = 'tutor-scheduler-lessons-v1';
const STUDENTS_KEY = 'tutor-scheduler-students-v1';

function installLocalStorage(entries: Record<string, string>) {
  const storage = new Map(Object.entries(entries));
  vi.stubGlobal('localStorage', {
    clear: vi.fn(() => storage.clear()),
    getItem: vi.fn((key: string) => storage.get(key) ?? null),
    removeItem: vi.fn((key: string) => storage.delete(key)),
    setItem: vi.fn((key: string, value: string) => storage.set(key, value)),
  });
}

beforeEach(() => {
  installLocalStorage({
    [STUDENTS_KEY]: JSON.stringify([{
      id: 'legacy-student', firstName: 'Маша', lastName: '', subject: 'english', pricePerLesson: 325,
    }]),
    [LESSONS_KEY]: JSON.stringify([{
      id: 'legacy-lesson', student: 'Маша', subject: 'english', date: '2026-08-10', time: '15:30', note: '',
    }]),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it('normalizes legacy local lessons using the matching student tariff', async () => {
  await expect(loadLessons()).resolves.toEqual([
    expect.objectContaining({
      id: 'legacy-lesson',
      durationMinutes: 60,
      basePriceKopecks: 32_500,
    }),
  ]);
});

it('persists a legacy price snapshot before the matching student is removed', async () => {
  await expect(loadLessons()).resolves.toEqual([
    expect.objectContaining({ id: 'legacy-lesson', basePriceKopecks: 32_500 }),
  ]);

  await removeStudent('legacy-student');

  await expect(loadLessons()).resolves.toEqual([
    expect.objectContaining({ id: 'legacy-lesson', basePriceKopecks: 32_500 }),
  ]);

  const lessonWrites = vi.mocked(localStorage.setItem).mock.calls.filter(([key]) => key === LESSONS_KEY);
  expect(lessonWrites).toHaveLength(1);
  expect(JSON.parse(lessonWrites[0][1])).toEqual([
    expect.objectContaining({
      id: 'legacy-lesson',
      durationMinutes: 60,
      basePriceKopecks: 32_500,
    }),
  ]);
});

it('rejects when persisting a normalized legacy lesson fails', async () => {
  const writeError = new DOMException('Quota exceeded', 'QuotaExceededError');
  vi.mocked(localStorage.setItem).mockImplementation((key: string) => {
    if (key === LESSONS_KEY) {
      throw writeError;
    }
  });

  await expect(loadLessons()).rejects.toBe(writeError);
});

it('keeps a zero fixed-price snapshot instead of replacing it with the current tariff', async () => {
  vi.mocked(localStorage.getItem).mockImplementation((key: string) => {
    if (key === LESSONS_KEY) {
      return JSON.stringify([{
        id: 'zero-price', student: 'Маша', subject: 'english', date: '2026-08-10', time: '15:30',
        durationMinutes: 60, basePriceKopecks: 0, note: '',
      }]);
    }
    if (key === STUDENTS_KEY) {
      return JSON.stringify([{
        id: 'legacy-student', firstName: 'Маша', lastName: '', subject: 'english', pricePerLesson: 325,
      }]);
    }
    return null;
  });

  await expect(loadLessons()).resolves.toEqual([
    expect.objectContaining({ id: 'zero-price', basePriceKopecks: 0 }),
  ]);
});

describe('changes in the local mode', () => {
  const stored = { ...createEmptyLesson('2026-08-10', '15:30'), id: 'stored', student: 'Даша' };

  beforeEach(async () => restoreSchedule({ lessons: [stored], students: await loadStudents() }));

  it('adds a lesson next to the stored ones and replaces values the types do not allow', async () => {
    await createLessons([
      { ...stored, id: 'new', durationMinutes: 45, basePriceKopecks: Infinity } as unknown as Lesson,
    ]);

    await expect(loadLessons()).resolves.toEqual([stored, { ...stored, id: 'new' }]);
  });

  it('changes only the given fields and does not bring back a deleted lesson', async () => {
    await expect(updateLessons([{ id: 'stored', isHeld: true }, { id: 'deleted', isHeld: true }]))
      .resolves.toEqual(['stored']);
    await expect(loadLessons()).resolves.toEqual([{ ...stored, isHeld: true }]);
  });

  it('changes the price of a stored student only', async () => {
    const [student] = await loadStudents();
    await saveStudentPrice(student.id, 700);

    expect((await loadStudents()).find(({ id }) => id === student.id)?.pricePerLesson).toBe(700);
    await expect(saveStudentPrice('deleted', 700)).rejects.toThrow(MissingRecordError);
  });
});

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('./supabaseClient', () => ({ supabase: null }));

import { loadLessons, removeStudent, saveLessons } from './scheduleStorage';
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

it('keeps a different local lesson that shares the edited lesson slot', async () => {
  vi.mocked(localStorage.getItem).mockImplementation((key: string) => {
    if (key === LESSONS_KEY) {
      return JSON.stringify([
        { id: 'keep-me', student: 'Даша', subject: 'english', date: '2026-08-10', time: '15:30', durationMinutes: 60, basePriceKopecks: 10_000, note: '' },
      ]);
    }
    return null;
  });

  await saveLessons([{
    id: 'edited', student: 'Маша', subject: 'english', date: '2026-08-10', time: '15:30',
    durationMinutes: 60, basePriceKopecks: 32_500, note: '',
  }]);

  const persisted = JSON.parse(vi.mocked(localStorage.setItem).mock.calls[0][1]);
  expect(persisted).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: 'keep-me' }),
    expect.objectContaining({ id: 'edited' }),
  ]));
});

it('normalizes invalid runtime values before a single local save is returned and persisted', async () => {
  const [saved] = await saveLessons([{
    id: 'invalid-local', student: 'Маша', subject: 'english', date: '2026-08-10', time: '15:30',
    durationMinutes: 45, basePriceKopecks: -10.5, note: '',
  } as unknown as Lesson]);

  expect(saved).toEqual(expect.objectContaining({ durationMinutes: 60, basePriceKopecks: 0 }));
  expect(JSON.parse(localStorage.getItem(LESSONS_KEY) ?? '[]')).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: 'invalid-local', durationMinutes: 60, basePriceKopecks: 0 }),
  ]));
});

it('fails closed instead of rounding a fractional price during a batch local save', async () => {
  const saved = await saveLessons([{
    id: 'invalid-local-batch', student: 'Маша', subject: 'english', date: '2026-08-10', time: '15:30',
    durationMinutes: 120, basePriceKopecks: 32_500.6, note: '',
  } as unknown as Lesson]);

  expect(saved).toEqual([expect.objectContaining({ durationMinutes: 60, basePriceKopecks: 0 })]);
  expect(JSON.parse(localStorage.getItem(LESSONS_KEY) ?? '[]')).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: 'invalid-local-batch', durationMinutes: 60, basePriceKopecks: 0 }),
  ]));
});

it('converts an infinite runtime price to zero before a local save is returned and persisted', async () => {
  const [saved] = await saveLessons([{
    id: 'infinite-local', student: 'Маша', subject: 'english', date: '2026-08-10', time: '15:30',
    durationMinutes: 60, basePriceKopecks: Infinity, note: '',
  } as unknown as Lesson]);

  expect(saved).toEqual(expect.objectContaining({ basePriceKopecks: 0 }));
  expect(JSON.parse(localStorage.getItem(LESSONS_KEY) ?? '[]')).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: 'infinite-local', basePriceKopecks: 0 }),
  ]));
});

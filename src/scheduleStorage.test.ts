import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lesson, Student } from './types';

const supabaseMocks = vi.hoisted(() => ({
  from: vi.fn(),
}));

vi.mock('./supabaseClient', () => ({
  supabase: {
    from: supabaseMocks.from,
  },
}));

import { loadLessons, loadStudents, removeStudent, saveLessons, saveStudent } from './scheduleStorage';

const student: Student = {
  id: 'student-1',
  firstName: 'Test',
  lastName: 'Student',
  subject: 'english',
  pricePerLesson: 1200,
};

function stubLocalStorage() {
  vi.stubGlobal('localStorage', {
    clear: vi.fn(),
    getItem: vi.fn(() => null),
    removeItem: vi.fn(),
    setItem: vi.fn(),
  });
}

describe('scheduleStorage online student operations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubLocalStorage();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reports Supabase student load errors instead of showing local fallback data', async () => {
    const loadError = new Error('load failed');
    const query = {
      data: null,
      error: loadError,
      order: vi.fn(() => query),
      select: vi.fn(() => query),
    };

    supabaseMocks.from.mockReturnValue(query);

    await expect(loadStudents()).rejects.toThrow('load failed');
  });

  it('reports Supabase student save errors instead of writing only to localStorage', async () => {
    const saveError = new Error('save failed');
    const single = vi.fn().mockResolvedValue({ data: null, error: saveError });
    const select = vi.fn(() => ({ single }));
    const upsert = vi.fn(() => ({ select }));

    supabaseMocks.from.mockReturnValue({ upsert });

    await expect(saveStudent(student)).rejects.toThrow('save failed');
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });

  it('reports Supabase student delete errors instead of deleting only from localStorage', async () => {
    const deleteError = new Error('delete failed');
    const eq = vi.fn().mockResolvedValue({ error: deleteError });
    const deleteFrom = vi.fn(() => ({ eq }));

    supabaseMocks.from.mockReturnValue({ delete: deleteFrom });

    await expect(removeStudent(student.id)).rejects.toThrow('delete failed');
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });
});

describe('scheduleStorage online lesson operations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubLocalStorage();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads duration and fixed price from Supabase lesson rows', async () => {
    const query = {
      data: [{
        id: 'lesson-1', student: 'Маша', subject: 'english' as const, lesson_date: '2026-08-10',
        lesson_time: '15:30:00', duration_minutes: 90, base_price_kopecks: 32_500, note: '',
      }],
      error: null,
      count: 1,
      order: vi.fn(() => query),
      range: vi.fn(() => query),
      select: vi.fn(() => query),
    };
    supabaseMocks.from.mockReturnValue(query);

    await expect(loadLessons()).resolves.toEqual([expect.objectContaining({
      durationMinutes: 90,
      basePriceKopecks: 32_500,
    })]);
  });

  it.each([1000, 400])('loads every lesson when the server returns at most %i rows per request', async (serverRowLimit) => {
    const rows = Array.from({ length: 2300 }, (_, index) => ({
      id: `lesson-${index}`, student: 'Маша', subject: 'english' as const, lesson_date: '2026-08-10',
      lesson_time: '15:30:00', duration_minutes: 60, base_price_kopecks: 0, note: '',
    }));
    supabaseMocks.from.mockImplementation(() => {
      let offset = 0;
      const query = {
        select: () => query,
        order: () => query,
        range: (from: number) => {
          offset = from;
          return query;
        },
        then: (resolve: (result: unknown) => void) => resolve({
          data: rows.slice(offset, offset + serverRowLimit), error: null, count: rows.length,
        }),
      };
      return query;
    });

    const lessons = await loadLessons();

    expect(lessons).toHaveLength(rows.length);
    expect(new Set(lessons.map((lesson) => lesson.id)).size).toBe(rows.length);
  });

  it('fails closed when a 90 minute Supabase row has an odd-kopek price snapshot', async () => {
    const query = {
      data: [{
        id: 'corrupt-price', student: 'Маша', subject: 'english' as const, lesson_date: '2026-08-10',
        lesson_time: '15:30:00', duration_minutes: 90, base_price_kopecks: 1, note: '',
      }],
      error: null,
      count: 1,
      order: vi.fn(() => query),
      range: vi.fn(() => query),
      select: vi.fn(() => query),
    };
    supabaseMocks.from.mockReturnValue(query);

    await expect(loadLessons()).resolves.toEqual([
      expect.objectContaining({ id: 'corrupt-price', durationMinutes: 90, basePriceKopecks: 0 }),
    ]);
  });

  it('saves a lesson series in one upsert with duration and fixed price', async () => {
    const rows = [
      { id: 'one', student: 'Маша', subject: 'english' as const, lesson_date: '2026-08-10', lesson_time: '15:30', duration_minutes: 90, base_price_kopecks: 32_500, note: '' },
      { id: 'two', student: 'Маша', subject: 'english' as const, lesson_date: '2026-08-17', lesson_time: '15:30', duration_minutes: 90, base_price_kopecks: 32_500, note: '' },
    ];
    const select = vi.fn().mockResolvedValue({ data: rows, error: null });
    const upsert = vi.fn(() => ({ select }));
    supabaseMocks.from.mockReturnValue({ upsert });

    await saveLessons(rows.map((row) => ({
      id: row.id, student: row.student, subject: 'english' as const, date: row.lesson_date,
      time: row.lesson_time, durationMinutes: 90 as const, basePriceKopecks: 32_500, note: '',
    })));

    expect(upsert).toHaveBeenCalledOnce();
    expect(upsert).toHaveBeenCalledWith(rows, { onConflict: 'id' });
  });

  it('saves one lesson without deleting another lesson in the same slot', async () => {
    const select = vi.fn().mockResolvedValue({
      data: [{
        id: 'lesson-1', student: 'Маша', subject: 'english', lesson_date: '2026-08-10',
        lesson_time: '15:30', duration_minutes: 60, base_price_kopecks: 32_500, note: '',
      }],
      error: null,
    });
    const upsert = vi.fn(() => ({ select }));
    const deleteFrom = vi.fn();
    supabaseMocks.from.mockReturnValue({ upsert, delete: deleteFrom });

    await saveLessons([{
      id: 'lesson-1', student: 'Маша', subject: 'english', date: '2026-08-10', time: '15:30',
      durationMinutes: 60, basePriceKopecks: 32_500, note: '',
    }]);

    expect(upsert).toHaveBeenCalledOnce();
    expect(deleteFrom).not.toHaveBeenCalled();
  });

  it('normalizes invalid runtime values in a single online save payload', async () => {
    const select = vi.fn().mockResolvedValue({
      data: [{
        id: 'invalid', student: 'Маша', subject: 'english', lesson_date: '2026-08-10',
        lesson_time: '15:30', duration_minutes: 60, base_price_kopecks: 0, note: '',
      }],
      error: null,
    });
    const upsert = vi.fn(() => ({ select }));
    supabaseMocks.from.mockReturnValue({ upsert });

    await saveLessons([{
      id: 'invalid', student: 'Маша', subject: 'english', date: '2026-08-10', time: '15:30',
      durationMinutes: 45, basePriceKopecks: -10.5, note: '',
    } as unknown as Lesson]);

    expect(upsert).toHaveBeenCalledWith([expect.objectContaining({
      duration_minutes: 60,
      base_price_kopecks: 0,
    })], { onConflict: 'id' });
  });

  it('fails closed instead of rounding a fractional price in a batch online save payload', async () => {
    const select = vi.fn().mockResolvedValue({ data: [], error: null });
    const upsert = vi.fn(() => ({ select }));
    supabaseMocks.from.mockReturnValue({ upsert });

    await saveLessons([{
      id: 'invalid-batch', student: 'Маша', subject: 'english', date: '2026-08-10', time: '15:30',
      durationMinutes: 120, basePriceKopecks: 32_500.6, note: '',
    } as unknown as Lesson]);

    expect(upsert).toHaveBeenCalledWith([expect.objectContaining({
      duration_minutes: 60,
      base_price_kopecks: 0,
    })], { onConflict: 'id' });
  });

  it('converts a string Infinity runtime price to zero in an online save payload', async () => {
    const select = vi.fn().mockResolvedValue({ data: [], error: null });
    const upsert = vi.fn(() => ({ select }));
    supabaseMocks.from.mockReturnValue({ upsert });

    await saveLessons([{
      id: 'infinite-online', student: 'Маша', subject: 'english', date: '2026-08-10', time: '15:30',
      durationMinutes: 60, basePriceKopecks: 'Infinity', note: '',
    } as unknown as Lesson]);

    expect(upsert).toHaveBeenCalledWith([expect.objectContaining({
      base_price_kopecks: 0,
    })], { onConflict: 'id' });
  });
});

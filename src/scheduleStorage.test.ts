import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyLesson } from './lessons';
import type { Lesson, Student } from './types';

const supabaseMocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('./supabaseClient', () => ({
  supabase: {
    from: supabaseMocks.from,
    rpc: supabaseMocks.rpc,
  },
}));

import {
  createLessons,
  createStudent,
  loadLessons,
  loadStudents,
  MissingRecordError,
  PartlySavedError,
  removeStudent,
  restoreSchedule,
  saveStudentPrice,
  updateLessons,
} from './scheduleStorage';

const student: Student = {
  id: 'student-1',
  firstName: 'Test',
  lastName: 'Student',
  subject: 'english',
  pricePerLesson: 1200,
};

function lesson(id: string, overrides: Partial<Lesson> = {}): Lesson {
  return { ...createEmptyLesson('2026-08-10', '15:30'), id, student: 'Маша', basePriceKopecks: 32_500, ...overrides };
}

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
    supabaseMocks.from.mockReturnValue({ insert: vi.fn().mockResolvedValue({ error: new Error('save failed') }) });

    await expect(createStudent(student)).rejects.toThrow('save failed');
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });

  it.each([
    ['stored', [{ id: student.id }], null],
    ['deleted on another device', [], MissingRecordError],
  ])('changes only the price of a student that is %s', async (_description, data, expectedError) => {
    const select = vi.fn().mockResolvedValue({ data, error: null });
    const eq = vi.fn(() => ({ select }));
    const update = vi.fn(() => ({ eq }));
    supabaseMocks.from.mockReturnValue({ update });

    const attempt = saveStudentPrice(student.id, 1300);
    await (expectedError ? expect(attempt).rejects.toThrow(expectedError) : attempt);

    expect(update).toHaveBeenCalledWith({ price_per_lesson: 1300 });
    expect(eq).toHaveBeenCalledWith('id', student.id);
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

  it('reads a database that does not have the later columns yet', async () => {
    const query = {
      data: [{
        id: 'lesson-1', student: 'Маша', subject: 'english' as const, lesson_date: '2026-08-10',
        lesson_time: '15:30:00', duration_minutes: 60, base_price_kopecks: 32_500, note: '',
      }],
      error: null,
      count: 1,
      order: vi.fn(() => query),
      range: vi.fn(() => query),
      select: vi.fn(() => query),
    };
    supabaseMocks.from.mockReturnValue(query);

    await expect(loadLessons()).resolves.toEqual([
      { ...lesson('lesson-1'), topic: '', homework: '', isHeld: false, isPaid: false },
    ]);
  });

  describe('adding lessons', () => {
    let insert: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      insert = vi.fn().mockResolvedValue({ error: null });
      supabaseMocks.from.mockReturnValue({ insert });
    });

    const row = {
      id: 'one', student: 'Маша', subject: 'english', lesson_date: '2026-08-10', lesson_time: '15:30',
      duration_minutes: 60, base_price_kopecks: 32_500, note: '',
    };

    it('stores a series in one request and leaves out columns that an old database lacks', async () => {
      await createLessons([lesson('one'), lesson('two')]);

      expect(insert).toHaveBeenCalledOnce();
      expect(insert).toHaveBeenCalledWith([row, { ...row, id: 'two' }]);
    });

    it('gives every row of a series the same columns when one lesson uses the later ones', async () => {
      await createLessons([lesson('one', { topic: 'Времена', isPaid: true }), lesson('two')]);

      expect(insert).toHaveBeenCalledWith([
        { ...row, topic: 'Времена', is_paid: true },
        { ...row, id: 'two', topic: '', is_paid: false },
      ]);
    });

    it.each([
      ['an unknown duration and a negative price', { durationMinutes: 45, basePriceKopecks: -10.5 }],
      ['a fractional price', { durationMinutes: 120, basePriceKopecks: 32_500.6 }],
      ['a price that is not a number', { basePriceKopecks: 'Infinity' }],
    ])('replaces %s instead of guessing', async (_description, broken) => {
      await createLessons([lesson('broken', broken as unknown as Partial<Lesson>)]);

      expect(insert).toHaveBeenCalledWith([
        expect.objectContaining({ duration_minutes: 60, base_price_kopecks: 0 }),
      ]);
    });
  });

  describe('changing lessons', () => {
    /** Answers like the database: with the ids it has among the requested ones. */
    function stubUpdate(storedIds?: string[]) {
      const requests: Array<{ row: unknown; ids: string[] }> = [];
      supabaseMocks.from.mockReturnValue({
        update: (row: unknown) => ({
          in: (_column: string, ids: string[]) => {
            requests.push({ row, ids });
            const data = ids.filter((id) => !storedIds || storedIds.includes(id)).map((id) => ({ id }));
            return { select: async () => ({ data, error: null }) };
          },
        }),
      });
      return requests;
    }

    it('sends only the changed fields, one request for equal changes', async () => {
      const requests = stubUpdate();

      await updateLessons([
        { id: 'one', basePriceKopecks: 35_000 },
        { id: 'two', time: '11:00', isHeld: true },
        { id: 'three', basePriceKopecks: 35_000 },
      ]);

      expect(requests).toEqual([
        { row: { base_price_kopecks: 35_000 }, ids: ['one', 'three'] },
        { row: { lesson_time: '11:00', is_held: true }, ids: ['two'] },
      ]);
    });

    it('splits a long list of ids, which travels in the address', async () => {
      const requests = stubUpdate();
      const ids = Array.from({ length: 250 }, (_, index) => `lesson-${index}`);

      await expect(updateLessons(ids.map((id) => ({ id, isPaid: true })))).resolves.toEqual(ids);

      expect(requests.map((request) => request.ids.length)).toEqual([100, 100, 50]);
    });

    it('tells apart a failure of everything and of a part', async () => {
      const select = vi.fn()
        .mockResolvedValueOnce({ data: [{ id: 'one' }], error: null })
        .mockResolvedValue({ data: null, error: new Error('offline') });
      supabaseMocks.from.mockReturnValue({ update: () => ({ in: () => ({ select }) }) });
      const updates = [{ id: 'one', basePriceKopecks: 1000 }, { id: 'two', basePriceKopecks: 2000 }];

      await expect(updateLessons(updates)).rejects.toThrow(PartlySavedError);
      await expect(updateLessons(updates)).rejects.toThrow('offline');
    });

    it('tells which lessons are still stored', async () => {
      stubUpdate(['one']);

      await expect(updateLessons([{ id: 'one', note: 'a' }, { id: 'deleted', note: 'b' }])).resolves.toEqual(['one']);
    });
  });

  it('restores everything in one database call and gives local records database ids', async () => {
    supabaseMocks.rpc.mockResolvedValue({ error: null });
    const storedId = '123e4567-e89b-42d3-a456-426614174000';

    await restoreSchedule({ lessons: [lesson(storedId), lesson('sample-1')], students: [student] });

    expect(supabaseMocks.rpc).toHaveBeenCalledOnce();
    const [name, contents] = supabaseMocks.rpc.mock.calls[0];
    expect(name).toBe('restore_schedule');
    expect(contents.p_lessons[0]).toMatchObject({ id: storedId, topic: '', is_held: false });
    expect(contents.p_lessons[1].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(contents.p_students[0]).toMatchObject({ first_name: 'Test', price_per_lesson: 1200 });
  });
});

// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyLesson, mergeLessonUpdates } from './lessons';
import type { Lesson, LessonChanges, Student } from './types';

const authMocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  unsubscribe: vi.fn(),
}));

const storageMocks = vi.hoisted(() => ({
  loadLessons: vi.fn(),
  loadStudents: vi.fn(),
  createLessons: vi.fn(),
  createStudent: vi.fn(),
  updateLessons: vi.fn(),
  saveStudentPrice: vi.fn(),
  removeLesson: vi.fn(),
}));

const accessMocks = vi.hoisted(() => ({
  loadCurrentAccessLevel: vi.fn(),
}));

vi.mock('./supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: authMocks.getSession,
      onAuthStateChange: authMocks.onAuthStateChange,
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
    },
  },
}));

vi.mock('./calendarDates', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./calendarDates')>()),
  getTodayIso: () => '2026-08-11',
}));

vi.mock('./scheduleStorage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./scheduleStorage')>();

  return {
    ...actual,
    loadLessons: storageMocks.loadLessons,
    loadStudents: storageMocks.loadStudents,
    createLessons: storageMocks.createLessons,
    createStudent: storageMocks.createStudent,
    updateLessons: storageMocks.updateLessons,
    // The tests answer with the changed student, so the mock gets the whole record.
    saveStudentPrice: (studentId: string, pricePerLesson: number) => storageMocks.saveStudentPrice({
      ...[maryam, nora].find(({ id }) => id === studentId),
      pricePerLesson,
    }),
    removeLesson: storageMocks.removeLesson,
  };
});

vi.mock('./accessControl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./accessControl')>();
  return {
    ...actual,
    loadCurrentAccessLevel: accessMocks.loadCurrentAccessLevel,
  };
});

import { App } from './App';

class TestResizeObserver implements ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const maryam: Student = {
  id: 'maryam',
  firstName: 'Maryam',
  lastName: 'K.',
  subject: 'english',
  pricePerLesson: 350,
};

const nora: Student = {
  id: 'nora',
  firstName: 'Nora',
  lastName: 'S.',
  subject: 'english',
  pricePerLesson: 400,
};

function lesson(overrides: Partial<Lesson>): Lesson {
  return {
    ...createEmptyLesson('2026-08-11', '13:00'),
    id: 'lesson',
    student: 'Maryam K.',
    subject: 'english',
    basePriceKopecks: 35_000,
    ...overrides,
  };
}

function deferred<Value>() {
  let resolve!: (value: Value) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<Value>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe('future lesson price synchronization', () => {
  let container: HTMLDivElement;
  let root: Root;

  async function renderApp() {
    await act(async () => {
      root.render(<App />);
    });
  }

  function findSlot(time: string, dateLabel?: string) {
    const slot = Array.from(container.querySelectorAll<HTMLButtonElement>('.slot')).find((candidate) =>
      candidate.getAttribute('aria-label')?.endsWith(`, ${time}`)
      && (!dateLabel || candidate.getAttribute('aria-label')?.includes(dateLabel)),
    );
    expect(slot).toBeDefined();
    return slot!;
  }

  async function moveFirstLessonTo(time: string, dateLabel?: string) {
    const lessonCard = container.querySelector<HTMLElement>('.lesson-card');
    expect(lessonCard).not.toBeNull();

    await act(async () => {
      lessonCard?.dispatchEvent(new Event('dragstart', { bubbles: true }));
    });
    await act(async () => {
      findSlot(time, dateLabel).dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    });
  }

  async function deleteFirstLesson() {
    const lessonCard = container.querySelector<HTMLElement>('.lesson-card');
    expect(lessonCard).not.toBeNull();
    await act(async () => lessonCard?.click());

    const deleteButton = document.body.querySelector<HTMLButtonElement>('.danger-actions .danger-button');
    expect(deleteButton).not.toBeNull();
    await act(async () => deleteButton?.click());
  }

  async function changeStudentPrice(price: string, studentName = 'Maryam K.') {
    const openStudentsButton = container.querySelector<HTMLButtonElement>('[title="Адепты"]');
    expect(openStudentsButton).not.toBeNull();
    await act(async () => openStudentsButton?.click());

    const studentItem = Array.from(document.body.querySelectorAll<HTMLLIElement>('.student-lists li')).find(
      (candidate) => candidate.textContent?.includes(studentName),
    );
    const priceInput = studentItem?.querySelector<HTMLInputElement>('.student-price-field input');
    expect(priceInput).toBeDefined();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(priceInput, price);
      priceInput!.dispatchEvent(new Event('input', { bubbles: true }));
      priceInput!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
  }

  async function openFutureLessonAndChooseStudent(studentName: string) {
    const futureSlot = Array.from(container.querySelectorAll<HTMLButtonElement>('.slot')).find((candidate) =>
      candidate.getAttribute('aria-label')?.includes('11 августа')
      && candidate.getAttribute('aria-label')?.endsWith(', 13:00'),
    );
    expect(futureSlot).toBeDefined();
    await act(async () => futureSlot?.click());
    const lessonForm = document.body.querySelector<HTMLFormElement>('.lesson-modal');
    expect(lessonForm).not.toBeNull();

    const studentSelect = lessonForm!.querySelector<HTMLOptionElement>(`option[value="${studentName}"]`)?.closest('select');
    expect(studentSelect).not.toBeNull();
    await act(async () => {
      studentSelect!.value = studentName;
      studentSelect!.dispatchEvent(new Event('change', { bubbles: true }));
    });
    return lessonForm!;
  }

  async function closeStudentManager() {
    const closeButton = document.body.querySelector<HTMLButtonElement>('.student-modal [title="Закрыть"]');
    expect(closeButton).not.toBeNull();
    await act(async () => closeButton?.click());
  }

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    globalThis.ResizeObserver = TestResizeObserver;
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 7, 11, 12, 0, 30));
    authMocks.getSession.mockReset().mockResolvedValue({
      data: { session: { user: { id: 'editor-1' } } },
    });
    authMocks.unsubscribe.mockReset();
    authMocks.onAuthStateChange.mockReset().mockReturnValue({
      data: { subscription: { unsubscribe: authMocks.unsubscribe } },
    });
    accessMocks.loadCurrentAccessLevel.mockReset().mockResolvedValue('editor');
    storageMocks.loadStudents.mockReset().mockResolvedValue([maryam]);
    storageMocks.loadLessons.mockReset().mockResolvedValue([
      lesson({ id: 'past', time: '11:00', basePriceKopecks: 32_500 }),
      lesson({ id: 'stale', time: '13:00', basePriceKopecks: 32_500 }),
      lesson({ id: 'zero', time: '14:00', basePriceKopecks: 0 }),
    ]);
    storageMocks.updateLessons.mockReset().mockImplementation(async (saved: Lesson[]) => saved);
    storageMocks.saveStudentPrice.mockReset();
    storageMocks.createLessons.mockReset().mockResolvedValue(undefined);
    storageMocks.createStudent.mockReset().mockResolvedValue(undefined);
    storageMocks.removeLesson.mockReset().mockResolvedValue(undefined);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('repairs only changed future lessons in one batch after editor data loads', async () => {
    await renderApp();

    await vi.waitFor(() => {
      expect(storageMocks.updateLessons).toHaveBeenCalledTimes(1);
    });
    expect(storageMocks.updateLessons).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'stale', basePriceKopecks: 35_000 }),
      expect.objectContaining({ id: 'zero', basePriceKopecks: 35_000 }),
    ]);
  });

  it('does not repair prices for a readonly user', async () => {
    accessMocks.loadCurrentAccessLevel.mockResolvedValue('readonly');

    await renderApp();

    await vi.waitFor(() => {
      expect(storageMocks.loadLessons).toHaveBeenCalledTimes(1);
      expect(storageMocks.loadStudents).toHaveBeenCalledTimes(1);
      expect(accessMocks.loadCurrentAccessLevel).toHaveBeenCalledTimes(1);
    });
    await act(async () => {});
    expect(storageMocks.updateLessons).not.toHaveBeenCalled();
  });

  it('updates matching future lessons after the student price is saved', async () => {
    storageMocks.loadStudents.mockResolvedValue([{ ...maryam, pricePerLesson: 325 }]);
    storageMocks.loadLessons.mockResolvedValue([
      lesson({ id: 'past', time: '11:00', basePriceKopecks: 32_500 }),
      lesson({ id: 'future', time: '13:00', basePriceKopecks: 32_500 }),
    ]);
    storageMocks.saveStudentPrice.mockImplementation(async (saved: Student) => {
      storageMocks.loadStudents.mockResolvedValue([saved]);
      return saved;
    });

    await renderApp();
    await changeStudentPrice('350');

    await vi.waitFor(() => expect(storageMocks.saveStudentPrice).toHaveBeenCalled());
    expect(storageMocks.updateLessons).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'future', basePriceKopecks: 35_000 }),
    ]);
    expect(storageMocks.updateLessons.mock.calls.flat(2)).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'past', basePriceKopecks: 35_000 })]),
    );
  });

  it('keeps the saved tariff visible and reports a future-lesson batch failure', async () => {
    storageMocks.loadStudents.mockResolvedValue([{ ...maryam, pricePerLesson: 325 }]);
    storageMocks.loadLessons.mockResolvedValue([
      lesson({ id: 'future', time: '13:00', basePriceKopecks: 32_500 }),
    ]);
    storageMocks.saveStudentPrice.mockImplementation(async (saved: Student) => {
      storageMocks.loadStudents.mockResolvedValue([saved]);
      return saved;
    });
    storageMocks.updateLessons.mockRejectedValueOnce(new Error('offline'));

    await renderApp();
    await changeStudentPrice('350');

    await vi.waitFor(() => {
      expect(container.querySelector('.status-message')?.textContent)
        .toBe('Цена ученика сохранена, но не удалось обновить будущие уроки. Обнови данные, чтобы повторить попытку.');
    });
    expect(storageMocks.saveStudentPrice).toHaveBeenCalledWith(
      expect.objectContaining({ pricePerLesson: 350 }),
    );
    expect(document.body.querySelector<HTMLInputElement>('.student-price-field input')?.value).toBe('350');
  });

  it('does not write lessons while a student price input is only being edited', async () => {
    storageMocks.loadStudents.mockResolvedValue([{ ...maryam, pricePerLesson: 325 }]);
    storageMocks.loadLessons.mockResolvedValue([
      lesson({ basePriceKopecks: 32_500 }),
    ]);

    await renderApp();
    const openStudentsButton = container.querySelector<HTMLButtonElement>('[title="Адепты"]');
    await act(async () => openStudentsButton?.click());
    const priceInput = document.body.querySelector<HTMLInputElement>('.student-price-field input');
    expect(priceInput).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(priceInput, '350');
      priceInput!.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(storageMocks.saveStudentPrice).not.toHaveBeenCalled();
    expect(storageMocks.updateLessons).not.toHaveBeenCalled();
  });

  it('rechecks the selected student price immediately before saving a future lesson', async () => {
    storageMocks.loadLessons.mockResolvedValue([]);
    storageMocks.loadStudents.mockResolvedValue([{ ...maryam, pricePerLesson: 325 }]);
    storageMocks.saveStudentPrice.mockImplementation(async (saved: Student) => {
      storageMocks.loadStudents.mockResolvedValue([saved]);
      return saved;
    });

    await renderApp();
    await openFutureLessonAndChooseStudent('Maryam K.');
    await changeStudentPrice('350');
    await vi.waitFor(() => expect(storageMocks.saveStudentPrice).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(storageMocks.loadStudents).toHaveBeenCalledTimes(2));
    await closeStudentManager();
    const lessonForm = document.body.querySelector<HTMLFormElement>('.lesson-modal');
    expect(lessonForm).not.toBeNull();
    await act(async () => {
      lessonForm!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    await vi.waitFor(() => {
      expect(storageMocks.createLessons).toHaveBeenCalledWith([
        expect.objectContaining({ student: 'Maryam K.', basePriceKopecks: 35_000 }),
      ]);
    });
  });

  it('waits for a pending student tariff save before a manual refresh reads both datasets', async () => {
    const studentSave = deferred<Student>();
    storageMocks.loadLessons.mockResolvedValue([
      lesson({ basePriceKopecks: 32_500 }),
    ]);
    storageMocks.loadStudents.mockResolvedValue([{ ...maryam, pricePerLesson: 325 }]);
    storageMocks.saveStudentPrice.mockImplementation((saved: Student) => studentSave.promise.then(() => {
      storageMocks.loadStudents.mockResolvedValue([saved]);
      return saved;
    }));

    await renderApp();
    await changeStudentPrice('400');
    await vi.waitFor(() => expect(storageMocks.saveStudentPrice).toHaveBeenCalledTimes(1));

    const refreshButton = container.querySelector<HTMLButtonElement>(
      '.calendar-toolbar .small-icon-button',
    );
    await act(async () => refreshButton?.click());
    expect(storageMocks.loadLessons).toHaveBeenCalledTimes(1);
    expect(storageMocks.loadStudents).toHaveBeenCalledTimes(1);

    await act(async () => studentSave.resolve({ ...maryam, pricePerLesson: 400 }));
    await vi.waitFor(() => {
      expect(storageMocks.updateLessons).toHaveBeenCalledWith([
        expect.objectContaining({ basePriceKopecks: 40_000 }),
      ]);
      expect(storageMocks.loadLessons).toHaveBeenCalledTimes(3);
    });
  });

  it('does not resurrect a lesson deleted while a tariff save is pending', async () => {
    const studentSave = deferred<Student>();
    let persistedLessons = [lesson({ id: 'future', basePriceKopecks: 32_500 })];
    storageMocks.loadLessons.mockImplementation(async () => persistedLessons);
    storageMocks.loadStudents.mockResolvedValue([{ ...maryam, pricePerLesson: 325 }]);
    storageMocks.saveStudentPrice.mockImplementation(() => studentSave.promise);
    storageMocks.removeLesson.mockImplementation(async (lessonId: string) => {
      persistedLessons = persistedLessons.filter((candidate) => candidate.id !== lessonId);
    });
    storageMocks.updateLessons.mockImplementation(async (updates: LessonChanges[]) => {
      persistedLessons = mergeLessonUpdates(persistedLessons, updates);
      return updates.map(({ id }) => id);
    });

    await renderApp();
    await changeStudentPrice('350');
    await vi.waitFor(() => expect(storageMocks.saveStudentPrice).toHaveBeenCalledTimes(1));

    await deleteFirstLesson();
    await vi.waitFor(() => expect(storageMocks.removeLesson).toHaveBeenCalledTimes(1));
    expect(persistedLessons).toEqual([]);

    await act(async () => studentSave.resolve({ ...maryam, pricePerLesson: 350 }));
    await vi.waitFor(() => expect(storageMocks.loadStudents).toHaveBeenCalledTimes(2));
    expect(persistedLessons).toEqual([]);
  });

  it('preserves a lesson move made while a tariff save is pending', async () => {
    const studentSave = deferred<Student>();
    let persistedLessons = [lesson({ id: 'future', basePriceKopecks: 32_500 })];
    storageMocks.loadLessons.mockImplementation(async () => persistedLessons);
    storageMocks.loadStudents.mockResolvedValue([{ ...maryam, pricePerLesson: 325 }]);
    storageMocks.saveStudentPrice.mockImplementation(() => studentSave.promise);
    storageMocks.updateLessons.mockImplementation(async (updates: LessonChanges[]) => {
      persistedLessons = mergeLessonUpdates(persistedLessons, updates);
      return updates.map(({ id }) => id);
    });

    await renderApp();
    await changeStudentPrice('350');
    await vi.waitFor(() => expect(storageMocks.saveStudentPrice).toHaveBeenCalledTimes(1));

    await moveFirstLessonTo('15:00', '11 августа');
    await vi.waitFor(() => {
      expect(persistedLessons).toEqual([
        expect.objectContaining({ id: 'future', time: '15:00', basePriceKopecks: 32_500 }),
      ]);
    });

    await act(async () => studentSave.resolve({ ...maryam, pricePerLesson: 350 }));
    await vi.waitFor(() => expect(storageMocks.loadStudents).toHaveBeenCalledTimes(2));
    expect(persistedLessons).toEqual([
      expect.objectContaining({ id: 'future', time: '15:00', basePriceKopecks: 35_000 }),
    ]);
  });

  it('revalidates the tariff when a historical lesson is moved into the future', async () => {
    storageMocks.loadLessons.mockResolvedValue([
      lesson({ id: 'historical', time: '11:00', basePriceKopecks: 32_500 }),
    ]);

    await renderApp();
    await vi.waitFor(() => expect(container.querySelector('.lesson-card')).not.toBeNull());
    await moveFirstLessonTo('15:00', '11 августа');

    await vi.waitFor(() => {
      expect(storageMocks.updateLessons).toHaveBeenCalledWith([
        expect.objectContaining({ id: 'historical', time: '15:00', basePriceKopecks: 35_000 }),
      ]);
    });
  });

  it('does not apply a rejected pending tariff when moving a lesson', async () => {
    const studentSave = deferred<Student>();
    let persistedLessons = [lesson({ id: 'historical', time: '11:00', basePriceKopecks: 32_500 })];
    storageMocks.loadLessons.mockImplementation(async () => persistedLessons);
    storageMocks.loadStudents.mockResolvedValue([{ ...maryam, pricePerLesson: 325 }]);
    storageMocks.saveStudentPrice.mockImplementation(() => studentSave.promise);
    storageMocks.updateLessons.mockImplementation(async (updates: LessonChanges[]) => {
      persistedLessons = mergeLessonUpdates(persistedLessons, updates);
      return updates.map(({ id }) => id);
    });

    await renderApp();
    await changeStudentPrice('350');
    await vi.waitFor(() => expect(storageMocks.saveStudentPrice).toHaveBeenCalledTimes(1));
    await moveFirstLessonTo('15:00', '11 августа');
    await vi.waitFor(() => expect(storageMocks.updateLessons).toHaveBeenCalledTimes(1));

    await act(async () => studentSave.reject(new Error('tariff rejected')));
    await vi.waitFor(() => {
      expect(container.querySelector('.status-message')?.textContent)
        .toContain('Не удалось сохранить цену адепта');
    });
    expect(persistedLessons).toEqual([
      expect.objectContaining({ id: 'historical', time: '15:00', basePriceKopecks: 32_500 }),
    ]);
  });

  it('does not apply a rejected pending tariff when saving a future lesson form', async () => {
    const studentSave = deferred<Student>();
    storageMocks.loadLessons.mockResolvedValue([]);
    storageMocks.loadStudents.mockResolvedValue([{ ...maryam, pricePerLesson: 325 }]);
    storageMocks.saveStudentPrice.mockImplementation(() => studentSave.promise);

    await renderApp();
    const lessonForm = await openFutureLessonAndChooseStudent('Maryam K.');
    await changeStudentPrice('350');
    await vi.waitFor(() => expect(storageMocks.saveStudentPrice).toHaveBeenCalledTimes(1));
    await closeStudentManager();
    await act(async () => {
      lessonForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await vi.waitFor(() => expect(storageMocks.createLessons).toHaveBeenCalledTimes(1));

    await act(async () => studentSave.reject(new Error('tariff rejected')));
    await vi.waitFor(() => {
      expect(container.querySelector('.status-message')?.textContent)
        .toContain('Не удалось сохранить цену адепта');
    });
    expect(storageMocks.createLessons).toHaveBeenCalledWith([
      expect.objectContaining({ student: 'Maryam K.', basePriceKopecks: 32_500 }),
    ]);
  });

  it('does not propagate another student rejected optimistic tariff', async () => {
    const maryamSave = deferred<Student>();
    const persistedStudents = [
      { ...maryam, pricePerLesson: 325 },
      nora,
    ];
    storageMocks.loadStudents.mockResolvedValue(persistedStudents);
    storageMocks.loadLessons.mockResolvedValue([
      lesson({ id: 'maryam-future', basePriceKopecks: 32_500 }),
      lesson({
        id: 'nora-future',
        student: 'Nora S.',
        time: '14:00',
        basePriceKopecks: 40_000,
      }),
    ]);
    storageMocks.saveStudentPrice.mockImplementation(async (saved: Student) => {
      if (saved.id === maryam.id) {
        return maryamSave.promise;
      }
      storageMocks.loadStudents.mockResolvedValue([
        persistedStudents[0],
        saved,
      ]);
      return saved;
    });

    await renderApp();
    await changeStudentPrice('350', 'Maryam K.');
    await changeStudentPrice('450', 'Nora S.');
    await vi.waitFor(() => expect(storageMocks.saveStudentPrice).toHaveBeenCalledTimes(1));

    await act(async () => maryamSave.reject(new Error('maryam tariff rejected')));
    await vi.waitFor(() => expect(storageMocks.saveStudentPrice).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(storageMocks.updateLessons).toHaveBeenCalled());

    const savedLessonUpdates = storageMocks.updateLessons.mock.calls.flatMap(([saved]) => saved);
    expect(savedLessonUpdates).toContainEqual(
      expect.objectContaining({ id: 'nora-future', basePriceKopecks: 45_000 }),
    );
    expect(savedLessonUpdates).not.toContainEqual(
      expect.objectContaining({ id: 'maryam-future', basePriceKopecks: 35_000 }),
    );
  });

  it('ignores an older refresh that finishes after a newer full refresh', async () => {
    const olderLessons = deferred<Lesson[]>();
    const olderStudents = deferred<Student[]>();
    const newerMaryam = { ...maryam, pricePerLesson: 400 };
    storageMocks.loadLessons
      .mockImplementationOnce(() => olderLessons.promise)
      .mockResolvedValueOnce([lesson({ id: 'stale', basePriceKopecks: 32_500 })]);
    storageMocks.loadStudents
      .mockImplementationOnce(() => olderStudents.promise)
      .mockResolvedValueOnce([newerMaryam]);

    await renderApp();
    await vi.waitFor(() => {
      expect(storageMocks.loadLessons).toHaveBeenCalledTimes(1);
      expect(storageMocks.loadStudents).toHaveBeenCalledTimes(1);
    });

    const refreshButton = container.querySelector<HTMLButtonElement>(
      '.calendar-toolbar .small-icon-button',
    );
    await act(async () => refreshButton?.click());
    await vi.waitFor(() => {
      expect(storageMocks.loadLessons).toHaveBeenCalledTimes(2);
      expect(storageMocks.loadStudents).toHaveBeenCalledTimes(2);
      expect(storageMocks.updateLessons).toHaveBeenCalledWith([
        expect.objectContaining({ id: 'stale', basePriceKopecks: 40_000 }),
      ]);
    });

    await act(async () => {
      olderLessons.resolve([lesson({ id: 'stale', basePriceKopecks: 32_500 })]);
      olderStudents.resolve([maryam]);
    });

    await vi.waitFor(() => expect(storageMocks.updateLessons).toHaveBeenCalledTimes(1));
  });

  it('persists the newer price batch last when refreshes overlap', async () => {
    const firstSave = deferred<Lesson[]>();
    const persistedBatches: Lesson[][] = [];
    storageMocks.updateLessons
      .mockImplementationOnce(() => firstSave.promise.then((saved) => {
        persistedBatches.push(saved);
        return saved;
      }))
      .mockImplementationOnce(async (saved: Lesson[]) => {
        persistedBatches.push(saved);
        return saved;
      });

    await renderApp();
    await vi.waitFor(() => expect(storageMocks.updateLessons).toHaveBeenCalledTimes(1));

    storageMocks.loadLessons.mockResolvedValue([
      lesson({ id: 'stale', basePriceKopecks: 32_500 }),
    ]);
    storageMocks.loadStudents.mockResolvedValue([{ ...maryam, pricePerLesson: 400 }]);
    const refreshButton = container.querySelector<HTMLButtonElement>(
      '.calendar-toolbar .small-icon-button',
    );
    await act(async () => refreshButton?.click());
    expect(storageMocks.loadLessons).toHaveBeenCalledTimes(1);

    await act(async () => {
      firstSave.resolve([
        lesson({ id: 'stale', basePriceKopecks: 35_000 }),
      ]);
    });
    await vi.waitFor(() => {
      expect(storageMocks.loadLessons).toHaveBeenCalledTimes(2);
      expect(storageMocks.loadStudents).toHaveBeenCalledTimes(2);
    });

    await vi.waitFor(() => expect(persistedBatches).toEqual([
      [expect.objectContaining({ id: 'stale', basePriceKopecks: 35_000 })],
      [expect.objectContaining({ id: 'stale', basePriceKopecks: 40_000 })],
    ]));
  });

  it('runs a user deletion after an already-started background price batch', async () => {
    const backgroundSave = deferred<Lesson[]>();
    const operations: string[] = [];
    storageMocks.updateLessons.mockImplementationOnce(() => backgroundSave.promise.then((saved) => {
      operations.push('background-save');
      return saved;
    }));
    storageMocks.removeLesson.mockImplementationOnce(async () => {
      operations.push('user-delete');
    });

    await renderApp();
    await vi.waitFor(() => expect(storageMocks.updateLessons).toHaveBeenCalledTimes(1));

    await deleteFirstLesson();
    expect(operations).toEqual([]);

    await act(async () => {
      backgroundSave.resolve([
        lesson({ id: 'stale', basePriceKopecks: 35_000 }),
      ]);
    });

    await vi.waitFor(() => expect(operations).toEqual([
      'background-save',
      'user-delete',
    ]));
  });

  it('runs a user lesson edit after an already-started background price batch', async () => {
    const backgroundSave = deferred<Lesson[]>();
    const operations: string[] = [];
    storageMocks.updateLessons
      .mockImplementationOnce(() => backgroundSave.promise.then((saved) => {
        operations.push('background-save');
        return saved;
      }))
      .mockImplementationOnce(async (saved: Lesson[]) => {
        operations.push('user-edit');
        return saved;
      });

    await renderApp();
    await vi.waitFor(() => expect(storageMocks.updateLessons).toHaveBeenCalledTimes(1));

    await moveFirstLessonTo('15:00');
    expect(operations).toEqual([]);

    await act(async () => {
      backgroundSave.resolve([
        lesson({ id: 'stale', basePriceKopecks: 35_000 }),
      ]);
    });

    await vi.waitFor(() => expect(operations).toEqual([
      'background-save',
      'user-edit',
    ]));
  });

  it('waits for a user lesson edit before starting a later full refresh', async () => {
    const userEdit = deferred<Lesson[]>();
    storageMocks.loadLessons
      .mockResolvedValueOnce([lesson({ id: 'stale', basePriceKopecks: 35_000 })])
      .mockResolvedValueOnce([lesson({ id: 'stale', time: '15:00', basePriceKopecks: 35_000 })])
      .mockResolvedValueOnce([lesson({ id: 'stale', time: '15:00', basePriceKopecks: 32_500 })]);
    storageMocks.loadStudents
      .mockResolvedValueOnce([maryam])
      .mockResolvedValueOnce([maryam]);
    storageMocks.updateLessons
      .mockImplementationOnce(() => userEdit.promise)
      .mockImplementationOnce(async (saved: Lesson[]) => saved);

    await renderApp();
    await vi.waitFor(() => expect(container.querySelector('.lesson-card')).not.toBeNull());

    await moveFirstLessonTo('15:00');
    await vi.waitFor(() => expect(storageMocks.updateLessons).toHaveBeenCalledTimes(1));

    const refreshButton = container.querySelector<HTMLButtonElement>(
      '.calendar-toolbar .small-icon-button',
    );
    await act(async () => refreshButton?.click());
    expect(storageMocks.loadLessons).toHaveBeenCalledTimes(1);

    await act(async () => {
      userEdit.resolve([lesson({ id: 'stale', time: '15:00', basePriceKopecks: 35_000 })]);
    });
    await vi.waitFor(() => {
      expect(storageMocks.loadLessons).toHaveBeenCalledTimes(3);
      expect(storageMocks.loadStudents).toHaveBeenCalledTimes(2);
      expect(storageMocks.updateLessons).toHaveBeenCalledTimes(2);
    });
    expect(storageMocks.updateLessons).toHaveBeenLastCalledWith([{ id: 'stale', basePriceKopecks: 35_000 }]);
  });

  it('keeps the reason of a failed change when the refresh it has overtaken is repeated', async () => {
    const refreshedLessons = deferred<Lesson[]>();
    storageMocks.loadLessons
      .mockResolvedValueOnce([lesson({})])
      .mockImplementationOnce(() => refreshedLessons.promise)
      .mockResolvedValue([lesson({})]);
    storageMocks.loadStudents.mockResolvedValue([maryam]);
    storageMocks.updateLessons.mockRejectedValue(new Error('offline'));

    await renderApp();
    await vi.waitFor(() => expect(container.querySelector('.lesson-card')).not.toBeNull());
    await act(async () => window.dispatchEvent(new Event('focus')));
    await moveFirstLessonTo('15:00');
    await act(async () => refreshedLessons.resolve([lesson({})]));

    await vi.waitFor(() => expect(storageMocks.loadLessons).toHaveBeenCalledTimes(3));
    expect(container.querySelector('.status-message')?.textContent).toContain('Не удалось перенести урок');
  });

  it('loads the students again when a saved lesson has overtaken their first load', async () => {
    const firstStudents = deferred<Student[]>();
    storageMocks.loadLessons
      .mockResolvedValueOnce([lesson({})])
      .mockResolvedValue([lesson({ time: '15:00' })]);
    storageMocks.loadStudents
      .mockImplementationOnce(() => firstStudents.promise)
      .mockResolvedValue([maryam]);
    storageMocks.updateLessons.mockImplementation(async (saved: Lesson[]) => saved);

    await renderApp();
    await vi.waitFor(() => expect(container.querySelector('.lesson-card')).not.toBeNull());
    await moveFirstLessonTo('15:00');
    await vi.waitFor(() => expect(storageMocks.loadLessons).toHaveBeenCalledTimes(2));
    await act(async () => firstStudents.resolve([maryam]));

    await act(async () => container.querySelector<HTMLButtonElement>('[title="Адепты"]')?.click());
    await vi.waitFor(() => {
      expect(document.body.querySelector('.student-lists')?.textContent).toContain('Maryam K.');
    });
  });

  it('unlocks the calendar as soon as a lesson is saved, before the schedule is reloaded', async () => {
    const savedLesson = deferred<Lesson[]>();
    storageMocks.loadLessons
      .mockResolvedValueOnce([lesson({ basePriceKopecks: 35_000 })])
      .mockReturnValueOnce(new Promise(() => undefined));
    storageMocks.loadStudents.mockResolvedValue([maryam]);
    storageMocks.updateLessons.mockImplementationOnce(() => savedLesson.promise);

    await renderApp();
    await vi.waitFor(() => expect(container.querySelector('.lesson-card')).not.toBeNull());
    await moveFirstLessonTo('15:00');
    expect(findSlot('10:00').disabled).toBe(true);

    await act(async () => savedLesson.resolve([lesson({})]));

    await vi.waitFor(() => expect(storageMocks.loadLessons).toHaveBeenCalledTimes(2));
    expect(findSlot('10:00').disabled).toBe(false);
    expect(container.querySelector('.lesson-card')?.textContent).toContain('15:00');
  });

  it('waits for a user deletion before starting a later full refresh', async () => {
    const userDelete = deferred<void>();
    storageMocks.loadLessons
      .mockResolvedValueOnce([lesson({ id: 'stale', basePriceKopecks: 35_000 })])
      .mockResolvedValueOnce([]);
    storageMocks.removeLesson.mockImplementationOnce(() => userDelete.promise);

    await renderApp();
    await vi.waitFor(() => expect(container.querySelector('.lesson-card')).not.toBeNull());

    await deleteFirstLesson();
    await vi.waitFor(() => expect(storageMocks.removeLesson).toHaveBeenCalledTimes(1));

    const refreshButton = container.querySelector<HTMLButtonElement>(
      '.calendar-toolbar .small-icon-button',
    );
    await act(async () => refreshButton?.click());
    expect(storageMocks.loadLessons).toHaveBeenCalledTimes(1);

    await act(async () => userDelete.resolve());
    await vi.waitFor(() => expect(storageMocks.loadLessons).toHaveBeenCalledTimes(2));
    expect(storageMocks.updateLessons).not.toHaveBeenCalled();
    expect(container.querySelector('.lesson-card')).toBeNull();
  });

  it('ignores a full refresh that finishes after a newer standalone lesson refresh', async () => {
    const olderFullLessons = deferred<Lesson[]>();
    const olderFullStudents = deferred<Student[]>();
    const movedLesson = lesson({ id: 'stale', time: '15:00', basePriceKopecks: 35_000 });
    storageMocks.loadLessons
      .mockResolvedValueOnce([lesson({ id: 'stale', basePriceKopecks: 35_000 })])
      .mockImplementationOnce(() => olderFullLessons.promise)
      .mockResolvedValueOnce([movedLesson])
      // The ignored refresh is repeated; its answer never comes, so it cannot hide a wrong lesson.
      .mockReturnValueOnce(new Promise(() => undefined));
    storageMocks.loadStudents
      .mockResolvedValueOnce([maryam])
      .mockImplementationOnce(() => olderFullStudents.promise);

    await renderApp();
    await vi.waitFor(() => expect(container.querySelector('.lesson-card')).not.toBeNull());

    const refreshButton = container.querySelector<HTMLButtonElement>(
      '.calendar-toolbar .small-icon-button',
    );
    await act(async () => refreshButton?.click());
    await vi.waitFor(() => expect(storageMocks.loadLessons).toHaveBeenCalledTimes(2));

    await moveFirstLessonTo('15:00');
    await vi.waitFor(() => expect(storageMocks.loadLessons).toHaveBeenCalledTimes(3));

    await act(async () => {
      olderFullLessons.resolve([lesson({ id: 'stale', time: '13:00', basePriceKopecks: 35_000 })]);
      olderFullStudents.resolve([maryam]);
    });

    await vi.waitFor(() => expect(storageMocks.loadLessons).toHaveBeenCalledTimes(4));
    expect(container.querySelector('.lesson-card')?.textContent).toContain('15:00');
  });

  it('does not restore stale session data or synchronize it after logout', async () => {
    const oldLessons = deferred<Lesson[]>();
    const oldStudents = deferred<Student[]>();
    const newLessons = deferred<Lesson[]>();
    const newStudents = deferred<Student[]>();
    let onAuthStateChange: ((event: string, session: unknown) => void) | undefined;
    authMocks.onAuthStateChange.mockImplementation((listener) => {
      onAuthStateChange = listener;
      return { data: { subscription: { unsubscribe: authMocks.unsubscribe } } };
    });
    storageMocks.loadLessons
      .mockImplementationOnce(() => oldLessons.promise)
      .mockImplementationOnce(() => newLessons.promise);
    storageMocks.loadStudents
      .mockImplementationOnce(() => oldStudents.promise)
      .mockImplementationOnce(() => newStudents.promise);

    await renderApp();
    await vi.waitFor(() => expect(storageMocks.loadLessons).toHaveBeenCalledTimes(1));

    await act(async () => onAuthStateChange?.('SIGNED_OUT', null));
    await act(async () => {
      oldLessons.resolve([lesson({ id: 'stale', basePriceKopecks: 32_500 })]);
      oldStudents.resolve([maryam]);
    });
    expect(container.querySelector('.login-shell')).not.toBeNull();

    await act(async () => onAuthStateChange?.('SIGNED_IN', { user: { id: 'editor-2' } }));
    await vi.waitFor(() => expect(storageMocks.loadLessons).toHaveBeenCalledTimes(2));
    expect(container.querySelector('.lesson-card')).toBeNull();
    expect(storageMocks.updateLessons).not.toHaveBeenCalled();

    await act(async () => {
      newLessons.resolve([lesson({ id: 'fresh', basePriceKopecks: 35_000 })]);
      newStudents.resolve([maryam]);
    });
    await vi.waitFor(() => expect(container.querySelector('.lesson-card')).not.toBeNull());
  });

  it('cancels a queued lesson deletion after logout', async () => {
    const backgroundSave = deferred<Lesson[]>();
    let onAuthStateChange: ((event: string, session: unknown) => void) | undefined;
    authMocks.onAuthStateChange.mockImplementation((listener) => {
      onAuthStateChange = listener;
      return { data: { subscription: { unsubscribe: authMocks.unsubscribe } } };
    });
    storageMocks.updateLessons.mockImplementationOnce(() => backgroundSave.promise);

    await renderApp();
    await vi.waitFor(() => expect(storageMocks.updateLessons).toHaveBeenCalledTimes(1));
    await deleteFirstLesson();
    expect(storageMocks.removeLesson).not.toHaveBeenCalled();

    await act(async () => onAuthStateChange?.('SIGNED_OUT', null));
    await act(async () => {
      backgroundSave.resolve([lesson({ id: 'stale', basePriceKopecks: 35_000 })]);
    });

    await vi.waitFor(() => expect(container.querySelector('.login-shell')).not.toBeNull());
    expect(storageMocks.removeLesson).not.toHaveBeenCalled();
  });

  it('clears user one data and reloads access and data for a direct user two session switch', async () => {
    const olderUserOneLessons = deferred<Lesson[]>();
    const olderUserOneStudents = deferred<Student[]>();
    const userTwoLessons = deferred<Lesson[]>();
    const userTwoStudents = deferred<Student[]>();
    let onAuthStateChange: ((event: string, session: unknown) => void) | undefined;
    authMocks.onAuthStateChange.mockImplementation((listener) => {
      onAuthStateChange = listener;
      return { data: { subscription: { unsubscribe: authMocks.unsubscribe } } };
    });
    accessMocks.loadCurrentAccessLevel
      .mockResolvedValueOnce('editor')
      .mockResolvedValueOnce('readonly');
    storageMocks.loadLessons
      .mockResolvedValueOnce([lesson({ id: 'user-one', basePriceKopecks: 35_000 })])
      .mockImplementationOnce(() => olderUserOneLessons.promise)
      .mockImplementationOnce(() => userTwoLessons.promise);
    storageMocks.loadStudents
      .mockResolvedValueOnce([maryam])
      .mockImplementationOnce(() => olderUserOneStudents.promise)
      .mockImplementationOnce(() => userTwoStudents.promise);

    await renderApp();
    await vi.waitFor(() => expect(container.querySelector('.lesson-card')).not.toBeNull());

    const refreshButton = container.querySelector<HTMLButtonElement>(
      '.calendar-toolbar .small-icon-button',
    );
    await act(async () => refreshButton?.click());
    await vi.waitFor(() => expect(storageMocks.loadLessons).toHaveBeenCalledTimes(2));

    await act(async () => onAuthStateChange?.('SIGNED_IN', { user: { id: 'editor-2' } }));
    await vi.waitFor(() => {
      expect(accessMocks.loadCurrentAccessLevel).toHaveBeenCalledTimes(2);
      expect(storageMocks.loadLessons).toHaveBeenCalledTimes(3);
    });
    expect(container.querySelector('.lesson-card')).toBeNull();

    await act(async () => {
      olderUserOneLessons.resolve([lesson({ id: 'user-one-stale', basePriceKopecks: 32_500 })]);
      olderUserOneStudents.resolve([maryam]);
    });
    expect(storageMocks.updateLessons).not.toHaveBeenCalled();

    await act(async () => {
      userTwoLessons.resolve([lesson({ id: 'user-two', basePriceKopecks: 32_500 })]);
      userTwoStudents.resolve([maryam]);
    });
    await vi.waitFor(() => expect(container.querySelector('.lesson-card')).not.toBeNull());
    expect(storageMocks.updateLessons).not.toHaveBeenCalled();
  });

  it('clears lesson loading when a newer student refresh invalidates its data snapshot', async () => {
    const olderLessons = deferred<Lesson[]>();
    storageMocks.loadLessons.mockImplementationOnce(() => olderLessons.promise);
    storageMocks.createStudent.mockResolvedValue(undefined);

    await renderApp();
    await vi.waitFor(() => expect(container.querySelector<HTMLButtonElement>('[title="Адепты"]')).not.toBeNull());

    const openStudentsButton = container.querySelector<HTMLButtonElement>('[title="Адепты"]');
    await act(async () => openStudentsButton?.click());
    const studentForm = document.body.querySelector<HTMLFormElement>('.student-form');
    const firstName = studentForm?.querySelector<HTMLInputElement>('input');
    expect(firstName).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(firstName, 'Nora');
      firstName!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      studentForm?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await vi.waitFor(() => expect(storageMocks.createStudent).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(storageMocks.loadStudents).toHaveBeenCalledTimes(2));

    await act(async () => {
      olderLessons.resolve([lesson({ id: 'late', basePriceKopecks: 35_000 })]);
    });
    await vi.waitFor(() => expect(container.querySelector('.calendar-state')).toBeNull());
  });

  it('shows a sync error without looping and retries after manual refresh', async () => {
    storageMocks.updateLessons
      .mockRejectedValueOnce(new Error('offline'))
      .mockImplementationOnce(async (saved: Lesson[]) => saved);

    await renderApp();

    await vi.waitFor(() => {
      expect(container.querySelector('.status-message')?.textContent)
        .toBe('Не удалось обновить цены будущих уроков. Обнови данные, чтобы повторить попытку.');
    });
    expect(storageMocks.updateLessons).toHaveBeenCalledTimes(1);

    const refreshButton = container.querySelector<HTMLButtonElement>(
      '.calendar-toolbar .small-icon-button',
    );
    await act(async () => refreshButton?.click());
    await vi.waitFor(() => expect(storageMocks.updateLessons).toHaveBeenCalledTimes(2));
  });
});

// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lesson, Student } from './types';

const storageMocks = vi.hoisted(() => ({
  loadLessons: vi.fn(),
  loadStudents: vi.fn(),
  saveLessons: vi.fn(),
}));

vi.mock('./supabaseClient', () => ({
  supabase: null,
}));

vi.mock('./calendarDates', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./calendarDates')>()),
  getTodayIso: () => '2026-08-10',
}));

vi.mock('./scheduleStorage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./scheduleStorage')>();

  return {
    ...actual,
    loadLessons: storageMocks.loadLessons,
    loadStudents: storageMocks.loadStudents,
    saveLessons: storageMocks.saveLessons,
  };
});

import { App } from './App';

const anna: Student = {
  id: 'student-anna',
  firstName: 'Анна',
  lastName: '',
  subject: 'english',
  pricePerLesson: 325,
};

const boris: Student = {
  id: 'student-boris',
  firstName: 'Борис',
  lastName: '',
  subject: 'english',
  pricePerLesson: 450,
};

function lesson(overrides: Partial<Lesson> = {}): Lesson {
  return {
    id: 'lesson-1',
    student: 'Анна',
    subject: 'english',
    date: '2026-08-10',
    time: '09:00',
    durationMinutes: 60,
    basePriceKopecks: 30_000,
    note: '',
    ...overrides,
  };
}

describe('lesson editing', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 7, 10, 10, 0, 30));
    localStorage.clear();
    storageMocks.loadLessons.mockReset().mockResolvedValue([]);
    storageMocks.loadStudents.mockReset().mockResolvedValue([anna]);
    storageMocks.saveLessons.mockReset().mockImplementation(async (savedLessons: Lesson[]) => savedLessons);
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

  async function renderApp() {
    await act(async () => {
      root.render(<App />);
    });
  }

  async function openFirstSlot() {
    const slot = container.querySelector<HTMLButtonElement>('.slot');
    expect(slot).not.toBeNull();

    await act(async () => {
      slot?.click();
    });

    const modal = document.body.querySelector<HTMLFormElement>('.lesson-modal');
    expect(modal).not.toBeNull();
    return modal!;
  }

  async function chooseStudent(modal: HTMLFormElement, studentName: string) {
    const studentOption = modal.querySelector<HTMLOptionElement>(`option[value="${studentName}"]`);
    const studentSelect = studentOption?.closest('select');
    expect(studentSelect).not.toBeNull();

    await act(async () => {
      studentSelect!.value = studentName;
      studentSelect!.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  async function chooseRadio(modal: HTMLFormElement, name: string, value: string) {
    const input = modal.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`);
    expect(input).not.toBeNull();

    await act(async () => {
      input!.click();
    });
  }

  async function submit(modal: HTMLFormElement) {
    await act(async () => {
      modal.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
  }

  async function setStartHour(modal: HTMLFormElement, hour: string) {
    const hourSelect = modal.querySelector<HTMLSelectElement>('.time-fieldset select');
    expect(hourSelect).not.toBeNull();

    await act(async () => {
      hourSelect!.value = hour;
      hourSelect!.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  function findSlot(time: string) {
    const slot = Array.from(container.querySelectorAll<HTMLButtonElement>('.slot')).find((candidate) =>
      candidate.getAttribute('aria-label')?.endsWith(`, ${time}`),
    );
    expect(slot).toBeDefined();
    return slot!;
  }

  async function dragFirstLessonTo(time: string) {
    const lessonCard = container.querySelector<HTMLElement>('.lesson-card');
    expect(lessonCard).not.toBeNull();

    await act(async () => {
      lessonCard!.dispatchEvent(new Event('dragstart', { bubbles: true }));
    });
    await act(async () => {
      findSlot(time).dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    });
  }

  it('creates a 90 minute lesson with the selected student price snapshot', async () => {
    await renderApp();
    const modal = await openFirstSlot();
    const durationInputs = Array.from(modal.querySelectorAll<HTMLInputElement>('input[name="lesson-duration"]'));
    expect(durationInputs.map((input) => input.value)).toEqual(['60', '90']);
    expect(durationInputs[0]?.checked).toBe(true);
    await chooseStudent(modal, 'Анна');
    await chooseRadio(modal, 'lesson-duration', '90');
    await submit(modal);

    expect(storageMocks.saveLessons).toHaveBeenCalledTimes(1);
    expect(storageMocks.saveLessons).toHaveBeenCalledWith([
      expect.objectContaining({ durationMinutes: 90, basePriceKopecks: 32_500 }),
    ]);
  });

  it('keeps the saved price when only duration changes', async () => {
    storageMocks.loadLessons.mockResolvedValue([lesson()]);
    storageMocks.loadStudents.mockResolvedValue([{ ...anna, pricePerLesson: 400 }]);

    await renderApp();
    const modal = await openFirstSlot();
    await chooseRadio(modal, 'lesson-duration', '90');
    await submit(modal);

    expect(storageMocks.saveLessons).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'lesson-1', durationMinutes: 90, basePriceKopecks: 30_000 }),
    ]);
  });

  it('takes a new price snapshot when the student changes', async () => {
    storageMocks.loadLessons.mockResolvedValue([lesson()]);
    storageMocks.loadStudents.mockResolvedValue([anna, boris]);

    await renderApp();
    const modal = await openFirstSlot();
    await chooseStudent(modal, 'Борис');
    await submit(modal);

    expect(storageMocks.saveLessons).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'lesson-1', student: 'Борис', basePriceKopecks: 45_000 }),
    ]);
  });

  it('saves all 26 weekly lessons in one atomic storage call', async () => {
    await renderApp();
    const modal = await openFirstSlot();
    await chooseStudent(modal, 'Анна');
    await chooseRadio(modal, 'lesson-repeat', 'weekly');
    await submit(modal);

    expect(storageMocks.saveLessons).toHaveBeenCalledTimes(1);
    expect(storageMocks.saveLessons.mock.calls[0]?.[0]).toHaveLength(26);
  });

  it('rejects a whole recurring series and lists all conflicting dates', async () => {
    storageMocks.loadLessons.mockResolvedValue([
      lesson({ id: 'conflict-1', time: '09:30', basePriceKopecks: 32_500 }),
      lesson({ id: 'conflict-1b', time: '09:45', basePriceKopecks: 32_500 }),
      lesson({ id: 'conflict-2', date: '2026-08-17', time: '09:15', basePriceKopecks: 32_500 }),
    ]);

    await renderApp();
    const modal = await openFirstSlot();
    await chooseStudent(modal, 'Анна');
    await chooseRadio(modal, 'lesson-repeat', 'weekly');
    await submit(modal);

    expect(storageMocks.saveLessons).not.toHaveBeenCalled();
    expect(document.body.querySelector('.lesson-modal')).not.toBeNull();
    const errorText = document.body.querySelector('.lesson-editor-error')?.textContent ?? '';
    expect(errorText).toContain('10.08.2026 09:00');
    expect(errorText).toContain('17.08.2026 09:00');
    expect(errorText.match(/10\.08\.2026/g)).toHaveLength(1);
  });

  it('keeps the modal open when a 90 minute lesson would end after 21:00', async () => {
    await renderApp();
    const modal = await openFirstSlot();
    await chooseStudent(modal, 'Анна');
    await chooseRadio(modal, 'lesson-duration', '90');
    await setStartHour(modal, '20');
    await submit(modal);

    expect(storageMocks.saveLessons).not.toHaveBeenCalled();
    expect(document.body.querySelector('.lesson-modal')).not.toBeNull();
    expect(document.body.querySelector('.lesson-editor-error')?.textContent).toContain('21:00');
  });

  it.each([
    ['cleared', ''],
    ['given a five-digit year', '12026-08-10'],
  ])('keeps the editor usable and refuses to save when the date is %s', async (_description, date) => {
    await renderApp();
    const modal = await openFirstSlot();
    await chooseStudent(modal, 'Анна');
    const dateInput = modal.querySelector<HTMLInputElement>('input[type="date"]')!;

    await act(async () => {
      // happy-dom sanitizes the value setter, so the raw browser value is injected directly.
      Object.defineProperty(dateInput, 'value', { configurable: true, value: date, writable: true });
      dateInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(document.body.querySelector('.lesson-modal')).not.toBeNull();
    await submit(modal);

    expect(storageMocks.saveLessons).not.toHaveBeenCalled();
    expect(document.body.querySelector('.lesson-editor-error')?.textContent).toContain('дату');
  });

  it('moves a historical lesson into the future with its duration and current tariff', async () => {
    storageMocks.loadLessons.mockResolvedValue([lesson({ durationMinutes: 90, basePriceKopecks: 30_000 })]);
    await renderApp();
    await dragFirstLessonTo('11:00');

    expect(storageMocks.saveLessons).toHaveBeenCalledWith([
      expect.objectContaining({
        id: 'lesson-1',
        time: '11:00',
        durationMinutes: 90,
        basePriceKopecks: 32_500,
      }),
    ]);
  });

  it('rejects moving a 90 minute lesson past the schedule boundary', async () => {
    storageMocks.loadLessons.mockResolvedValue([lesson({ durationMinutes: 90 })]);
    await renderApp();
    await dragFirstLessonTo('20:00');

    expect(storageMocks.saveLessons).not.toHaveBeenCalled();
    expect(container.querySelector('.status-message')?.textContent).toContain('21:00');
  });

  it('rejects moving a lesson onto an overlapping interval', async () => {
    storageMocks.loadLessons.mockResolvedValue([
      lesson(),
      lesson({ id: 'lesson-2', time: '11:30', basePriceKopecks: 32_500 }),
    ]);
    await renderApp();
    await dragFirstLessonTo('11:00');

    expect(storageMocks.saveLessons).not.toHaveBeenCalled();
    expect(container.querySelector('.status-message')?.textContent).toContain('другой урок');
  });

  it.each([
    ['lesson_out_of_bounds', '21:00'],
    ['lesson_time_conflict', 'другой урок'],
  ])('shows a specific message for the %s storage error', async (storageError, expectedMessage) => {
    storageMocks.saveLessons.mockRejectedValueOnce({ message: storageError });
    await renderApp();
    const modal = await openFirstSlot();
    await chooseStudent(modal, 'Анна');
    await submit(modal);

    expect(container.querySelector('.status-message')?.textContent).toContain(expectedMessage);
  });
});

// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccessLevel } from './accessControl';
import { createEmptyLesson, mergeLessonUpdates } from './lessons';
import type { Lesson, LessonChanges, Student } from './types';

const accessMocks = vi.hoisted(() => ({ loadCurrentAccessLevel: vi.fn() }));
const storageMocks = vi.hoisted(() => ({
  loadLessons: vi.fn(),
  loadStudents: vi.fn(),
  updateLessons: vi.fn(),
  restoreSchedule: vi.fn(),
}));
const downloadMock = vi.hoisted(() => vi.fn());

vi.mock('./supabaseClient', () => ({ supabase: null }));

vi.mock('./calendarDates', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./calendarDates')>()),
  getTodayIso: () => '2026-08-12',
}));

vi.mock('./accessControl', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./accessControl')>()),
  ...accessMocks,
}));

vi.mock('./scheduleStorage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./scheduleStorage')>()),
  ...storageMocks,
}));

vi.mock('./downloadFile', () => ({ downloadFile: downloadMock }));

import { App } from './App';
import { serializeBackup } from './scheduleBackup';
import { PartlySavedError } from './scheduleStorage';

function lesson(id: string, date: string, time: string, overrides: Partial<Lesson> = {}): Lesson {
  return { ...createEmptyLesson(date, time), id, student: 'Анна', basePriceKopecks: 100_000, ...overrides };
}

/** The clock stands at Wednesday, 12 August 2026, 13:30. */
const lessons = [
  lesson('july', '2026-07-29', '10:00', { isHeld: true }),
  lesson('held', '2026-08-05', '10:00', { isHeld: true, topic: 'Past Simple', homework: 'Стр. 5' }),
  lesson('paid', '2026-08-05', '15:00', { student: 'Борис', subject: 'physics', isHeld: true, isPaid: true }),
  lesson('morning', '2026-08-12', '10:00'),
  lesson('evening', '2026-08-12', '18:00', { durationMinutes: 90 }),
];

const students: Student[] = [
  { id: 'anna', firstName: 'Анна', lastName: 'Королёва', subject: 'english', pricePerLesson: 1000 },
  { id: 'boris', firstName: 'Борис', lastName: '', subject: 'physics', pricePerLesson: 1000 },
];

describe('lesson records', () => {
  let container: HTMLDivElement;
  let root: Root;
  let storedLessons: Lesson[];

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date(2026, 7, 12, 13, 30));
    vi.stubGlobal('confirm', vi.fn(() => true));
    localStorage.clear();
    downloadMock.mockReset();
    accessMocks.loadCurrentAccessLevel.mockReset().mockResolvedValue('editor');
    storedLessons = lessons;
    storageMocks.loadLessons.mockReset().mockImplementation(async () => storedLessons);
    storageMocks.loadStudents.mockReset().mockResolvedValue(students);
    storageMocks.updateLessons.mockReset().mockImplementation(async (updates: LessonChanges[]) => {
      storedLessons = mergeLessonUpdates(storedLessons, updates);
      return updates.map(({ id }) => id);
    });
    storageMocks.restoreSchedule.mockReset().mockResolvedValue(undefined);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function openView(view: string, accessLevel: AccessLevel = 'editor') {
    localStorage.setItem('golden-schedule-view', view);
    accessMocks.loadCurrentAccessLevel.mockResolvedValue(accessLevel);
    await act(async () => root.render(<App />));
  }

  const find = <Element extends HTMLElement>(selector: string) => document.body.querySelector<Element>(selector);
  const findAll = (selector: string) => [...document.body.querySelectorAll<HTMLElement>(selector)];
  const findButton = (text: string) => findAll('button').find((button) => button.textContent?.includes(text));
  const getText = (selector: string) => find(selector)?.textContent?.replace(/\u00a0/g, ' ');
  const click = (element: HTMLElement | null | undefined) => act(async () => {
    expect(element).toBeTruthy();
    element?.click();
  });
  const type = (input: HTMLInputElement | null, text: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, text);
    input?.dispatchEvent(new Event('input', { bubbles: true }));
  });

  describe('marks', () => {
    /** Cheaper than the present price of the student. */
    const borisLesson = { student: 'Борис', subject: 'physics', basePriceKopecks: 80_000 } as const;
    const getMarks = (label: string) => find(`[role="group"][aria-label="Отметки: ${label}"]`);

    it('are set right under a lesson that has begun', async () => {
      await openView('day');
      const [held, paid] = getMarks('Анна, 10:00')?.querySelectorAll('button') ?? [];
      expect(getMarks('Анна, 18:00')).toBeNull();

      await click(held);
      expect(storageMocks.updateLessons).toHaveBeenLastCalledWith([{ id: 'morning', isHeld: true }]);
      expect(held.getAttribute('aria-pressed')).toBe('true');
      expect(getText('.timeline-state')).toBe('Ждёт оплаты');

      await click(paid);
      expect(storageMocks.updateLessons).toHaveBeenLastCalledWith([
        { id: 'morning', isPaid: true, basePriceKopecks: 100_000 },
      ]);
      expect(getText('.timeline-state')).toBe('Проведён и оплачен');
    });

    it('are taken back when they cannot be saved', async () => {
      storageMocks.updateLessons.mockRejectedValue(new Error('offline'));
      await openView('day');
      const held = getMarks('Анна, 10:00')?.querySelector('button');
      await click(held);

      expect(held?.getAttribute('aria-pressed')).toBe('false');
      expect(getText('.status-message')).toContain('Не удалось сохранить отметку');
    });

    it('take the present price again when a coming lesson turns out to be unpaid', async () => {
      storedLessons = [lesson('prepaid', '2026-08-13', '10:00', { ...borisLesson, isPaid: true })];
      await openView('day');
      await click(find('[aria-label^="четверг, 13.08"]'));
      await click(find('[data-lesson-id="prepaid"]'));
      await click(findAll('.mark-fields label').find((label) => label.textContent === 'Оплачен'));
      await click(findButton('Сохранить'));

      expect(storageMocks.updateLessons).toHaveBeenCalledWith([{ id: 'prepaid', isPaid: false, basePriceKopecks: 100_000 }]);
    });

    it('leave the price of a lesson that has begun when the payment is taken back', async () => {
      storedLessons = [lesson('morning', '2026-08-12', '10:00', { ...borisLesson, isPaid: true })];
      await openView('day');
      await click(getMarks('Борис, 10:00')?.querySelectorAll('button')[1]);

      expect(storageMocks.updateLessons).toHaveBeenCalledWith([{ id: 'morning', isPaid: false }]);
    });

    it('are visible to a viewer, who cannot change them', async () => {
      await openView('day', 'readonly');
      await click(find('[title="Предыдущая неделя"]'));

      expect(findAll('.timeline-state').map((state) => state.textContent)).toEqual(['Ждёт оплаты', 'Проведён и оплачен']);
      expect(find('.lesson-marks')).toBeNull();
    });

    it.each(['calendar', 'rows'])('put a sign on the card in the %s view', async (view) => {
      await openView(view);
      expect(find('[data-lesson-id="morning"] .lesson-mark')).toBeNull();

      await click(find('[title="Предыдущая неделя"]'));
      expect(find('[data-lesson-id="held"] .lesson-mark')?.getAttribute('aria-label')).toBe('Ждёт оплаты');
      expect(find('[data-lesson-id="paid"] .lesson-mark')?.getAttribute('aria-label')).toBe('Проведён и оплачен');
    });
  });

  describe('money in the cabinet', () => {
    it('lists who has not paid and marks all their lessons as paid', async () => {
      await openView('cabinet');
      expect(getText('[aria-label="Ждут оплаты"]')).toContain('Анна, английский2 занятия');
      expect(getText('[aria-label="Ждут оплаты"]')).not.toContain('моры');

      await click(find('.price-toggle-button'));
      expect(getText('[aria-label="Ждут оплаты"]')).toContain('2 занятия, 2 000 моры');

      await click(findButton('Оплачено'));
      expect(storageMocks.updateLessons).toHaveBeenCalledWith([
        { id: 'july', isPaid: true, basePriceKopecks: 100_000 },
        { id: 'held', isPaid: true, basePriceKopecks: 100_000 },
      ]);
      expect(find('[aria-label="Ждут оплаты"]')).toBeNull();
    });

    it('shows what is really stored when only a part was saved', async () => {
      storageMocks.updateLessons.mockImplementation(async ([first]: LessonChanges[]) => {
        storedLessons = mergeLessonUpdates(storedLessons, [first]);
        throw new PartlySavedError();
      });
      await openView('cabinet');
      await click(findButton('Оплачено'));

      expect(getText('.status-message')).toContain('Сохранилась только часть');
      expect(getText('[aria-label="Ждут оплаты"]')).toContain('Анна, английский1 занятие');
    });

    it('recalls the topic and the homework of the previous lesson', async () => {
      storedLessons = lessons.filter(({ id }) => id !== 'morning');
      await openView('cabinet');

      expect(getText('[aria-label="Следующее занятие"]')).toContain('Прошлое занятие 05.08: Past Simple');
      expect(getText('[aria-label="Следующее занятие"]')).toContain('Задано: Стр. 5');
    });
  });

  describe('income', () => {
    async function openIncome(accessLevel?: AccessLevel) {
      await openView('calendar', accessLevel);
      await click(find('[title="Доход и Excel"]'));
    }
    const getRows = () => findAll('.income-table tbody tr').map((row) => (
      [...row.children].map((cell) => cell.textContent?.replace(/\u00a0/g, ' ')).join(' | ')
    ));

    it('sums up a month and every student', async () => {
      await openIncome();
      expect(getText('.income-totals')).toBe(
        'Проведено2 занятия2 000 моры'
        + 'Оплачено1 занятие1 000 моры'
        + 'Ждут оплаты1 занятие1 000 моры'
        + 'Всего в расписании4 занятия4 500 моры',
      );
      expect(getRows()).toEqual([
        'Анна, английский | 1 000 моры | 0 моры | 1 000 моры',
        'Борис, физика | 1 000 моры | 1 000 моры | 0 моры',
      ]);

      await click(find('.income-modal [title="Предыдущий месяц"]'));
      expect(getText('.income-modal .month-title')).toContain('июль 2026');
      expect(getRows()).toEqual(['Анна, английский | 1 000 моры | 0 моры | 1 000 моры']);
    });

    it('marks the past lessons of the month as held at once', async () => {
      await openIncome();
      expect(getText('.income-modal')).toContain('Прошли, но не отмечены: 1 занятие');
      await click(findButton('Отметить проведёнными'));

      expect(storageMocks.updateLessons).toHaveBeenCalledWith([{ id: 'morning', isHeld: true }]);
      expect(getText('.income-modal')).not.toContain('не отмечены');
    });

    it('explains in the dialog why the marks were not saved', async () => {
      await openIncome();
      storageMocks.updateLessons.mockRejectedValue(new Error('offline'));
      await click(findButton('Отметить проведёнными'));

      expect(getText('.income-modal [role="alert"]')).toContain('Не удалось сохранить отметку');
      expect(getText('.income-modal')).toContain('Прошли, но не отмечены: 1 занятие');
    });

    it('lets a viewer look and download, but not mark', async () => {
      await openIncome('readonly');
      expect(getRows()).toHaveLength(2);
      expect(findButton('Отметить проведёнными')).toBeUndefined();
      expect(findButton('Excel за месяц')).toBeDefined();
    });

    it('downloads the month as a spreadsheet', async () => {
      await openIncome();
      await click(findButton('Excel за месяц'));

      // The part that writes spreadsheets is loaded on demand.
      await act(() => vi.waitFor(() => expect(downloadMock).toHaveBeenCalledOnce()));
      expect(getText('.income-modal [role="status"]')).toContain('4 занятия');
      const [name, content] = downloadMock.mock.calls[0];
      expect(name).toBe('golden-schedule-2026-08.xlsx');
      expect(new TextDecoder().decode((content as Uint8Array).slice(0, 2))).toBe('PK');
    });
  });

  describe('moving by a tap', () => {
    async function startMoving(lessonId: string) {
      await click(find(`[data-lesson-id="${lessonId}"]`));
      await click(findButton('Выбрать время в расписании'));
      expect(find('.lesson-modal')).toBeNull();
      expect(getText('.move-banner')).toContain('Переносим: Анна');
    }

    it('puts the lesson into the chosen cell of the calendar', async () => {
      await openView('calendar');
      await startMoving('evening');
      await click(findAll('.slot').find((slot) => slot.getAttribute('aria-label') === 'Ячейка 13 августа 2026 г., 11:00'));

      expect(storageMocks.updateLessons).toHaveBeenCalledWith([{ id: 'evening', date: '2026-08-13', time: '11:00' }]);
      expect(find('.move-banner')).toBeNull();
      expect(find('.lesson-modal')).toBeNull();
    });

    it('offers the times that fit in the day view, counting the present place of the lesson as free', async () => {
      await openView('day');
      await startMoving('evening');
      const times = findAll('.timeline-target button').map((button) => button.textContent);

      // The lesson takes an hour and a half, and the rest of the day is free apart from the lesson itself.
      expect(times).toEqual(['13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30']);
      await click(findButton('17:30'));
      expect(storageMocks.updateLessons).toHaveBeenCalledWith([{ id: 'evening', date: '2026-08-12', time: '17:30' }]);
    });

    it('stays on and explains why the lesson cannot be there', async () => {
      await openView('rows');
      await startMoving('evening');
      await click(find('[data-lesson-id="morning"]'));

      expect(getText('.move-banner')).toContain('В это время уже есть другой урок.');
      await click(findButton('Отмена'));
      expect(find('.move-banner')).toBeNull();
      expect(storageMocks.updateLessons).not.toHaveBeenCalled();
    });

    it('does not begin with a message about something else', async () => {
      storageMocks.updateLessons.mockRejectedValue(new Error('offline'));
      await openView('day');
      await click(find('.lesson-marks button'));
      expect(getText('.status-message')).toContain('Не удалось сохранить отметку');

      await startMoving('evening');
      expect(getText('.move-banner')).toContain('Нажми на свободное время');
    });

    it('asks to save an edited form first', async () => {
      await openView('calendar');
      await click(find('[data-lesson-id="evening"]'));
      await click(find('.lesson-modal input[name="lesson-duration"][value="60"]'));

      expect(findButton('Выбрать время в расписании')?.hasAttribute('disabled')).toBe(true);
    });
  });

  it('finds students by a part of the name', async () => {
    await openView('calendar');
    await click(find('[title="Адепты"]'));
    const getNames = () => findAll('.student-group li > span').map((name) => name.textContent);
    expect(getNames()).toEqual(['Анна Королёва', 'Борис']);

    await type(find<HTMLInputElement>('input[type="search"]'), ' королев анна');
    expect(getNames()).toEqual(['Анна Королёва']);

    await type(find<HTMLInputElement>('input[type="search"]'), 'вера');
    expect(getNames()).toEqual([]);
    expect(getText('.student-lists')).toContain('Никого не нашлось');
  });

  describe('restoring from a copy', () => {
    async function chooseFile(text: string) {
      await openView('calendar');
      await click(find('[title="Резервная копия"]'));
      const input = find<HTMLInputElement>('.backup-modal input[type="file"]')!;
      Object.defineProperty(input, 'files', { configurable: true, value: [new File([text], 'copy.json')] });
      await act(async () => {
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }

    const copy = {
      lessons: [lessons[0], { ...lessons[1], note: 'Другая заметка' }, lesson('lost', '2026-08-03', '10:00')],
      students: [students[0]],
    };

    it('tells what will change, saves the present state and replaces it', async () => {
      await chooseFile(serializeBackup(copy, new Date(2026, 7, 11, 9, 5)));
      await vi.waitFor(() => expect(getText('.backup-modal')).toContain('Копия от 11.08.2026, 09:05'));
      expect(getText('.backup-modal')).toContain('Занятия: вернётся 1, изменится 1, удалится 3');
      expect(getText('.backup-modal')).toContain('Адепты: вернётся 0, изменится 0, удалится 1');
      expect(storageMocks.restoreSchedule).not.toHaveBeenCalled();

      await click(findButton('Заменить расписание'));

      expect(downloadMock).toHaveBeenCalledOnce();
      expect(JSON.parse(downloadMock.mock.calls[0][1] as string).lessons).toHaveLength(lessons.length);
      expect(storageMocks.restoreSchedule).toHaveBeenCalledWith(copy);
      expect(getText('.backup-modal')).toContain('Расписание восстановлено');
    });

    it('shows the stored schedule when the answer about restoring was lost', async () => {
      storageMocks.restoreSchedule.mockImplementation(async (contents: { lessons: Lesson[] }) => {
        storedLessons = contents.lessons;
        throw new Error('Failed to fetch');
      });
      await chooseFile(serializeBackup({ ...copy, lessons: [] }, new Date(2026, 7, 11, 9, 5)));
      await vi.waitFor(() => expect(findButton('Заменить расписание')).toBeDefined());
      await click(findButton('Заменить расписание'));

      expect(find('[data-lesson-id]')).toBeNull();
    });

    it('asks again when the schedule has changed since the file was compared with it', async () => {
      await chooseFile(serializeBackup(copy, new Date(2026, 7, 11, 9, 5)));
      await vi.waitFor(() => expect(findButton('Заменить расписание')).toBeDefined());
      storedLessons = [...storedLessons, lesson('added-elsewhere', '2026-08-20', '10:00')];
      await click(findButton('Заменить расписание'));

      expect(storageMocks.restoreSchedule).not.toHaveBeenCalled();
      expect(getText('.backup-modal')).toContain('Занятия: вернётся 1, изменится 1, удалится 4');
      expect(getText('.backup-modal [role="alert"]')).toContain('успело измениться');

      await click(findButton('Заменить расписание'));
      expect(storageMocks.restoreSchedule).toHaveBeenCalledOnce();
    });

    it('refuses a file that is not a copy', async () => {
      await chooseFile('{"lessons": []}');

      await vi.waitFor(() => expect(getText('.backup-modal [role="alert"]')).toContain('не резервная копия'));
      expect(findButton('Заменить расписание')).toBeUndefined();
    });

    it.each([
      ['Could not find the function public.restore_schedule in the schema cache', 'supabase/schema.sql в Supabase. Данные не изменились'],
      ['Failed to fetch', 'выбери файл еще раз'],
    ])('explains the error "%s"', async (message, explanation) => {
      storageMocks.restoreSchedule.mockRejectedValue({ message });
      await chooseFile(serializeBackup(copy, new Date(2026, 7, 11, 9, 5)));
      await vi.waitFor(() => expect(findButton('Заменить расписание')).toBeDefined());
      await click(findButton('Заменить расписание'));

      expect(getText('.backup-modal [role="alert"]')).toContain(explanation);
      expect(findButton('Заменить расписание')).toBeUndefined();
    });
  });
});

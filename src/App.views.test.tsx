// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccessLevel } from './accessControl';
import { createEmptyLesson } from './lessons';
import type { Lesson } from './types';

const storageMocks = vi.hoisted(() => ({
  loadLessons: vi.fn(),
  loadStudents: vi.fn(),
  updateLessons: vi.fn(),
}));
const accessMocks = vi.hoisted(() => ({ loadCurrentAccessLevel: vi.fn() }));

vi.mock('./supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'user-1' } } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
    },
  },
}));

vi.mock('./accessControl', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./accessControl')>()),
  loadCurrentAccessLevel: accessMocks.loadCurrentAccessLevel,
}));

vi.mock('./scheduleStorage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./scheduleStorage')>()),
  ...storageMocks,
}));

import { App } from './App';

function lesson(overrides: Partial<Lesson>): Lesson {
  return {
    ...createEmptyLesson('2026-08-12', '10:00'),
    id: 'lesson',
    student: 'Анна',
    subject: 'english',
    basePriceKopecks: 100_000,
    ...overrides,
  };
}

/** The clock stands at Wednesday, 12 August 2026, 13:30. */
const lessons = [
  lesson({ id: 'last-week', student: 'Борис', subject: 'physics', date: '2026-08-05', note: 'Повторили силу трения' }),
  lesson({ id: 'morning' }),
  lesson({ id: 'afternoon', student: 'Борис', subject: 'physics', time: '15:00', durationMinutes: 90 }),
  lesson({ id: 'friday', student: 'Вера', date: '2026-08-14', time: '18:30' }),
  lesson({ id: 'september', student: 'Вера', date: '2026-09-04' }),
];

describe('schedule views', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 7, 12, 13, 30) });
    localStorage.clear();
    storageMocks.loadLessons.mockReset().mockResolvedValue(lessons);
    storageMocks.loadStudents.mockReset().mockResolvedValue([]);
    storageMocks.updateLessons.mockReset().mockImplementation(async (updates: Lesson[]) => updates.map(({ id }) => id));
    container = document.createElement('div');
    document.body.append(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function openView(view: string, accessLevel: AccessLevel = 'editor') {
    localStorage.setItem('golden-schedule-view', view);
    accessMocks.loadCurrentAccessLevel.mockReset().mockResolvedValue(accessLevel);
    root = createRoot(container);
    await act(async () => root.render(<App />));
  }

  const find = <Found extends HTMLElement>(selector: string) => document.body.querySelector<Found>(selector);
  const click = (element: HTMLElement | null | undefined) => act(async () => element?.click());
  const findButton = (text: string) => (
    [...document.body.querySelectorAll('button')].find((button) => button.textContent?.includes(text))
  );
  const getFormValue = (type: string) => find<HTMLInputElement>(`.lesson-modal input[type="${type}"]`)?.value;
  const getFormTime = () => (
    [...document.body.querySelectorAll<HTMLSelectElement>('.time-parts select')].map((select) => select.value).join(':')
  );

  it('opens the calendar at first and remembers another view', async () => {
    await openView('');
    expect(find('.calendar')).not.toBeNull();

    await click(find('input[name="view"][value="rows"]'));

    expect(find('.calendar')).toBeNull();
    expect(find('.week-rows')).not.toBeNull();
    expect(localStorage.getItem('golden-schedule-view')).toBe('rows');
  });

  it.each(['rows', 'day', 'cabinet'])('does not call the time free in the %s view when loading failed', async (view) => {
    storageMocks.loadLessons.mockRejectedValue(new Error('offline'));
    await openView(view);

    expect(find('.status-message')?.textContent).toContain('Не удалось загрузить расписание');
    expect(find('.schedule-panel')?.textContent).toContain('Расписание ещё не загружено');
    expect(document.body.textContent).not.toMatch(/Свободно|весь день|занятий нет/i);
  });

  it('applies a theme from the dialog at once', async () => {
    await openView('calendar');
    await click(find('[title="Выбрать тему"]'));
    await click(find('input[name="theme"][value="lanterns"]'));

    expect(document.documentElement.dataset.theme).toBe('lanterns');
    expect(localStorage.getItem('golden-schedule-theme')).toBe('lanterns');
    expect(find<HTMLImageElement>('.workspace-character img')?.src).toContain('ultimate-dark.webp');
    expect(find('.theme-toggle')?.getAttribute('aria-label')).toBe('Включить светлую тему');
  });

  describe('week in rows', () => {
    const getRow = (day: string) => find(`.week-row[data-day="${day}"]`);

    it('places lessons by time and counts every day', async () => {
      await openView('rows');
      const card = getRow('2026-08-12')?.querySelector<HTMLElement>('[data-lesson-id="afternoon"]');

      expect(card?.style.left).toBe('50%');
      expect(card?.style.width).toBe('12.5%');
      expect(card?.textContent).toContain('15:00–16:30');
      expect(getRow('2026-08-12')?.querySelector('.week-row-total')?.textContent).toBe('2 занятия');
      expect(getRow('2026-08-13')?.querySelector('.week-row-total')?.textContent).toBe('Свободно');
      expect(getRow('2026-08-12')?.querySelector('.week-row-now')?.textContent).toBe('13:30');

      await click(find('.price-toggle-button'));
      expect(getRow('2026-08-12')?.querySelector('.week-row-total')?.textContent).toMatch(/2.500 моры/);
    });

    it('creates a lesson in a free hour and does not offer the taken ones', async () => {
      await openView('rows');
      const slots = [...getRow('2026-08-12')?.querySelectorAll('.week-row-slot') ?? []];

      // Nine free hours and the half hour after the lesson that ends at 16:30.
      expect(slots).toHaveLength(10);
      expect(slots.map((slot) => slot.getAttribute('aria-label')?.slice(-5))).toContain('16:30');
      await click(getRow('2026-08-13')?.querySelector<HTMLElement>('[aria-label$="11:00"]'));
      expect(getFormValue('date')).toBe('2026-08-13');
      expect(getFormTime()).toBe('11:00');
    });

    it('opens a lesson with the mouse and with the keyboard', async () => {
      await openView('rows');
      const card = find('[data-lesson-id="friday"]');

      await click(card);
      expect(getFormTime()).toBe('18:30');
      await click(find('.lesson-modal [title="Закрыть"]'));
      expect(find('.lesson-modal')).toBeNull();

      await act(async () => {
        card?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });
      expect(getFormTime()).toBe('18:30');
    });

    describe('dragging', () => {
      /** Tracks are 1200 pixels wide in these tests, so an hour takes 100 of them. */
      async function drag(lessonId: string, grabbedAt: number, day: string, droppedAt: number) {
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 100, width: 1200 } as DOMRect);
        const fire = (element: Element | null | undefined, type: string, clientX: number) => act(async () => {
          element?.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { clientX }));
        });
        await fire(find(`[data-lesson-id="${lessonId}"]`), 'dragstart', grabbedAt);
        await fire(getRow(day)?.querySelector('.week-row-track'), 'drop', droppedAt);
      }

      it('moves a lesson by whole hours and days, wherever the card was grabbed', async () => {
        await openView('rows');
        // The card of 18:30 starts at 1050; it is grabbed 70 pixels from its left edge.
        await drag('friday', 1120, '2026-08-13', 430);

        expect(storageMocks.updateLessons).toHaveBeenCalledWith([
          expect.objectContaining({ id: 'friday', date: '2026-08-13', time: '11:30' }),
        ]);
      });

      it.each([-30, 0, 30])('leaves a lesson in place after a nudge of %i pixels', async (nudge) => {
        await openView('rows');
        // The card of 15:00–16:30 takes the pixels from 700 to 850; it is grabbed near its right edge.
        await drag('afternoon', 830, '2026-08-12', 830 + nudge);

        expect(storageMocks.updateLessons).not.toHaveBeenCalled();
      });
    });

    it('lets a viewer only read', async () => {
      await openView('rows', 'readonly');
      const card = find('[data-lesson-id="morning"]');

      expect(card?.getAttribute('role')).toBeNull();
      expect(card?.getAttribute('draggable')).toBe('false');
      expect(find('.week-row-slot')).toBeNull();
      await click(card);
      expect(find('.lesson-modal')).toBeNull();
    });
  });

  describe('one day', () => {
    it('shows today and another day of the week', async () => {
      await openView('day');
      expect(find('.day-agenda-title')?.textContent).toBe('среда, 12.082 занятия');
      expect([...document.body.querySelectorAll('.timeline-state')].map((state) => state.textContent)).toEqual(['Прошло']);

      await click(find('[aria-label="пятница, 14.08: 1 занятие"]'));
      expect(find('.day-agenda-title')?.textContent).toBe('пятница, 14.081 занятие');
      expect(find('.day-timeline')?.textContent).toContain('Вера');

      await click(find('[title="Следующая неделя"]'));
      expect(find('.day-agenda-title')?.textContent).toBe('пятница, 21.08');
      await click(findButton('Сегодня'));
      expect(find('.day-agenda-title')?.textContent).toContain('среда, 12.08');
    });

    it('offers the free time that is left', async () => {
      await openView('day');
      const windows = [...document.body.querySelectorAll('.timeline-window')].map((item) => item.textContent);

      expect(windows).toEqual(['Свободно 13:30–15:00Добавить занятие', 'Свободно 16:30–21:00Добавить занятие']);
      await click(findButton('16:30–21:00'));
      expect(getFormTime()).toBe('16:30');
    });

    it('lets a viewer only read', async () => {
      await openView('day', 'readonly');

      expect(find('.timeline-window')).toBeNull();
      expect(find('[data-lesson-id="morning"]')?.tagName).toBe('ARTICLE');
    });
  });

  describe('cabinet', () => {
    const getSection = (label: string) => find(`[aria-label="${label}"]`)?.textContent;

    it('tells about the next lesson and the previous one of the same student', async () => {
      await openView('cabinet');
      const nextLesson = getSection('Следующее занятие');

      expect(nextLesson).toContain('Следующий контракт через 1 ч 30 мин');
      expect(nextLesson).toContain('Борис, физика');
      expect(nextLesson).toContain('Прошлое занятие 05.08: Повторили силу трения');
      await click(findButton('Открыть урок'));
      expect(getFormTime()).toBe('15:00');
    });

    it('counts the lessons of this month that are over and keeps prices hidden until asked', async () => {
      await openView('cabinet');
      expect(getSection('Итог месяца')).toBe('Прошло за август2 занятияВсего за месяц 4 занятия');

      await click(find('.price-toggle-button'));
      expect(getSection('Итог месяца')).toMatch(/2.000 моры/);
      expect(getSection('Итог месяца')).toMatch(/2 занятия из 4, за весь месяц 4.500 моры/);
    });

    it('copies the free time of the week that is left', async () => {
      const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
      await openView('cabinet');
      await click(findButton('Скопировать для родителей'));

      expect(writeText).toHaveBeenCalledWith([
        'Свободное время',
        'ср, 12.08: 13:30–15:00, 16:30–21:00',
        'чт, 13.08: весь день',
        'пт, 14.08: 09:00–18:30, 19:30–21:00',
        'сб, 15.08: весь день',
        'вс, 16.08: весь день',
      ].join('\n'));
      expect(getSection('Свободное время')).toContain('Скопировано');
    });

    it('says that a week is over instead of calling it busy', async () => {
      vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
      await openView('cabinet');
      await click(findButton('Скопировать для родителей'));
      await click(find('[title="Предыдущая неделя"]'));

      expect(getSection('Свободное время')).toBe('Свободно 03.08–09.08Эта неделя уже прошла');
    });

    it('shows a viewer everything except the ways to change lessons', async () => {
      await openView('cabinet', 'readonly');

      expect(getSection('План на сегодня')).toContain('Борис');
      expect(findButton('Открыть урок')).toBeUndefined();
      expect(find('.timeline-window')).toBeNull();
    });
  });
});

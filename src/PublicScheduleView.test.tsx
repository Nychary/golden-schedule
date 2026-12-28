// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicScheduleLoadError, type PublicLesson } from './publicScheduleStorage';
import { PublicScheduleView } from './PublicScheduleView';

const token = '123e4567-e89b-42d3-a456-426614174000';
const currentWeekStart = '2026-08-17';
const fixedNow = () => new Date('2026-08-19T12:00:00');

const lessons = [{
  studentLabel: 'Катя 1',
  subject: 'physics',
  date: currentWeekStart,
  time: '16:00',
  durationMinutes: 90,
  basePriceKopecks: 32500,
  note: 'секретная заметка',
}] as unknown as PublicLesson[];

describe('public schedule view', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    document.documentElement.dataset.theme = 'dark';
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    delete document.documentElement.dataset.theme;
  });

  it('renders only public lesson details in a fixed-light, non-interactive grid', async () => {
    const loadWeek = vi.fn().mockResolvedValue(lessons);

    await act(async () => {
      root.render(<PublicScheduleView token={token} now={fixedNow} loadWeek={loadWeek} />);
    });

    expect(container.textContent).toContain('Катя 1');
    expect(container.textContent).toContain('Физика');
    expect(container.textContent).toContain('16:00–17:30');
    expect(container.textContent).not.toContain('325');
    expect(container.textContent).not.toContain('секретная заметка');
    expect(container.querySelector('.theme-toggle')).toBeNull();
    expect(container.querySelector('.price-toggle-button')).toBeNull();
    expect(container.querySelector('[draggable="true"]')).toBeNull();
    expect(container.querySelector('.public-lesson-card')?.tagName).toBe('ARTICLE');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('does not navigate before the current week and loads selected future weeks', async () => {
    const loadWeek = vi.fn().mockResolvedValue([]);

    await act(async () => {
      root.render(<PublicScheduleView token={token} now={fixedNow} loadWeek={loadWeek} />);
    });

    const previous = container.querySelector<HTMLButtonElement>('[title="Предыдущая неделя"]');
    const next = container.querySelector<HTMLButtonElement>('[title="Следующая неделя"]');
    expect(previous?.disabled).toBe(true);

    await act(async () => {
      next?.click();
    });
    expect(loadWeek).toHaveBeenLastCalledWith(token, '2026-08-24');

    await act(async () => {
      container.querySelector<HTMLButtonElement>('.public-today-button')?.click();
    });
    expect(loadWeek).toHaveBeenLastCalledWith(token, currentWeekStart);
  });

  it('never claims an empty week before that week is loaded', async () => {
    const loadWeek = vi.fn()
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new PublicScheduleLoadError('Не удалось загрузить расписание'));

    await act(async () => {
      root.render(<PublicScheduleView token={token} now={fixedNow} loadWeek={loadWeek} />);
    });
    expect(container.textContent).toContain('На этой неделе занятий нет');

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[title="Следующая неделя"]')?.click();
    });

    expect(container.textContent).not.toContain('На этой неделе занятий нет');
    expect(container.querySelector('.public-refresh-status')?.textContent).toBe('Не удалось загрузить расписание');
  });

  it('renders unavailable immediately for a missing token without loading', async () => {
    const loadWeek = vi.fn();

    await act(async () => {
      root.render(<PublicScheduleView token={null} now={fixedNow} loadWeek={loadWeek} />);
    });

    expect(container.textContent).toContain('Ссылка больше не действует');
    expect(loadWeek).not.toHaveBeenCalled();
  });

  it('shows a retry action when the first schedule load fails', async () => {
    const loadWeek = vi
      .fn()
      .mockRejectedValueOnce(new PublicScheduleLoadError('Не удалось загрузить расписание'))
      .mockResolvedValueOnce([]);

    await act(async () => {
      root.render(<PublicScheduleView token={token} now={fixedNow} loadWeek={loadWeek} />);
    });

    expect(container.textContent).toContain('Не удалось загрузить расписание');
    const retry = container.querySelector<HTMLButtonElement>('.public-retry-button');
    expect(retry?.textContent).toContain('Повторить');

    await act(async () => {
      retry?.click();
    });
    expect(loadWeek).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain('На этой неделе занятий нет');
  });
});

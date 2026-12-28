// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyLesson } from './lessons';
import type { Lesson, Student } from './types';

const styles = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8');

const storageMocks = vi.hoisted(() => ({
  loadLessons: vi.fn(),
  loadStudents: vi.fn(),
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
  };
});

import { App } from './App';

function lesson(overrides: Partial<Lesson> = {}): Lesson {
  return {
    ...createEmptyLesson('2026-08-10', '09:00'),
    id: 'lesson-1',
    student: 'Анна',
    subject: 'english',
    basePriceKopecks: 32_500,
    ...overrides,
  };
}

const students: Student[] = [
  {
    id: 'student-anna',
    firstName: 'Анна',
    lastName: '',
    subject: 'english',
    pricePerLesson: 999,
  },
];

describe('lesson duration and price display', () => {
  let container: HTMLDivElement;
  let root: Root;
  let stylesheet: HTMLStyleElement;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    storageMocks.loadLessons.mockReset().mockResolvedValue([
      lesson({ id: 'hour', time: '10:00', durationMinutes: 60, basePriceKopecks: 32_500 }),
      lesson({ id: 'long', time: '12:30', durationMinutes: 90, basePriceKopecks: 32_500 }),
    ]);
    storageMocks.loadStudents.mockReset().mockResolvedValue(students);
    stylesheet = document.createElement('style');
    stylesheet.textContent = styles;
    document.head.append(stylesheet);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    stylesheet.remove();
    vi.restoreAllMocks();
  });

  it('renders lesson duration, interval, snapshot price, and the weekly snapshot total', async () => {
    await act(async () => {
      root.render(<App />);
    });

    const showPricesButton = container.querySelector<HTMLButtonElement>('[aria-label="Показать цены"]');
    expect(showPricesButton).not.toBeNull();
    await act(async () => {
      showPricesButton?.click();
    });

    const hourCard = container.querySelector<HTMLElement>('[data-lesson-id="hour"]');
    expect(hourCard?.style.getPropertyValue('--lesson-height')).toBe('100%');
    expect(hourCard?.textContent).toContain('325 моры');

    const longCard = container.querySelector<HTMLElement>('[data-lesson-id="long"]');
    expect(longCard?.style.getPropertyValue('--lesson-height')).toBe('150%');
    expect(longCard?.textContent).toContain('12:30–14:00');
    expect(longCard?.textContent).toContain('487,50 моры');
    expect(container.querySelector('.week-summary')?.textContent).toContain('812,50 моры');
  });

  it('keeps the complete lesson time range on one line', async () => {
    await act(async () => {
      root.render(<App />);
    });

    const timeRange = container.querySelector<HTMLElement>(
      '[data-lesson-id="long"] .lesson-time',
    );

    expect(timeRange?.textContent).toBe('12:30–14:00');
    expect(window.getComputedStyle(timeRange as HTMLElement).whiteSpace).toBe('nowrap');
  });

  it('keeps adjacent offset lesson cards in the shared calendar stacking order', async () => {
    storageMocks.loadLessons.mockResolvedValue([
      lesson({ id: 'first-adjacent', time: '12:30', durationMinutes: 60 }),
      lesson({ id: 'second-adjacent', time: '13:30', durationMinutes: 60 }),
    ]);

    await act(async () => {
      root.render(<App />);
    });

    const firstCard = container.querySelector<HTMLElement>('[data-lesson-id="first-adjacent"]');
    const secondCard = container.querySelector<HTMLElement>('[data-lesson-id="second-adjacent"]');
    const firstSlot = firstCard?.closest<HTMLElement>('.slot');
    const secondSlot = secondCard?.closest<HTMLElement>('.slot');
    const firstRow = firstSlot?.closest<HTMLElement>('.calendar-row');
    const secondRow = secondSlot?.closest<HTMLElement>('.calendar-row');
    const header = container.querySelector<HTMLElement>('.calendar-header');

    expect(firstCard?.style.getPropertyValue('--lesson-offset')).toBe('50%');
    expect(secondCard?.style.getPropertyValue('--lesson-offset')).toBe('50%');
    expect(firstSlot?.classList.contains('has-lesson')).toBe(true);
    expect(secondSlot?.classList.contains('has-lesson')).toBe(true);
    expect(firstRow?.nextElementSibling).toBe(secondRow);
    expect(stylesheet.sheet?.cssRules.length).toBeGreaterThan(0);
    expect(window.getComputedStyle(firstSlot as HTMLElement).overflow).toBe('visible');
    expect(window.getComputedStyle(firstSlot as HTMLElement).zIndex).toBe('auto');
    expect(window.getComputedStyle(secondSlot as HTMLElement).zIndex).toBe('auto');
    expect(window.getComputedStyle(firstCard as HTMLElement).zIndex).toBe('2');
    expect(window.getComputedStyle(header as HTMLElement).zIndex).toBe('4');
  });
});

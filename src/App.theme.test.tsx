// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const authMocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  unsubscribe: vi.fn(),
}));

const storageMocks = vi.hoisted(() => ({
  loadLessons: vi.fn(),
  loadStudents: vi.fn(),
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

vi.mock('./accessControl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./accessControl')>();
  return {
    ...actual,
    loadCurrentAccessLevel: accessMocks.loadCurrentAccessLevel,
  };
});

import type { AccessLevel } from './accessControl';
import { App } from './App';
import {
  CHARACTER_VISIBLE_LEFT_RATIO,
  SCHEDULE_CHARACTER_GAP,
} from './workspaceScale';

class TestResizeObserver implements ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('application theme integration', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    globalThis.ResizeObserver = TestResizeObserver;
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    document.documentElement.style.colorScheme = '';
    authMocks.getSession.mockReset();
    authMocks.unsubscribe.mockReset();
    authMocks.onAuthStateChange.mockReset().mockReturnValue({
      data: { subscription: { unsubscribe: authMocks.unsubscribe } },
    });
    storageMocks.loadLessons.mockReset().mockResolvedValue([]);
    storageMocks.loadStudents.mockReset().mockResolvedValue([]);
    accessMocks.loadCurrentAccessLevel.mockReset().mockResolvedValue('editor');
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    document.documentElement.style.colorScheme = '';
    vi.restoreAllMocks();
  });

  it('shows the day theme on the login screen, even in the browser of a tutor who prefers the night one', async () => {
    authMocks.getSession.mockResolvedValue({ data: { session: null } });

    localStorage.setItem('golden-schedule-theme', 'dark');
    await act(async () => {
      root.render(<App />);
    });

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(container.querySelector<HTMLImageElement>('.login-character img')?.src)
      .toContain('ultimate.webp');
    expect(container.querySelector('.theme-toggle')).toBeNull();
    expect(localStorage.getItem('golden-schedule-theme')).toBe('dark');
  });

  it('waits for the role of an editor before it shows a night theme', async () => {
    let confirmRole: (accessLevel: AccessLevel) => void = () => undefined;
    accessMocks.loadCurrentAccessLevel.mockReturnValue(new Promise<AccessLevel>((resolve) => {
      confirmRole = resolve;
    }));
    authMocks.getSession.mockResolvedValue({ data: { session: { user: { id: 'user-1' } } } });
    localStorage.setItem('golden-schedule-theme', 'lanterns');

    await act(async () => {
      root.render(<App />);
    });
    expect(document.documentElement.dataset.theme).toBe('jade');

    await act(async () => confirmRole('editor'));
    expect(document.documentElement.dataset.theme).toBe('lanterns');
  });

  it('leaves the light theme behind when the public page takes the place of the application', async () => {
    authMocks.getSession.mockResolvedValue({ data: { session: { user: { id: 'user-1' } } } });
    localStorage.setItem('golden-schedule-theme', 'lanterns');
    await act(async () => {
      root.render(<App />);
    });
    expect(document.documentElement.dataset.theme).toBe('lanterns');

    await act(async () => root.render(null));

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('golden-schedule-theme')).toBe('lanterns');
  });

  it('offers only the day themes to a reader', async () => {
    accessMocks.loadCurrentAccessLevel.mockResolvedValue('readonly');
    authMocks.getSession.mockResolvedValue({ data: { session: { user: { id: 'user-1' } } } });
    localStorage.setItem('golden-schedule-theme', 'dark');

    await act(async () => {
      root.render(<App />);
    });
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(container.querySelector<HTMLImageElement>('.workspace-character img')?.src)
      .toContain('ultimate.webp');
    expect(container.querySelector('.theme-toggle')).toBeNull();

    await act(async () => container.querySelector<HTMLButtonElement>('[title="Выбрать тему"]')?.click());
    const themes = [...document.body.querySelectorAll<HTMLInputElement>('input[name="theme"]')];
    expect(themes.map((input) => input.value)).toEqual(['light', 'jade']);
  });

  it('switches authenticated presentation without reloading data or geometry', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1920 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1080 });
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 1 });
    authMocks.getSession.mockResolvedValue({
      data: { session: { user: { id: 'user-1' } } },
    });

    localStorage.setItem('golden-schedule-theme', 'dark');
    await act(async () => {
      root.render(<App />);
    });

    const workspace = container.querySelector<HTMLElement>('.workspace-viewport');
    const scheduleScale = workspace?.style.getPropertyValue('--workspace-scale');
    const scheduleWidth = Number(
      workspace?.style.getPropertyValue('--workspace-viewport-width').replace('px', ''),
    );
    const characterWidth = Number(
      workspace?.style.getPropertyValue('--workspace-character-width').replace('px', ''),
    );
    const darkCharacterRight = Number(
      workspace?.style.getPropertyValue('--workspace-character-right').replace('px', ''),
    );
    const darkFirstVisiblePixel =
      1920
      - characterWidth
      - darkCharacterRight
      + characterWidth * CHARACTER_VISIBLE_LEFT_RATIO;
    const toggle = container.querySelector<HTMLButtonElement>(
      '[aria-label="Включить светлую тему"]',
    );

    expect(darkFirstVisiblePixel).toBeCloseTo(
      scheduleWidth + SCHEDULE_CHARACTER_GAP,
      6,
    );
    expect(container.querySelector<HTMLImageElement>('.workspace-character img')?.src)
      .toContain('ultimate-dark.webp');
    expect(toggle).not.toBeNull();
    expect(container.querySelector('.week-controls .theme-toggle')).not.toBeNull();

    await act(async () => toggle?.click());

    const lightCharacterRight = Number(
      workspace?.style.getPropertyValue('--workspace-character-right').replace('px', ''),
    );
    const lightFirstVisiblePixel =
      1920
      - characterWidth
      - lightCharacterRight
      + characterWidth * CHARACTER_VISIBLE_LEFT_RATIO;

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(container.querySelector('.workspace-viewport')).toBe(workspace);
    expect(workspace?.style.getPropertyValue('--workspace-scale')).toBe(scheduleScale);
    expect(lightCharacterRight).toBe(darkCharacterRight);
    expect(lightFirstVisiblePixel).toBeCloseTo(
      scheduleWidth + SCHEDULE_CHARACTER_GAP,
      6,
    );
    expect(storageMocks.loadLessons).toHaveBeenCalledTimes(1);
    expect(storageMocks.loadStudents).toHaveBeenCalledTimes(1);
    expect(container.querySelector<HTMLImageElement>('.workspace-character img')?.src)
      .toContain('ultimate.webp');
  });
});

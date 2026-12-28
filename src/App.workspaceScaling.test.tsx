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

import { App } from './App';

class TestResizeObserver implements ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('authenticated workspace scaling integration', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    globalThis.ResizeObserver = TestResizeObserver;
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
    vi.restoreAllMocks();
  });

  it('keeps the unauthenticated login outside the workspace frame', async () => {
    authMocks.getSession.mockResolvedValue({ data: { session: null } });

    await act(async () => {
      root.render(<App />);
    });

    expect(container.querySelector('.login-shell')).not.toBeNull();
    expect(container.querySelector('.workspace-viewport')).toBeNull();
    expect(container.querySelector('.login-character')).not.toBeNull();
    const loginImage = container.querySelector<HTMLImageElement>('.login-character img');
    expect(loginImage?.getAttribute('src')).toContain('ultimate.webp');
  });

  it('wraps only the authenticated app and reserves its character column', async () => {
    authMocks.getSession.mockResolvedValue({
      data: { session: { user: { id: 'user-1' } } },
    });

    await act(async () => {
      root.render(<App />);
    });

    expect(container.querySelector('.workspace-viewport')).not.toBeNull();
    expect(container.querySelector('.workspace-content-canvas .app-shell')).not.toBeNull();
    expect(container.querySelector('.character-slot')).not.toBeNull();
    expect(container.querySelector('.layout-shell > .character-panel')).toBeNull();
    expect(container.querySelector('.workspace-character img')).not.toBeNull();
    const workspaceImage = container.querySelector<HTMLImageElement>('.workspace-character img');
    expect(workspaceImage?.getAttribute('src')).toContain('ultimate.webp');
  });

  it('renders the lesson editor outside the transformed workspace canvas', async () => {
    authMocks.getSession.mockResolvedValue({
      data: { session: { user: { id: 'user-1' } } },
    });

    await act(async () => {
      root.render(<App />);
    });

    const slot = container.querySelector<HTMLButtonElement>('.slot');
    expect(slot).not.toBeNull();

    await act(async () => {
      slot?.click();
    });

    const backdrop = document.body.querySelector<HTMLElement>('.modal-backdrop');
    expect(backdrop).not.toBeNull();
    expect(backdrop?.parentElement).toBe(document.body);
    expect(container.querySelector('.workspace-content-canvas .modal-backdrop')).toBeNull();
  });

  it('renders the student manager outside the transformed workspace canvas', async () => {
    authMocks.getSession.mockResolvedValue({
      data: { session: { user: { id: 'user-1' } } },
    });

    await act(async () => {
      root.render(<App />);
    });

    const openStudentsButton = container.querySelector<HTMLButtonElement>('[title="Адепты"]');
    expect(openStudentsButton).not.toBeNull();

    await act(async () => {
      openStudentsButton?.click();
    });

    const backdrop = document.body.querySelector<HTMLElement>('.modal-backdrop');
    expect(backdrop).not.toBeNull();
    expect(backdrop?.parentElement).toBe(document.body);
    expect(container.querySelector('.workspace-content-canvas .modal-backdrop')).toBeNull();
  });
});

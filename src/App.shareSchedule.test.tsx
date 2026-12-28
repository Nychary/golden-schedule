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
  createLessons: vi.fn(),
  createStudent: vi.fn(),
  removeLesson: vi.fn(),
  removeLessons: vi.fn(),
  removeStudent: vi.fn(),
}));

const accessMocks = vi.hoisted(() => ({
  loadCurrentAccessLevel: vi.fn(),
}));

const shareMocks = vi.hoisted(() => ({
  getOrCreatePublicScheduleToken: vi.fn(),
  rotatePublicScheduleToken: vi.fn(),
  buildPublicScheduleUrl: vi.fn((token: string) => `https://schedule.example/#/schedule/${token}`),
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
    createLessons: storageMocks.createLessons,
    createStudent: storageMocks.createStudent,
    removeLesson: storageMocks.removeLesson,
    removeLessons: storageMocks.removeLessons,
    removeStudent: storageMocks.removeStudent,
  };
});

vi.mock('./accessControl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./accessControl')>();
  return {
    ...actual,
    loadCurrentAccessLevel: accessMocks.loadCurrentAccessLevel,
  };
});

vi.mock('./scheduleShareStorage', () => shareMocks);

import { App } from './App';
import type { AccessLevel } from './accessControl';

const token = '123e4567-e89b-42d3-a456-426614174000';

function deferred<Value>() {
  let resolve!: (value: Value | PromiseLike<Value>) => void;
  const promise = new Promise<Value>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

class TestResizeObserver implements ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('public schedule sharing access', () => {
  let container: HTMLDivElement;
  let root: Root;
  let authStateChange: ((_event: string, session: { user: { id: string } } | null) => void) | undefined;
  let writeText: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    globalThis.ResizeObserver = TestResizeObserver;
    localStorage.clear();
    authStateChange = undefined;
    authMocks.getSession.mockReset().mockResolvedValue({
      data: { session: { user: { id: 'editor-user' } } },
    });
    authMocks.unsubscribe.mockReset();
    authMocks.onAuthStateChange.mockReset().mockImplementation((callback) => {
      authStateChange = callback;
      return { data: { subscription: { unsubscribe: authMocks.unsubscribe } } };
    });
    storageMocks.loadLessons.mockReset().mockResolvedValue([]);
    storageMocks.loadStudents.mockReset().mockResolvedValue([]);
    storageMocks.createLessons.mockReset().mockResolvedValue(undefined);
    storageMocks.createStudent.mockReset().mockResolvedValue(undefined);
    storageMocks.removeLesson.mockReset().mockResolvedValue(undefined);
    storageMocks.removeLessons.mockReset().mockResolvedValue(undefined);
    storageMocks.removeStudent.mockReset().mockResolvedValue(undefined);
    accessMocks.loadCurrentAccessLevel.mockReset().mockResolvedValue('editor');
    shareMocks.getOrCreatePublicScheduleToken.mockReset().mockResolvedValue(token);
    shareMocks.rotatePublicScheduleToken.mockReset().mockResolvedValue(token);
    shareMocks.buildPublicScheduleUrl.mockClear();
    writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function renderWithAccess(accessLevel: AccessLevel) {
    accessMocks.loadCurrentAccessLevel.mockResolvedValue(accessLevel);
    await act(async () => {
      root.render(<App />);
    });
  }

  function getShareButton() {
    return container.querySelector<HTMLButtonElement>(
      '.week-controls button[title="Поделиться расписанием"]',
    );
  }

  async function openShareDialog() {
    const button = getShareButton();
    expect(button).not.toBeNull();
    await act(async () => {
      button?.click();
    });
  }

  it('shows the editor action and opens the share dialog without schedule mutations', async () => {
    await renderWithAccess('editor');
    await openShareDialog();

    expect(document.body.querySelector('[role="dialog"][aria-label="Поделиться расписанием"]')).not.toBeNull();
    expect(shareMocks.getOrCreatePublicScheduleToken).toHaveBeenCalledOnce();
    expect(storageMocks.createLessons).not.toHaveBeenCalled();
    expect(storageMocks.createStudent).not.toHaveBeenCalled();
    expect(storageMocks.removeLesson).not.toHaveBeenCalled();
    expect(storageMocks.removeLessons).not.toHaveBeenCalled();
    expect(storageMocks.removeStudent).not.toHaveBeenCalled();
  });

  it('does not expose the share action to readonly users', async () => {
    await renderWithAccess('readonly');

    expect(getShareButton()).toBeNull();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
  });

  it('closes an open share dialog when editor access is lost', async () => {
    accessMocks.loadCurrentAccessLevel
      .mockResolvedValueOnce('editor')
      .mockResolvedValueOnce('readonly');
    await act(async () => {
      root.render(<App />);
    });
    await openShareDialog();

    await act(async () => {
      authStateChange?.('SIGNED_IN', { user: { id: 'readonly-user' } });
    });

    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(getShareButton()).toBeNull();
  });

  it('cancels a pending rotation when editor access is lost', async () => {
    const pendingRotation = deferred<string>();
    vi.stubGlobal('confirm', () => true);
    shareMocks.rotatePublicScheduleToken.mockReturnValueOnce(pendingRotation.promise);
    accessMocks.loadCurrentAccessLevel
      .mockResolvedValueOnce('editor')
      .mockResolvedValueOnce('readonly');
    await act(async () => {
      root.render(<App />);
    });
    await openShareDialog();

    const rotateButton = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === 'Обновить ссылку',
    );
    await act(async () => {
      rotateButton?.click();
      await Promise.resolve();
    });
    expect(shareMocks.rotatePublicScheduleToken).toHaveBeenCalledOnce();

    await act(async () => {
      authStateChange?.('SIGNED_IN', { user: { id: 'readonly-user' } });
    });
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();

    await act(async () => {
      pendingRotation.resolve(token);
      await pendingRotation.promise;
    });

    expect(writeText).not.toHaveBeenCalled();
    expect(document.body.querySelector('.modal-text')).toBeNull();
  });

  it('closes an open share dialog when the session ends', async () => {
    await renderWithAccess('editor');
    await openShareDialog();

    await act(async () => {
      authStateChange?.('SIGNED_OUT', null);
    });

    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
  });
});

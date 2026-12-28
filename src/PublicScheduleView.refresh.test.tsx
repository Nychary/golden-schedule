// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PublicScheduleLoadError,
  PublicScheduleUnavailableError,
  type PublicLesson,
} from './publicScheduleStorage';
import { PublicScheduleView } from './PublicScheduleView';

const token = '123e4567-e89b-42d3-a456-426614174000';
const replacementToken = '987e6543-e21b-42d3-a456-426614174999';
const currentWeekStart = '2026-08-17';
const nextWeekStart = '2026-08-24';
const fixedNow = () => new Date('2026-08-19T12:00:00');
const refreshMs = 15_000;

const currentLessons: PublicLesson[] = [{
  studentLabel: 'Катя 1',
  subject: 'physics',
  date: currentWeekStart,
  time: '16:00',
  durationMinutes: 90,
}];

const nextLessons: PublicLesson[] = [{
  studentLabel: 'Миша 1',
  subject: 'english',
  date: nextWeekStart,
  time: '11:00',
  durationMinutes: 60,
}];

const replacementTokenLessons: PublicLesson[] = [{
  ...nextLessons[0],
  date: currentWeekStart,
}];

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe('public schedule refresh lifecycle', () => {
  let container: HTMLDivElement;
  let root: Root | null;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
    }
    container.remove();
    vi.useRealTimers();
  });

  async function renderView(loadWeek: (token: string, weekStart: string) => Promise<PublicLesson[]>) {
    await act(async () => {
      root?.render(<PublicScheduleView token={token} now={fixedNow} loadWeek={loadWeek} />);
    });
  }

  async function renderReplacementToken(
    loadWeek: (token: string, weekStart: string) => Promise<PublicLesson[]>,
  ) {
    await act(async () => {
      root?.render(<PublicScheduleView token={replacementToken} now={fixedNow} loadWeek={loadWeek} />);
    });
  }

  it('loads the current week once on mount', async () => {
    const loadWeek = vi.fn().mockResolvedValue(currentLessons);

    await renderView(loadWeek);

    expect(loadWeek).toHaveBeenCalledTimes(1);
    expect(loadWeek).toHaveBeenCalledWith(token, currentWeekStart);
  });

  it('refreshes after exactly fifteen seconds', async () => {
    const loadWeek = vi.fn().mockResolvedValue(currentLessons);
    await renderView(loadWeek);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(refreshMs - 1);
    });
    expect(loadWeek).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(loadWeek).toHaveBeenCalledTimes(2);
    expect(loadWeek).toHaveBeenLastCalledWith(token, currentWeekStart);
  });

  it('keeps rendered lessons visible while an interval refresh is pending', async () => {
    const refresh = deferred<PublicLesson[]>();
    const loadWeek = vi.fn()
      .mockResolvedValueOnce(currentLessons)
      .mockReturnValueOnce(refresh.promise);
    await renderView(loadWeek);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(refreshMs);
    });

    expect(loadWeek).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain('Катя 1');
    expect(container.textContent).not.toContain('Загрузка расписания');

    await act(async () => {
      refresh.resolve(currentLessons);
      await refresh.promise;
    });
  });

  it('refreshes immediately when the window receives focus', async () => {
    const loadWeek = vi.fn().mockResolvedValue(currentLessons);
    await renderView(loadWeek);

    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });

    expect(loadWeek).toHaveBeenCalledTimes(2);
  });

  it('does not poll while hidden and refreshes when the document becomes visible', async () => {
    const loadWeek = vi.fn().mockResolvedValue(currentLessons);
    await renderView(loadWeek);

    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(refreshMs);
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(loadWeek).toHaveBeenCalledTimes(1);

    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(loadWeek).toHaveBeenCalledTimes(2);
  });

  it('clears polling and lifecycle listeners on unmount', async () => {
    const loadWeek = vi.fn().mockResolvedValue(currentLessons);
    await renderView(loadWeek);

    act(() => root?.unmount());
    root = null;

    await act(async () => {
      await vi.advanceTimersByTimeAsync(refreshMs);
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(loadWeek).toHaveBeenCalledTimes(1);
  });

  it('preserves rendered lessons and shows a non-blocking status after a rejected refresh', async () => {
    const loadWeek = vi.fn()
      .mockResolvedValueOnce(currentLessons)
      .mockRejectedValueOnce(new PublicScheduleLoadError('офлайн'));
    await renderView(loadWeek);

    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });

    expect(container.textContent).toContain('Катя 1');
    expect(container.textContent).toContain('Не удалось обновить');
  });

  it('clears the refresh error status after a later successful refresh', async () => {
    const loadWeek = vi.fn()
      .mockResolvedValueOnce(currentLessons)
      .mockRejectedValueOnce(new PublicScheduleLoadError('офлайн'))
      .mockResolvedValueOnce(currentLessons);
    await renderView(loadWeek);

    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(container.textContent).toContain('Не удалось обновить');

    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(container.textContent).not.toContain('Не удалось обновить');
    expect(container.textContent).toContain('Катя 1');
  });

  it('stops refreshing after the current token becomes unavailable', async () => {
    const loadWeek = vi.fn()
      .mockResolvedValueOnce(currentLessons)
      .mockRejectedValueOnce(new PublicScheduleUnavailableError('unavailable'))
      .mockResolvedValue([]);
    await renderView(loadWeek);

    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(container.textContent).toContain('Ссылка больше не действует');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(refreshMs);
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(loadWeek).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain('Ссылка больше не действует');
    expect(container.textContent).not.toContain('Катя 1');
  });

  it('clears token A rows while token B is pending and ignores a late token A refresh', async () => {
    const oldTokenRefresh = deferred<PublicLesson[]>();
    const newTokenLoad = deferred<PublicLesson[]>();
    const loadWeek = vi.fn()
      .mockResolvedValueOnce(currentLessons)
      .mockReturnValueOnce(oldTokenRefresh.promise)
      .mockReturnValueOnce(newTokenLoad.promise);
    await renderView(loadWeek);

    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    await renderReplacementToken(loadWeek);

    expect(container.textContent).toContain('Загрузка расписания');
    expect(container.textContent).not.toContain('Катя 1');

    await act(async () => {
      newTokenLoad.resolve(replacementTokenLessons);
      await newTokenLoad.promise;
    });
    expect(container.textContent).toContain('Миша 1');

    await act(async () => {
      oldTokenRefresh.resolve(currentLessons);
      await oldTokenRefresh.promise;
    });
    expect(container.textContent).toContain('Миша 1');
    expect(container.textContent).not.toContain('Катя 1');
  });

  it('treats token B transient failure as an initial-load failure without token A rows', async () => {
    const loadWeek = vi.fn()
      .mockResolvedValueOnce(currentLessons)
      .mockRejectedValueOnce(new PublicScheduleLoadError('Не удалось загрузить расписание'));
    await renderView(loadWeek);

    await renderReplacementToken(loadWeek);

    expect(container.textContent).not.toContain('Катя 1');
    expect(container.textContent).toContain('Не удалось загрузить расписание');
    expect(container.textContent).not.toContain('Не удалось обновить');
    expect(container.querySelector('.public-retry-button')).not.toBeNull();
  });

  it('leaves token A unavailable state behind when token B starts loading', async () => {
    const newTokenLoad = deferred<PublicLesson[]>();
    const loadWeek = vi.fn()
      .mockRejectedValueOnce(new PublicScheduleUnavailableError('unavailable'))
      .mockReturnValueOnce(newTokenLoad.promise);
    await renderView(loadWeek);
    expect(container.textContent).toContain('Ссылка больше не действует');

    await renderReplacementToken(loadWeek);

    expect(container.textContent).toContain('Загрузка расписания');
    expect(container.textContent).not.toContain('Ссылка больше не действует');

    await act(async () => {
      newTokenLoad.resolve(replacementTokenLessons);
      await newTokenLoad.promise;
    });
  });

  it("does not let an old week's deferred response replace the selected week's rows", async () => {
    const oldWeekRefresh = deferred<PublicLesson[]>();
    const loadWeek = vi.fn()
      .mockResolvedValueOnce(currentLessons)
      .mockReturnValueOnce(oldWeekRefresh.promise)
      .mockResolvedValueOnce(nextLessons);
    await renderView(loadWeek);

    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[title="Следующая неделя"]')?.click();
    });
    expect(container.textContent).toContain('Миша 1');

    await act(async () => {
      oldWeekRefresh.resolve(currentLessons);
      await oldWeekRefresh.promise;
    });

    expect(container.textContent).toContain('Миша 1');
    expect(container.textContent).not.toContain('Катя 1');
  });

  it('applies a slow response even when a newer refresh has already started', async () => {
    const slowLoad = deferred<PublicLesson[]>();
    const loadWeek = vi.fn()
      .mockReturnValueOnce(slowLoad.promise)
      .mockReturnValue(new Promise<PublicLesson[]>(() => {}));
    await renderView(loadWeek);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(refreshMs);
    });
    expect(loadWeek).toHaveBeenCalledTimes(2);
    await act(async () => {
      slowLoad.resolve(currentLessons);
      await slowLoad.promise;
    });

    expect(container.textContent).toContain('Катя 1');
  });

  it('ignores an older response that arrives after a newer one', async () => {
    const slowRefresh = deferred<PublicLesson[]>();
    const loadWeek = vi.fn()
      .mockResolvedValueOnce([])
      .mockReturnValueOnce(slowRefresh.promise)
      .mockResolvedValueOnce(currentLessons);
    await renderView(loadWeek);

    await act(async () => window.dispatchEvent(new Event('focus')));
    await act(async () => window.dispatchEvent(new Event('focus')));
    expect(container.textContent).toContain('Катя 1');
    await act(async () => {
      slowRefresh.resolve([]);
      await slowRefresh.promise;
    });

    expect(container.textContent).toContain('Катя 1');
  });

  it('follows the calendar into the next week while the page stays open', async () => {
    let movingDate = new Date('2026-08-23T23:59:50');
    const movingNow = () => movingDate;
    const loadWeek = vi.fn().mockResolvedValue(currentLessons);

    await act(async () => {
      root?.render(<PublicScheduleView token={token} now={movingNow} loadWeek={loadWeek} />);
    });
    expect(loadWeek).toHaveBeenLastCalledWith(token, currentWeekStart);

    movingDate = new Date('2026-08-24T00:00:05');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(refreshMs);
    });

    expect(loadWeek).toHaveBeenLastCalledWith(token, nextWeekStart);
    expect(container.textContent).not.toContain('Ссылка больше не действует');
    expect(
      container.querySelector<HTMLButtonElement>('[title="Предыдущая неделя"]')?.disabled,
    ).toBe(true);
  });
});

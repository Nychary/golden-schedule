// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const publicScheduleViewMock = vi.hoisted(() => vi.fn(({ token }: { token: string | null }) => (
  <div data-testid="public-schedule">{token ?? 'missing-token'}</div>
)));

vi.mock('./App', () => ({
  App: () => <div data-testid="authenticated-app">authenticated</div>,
}));

vi.mock('./PublicScheduleView', () => ({
  PublicScheduleView: publicScheduleViewMock,
}));

import { RootApp } from './RootApp';

const token = '123e4567-e89b-42d3-a456-426614174000';

describe('root application boundary', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    publicScheduleViewMock.mockClear();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    window.location.hash = '';
  });

  it('mounts only the authenticated application for ordinary routes', async () => {
    await act(async () => {
      root.render(<RootApp />);
    });

    expect(container.querySelector('[data-testid="authenticated-app"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="public-schedule"]')).toBeNull();
  });

  it('mounts only the public application and passes its token', async () => {
    window.location.hash = `#/schedule/${token}`;
    await act(async () => {
      root.render(<RootApp />);
    });

    expect(container.querySelector('[data-testid="authenticated-app"]')).toBeNull();
    expect(container.querySelector('[data-testid="public-schedule"]')?.textContent).toBe(token);
    expect(publicScheduleViewMock).toHaveBeenCalledWith({ token }, {});
  });

  it('follows a public link opened in a tab that already runs the application', async () => {
    await act(async () => {
      root.render(<RootApp />);
    });

    await act(async () => {
      window.location.hash = `#/schedule/${token}`;
      window.dispatchEvent(new Event('hashchange'));
    });

    expect(container.querySelector('[data-testid="authenticated-app"]')).toBeNull();
    expect(container.querySelector('[data-testid="public-schedule"]')?.textContent).toBe(token);
  });

  it('keeps malformed public links in the public application', async () => {
    window.location.hash = '#/schedule/damaged';
    await act(async () => {
      root.render(<RootApp />);
    });

    expect(container.querySelector('[data-testid="authenticated-app"]')).toBeNull();
    expect(container.querySelector('[data-testid="public-schedule"]')?.textContent).toBe('missing-token');
  });
});

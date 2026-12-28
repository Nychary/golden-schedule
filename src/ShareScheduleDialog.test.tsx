// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

const storageMocks = vi.hoisted(() => ({
  getOrCreatePublicScheduleToken: vi.fn(),
  rotatePublicScheduleToken: vi.fn(),
  buildPublicScheduleUrl: vi.fn((token: string) => `https://schedule.example/app/#/schedule/${token}`),
}));

vi.mock('./scheduleShareStorage', () => storageMocks);

import { ShareScheduleDialog } from './ShareScheduleDialog';

const activeToken = '123e4567-e89b-42d3-a456-426614174000';
const rotatedToken = '8badf00d-1234-4abc-8def-123456789abc';
const activeLink = `https://schedule.example/app/#/schedule/${activeToken}`;
const rotatedLink = `https://schedule.example/app/#/schedule/${rotatedToken}`;

function deferred<Value>() {
  let resolve!: (value: Value | PromiseLike<Value>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<Value>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

/** happy-dom has no confirm() of its own. */
function stubConfirm(answer: boolean) {
  const confirm = vi.fn(() => answer);
  vi.stubGlobal('confirm', confirm);
  return confirm;
}

describe('share schedule dialog', () => {
  let container: HTMLDivElement;
  let root: Root;
  let onClose: Mock<() => void>;
  let writeText: Mock<(text: string) => Promise<void>>;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    storageMocks.getOrCreatePublicScheduleToken.mockReset().mockResolvedValue(activeToken);
    storageMocks.rotatePublicScheduleToken.mockReset().mockResolvedValue(rotatedToken);
    storageMocks.buildPublicScheduleUrl.mockClear();
    writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    onClose = vi.fn();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function renderDialog() {
    await act(async () => {
      root.render(<ShareScheduleDialog onClose={onClose} />);
    });
  }

  function findButton(label: string) {
    return Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === label,
    );
  }

  function getLinkInput() {
    return document.body.querySelector<HTMLInputElement>('.share-schedule-link');
  }

  it('loads and displays the active public link when opened', async () => {
    await renderDialog();

    expect(storageMocks.getOrCreatePublicScheduleToken).toHaveBeenCalledOnce();
    expect(getLinkInput()?.value).toBe(activeLink);
    expect(getLinkInput()?.readOnly).toBe(true);
  });

  it('copies the displayed link and reports success', async () => {
    await renderDialog();

    await act(async () => {
      findButton('Копировать ссылку')?.click();
    });

    expect(writeText).toHaveBeenCalledWith(activeLink);
    expect(document.body.textContent).toContain('Ссылка скопирована');
  });

  it('keeps the link selectable and asks for manual copying after clipboard rejection', async () => {
    writeText.mockRejectedValueOnce(new Error('clipboard denied'));
    await renderDialog();

    await act(async () => {
      findButton('Копировать ссылку')?.click();
    });

    expect(getLinkInput()?.value).toBe(activeLink);
    expect(getLinkInput()?.readOnly).toBe(true);
    expect(document.body.textContent).toContain('Скопируйте ссылку вручную');
  });

  it('blocks rotation while an earlier clipboard write is pending', async () => {
    const pendingCopy = deferred<void>();
    const confirm = stubConfirm(true);
    writeText.mockReturnValueOnce(pendingCopy.promise);
    await renderDialog();

    await act(async () => {
      findButton('Копировать ссылку')?.click();
      await Promise.resolve();
    });

    const copyButton = findButton('Копировать ссылку');
    const rotateButton = findButton('Обновить ссылку');
    expect(copyButton?.disabled).toBe(true);
    expect(rotateButton?.disabled).toBe(true);

    await act(async () => {
      rotateButton?.click();
    });

    expect(confirm).not.toHaveBeenCalled();
    expect(storageMocks.rotatePublicScheduleToken).not.toHaveBeenCalled();

    await act(async () => {
      pendingCopy.resolve();
      await pendingCopy.promise;
    });

    expect(document.body.textContent).toContain('Ссылка скопирована');
  });

  it('blocks user close and ignores a deferred clipboard completion after forced unmount', async () => {
    const pendingCopy = deferred<void>();
    writeText.mockReturnValueOnce(pendingCopy.promise);
    onClose = vi.fn(() => root.render(null));
    await renderDialog();

    await act(async () => {
      findButton('Копировать ссылку')?.click();
      await Promise.resolve();
    });

    const closeButton = document.body.querySelector<HTMLButtonElement>('.share-schedule-modal [title="Закрыть"]');
    expect(closeButton?.disabled).toBe(true);
    await act(async () => {
      closeButton?.click();
    });
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => {
      root.render(null);
    });
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();

    await act(async () => {
      pendingCopy.reject(new Error('clipboard denied after close'));
      await pendingCopy.promise.catch(() => undefined);
    });

    expect(document.body.querySelector('.modal-text')).toBeNull();
  });

  it('does not rotate when confirmation is declined', async () => {
    stubConfirm(false);
    await renderDialog();

    await act(async () => {
      findButton('Обновить ссылку')?.click();
    });

    expect(storageMocks.rotatePublicScheduleToken).not.toHaveBeenCalled();
    expect(getLinkInput()?.value).toBe(activeLink);
  });

  it('rotates once, displays the replacement link, and copies that new link', async () => {
    stubConfirm(true);
    writeText.mockImplementation(async (copiedLink: string) => {
      expect(getLinkInput()?.value).toBe(rotatedLink);
      expect(copiedLink).toBe(rotatedLink);
    });
    await renderDialog();

    await act(async () => {
      findButton('Обновить ссылку')?.click();
    });

    expect(window.confirm).toHaveBeenCalledWith(
      'Старая ссылка сразу перестанет работать. Обновить ссылку?',
    );
    expect(storageMocks.rotatePublicScheduleToken).toHaveBeenCalledOnce();
    expect(getLinkInput()?.value).toBe(rotatedLink);
    expect(writeText).toHaveBeenCalledWith(rotatedLink);
  });

  it('cancels a deferred rotation after forced unmount and blocks user close while it is pending', async () => {
    const pendingRotation = deferred<string>();
    stubConfirm(true);
    storageMocks.rotatePublicScheduleToken.mockReturnValueOnce(pendingRotation.promise);
    await renderDialog();

    await act(async () => {
      findButton('Обновить ссылку')?.click();
      await Promise.resolve();
    });

    const closeButton = document.body.querySelector<HTMLButtonElement>('.share-schedule-modal [title="Закрыть"]');
    expect(closeButton?.disabled).toBe(true);

    await act(async () => {
      closeButton?.click();
      document.body.querySelector<HTMLElement>('.modal-backdrop')?.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true }),
      );
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      root.render(null);
    });
    await act(async () => {
      pendingRotation.resolve(rotatedToken);
      await pendingRotation.promise;
    });

    expect(writeText).not.toHaveBeenCalled();
    expect(document.body.querySelector('.modal-text')).toBeNull();
  });

  it('focuses the link and traps forward and backward tab navigation inside the dialog', async () => {
    const outsideButton = document.createElement('button');
    document.body.prepend(outsideButton);
    outsideButton.focus();
    await renderDialog();

    const linkInput = getLinkInput();
    const closeButton = document.body.querySelector<HTMLButtonElement>('.share-schedule-modal [title="Закрыть"]');
    const rotateButton = findButton('Обновить ссылку');
    expect(document.activeElement).toBe(linkInput);

    rotateButton?.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(closeButton);

    closeButton?.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));
    expect(document.activeElement).toBe(rotateButton);

    outsideButton.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(closeButton);
    outsideButton.remove();
  });

  it('closes on Escape when idle and restores focus to the opener', async () => {
    const opener = document.createElement('button');
    document.body.prepend(opener);
    opener.focus();
    onClose = vi.fn(() => root.render(null));
    await renderDialog();

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(onClose).toHaveBeenCalledOnce();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('shows only the safe get/create failure message', async () => {
    storageMocks.getOrCreatePublicScheduleToken.mockRejectedValue(
      new Error('Не удалось получить ссылку'),
    );
    await renderDialog();

    expect(document.body.textContent).toContain('Не удалось получить ссылку');
    expect(document.body.textContent).not.toContain('private database detail');
  });

  it('shows only the safe rotation failure message', async () => {
    stubConfirm(true);
    storageMocks.rotatePublicScheduleToken.mockRejectedValue(
      new Error('Не удалось обновить ссылку'),
    );
    await renderDialog();

    await act(async () => {
      findButton('Обновить ссылку')?.click();
    });

    expect(document.body.textContent).toContain('Не удалось обновить ссылку');
    expect(document.body.textContent).not.toContain('private database detail');
  });

  it('calls onClose from the close button', async () => {
    await renderDialog();

    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.share-schedule-modal [title="Закрыть"]')?.click();
    });

    expect(onClose).toHaveBeenCalledOnce();
  });
});

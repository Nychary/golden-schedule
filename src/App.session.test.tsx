// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyLesson } from './lessons';
import type { Lesson, Student } from './types';

const clientMock = vi.hoisted(() => ({
  isOnline: true,
  auth: {
    getSession: vi.fn(),
    onAuthStateChange: vi.fn(),
    signInWithPassword: vi.fn(),
    signOut: vi.fn(),
  },
}));

const storageMocks = vi.hoisted(() => ({
  loadLessons: vi.fn(),
  loadStudents: vi.fn(),
  createStudent: vi.fn(),
  saveStudentPrice: vi.fn(),
}));

const accessMocks = vi.hoisted(() => ({
  loadCurrentAccessLevel: vi.fn(),
}));

vi.mock('./supabaseClient', () => ({
  get supabase() {
    return clientMock.isOnline ? { auth: clientMock.auth } : null;
  },
}));

vi.mock('./scheduleStorage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./scheduleStorage')>()),
  loadLessons: storageMocks.loadLessons,
  loadStudents: storageMocks.loadStudents,
  createStudent: storageMocks.createStudent,
  saveStudentPrice: storageMocks.saveStudentPrice,
}));

vi.mock('./accessControl', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./accessControl')>()),
  loadCurrentAccessLevel: accessMocks.loadCurrentAccessLevel,
}));

import { App } from './App';

const maryam: Student = {
  id: 'maryam',
  firstName: 'Maryam',
  lastName: 'K.',
  subject: 'english',
  pricePerLesson: 350,
};

const todayLesson: Lesson = {
  ...createEmptyLesson('2026-08-11', '09:00'),
  id: 'today',
  student: 'Maryam K.',
  subject: 'english',
  basePriceKopecks: 35_000,
};

describe('session and failure handling', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 7, 11, 12, 0, 30));
    clientMock.isOnline = true;
    clientMock.auth.getSession.mockReset().mockResolvedValue({
      data: { session: { user: { id: 'editor-1' } } },
    });
    clientMock.auth.onAuthStateChange.mockReset().mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    clientMock.auth.signInWithPassword.mockReset().mockResolvedValue({ error: null });
    clientMock.auth.signOut.mockReset().mockResolvedValue({ error: null });
    accessMocks.loadCurrentAccessLevel.mockReset().mockResolvedValue('editor');
    storageMocks.loadLessons.mockReset().mockResolvedValue([todayLesson]);
    storageMocks.loadStudents.mockReset().mockResolvedValue([maryam]);
    storageMocks.createStudent.mockReset().mockResolvedValue(undefined);
    storageMocks.saveStudentPrice.mockReset().mockResolvedValue(undefined);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function renderApp() {
    await act(async () => root.render(<App />));
  }

  async function click(selector: string) {
    const element = document.body.querySelector<HTMLElement>(selector);
    expect(element, selector).not.toBeNull();
    await act(async () => element!.click());
  }

  async function submitLogin() {
    const form = container.querySelector<HTMLFormElement>('.login-form');
    expect(form).not.toBeNull();
    await act(async () => {
      form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
  }

  async function typePrice(price: string, { blur }: { blur: boolean }) {
    const input = document.body.querySelector<HTMLInputElement>('.student-lists .student-price-field input');
    expect(input).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, price);
      input!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    if (blur) {
      await act(async () => {
        input!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      });
    }
    return input!;
  }

  async function fillStudentForm(firstName: string, lastName: string) {
    for (const [index, value] of [firstName, lastName].entries()) {
      const input = document.body.querySelectorAll<HTMLInputElement>('.student-form input')[index];
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
  }

  async function submitStudentForm() {
    await act(async () => {
      document.body.querySelector('.student-form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
  }

  it('restores the editable local schedule after logging out and back in', async () => {
    clientMock.isOnline = false;
    await renderApp();
    expect(container.querySelector('.lesson-card')).not.toBeNull();

    await click('[title="Выйти"]');
    expect(container.querySelector('.login-form')).not.toBeNull();
    await submitLogin();

    expect(container.querySelector('.lesson-card')).not.toBeNull();
    expect(container.querySelector<HTMLButtonElement>('.slot')?.disabled).toBe(false);
  });

  it('keeps the user signed in and explains the failure when signing out fails', async () => {
    clientMock.auth.signOut.mockResolvedValue({ error: new Error('network down') });
    await renderApp();

    await click('[title="Выйти"]');

    expect(container.querySelector('.login-form')).toBeNull();
    expect(container.querySelector('.lesson-card')).not.toBeNull();
    expect(container.querySelector('.status-message')?.textContent).toContain('Не удалось выйти');
  });

  it('shows the login form when the stored session cannot be read', async () => {
    clientMock.auth.getSession.mockRejectedValue(new Error('storage is locked'));
    await renderApp();

    expect(container.querySelector('.login-form')).not.toBeNull();
  });

  it('does not blame the password when the login server is unreachable', async () => {
    clientMock.auth.getSession.mockResolvedValue({ data: { session: null } });
    clientMock.auth.signInWithPassword.mockResolvedValue({
      error: Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError' }),
    });
    await renderApp();
    await submitLogin();

    const message = container.querySelector('.auth-error')?.textContent;
    expect(message).toContain('Нет связи с сервером');
    expect(message).not.toContain('пароль');
  });

  it('reports a failed student load and keeps the students that are already shown', async () => {
    await renderApp();
    storageMocks.loadStudents.mockRejectedValue(new Error('offline'));

    await click('[title="Обновить данные"]');

    expect(container.querySelector('.status-message')?.textContent).toContain('Не удалось загрузить список адептов');
    await click('[title="Адепты"]');
    expect(document.body.querySelector('.student-lists')?.textContent).toContain('Maryam K.');
  });

  it('returns to the saved price when saving a new student price fails', async () => {
    storageMocks.saveStudentPrice.mockRejectedValue(new Error('offline'));
    await renderApp();
    await click('[title="Адепты"]');

    await typePrice('500', { blur: true });

    expect(storageMocks.saveStudentPrice).toHaveBeenCalledWith(maryam.id, 500);
    expect(container.querySelector('.status-message')?.textContent).toContain('Не удалось сохранить цену адепта');
    expect(document.body.querySelector<HTMLInputElement>('.student-lists .student-price-field input')?.value).toBe('350');
  });

  it('does not save a student price that was not changed', async () => {
    await renderApp();
    await click('[title="Адепты"]');

    // The first value makes the second one a real change of the field.
    await typePrice('400', { blur: false });
    await typePrice('350', { blur: true });

    expect(storageMocks.saveStudentPrice).not.toHaveBeenCalled();
  });

  it('saves a typed student price when the dialog is closed by clicking outside it', async () => {
    await renderApp();
    await click('[title="Адепты"]');
    const input = document.body.querySelector<HTMLInputElement>('.student-lists .student-price-field input')!;
    input.focus();
    await typePrice('500', { blur: false });

    await act(async () => {
      document.body.querySelector('.modal-backdrop')!.dispatchEvent(new Event('mousedown', { bubbles: true }));
    });

    expect(document.body.querySelector('.student-modal')).toBeNull();
    expect(storageMocks.saveStudentPrice).toHaveBeenCalledWith(maryam.id, 500);
  });

  it('keeps a name typed while the previous student is being saved', async () => {
    let finishSaving = () => {};
    storageMocks.createStudent.mockImplementation((saved: Student) => new Promise((resolve) => {
      finishSaving = () => resolve(saved);
    }));
    await renderApp();
    await click('[title="Адепты"]');
    await fillStudentForm('Nora', 'S.');
    await submitStudentForm();
    await fillStudentForm('Boris', 'T.');

    await act(async () => finishSaving());

    expect(document.body.querySelector<HTMLInputElement>('.student-form input')?.value).toBe('Boris');
  });

  it('clears the new student form after the student is saved', async () => {
    await renderApp();
    await click('[title="Адепты"]');
    await fillStudentForm('Nora', 'S.');
    await submitStudentForm();

    expect(document.body.querySelector<HTMLInputElement>('.student-form input')?.value).toBe('');
  });

  it('does not repeat a problem with lessons in the student dialog', async () => {
    storageMocks.loadLessons.mockRejectedValue(new Error('offline'));
    await renderApp();
    expect(container.querySelector('.status-message')?.textContent).toContain('Не удалось загрузить расписание');

    await click('[title="Адепты"]');

    expect(document.body.querySelector('.student-modal .auth-error')).toBeNull();
  });

  it('keeps the new student form filled when saving the student fails', async () => {
    storageMocks.createStudent.mockRejectedValue(new Error('offline'));
    await renderApp();
    await click('[title="Адепты"]');
    await fillStudentForm('Nora', 'S.');
    await submitStudentForm();

    expect(document.body.querySelector<HTMLInputElement>('.student-form input')?.value).toBe('Nora');
    expect(document.body.querySelector('.student-modal')?.textContent).toContain('Не удалось сохранить адепта');
  });

  it('keeps the calendar usable while it refreshes after a return to the window', async () => {
    await renderApp();
    storageMocks.loadLessons.mockReturnValueOnce(new Promise(() => undefined));

    await act(async () => window.dispatchEvent(new Event('focus')));

    expect(storageMocks.loadLessons).toHaveBeenCalledTimes(2);
    expect(container.querySelector<HTMLButtonElement>('.slot')?.disabled).toBe(false);
    expect(container.querySelector('.calendar-state')).toBeNull();
  });

  it('shows the loading state of a refresh the user asked for', async () => {
    await renderApp();
    storageMocks.loadLessons.mockReturnValueOnce(new Promise(() => undefined));

    await click('[title="Обновить данные"]');

    expect(container.querySelector('.calendar-state')).not.toBeNull();
  });

  it('reloads lessons whose first load was overtaken by a student change', async () => {
    let finishFirstLoad: (lessons: Lesson[]) => void = () => {};
    storageMocks.loadLessons.mockImplementationOnce(() => new Promise((resolve) => {
      finishFirstLoad = resolve;
    }));
    await renderApp();
    await click('[title="Адепты"]');
    await fillStudentForm('Nora', 'S.');
    await submitStudentForm();

    await act(async () => finishFirstLoad([todayLesson]));

    expect(container.querySelector('.lesson-card')?.textContent).toContain('Maryam K.');
  });

  it('shows a duplicate student error inside the student dialog', async () => {
    await renderApp();
    await click('[title="Адепты"]');
    await fillStudentForm('maryam', 'k.');
    await submitStudentForm();

    expect(storageMocks.createStudent).not.toHaveBeenCalled();
    expect(document.body.querySelector('.student-modal')?.textContent).toContain('Такой адепт уже есть');
  });

  it('agrees counted words with their numbers', async () => {
    await renderApp();

    const summary = container.querySelector('.week-summary')?.textContent;
    expect(summary).toContain('1 занятие');
    expect(summary).toContain('1 адепт');
    expect(summary).not.toContain('занятий');
    expect(summary).not.toContain('адептов');
  });
});

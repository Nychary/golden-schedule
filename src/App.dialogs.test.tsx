// @vitest-environment happy-dom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyLesson } from './lessons';
import type { Lesson, Student } from './types';

const storageMocks = vi.hoisted(() => ({
  loadLessons: vi.fn(),
  loadStudents: vi.fn(),
  saveStudentPrice: vi.fn(),
}));

const accessMocks = vi.hoisted(() => ({
  loadCurrentAccessLevel: vi.fn(),
}));

vi.mock('./supabaseClient', () => ({ supabase: null }));

vi.mock('./scheduleStorage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./scheduleStorage')>()),
  ...storageMocks,
}));

vi.mock('./accessControl', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./accessControl')>()),
  ...accessMocks,
}));

import { App } from './App';

const maryam: Student = {
  id: 'maryam',
  firstName: 'Марьям',
  lastName: '',
  subject: 'english',
  pricePerLesson: 350,
};

const todayLesson: Lesson = {
  ...createEmptyLesson('2026-08-11', '09:00'),
  id: 'today',
  student: 'Марьям',
  subject: 'english',
  basePriceKopecks: 35_000,
  note: 'Повторить Past Simple',
};

describe('application dialogs', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 7, 11, 9, 5));
    localStorage.clear();
    accessMocks.loadCurrentAccessLevel.mockReset().mockResolvedValue('editor');
    storageMocks.loadLessons.mockReset().mockResolvedValue([todayLesson]);
    storageMocks.loadStudents.mockReset().mockResolvedValue([maryam]);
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

  async function press(key: string) {
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    });
  }

  describe('backup', () => {
    async function downloadBackup() {
      const files: Array<{ name: string; blob: Blob }> = [];
      let lastBlob: Blob | undefined;
      vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
        lastBlob = blob as Blob;
        return 'blob:backup';
      });
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(this: HTMLAnchorElement) {
        files.push({ name: this.download, blob: lastBlob! });
      });
      await click('[title="Резервная копия"]');
      await click('.backup-modal .primary-button');
      return files;
    }

    it('downloads every stored lesson and student with a dated file name', async () => {
      await renderApp();
      // Another device has added a lesson since this page was opened.
      const addedElsewhere = { ...todayLesson, id: 'added-elsewhere', date: '2027-01-15' };
      storageMocks.loadLessons.mockResolvedValue([todayLesson, addedElsewhere]);

      const files = await downloadBackup();

      expect(files.map(({ name }) => name)).toEqual(['golden-schedule-2026-08-11-09-05.json']);
      expect(JSON.parse(await files[0].blob.text())).toEqual({
        format: 'golden-schedule-backup',
        version: 1,
        createdAt: new Date(2026, 7, 11, 9, 5).toISOString(),
        students: [maryam],
        lessons: [todayLesson, addedElsewhere],
      });
      expect(document.body.querySelector('.backup-modal')?.textContent).toContain('2 занятия, 1 адепт');
    });

    it.each(['loadLessons', 'loadStudents'] as const)('downloads nothing when %s fails', async (failingLoad) => {
      await renderApp();
      storageMocks[failingLoad].mockRejectedValue(new Error('offline'));

      const files = await downloadBackup();

      expect(files).toEqual([]);
      expect(document.body.querySelector('.backup-modal')?.textContent).toContain('Не удалось создать копию');
    });

    it('is not offered to readonly users', async () => {
      accessMocks.loadCurrentAccessLevel.mockResolvedValue('readonly');
      await renderApp();

      expect(container.querySelector('.lesson-card')).not.toBeNull();
      expect(container.querySelector('[title="Резервная копия"]')).toBeNull();
    });
  });

  it('closes only the upper of two open dialogs on Escape', async () => {
    storageMocks.loadStudents.mockResolvedValue([]);
    await renderApp();
    await click('.slot:not(.has-lesson)');
    await click('.link-button');
    expect(document.body.querySelector('.student-modal')).not.toBeNull();

    await press('Escape');
    expect(document.body.querySelector('.student-modal')).toBeNull();
    expect(document.body.querySelector('form.lesson-modal')).not.toBeNull();

    await press('Escape');
    expect(document.body.querySelector('form.lesson-modal')).toBeNull();
  });

  it('keeps the dialog open when the press starts inside it', async () => {
    await renderApp();
    await click('.lesson-card');

    await act(async () => {
      document.body.querySelector('.lesson-modal h2')!.dispatchEvent(new Event('mousedown', { bubbles: true }));
    });

    expect(document.body.querySelector('.lesson-modal')).not.toBeNull();
  });

  it('keeps the saved student price when the field is left empty', async () => {
    await renderApp();
    await click('[title="Адепты"]');
    const input = document.body.querySelector<HTMLInputElement>('.student-lists .student-price-field input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });

    expect(input.value).toBe('350');
    expect(storageMocks.saveStudentPrice).not.toHaveBeenCalled();
  });

  it('lets readonly users look without offering any change', async () => {
    accessMocks.loadCurrentAccessLevel.mockResolvedValue('readonly');
    await renderApp();

    await click('.lesson-card');
    expect(document.body.querySelector('.lesson-modal')).toBeNull();
    expect(container.querySelector('.lesson-card')?.getAttribute('draggable')).toBe('false');

    await click('[title="Адепты"]');
    const studentModal = document.body.querySelector('.student-modal');
    expect(studentModal?.querySelector('form')).toBeNull();
    expect(studentModal?.querySelector('[title="Удалить адепта"]')).toBeNull();
    expect(studentModal?.querySelector<HTMLInputElement>('.student-price-field input')?.disabled).toBe(true);
  });
});

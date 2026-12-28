// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyTheme,
  getDayTheme,
  DEFAULT_THEME,
  getNextTheme,
  persistTheme,
  isDarkTheme,
  readStoredTheme,
  THEME_STORAGE_KEY,
  THEMES,
} from './theme';

describe('theme preference', () => {
  afterEach(() => {
    delete document.documentElement.dataset.theme;
    document.documentElement.style.colorScheme = '';
  });

  it('uses light for missing or invalid values and restores valid values', () => {
    expect(readStoredTheme({ getItem: () => null })).toBe(DEFAULT_THEME);
    expect(readStoredTheme({ getItem: () => 'sepia' })).toBe(DEFAULT_THEME);
    expect(readStoredTheme({ getItem: () => 'dark' })).toBe('dark');
    expect(readStoredTheme({ getItem: () => 'light' })).toBe('light');
    for (const { value } of THEMES) {
      expect(readStoredTheme({ getItem: () => value })).toBe(value);
    }
  });

  it('falls back to light when browser storage cannot be read', () => {
    expect(readStoredTheme({ getItem: () => { throw new Error('blocked'); } })).toBe('light');
  });

  it('applies the root attribute and persists the exact key', () => {
    const setItem = vi.fn();

    applyTheme('dark', document.documentElement);
    persistTheme('dark', { setItem });

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(setItem).toHaveBeenCalledWith(THEME_STORAGE_KEY, 'dark');
    expect(getNextTheme('dark')).toBe('light');
    expect(getNextTheme('light')).toBe('dark');
  });

  it('switches between light and dark inside the chosen pair', () => {
    expect(getNextTheme('jade')).toBe('lanterns');
    expect(getNextTheme('lanterns')).toBe('jade');

    applyTheme('jade', document.documentElement);
    expect(document.documentElement.dataset.theme).toBe('jade');
    expect(document.documentElement.style.colorScheme).toBe('light');
    applyTheme('lanterns', document.documentElement);
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(THEMES.map(({ value }) => isDarkTheme(value))).toEqual([false, true, false, true]);
    expect(THEMES.map(({ value }) => getDayTheme(value))).toEqual(['light', 'light', 'jade', 'jade']);
  });

  it('does not throw when browser storage cannot be written', () => {
    expect(() => persistTheme('dark', {
      setItem: () => { throw new Error('blocked'); },
    })).not.toThrow();
  });
});

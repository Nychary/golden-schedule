import { readStoredChoice, storeChoice } from './storedChoice';

export type Theme = 'light' | 'dark' | 'jade' | 'lanterns';

/** Themes come in pairs of a light and a dark one; the sun and moon button switches inside the pair. */
export const THEMES: ReadonlyArray<{ value: Theme; label: string }> = [
  { value: 'light', label: 'Золотая светлая' },
  { value: 'dark', label: 'Золотая тёмная' },
  { value: 'jade', label: 'Нефрит' },
  { value: 'lanterns', label: 'Фонари' },
];

const NEXT_THEME: Record<Theme, Theme> = {
  light: 'dark',
  dark: 'light',
  jade: 'lanterns',
  lanterns: 'jade',
};

export const DEFAULT_THEME: Theme = 'light';
export const THEME_STORAGE_KEY = 'golden-schedule-theme';

export function readStoredTheme(storage?: Pick<Storage, 'getItem'>) {
  return readStoredChoice(THEME_STORAGE_KEY, THEMES, DEFAULT_THEME, storage);
}

export function persistTheme(theme: Theme, storage?: Pick<Storage, 'setItem'>) {
  storeChoice(THEME_STORAGE_KEY, theme, storage);
}

export function isDarkTheme(theme: Theme) {
  return theme === 'dark' || theme === 'lanterns';
}

export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement) {
  root.dataset.theme = theme;
  root.style.colorScheme = isDarkTheme(theme) ? 'dark' : 'light';
}

export function getNextTheme(theme: Theme) {
  return NEXT_THEME[theme];
}

/** The light theme of the same pair. Night themes are for the tutor only, everyone else gets this one. */
export function getDayTheme(theme: Theme) {
  return isDarkTheme(theme) ? NEXT_THEME[theme] : theme;
}

import lightZhongli from './assets/ultimate.webp';
import darkZhongli from './assets/ultimate-dark.webp';
import type { Theme } from './theme';
import { CHARACTER_VISIBLE_LEFT_RATIO } from './workspaceScale';

export type CharacterArtwork = {
  src: string;
  alt: string;
  visibleLeftRatio: number;
  scheduleOverlap: number;
};

const LIGHT_ARTWORK: CharacterArtwork = {
  src: lightZhongli,
  alt: 'Чжун Ли',
  visibleLeftRatio: CHARACTER_VISIBLE_LEFT_RATIO,
  scheduleOverlap: 0,
};

const DARK_ARTWORK: CharacterArtwork = { ...LIGHT_ARTWORK, src: darkZhongli };

export const CHARACTER_ARTWORK: Record<Theme, CharacterArtwork> = {
  light: LIGHT_ARTWORK,
  dark: DARK_ARTWORK,
  jade: LIGHT_ARTWORK,
  lanterns: DARK_ARTWORK,
};

export const REFERENCE_WORKSPACE_WIDTH = 1920;
export const REFERENCE_WORKSPACE_HEIGHT = 1080;
const DESKTOP_WORKSPACE_MIN_WIDTH = 901;
const REFERENCE_SCHEDULE_RIGHT_EDGE = 1448;
const CHARACTER_ASPECT_RATIO = 2988 / 4608;
const CHARACTER_VERTICAL_INSET = 24;
const CHARACTER_MAX_VIEWPORT_WIDTH_RATIO = 0.30;
export const CHARACTER_TRANSPARENT_LEFT_RATIO = 494 / 2988;
const CHARACTER_SCHEDULE_UNDERLAY_RATIO = 494 / 2988;
export const CHARACTER_LAYOUT_RIGHT_INSET = 16;
export const CHARACTER_VISIBLE_LEFT_RATIO = 323 / 2988;
export const SCHEDULE_CHARACTER_GAP = 4;

export type DesktopWorkspaceLayout = {
  scheduleScale: number;
  scheduleWidth: number;
  scheduleHeight: number;
  characterWidth: number;
  characterHeight: number;
};

const FALLBACK_DESKTOP_LAYOUT: DesktopWorkspaceLayout = {
  scheduleScale: 1,
  scheduleWidth: REFERENCE_SCHEDULE_RIGHT_EDGE,
  scheduleHeight: REFERENCE_WORKSPACE_HEIGHT,
  characterWidth: 0,
  characterHeight: 0,
};

function isPositiveFinite(value: number) {
  return Number.isFinite(value) && value > 0;
}

export function isDesktopWorkspace(width: number) {
  return isPositiveFinite(width) && width >= DESKTOP_WORKSPACE_MIN_WIDTH;
}

export function calculateDesktopWorkspaceLayout(
  width: number,
  height: number,
): DesktopWorkspaceLayout {
  if (!isPositiveFinite(width) || !isPositiveFinite(height)) {
    return FALLBACK_DESKTOP_LAYOUT;
  }

  const heightLimitedCharacterHeight = Math.max(0, height - CHARACTER_VERTICAL_INSET);
  const heightLimitedCharacterWidth = heightLimitedCharacterHeight * CHARACTER_ASPECT_RATIO;
  const characterWidth = Math.min(
    heightLimitedCharacterWidth,
    width * CHARACTER_MAX_VIEWPORT_WIDTH_RATIO,
  );
  const characterHeight = characterWidth / CHARACTER_ASPECT_RATIO;
  const characterTransparentLeftInset =
    characterWidth * CHARACTER_TRANSPARENT_LEFT_RATIO;
  const characterScheduleUnderlay =
    characterWidth * CHARACTER_SCHEDULE_UNDERLAY_RATIO;
  const scheduleWidth = Math.max(
    1,
    width
      - characterWidth
      - CHARACTER_LAYOUT_RIGHT_INSET
      - SCHEDULE_CHARACTER_GAP
      + characterTransparentLeftInset
      + characterScheduleUnderlay,
  );
  const scheduleScale = scheduleWidth / REFERENCE_SCHEDULE_RIGHT_EDGE;

  return {
    scheduleScale,
    scheduleWidth,
    scheduleHeight: REFERENCE_WORKSPACE_HEIGHT * scheduleScale,
    characterWidth,
    characterHeight,
  };
}

export type ZoomAwareWorkspaceLayout = DesktopWorkspaceLayout & {
  scheduleViewportWidth: number;
  characterRightInset: number;
  relativeZoom: number;
};

export function calculateZoomAwareWorkspaceLayout(
  width: number,
  height: number,
  currentPixelRatio: number,
  initialPixelRatio: number,
  characterVisibleLeftRatio = CHARACTER_VISIBLE_LEFT_RATIO,
  characterScheduleOverlap = 0,
): ZoomAwareWorkspaceLayout {
  const candidateZoom =
    isPositiveFinite(currentPixelRatio) && isPositiveFinite(initialPixelRatio)
      ? currentPixelRatio / initialPixelRatio
      : 1;
  const relativeZoom = isPositiveFinite(candidateZoom) ? candidateZoom : 1;
  const normalizedViewportWidth = width * relativeZoom;
  const normalizedLayout = calculateDesktopWorkspaceLayout(
    normalizedViewportWidth,
    height * relativeZoom,
  );
  const safeCharacterVisibleLeftRatio =
    Number.isFinite(characterVisibleLeftRatio)
    && characterVisibleLeftRatio >= 0
    && characterVisibleLeftRatio <= 1
      ? characterVisibleLeftRatio
      : CHARACTER_VISIBLE_LEFT_RATIO;
  const safeCharacterScheduleOverlap =
    Number.isFinite(characterScheduleOverlap) && characterScheduleOverlap > 0
      ? characterScheduleOverlap
      : 0;
  const normalizedCharacterScheduleOffset =
    safeCharacterScheduleOverlap > 0
      ? -safeCharacterScheduleOverlap * relativeZoom
      : SCHEDULE_CHARACTER_GAP;
  const normalizedCharacterVisibleLeftInset =
    normalizedLayout.characterWidth * safeCharacterVisibleLeftRatio;
  const normalizedCharacterRightInset =
    normalizedViewportWidth
    - normalizedLayout.characterWidth
    + normalizedCharacterVisibleLeftInset
    - normalizedLayout.scheduleWidth
    - normalizedCharacterScheduleOffset;

  return {
    ...normalizedLayout,
    scheduleViewportWidth: normalizedLayout.scheduleWidth / relativeZoom,
    characterWidth: normalizedLayout.characterWidth / relativeZoom,
    characterHeight: normalizedLayout.characterHeight / relativeZoom,
    characterRightInset: normalizedCharacterRightInset / relativeZoom,
    relativeZoom,
  };
}

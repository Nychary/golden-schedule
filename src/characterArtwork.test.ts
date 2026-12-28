import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import darkMetadata from './assets/ultimate-dark.meta.json';
import { CHARACTER_ARTWORK } from './characterArtwork';
import { CHARACTER_VISIBLE_LEFT_RATIO } from './workspaceScale';

type AlphaBounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

async function readAlphaBounds(fileName: string): Promise<AlphaBounds> {
  const { data, info } = await sharp(resolve(process.cwd(), fileName))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const bounds: AlphaBounds = {
    left: info.width,
    top: info.height,
    right: -1,
    bottom: -1,
  };

  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      const alpha = data[(y * info.width + x) * info.channels + 3];
      if (alpha < 16) continue;
      bounds.left = Math.min(bounds.left, x);
      bounds.top = Math.min(bounds.top, y);
      bounds.right = Math.max(bounds.right, x);
      bounds.bottom = Math.max(bounds.bottom, y);
    }
  }

  if (bounds.right < bounds.left || bounds.bottom < bounds.top) {
    throw new Error(`No visible alpha content in ${fileName}`);
  }

  return bounds;
}

async function readMeaningfulVisibleLeft(fileName: string): Promise<number> {
  const { data, info } = await sharp(resolve(process.cwd(), fileName))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  for (let x = 0; x < info.width; x += 1) {
    let visiblePixels = 0;
    for (let y = 0; y < info.height; y += 1) {
      const alpha = data[(y * info.width + x) * info.channels + 3];
      if (alpha >= 16) visiblePixels += 1;
    }
    if (visiblePixels >= 4) return x;
  }

  throw new Error(`No meaningful visible alpha content in ${fileName}`);
}

// Decoding the full-size drawings takes seconds when the machine is busy.
describe('character artwork configuration', { timeout: 30_000 }, () => {
  it('keeps separate light and dark assets', () => {
    expect(CHARACTER_ARTWORK.light.src).toContain('ultimate.webp');
    expect(CHARACTER_ARTWORK.dark.src).toContain('ultimate-dark.webp');
    expect(CHARACTER_ARTWORK.light.src).not.toBe(CHARACTER_ARTWORK.dark.src);
    expect(CHARACTER_ARTWORK.light.scheduleOverlap).toBe(0);
    expect(CHARACTER_ARTWORK.dark.scheduleOverlap).toBe(0);
  });

  it('uses normalized dark asset metadata for collision positioning', () => {
    expect(darkMetadata.width).toBe(2988);
    expect(darkMetadata.height).toBe(4608);
    expect(darkMetadata.visibleLeftX).toBeGreaterThanOrEqual(0);
    expect(darkMetadata.visibleLeftRatio).toBeCloseTo(
      darkMetadata.visibleLeftX / darkMetadata.width,
      12,
    );
    expect(CHARACTER_ARTWORK.dark.visibleLeftRatio).toBe(
      CHARACTER_VISIBLE_LEFT_RATIO,
    );
    expect(
      Math.abs(darkMetadata.visibleLeftRatio - CHARACTER_VISIBLE_LEFT_RATIO),
    ).toBeLessThanOrEqual(1 / darkMetadata.width + Number.EPSILON);
  });

  it('uses the light canvas and contains no opaque background corners', async () => {
    const { data, info } = await sharp(
      resolve(process.cwd(), 'src/assets/ultimate-dark.png'),
    )
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    expect(info.width).toBe(2988);
    expect(info.height).toBe(4608);
    expect(info.channels).toBe(4);

    const cornerOffsets = [
      0,
      info.width - 1,
      (info.height - 1) * info.width,
      info.height * info.width - 1,
    ].map((pixel) => pixel * info.channels + 3);

    for (const offset of cornerOffsets) {
      expect(data[offset]).toBeLessThan(16);
    }
  });

  it('fits the replacement inside the light alpha bounds from top to bottom', async () => {
    const [lightBounds, darkBounds] = await Promise.all([
      readAlphaBounds('src/assets/ultimate.png'),
      readAlphaBounds('src/assets/ultimate-dark.png'),
    ]);

    expect(darkBounds.left).toBeGreaterThanOrEqual(lightBounds.left);
    expect(darkBounds.right).toBeLessThanOrEqual(lightBounds.right);
    expect(darkBounds.top).toBeGreaterThanOrEqual(lightBounds.top);
    expect(darkBounds.bottom).toBeLessThanOrEqual(lightBounds.bottom);
    expect(Math.abs(darkBounds.top - lightBounds.top)).toBeLessThanOrEqual(2);
    expect(darkBounds.bottom).toBe(lightBounds.bottom);
  });

  it('aligns the replacement meaningful visible-left with the light asset', async () => {
    const [lightVisibleLeft, darkVisibleLeft] = await Promise.all([
      readMeaningfulVisibleLeft('src/assets/ultimate.png'),
      readMeaningfulVisibleLeft('src/assets/ultimate-dark.png'),
    ]);

    expect(Math.abs(darkVisibleLeft - lightVisibleLeft)).toBeLessThanOrEqual(1);
  });

  it.each(['ultimate', 'ultimate-dark', 'chibi-classroom-no-kinich'])(
    'serves a light copy of %s that looks like its original',
    async (name) => {
      const copyPath = resolve(process.cwd(), `src/assets/${name}.webp`);
      const { width, height } = await sharp(copyPath).metadata();
      const [copy, original] = await Promise.all([copyPath, copyPath.replace('.webp', '.png')].map((path) =>
        sharp(path).resize(width, height).ensureAlpha().raw().toBuffer(),
      ));

      // The lower part of a character fades out on purpose.
      const comparedLength = name.startsWith('ultimate') ? copy.length * 0.7 : copy.length;
      let difference = 0;
      for (let index = 0; index < comparedLength; index += 1) {
        // The color under a transparent pixel is never seen.
        const isHidden = original[index - (index % 4) + 3] === 0;
        difference += isHidden ? 0 : Math.abs(copy[index] - original[index]);
      }

      expect(difference / comparedLength).toBeLessThan(3);
      expect(statSync(copyPath).size).toBeLessThan(600_000);
    },
  );

  it.each(['ultimate', 'ultimate-dark'])('fades %s out where the drawing is cut', async (name) => {
    const { data, info } = await sharp(resolve(process.cwd(), `src/assets/${name}.webp`))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const strongestAlphaAt = (heightRatio: number) => {
      const rowStart = Math.round((info.height - 1) * heightRatio) * info.width * info.channels;
      let strongest = 0;
      for (let index = rowStart + 3; index < rowStart + info.width * info.channels; index += info.channels) {
        strongest = Math.max(strongest, data[index]);
      }
      return strongest;
    };

    expect(strongestAlphaAt(0.7)).toBe(255);
    expect(strongestAlphaAt(0.86)).toBeGreaterThan(90);
    expect(strongestAlphaAt(0.86)).toBeLessThan(165);
    expect(strongestAlphaAt(1)).toBeLessThan(6);
  });

  it('serves the dark character without a light rim or a hole in the face', async () => {
    const { data, info } = await sharp(resolve(process.cwd(), 'src/assets/ultimate-dark.webp'))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const alphaAt = (x: number, y: number) => data[(y * info.width + x) * info.channels + 3];
    // Below this row the figure fades out, so its transparent pixels are not the contour.
    const fadeStart = Math.floor(info.height * 0.7);
    let rimPixels = 0;
    let lightRimPixels = 0;
    for (let index = 0; index < fadeStart * info.width * info.channels; index += info.channels) {
      if (data[index + 3] < 16 || data[index + 3] > 230) continue;
      rimPixels += 1;
      if (0.2126 * data[index] + 0.7152 * data[index + 1] + 0.0722 * data[index + 2] > 120) lightRimPixels += 1;
    }
    expect(rimPixels).toBeGreaterThan(5_000);
    expect(lightRimPixels / rimPixels).toBeLessThan(0.2);

    // The lit cheek next to the earring once was cut out together with the background.
    for (let y = 400; y <= 520; y += 1) {
      for (let x = 900; x <= 960; x += 1) {
        expect(alphaAt(x, y), `cheek at ${x}, ${y}`).toBeGreaterThan(250);
      }
    }
  });

  it('has no systematic key-color or capped-olive edge contamination', async () => {
    const { data, info } = await sharp(
      resolve(process.cwd(), 'src/assets/ultimate-dark.png'),
    )
      .raw()
      .toBuffer({ resolveWithObject: true });
    let blueKeyPixels = 0;
    let cappedOlivePixels = 0;

    for (let index = 0; index < data.length; index += info.channels) {
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const alpha = data[index + 3];

      if (alpha >= 16 && alpha <= 128) {
        if (blue > red + 16 && blue > green + 16) {
          blueKeyPixels += 1;
        }

        if (
          green === Math.max(red, blue)
          && green > Math.min(red, blue) + 8
        ) {
          cappedOlivePixels += 1;
        }
      }
    }

    expect(blueKeyPixels).toBeLessThanOrEqual(50);
    expect(cappedOlivePixels).toBeLessThanOrEqual(200);
  });
});

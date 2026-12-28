import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';

const temporaryDirectories: string[] = [];

async function visibleBounds(path: string) {
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let left = info.width;
  let top = info.height;
  let right = -1;
  let bottom = -1;

  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      const alpha = data[(y * info.width + x) * info.channels + 3];
      if (alpha < 16) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }

  return { left, top, right, bottom };
}

async function meaningfulVisibleLeft(path: string) {
  const { data, info } = await sharp(path)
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

  return info.width;
}

async function countPixels(
  path: string,
  predicate: (red: number, green: number, blue: number, alpha: number) => boolean,
) {
  const { data, info } = await sharp(path)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let count = 0;

  for (let index = 0; index < data.length; index += info.channels) {
    if (predicate(data[index], data[index + 1], data[index + 2], data[index + 3])) {
      count += 1;
    }
  }

  return count;
}

// Every case starts the script in its own process and handles full-size images.
vi.setConfig({ testTimeout: 30_000 });

describe('prepare-character reference geometry', () => {
  afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('contains and bottom-right aligns input inside reference alpha bounds', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'prepare-character-'));
    temporaryDirectories.push(directory);
    const input = join(directory, 'input.png');
    const reference = join(directory, 'reference.png');
    const output = join(directory, 'output.png');
    const metadata = join(directory, 'metadata.json');

    await sharp({
      create: { width: 120, height: 180, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([{ input: await sharp({ create: { width: 60, height: 90, channels: 4, background: { r: 80, g: 40, b: 20, alpha: 1 } } }).png().toBuffer(), left: 20, top: 30 }])
      .png()
      .toFile(input);

    await sharp({
      create: { width: 2988, height: 4608, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([{ input: await sharp({ create: { width: 2589, height: 4551, channels: 4, background: { r: 60, g: 30, b: 20, alpha: 1 } } }).png().toBuffer(), left: 324, top: 57 }])
      .png()
      .toFile(reference);

    execFileSync(process.execPath, [
      resolve('scripts/prepare-character.mjs'),
      input,
      output,
      metadata,
      '--reference',
      reference,
    ]);

    const bounds = await visibleBounds(output);
    const savedMetadata = JSON.parse(readFileSync(metadata, 'utf8'));

    expect(bounds.left).toBe(324);
    expect(bounds.right).toBe(2912);
    expect(bounds.bottom).toBe(4607);
    expect(bounds.top).toBeGreaterThanOrEqual(57);
    expect(savedMetadata.width).toBe(2988);
    expect(savedMetadata.height).toBe(4608);
    expect(savedMetadata.visibleLeftX).toBe(324);
  });

  it('aligns every sparse-edge color without overlap or reference-bound escape', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'prepare-character-'));
    temporaryDirectories.push(directory);
    const input = join(directory, 'input.png');
    const reference = join(directory, 'reference.png');
    const output = join(directory, 'output.png');
    const metadata = join(directory, 'metadata.json');

    const sparseEdge = await sharp({
      create: {
        width: 60,
        height: 90,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite([
        {
          input: await sharp({
            create: {
              width: 58,
              height: 90,
              channels: 4,
              background: { r: 80, g: 40, b: 20, alpha: 1 },
            },
          })
            .png()
            .toBuffer(),
          left: 2,
          top: 0,
        },
        {
          input: await sharp({
            create: {
              width: 2,
              height: 90,
              channels: 4,
              background: { r: 0, g: 0, b: 0, alpha: 0 },
            },
          })
            .composite([
              {
                input: Buffer.from([
                  12, 240, 24, 255,
                  12, 240, 24, 255,
                  12, 240, 24, 255,
                ]),
                raw: { width: 1, height: 3, channels: 4 },
                left: 0,
                top: 0,
              },
              {
                input: Buffer.from([
                  240, 12, 220, 255,
                  240, 12, 220, 255,
                  240, 12, 220, 255,
                ]),
                raw: { width: 1, height: 3, channels: 4 },
                left: 1,
                top: 0,
              },
            ])
            .png()
            .toBuffer(),
          left: 0,
          top: 0,
        },
      ])
      .png()
      .toBuffer();

    await sharp({
      create: {
        width: 120,
        height: 180,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite([{ input: sparseEdge, left: 20, top: 30 }])
      .png()
      .toFile(input);

    await sharp({
      create: {
        width: 2988,
        height: 4608,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite([
        {
          input: await sharp({
            create: {
              width: 60,
              height: 90,
              channels: 4,
              background: { r: 60, g: 30, b: 20, alpha: 1 },
            },
          })
            .png()
            .toBuffer(),
          left: 324,
          top: 57,
        },
      ])
      .png()
      .toFile(reference);

    execFileSync(process.execPath, [
      resolve('scripts/prepare-character.mjs'),
      input,
      output,
      metadata,
      '--reference',
      reference,
    ]);

    const bounds = await visibleBounds(output);
    const savedMetadata = JSON.parse(readFileSync(metadata, 'utf8'));
    expect(bounds.left).toBeGreaterThanOrEqual(324);
    expect(bounds.top).toBeGreaterThanOrEqual(57);
    expect(bounds.right).toBeLessThanOrEqual(383);
    expect(bounds.bottom).toBeLessThanOrEqual(146);
    expect(await meaningfulVisibleLeft(output)).toBe(324);
    expect(savedMetadata.visibleLeftX).toBe(324);
    expect(
      await countPixels(
        output,
        (red, green, blue, alpha) => alpha >= 16 && green > red + 80 && green > blue + 80,
      ),
    ).toBeGreaterThan(0);
    expect(
      await countPixels(
        output,
        (red, green, blue, alpha) => alpha >= 16 && red > green + 80 && blue > green + 80,
      ),
    ).toBeGreaterThan(0);
    expect(
      await countPixels(
        output,
        (red, green, blue, alpha) => (
          alpha >= 16 && red > green + 20 && green > blue + 10
        ),
      ),
    ).toBeGreaterThan(0);
  });

  it('preserves centered contain behavior without a reference', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'prepare-character-'));
    temporaryDirectories.push(directory);
    const input = join(directory, 'input.png');
    const output = join(directory, 'output.png');
    const metadata = join(directory, 'metadata.json');

    await sharp({
      create: {
        width: 300,
        height: 300,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite([
        {
          input: await sharp({
            create: {
              width: 100,
              height: 200,
              channels: 4,
              background: { r: 80, g: 40, b: 20, alpha: 1 },
            },
          })
            .png()
            .toBuffer(),
          left: 100,
          top: 50,
        },
      ])
      .png()
      .toFile(input);

    execFileSync(process.execPath, [
      resolve('scripts/prepare-character.mjs'),
      input,
      output,
      metadata,
    ]);

    const { data, info } = await sharp(output)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const bounds = await visibleBounds(output);
    const savedMetadata = JSON.parse(readFileSync(metadata, 'utf8'));
    const cornerAlpha = [
      data[3],
      data[(info.width - 1) * info.channels + 3],
      data[((info.height - 1) * info.width) * info.channels + 3],
      data[(info.height * info.width - 1) * info.channels + 3],
    ];

    expect(info.width).toBe(2988);
    expect(info.height).toBe(4608);
    expect(info.channels).toBe(4);
    expect(Math.abs(bounds.left - (info.width - 1 - bounds.right))).toBeLessThanOrEqual(1);
    expect(Math.abs(bounds.top - (info.height - 1 - bounds.bottom))).toBeLessThanOrEqual(1);
    const visibleWidth = bounds.right - bounds.left + 1;
    const visibleHeight = bounds.bottom - bounds.top + 1;
    expect(visibleWidth).toBeGreaterThanOrEqual(990);
    expect(visibleWidth).toBeLessThanOrEqual(1010);
    expect(visibleHeight / visibleWidth).toBeCloseTo(2, 1);
    expect(savedMetadata.visibleLeftX).toBe(await meaningfulVisibleLeft(output));
    expect(cornerAlpha.every((alpha) => alpha < 16)).toBe(true);
  });
});

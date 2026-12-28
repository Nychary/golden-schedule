import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';

const argumentsList = process.argv.slice(2);
const [inputArgument, outputArgument, metadataArgument] = argumentsList;
const referenceFlagIndex = argumentsList.indexOf('--reference');
const referenceArgument = referenceFlagIndex >= 0
  ? argumentsList[referenceFlagIndex + 1]
  : undefined;

if (!inputArgument || !outputArgument || !metadataArgument) {
  throw new Error(
    'Usage: npm run prepare:character -- <input.png> <output.png> <metadata.json> [--reference <reference.png>]',
  );
}
if (referenceFlagIndex >= 0 && !referenceArgument) {
  throw new Error('--reference requires a PNG path');
}

const width = 2988;
const height = 4608;
const alphaThreshold = 16;
const minimumVisiblePixelsPerColumn = 4;
const inputPath = resolve(inputArgument);
const outputPath = resolve(outputArgument);
const metadataPath = resolve(metadataArgument);

await mkdir(dirname(outputPath), { recursive: true });
await mkdir(dirname(metadataPath), { recursive: true });

async function readAlphaBounds(path) {
  const { data, info } = await sharp(path)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let left = info.width;
  let top = info.height;
  let right = -1;
  let bottom = -1;

  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      const alpha = data[(y * info.width + x) * info.channels + 3];
      if (alpha < alphaThreshold) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }

  if (right < left || bottom < top) {
    throw new Error(`Image has no visible alpha content: ${path}`);
  }

  return {
    left,
    top,
    right,
    bottom,
    width: right - left + 1,
    height: bottom - top + 1,
  };
}

async function readMeaningfulVisibleLeft(input) {
  const { data, info } = await sharp(input)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  for (let x = 0; x < info.width; x += 1) {
    let visiblePixels = 0;
    for (let y = 0; y < info.height; y += 1) {
      const alpha = data[(y * info.width + x) * info.channels + 3];
      if (alpha >= alphaThreshold) visiblePixels += 1;
    }
    if (visiblePixels >= minimumVisiblePixelsPerColumn) return x;
  }

  throw new Error('Image has no meaningful visible alpha content');
}

function isContained(bounds, referenceBounds) {
  return bounds.left >= referenceBounds.left
    && bounds.top >= referenceBounds.top
    && bounds.right <= referenceBounds.right
    && bounds.bottom <= referenceBounds.bottom;
}

async function normalizeToReference(
  croppedInput,
  referenceBounds,
  referenceVisibleLeft,
) {
  const maximumInset = Math.min(
    referenceBounds.width - 1,
    referenceBounds.height - minimumVisiblePixelsPerColumn,
  );

  for (let inset = 0; inset <= maximumInset; inset += 1) {
    const containedWidth = referenceBounds.width - inset;
    const containedHeight = referenceBounds.height - inset;
    const contained = await sharp(croppedInput)
      .resize({
        width: containedWidth,
        height: containedHeight,
        fit: 'contain',
        position: 'southeast',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png()
      .toBuffer();

    let containedBounds;
    let containedVisibleLeft;
    try {
      containedBounds = await readAlphaBounds(contained);
      containedVisibleLeft = await readMeaningfulVisibleLeft(contained);
    } catch {
      break;
    }

    const placement = {
      left: referenceBounds.right - containedWidth + 1,
      top: referenceBounds.bottom - containedHeight + 1,
    };
    const candidateBounds = {
      left: placement.left + containedBounds.left,
      top: placement.top + containedBounds.top,
      right: placement.left + containedBounds.right,
      bottom: placement.top + containedBounds.bottom,
    };
    const candidateVisibleLeft = placement.left + containedVisibleLeft;
    const horizontalOffset = referenceVisibleLeft - candidateVisibleLeft;
    const alignedBounds = {
      left: candidateBounds.left + horizontalOffset,
      top: candidateBounds.top,
      right: candidateBounds.right + horizontalOffset,
      bottom: candidateBounds.bottom,
    };
    const alignedPlacement = {
      left: placement.left + horizontalOffset,
      top: placement.top,
    };
    const completeCandidateFitsCanvas = alignedPlacement.left >= 0
      && alignedPlacement.top >= 0
      && alignedPlacement.left + containedWidth <= width
      && alignedPlacement.top + containedHeight <= height;

    if (
      !isContained(alignedBounds, referenceBounds)
      || !completeCandidateFitsCanvas
    ) continue;

    const aligned = await sharp({
      create: {
        width,
        height,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite([{
        input: contained,
        left: alignedPlacement.left,
        top: alignedPlacement.top,
      }])
      .png()
      .toBuffer();

    if (await readMeaningfulVisibleLeft(aligned) !== referenceVisibleLeft) {
      continue;
    }
    return aligned;
  }

  throw new Error(
    'Unable to align the complete character to the reference without clipping visible pixels',
  );
}

async function normalizeCharacter() {
  if (!referenceArgument) {
    return sharp(inputPath)
      .ensureAlpha()
      .resize({
        width,
        height,
        fit: 'contain',
        position: 'centre',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png()
      .toBuffer();
  }

  const inputBounds = await readAlphaBounds(inputPath);
  const referenceBounds = await readAlphaBounds(resolve(referenceArgument));
  if (referenceBounds.right >= width || referenceBounds.bottom >= height) {
    throw new Error('Reference alpha bounds exceed the normalized canvas');
  }

  const croppedInput = await sharp(inputPath)
    .ensureAlpha()
    .extract({
      left: inputBounds.left,
      top: inputBounds.top,
      width: inputBounds.width,
      height: inputBounds.height,
    })
    .png()
    .toBuffer();

  const referenceVisibleLeft = await readMeaningfulVisibleLeft(
    resolve(referenceArgument),
  );
  return normalizeToReference(
    croppedInput,
    referenceBounds,
    referenceVisibleLeft,
  );
}

const normalizedPng = await normalizeCharacter();

const reconstructed = await sharp(normalizedPng)
  .raw()
  .toBuffer({ resolveWithObject: true });
const pixelCount = reconstructed.info.width * reconstructed.info.height;
const visited = new Uint8Array(pixelCount);
const queue = new Int32Array(pixelCount);
let queueHead = 0;
let queueTail = 0;

for (let pixel = 0; pixel < pixelCount; pixel += 1) {
  const alpha = reconstructed.data[pixel * reconstructed.info.channels + 3];
  if (alpha >= 192) {
    visited[pixel] = 1;
    queue[queueTail] = pixel;
    queueTail += 1;
  }
}

while (queueHead < queueTail) {
  const pixel = queue[queueHead];
  queueHead += 1;
  const x = pixel % reconstructed.info.width;
  const neighbours = [
    x > 0 ? pixel - 1 : -1,
    x + 1 < reconstructed.info.width ? pixel + 1 : -1,
    pixel >= reconstructed.info.width ? pixel - reconstructed.info.width : -1,
    pixel + reconstructed.info.width < pixelCount
      ? pixel + reconstructed.info.width
      : -1,
  ];

  for (const neighbour of neighbours) {
    if (neighbour < 0 || visited[neighbour]) continue;

    const neighbourOffset = neighbour * reconstructed.info.channels;
    const sourceOffset = pixel * reconstructed.info.channels;
    reconstructed.data[neighbourOffset] = reconstructed.data[sourceOffset];
    reconstructed.data[neighbourOffset + 1] = reconstructed.data[sourceOffset + 1];
    reconstructed.data[neighbourOffset + 2] = reconstructed.data[sourceOffset + 2];
    visited[neighbour] = 1;
    queue[queueTail] = neighbour;
    queueTail += 1;
  }
}

for (let pixel = 0; pixel < pixelCount; pixel += 1) {
  const offset = pixel * reconstructed.info.channels;
  const alpha = reconstructed.data[offset + 3];
  if (alpha >= alphaThreshold && !visited[pixel]) {
    throw new Error('Prepared character has visible edge pixels without interior color');
  }
  if (alpha === 0) {
    reconstructed.data[offset] = 0;
    reconstructed.data[offset + 1] = 0;
    reconstructed.data[offset + 2] = 0;
  }
}

const reconstructedPng = await sharp(reconstructed.data, {
  raw: {
    width: reconstructed.info.width,
    height: reconstructed.info.height,
    channels: reconstructed.info.channels,
  },
})
  .png()
  .toBuffer();

await sharp(reconstructedPng).toFile(outputPath);

const { data, info } = await sharp(reconstructedPng)
  .raw()
  .toBuffer({ resolveWithObject: true });

const visibleLeftX = await readMeaningfulVisibleLeft(reconstructedPng);

const cornerAlpha = [
  data[3],
  data[(info.width - 1) * info.channels + 3],
  data[((info.height - 1) * info.width) * info.channels + 3],
  data[(info.height * info.width - 1) * info.channels + 3],
];
if (cornerAlpha.some((alpha) => alpha >= alphaThreshold)) {
  throw new Error('Prepared character still has an opaque canvas background');
}

const metadata = {
  width: info.width,
  height: info.height,
  visibleLeftX,
  visibleLeftRatio: visibleLeftX / info.width,
};
await writeFile(metadataPath, `${JSON.stringify(metadata, null, 2)}\n`, 'utf8');
console.log(JSON.stringify(metadata));

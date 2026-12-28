/**
 * Cuts the dark character out of its drawing again.
 *
 * The transparent PNG has a light rim left from the old background and a hole in the lit cheek. The colors
 * under its transparent pixels are intact, though, so the background is known everywhere, and every pixel of
 * the contour can be split into the color of the figure and the background that shows through it.
 */
import sharp from 'sharp';

const DRAWING = 'src/assets/zhongli_transparent_cropped.png';

/** Parts of the drawing that are nearly as light as the background and must not be mistaken for it. */
const CHEEK = { left: 510, top: 274, right: 562, bottom: 356 };
const BOOK_PAGES = { left: 45, top: 535, right: 255, bottom: 622 };

/** The contour is repainted this many pixels deep; what lies deeper is taken from the drawing as it is. */
const CONTOUR_DEPTH = 3;
/** Strands of hair can continue this many pixels beyond the old outline. */
const CONTOUR_REACH = 4;
/** Scraps of background between strands are looked for this deep inside the old outline. */
const SCRAP_DEPTH = 9;
/** Distance between two colors below which they count as the same background. */
const SAME_COLOR = 34;
/** Figure and background closer than this cannot be told apart. */
const DISTINCT_COLOR = 30;
/** The background of the drawing is slightly uneven, so weaker traces of a figure are noise. */
const NOISE_ALPHA = 0.06;

/** Returns the figure as a PNG with the size and position it has in `framedPath`. */
export async function cutOutDarkCharacter(framedPath) {
  const drawing = await readPixels(DRAWING);
  const framed = await readPixels(framedPath);
  const figure = await sharp(separateFromBackground(drawing), {
    raw: { width: drawing.width, height: drawing.height, channels: 4 },
  }).png().toBuffer();

  const from = visibleBounds(drawing);
  const to = visibleBounds(framed);
  const placed = await sharp(figure)
    .extract(from)
    .resize({ width: to.width, height: to.height, fit: 'fill' })
    .png()
    .toBuffer();

  return sharp({
    create: { width: framed.width, height: framed.height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: placed, left: to.left, top: to.top }])
    .png()
    .toBuffer();
}

async function readPixels(path) {
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

function visibleBounds({ data, width, height }) {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    if (data[pixel * 4 + 3] < 16) continue;
    const x = pixel % width;
    const y = (pixel - x) / width;
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

function separateFromBackground({ data, width, height }) {
  const pixelCount = width * height;
  const isIn = (pixel, area) => {
    const x = pixel % width;
    const y = (pixel - x) / width;
    return x >= area.left && x <= area.right && y >= area.top && y <= area.bottom;
  };
  const forEachNear = (pixel, radius, visit) => {
    const x = pixel % width;
    const y = (pixel - x) / width;
    for (let nearY = Math.max(0, y - radius); nearY <= Math.min(height - 1, y + radius); nearY += 1) {
      for (let nearX = Math.max(0, x - radius); nearX <= Math.min(width - 1, x + radius); nearX += 1) {
        visit(nearY * width + nearX, nearX - x, nearY - y);
      }
    }
  };
  /** Steps from every pixel to the closest one that satisfies `isStart`, up to `limit`. */
  const distanceTo = (isStart, limit) => {
    const distance = new Uint8Array(pixelCount).fill(255);
    let border = [];
    for (let pixel = 0; pixel < pixelCount; pixel += 1) {
      if (!isStart(pixel)) continue;
      distance[pixel] = 0;
      border.push(pixel);
    }
    for (let step = 1; step <= limit; step += 1) {
      const next = [];
      for (const pixel of border) {
        forEachNear(pixel, 1, (near) => {
          if (distance[near] !== 255) return;
          distance[near] = step;
          next.push(near);
        });
      }
      border = next;
    }
    return distance;
  };

  const colors = new Float32Array(pixelCount * 3);
  const isFigure = new Uint8Array(pixelCount);
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    for (let channel = 0; channel < 3; channel += 1) colors[pixel * 3 + channel] = data[pixel * 4 + channel];
    isFigure[pixel] = data[pixel * 4 + 3] >= 128 || isIn(pixel, CHEEK) ? 1 : 0;
  }
  const colorAt = (pixel) => [colors[pixel * 3], colors[pixel * 3 + 1], colors[pixel * 3 + 2]];

  // The empty frame around the drawing has no color at all.
  const isEmpty = (pixel) => data.readUInt32LE(pixel * 4) === 0;

  // Rounding destroyed the colors of the most transparent pixels: their neighbors stand in for them.
  const isColorLost = (pixel) => {
    const alpha = data[pixel * 4 + 3];
    return alpha > 0 && alpha < (isIn(pixel, CHEEK) ? 255 : 128);
  };
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    if (!isColorLost(pixel)) continue;
    const sum = [0, 0, 0];
    let count = 0;
    forEachNear(pixel, 1, (near) => {
      if (isColorLost(near) || isEmpty(near)) return;
      count += 1;
      colorAt(near).forEach((value, channel) => { sum[channel] += value; });
    });
    if (count > 0) sum.forEach((value, channel) => { colors[pixel * 3 + channel] = value / count; });
  }

  const distanceToFigure = distanceTo((pixel) => isFigure[pixel] === 1, 3);
  const backgroundAt = averageOf(
    (pixel) => distanceToFigure[pixel] >= 3 && !isEmpty(pixel),
    colors,
    width,
    height,
  );

  const oldDepth = distanceTo((pixel) => !isFigure[pixel], SCRAP_DEPTH);
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    if (
      isFigure[pixel]
      && oldDepth[pixel] <= SCRAP_DEPTH
      && !isIn(pixel, CHEEK)
      && !isIn(pixel, BOOK_PAGES)
      && colorDistance(colorAt(pixel), backgroundAt(pixel)) < SAME_COLOR
    ) isFigure[pixel] = 0;
  }

  const depth = distanceTo((pixel) => !isFigure[pixel], CONTOUR_DEPTH);
  const reach = distanceTo((pixel) => isFigure[pixel] === 1, CONTOUR_REACH);
  const isSolid = (pixel) => isFigure[pixel] === 1 && depth[pixel] > CONTOUR_DEPTH;
  const result = Buffer.alloc(pixelCount * 4);

  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    if (isSolid(pixel)) {
      result.set([...colorAt(pixel), 255], pixel * 4);
      continue;
    }
    if (isEmpty(pixel) || reach[pixel] > CONTOUR_REACH) continue;

    const color = colorAt(pixel);
    const background = backgroundAt(pixel);
    let best = { alpha: 1, error: Infinity, figure: color };
    const consider = (figure, penalty) => {
      const mix = splitMix(color, figure, background);
      if (mix && mix.error + penalty < best.error) best = { ...mix, error: mix.error + penalty, figure };
    };
    forEachNear(pixel, 7, (near, x, y) => {
      if (isSolid(near)) consider(colorAt(near), Math.hypot(x, y) * 1.2);
    });
    // A strand thinner than the contour has no solid middle: its darkest pixel stands in for it.
    let darkest = pixel;
    forEachNear(pixel, 2, (near) => {
      if (!isEmpty(near) && brightness(colorAt(near)) < brightness(colorAt(darkest))) darkest = near;
    });
    consider(colorAt(darkest).map((value) => value * 0.8), 6);

    const alpha = clamp((best.alpha - NOISE_ALPHA) / 0.88, 0, 1);
    if (alpha === 0) continue;
    // The weaker the pixel, the less its own color can be trusted.
    const trust = Math.min(1, best.alpha * 1.4);
    const cleaned = color.map((value, channel) => {
      const own = (value - (1 - best.alpha) * background[channel]) / best.alpha;
      return clamp(own * trust + best.figure[channel] * (1 - trust), 0, 255);
    });
    result.set([...cleaned, Math.round(alpha * 255)], pixel * 4);
  }

  // Guessed colors make the outline dotted, so its opacity there follows the neighbors.
  const alphas = Uint8Array.from({ length: pixelCount }, (_, pixel) => result[pixel * 4 + 3]);
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    if (!isColorLost(pixel) || isSolid(pixel)) continue;
    let sum = 0;
    let weights = 0;
    forEachNear(pixel, 1, (near, x, y) => {
      const weight = (x === 0 ? 2 : 1) * (y === 0 ? 2 : 1);
      sum += weight * alphas[near];
      weights += weight;
    });
    result[pixel * 4 + 3] = Math.round(sum / weights);
  }

  return result;
}

/** How opaque `figure` has to be over `background` to give `color`, and how far off the best answer is. */
function splitMix(color, figure, background) {
  const span = background.map((value, channel) => value - figure[channel]);
  const length = span.reduce((sum, value) => sum + value * value, 0);
  if (length < DISTINCT_COLOR ** 2) return null;
  const projection = span.reduce((sum, value, channel) => sum + (background[channel] - color[channel]) * value, 0);
  const alpha = clamp(projection / length, 0, 1);
  const mixed = figure.map((value, channel) => alpha * value + (1 - alpha) * background[channel]);
  return { alpha, error: colorDistance(color, mixed) };
}

/** Average color of the chosen pixels around a point, from the smallest window that has enough of them. */
function averageOf(isChosen, colors, width, height) {
  const stride = width + 1;
  const sums = Array.from({ length: 4 }, () => new Float64Array(stride * (height + 1)));
  for (let y = 0; y < height; y += 1) {
    const row = [0, 0, 0, 0];
    for (let x = 0; x < width; x += 1) {
      const pixel = y * width + x;
      if (isChosen(pixel)) {
        for (let channel = 0; channel < 3; channel += 1) row[channel] += colors[pixel * 3 + channel];
        row[3] += 1;
      }
      const corner = (y + 1) * stride + x + 1;
      row.forEach((value, index) => { sums[index][corner] = sums[index][corner - stride] + value; });
    }
  }

  return (pixel) => {
    const x = pixel % width;
    const y = (pixel - x) / width;
    for (let radius = 6; ; radius *= 3) {
      const left = Math.max(0, x - radius);
      const right = Math.min(width, x + radius + 1);
      const top = Math.max(0, y - radius) * stride;
      const bottom = Math.min(height, y + radius + 1) * stride;
      const [red, green, blue, count] = sums.map((sum) => (
        sum[bottom + right] - sum[top + right] - sum[bottom + left] + sum[top + left]
      ));
      if (count >= 12) return [red / count, green / count, blue / count];
      if (radius > width + height) throw new Error('The drawing has no visible background');
    }
  };
}

function colorDistance(first, second) {
  return Math.hypot(...first.map((value, channel) => value - second[channel]));
}

function brightness([red, green, blue]) {
  return red + green + blue;
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

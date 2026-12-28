/**
 * Makes the light copies of the images that visitors download. The PNG originals stay untouched as
 * sources: run `npm run optimize:images` after replacing one of them.
 */
import { stat } from 'node:fs/promises';
import { basename } from 'node:path';
import sharp from 'sharp';
import { cutOutDarkCharacter } from './cut-out-dark-character.mjs';

const WEBP_OPTIONS = { quality: 90, effort: 6 };

/** Half of the original width still covers the character on a 4K screen, where it is 1152 pixels wide. */
const CHARACTER_WIDTH = 1494;

await Promise.all([
  save('src/assets/ultimate.png', fadeOutBottom),
  save('src/assets/ultimate-dark.png', async (source) => fadeOutBottom(await cutOutDarkCharacter(source))),
  save('src/assets/chibi-classroom-no-kinich.png'),
]);

async function save(source, prepare = sharp) {
  const output = source.replace(/\.png$/, '.webp');
  const image = await prepare(source);
  const { size } = await image.webp(WEBP_OPTIONS).toFile(output);
  const original = await stat(source);
  console.log(`${basename(output)}: ${toKilobytes(original.size)} -> ${toKilobytes(size)} KB`);
}

/** The drawing of a character ends in a straight cut, which looks torn off anywhere but at the window edge. */
async function fadeOutBottom(source) {
  const { data, info } = await sharp(source).resize({ width: CHARACTER_WIDTH }).png().toBuffer({ resolveWithObject: true });
  const mask = `<svg xmlns="http://www.w3.org/2000/svg" width="${info.width}" height="${info.height}">
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0.72"/>
      <stop offset="0.79" stop-opacity="0.84"/>
      <stop offset="0.86" stop-opacity="0.5"/>
      <stop offset="0.93" stop-opacity="0.16"/>
      <stop offset="1" stop-opacity="0"/>
    </linearGradient>
    <rect width="100%" height="100%" fill="url(#fade)"/>
  </svg>`;
  return sharp(data).composite([{ input: Buffer.from(mask), blend: 'dest-in' }]);
}

function toKilobytes(bytes) {
  return Math.round(bytes / 1024);
}

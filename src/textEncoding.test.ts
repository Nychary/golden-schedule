import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const FILES_WITH_RUSSIAN_TEXT = [
  'README.md',
  'supabase/schema.sql',
  ...readdirSync('src').filter((file) => /\.tsx?$/.test(file)).map((file) => `src/${file}`),
];

const RUSSIAN_ALPHABET =
  '\u0410\u0411\u0412\u0413\u0414\u0415\u0401\u0416\u0417\u0418\u0419\u041a\u041b\u041c\u041d\u041e\u041f\u0420\u0421\u0422\u0423\u0424\u0425\u0426\u0427\u0428\u0429\u042a\u042b\u042c\u042d\u042e\u042f' +
  '\u0430\u0431\u0432\u0433\u0434\u0435\u0451\u0436\u0437\u0438\u0439\u043a\u043b\u043c\u043d\u043e\u043f\u0440\u0441\u0442\u0443\u0444\u0445\u0446\u0447\u0448\u0449\u044a\u044b\u044c\u044d\u044e\u044f';

const textEncoder = new TextEncoder();
const windows1251Decoder = new TextDecoder('windows-1251');
const mojibakeFragments = Array.from(new Set(Array.from(RUSSIAN_ALPHABET).map((letter) => windows1251Decoder.decode(textEncoder.encode(letter)))));

describe('Russian text encoding', () => {
  it('does not contain UTF-8 text decoded as Windows-1251 mojibake', () => {
    const matches = FILES_WITH_RUSSIAN_TEXT.flatMap((file) => {
      const content = readFileSync(file, 'utf8');
      return mojibakeFragments.filter((fragment) => content.includes(fragment)).map((fragment) => `${file}: ${fragment}`);
    });

    expect(matches).toEqual([]);
  });
});

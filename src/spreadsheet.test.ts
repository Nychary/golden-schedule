import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { buildWorkbook } from './spreadsheet';

describe('spreadsheet', () => {
  const files = unzipSync(buildWorkbook([
    { name: 'Занятия', columns: [{ title: 'Дата', width: 12 }, { title: 'Адепт', width: 20 }, { title: 'Цена', width: 10 }],
      rows: [[{ date: '2026-08-10' }, '=1+1 <Маша> & "Катя"\u0000', 487.5]] },
    { name: 'Итоги', columns: [{ title: 'Адепт', width: 20 }], rows: [] },
  ]));
  const read = (path: string) => strFromU8(files[path]);

  it('has the parts a spreadsheet program looks for', () => {
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml',
      'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml',
    ]);
    expect(read('xl/workbook.xml')).toContain('<sheet name="Занятия" sheetId="1" r:id="rId1"/><sheet name="Итоги" sheetId="2" r:id="rId2"/>');
  });

  it('keeps dates and numbers as values and text as text', () => {
    const sheet = read('xl/worksheets/sheet1.xml');
    // Days since 30 December 1899, the way spreadsheets count them.
    expect(sheet).toContain('<c r="A2" s="2"><v>46244</v></c>');
    expect(sheet).toContain('<c r="C2"><v>487.5</v></c>');
    expect(sheet).toContain('<c r="B2" t="inlineStr"><is><t xml:space="preserve">=1+1 &lt;Маша&gt; &amp; &quot;Катя&quot;</t></is></c>');
  });
});

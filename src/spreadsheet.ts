import { strToU8, zipSync } from 'fflate';
import { countDays } from './calendarDates';

/**
 * Writes a minimal `.xlsx` file: a ZIP archive with a few XML documents. A CSV file would be simpler,
 * but Excel reads it differently in every language of Windows and guesses what is a date.
 *
 * The module is loaded only when somebody downloads a spreadsheet.
 */

export const SPREADSHEET_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export type Cell = string | number | { date: string };

export type Sheet = {
  name: string;
  /** The width is measured in characters. */
  columns: ReadonlyArray<{ title: string; width: number }>;
  rows: Cell[][];
};

/** Spreadsheets store a date as the number of days since this one. */
const SPREADSHEET_EPOCH = '1899-12-30';

/** Positions in `cellXfs` of the styles below. */
const HEADING_STYLE = 1;
const DATE_STYLE = 2;

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN_NAMESPACE = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const PACKAGE_NAMESPACE = 'http://schemas.openxmlformats.org/package/2006';
const DOCUMENT_NAMESPACE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

const STYLES = `${XML_HEADER}<styleSheet xmlns="${MAIN_NAMESPACE}">`
  + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>'
  + '<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
  + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
  + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
  + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
  // Format 14 is the short date of the reader's own language.
  + '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>';

export function buildWorkbook(sheets: Sheet[]) {
  const files: Record<string, string> = {
    '[Content_Types].xml': `${XML_HEADER}<Types xmlns="${PACKAGE_NAMESPACE}/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + `<Override PartName="/xl/workbook.xml" ContentType="${CONTENT_TYPE}.sheet.main+xml"/>`
      + `<Override PartName="/xl/styles.xml" ContentType="${CONTENT_TYPE}.styles+xml"/>`
      + sheets.map((_, index) => (
        `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="${CONTENT_TYPE}.worksheet+xml"/>`
      )).join('')
      + '</Types>',
    '_rels/.rels': buildRelationships(['officeDocument', 'xl/workbook.xml']),
    'xl/workbook.xml': `${XML_HEADER}<workbook xmlns="${MAIN_NAMESPACE}" xmlns:r="${DOCUMENT_NAMESPACE}"><sheets>`
      + sheets.map(({ name }, index) => (
        `<sheet name="${escapeXml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`
      )).join('')
      + '</sheets></workbook>',
    'xl/_rels/workbook.xml.rels': buildRelationships(
      ...sheets.map((_, index): [string, string] => ['worksheet', `worksheets/sheet${index + 1}.xml`]),
      ['styles', 'styles.xml'],
    ),
    'xl/styles.xml': STYLES,
  };
  sheets.forEach((sheet, index) => {
    files[`xl/worksheets/sheet${index + 1}.xml`] = buildSheet(sheet);
  });

  return zipSync(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])));
}

function buildRelationships(...targets: Array<[type: string, target: string]>) {
  return `${XML_HEADER}<Relationships xmlns="${PACKAGE_NAMESPACE}/relationships">`
    + targets.map(([type, target], index) => (
      `<Relationship Id="rId${index + 1}" Type="${DOCUMENT_NAMESPACE}/${type}" Target="${target}"/>`
    )).join('')
    + '</Relationships>';
}

/** The first row holds the titles; it stays in place while the rest is scrolled. */
function buildSheet({ columns, rows }: Sheet) {
  const headings = columns.map(({ title }) => title);
  return `${XML_HEADER}<worksheet xmlns="${MAIN_NAMESPACE}">`
    + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    + `<cols>${columns.map(({ width }, index) => (
      `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`
    )).join('')}</cols>`
    + `<sheetData>${buildRow(headings, 1, HEADING_STYLE)}${rows.map((row, index) => buildRow(row, index + 2)).join('')}</sheetData>`
    + `<autoFilter ref="A1:${getColumnName(columns.length - 1)}${rows.length + 1}"/></worksheet>`;
}

function buildRow(cells: Cell[], rowNumber: number, style?: number) {
  return `<row r="${rowNumber}">${cells.map((cell, index) => (
    buildCell(cell, `${getColumnName(index)}${rowNumber}`, style)
  )).join('')}</row>`;
}

function buildCell(cell: Cell, reference: string, style?: number) {
  if (typeof cell === 'number') {
    return `<c r="${reference}"><v>${cell}</v></c>`;
  }
  if (typeof cell === 'object') {
    return `<c r="${reference}" s="${DATE_STYLE}"><v>${countDays(SPREADSHEET_EPOCH, cell.date)}</v></c>`;
  }
  if (!cell) {
    return '';
  }
  // An inline string is never calculated, even if a note begins with an equals sign.
  const styleAttribute = style === undefined ? '' : ` s="${style}"`;
  return `<c r="${reference}"${styleAttribute} t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`;
}

/** Enough for 26 columns. */
function getColumnName(index: number) {
  return String.fromCharCode('A'.charCodeAt(0) + index);
}

function escapeXml(text: string) {
  return text
    // XML has no way to write these characters down, and one of them makes the whole file unreadable.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

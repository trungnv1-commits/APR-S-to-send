import * as XLSX from 'xlsx';
import type { OutputRow } from '../types/consolidation';

/**
 * Load PPR_Template.xlsx and extract the 7-row header.
 * Extends to maxCols if header is narrower.
 */
export function loadTemplate(buffer: ArrayBuffer, maxCols: number = 284): OutputRow[] {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rawData: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1 });

  const header: OutputRow[] = [];
  for (let r = 0; r < 7; r++) {
    const row = (rawData[r] || []) as (string | number | null)[];
    const outputRow: OutputRow = new Array(maxCols).fill(null);
    for (let c = 0; c < row.length && c < maxCols; c++) {
      outputRow[c] = row[c] ?? null;
    }
    header.push(outputRow);
  }
  return header;
}

/**
 * Parse an uploaded ACA workbook into a ConsolidationSheet shape that
 * the allocation engine can consume.
 *
 * Strategy: find the PD221 sheet by name, treat first 7 rows as header
 * (per APR/ACA convention), and convert the rest to data rows.
 */
import * as XLSX from 'xlsx';
import type { ConsolidationSheet, OutputRow } from '@pipeline2/types/consolidation';

export function parseWorkbookToPD221(buffer: ArrayBuffer): ConsolidationSheet {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: false, cellFormula: false });
  const sheetName =
    wb.SheetNames.find(n => /^PD221/i.test(n)) ??
    wb.SheetNames.find(n => /PD221/i.test(n)) ??
    wb.SheetNames[0];
  if (!sheetName) {
    throw new Error('Workbook has no sheets');
  }
  const ws = wb.Sheets[sheetName];
  if (!ws) throw new Error(`Sheet "${sheetName}" not found`);

  const all = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: null,
    blankrows: true,
  }) as OutputRow[];

  if (all.length < 8) {
    throw new Error(`Sheet "${sheetName}" has only ${all.length} rows; expected 8+`);
  }
  const header = all.slice(0, 7);
  const data = all.slice(7);

  // Pad each row to 287 cols (PD221 standard width) so the engine's column
  // accesses don't go out of bounds.
  const TOTAL_COLS = 287;
  for (const row of header) {
    while (row.length < TOTAL_COLS) row.push(null);
  }
  for (const row of data) {
    while (row.length < TOTAL_COLS) row.push(null);
  }

  return {
    name: sheetName,
    sheetId: 'PD221',
    header,
    data,
    totalCols: TOTAL_COLS,
  };
}

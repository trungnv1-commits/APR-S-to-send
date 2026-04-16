import * as XLSX from 'xlsx';
import type { ConsolidationSheet, OutputRow } from '../types/consolidation';
import { APR_COL } from '../types/apr';
import { FORMULA_LIST, TEXTJOIN_LIST } from './formula-list-data';
import type { FormulaSheetId } from './formula-list-data';

// Helper column positions for the 6 ACA sheets (Excel cols JW, JX, JY).
const JW_COL = 282;  // Sheet
const JX_COL = 283;  // Textjoin (BD + " " + BE)
const JY_COL = 284;  // Formula text (original, EC-based)

// PD221 stores its canonical formula text in col KA (286).
const PD221_FORMULA_COL = 286;

const ACA_SHEET_IDS: ReadonlyArray<FormulaSheetId> = [
  'CFA1', 'CFA2', 'CFA3', 'PLA1', 'PLA2', 'PLA3',
];
function isACAFormulaSheet(id: string | undefined): id is FormulaSheetId {
  return typeof id === 'string' && (ACA_SHEET_IDS as readonly string[]).includes(id);
}

/**
 * A "parent" formula references only cells in the SAME sheet (no `'<name>'!`)
 * and so can be safely duplicated to every period column by substituting the
 * column letter for `EC`. Leaf formulas (SUMPRODUCT / SUMIFS against external
 * APR sources) do NOT match - their numeric values are kept as cached cells.
 *
 * Patterns supported:
 *   =EC<row>                      single ref
 *   =EC<a>+EC<b>+...              child sum
 *   =EC<a>-EC<b>                  PRM = GI - OMC
 *   =SUM(EC<a>:EC<b>)             range sum
 *   =SUM(EC..)/SUM(EC..)          ratio
 *   =EC<a>/EC<b>                  ratio
 *   =EC<a>/EC$<b>                 ratio with absolute row
 *   =IFERROR(EC<a>/EC<b>,"")      guarded ratio
 *   =$EI$<row>                    cross-period absolute reference (left as-is)
 */
function isParentFormula(f: string | undefined): f is string {
  if (typeof f !== 'string') return false;
  if (!f.startsWith('=')) return false;
  // Anything that references another sheet is a leaf, not a parent.
  if (f.includes('!')) return false;
  return true;
}

/**
 * Substitute `EC` column references with the target column letter.
 * Only `EC` is rewritten - other absolute references like `$EI$1904` stay
 * unchanged so that "broadcast" formulas keep pointing to their original
 * column.
 */
function adaptFormulaToColumn(formula: string, targetCol: string): string {
  return formula.replace(/\bEC(?=\$?\d|:)/g, targetCol);
}

/**
 * For ACA sheets only: populate JW=Sheet, JX=Textjoin, JY=Formula.
 * PD221 is skipped because the skeleton already carries the equivalent
 * metadata in its own positions.
 */
function addHelperColumns(sheet: ConsolidationSheet): void {
  if (!isACAFormulaSheet(sheet.sheetId)) return;
  const sheetId = sheet.sheetId;

  if (sheet.header.length >= 7) {
    sheet.header[6][JW_COL] = 'Sheet';
    sheet.header[6][JX_COL] = 'Textjoin';
    sheet.header[6][JY_COL] = 'Formula';
  }

  const formulaMap = FORMULA_LIST[sheetId] || {};
  const textjoinMap = TEXTJOIN_LIST[sheetId] || {};
  const mismatches: string[] = [];

  for (let r = 0; r < sheet.data.length; r++) {
    const row = sheet.data[r];
    const excelRow = r + 8;
    const bd = String(row[APR_COL.BD] ?? '');
    const be = String(row[APR_COL.BE] ?? '');
    const actualTextjoin = bd + ' ' + be;

    row[JW_COL] = sheetId;
    row[JX_COL] = actualTextjoin;
    row[JY_COL] = formulaMap[excelRow] ?? '';

    const expected = textjoinMap[excelRow];
    if (expected !== undefined && expected.trim() !== actualTextjoin.trim()) {
      if (mismatches.length < 10) {
        mismatches.push(`  ${sheetId} row ${excelRow}: expected "${expected}" got "${actualTextjoin}"`);
      }
    }
  }

  if (mismatches.length > 0) {
    const header = `[exporter] Textjoin mismatch in ${sheetId} (showing first ${mismatches.length}):`;
    console.warn(header + "\n" + mismatches.join("\n"));
  }
}

/**
 * Look up the canonical formula text for a given (sheet, row).
 * - ACA sheets: read from FORMULA_LIST keyed by excel row.
 * - PD221:      read from the row's own col KA (286).
 */
function getRowFormula(sheet: ConsolidationSheet, dataRowIdx: number): string | undefined {
  const sheetId = sheet.sheetId;
  if (isACAFormulaSheet(sheetId)) {
    const map = FORMULA_LIST[sheetId];
    return map ? map[dataRowIdx + 8] : undefined;
  }
  if (sheetId === 'PD221') {
    const row = sheet.data[dataRowIdx];
    const v = row[PD221_FORMULA_COL];
    return typeof v === 'string' ? v : undefined;
  }
  return undefined;
}

/**
 * Excel row number for the given data row index. ACA sheets start at row 8
 * (header rows 1-7). PD221 keeps its own header rows so we use the actual
 * length.
 */
function getExcelRow(sheet: ConsolidationSheet, dataRowIdx: number): number {
  return sheet.header.length + dataRowIdx + 1;
}

/**
 * After aoa_to_sheet, override every period cell of every parent row with an
 * Excel formula adapted to that column letter. Builder-computed numeric value
 * is kept as cached `v`.
 */
function injectParentFormulas(ws: XLSX.WorkSheet, sheet: ConsolidationSheet): { rowsWithFormula: number; cellsWritten: number } {
  let rowsWithFormula = 0;
  let cellsWritten = 0;

  for (let r = 0; r < sheet.data.length; r++) {
    const formula = getRowFormula(sheet, r);
    if (!isParentFormula(formula)) continue;

    rowsWithFormula++;
    const row = sheet.data[r];
    const excelRow = getExcelRow(sheet, r);

    for (let p = APR_COL.PERIOD_START; p <= APR_COL.PERIOD_END; p++) {
      const colLetter = XLSX.utils.encode_col(p);
      const addr = colLetter + excelRow;
      const adapted = adaptFormulaToColumn(formula, colLetter);
      const formulaText = adapted.slice(1);

      const rawVal = row[p];
      const cachedVal = typeof rawVal === 'number' ? rawVal : 0;

      ws[addr] = {
        t: 'n',
        f: formulaText,
        v: cachedVal,
      };
      cellsWritten++;
    }
  }

  return { rowsWithFormula, cellsWritten };
}

function buildWorkbookSheet(sheet: ConsolidationSheet) {
  addHelperColumns(sheet);
  const allRows: OutputRow[] = [...sheet.header, ...sheet.data];
  const ws = XLSX.utils.aoa_to_sheet(allRows);
  const stats = injectParentFormulas(ws, sheet);
  if (stats.rowsWithFormula > 0) {
    console.log(`[exporter] ${sheet.sheetId}: injected formulas for ${stats.rowsWithFormula} parent rows x ${stats.cellsWritten} cells`);
  }
  return ws;
}

/** Export a single consolidation sheet to an xlsx file and trigger download. */
export function downloadSheet(sheet: ConsolidationSheet): void {
  const wb = XLSX.utils.book_new();
  const ws = buildWorkbookSheet(sheet);
  XLSX.utils.book_append_sheet(wb, ws, sheet.name);
  XLSX.writeFile(wb, `${sheet.name}.xlsx`);
}

/**
 * Export all ACA sheets (CFA1-3, PLA1-3) into a single workbook.
 * PD221 is exported separately because of its size.
 */
export function downloadAllSheets(sheets: ConsolidationSheet[]): void {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    if (sheet.sheetId === 'PD221' || sheet.sheetId === 'SO330') continue;
    const ws = buildWorkbookSheet(sheet);
    XLSX.utils.book_append_sheet(wb, ws, sheet.name);
  }
  XLSX.writeFile(wb, 'ACA_Output.xlsx');
}

/** Export PD221 sheet into its own xlsx (large file kept separate). */
export function downloadPD221(sheet: ConsolidationSheet): void {
  const wb = XLSX.utils.book_new();
  const ws = buildWorkbookSheet(sheet);
  XLSX.utils.book_append_sheet(wb, ws, sheet.name);
  XLSX.writeFile(wb, 'PD221.xlsx');
}

/** Export SO-330 sheet as values-only (no formulas). */
export function downloadSO330(sheet: ConsolidationSheet): void {
  const wb = XLSX.utils.book_new();
  const allRows: OutputRow[] = [...sheet.header, ...sheet.data];
  const ws = XLSX.utils.aoa_to_sheet(allRows);
  XLSX.utils.book_append_sheet(wb, ws, 'SO-330');
  XLSX.writeFile(wb, 'SO-330.xlsx');
}

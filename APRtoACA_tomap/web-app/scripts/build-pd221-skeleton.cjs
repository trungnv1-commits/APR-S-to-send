/**
 * Pre-process Template/PD221_Skeleton_new.xlsx into a compact TS module.
 *
 * Reason: the skeleton xlsx is ~42 MB and contains all row metadata
 * (KR codes, CDT labels, JW, formulas...) for the PD221 sheet. Loading
 * it as-is in the browser takes 30-60s. By extracting only the cells
 * that actually carry data (period cols 78-280 are empty in the
 * skeleton and will be filled by the builder), we produce a much
 * smaller TS module that can be bundled with the app.
 *
 * Output: src/core/pd221-skeleton-data.ts
 * Run:    node scripts/build-pd221-skeleton.cjs
 */
const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx');

const INPUT = path.resolve(__dirname, '../../Template/PD221_Skeleton_PRM.xlsx');
const OUTPUT = path.resolve(__dirname, '../src/core/pd221-skeleton-data.ts');

// Period cols are always null in skeleton (builder will populate).
const PERIOD_START = 78;
const PERIOD_END = 280;

function main() {
  if (!fs.existsSync(INPUT)) {
    console.error(`[build-pd221] Input not found: ${INPUT}`);
    process.exit(1);
  }
  console.log(`[build-pd221] Reading ${INPUT} ...`);
  const t0 = Date.now();
  const wb = XLSX.readFile(INPUT, { cellDates: false, cellFormula: false, cellStyles: false });
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  const range = XLSX.utils.decode_range(ws['!ref']);
  const totalRows = range.e.r + 1;
  const totalCols = range.e.c + 1;
  console.log(`[build-pd221] Range ${ws['!ref']} | ${totalCols} cols x ${totalRows} rows (${Date.now()-t0}ms)`);

  const t1 = Date.now();
  const allRows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, blankrows: true });
  console.log(`[build-pd221] Parsed to 2D array (${Date.now()-t1}ms)`);

  // Compact representation per row: array of [col, value] tuples for non-null cells
  // Skip cols in period range (always null in skeleton).
  const compactRows = new Array(allRows.length);
  let totalCells = 0;
  let maxRowCellCount = 0;
  for (let r = 0; r < allRows.length; r++) {
    const src = allRows[r] || [];
    const cells = [];
    for (let c = 0; c < src.length; c++) {
      if (c >= PERIOD_START && c <= PERIOD_END) continue;
      const v = src[c];
      if (v === null || v === undefined || v === '') continue;
      cells.push([c, v]);
    }
    compactRows[r] = cells;
    totalCells += cells.length;
    if (cells.length > maxRowCellCount) maxRowCellCount = cells.length;
  }
  console.log(`[build-pd221] Compacted: ${totalCells} non-null cells (max ${maxRowCellCount} per row)`);

  // Stats: row types
  let shoCount=0, headerCount=0, blankCount=0;
  for (let r = 7; r < allRows.length; r++) {
    const row = allRows[r] || [];
    if (row[0] === 'SHO') shoCount++;
    else if (row[0] != null && row[0] !== '') headerCount++;
    else blankCount++;
  }
  console.log(`[build-pd221] SHO=${shoCount} | header/separator=${headerCount} | blank=${blankCount}`);

  // Write TS module
  const banner = `/**
 * AUTO-GENERATED - DO NOT EDIT MANUALLY.
 * Source: Template/PD221_Skeleton.xlsx
 * Generated: ${new Date().toISOString()}
 * Script: scripts/build-pd221-skeleton.cjs
 *
 * Each row is stored as an array of [col_index, value] tuples for cells
 * that have a non-null value. Period cols (${PERIOD_START}-${PERIOD_END})
 * are excluded - they are empty in the skeleton and get populated by
 * the pd221-pla4 builder.
 */

export const PD221_SHEET_NAME = ${JSON.stringify(sheetName)};
export const PD221_TOTAL_COLS = ${totalCols};
export const PD221_TOTAL_ROWS = ${totalRows};
export const PD221_HEADER_ROWS = 7;
export const PD221_PERIOD_START = ${PERIOD_START};
export const PD221_PERIOD_END = ${PERIOD_END};

export type SkeletonCell = [number, string | number];

`;

  // Serialize using JSON.stringify - compact, fast to parse
  let body = 'export const PD221_SKELETON: SkeletonCell[][] = [\n';
  for (let r = 0; r < compactRows.length; r++) {
    const cells = compactRows[r];
    if (cells.length === 0) {
      body += '  [],\n';
    } else {
      body += '  ' + JSON.stringify(cells) + ',\n';
    }
  }
  body += '];\n';

  const out = banner + body;
  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, out, 'utf8');
  const sizeMB = (fs.statSync(OUTPUT).size / (1024 * 1024)).toFixed(2);
  console.log(`[build-pd221] Wrote ${OUTPUT} (${sizeMB} MB)`);
}

main();

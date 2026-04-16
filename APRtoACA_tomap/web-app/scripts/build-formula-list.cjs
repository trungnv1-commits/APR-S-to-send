/**
 * Build script: convert Template/ACA_list_formula.xlsx → src/core/formula-list-data.ts
 *
 * The xlsx has columns: Sheet | Row | Textjoin | Formula
 * Output: two maps keyed by (SheetId, excelRow) → formula / textjoin
 *
 * Run: node scripts/build-formula-list.cjs
 */

const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx');

const INPUT = path.resolve(__dirname, '../../Template/ACA_list_formula.xlsx');
const OUTPUT = path.resolve(__dirname, '../src/core/formula-list-data.ts');

const VALID_SHEETS = new Set(['CFA1', 'CFA2', 'CFA3', 'PLA1', 'PLA2', 'PLA3']);

function main() {
  if (!fs.existsSync(INPUT)) {
    console.error(`[build-formula-list] Input not found: ${INPUT}`);
    process.exit(1);
  }
  console.log(`[build-formula-list] Reading ${INPUT}`);

  const wb = XLSX.readFile(INPUT);
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

  // Skip header row (row 0)
  const formulas = { CFA1: {}, CFA2: {}, CFA3: {}, PLA1: {}, PLA2: {}, PLA3: {} };
  const textjoins = { CFA1: {}, CFA2: {}, CFA3: {}, PLA1: {}, PLA2: {}, PLA3: {} };

  let total = 0;
  let skipped = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const sheet = String(r[0] || '').trim();
    const rowNum = Number(r[1]);
    const textjoin = String(r[2] || '');
    const formula = String(r[3] || '');

    if (!VALID_SHEETS.has(sheet)) { skipped++; continue; }
    if (!Number.isFinite(rowNum) || rowNum < 8) { skipped++; continue; }

    formulas[sheet][rowNum] = formula;
    textjoins[sheet][rowNum] = textjoin;
    total++;
  }

  console.log(`[build-formula-list] Parsed ${total} rows (skipped ${skipped})`);
  for (const s of Object.keys(formulas)) {
    console.log(`  ${s}: ${Object.keys(formulas[s]).length} formulas`);
  }

  // Serialize to TS
  const banner = `/**
 * AUTO-GENERATED - DO NOT EDIT MANUALLY.
 * Source: Template/ACA_list_formula.xlsx
 * Generated: ${new Date().toISOString()}
 * Script: scripts/build-formula-list.cjs
 */

export type FormulaSheetId = 'CFA1' | 'CFA2' | 'CFA3' | 'PLA1' | 'PLA2' | 'PLA3';

`;

  const sheetNames = ['CFA1', 'CFA2', 'CFA3', 'PLA1', 'PLA2', 'PLA3'];
  let out = banner;

  // FORMULA_LIST
  out += `export const FORMULA_LIST: Record<FormulaSheetId, Record<number, string>> = {\n`;
  for (const s of sheetNames) {
    out += `  ${s}: {\n`;
    const keys = Object.keys(formulas[s]).map(Number).sort((a, b) => a - b);
    for (const k of keys) {
      const v = formulas[s][k];
      out += `    ${k}: ${JSON.stringify(v)},\n`;
    }
    out += `  },\n`;
  }
  out += `};\n\n`;

  // TEXTJOIN_LIST
  out += `export const TEXTJOIN_LIST: Record<FormulaSheetId, Record<number, string>> = {\n`;
  for (const s of sheetNames) {
    out += `  ${s}: {\n`;
    const keys = Object.keys(textjoins[s]).map(Number).sort((a, b) => a - b);
    for (const k of keys) {
      const v = textjoins[s][k];
      out += `    ${k}: ${JSON.stringify(v)},\n`;
    }
    out += `  },\n`;
  }
  out += `};\n`;

  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, out, 'utf8');
  const sizeMB = (fs.statSync(OUTPUT).size / (1024 * 1024)).toFixed(2);
  console.log(`[build-formula-list] Wrote ${OUTPUT} (${sizeMB} MB)`);
}

main();

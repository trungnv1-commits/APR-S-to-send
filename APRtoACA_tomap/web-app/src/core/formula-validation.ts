/**
 * Validate that builder-computed period values match what the formulas
 * (from FORMULA_LIST) would compute if evaluated by Excel.
 *
 * Only parent-style formulas are checked here (they reference other rows
 * in the same sheet via =EC<row> notation). Leaf formulas (SUMPRODUCT /
 * SUMIFS that reference external APR sources) are skipped — their values
 * come directly from builder's APR masking logic which is tested elsewhere.
 *
 * Parent formula shapes handled:
 *   =EC123                       (SINGLE_REF)
 *   =EC12+EC34+EC56              (CHILD_SUM - 2 or more refs)
 *   =SUM(EC12:EC20)              (SUM_RANGE)
 */
import type { ConsolidationSheet } from '../types/consolidation';
import type { ValidationResult } from '../types/validation';
import { APR_COL } from '../types/apr';
import { FORMULA_LIST } from './formula-list-data';
import type { FormulaSheetId } from './formula-list-data';

const TOLERANCE = 0.5; // 0.5 VND - period values are typically integers; small tolerance for float drift

const RE_SINGLE = /^=EC(\d+)$/;
const RE_RANGE = /^=SUM\(EC(\d+):EC(\d+)\)$/;
const RE_SUM_PARTS = /^=EC(\d+)(?:\+EC\d+)+$/;

/** Parse a parent-style formula into the list of referenced 1-based excel rows. Returns null if formula is a leaf or unparseable. */
function parseParentFormula(formula: string): number[] | null {
  if (!formula || !formula.startsWith('=')) return null;

  // =SUM(EC<a>:EC<b>)
  const rangeMatch = formula.match(RE_RANGE);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
    const refs: number[] = [];
    for (let i = start; i <= end; i++) refs.push(i);
    return refs;
  }

  // =EC<row>
  const singleMatch = formula.match(RE_SINGLE);
  if (singleMatch) {
    return [Number(singleMatch[1])];
  }

  // =EC<r1>+EC<r2>+...
  if (RE_SUM_PARTS.test(formula)) {
    const refs: number[] = [];
    const re = /EC(\d+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(formula)) !== null) refs.push(Number(m[1]));
    return refs;
  }

  // Leaf (SUMPRODUCT/SUMIFS/TEXTJOIN/etc.) — skip
  return null;
}

/**
 * Validate all parent formulas in all sheets. Returns 1 ValidationResult per sheet
 * summarising mismatches, plus up to N detailed mismatch results.
 */
export function validateFormulasAgainstPeriods(
  sheets: ConsolidationSheet[],
  detailLimit: number = 20
): ValidationResult[] {
  const out: ValidationResult[] = [];

  for (const sheet of sheets) {
    if (!sheet.sheetId) continue;
    const sheetId = sheet.sheetId as FormulaSheetId;
    const formulaMap = FORMULA_LIST[sheetId];
    if (!formulaMap) continue;

    let checkedRows = 0;       // number of parent-rows evaluated
    let checkedCells = 0;      // row * period combinations
    let mismatchedCells = 0;
    const mismatchDetails: ValidationResult[] = [];

    for (let r = 0; r < sheet.data.length; r++) {
      const excelRow = r + 8;
      const formula = formulaMap[excelRow];
      if (!formula) continue;

      const refs = parseParentFormula(formula);
      if (!refs) continue; // leaf — skip

      checkedRows++;
      const row = sheet.data[r];

      for (let p = APR_COL.PERIOD_START; p <= APR_COL.PERIOD_END; p++) {
        let expected = 0;
        for (const refRow of refs) {
          const refIdx = refRow - 8;
          if (refIdx < 0 || refIdx >= sheet.data.length) continue;
          const v = sheet.data[refIdx][p];
          if (typeof v === 'number') expected += v;
        }

        const actualRaw = row[p];
        const actual = typeof actualRaw === 'number' ? actualRaw : 0;

        checkedCells++;
        if (Math.abs(expected - actual) > TOLERANCE) {
          mismatchedCells++;
          if (mismatchDetails.length < detailLimit) {
            mismatchDetails.push({
              ruleId: 'FORMULA_VALUE_MATCH',
              ruleName: `Formula value matches builder output`,
              severity: 'ERROR',
              passed: false,
              message: `${sheetId} row ${excelRow} col ${p}: formula=${formula} | expected=${expected.toFixed(2)} actual=${actual.toFixed(2)} diff=${(actual - expected).toFixed(2)}`,
              sheet: sheet.name,
              row: excelRow,
              col: p,
            });
          }
        }
      }
    }

    // Summary result for the sheet
    const passed = mismatchedCells === 0;
    out.push({
      ruleId: 'FORMULA_VALUE_MATCH_SUMMARY',
      ruleName: 'Builder values match parent formulas',
      severity: 'ERROR',
      passed,
      message: passed
        ? `${sheetId}: ${checkedRows} parent rows × ${checkedCells} cells all match`
        : `${sheetId}: ${mismatchedCells}/${checkedCells} cells mismatch across ${checkedRows} parent rows`,
      sheet: sheet.name,
    });

    // Append detail results
    out.push(...mismatchDetails);
  }

  return out;
}

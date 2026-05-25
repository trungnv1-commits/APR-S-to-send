/**
 * Build the PD221. PD Actual Calculate-ACA sheet.
 *
 * Strategy (Option A - formula-driven):
 *   1. Reconstruct the row skeleton (metadata + formulas) from
 *      pd221-skeleton-data (offline-bundled, ~5MB).
 *   2. For each SHO row whose canonical formula (col KA = 286) is a
 *      LEAF SUMIFS against an APR/PPR source, evaluate it in JS for
 *      every period column (78..280), divide by 10^6 if needed, and
 *      cache the numeric result into the row.
 *   3. Parent formulas (=EC.., =SUM(EC..), =EC-EC, =IFERROR(...), ...)
 *      are NOT evaluated here. The exporter will read col KA and inject
 *      the adapted Excel formula into every period cell of those rows.
 */
import type { APRFileMap } from '../../types/apr';
import { getPeriodCol, getStringCol, excelColToIndex } from '../../types/apr';
import type { ConsolidationSheet, OutputRow } from '../../types/consolidation';
import {
  PD221_SHEET_NAME, PD221_TOTAL_COLS, PD221_TOTAL_ROWS, PD221_HEADER_ROWS,
  PD221_PERIOD_START, PD221_PERIOD_END, PD221_SKELETON,
} from '../pd221-skeleton-data';
import { precomputeMask, combineMasks, sumWithMask } from '../formula-engine';

const FORMULA_COL = 286;  // KA column - skeleton stores formula text here

// Source IDs that may appear inside SUMIFS('SOURCE'!...). Only these are
// considered LEAF formulas; any other source is treated as parent / unknown.
const KNOWN_SOURCES = new Set([
  'APR4120-GI-PLA',
  'APR4120-OMC-PLA',
  'APR4120-NHR-PLA',
  'APR4110-HR-PLA',
  'APR4120-HR-PLA',
  'APR4120-PPS-PLA',
  'APR4120-TESE-PLA',
  'PPR-NOEM',
]);

interface SumifsCriteria {
  srcColIdx: number;
  valColIdx: number;
  trimValue: boolean;
}

interface ParsedSumifs {
  sourceId: string;
  divideByMillion: boolean;
  criteria: SumifsCriteria[];
}

const RE_SUMIFS = /^=SUMIFS\(([\s\S]+)\)(\/10\^6)?$/;
const RE_SUM_RANGE = /^'([^']+)'!([A-Z]+)\$\d+:\2\$\d+$/;
const RE_CRIT_RANGE = /^'([^']+)'!\$?([A-Z]+)\$\d+:\$?\2\$\d+$/;
const RE_CRIT_VAL = /^\$([A-Z]+)\d+$/;
const RE_CRIT_VAL_TRIM = /^TRIM\(\$([A-Z]+)\d+\)$/;

/**
 * Split a SUMIFS argument list at top-level commas (ignoring commas
 * inside parentheses or quoted strings).
 */
function splitTopLevelCommas(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let inStr = false;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'") {
      inStr = !inStr;
    } else if (!inStr) {
      if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (c === ',' && depth === 0) {
        out.push(s.slice(start, i).trim());
        start = i + 1;
      }
    }
  }
  out.push(s.slice(start).trim());
  return out;
}

function parseSumifs(formula: string): ParsedSumifs | null {
  const m = formula.match(RE_SUMIFS);
  if (!m) return null;
  const inner = m[1];
  const divideByMillion = m[2] === '/10^6';

  const args = splitTopLevelCommas(inner);
  if (args.length < 3 || args.length % 2 !== 1) return null;

  const sumRangeMatch = args[0].match(RE_SUM_RANGE);
  if (!sumRangeMatch) return null;
  const sourceId = sumRangeMatch[1];
  if (!KNOWN_SOURCES.has(sourceId)) return null;

  const criteria: SumifsCriteria[] = [];
  for (let i = 1; i < args.length; i += 2) {
    const range = args[i];
    const value = args[i + 1];

    const rm = range.match(RE_CRIT_RANGE);
    if (!rm) return null;
    const srcColLetter = rm[2];

    let valColLetter: string;
    let trimValue = false;
    const tm = value.match(RE_CRIT_VAL_TRIM);
    if (tm) {
      valColLetter = tm[1];
      trimValue = true;
    } else {
      const vm = value.match(RE_CRIT_VAL);
      if (!vm) return null;
      valColLetter = vm[1];
    }

    criteria.push({
      srcColIdx: excelColToIndex(srcColLetter),
      valColIdx: excelColToIndex(valColLetter),
      trimValue,
    });
  }
  return { sourceId, divideByMillion, criteria };
}

/** Per-source cached string columns, so we don't re-extract on every row. */
type StringColCache = Map<string, Map<number, string[]>>;
function getCachedStringCol(
  cache: StringColCache,
  src: { data: (string | number | null)[][] },
  sourceId: string,
  colIdx: number
): string[] {
  let perSrc = cache.get(sourceId);
  if (!perSrc) { perSrc = new Map(); cache.set(sourceId, perSrc); }
  let col = perSrc.get(colIdx);
  if (!col) { col = getStringCol(src.data, colIdx); perSrc.set(colIdx, col); }
  return col;
}

function evaluateSumifs(
  parsed: ParsedSumifs,
  outputRow: OutputRow,
  apr: APRFileMap,
  stringColCache: StringColCache
): void {
  const src = apr.get(parsed.sourceId);
  if (!src) return;  // source not loaded - leave row as null

  // Build combined mask
  const masks: Uint8Array[] = [];
  for (const crit of parsed.criteria) {
    const srcColData = getCachedStringCol(stringColCache, src, parsed.sourceId, crit.srcColIdx);
    const rawVal = outputRow[crit.valColIdx];
    const valStr = rawVal == null ? '' : String(rawVal);
    masks.push(precomputeMask(srcColData, valStr, crit.trimValue));
  }
  const combined = masks.length === 1 ? masks[0] : combineMasks(...masks);

  const factor = parsed.divideByMillion ? 1e-6 : 1;
  for (let p = PD221_PERIOD_START; p <= PD221_PERIOD_END; p++) {
    const values = getPeriodCol(src.data, p);
    outputRow[p] = sumWithMask(values, combined) * factor;
  }
}


// ─── In-sheet parent formula evaluator ───────────────────────────────────

const P_SUM_RANGE   = /^=SUM\(EC(\d+):EC(\d+)\)$/;
const P_SUM_REFS    = /^=(EC\d+(?:[+]EC\d+)*)$/;
const P_SINGLE_REF  = /^=EC(\d+)$/;
const P_SUBTRACT    = /^=EC(\d+)-EC(\d+)$/;
const P_DIVIDE      = /^=EC(\d+)\/EC\$?(\d+)$/;
const P_IFERROR_DIV = /^=IFERROR\(EC(\d+)\/EC(\d+),""\)$/;
const P_SUM_DIVIDE  = /^=SUM\(EC(\d+):EC(\d+)\)\/SUM\(EC(\d+):EC(\d+)\)$/;
const P_ABS_REF     = /^=\$([A-Z]+)\$(\d+)$/;
const P_SELF_SUMIFS = /^=SUMIFS\(EC\$(\d+):EC\$(\d+),\$JW\$\d+:\$JW\$\d+,\$JW(\d+)\)$/;

// General self-referencing SUMIFS with N criteria + optional /10^6
// Pattern: =SUMIFS(EC$start:EC$end, $COL$start:$COL$end, $COLrow, ...) [/10^6]
const P_SELF_SUMIFS_MULTI = /^=SUMIFS\(EC\$(\d+):EC\$(\d+)((?:,\$[A-Z]+\$\d+:\$[A-Z]+\$\d+,\$[A-Z]+\d+)+)\)(?:\/10\^6)?$/;
const RE_CRIT_PAIR = /\$([A-Z]+)\$\d+:\$\$\d+,\$(\d+)/g;

// PRM formula patterns (rows 19105-19179) from PD221_Skeleton_PRM.xlsx
// PL4/PL5/PL6: =IFERROR(ECa-ECb-ECc-...-ECn,0)  — anchor minus N deductions (N>=1)
const P_IFERROR_SUB_N = /^=IFERROR\(EC(\d+)((?:-EC\d+)+),0\)$/;
// PL3: =IFERROR(ECrev-(ECdirect+SUM(EC$r1:EC$r2)*IFERROR(EC$r3/SUM(EC$r4:EC$r5),0)),0)
const P_IFERROR_ALLOC = /^=IFERROR\(EC(\d+)-\(EC(\d+)\+SUM\(EC\$(\d+):EC\$(\d+)\)\*IFERROR\(EC\$(\d+)\/SUM\(EC\$(\d+):EC\$(\d+)\),0\)\),0\)$/;
// PL7: =IFERROR(ECsrc-IFERROR(EC$r1/SUM(EC$r2:EC$r3),0)*(SUM(EC$r4:EC$r5)+SUM(EC$r6:EC$r7)),0)
const P_IFERROR_TAX_ALLOC = /^=IFERROR\(EC(\d+)-IFERROR\(EC\$(\d+)\/SUM\(EC\$(\d+):EC\$(\d+)\),0\)\*\(SUM\(EC\$(\d+):EC\$(\d+)\)\+SUM\(EC\$(\d+):EC\$(\d+)\)\),0\)$/;
// PL7 (new): =IFERROR(ECsrc*(1-0.17),0)  -- apply flat tax rate
const P_IFERROR_TAX_RATE = /^=IFERROR\(EC(\d+)\*\(1-(0\.\d+)\),0\)$/;
// Allocate headcount ratio: =IFERROR(ECa/SUM(EC$b:EC$c),0)
const P_IFERROR_RATIO = /^=IFERROR\(EC\$?(\d+)\/SUM\(EC\$(\d+):EC\$(\d+)\),0\)$/;
// Literal zero: =0
const P_LITERAL_ZERO = /^=0$/;
// PL7 multi-deduct: =IFERROR(ECrev (-IFERROR(EC$num/SUM(EC$dS:EC$dE),0)*(SUM(EC$s:EC$e)+SUM(...)+...))+ ,0)
// Anchor + N deduction terms; each term: ratio * (sum_group_1 + sum_group_2 + ...)
const P_IFERROR_MULTI_DEDUCT = /^=IFERROR\(EC(\d+)((?:-IFERROR\(EC\$\d+\/SUM\(EC\$\d+:EC\$\d+\),0\)\*\((?:SUM\(EC\$\d+:EC\$\d+\)\+?)+\))+),0\)$/;
const RE_DEDUCT_TERM = /-IFERROR\(EC\$(\d+)\/SUM\(EC\$(\d+):EC\$(\d+)\),0\)\*\(((?:SUM\(EC\$\d+:EC\$\d+\)\+?)+)\)/g;
const RE_SUM_GROUP = /SUM\(EC\$(\d+):EC\$(\d+)\)/g;

function getVal(data: OutputRow[], excelRow: number, hdr: number, p: number): number | null {
  const idx = excelRow - hdr - 1;
  if (idx < 0 || idx >= data.length) return null;
  const v = data[idx][p];
  return typeof v === 'number' ? v : null;
}

function rangeSum(data: OutputRow[], startRow: number, endRow: number, hdr: number, p: number): number | null {
  let s = 0;
  for (let r = startRow; r <= endRow; r++) {
    const v = getVal(data, r, hdr, p);
    if (v === null) return null;
    s += v;
  }
  return s;
}

/**
 * Try to evaluate a parent (in-sheet) formula for one period column.
 * Returns the numeric result, or null if deps are not yet available.
 */
function evalParentForPeriod(
  formula: string, data: OutputRow[], hdr: number, p: number
): number | null {
  let m: RegExpMatchArray | null;

  // =SUM(ECa:ECb)
  if ((m = formula.match(P_SUM_RANGE))) {
    return rangeSum(data, +m[1], +m[2], hdr, p);
  }
  // =ECa-ECb
  if ((m = formula.match(P_SUBTRACT))) {
    const a = getVal(data, +m[1], hdr, p), b = getVal(data, +m[2], hdr, p);
    return a === null || b === null ? null : a - b;
  }
  // =IFERROR(ECa/ECb,"")
  if ((m = formula.match(P_IFERROR_DIV))) {
    const num = getVal(data, +m[1], hdr, p), den = getVal(data, +m[2], hdr, p);
    if (num === null || den === null) return null;
    return den === 0 ? 0 : num / den;
  }
  // =ECa/EC$b  or  =ECa/ECb
  if ((m = formula.match(P_DIVIDE))) {
    const num = getVal(data, +m[1], hdr, p), den = getVal(data, +m[2], hdr, p);
    if (num === null || den === null) return null;
    return den === 0 ? 0 : num / den;
  }
  // =SUM(a:b)/SUM(c:d)
  if ((m = formula.match(P_SUM_DIVIDE))) {
    const num = rangeSum(data, +m[1], +m[2], hdr, p), den = rangeSum(data, +m[3], +m[4], hdr, p);
    if (num === null || den === null) return null;
    return den === 0 ? 0 : num / den;
  }
  // =$EI$row  (absolute col+row reference)
  if ((m = formula.match(P_ABS_REF))) {
    const colIdx = excelColToIndex(m[1]);
    const row = +m[2];
    const v = getVal(data, row, hdr, colIdx);
    return v;
  }
  // =SUMIFS(EC$start:EC$end,$JW$start:$JW$end,$JWrow)  (self-reference)
  if ((m = formula.match(P_SELF_SUMIFS))) {
    const startRow = +m[1], endRow = +m[2], critRow = +m[3];
    const critIdx = critRow - hdr - 1;
    if (critIdx < 0 || critIdx >= data.length) return 0;
    const target = data[critIdx][282]; // JW col
    if (target == null || target === '') return 0;
    const tgt = String(target);
    let s = 0;
    for (let r = startRow; r <= endRow; r++) {
      const i = r - hdr - 1;
      if (i < 0 || i >= data.length) continue;
      const jw = data[i][282];
      if (jw != null && String(jw) === tgt) {
        const v = getVal(data, r, hdr, p);
        if (v === null) return null;
        s += v;
      }
    }
    return s;
  }
  // =SUMIFS(EC$a:EC$b, $COL$a:$COL$b, $COLrow, ...) [/10^6]  (multi-criteria self-ref)
  if ((m = formula.match(P_SELF_SUMIFS_MULTI))) {
    const startRow = +m[1], endRow = +m[2];
    const critPart = m[3];
    const hasDivMillion = formula.endsWith("/10^6");
    // Parse all criteria pairs
    const criteria: Array<{colIdx: number; targetRow: number}> = [];
    let cm: RegExpExecArray | null;
    const re = new RegExp(RE_CRIT_PAIR.source, "g");
    while ((cm = re.exec(critPart)) !== null) {
      criteria.push({ colIdx: excelColToIndex(cm[1]), targetRow: +cm[2] });
    }
    if (criteria.length > 0) {
      // Get target values for each criterion
      const targets = criteria.map(c => {
        const idx = c.targetRow - hdr - 1;
        return idx >= 0 && idx < data.length ? String(data[idx][c.colIdx] ?? "") : "";
      });
      let s = 0;
      for (let r = startRow; r <= endRow; r++) {
        const i = r - hdr - 1;
        if (i < 0 || i >= data.length) continue;
        // Check all criteria match
        let match = true;
        for (let ci = 0; ci < criteria.length; ci++) {
          const actual = String(data[i][criteria[ci].colIdx] ?? "");
          if (actual !== targets[ci]) { match = false; break; }
        }
        if (!match) continue;
        const v = getVal(data, r, hdr, p);
        if (v === null) return null;
        s += v;
      }
      return hasDivMillion ? s / 1e6 : s;
    }
  }
  // PL4/PL5/PL6: =IFERROR(ECa-ECb-ECc-...-ECn,0)  — anchor minus N deductions
  if ((m = formula.match(P_IFERROR_SUB_N))) {
    const anchor = getVal(data, +m[1], hdr, p);
    if (anchor === null) return null;
    let result = anchor;
    const re = /-EC(\d+)/g;
    let dm: RegExpExecArray | null;
    while ((dm = re.exec(m[2])) !== null) {
      const d = getVal(data, +dm[1], hdr, p);
      if (d === null) return null;
      result -= d;
    }
    return result;
  }
  // PL3: =IFERROR(ECrev-(ECdirect+SUM(EC$r1:EC$r2)*IFERROR(EC$r3/SUM(EC$r4:EC$r5),0)),0)
  if ((m = formula.match(P_IFERROR_ALLOC))) {
    const rev = getVal(data, +m[1], hdr, p);
    const direct = getVal(data, +m[2], hdr, p);
    const poolSum = rangeSum(data, +m[3], +m[4], hdr, p);
    const numer = getVal(data, +m[5], hdr, p);
    const denomSum = rangeSum(data, +m[6], +m[7], hdr, p);
    if (rev === null || direct === null || poolSum === null || numer === null || denomSum === null) return null;
    const ratio = denomSum === 0 ? 0 : numer / denomSum;
    return rev - (direct + poolSum * ratio);
  }
  // PL7: =IFERROR(ECsrc-IFERROR(EC$r1/SUM(EC$r2:EC$r3),0)*(SUM(EC$r4:EC$r5)+SUM(EC$r6:EC$r7)),0)
  if ((m = formula.match(P_IFERROR_TAX_ALLOC))) {
    const src = getVal(data, +m[1], hdr, p);
    const numer = getVal(data, +m[2], hdr, p);
    const denomSum = rangeSum(data, +m[3], +m[4], hdr, p);
    const sum1 = rangeSum(data, +m[5], +m[6], hdr, p);
    const sum2 = rangeSum(data, +m[7], +m[8], hdr, p);
    if (src === null || numer === null || denomSum === null || sum1 === null || sum2 === null) return null;
    const ratio = denomSum === 0 ? 0 : numer / denomSum;
    return src - ratio * (sum1 + sum2);
  }
  // PL7 (new): =IFERROR(ECsrc*(1-rate),0)  -- flat tax rate multiplier
  if ((m = formula.match(P_IFERROR_TAX_RATE))) {
    const src = getVal(data, +m[1], hdr, p);
    const rate = parseFloat(m[2]);
    if (src === null) return null;
    return src * (1 - rate);
  }
  // Allocate headcount ratio: =IFERROR(ECa/SUM(EC$b:EC$c),0)
  if ((m = formula.match(P_IFERROR_RATIO))) {
    const num = getVal(data, +m[1], hdr, p);
    const den = rangeSum(data, +m[2], +m[3], hdr, p);
    if (num === null || den === null) return null;
    return den === 0 ? 0 : num / den;
  }
  // Literal zero
  if (P_LITERAL_ZERO.test(formula)) {
    return 0;
  }
  // PL7 multi-deduct: anchor - sum_i(ratio_i * sum_group_i)
  if ((m = formula.match(P_IFERROR_MULTI_DEDUCT))) {
    const anchor = getVal(data, +m[1], hdr, p);
    if (anchor === null) return null;
    let result = anchor;
    const termsStr = m[2];
    const termRe = new RegExp(RE_DEDUCT_TERM.source, "g");
    let tm: RegExpExecArray | null;
    while ((tm = termRe.exec(termsStr)) !== null) {
      const numerRow = +tm[1], denStart = +tm[2], denEnd = +tm[3];
      const sumsStr = tm[4];
      const num = getVal(data, numerRow, hdr, p);
      const den = rangeSum(data, denStart, denEnd, hdr, p);
      if (num === null || den === null) return null;
      const ratio = den === 0 ? 0 : num / den;
      let sumsTotal = 0;
      const sumRe = new RegExp(RE_SUM_GROUP.source, "g");
      let sm: RegExpExecArray | null;
      while ((sm = sumRe.exec(sumsStr)) !== null) {
        const s = rangeSum(data, +sm[1], +sm[2], hdr, p);
        if (s === null) return null;
        sumsTotal += s;
      }
      result -= ratio * sumsTotal;
    }
    return result;
  }
  // =ECa+ECb+ECc+...  (sum of refs, also handles single =ECa)
  if (P_SUM_REFS.test(formula)) {
    const refs: number[] = [];
    const re = /EC(\d+)/g;
    let rm: RegExpExecArray | null;
    while ((rm = re.exec(formula)) !== null) refs.push(+rm[1]);
    let s = 0;
    for (const ref of refs) {
      const v = getVal(data, ref, hdr, p);
      if (v === null) return null;
      s += v;
    }
    return s;
  }
  return null; // unrecognised
}

/**
 * Multi-pass evaluation of all parent formulas (in-sheet refs only).
 * Leaves (SUMIFS with '!') are already computed. Parents are evaluated
 * iteratively until no new values are resolved.
 */
function resolveAllParents(data: OutputRow[], hdr: number): void {
  // Collect parent formula indices
  const parents: Array<{ idx: number; formula: string }> = [];
  for (let r = 0; r < data.length; r++) {
    const f = data[r][FORMULA_COL];
    if (typeof f !== 'string' || !f.startsWith('=')) continue;
    if (f.includes("'") && f.includes('!')) continue; // external sheet leaf
    // In-sheet formula (parent or self-SUMIFS)
    parents.push({ idx: r, formula: f });
  }

  const periodStart = PD221_PERIOD_START;
  const periodEnd = PD221_PERIOD_END;
  const resolved = new Uint8Array(data.length); // 0=unresolved, 1=resolved

  // Mark already-computed rows (leaves with numeric values)
  for (let r = 0; r < data.length; r++) {
    if (typeof data[r][periodStart] === 'number') resolved[r] = 1;
  }

  let remaining = parents.filter(p => !resolved[p.idx]).length;
  for (let pass = 0; pass < 15 && remaining > 0; pass++) {
    let changed = 0;
    for (const pr of parents) {
      if (resolved[pr.idx]) continue;
      const testVal = evalParentForPeriod(pr.formula, data, hdr, periodStart);
      if (testVal === null) continue; // can't resolve yet
      // Evaluate for all period cols
      for (let p = periodStart; p <= periodEnd; p++) {
        data[pr.idx][p] = evalParentForPeriod(pr.formula, data, hdr, p);
      }
      resolved[pr.idx] = 1;
      changed++;
    }
    remaining -= changed;
    console.log(`[PD221] Parent pass ${pass + 1}: resolved ${changed}, remaining ${remaining}`);
    if (changed === 0) break;
  }
  if (remaining > 0) {
    console.warn(`[PD221] ${remaining} parent formulas could not be resolved`);
  }
}

export function buildPD221(
  aprFiles: APRFileMap,
  onProgress?: (current: number, total: number) => void
): ConsolidationSheet {
  // Reconstruct full rows from the compact skeleton.
  const allRows: OutputRow[] = new Array(PD221_TOTAL_ROWS);
  for (let r = 0; r < PD221_TOTAL_ROWS; r++) {
    const row: OutputRow = new Array(PD221_TOTAL_COLS).fill(null);
    const cells = PD221_SKELETON[r];
    if (cells) {
      for (const [c, v] of cells) row[c] = v;
    }
    allRows[r] = row;
  }

  const header = allRows.slice(0, PD221_HEADER_ROWS);
  const data = allRows.slice(PD221_HEADER_ROWS);

  // Evaluate leaf SUMIFS for each SHO row.
  const stringColCache: StringColCache = new Map();
  let leafCount = 0, parentCount = 0, otherCount = 0;
  let processed = 0;
  // Approximate total leaf SUMIFS rows for progress reporting.
  const totalEstimate = 9500;

  for (let r = 0; r < data.length; r++) {
    const row = data[r];
    if (row[0] !== 'SHO' && row[0] !== 'I') continue;
    const formula = row[FORMULA_COL];
    if (typeof formula !== 'string' || !formula.startsWith('=')) {
      otherCount++;
      continue;
    }
    const parsed = parseSumifs(formula);
    if (!parsed) {
      parentCount++;
      continue;
    }
    leafCount++;
    evaluateSumifs(parsed, row, aprFiles, stringColCache);
    processed++;
    if (processed % 500 === 0) onProgress?.(processed, totalEstimate);
  }
  console.log(`[PD221] leaf SUMIFS evaluated=${leafCount} | parent skipped=${parentCount} | non-formula=${otherCount}`);

  // Pass 2: resolve all in-sheet parent formulas (multi-pass bottom-up)
  onProgress?.(totalEstimate, totalEstimate);
  resolveAllParents(data, PD221_HEADER_ROWS);

  return {
    name: PD221_SHEET_NAME,
    sheetId: 'PD221',
    header,
    data,
    totalCols: PD221_TOTAL_COLS,
  };
}

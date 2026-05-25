/**
 * Read PD221 sheet to extract cost block values per CDT1 per period.
 *
 * A row matches a cost block iff:
 *   - row[KR1+i] == krParts[i] for i=0..n-1
 *   - row[KR{n+1}] is empty (so we hit the parent-level row, not a deeper sub-block)
 */
import type { ConsolidationSheet, OutputRow } from '../../types/consolidation';
import { APR_COL } from '../../types/apr';
import type { CostBlockReading, HCPerVenture, VentureCode } from './types';
import { VENTURES, HQ_CODES } from './types';

const KR_FIRST = APR_COL.KR1;   // 9
const KR_LAST = APR_COL.KR8;    // 16
const CDT1_COL = APR_COL.CDT1;  // 18
const CDT2_COL = APR_COL.CDT2;  // 19
const CDT3_COL = APR_COL.CDT3;  // 20
const CDT4_COL = APR_COL.CDT4;  // 21
const ZBLOCK2_COL = APR_COL.ALT;  // 7 — "PLA4" for cost-block rows, empty for PRM/HR mirror sections
const HR2_COL = APR_COL.HR2;    // 42 — empty for COMP aggregate, "SAL"/"INS"/"PIT" for sub-categories

/** Build period code -> col index map.
 *
 * Strategy: scan header rows for period codes. If none found (e.g. raw skeleton),
 * fall back to the canonical mapping from architecturepack §5.9:
 *   - Monthly:  M2007 (col 78) .. M3012 (col 203)  — 126 cols
 *   - Quarterly: Q2003 (col 204) .. Q3004 (col 247) — 44 cols
 *   - Half:      H2001 (col 248) .. H3002 (col 269) — 22 cols
 *   - Yearly:    Y20  (col 270)  .. Y30  (col 280)  — 11 cols
 */
/** Provenance of the period column map (returned by buildPeriodColMapWithProvenance). */
export type PeriodMapSource = 'header' | 'canonical';

export function buildPeriodColMap(pd221: ConsolidationSheet): Map<string, number> {
  return buildPeriodColMapWithProvenance(pd221).map;
}

export function buildPeriodColMapWithProvenance(
  pd221: ConsolidationSheet,
): { map: Map<string, number>; source: PeriodMapSource } {
  const out = new Map<string, number>();
  for (const headerRow of pd221.header) {
    if (!headerRow) continue;
    for (let c = APR_COL.PERIOD_START; c <= APR_COL.PERIOD_END; c++) {
      const v = headerRow[c];
      if (typeof v === 'string') {
        const code = v.trim();
        if (/^[MQHY]\d{2,4}$/.test(code) && !out.has(code)) out.set(code, c);
      }
    }
  }
  if (out.size > 0) return { map: out, source: 'header' };
  // Header has no period codes. PD221 PRM template uses this layout — fall
  // back to canonical mapping documented in architecturepack §5.9.
  return { map: buildCanonicalPeriodMap(), source: 'canonical' };
}

export function buildCanonicalPeriodMap(): Map<string, number> {
  const out = new Map<string, number>();
  // Monthly: M2007 = col 78, +1 per month, up to M3012 = col 203 (126 months)
  let col = APR_COL.PERIOD_START;
  for (let year = 20; year <= 30; year++) {
    const startMonth = year === 20 ? 7 : 1;
    const endMonth = year === 30 ? 12 : 12;
    for (let m = startMonth; m <= endMonth; m++) {
      const code = `M${pad2(year)}${pad2(m)}`;
      out.set(code, col++);
    }
  }
  // Quarterly: Q2003 (col 204) .. Q3004 — but spec note says start Q2001
  // We use the convention from arch pack: Q starts after monthly block.
  // Q{yy}{q}: Q2003 (Q3 of 2020) onward up to Q3004 (Q4 of 2030)
  for (let year = 20; year <= 30; year++) {
    const startQ = year === 20 ? 3 : 1;
    const endQ = year === 30 ? 4 : 4;
    for (let q = startQ; q <= endQ; q++) {
      const code = `Q${pad2(year)}0${q}`;
      out.set(code, col++);
    }
  }
  // Half: H{yy}{h} — 22 cols across 11 years
  for (let year = 20; year <= 30; year++) {
    for (let h = 1; h <= 2; h++) {
      const code = `H${pad2(year)}0${h}`;
      out.set(code, col++);
    }
  }
  // Yearly: Y{yy}
  for (let year = 20; year <= 30; year++) {
    const code = `Y${pad2(year)}`;
    out.set(code, col++);
  }
  return out;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

/** Find indices in pd221.data whose KR1..KRn match krParts AND KR{n+1} is empty. */
export function findRowsByKRPath(
  pd221: ConsolidationSheet,
  krParts: string[],
): number[] {
  const indices: number[] = [];
  for (let r = 0; r < pd221.data.length; r++) {
    if (matchesPath(pd221.data[r], krParts)) indices.push(r);
  }
  return indices;
}

function matchesPath(row: OutputRow, parts: string[]): boolean {
  for (let i = 0; i < parts.length; i++) {
    const expected = parts[i];
    const actual = String(row[KR_FIRST + i] ?? '').trim();
    if (actual !== expected) return false;
  }
  if (parts.length < 8) {
    const next = String(row[KR_FIRST + parts.length] ?? '').trim();
    if (next !== '') return false;
  }
  return true;
}

/**
 * "CDT1-leaf" check: a row is at the CDT1 aggregation level iff CDT2/3/4
 * are all empty. PD221 stores the same metric at multiple aggregation
 * levels (CDT0 totals, CDT1 by-entity, CDT3 by-employee, etc.) on rows
 * sharing the same KR path; without this filter, summing matched rows
 * double-counts (CDT1 + CDT3 sub-rows both contribute).
 */
function isCDT1Leaf(row: import('../../types/consolidation').OutputRow): boolean {
  const cdt2 = String(row[CDT2_COL] ?? '').trim();
  const cdt3 = String(row[CDT3_COL] ?? '').trim();
  const cdt4 = String(row[CDT4_COL] ?? '').trim();
  return cdt2 === '' && cdt3 === '' && cdt4 === '';
}

/**
 * "Cost block section" check: row sits in the PLA4 cost-block section
 * (col 7 / "ZBlock2" = "PLA4"). PD221 also has mirror copies of the same
 * KR codes in HR-detail and PRM-cross-check sections (ZBlock2 empty);
 * counting those would inflate totals 10×+ for blocks like COMP whose
 * data is referenced from many places.
 */
function isCostBlockSection(row: import('../../types/consolidation').OutputRow): boolean {
  return String(row[ZBLOCK2_COL] ?? '').trim() === 'PLA4';
}

/**
 * "HR2-empty" check: needed for blocks like COMP whose leaf rows are
 * broken down into HR sub-categories (SAL/INS/PIT). The HR2-empty row
 * is the aggregate (sum of sub-cats); summing both aggregate + sub-cats
 * would double-count.
 */
function isHR2Empty(row: import('../../types/consolidation').OutputRow): boolean {
  return String(row[HR2_COL] ?? '').trim() === '';
}

export interface ReadCostBlockOptions {
  /** Require HR2 column empty (excludes SAL/INS/PIT sub-categories under COMP). */
  requireHR2Empty?: boolean;
}

/**
 * Read a cost block: split values by CDT1.
 * Returns { direct: per-venture, hq: sum across HQ codes }.
 * Applies these filters (matched row dropped if any fail):
 *   - CDT1-leaf (CDT2/CDT3/CDT4 empty)
 *   - Cost-block section (ZBlock2 = "PLA4")
 *   - HR2-empty (only when opts.requireHR2Empty)
 *   - CDT1 ∈ VENTURES ∪ HQ_CODES
 *   - period cell is a number
 */
export function readCostBlock(
  pd221: ConsolidationSheet,
  rowIndices: number[],
  periodColIdx: number,
  opts: ReadCostBlockOptions = {},
): CostBlockReading {
  const direct: HCPerVenture = { TER: 0, AST: 0, SMI: 0, VIS: 0 };
  let hq = 0;
  for (const r of rowIndices) {
    const row = pd221.data[r];
    if (!isCDT1Leaf(row)) continue;
    if (!isCostBlockSection(row)) continue;
    if (opts.requireHR2Empty && !isHR2Empty(row)) continue;
    const cdt1 = String(row[CDT1_COL] ?? '').trim();
    const v = row[periodColIdx];
    if (typeof v !== 'number') continue;
    if (VENTURES.includes(cdt1 as VentureCode)) {
      direct[cdt1 as VentureCode] += v;
    } else if ((HQ_CODES as readonly string[]).includes(cdt1)) {
      hq += v;
    }
  }
  void KR_LAST;
  return { direct, hq };
}

/** Read GI venture-direct (no HQ pool — GI is venture revenue).
 *  CDT1-leaf + cost-block section only. */
export function readGI(
  pd221: ConsolidationSheet,
  rowIndices: number[],
  periodColIdx: number,
): HCPerVenture {
  const direct: HCPerVenture = { TER: 0, AST: 0, SMI: 0, VIS: 0 };
  for (const r of rowIndices) {
    const row = pd221.data[r];
    if (!isCDT1Leaf(row)) continue;
    if (!isCostBlockSection(row)) continue;
    const cdt1 = String(row[CDT1_COL] ?? '').trim();
    if (!VENTURES.includes(cdt1 as VentureCode)) continue;
    const v = row[periodColIdx];
    if (typeof v === 'number') direct[cdt1 as VentureCode] += v;
  }
  return direct;
}

/** Exported so audit-exporter can apply the same filter when listing source rows. */
export { isCDT1Leaf, isCostBlockSection, isHR2Empty };

/** Sanity check: does rowHint range contain at least 4 venture rows? */
export function verifyRowHint(
  pd221: ConsolidationSheet,
  krParts: string[],
  rowHint: [number, number],
): { ok: boolean; foundRows: number; expectedRange: [number, number] } {
  const indices = findRowsByKRPath(pd221, krParts);
  // Convert data row index -> Excel row number (data[0] = Excel row 8)
  const excelRows = indices.map(i => i + 8);
  const inRange = excelRows.filter(er => er >= rowHint[0] && er <= rowHint[1]);
  return {
    ok: inRange.length >= 4,
    foundRows: inRange.length,
    expectedRange: rowHint,
  };
}

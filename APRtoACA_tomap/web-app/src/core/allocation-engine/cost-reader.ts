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

/** Build period code -> col index map.
 *
 * Strategy: scan header rows for period codes. If none found (e.g. raw skeleton),
 * fall back to the canonical mapping from architecturepack §5.9:
 *   - Monthly:  M2007 (col 78) .. M3012 (col 203)  — 126 cols
 *   - Quarterly: Q2003 (col 204) .. Q3004 (col 247) — 44 cols
 *   - Half:      H2001 (col 248) .. H3002 (col 269) — 22 cols
 *   - Yearly:    Y20  (col 270)  .. Y30  (col 280)  — 11 cols
 */
export function buildPeriodColMap(pd221: ConsolidationSheet): Map<string, number> {
  const out = new Map<string, number>();
  // Try header rows first.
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
  if (out.size > 0) return out;

  // Fallback: canonical mapping.
  return buildCanonicalPeriodMap();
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
 * Read a cost block: split values by CDT1.
 * Returns { direct: per-venture, hq: sum across HQ codes }.
 */
export function readCostBlock(
  pd221: ConsolidationSheet,
  rowIndices: number[],
  periodColIdx: number,
): CostBlockReading {
  const direct: HCPerVenture = { TER: 0, AST: 0, SMI: 0, VIS: 0 };
  let hq = 0;
  for (const r of rowIndices) {
    const cdt1 = String(pd221.data[r][CDT1_COL] ?? '').trim();
    const v = pd221.data[r][periodColIdx];
    if (typeof v !== 'number') continue;
    if (VENTURES.includes(cdt1 as VentureCode)) {
      direct[cdt1 as VentureCode] += v;
    } else if ((HQ_CODES as readonly string[]).includes(cdt1)) {
      hq += v;
    }
  }
  void KR_LAST;  // referenced for clarity
  return { direct, hq };
}

/** Read GI venture-direct (no HQ pool — GI is venture revenue). */
export function readGI(
  pd221: ConsolidationSheet,
  rowIndices: number[],
  periodColIdx: number,
): HCPerVenture {
  const direct: HCPerVenture = { TER: 0, AST: 0, SMI: 0, VIS: 0 };
  for (const r of rowIndices) {
    const cdt1 = String(pd221.data[r][CDT1_COL] ?? '').trim();
    if (!VENTURES.includes(cdt1 as VentureCode)) continue;
    const v = pd221.data[r][periodColIdx];
    if (typeof v === 'number') direct[cdt1 as VentureCode] += v;
  }
  return direct;
}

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

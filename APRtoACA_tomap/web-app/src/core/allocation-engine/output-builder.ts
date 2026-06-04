/**
 * Two integration paths:
 *
 * 1) buildAllocationRows() — legacy "append 24 new rows" mode used by the
 *    standalone sandbox UI. Builds 4 ventures × 6 PL levels = 24 rows in
 *    the same 287-col schema as PD221.
 *
 * 2) applyAllocationToPD221() — production "fill existing rows" mode used
 *    by the main pipeline. Mutates pd221.data in place: locates the
 *    pre-existing PRM-PL{n} leaf rows (skeleton rows 18,019..18,029 for
 *    PL2 and 19,108..19,179 for PL3..PL7) by KRCodeFull + CDT1, then
 *    writes the engine-computed value into the period column.
 */
import type { ConsolidationSheet, OutputRow } from '../../types/consolidation';
import { APR_COL } from '../../types/apr';
import type {
  AllocationOutputRow, VentureCode, PLLevel, VentureWaterfall,
} from './types';
import { VENTURES, PL_LEVELS, HQ_CODES } from './types';

/** Mapping PL level → KRCodeFull value used by the PD221_Skeleton_PRM template. */
const PL_TO_SKELETON_KRCF: Record<PLLevel, string> = {
  PL2: 'KRF-PRM-BHR-AOMC-PL2',
  PL3: 'KRF-PRM-BHR-ATESE-PL3',
  PL4: 'KRF-PRM-BHR-APPS-PL4',
  PL5: 'KRF-PRM-AHR-ABON-PL5',
  PL6: 'KRF-PRM-AHR-AVHR-PL6',
  PL7: 'KRF-PRM-AINT-EBT-PL7',
};

const TOTAL_COLS = 287;

const PL_LABEL: Record<PLLevel, string> = {
  PL2: 'PL2 — After MKT',
  PL3: 'PL3 — After Tech',
  PL4: 'PL4 — After P.Share',
  PL5: 'PL5 — After Staff',
  PL6: 'PL6 — After Venture OpEx (TT)',
  PL7: 'PL7 — EBT (after HQ realloc)',
};

/**
 * Build 24 rows. Caller appends to pd221.data after the existing 23,406 data rows
 * (so they land at Excel rows 23,414 .. 23,437).
 *
 * waterfalls: array of waterfall results, one per period.
 */
export function buildAllocationRows(
  waterfalls: VentureWaterfall[],
  periodColMap: Map<string, number>,
): AllocationOutputRow[] {
  const rows: AllocationOutputRow[] = [];
  for (const level of PL_LEVELS) {
    for (const v of VENTURES) {
      rows.push(buildOneRow(level, v, waterfalls, periodColMap));
    }
  }
  return rows;
}

function buildOneRow(
  level: PLLevel,
  venture: VentureCode,
  waterfalls: VentureWaterfall[],
  periodColMap: Map<string, number>,
): AllocationOutputRow {
  const row: AllocationOutputRow = new Array(TOTAL_COLS).fill(null);

  // Metadata
  row[APR_COL.IO] = 'SHO';
  row[APR_COL.CAT] = 'ACTUAL';
  row[APR_COL.ALT] = 'ALLOC';
  row[APR_COL.FNF] = 'KRN';
  row[APR_COL.KR_NAME] = PL_LABEL[level];
  row[APR_COL.CDT1] = venture;
  // KRCodeFull (col 282) used as SUMIFS lookup key by downstream consumers.
  row[282] = `KRN-${level}`;

  // Period values
  for (const wf of waterfalls) {
    const colIdx = periodColMap.get(wf.period);
    if (colIdx == null) continue;
    const bucket = wf[level];
    if (bucket) row[colIdx] = bucket[venture];
  }
  return row;
}

/** Order helper: row index (0..23) within the 24-row block, for testing. */
export function rowIndexFor(level: PLLevel, venture: VentureCode): number {
  return PL_LEVELS.indexOf(level) * VENTURES.length + VENTURES.indexOf(venture);
}

// ─── Mode 2: fill existing PRM-PL leaf rows in PD221 ──────────────────

const CDT1_COL = APR_COL.CDT1;        // 18
const KRCF_COL = 282;                  // JW (1-idx 283)

interface PLRowMap {
  level: PLLevel;
  byCdt1: Map<string, number>;   // venture CDT1 (TER/AST/SMI/VIS) -> row index
  hqRows: number[];              // SAP/HQ1/HQ2/MGM row indices
  aggRows: number[];             // aggregate/total rows (empty CDT1 = CDT0)
}

function locatePLRows(pd221: ConsolidationSheet): PLRowMap[] {
  const results: PLRowMap[] = [];
  for (const level of PL_LEVELS) {
    const targetKRCF = PL_TO_SKELETON_KRCF[level];
    const byCdt1 = new Map<string, number>();
    const hqRows: number[] = [];
    const aggRows: number[] = [];
    for (let r = 0; r < pd221.data.length; r++) {
      const row = pd221.data[r];
      if (String(row[KRCF_COL] ?? '').trim() !== targetKRCF) continue;
      const cdt1 = String(row[CDT1_COL] ?? '').trim();
      if (!cdt1) { aggRows.push(r); continue; }           // CDT0 total row
      if ((VENTURES as readonly string[]).includes(cdt1)) byCdt1.set(cdt1, r);
      else if ((HQ_CODES as readonly string[]).includes(cdt1)) hqRows.push(r);
    }
    results.push({ level, byCdt1, hqRows, aggRows });
  }
  return results;
}

/**
 * Mutate pd221.data in place so the PRM-PL{n} rows fully reflect the engine
 * output. SO-330 is exported values-only (flat, for BigQuery) — Excel formulas
 * never recompute — so EVERY cell must be written explicitly:
 *
 *   - 4 venture rows (TER/AST/SMI/VIS) ← engine finalPL[level][venture]
 *   - HQ rows (SAP/HQ1/HQ2/MGM)        ← 0   (the waterfall fully redistributes
 *                                            every HQ pool into the 4 ventures
 *                                            via PBC/PBR/PBIS, so no residual
 *                                            HQ PL remains)
 *   - aggregate/total row (CDT0, empty CDT1) ← Σ of the 4 venture values
 *
 * Without writing HQ=0 and aggregate=Σventures, the flat SO-330 keeps the
 * stale values computed by buildPD221 (legacy rate-based PRM), which is why
 * SO-330's PL2..PL7 used to diverge from the engine audit.
 */
export function applyAllocationToPD221(
  pd221: ConsolidationSheet,
  waterfalls: VentureWaterfall[],
  periodColMap: Map<string, number>,
): {
  rowsFilled: number;
  periodsFilled: number;
  missingCdt1: { level: PLLevel; cdt1: string }[];
} {
  const plMaps = locatePLRows(pd221);
  const missingCdt1: { level: PLLevel; cdt1: string }[] = [];
  let rowsFilled = 0;
  let periodsFilled = 0;

  for (const { level, byCdt1, hqRows, aggRows } of plMaps) {
    for (const v of VENTURES) {
      if (!byCdt1.has(v)) missingCdt1.push({ level, cdt1: v });
    }
    for (const wf of waterfalls) {
      const colIdx = periodColMap.get(wf.period);
      if (colIdx == null) continue;
      const bucket = wf[level];
      // 1. Venture rows ← engine PL per venture (and accumulate the total).
      let ventureTotal = 0;
      for (const v of VENTURES) {
        const rIdx = byCdt1.get(v);
        if (rIdx == null) continue;
        ensureCols(pd221.data[rIdx], colIdx + 1);
        pd221.data[rIdx][colIdx] = bucket[v];
        ventureTotal += bucket[v];
        periodsFilled++;
      }
      // 2. HQ rows ← 0 (every HQ pool is already redistributed into ventures).
      for (const rIdx of hqRows) {
        ensureCols(pd221.data[rIdx], colIdx + 1);
        pd221.data[rIdx][colIdx] = 0;
      }
      // 3. Aggregate/total (CDT0) row ← Σ of the 4 venture values.
      for (const rIdx of aggRows) {
        ensureCols(pd221.data[rIdx], colIdx + 1);
        pd221.data[rIdx][colIdx] = ventureTotal;
      }
    }
    // Count only venture rows actually filled
    rowsFilled += VENTURES.filter(v => byCdt1.has(v)).length;
  }
  return { rowsFilled, periodsFilled, missingCdt1 };
}

function ensureCols(row: OutputRow, n: number): void {
  while (row.length < n) row.push(null);
}

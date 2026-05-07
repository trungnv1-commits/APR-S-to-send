/**
 * Build 24 output rows (4 ventures × 6 PL levels) for appending at PD221 row 23414+.
 *
 * Schema per md spec STEP 6.2:
 *   col 0 (I/O):      'SHO'
 *   col 1 (ZBlock1):  'ACTUAL'
 *   col 7 (ZBlock2):  'ALLOC'
 *   col 8 (KRType):   'KRN'
 *   col 17 (KR Name): 'PL2 — After MKT' / etc.
 *   col 18 (CDT1):    'TER' / 'AST' / 'SMI' / 'VIS'
 *   col 78-280:       computed values per period
 *   col 282 (KRCodeFull): 'KRN-PL2' .. 'KRN-PL7'
 */
import { APR_COL } from '../../types/apr';
import type {
  AllocationOutputRow, VentureCode, PLLevel, VentureWaterfall,
} from './types';
import { VENTURES, PL_LEVELS } from './types';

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

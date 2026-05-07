/**
 * Fallback HC source: derive headcount per venture per period from PPR-NOEM
 * (the headcount APR file already in the pipeline).
 *
 * PPR-NOEM data layout: spill from row A8 with 1 row per (CDT1, ...) combo,
 * value column = Count (per period).
 *
 * Strategy: for each venture (TER/AST/SMI/VIS), sum all rows where col S
 * (CDT1) matches the venture, for the requested period column.
 */
import type { APRFile } from '../../types/apr';
import { APR_COL } from '../../types/apr';
import type { HCPerVenture, VentureCode } from './types';
import { VENTURES } from './types';

/**
 * Build period -> HCPerVenture map from PPR-NOEM data.
 * periodColMap: period code -> 0-based col index in PD221/APR.
 *
 * Note: PPR-NOEM uses the same period column layout as PD221 (cols 78-280),
 * so the same periodColMap works for both.
 */
export function deriveHCFromPPRNoem(
  pprNoem: APRFile,
  periodColMap: Map<string, number>,
): Record<string, HCPerVenture> {
  const out: Record<string, HCPerVenture> = {};
  const data = pprNoem.data;
  const colS = pprNoem.colS;  // CDT1

  for (const [periodCode, colIdx] of periodColMap) {
    const bucket: HCPerVenture = { TER: 0, AST: 0, SMI: 0, VIS: 0 };
    let anyValue = false;
    for (let i = 0; i < data.length; i++) {
      const cdt1 = colS[i];
      if (!isVenture(cdt1)) continue;
      const v = data[i][colIdx];
      if (typeof v === 'number' && v > 0) {
        bucket[cdt1 as VentureCode] += v;
        anyValue = true;
      }
    }
    if (anyValue) out[periodCode] = bucket;
  }

  // Sanity: if all periods came back zero, return empty (so caller falls
  // through to degraded mode rather than computing PBC = 0/0).
  void APR_COL;
  return out;
}

function isVenture(s: string): s is VentureCode {
  return VENTURES.includes(s as VentureCode);
}

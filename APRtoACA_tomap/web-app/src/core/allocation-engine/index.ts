/**
 * Cost Allocation Engine — main entry point.
 *
 * Spec: ../../allocation_engine_v2.md (v2.1)
 *
 *   buildAllocationSection(pd221, opts) -> AllocationResult
 *
 * The engine is a PURE consumer of PD221 data: it reads costs, computes
 * drivers from Driver_Allocation.xlsx (or PPR-NOEM fallback), runs the
 * PL2..PL7 waterfall per period, and returns 24 rows ready to append at
 * PD221 row 23414+.  It does NOT modify the PD221 sheet itself.
 */
import type { ConsolidationSheet } from '../../types/consolidation';
import type { APRFile } from '../../types/apr';
import type {
  AllocationResult, AllocationOptions, DriverData, HCPerVenture, HCSource,
} from './types';
import { parseDriverFile } from './driver-loader';
import { deriveHCFromPPRNoem } from './ppr-noem-loader';
import { deriveAggregatePeriods } from './drivers';
import { buildPeriodColMap, } from './cost-reader';
import { resolveAllRows, computeWaterfall } from './waterfall';
import { buildAllocationRows } from './output-builder';
import { validateSkeleton, validateDrivers, validateWaterfall, buildReport } from './validation';

export interface BuildOptions extends AllocationOptions {
  /** Optional Driver_Allocation.xlsx contents. */
  driverFile?: ArrayBuffer | null;
  /** Optional PPR-NOEM file (used as HC fallback). */
  pprNoem?: APRFile | null;
}

export function buildAllocationSection(
  pd221: ConsolidationSheet,
  opts: BuildOptions = {},
): AllocationResult {
  // 1. Build period code -> col index map (used everywhere downstream).
  const periodColMap = buildPeriodColMap(pd221);

  // 2. V8: skeleton sanity check (fail fast if cost blocks moved).
  const skeletonIssues = validateSkeleton(pd221);
  // Even if some cost blocks shifted, we still try to compute — V8 issues
  // surface in validation report; critical issues are flagged.

  // 3. Resolve HC source (driver file -> PPR-NOEM -> degraded).
  let driverData: DriverData | null = null;
  let hcSource: HCSource = 'no_data';
  let hcByPeriod: Record<string, HCPerVenture> = {};
  if (opts.driverFile) {
    try {
      driverData = parseDriverFile(opts.driverFile);
      hcByPeriod = driverData.hc;
      hcSource = 'driver_file';
    } catch (err) {
      console.warn('[allocation] Driver file parse failed, will try PPR-NOEM fallback:', err);
    }
  }
  if (Object.keys(hcByPeriod).length === 0 && opts.pprNoem) {
    hcByPeriod = deriveHCFromPPRNoem(opts.pprNoem, periodColMap);
    if (Object.keys(hcByPeriod).length > 0) hcSource = 'ppr_noem_fallback';
  }
  // Synthesize Q/H/Y aggregates from monthly HC.
  hcByPeriod = deriveAggregatePeriods(hcByPeriod);

  // 4. Pre-resolve PD221 row indices once (cache for all periods).
  const resolved = resolveAllRows(pd221);

  // 5. Decide which periods to compute.
  const periodsToCompute = opts.periodsFilter ?? [...periodColMap.keys()];

  // 6. Run waterfall per period.
  const waterfalls = [];
  const degradedPeriods: string[] = [];
  for (const period of periodsToCompute) {
    const colIdx = periodColMap.get(period);
    if (colIdx == null) continue;
    const hc = hcByPeriod[period] ?? null;
    const { wf, degraded } = computeWaterfall(
      pd221, resolved, period, colIdx, hc, driverData,
    );
    waterfalls.push(wf);
    if (degraded) degradedPeriods.push(period);
  }

  // 7. Build the 24 output rows (4 ventures × 6 PL levels).
  const rows = buildAllocationRows(waterfalls, periodColMap);

  // 8. Validation roll-up.
  const issues = [
    ...skeletonIssues,
    ...validateDrivers(
      hcByPeriod[periodsToCompute[0]] ?? null,
      driverData,
    ),
    ...validateWaterfall(waterfalls),
  ];
  const validation = buildReport(waterfalls, issues);

  return {
    rows,
    validation,
    meta: {
      hcSource,
      periodsComputed: waterfalls.length,
      degradedPeriods,
    },
  };
}

// Re-exports for consumers / tests.
export { COST_BLOCKS } from './cost-blocks';
export type {
  AllocationResult, AllocationOptions, AllocationOutputRow,
  AllocationValidationReport, AllocationIssue,
  VentureWaterfall, VentureCode, PLLevel, HCSource,
} from './types';

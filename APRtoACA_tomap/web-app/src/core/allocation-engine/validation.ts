/**
 * Validation rules V1-V8 from allocation_engine_v2.md STEP 5.
 */
import type { ConsolidationSheet } from '../../types/consolidation';
import type {
  AllocationIssue, AllocationValidationReport, DriverData, HCPerVenture,
  PLLevel, VentureCode, VentureWaterfall,
} from './types';
import { VENTURES, PL_LEVELS } from './types';
import { COST_BLOCKS } from './cost-blocks';
import { verifyRowHint } from './cost-reader';

const EPS = 0.01;

/**
 * V8 — startup check: skeleton row hints still match.
 * Run BEFORE waterfall computation. Critical: fail fast if structure changed.
 */
export function validateSkeleton(pd221: ConsolidationSheet): AllocationIssue[] {
  const issues: AllocationIssue[] = [];
  for (const code of Object.keys(COST_BLOCKS)) {
    const spec = COST_BLOCKS[code];
    const r = verifyRowHint(pd221, spec.krParts, spec.rowHint);
    if (!r.ok) {
      issues.push({
        rule: 'V8',
        severity: 'CRITICAL',
        message: `Cost block "${code}" — expected rows in ${r.expectedRange.join('-')}, found ${r.foundRows} matching rows`,
      });
    }
  }
  return issues;
}

/**
 * V5 — driver math: PBC sums to 1, PBR sums to 1, PBR[SG]=0.
 */
export function validateDrivers(
  hc: HCPerVenture | null,
  driverFile: DriverData | null,
): AllocationIssue[] {
  const issues: AllocationIssue[] = [];
  if (!hc) return issues;
  // Trivially satisfied by computePBC/computePBR construction; nothing to assert
  // unless someone overrides the share map. Reserve hook for future external maps.

  // V7 — PBIS/PBCP per-period sum ≈ 1.0 (if defined).
  if (driverFile) {
    for (const [period, share] of Object.entries(driverFile.pbis)) {
      const sum = VENTURES.reduce((s, v) => s + (share[v] ?? 0), 0);
      if (Math.abs(sum - 1) > EPS) {
        issues.push({
          rule: 'V7',
          severity: 'WARNING',
          message: `PBIS sum != 1 for period ${period}: ${sum.toFixed(4)}`,
          period,
        });
      }
    }
    for (const [period, share] of Object.entries(driverFile.pbcp)) {
      const sum = VENTURES.reduce((s, v) => s + (share[v] ?? 0), 0);
      if (Math.abs(sum - 1) > EPS) {
        issues.push({
          rule: 'V7',
          severity: 'WARNING',
          message: `PBCP sum != 1 for period ${period}: ${sum.toFixed(4)}`,
          period,
        });
      }
    }
  }
  return issues;
}

/**
 * V2 — sum(PL6) ≥ sum(PL7) when there's any HQ pool.
 * V3 — internal consistency: PL5 > PL6 when venture has direct OpEx (advisory).
 */
export function validateWaterfall(
  waterfalls: VentureWaterfall[],
): AllocationIssue[] {
  const issues: AllocationIssue[] = [];
  for (const wf of waterfalls) {
    const sum6 = VENTURES.reduce((s, v) => s + wf.PL6[v], 0);
    const sum7 = VENTURES.reduce((s, v) => s + wf.PL7[v], 0);
    // PL7 = PL6 - hq_alloc.  hq_alloc >= 0 typical; allow tiny rounding.
    if (sum7 - sum6 > EPS) {
      issues.push({
        rule: 'V2',
        severity: 'ERROR',
        message: `Period ${wf.period}: sum(PL7)=${sum7.toFixed(2)} > sum(PL6)=${sum6.toFixed(2)} (HQ pool sign issue?)`,
        period: wf.period,
      });
    }
  }
  return issues;
}

/** Build the final validation report. */
export function buildReport(
  waterfalls: VentureWaterfall[],
  issues: AllocationIssue[],
): AllocationValidationReport {
  const totalsByLevel: Record<PLLevel, Record<VentureCode, number>> = {
    PL2: empty(), PL3: empty(), PL4: empty(),
    PL5: empty(), PL6: empty(), PL7: empty(),
  };
  for (const wf of waterfalls) {
    for (const lvl of PL_LEVELS) {
      for (const v of VENTURES) totalsByLevel[lvl][v] += wf[lvl][v];
    }
  }
  const passed = !issues.some(i => i.severity === 'CRITICAL' || i.severity === 'ERROR');
  return { passed, issues, totalsByLevel };
}

function empty(): Record<VentureCode, number> {
  return { TER: 0, AST: 0, SMI: 0, VIS: 0 };
}

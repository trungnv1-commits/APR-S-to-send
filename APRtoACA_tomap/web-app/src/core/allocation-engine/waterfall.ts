/**
 * PL waterfall computation per period.
 *
 * Implementation of STEP 4 of allocation_engine_v2.md.
 *
 *   PL2 = GI - allocate(OMC, PNL)
 *   PL3 = PL2 - allocate(TESE, PBC)
 *   PL4 = PL3 - allocate(PPS, PNL)            [HQ residual minor; PNL keeps it as-is]
 *   PL5 = PL4 - allocate(COMP, PBC)
 *   PL6 = PL5 - venture_direct(OTH + GAC + CPX)
 *   PL7 = PL6 - hq_alloc(OTH * PBC + RNT * PBR + GAC_other * PBC + CPX_total * PBC)
 */
import type { ConsolidationSheet } from '../../types/consolidation';
import type {
  HCPerVenture, ShareByVenture, VentureCode, VentureWaterfall, DriverData,
} from './types';
import { VENTURES } from './types';
import {
  COST_BLOCKS, GAC_MEMBERS, CPX_MEMBERS, GI_KR_PARTS,
} from './cost-blocks';
import {
  findRowsByKRPath, readCostBlock, readGI,
} from './cost-reader';
import { computePBC, computePBR, resolveDriver } from './drivers';

interface ResolvedRows {
  gi: number[];
  byCode: Map<string, number[]>;  // cost code -> row indices
}

/** Pre-resolve all row indices once per pipeline run (cache). */
export function resolveAllRows(pd221: ConsolidationSheet): ResolvedRows {
  const gi = findRowsByKRPath(pd221, GI_KR_PARTS);
  const byCode = new Map<string, number[]>();
  for (const code of Object.keys(COST_BLOCKS)) {
    byCode.set(code, findRowsByKRPath(pd221, COST_BLOCKS[code].krParts));
  }
  return { gi, byCode };
}

/** Compute the full PL2..PL7 waterfall for one period. */
export function computeWaterfall(
  pd221: ConsolidationSheet,
  resolved: ResolvedRows,
  periodCode: string,
  periodColIdx: number,
  hc: HCPerVenture | null,
  driverFile: DriverData | null,
): { wf: VentureWaterfall; degraded: boolean } {
  const rowsOf = (code: string) => resolved.byCode.get(code) ?? [];

  // Driver shares for this period.
  const pbc: ShareByVenture | null = hc ? computePBC(hc) : null;
  const pbr: ShareByVenture | null = hc
    ? computePBR(hc, driverFile?.location ?? { TER: 'HN', AST: 'SG', SMI: 'HN', VIS: 'HN' })
    : null;

  // Read venture-direct + HQ pool for each cost block.
  const omc = readCostBlock(pd221, rowsOf('OMC'), periodColIdx);
  const tese = readCostBlock(pd221, rowsOf('TESE'), periodColIdx);
  const pps = readCostBlock(pd221, rowsOf('PPS'), periodColIdx);
  const comp = readCostBlock(pd221, rowsOf('COMP'), periodColIdx);
  const oth = readCostBlock(pd221, rowsOf('OTH'), periodColIdx);

  // GAC family
  const gacRnt = readCostBlock(pd221, rowsOf('RNT'), periodColIdx);
  const gacOthers = GAC_MEMBERS.filter(c => c !== 'RNT')
    .map(c => readCostBlock(pd221, rowsOf(c), periodColIdx));
  // CPX family
  const cpxAll = CPX_MEMBERS.map(c => readCostBlock(pd221, rowsOf(c), periodColIdx));

  // GI — venture-direct only
  const GI = readGI(pd221, resolved.gi, periodColIdx);

  // ─── PL2: GI − OMC (PNL = direct, no HQ realloc) ───
  // PNL drivers should still treat HQ pool as "company-wide hidden cost"
  // -> for v1, PNL = direct only, HQ pool kept aside (not propagated to ventures).
  const PL2 = subPerVenture(GI, omc.direct);

  // ─── PL3: PL2 − TESE (PBC) ───
  const teseAlloc = applyDriver(tese, 'PBC', pbc, pbr, periodCode, hc, driverFile);
  const PL3 = subPerVenture(PL2, teseAlloc);

  // ─── PL4: PL3 − PPS (PNL primary, HQ residual minor) ───
  // PNL: keep direct only; HQ residual not allocated (consistent with OMC/PNL).
  const PL4 = subPerVenture(PL3, pps.direct);

  // ─── PL5: PL4 − COMP (PBC) ───
  const compAlloc = applyDriver(comp, 'PBC', pbc, pbr, periodCode, hc, driverFile);
  const PL5 = subPerVenture(PL4, compAlloc);

  // ─── PL6: PL5 − venture-direct of (OTH + GAC + CPX) ───
  const venDirect = sumPerVenture([
    oth.direct,
    gacRnt.direct,
    ...gacOthers.map(g => g.direct),
    ...cpxAll.map(c => c.direct),
  ]);
  const PL6 = subPerVenture(PL5, venDirect);

  // ─── PL7: PL6 − HQ allocation ───
  let degraded = false;
  let hqAlloc: HCPerVenture = { TER: 0, AST: 0, SMI: 0, VIS: 0 };
  if (pbc && pbr) {
    // OTH (AVHR) HQ -> PBC
    addScaled(hqAlloc, oth.hq, pbc);
    // GAC RNT -> PBR
    addScaled(hqAlloc, gacRnt.hq, pbr);
    // GAC others -> PBC
    for (const g of gacOthers) addScaled(hqAlloc, g.hq, pbc);
    // CPX all -> PBC
    for (const c of cpxAll) addScaled(hqAlloc, c.hq, pbc);
  } else {
    degraded = true;
  }
  const PL7 = subPerVenture(PL6, hqAlloc);

  // Reference unused symbol to avoid TS warning (resolveDriver is for future PBIS/PBCP wiring).
  void resolveDriver;

  return {
    wf: { period: periodCode, GI, PL2, PL3, PL4, PL5, PL6, PL7 },
    degraded,
  };
}

// ─── helpers ─────────────────────────────────────────────────────────

function subPerVenture(a: HCPerVenture, b: HCPerVenture): HCPerVenture {
  return {
    TER: a.TER - b.TER, AST: a.AST - b.AST,
    SMI: a.SMI - b.SMI, VIS: a.VIS - b.VIS,
  };
}

function sumPerVenture(items: HCPerVenture[]): HCPerVenture {
  const out: HCPerVenture = { TER: 0, AST: 0, SMI: 0, VIS: 0 };
  for (const x of items) {
    for (const v of VENTURES) out[v] += x[v];
  }
  return out;
}

function addScaled(dst: HCPerVenture, scalar: number, share: ShareByVenture): void {
  for (const v of VENTURES) dst[v] += scalar * share[v];
}

/**
 * Apply a driver to a cost block reading: result = direct + hq * share.
 * Driver fallback (PBIS/PBCP -> PBC) handled inside resolveDriver().
 */
function applyDriver(
  block: { direct: HCPerVenture; hq: number },
  driver: 'PBC' | 'PBR' | 'PBIS' | 'PBCP',
  pbc: ShareByVenture | null,
  pbr: ShareByVenture | null,
  period: string,
  hc: HCPerVenture | null,
  driverFile: DriverData | null,
): HCPerVenture {
  const result: HCPerVenture = { ...block.direct };
  if (!hc) return result;  // degraded: no HQ realloc

  let share: ShareByVenture;
  if (driver === 'PBC' && pbc) {
    share = pbc;
  } else if (driver === 'PBR' && pbr) {
    share = pbr;
  } else {
    const r = resolveDriver(driver, period, hc, driverFile);
    if (!r) return result;
    share = r.share;
  }
  for (const v of VENTURES) result[v] += block.hq * share[v];
  return result;
}

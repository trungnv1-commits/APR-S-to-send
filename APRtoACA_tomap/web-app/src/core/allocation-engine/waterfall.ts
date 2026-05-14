/**
 * PL waterfall computation per period.
 *
 *   PL2 = GI - OMC.direct - CAC-OTH.direct   [HQ pools of both kept for PL6 redistribution]
 *   PL3 = PL2 - allocate(TESE, PBIS)         [v3: PBIS, fallback PBC]
 *   PL4 = PL3 - allocate(PPS, PNL)           [PNL: HQ pool dropped]
 *   PL5 = PL4 - allocate(COMP, PBC) - allocate(COS-OPS-OTH, PBIS)
 *   PL6 = PL5 - venture_direct(OTH + GAC + CPX) - (OMC.HQ + CAC-OTH.HQ) × PBC
 *   PL7 = PL6 - HQ_alloc(OTH*PBC + RNT*PBR + GAC_other*PBC + CPX*PBC)
 *
 * Returns both the compact `wf` result (used by output-builder) AND a full
 * `trace` (used by audit-exporter).
 */
import type { ConsolidationSheet } from '../../types/consolidation';
import type {
  HCPerVenture, ShareByVenture, VentureCode, VentureWaterfall, DriverData,
  WaterfallStep, VentureWaterfallTrace, DriverType,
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
  byCode: Map<string, number[]>;
}

export function resolveAllRows(pd221: ConsolidationSheet): ResolvedRows {
  const gi = findRowsByKRPath(pd221, GI_KR_PARTS);
  const byCode = new Map<string, number[]>();
  for (const code of Object.keys(COST_BLOCKS)) {
    byCode.set(code, findRowsByKRPath(pd221, COST_BLOCKS[code].krParts));
  }
  return { gi, byCode };
}

const ZERO: HCPerVenture = { TER: 0, AST: 0, SMI: 0, VIS: 0 };

/** Compute the full PL2..PL7 waterfall for one period. */
export function computeWaterfall(
  pd221: ConsolidationSheet,
  resolved: ResolvedRows,
  periodCode: string,
  periodColIdx: number,
  hc: HCPerVenture | null,
  driverFile: DriverData | null,
): { wf: VentureWaterfall; trace: VentureWaterfallTrace; degraded: boolean } {
  const rowsOf = (code: string) => resolved.byCode.get(code) ?? [];

  // Driver shares for this period.
  const pbc: ShareByVenture | null = hc ? computePBC(hc) : null;
  const pbr: ShareByVenture | null = hc
    ? computePBR(hc, driverFile?.location ?? { TER: 'HN', AST: 'SG', SMI: 'HN', VIS: 'HN' })
    : null;
  const pbisResolved = hc ? resolveDriver('PBIS', periodCode, hc, driverFile) : null;
  const pbcpResolved = hc ? resolveDriver('PBCP', periodCode, hc, driverFile) : null;

  // Read cost blocks. Each cost block's spec provides its own filter opts
  // (e.g. COMP requires HR2 empty to skip SAL/INS/PIT sub-category rows).
  const readBlock = (code: string) => {
    const spec = COST_BLOCKS[code];
    const opts = spec ? { requireHR2Empty: spec.requireHR2Empty } : {};
    return readCostBlock(pd221, rowsOf(code), periodColIdx, opts);
  };
  const omc = readBlock('OMC');
  const cacOth = readBlock('CAC-OTH');
  const tese = readBlock('TESE');
  const pps = readBlock('PPS');
  const comp = readBlock('COMP');
  const oth = readBlock('OTH');
  const gacRnt = readBlock('RNT');
  const gacOthers = GAC_MEMBERS.filter(c => c !== 'RNT')
    .map(c => ({ code: c, reading: readBlock(c) }));
  const cpxAll = CPX_MEMBERS
    .map(c => ({ code: c, reading: readBlock(c) }));

  const GI = readGI(pd221, resolved.gi, periodColIdx);
  const steps: WaterfallStep[] = [];

  // ─── PL2 ───
  // PL2 = GI - OMC.direct - CAC-OTH.direct. Both HQ pools kept for PL6 redistribution.
  const pl2Direct = sumPerVenture([omc.direct, cacOth.direct]);
  const pl2HqKept = omc.hq + cacOth.hq;
  const PL2 = subPerVenture(GI, pl2Direct);
  steps.push({
    level: 'PL2', costBlock: 'OMC + CAC-OTH', driver: 'PBC',
    direct: pl2Direct, hqPool: pl2HqKept,
    share: null, hqAllocated: { ...ZERO }, hqDropped: false,
    note: pl2HqKept !== 0
      ? `HQ pool ${pl2HqKept.toFixed(2)} (OMC ${omc.hq.toFixed(2)} + CAC-OTH ${cacOth.hq.toFixed(2)}) kept for PL6 redistribution (× PBC)`
      : 'OMC + CAC-OTH HQ = 0 for this period',
  });

  // ─── PL3: TESE via PBIS (fallback PBC) ───
  const teseAlloc = applyDriver(tese, 'PBIS', pbc, pbr, periodCode, hc, driverFile);
  const PL3 = subPerVenture(PL2, teseAlloc);
  const teseHqAlloc = subPerVenture(teseAlloc, tese.direct);
  const pbisShare = pbisResolved?.share ?? pbc ?? null;
  steps.push({
    level: 'PL3', costBlock: 'TESE',
    driver: pbisResolved && !pbisResolved.usedFallback ? 'PBIS' : 'PBC',
    direct: { ...tese.direct }, hqPool: tese.hq,
    share: pbisShare, hqAllocated: teseHqAlloc, hqDropped: false,
    note: pbisResolved && !pbisResolved.usedFallback
      ? 'TESE HQ pool redistributed via PBIS (hard input)'
      : 'PBIS empty for this period — fell back to PBC',
  });

  // ─── PL4 ───
  const PL4 = subPerVenture(PL3, pps.direct);
  steps.push({
    level: 'PL4', costBlock: 'PPS', driver: 'PNL',
    direct: { ...pps.direct }, hqPool: pps.hq,
    share: null, hqAllocated: { ...ZERO }, hqDropped: pps.hq !== 0,
    note: pps.hq !== 0
      ? `HQ pool ${pps.hq.toFixed(2)} dropped (PNL = no realloc — vanishes from P&L)`
      : 'PNL = direct only',
  });

  // ─── PL5: COMP (PBC) + COS-OPS-OTH (PBIS) ───
  // Both are sub-steps of PL5 (like PL7 has 4 sub-allocations).
  const cosOpsOth = readBlock('COS-OPS-OTH');
  const compAlloc = applyDriver(comp, 'PBC', pbc, pbr, periodCode, hc, driverFile);
  const cosOpsOthAlloc = applyDriver(cosOpsOth, 'PBIS', pbc, pbr, periodCode, hc, driverFile);
  const compHqAlloc = subPerVenture(compAlloc, comp.direct);
  const cosOpsOthHqAlloc = subPerVenture(cosOpsOthAlloc, cosOpsOth.direct);
  const pl5TotalSub = sumPerVenture([compAlloc, cosOpsOthAlloc]);
  const PL5 = subPerVenture(PL4, pl5TotalSub);

  steps.push({
    level: 'PL5-COMP', costBlock: 'COMP', driver: 'PBC',
    direct: { ...comp.direct }, hqPool: comp.hq,
    share: pbc, hqAllocated: compHqAlloc, hqDropped: false,
    note: 'Staff Compensation (BAC-OTH aggregate); HQ pool × PBC',
  });
  const cosOpsOthDriver = pbisResolved && !pbisResolved.usedFallback ? 'PBIS' : 'PBC';
  const cosOpsOthShare = pbisResolved?.share ?? pbc ?? null;
  steps.push({
    level: 'PL5-COS_OPS_OTH', costBlock: 'COS-OPS-OTH',
    driver: cosOpsOthDriver,
    direct: { ...cosOpsOth.direct }, hqPool: cosOpsOth.hq,
    share: cosOpsOthShare, hqAllocated: cosOpsOthHqAlloc, hqDropped: false,
    note: pbisResolved && !pbisResolved.usedFallback
      ? 'BAC-OPX-COS-OPS-OTH; HQ pool × PBIS (hard input)'
      : 'BAC-OPX-COS-OPS-OTH; PBIS empty for this period — fell back to PBC',
  });
  steps.push({
    level: 'PL5', costBlock: '(composite of COMP + COS-OPS-OTH)',
    driver: 'composite',
    direct: sumPerVenture([comp.direct, cosOpsOth.direct]),
    hqPool: comp.hq + cosOpsOth.hq,
    share: null,
    hqAllocated: sumPerVenture([compHqAlloc, cosOpsOthHqAlloc]),
    hqDropped: false,
    note: 'PL5 = PL4 - COMP_alloc - COS_OPS_OTH_alloc',
  });

  // ─── PL6: venture-direct of (OTH + GAC + CPX) + OMC HQ × PBC ───
  // 2 sub-steps (like PL5): PL6-DIRECT (venture direct) + PL6-OMC_HQ (HQ redistribute).
  let degraded = false;
  const venDirect = sumPerVenture([
    oth.direct, gacRnt.direct,
    ...gacOthers.map(g => g.reading.direct),
    ...cpxAll.map(c => c.reading.direct),
  ]);
  const totalHqKept = oth.hq + gacRnt.hq
    + gacOthers.reduce((s, g) => s + g.reading.hq, 0)
    + cpxAll.reduce((s, c) => s + c.reading.hq, 0);
  // Carried-over HQ from PL2 (OMC + CAC-OTH) redistributed here via PBC.
  const carriedHq = omc.hq + cacOth.hq;
  const omcHqAlloc = pbc ? scaled(carriedHq, pbc) : { ...ZERO };
  const PL6 = subPerVenture(subPerVenture(PL5, venDirect), omcHqAlloc);
  if (!pbc && carriedHq !== 0) degraded = true;

  // Sub-step 1: venture-direct (HQ kept aside for PL7).
  steps.push({
    level: 'PL6-DIRECT', costBlock: 'AVHR+GAC+CPX (venture-direct)', driver: 'TT',
    direct: venDirect, hqPool: totalHqKept,
    share: null, hqAllocated: { ...ZERO }, hqDropped: false,
    note: `HQ pool ${totalHqKept.toFixed(2)} kept for PL7 redistribution`,
  });

  // Sub-step 2: OMC + CAC-OTH HQ × PBC (HQ pools from PL2, redistributed here).
  steps.push({
    level: 'PL6-OMC_HQ', costBlock: 'OMC + CAC-OTH', driver: 'PBC',
    direct: { ...ZERO }, hqPool: carriedHq,
    share: pbc, hqAllocated: omcHqAlloc, hqDropped: false,
    note: `OMC + CAC-OTH HQ pool × PBC (carried from PL2; OMC ${omc.hq.toFixed(2)} + CAC-OTH ${cacOth.hq.toFixed(2)})`,
  });

  // Composite PL6 row.
  steps.push({
    level: 'PL6', costBlock: '(composite of AVHR+GAC+CPX direct + OMC/CAC-OTH HQ)',
    driver: 'composite',
    direct: venDirect, hqPool: carriedHq,
    share: null, hqAllocated: omcHqAlloc, hqDropped: false,
    note: 'PL6 = PL5 - venture_direct(AVHR+GAC+CPX) - (OMC.HQ + CAC-OTH.HQ) × PBC',
  });

  // ─── PL7: 4 sub-steps + total ───
  const avhrAlloc = pbc ? scaled(oth.hq, pbc) : { ...ZERO };
  const rntAlloc = pbr ? scaled(gacRnt.hq, pbr) : { ...ZERO };
  const gacOtherHq = gacOthers.reduce((s, g) => s + g.reading.hq, 0);
  const gacOtherAlloc = pbc ? scaled(gacOtherHq, pbc) : { ...ZERO };
  const cpxHq = cpxAll.reduce((s, c) => s + c.reading.hq, 0);
  const cpxAlloc = pbc ? scaled(cpxHq, pbc) : { ...ZERO };
  if (!pbc || !pbr) degraded = true;

  steps.push({
    level: 'PL7-AVHR_HQ', costBlock: 'OTH (AVHR)', driver: 'PBC',
    direct: { ...ZERO }, hqPool: oth.hq,
    share: pbc, hqAllocated: avhrAlloc, hqDropped: false,
    note: 'AVHR HQ pool × PBC',
  });
  steps.push({
    level: 'PL7-RNT_HQ', costBlock: 'RNT', driver: 'PBR',
    direct: { ...ZERO }, hqPool: gacRnt.hq,
    share: pbr, hqAllocated: rntAlloc, hqDropped: false,
    note: 'RNT HQ pool × PBR (SG ventures excluded)',
  });
  steps.push({
    level: 'PL7-GAC_other_HQ', costBlock: 'BRC+CUL+REC+TRA', driver: 'PBC',
    direct: { ...ZERO }, hqPool: gacOtherHq,
    share: pbc, hqAllocated: gacOtherAlloc, hqDropped: false,
    note: 'GAC-others HQ pool × PBC (sum across 4 sub-blocks)',
  });
  steps.push({
    level: 'PL7-CPX_HQ', costBlock: 'CPX (6 sub-blocks)', driver: 'PBC',
    direct: { ...ZERO }, hqPool: cpxHq,
    share: pbc, hqAllocated: cpxAlloc, hqDropped: false,
    note: 'CPX HQ pool × PBC (sum across PAR/INF-OTH/INF-SET/BIZ/DEV/OTH)',
  });

  const hqAllocTotal = sumPerVenture([avhrAlloc, rntAlloc, gacOtherAlloc, cpxAlloc]);
  const PL7 = subPerVenture(PL6, hqAllocTotal);
  steps.push({
    level: 'PL7', costBlock: '(composite of 4 above)', driver: 'composite',
    direct: { ...ZERO }, hqPool: oth.hq + gacRnt.hq + gacOtherHq + cpxHq,
    share: null, hqAllocated: hqAllocTotal, hqDropped: false,
    note: 'PL7 = PL6 - sum of 4 PL7-* HQ allocations',
  });

  const trace: VentureWaterfallTrace = {
    period: periodCode,
    GI,
    drivers: {
      HC: hc,
      PBC: pbc, PBR: pbr,
      PBIS: pbisResolved?.share ?? null,
      PBCP: pbcpResolved?.share ?? null,
    },
    steps,
    finalPL: { PL2, PL3, PL4, PL5, PL6, PL7 },
  };

  return {
    wf: { period: periodCode, GI, PL2, PL3, PL4, PL5, PL6, PL7 },
    trace,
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
  for (const x of items) for (const v of VENTURES) out[v] += x[v];
  return out;
}

function scaled(scalar: number, share: ShareByVenture): HCPerVenture {
  return {
    TER: scalar * share.TER, AST: scalar * share.AST,
    SMI: scalar * share.SMI, VIS: scalar * share.VIS,
  };
}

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
  if (!hc) return result;

  let share: ShareByVenture;
  if (driver === 'PBC' && pbc) share = pbc;
  else if (driver === 'PBR' && pbr) share = pbr;
  else {
    const r = resolveDriver(driver as DriverType, period, hc, driverFile);
    if (!r) return result;
    share = r.share;
  }
  for (const v of VENTURES) result[v] += block.hq * share[v];
  return result;
}

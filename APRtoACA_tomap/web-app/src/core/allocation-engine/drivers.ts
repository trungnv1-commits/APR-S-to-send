/**
 * Compute drivers: PBC (capita), PBR (HN-only capita).
 * Resolve PBIS / PBCP from file with PBC fallback.
 *
 * For Q/H/Y periods, ratio drivers are derived as the AVERAGE of the
 * underlying monthly ratios (NOT sum — these are shares, must remain in [0,1]).
 */
import type {
  DriverData, HCPerVenture, ShareByVenture, VentureCode, DriverType,
} from './types';
import { VENTURES } from './types';

/** Compute PBC[v] = hc[v] / sum(hc). */
export function computePBC(hc: HCPerVenture): ShareByVenture {
  const total = VENTURES.reduce((s, v) => s + hc[v], 0);
  if (total <= 0) {
    return { TER: 0, AST: 0, SMI: 0, VIS: 0 };
  }
  return {
    TER: hc.TER / total, AST: hc.AST / total,
    SMI: hc.SMI / total, VIS: hc.VIS / total,
  };
}

/**
 * Compute PBR[v] = hc[v] / sum(hc HN-only).  SG ventures get 0.
 */
export function computePBR(
  hc: HCPerVenture,
  location: Record<VentureCode, 'HN' | 'SG'>,
): ShareByVenture {
  const hnTotal = VENTURES.reduce(
    (s, v) => s + (location[v] === 'HN' ? hc[v] : 0),
    0,
  );
  if (hnTotal <= 0) return { TER: 0, AST: 0, SMI: 0, VIS: 0 };
  const out: ShareByVenture = { TER: 0, AST: 0, SMI: 0, VIS: 0 };
  for (const v of VENTURES) {
    out[v] = location[v] === 'HN' ? hc[v] / hnTotal : 0;
  }
  return out;
}

/**
 * Resolve any driver to its ShareByVenture for a given period.
 * Fallback chain for PBIS/PBCP: file value -> PBC.
 * Returns null only for PNL/TT (which are special-cased upstream).
 */
export function resolveDriver(
  driver: DriverType,
  period: string,
  hc: HCPerVenture | null,
  driverFile: DriverData | null,
): { share: ShareByVenture; usedFallback: boolean } | null {
  if (driver === 'PNL' || driver === 'TT') return null;
  if (!hc) {
    // Degraded mode: no HC -> no allocation possible.
    return null;
  }

  const pbc = computePBC(hc);
  if (driver === 'PBC') return { share: pbc, usedFallback: false };

  if (driver === 'PBR') {
    const loc = driverFile?.location ?? defaultLocation();
    return { share: computePBR(hc, loc), usedFallback: false };
  }

  if (driver === 'PBIS') {
    const v = driverFile?.pbis?.[period];
    if (v) return { share: v, usedFallback: false };
    return { share: pbc, usedFallback: true };
  }

  if (driver === 'PBCP') {
    const v = driverFile?.pbcp?.[period];
    if (v) return { share: v, usedFallback: false };
    return { share: pbc, usedFallback: true };
  }

  return null;
}

function defaultLocation(): Record<VentureCode, 'HN' | 'SG'> {
  // Backwards compat: AST is in SG by default (matches md spec).
  return { TER: 'HN', AST: 'SG', SMI: 'HN', VIS: 'HN' };
}

/**
 * Q/H/Y period derivation: average of underlying monthly ratios.
 * If the source map only has monthly data, this synthesizes Q-H-Y entries.
 *
 * Period code format:
 *   Mxxxx where last 2 digits = month, e.g. M2501 = Jan 2025
 *   Qxxxx where last 1 digit = quarter (1..4)
 *   Hxxxx where last 1 digit = half (1..2)
 *   Yxx
 */
export function deriveAggregatePeriods(
  hcByPeriod: Record<string, HCPerVenture>,
): Record<string, HCPerVenture> {
  const out: Record<string, HCPerVenture> = { ...hcByPeriod };
  const monthsByYear = new Map<string, Record<number, HCPerVenture>>();
  for (const [code, hc] of Object.entries(hcByPeriod)) {
    if (!code.startsWith('M')) continue;
    const yyMM = code.slice(1);
    if (yyMM.length !== 4) continue;
    const yy = yyMM.slice(0, 2);
    const mm = parseInt(yyMM.slice(2), 10);
    if (!Number.isFinite(mm) || mm < 1 || mm > 12) continue;
    if (!monthsByYear.has(yy)) monthsByYear.set(yy, {});
    monthsByYear.get(yy)![mm] = hc;
  }

  for (const [yy, months] of monthsByYear) {
    // Quarters: Q{yy}{1..4}
    for (let q = 1; q <= 4; q++) {
      const ms = [3 * q - 2, 3 * q - 1, 3 * q].map(m => months[m]).filter(Boolean);
      if (ms.length) out[`Q${yy}0${q}`] = avgHC(ms);
    }
    // Halves: H{yy}{1,2}
    for (let h = 1; h <= 2; h++) {
      const ms = (h === 1 ? [1, 2, 3, 4, 5, 6] : [7, 8, 9, 10, 11, 12])
        .map(m => months[m]).filter(Boolean);
      if (ms.length) out[`H${yy}0${h}`] = avgHC(ms);
    }
    // Year: Y{yy}
    const all = Object.values(months);
    if (all.length) out[`Y${yy}`] = avgHC(all);
  }
  return out;
}

function avgHC(items: HCPerVenture[]): HCPerVenture {
  const n = items.length;
  const out: HCPerVenture = { TER: 0, AST: 0, SMI: 0, VIS: 0 };
  for (const hc of items) {
    out.TER += hc.TER; out.AST += hc.AST;
    out.SMI += hc.SMI; out.VIS += hc.VIS;
  }
  out.TER /= n; out.AST /= n;
  out.SMI /= n; out.VIS /= n;
  return out;
}

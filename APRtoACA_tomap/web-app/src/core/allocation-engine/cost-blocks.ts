/**
 * Cost block registry — verified against PD221_Skeleton_PRM.xlsx.
 *
 * Each entry maps a logical cost code (OMC, TESE, COMP, ...) to:
 *   - krParts: exact KR1..KRn levels (used for row matching)
 *   - rowHint: expected row range in skeleton (used for V8 startup check)
 *   - defaultDriver: driver applied if not overridden
 *
 * For matching, a row is "in this block" iff its KR1..KRn match krParts AND
 * KR{n+1} is empty (so we hit the parent-level row, not deeper sub-blocks).
 */

import type { CostBlockSpec } from './types';

export const COST_BLOCKS: Record<string, CostBlockSpec> = {
  // ─── PL2 driver: revenue + marketing ────────────────────────────────
  OMC: {
    code: 'OMC',
    description: 'Online Marketing Cost',
    krParts: ['BAC', 'OPX', 'CAC', 'MAC', 'OMC'],
    rowHint: [703, 1000],
    defaultDriver: 'PBC',
  },
  'CAC-OTH': {
    code: 'CAC-OTH',
    description: 'CAC - Other (sibling of MAC at level 4)',
    krParts: ['BAC', 'OPX', 'CAC', 'OTH'],
    rowHint: [1310, 1346],
    defaultDriver: 'PBC',
  },
  // ─── PL3 driver: tech ───────────────────────────────────────────────
  TESE: {
    code: 'TESE',
    description: 'Tech Service Cost',
    krParts: ['BAC', 'OPX', 'COS', 'OPS', 'TESE'],
    rowHint: [1418, 1466],
    defaultDriver: 'PBC',
  },
  // ─── PL4 driver: profit share ───────────────────────────────────────
  PPS: {
    code: 'PPS',
    description: 'Partner Profit Share',
    krParts: ['BAC', 'OPX', 'COS', 'OPS', 'PPS'],
    rowHint: [1408, 1416],
    defaultDriver: 'PNL',
  },
  // ─── PL5 driver: staff comp ─────────────────────────────────────────
  // KR path is the 2-level aggregate "BAC-OTH" as shown in the real PD221
  // template (rows 1765 CDT0 + 1768-1775 CDT1). matchesPath enforces
  // KR3 empty so deeper sub-blocks aren't included; isCDT1Leaf in
  // cost-reader filters out CDT3-level breakdown rows.
  COMP: {
    code: 'COMP',
    description: 'Staff Compensation (BAC-OTH-OTH-COMP)',
    // 4-level path matches exactly the COMP block. 2-level [BAC,OTH] also
    // matches row 1765 which is the CDT0 *grand-total* across 8 entities
    // (formula =SUM(EC1768:EC1775)) but mislabeled with CDT1='TER' in the
    // skeleton → engine over-counts. With 4-level, matches:
    //   - row 1788 (aggregate, HR2 empty, formula =SAL+INS+PIT)  ← keep
    //   - rows 1798/1846/1856 (HR2=SAL/INS/PIT, leaf SUMIFS)     ← drop via HR2 filter
    krParts: ['BAC', 'OTH', 'OTH', 'COMP'],
    rowHint: [1788, 1795],
    defaultDriver: 'PBC',
    requireHR2Empty: true,
  },
  // ─── PL5: COS-OPS-OTH (sibling of TESE/PPS under BAC-OPX-COS-OPS) ───
  // Per PRM Illustration R56 (COS-Other, EC rows 1483-1485).
  // Uses PBIS like TESE — hard input ratio.
  'COS-OPS-OTH': {
    code: 'COS-OPS-OTH',
    description: 'COS-OPS Other (sibling of TESE/PPS)',
    krParts: ['BAC', 'OPX', 'COS', 'OPS', 'OTH'],
    rowHint: [1478, 1490],
    defaultDriver: 'PBIS',
  },
  // ─── PL6/PL7: AVHR / OTH (KRF-BAC-OPX-CAC-MAC-OTH parent) ───────────
  OTH: {
    code: 'OTH',
    description: 'AVHR / Marketing Other',
    krParts: ['BAC', 'OPX', 'CAC', 'MAC', 'OTH'],
    rowHint: [1349, 1356],
    defaultDriver: 'PBC',
  },
  // ─── GAC family (5 sub-blocks) ──────────────────────────────────────
  RNT: {
    code: 'RNT',
    description: 'Office Rental',
    krParts: ['BAC', 'OPX', 'GAC', 'FAC', 'RNT'],
    rowHint: [1509, 1516],
    defaultDriver: 'PBR',
  },
  BRC: {
    code: 'BRC',
    description: 'Branding',
    krParts: ['BAC', 'OPX', 'GAC', 'MGM', 'BRC'],
    rowHint: [1539, 1546],
    defaultDriver: 'PBC',
  },
  CUL: {
    code: 'CUL',
    description: 'Culture / HR Activity',
    krParts: ['BAC', 'OPX', 'GAC', 'MGM', 'CUL'],
    rowHint: [1549, 1556],
    defaultDriver: 'PBC',
  },
  REC: {
    code: 'REC',
    description: 'Recruitment',
    krParts: ['BAC', 'OPX', 'GAC', 'MGM', 'REC'],
    rowHint: [1559, 1566],
    defaultDriver: 'PBC',
  },
  TRA: {
    code: 'TRA',
    description: 'Travel',
    krParts: ['BAC', 'OPX', 'GAC', 'MGM', 'TRA'],
    rowHint: [1569, 1576],
    defaultDriver: 'PBC',
  },
  // GAC parent-level "Other" aggregate (4-level path; sibling of FAC/MGM
  // under GAC). Rows BAC-OPX-GAC-OTH with KR5 empty.
  'GAC-OTH': {
    code: 'GAC-OTH',
    description: 'GAC - Other (4-level parent aggregate)',
    krParts: ['BAC', 'OPX', 'GAC', 'OTH'],
    rowHint: [1580, 1610],
    defaultDriver: 'PBC',
  },
  // GAC-MGM "Other" sub-block (5-level, sibling of BRC/CUL/REC/TRA).
  // Per PRM Illustration R61 (GAC-Other, EC rows 1588-1590).
  'GAC-MGM-OTH': {
    code: 'GAC-MGM-OTH',
    description: 'GAC - MGM Other (5-level, sibling of BRC/CUL/REC/TRA)',
    krParts: ['BAC', 'OPX', 'GAC', 'MGM', 'OTH'],
    rowHint: [1583, 1595],
    defaultDriver: 'PBC',
  },
  // ─── CPX family (6 sub-blocks; SET sits here, NOT in GAC) ───────────
  'CPX-PAR': {
    code: 'CPX-PAR',
    description: 'CPX - Partnership Development',
    krParts: ['BAC', 'CPX', 'CPX', 'PAR'],
    rowHint: [1641, 1648],
    defaultDriver: 'PBC',
  },
  'CPX-INF-OTH': {
    code: 'CPX-INF-OTH',
    description: 'CPX - Infrastructure Other',
    krParts: ['BAC', 'CPX', 'CPX', 'INF', 'OTH'],
    rowHint: [1661, 1668],
    defaultDriver: 'PBC',
  },
  'CPX-INF-SET': {
    code: 'CPX-INF-SET',
    description: 'CPX - Office Setup Fee',
    krParts: ['BAC', 'CPX', 'CPX', 'INF', 'SET'],
    rowHint: [1671, 1678],
    defaultDriver: 'PBC',
  },
  'CPX-BIZ': {
    code: 'CPX-BIZ',
    description: 'CPX - Biz Development',
    krParts: ['BAC', 'CPX', 'CPX', 'BIZ'],
    rowHint: [1681, 1688],
    defaultDriver: 'PBC',
  },
  'CPX-DEV': {
    code: 'CPX-DEV',
    description: 'CPX - Development (Build Apps)',
    krParts: ['BAC', 'CPX', 'CPX', 'DEV'],
    rowHint: [1691, 1698],
    defaultDriver: 'PBC',
  },
  'CPX-OTH': {
    code: 'CPX-OTH',
    description: 'CPX - Other',
    krParts: ['BAC', 'CPX', 'CPX', 'OTH'],
    rowHint: [1701, 1708],
    defaultDriver: 'PBC',
  },
};

/** Codes grouped for waterfall composition. */
export const GAC_MEMBERS = ['RNT', 'BRC', 'CUL', 'REC', 'TRA', 'GAC-OTH', 'GAC-MGM-OTH'] as const;

export const CPX_MEMBERS = [
  'CPX-PAR',
  'CPX-INF-OTH',
  'CPX-INF-SET',
  'CPX-BIZ',
  'CPX-DEV',
  'CPX-OTH',
] as const;

/** Special: GI block is read venture-direct only (no HQ pool).
 *  In PD221 skeleton GI lives at KR1=GI only (KR2 empty) — different from
 *  the APR4120-GI-PLA file which uses the full KRF-GI-GI-GI path. */
export const GI_KR_PARTS = ['GI'];

/** Venture name (in Driver_Allocation.xlsx) -> CDT1 code. */
export const NAME_TO_VENTURE: Record<string, 'TER' | 'AST' | 'SMI' | 'VIS'> = {
  TERASOFTS: 'TER',
  ASTRONEX: 'AST',
  SUPERMINDS: 'SMI',
  VISIONLAB: 'VIS',
};

export function normalizeVentureName(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase();
}

/**
 * Type definitions for the Cost Allocation Engine.
 * See ../../allocation_engine_v2.md for spec details.
 */

export type VentureCode = 'TER' | 'AST' | 'SMI' | 'VIS';
export const VENTURES: VentureCode[] = ['TER', 'AST', 'SMI', 'VIS'];

export const HQ_CODES = ['SAP', 'HQ1', 'HQ2', 'MGM'] as const;
export type HQCode = typeof HQ_CODES[number];

export type Location = 'HN' | 'SG';

export type DriverType = 'PBC' | 'PBR' | 'PBIS' | 'PBCP' | 'PNL' | 'TT';

/** Headcount per venture */
export type HCPerVenture = Record<VentureCode, number>;

/** Per-period share for a driver */
export type ShareByVenture = Record<VentureCode, number>;

/** Driver inputs read from Driver_Allocation.xlsx */
export interface DriverData {
  /** HC values per venture per period code (e.g. "M2501") */
  hc: Record<string, HCPerVenture>;
  /** Pre-computed PBIS shares per period (may be empty for some periods) */
  pbis: Record<string, ShareByVenture>;
  /** Pre-computed PBCP shares per period (may be empty for some periods) */
  pbcp: Record<string, ShareByVenture>;
  /** Location lookup: venture -> HN/SG */
  location: Record<VentureCode, Location>;
}

/** Cost block specification (registry entry) */
export interface CostBlockSpec {
  code: string;          // 'OMC', 'TESE', 'CPX-PAR', etc.
  description: string;
  krParts: string[];     // Exact KR1..KRn match (empty KR{n+1} required)
  rowHint: [number, number];  // Excel row range for sanity check (1-indexed)
  defaultDriver: DriverType;
  /** Require HR2 column empty. Set for blocks like COMP whose data is
   *  further broken down by HR2 (SAL/INS/PIT) in adjacent rows — the
   *  aggregate row has HR2 empty, sub-cats have HR2 filled, summing both
   *  would double-count. */
  requireHR2Empty?: boolean;
}

/** Result of reading a cost block at a specific period */
export interface CostBlockReading {
  direct: HCPerVenture;  // CDT1 = TER/AST/SMI/VIS
  hq: number;            // CDT1 = SAP/HQ1/HQ2/MGM (summed)
}

/** PL waterfall result for a single period */
export interface VentureWaterfall {
  period: string;
  GI: HCPerVenture;
  PL2: HCPerVenture;
  PL3: HCPerVenture;
  PL4: HCPerVenture;
  PL5: HCPerVenture;
  PL6: HCPerVenture;
  PL7: HCPerVenture;
}

/** One step in the audit trace (each cost block applied at one PL level). */
export interface WaterfallStep {
  /** Which PL level this step contributes to. Sub-steps use 'PL{n}-*' tags. */
  level: 'PL2' | 'PL3' | 'PL4' |
         'PL5-COMP' | 'PL5-COS_OPS_OTH' | 'PL5' |
         'PL6-DIRECT' | 'PL6-OMC_HQ' | 'PL6' |
         'PL7-AVHR_HQ' | 'PL7-RNT_HQ' | 'PL7-GAC_other_HQ' | 'PL7-CPX_HQ' | 'PL7';
  costBlock: string;
  driver: DriverType | 'composite';
  direct: HCPerVenture;
  hqPool: number;
  share: ShareByVenture | null;
  hqAllocated: HCPerVenture;
  /** True for PNL/TT drivers where HQ pool is intentionally NOT redistributed. */
  hqDropped: boolean;
  note: string;
}

/** Full audit trace for a single period. */
export interface VentureWaterfallTrace {
  period: string;
  GI: HCPerVenture;
  drivers: {
    HC: HCPerVenture | null;
    PBC: ShareByVenture | null;
    PBR: ShareByVenture | null;
    PBIS: ShareByVenture | null;
    PBCP: ShareByVenture | null;
  };
  steps: WaterfallStep[];
  finalPL: Record<'PL2' | 'PL3' | 'PL4' | 'PL5' | 'PL6' | 'PL7', HCPerVenture>;
}

export type PLLevel = 'PL2' | 'PL3' | 'PL4' | 'PL5' | 'PL6' | 'PL7';
export const PL_LEVELS: PLLevel[] = ['PL2', 'PL3', 'PL4', 'PL5', 'PL6', 'PL7'];

/** HC source provenance */
export type HCSource = 'driver_file' | 'ppr_noem_fallback' | 'no_data';

/** Validation issue */
export interface AllocationIssue {
  rule: string;          // 'V1' .. 'V8'
  severity: 'CRITICAL' | 'ERROR' | 'WARNING';
  message: string;
  period?: string;
}

export interface AllocationValidationReport {
  passed: boolean;
  issues: AllocationIssue[];
  totalsByLevel: Record<PLLevel, Record<VentureCode, number>>;
}

export interface AllocationOptions {
  /** Periods to compute. Defaults to all detected periods. */
  periodsFilter?: string[];
}

export interface AllocationResult {
  /** 24 rows ready to append at PD221 row 23414+ */
  rows: AllocationOutputRow[];
  validation: AllocationValidationReport;
  meta: {
    hcSource: HCSource;
    periodsComputed: number;
    degradedPeriods: string[];  // periods where HC missing -> PL7=PL6
  };
  /** Per-period audit traces (only present when engine was asked to build them). */
  traces?: VentureWaterfallTrace[];
}

/** A single output row matching PD221's 287-col schema */
export type AllocationOutputRow = (string | number | null)[];

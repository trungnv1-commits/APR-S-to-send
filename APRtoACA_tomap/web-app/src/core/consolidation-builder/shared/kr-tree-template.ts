/**
 * 62-row KR Template Tree shared by CFA1, CFA2, PLA1, PLA2.
 * Transcribed from Section 7.1.2 of ArchitecturePack.APRtoACA.md
 *
 * nodeType determines which source APR file and formula to use:
 * - SINGLE_REF: value = value at refOffset
 * - CHILD_SUM: value = sum of values at childOffsets
 * - SUM_RANGE: value = SUM(values from sumRange[0] to sumRange[1])
 * - GI: leaf -> GI-CFA or GI-PLA source
 * - OMC: leaf -> OMC-CFA or OMC-PLA source
 * - NHR: leaf -> NHR-CFA or NHR-PLA source
 * - HR: leaf -> HR-CFA or HR-PLA source
 */

export type KRNodeType =
  | 'SINGLE_REF' | 'CHILD_SUM' | 'SUM_RANGE'
  | 'GI' | 'OMC' | 'NHR' | 'HR';

export interface KRTreeNode {
  offset: number;
  bd: string;           // KRCodeFull
  bePrefix: string;     // BE prefix before {LE} placeholder: '' or 'NHRC-' or 'HRC-' etc.
  krName: string;
  nodeType: KRNodeType;
  refOffset?: number;
  childOffsets?: number[];
  sumRange?: [number, number];
  /** For HR leaves: the specific BE suffix (SAL, BON-GI, etc.) */
  hrBeSuffix?: string;
  /** Number of criteria for leaf formulas */
  leafCriteria?: number;
}

export const KR_TREE_62: KRTreeNode[] = [
  // [+0] KRF-GI -> Gross Inflow
  { offset: 0, bd: 'KRF-GI', bePrefix: '', krName: 'Gross Inflow (Revenue, Cash Inflow from Ops)', nodeType: 'SINGLE_REF', refOffset: 1 },
  // [+1] KRF-GI-GI
  { offset: 1, bd: 'KRF-GI-GI', bePrefix: '', krName: 'Gross Inflow (Revenue, Cash Inflow from Ops)', nodeType: 'SINGLE_REF', refOffset: 2 },
  // [+2] KRF-GI-GI-GI -- GI LEAF
  { offset: 2, bd: 'KRF-GI-GI-GI', bePrefix: '', krName: 'Gross Inflow (Revenue, Cash Inflow from Ops)', nodeType: 'GI', leafCriteria: 1 },
  // [+3] KRF-BAC -> Business Activities Cost
  { offset: 3, bd: 'KRF-BAC', bePrefix: '', krName: 'Business Activities Cost', nodeType: 'CHILD_SUM', childOffsets: [4, 32, 41, 46] },
  // [+4] KRF-BAC-OPX -> Operation Expense
  { offset: 4, bd: 'KRF-BAC-OPX', bePrefix: 'NHRC-', krName: 'Operation Expense', nodeType: 'CHILD_SUM', childOffsets: [5, 10, 20] },
  // [+5] KRF-BAC-OPX-CAC -> Customer Acq Cost
  { offset: 5, bd: 'KRF-BAC-OPX-CAC', bePrefix: 'NHRC-', krName: 'Customer Acq Cost', nodeType: 'CHILD_SUM', childOffsets: [6, 9] },
  // [+6] KRF-BAC-OPX-CAC-MAC -> Marketing Cost
  { offset: 6, bd: 'KRF-BAC-OPX-CAC-MAC', bePrefix: 'NHRC-', krName: 'Marketing Cost', nodeType: 'SUM_RANGE', sumRange: [7, 8] },
  // [+7] KRF-BAC-OPX-CAC-MAC-OMC -- OMC LEAF
  { offset: 7, bd: 'KRF-BAC-OPX-CAC-MAC-OMC', bePrefix: 'NHRC-', krName: 'CAC - MAC - Online Marketing Cost', nodeType: 'OMC', leafCriteria: 1 },
  // [+8] KRF-BAC-OPX-CAC-MAC-OTH -- NHR LEAF
  { offset: 8, bd: 'KRF-BAC-OPX-CAC-MAC-OTH', bePrefix: 'NHRC-', krName: 'CAC - MAC - Other', nodeType: 'NHR', leafCriteria: 2 },
  // [+9] KRF-BAC-OPX-CAC-OTH -- NHR LEAF
  { offset: 9, bd: 'KRF-BAC-OPX-CAC-OTH', bePrefix: 'NHRC-', krName: 'CAC - Other', nodeType: 'NHR', leafCriteria: 2 },
  // [+10] KRF-BAC-OPX-COS
  { offset: 10, bd: 'KRF-BAC-OPX-COS', bePrefix: 'NHRC-', krName: 'Cost of Service', nodeType: 'SINGLE_REF', refOffset: 11 },
  // [+11] KRF-BAC-OPX-COS-OPS
  { offset: 11, bd: 'KRF-BAC-OPX-COS-OPS', bePrefix: 'NHRC-', krName: 'COS-Operations', nodeType: 'CHILD_SUM', childOffsets: [12, 13, 18, 19] },
  // [+12] KRF-BAC-OPX-COS-OPS-PPS -- NHR LEAF
  { offset: 12, bd: 'KRF-BAC-OPX-COS-OPS-PPS', bePrefix: 'NHRC-', krName: 'COS. - OPS - Partner Profit Share (of PL2)', nodeType: 'NHR', leafCriteria: 2 },
  // [+13] KRF-BAC-OPX-COS-OPS-TESE
  { offset: 13, bd: 'KRF-BAC-OPX-COS-OPS-TESE', bePrefix: 'NHRC-', krName: 'Tech Service Cost', nodeType: 'SUM_RANGE', sumRange: [14, 17] },
  // [+14] to [+17] TESE sub-items -- NHR LEAF
  { offset: 14, bd: 'KRF-BAC-OPX-COS-OPS-TESE-API', bePrefix: 'NHRC-', krName: 'COS - OPS - TESE. - API', nodeType: 'NHR', leafCriteria: 2 },
  { offset: 15, bd: 'KRF-BAC-OPX-COS-OPS-TESE-SERV', bePrefix: 'NHRC-', krName: 'COS - OPS - TESE. - Server Cost', nodeType: 'NHR', leafCriteria: 2 },
  { offset: 16, bd: 'KRF-BAC-OPX-COS-OPS-TESE-LIC', bePrefix: 'NHRC-', krName: 'COS. - OPS - TESE. - License Cost', nodeType: 'NHR', leafCriteria: 2 },
  { offset: 17, bd: 'KRF-BAC-OPX-COS-OPS-TESE-OTH', bePrefix: 'NHRC-', krName: 'COS - OPS - TESE. - Other', nodeType: 'NHR', leafCriteria: 2 },
  // [+18] DEV(Maintain) -- NHR LEAF
  { offset: 18, bd: 'KRF-BAC-OPX-COS-OPS-DEV', bePrefix: 'NHRC-', krName: 'COS - OPS - Development (Maintain)', nodeType: 'NHR', leafCriteria: 2 },
  // [+19] COS-OPS-Other -- NHR LEAF
  { offset: 19, bd: 'KRF-BAC-OPX-COS-OPS-OTH', bePrefix: 'NHRC-', krName: 'COS. - OPS - Other', nodeType: 'NHR', leafCriteria: 2 },
  // [+20] KRF-BAC-OPX-GAC -> General Admin
  { offset: 20, bd: 'KRF-BAC-OPX-GAC', bePrefix: 'NHRC-', krName: 'General Admin', nodeType: 'CHILD_SUM', childOffsets: [21, 24, 30, 31] },
  // [+21] Facilities
  { offset: 21, bd: 'KRF-BAC-OPX-GAC-FAC', bePrefix: 'NHRC-', krName: 'Facilities', nodeType: 'SUM_RANGE', sumRange: [22, 23] },
  // [+22] Office Rental -- NHR LEAF
  { offset: 22, bd: 'KRF-BAC-OPX-GAC-FAC-RNT', bePrefix: 'NHRC-', krName: 'GAC - FAC - Office Rental Cost', nodeType: 'NHR', leafCriteria: 2 },
  // [+23] GAC-FAC-Other -- NHR LEAF
  { offset: 23, bd: 'KRF-BAC-OPX-GAC-FAC-OTH', bePrefix: 'NHRC-', krName: 'GAC - FAC - Other', nodeType: 'NHR', leafCriteria: 2 },
  // [+24] Management
  { offset: 24, bd: 'KRF-BAC-OPX-GAC-MGM', bePrefix: 'NHRC-', krName: 'Management', nodeType: 'SUM_RANGE', sumRange: [25, 29] },
  // [+25] to [+29] MGM sub-items -- NHR LEAF
  { offset: 25, bd: 'KRF-BAC-OPX-GAC-MGM-BRC', bePrefix: 'NHRC-', krName: 'GAC - MGM - Branding Cost', nodeType: 'NHR', leafCriteria: 2 },
  { offset: 26, bd: 'KRF-BAC-OPX-GAC-MGM-CUL', bePrefix: 'NHRC-', krName: 'GAC - MGM - Talent & Culture Development Cost', nodeType: 'NHR', leafCriteria: 2 },
  { offset: 27, bd: 'KRF-BAC-OPX-GAC-MGM-REC', bePrefix: 'NHRC-', krName: 'GAC - MGM - Recruitment Cost', nodeType: 'NHR', leafCriteria: 2 },
  { offset: 28, bd: 'KRF-BAC-OPX-GAC-MGM-TRA', bePrefix: 'NHRC-', krName: 'GAC - MGM - Travel Cost', nodeType: 'NHR', leafCriteria: 2 },
  { offset: 29, bd: 'KRF-BAC-OPX-GAC-MGM-OTH', bePrefix: 'NHRC-', krName: 'GAC - MGM - Other', nodeType: 'NHR', leafCriteria: 2 },
  // [+30] Dev(In-House) -- NHR LEAF
  { offset: 30, bd: 'KRF-BAC-OPX-GAC-DEV', bePrefix: 'NHRC-', krName: 'GAC - Development (In-House Apps)', nodeType: 'NHR', leafCriteria: 2 },
  // [+31] GAC-Other -- NHR LEAF
  { offset: 31, bd: 'KRF-BAC-OPX-GAC-OTH', bePrefix: 'NHRC-', krName: 'GAC - Other', nodeType: 'NHR', leafCriteria: 2 },
  // [+32] KRF-BAC-CPX -> Capex+Depreciation
  { offset: 32, bd: 'KRF-BAC-CPX', bePrefix: 'NHRC-', krName: 'Capex+Depreciation', nodeType: 'CHILD_SUM', childOffsets: [33, 40] },
  // [+33] Capex
  { offset: 33, bd: 'KRF-BAC-CPX-CPX', bePrefix: 'NHRC-', krName: 'Capex', nodeType: 'CHILD_SUM', childOffsets: [34, 35, 38, 39] },
  // [+34] Partnership Dev -- NHR LEAF
  { offset: 34, bd: 'KRF-BAC-CPX-CPX-PAR', bePrefix: 'NHRC-', krName: 'CPX - Partnership Development', nodeType: 'NHR', leafCriteria: 2 },
  // [+35] Infrastructure
  { offset: 35, bd: 'KRF-BAC-CPX-CPX-INF', bePrefix: 'NHRC-', krName: 'Infrastructure', nodeType: 'CHILD_SUM', childOffsets: [36, 37] },
  // [+36] Office Setup -- NHR LEAF
  { offset: 36, bd: 'KRF-BAC-CPX-CPX-INF-SET', bePrefix: 'NHRC-', krName: 'CPX - INF - Office Setup Fee', nodeType: 'NHR', leafCriteria: 2 },
  // [+37] Infra Other -- NHR LEAF
  { offset: 37, bd: 'KRF-BAC-CPX-CPX-INF-OTH', bePrefix: 'NHRC-', krName: 'CPX - INF - Other', nodeType: 'NHR', leafCriteria: 2 },
  // [+38] Biz Dev -- NHR LEAF
  { offset: 38, bd: 'KRF-BAC-CPX-CPX-BIZ', bePrefix: 'NHRC-', krName: 'CPX - Biz Development', nodeType: 'NHR', leafCriteria: 2 },
  // [+39] Dev(Build) -- NHR LEAF
  { offset: 39, bd: 'KRF-BAC-CPX-CPX-DEV', bePrefix: 'NHRC-', krName: 'CPX - Development (Build)', nodeType: 'NHR', leafCriteria: 2 },
  // [+40] CPX-Other -- NHR LEAF
  { offset: 40, bd: 'KRF-BAC-CPX-OTH', bePrefix: 'NHRC-', krName: 'CPX - Other', nodeType: 'NHR', leafCriteria: 2 },
  // [+41] Interest+Tax
  { offset: 41, bd: 'KRF-BAC-ITX', bePrefix: 'NHRC-', krName: 'Interest+Tax', nodeType: 'CHILD_SUM', childOffsets: [42, 45] },
  // [+42] Interest+Tax
  { offset: 42, bd: 'KRF-BAC-ITX-ITX', bePrefix: 'NHRC-', krName: 'Interest+Tax', nodeType: 'CHILD_SUM', childOffsets: [43, 44] },
  // [+43] Interest -- NHR LEAF
  { offset: 43, bd: 'KRF-BAC-ITX-ITX-INT', bePrefix: 'NHRC-', krName: 'Interest', nodeType: 'NHR', leafCriteria: 2 },
  // [+44] Tax(CIT) -- NHR LEAF
  { offset: 44, bd: 'KRF-BAC-ITX-ITX-TAX', bePrefix: 'NHRC-', krName: 'BAC - ITX - Tax Expense (CIT)', nodeType: 'NHR', leafCriteria: 2 },
  // [+45] ITX-Other -- NHR LEAF
  { offset: 45, bd: 'KRF-BAC-ITX-OTH', bePrefix: 'NHRC-', krName: 'ITX-Other', nodeType: 'NHR', leafCriteria: 2 },
  // [+46] BAC-Other
  { offset: 46, bd: 'KRF-BAC-OTH', bePrefix: '', krName: 'BAC-Other', nodeType: 'SINGLE_REF', refOffset: 47 },
  // [+47] BAC-Other-Other
  { offset: 47, bd: 'KRF-BAC-OTH-OTH', bePrefix: '', krName: 'BAC-Other', nodeType: 'CHILD_SUM', childOffsets: [48, 49] },
  // [+48] Other(Non-HR) -- NHR LEAF
  { offset: 48, bd: 'KRF-BAC-OTH-OTH', bePrefix: 'NHRC-', krName: 'Other(Non-HR)', nodeType: 'NHR', leafCriteria: 2 },
  // [+49] Other(HR)
  { offset: 49, bd: 'KRF-BAC-OTH-OTH', bePrefix: 'HRC-', krName: 'Other(HR)', nodeType: 'SINGLE_REF', refOffset: 50 },
  // [+50] Compensation.
  // Excel formula: COMP = SAL + INS + PIT (offsets 51, 59, 60). BON (offset 52)
  // is computed separately for display breakdown but NOT summed into COMP.
  { offset: 50, bd: 'KRF-BAC-OTH-OTH-COMP', bePrefix: 'HRC-', krName: 'BAC - Other - Compensation', nodeType: 'CHILD_SUM', childOffsets: [51, 59, 60] },
  // [+51] Salary -- HR LEAF
  { offset: 51, bd: 'KRF-BAC-OTH-OTH-COMP', bePrefix: 'HRC-', krName: 'Salary', nodeType: 'HR', hrBeSuffix: 'SAL' },
  // [+52] Bonus(total)
  { offset: 52, bd: 'KRF-BAC-OTH-OTH-COMP', bePrefix: 'HRC-', krName: 'Bonus(total)', nodeType: 'SUM_RANGE', sumRange: [53, 58] },
  // [+53] to [+58] Bonus sub-items -- HR LEAF
  { offset: 53, bd: 'KRF-BAC-OTH-OTH-COMP', bePrefix: 'HRC-', krName: 'Bonus-GI', nodeType: 'HR', hrBeSuffix: 'BON-GI' },
  { offset: 54, bd: 'KRF-BAC-OTH-OTH-COMP', bePrefix: 'HRC-', krName: 'Bonus-PL2', nodeType: 'HR', hrBeSuffix: 'BON-PL2' },
  { offset: 55, bd: 'KRF-BAC-OTH-OTH-COMP', bePrefix: 'HRC-', krName: 'Bonus-PL3', nodeType: 'HR', hrBeSuffix: 'BON-PL3' },
  { offset: 56, bd: 'KRF-BAC-OTH-OTH-COMP', bePrefix: 'HRC-', krName: 'Bonus-PL7', nodeType: 'HR', hrBeSuffix: 'BON-PL7' },
  { offset: 57, bd: 'KRF-BAC-OTH-OTH-COMP', bePrefix: 'HRC-', krName: 'Bonus-SAL', nodeType: 'HR', hrBeSuffix: 'BON-SAL' },
  { offset: 58, bd: 'KRF-BAC-OTH-OTH-COMP', bePrefix: 'HRC-', krName: 'Bonus-NOEM', nodeType: 'HR', hrBeSuffix: 'BON-NOEM' },
  // [+59] Insurance -- HR LEAF
  { offset: 59, bd: 'KRF-BAC-OTH-OTH-COMP', bePrefix: 'HRC-', krName: 'Insurance', nodeType: 'HR', hrBeSuffix: 'INS' },
  // [+60] PIT -- HR LEAF
  { offset: 60, bd: 'KRF-BAC-OTH-OTH-COMP', bePrefix: 'HRC-', krName: 'PIT', nodeType: 'HR', hrBeSuffix: 'PIT' },
  // [+61] Other-Other-Other -- NHR LEAF
  { offset: 61, bd: 'KRF-BAC-OTH-OTH-OTH', bePrefix: 'NHRC-', krName: 'BAC - Other - Other', nodeType: 'NHR', leafCriteria: 2 },
];

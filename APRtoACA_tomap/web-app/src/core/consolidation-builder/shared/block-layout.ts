import type { BlockDef } from '../../../types/consolidation';
import { LE_ORDER, LE1_MAP, CDT_ORDER } from '../../../types/config';

/**
 * CFA1-ToLE / PLA1-ToLE: 16 blocks x 62 rows
 * Block 1 = TOTAL, Blocks 2-16 = 15 LE entities
 */
export function getToLEBlocks(): BlockDef[] {
  const blocks: BlockDef[] = [];
  // Block 1: TOTAL
  blocks.push({
    blockIndex: 0,
    startDataRow: 0,  // row 8 in Excel = index 0 in data[]
    rowCount: 62,
    le1: '',
    le2: '',
    cdt1: '',
    isTotal: true,
  });
  // Blocks 2-16: 15 LE entities
  for (let i = 0; i < LE_ORDER.length; i++) {
    blocks.push({
      blockIndex: i + 1,
      startDataRow: (i + 1) * 62,
      rowCount: 62,
      le1: LE1_MAP[LE_ORDER[i]] || '',
      le2: LE_ORDER[i],
      cdt1: '',
      isTotal: false,
    });
  }
  return blocks;
}

/**
 * CFA2-ToCDT / PLA2-ToCDT: 128 blocks (8 CDT x 16 LE) x 62 rows
 */
export function getToCDTBlocks(): BlockDef[] {
  const blocks: BlockDef[] = [];
  for (let cdtIdx = 0; cdtIdx < CDT_ORDER.length; cdtIdx++) {
    // CDT-Total block
    blocks.push({
      blockIndex: cdtIdx * 16,
      startDataRow: cdtIdx * 16 * 62,
      rowCount: 62,
      le1: '',
      le2: '',
      cdt1: CDT_ORDER[cdtIdx],
      isTotal: true,
    });
    // 15 LE sub-blocks within this CDT
    for (let leIdx = 0; leIdx < LE_ORDER.length; leIdx++) {
      blocks.push({
        blockIndex: cdtIdx * 16 + leIdx + 1,
        startDataRow: (cdtIdx * 16 + leIdx + 1) * 62,
        rowCount: 62,
        le1: LE1_MAP[LE_ORDER[leIdx]] || '',
        le2: LE_ORDER[leIdx],
        cdt1: CDT_ORDER[cdtIdx],
        isTotal: false,
      });
    }
  }
  return blocks;
}

/**
 * CFA3-ToKRF: 1 main block (62 rows) + 9 sub-blocks (62 rows each)
 */
export interface CFA3BlockDef {
  blockIndex: number;
  startDataRow: number;
  rowCount: number;
  bdCode: string;
  isMain: boolean;
}

export const CFA3_SUB_BLOCKS: { bd: string; name: string }[] = [
  { bd: 'KRF-BAC-OPX-CAC-MAC-OMC', name: 'Online Marketing Cost' },
  { bd: 'KRF-BAC-OPX-COS-OPS-PPS', name: 'Partner Profit Share' },
  { bd: 'KRF-BAC-OPX-COS-OPS-TESE-OTH', name: 'TESE Other' },
  { bd: 'KRF-BAC-OPX-GAC-FAC', name: 'Facilities' },
  { bd: 'KRF-BAC-OPX-GAC-MGM-CUL', name: 'Talent and Culture' },
  { bd: 'KRF-BAC-OPX-GAC-OTH', name: 'GAC Other' },
  { bd: 'KRF-BAC-CPX-CPX-INF-SET', name: 'Office Setup Fee' },
  { bd: 'KRF-BAC-CPX-OTH', name: 'CPX Other + ITX' },
  { bd: 'KRF-BAC-ITX-OTH', name: 'Tax + BAC Other' },
];

export function getCFA3Blocks(): CFA3BlockDef[] {
  const blocks: CFA3BlockDef[] = [];
  // Main block: rows 8-69 (62 rows)
  blocks.push({ blockIndex: 0, startDataRow: 0, rowCount: 62, bdCode: '', isMain: true });
  // 9 sub-blocks: each 62 rows (except last which is 56)
  for (let i = 0; i < CFA3_SUB_BLOCKS.length; i++) {
    const rowCount = i === CFA3_SUB_BLOCKS.length - 1 ? 56 : 62;
    blocks.push({
      blockIndex: i + 1,
      startDataRow: (i + 1) * 62,
      rowCount,
      bdCode: CFA3_SUB_BLOCKS[i].bd,
      isMain: false,
    });
  }
  return blocks;
}

/**
 * PLA3-ToKRF: 1 main block (55 rows) + 43 sub-blocks x 13 rows
 */
export interface PLA3BlockDef {
  blockIndex: number;
  startDataRow: number;
  rowCount: number;
  isMain: boolean;
}

export function getPLA3Blocks(): PLA3BlockDef[] {
  const blocks: PLA3BlockDef[] = [];
  // Main block: rows 8-62 (55 rows)
  blocks.push({ blockIndex: 0, startDataRow: 0, rowCount: 55, isMain: true });
  // 43 sub-blocks: each 13 rows, starting at row 63 (dataRow 55)
  for (let i = 0; i < 43; i++) {
    blocks.push({
      blockIndex: i + 1,
      startDataRow: 55 + i * 13,
      rowCount: 13,
      isMain: false,
    });
  }
  return blocks;
}

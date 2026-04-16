/**
 * PLA1-ToLE: 999 rows x 283 cols. 16 blocks x 62 rows. SUMPRODUCT+TRIM.
 * Sources: APR4120-GI-PLA, APR4120-OMC-PLA, APR4120-NHR-PLA
 * HR: Parent SUM only (no leaf-level SUMPRODUCT)
 */
import type { APRFileMap } from '../../types/apr';
import { APR_COL, getPeriodCol } from '../../types/apr';
import type { ConsolidationSheet, OutputRow } from '../../types/consolidation';
import { KR_TREE_62 } from './shared/kr-tree-template';
import { getToLEBlocks } from './shared/block-layout';
import { precomputeMask, combineMasks, sumWithMask } from '../formula-engine';
import {
  TOLE_TOTAL_COLS, PERIOD_COL_COUNT, createEmptyRow,
  fillRowMetadata, computeSingleRef, computeChildSum, computeSumRange, computeCrossBlockSum
} from './shared/formula-utils';

export function buildPLA1ToLE(
  aprFiles: APRFileMap,
  header: OutputRow[],
  onProgress?: (block: number, total: number) => void
): ConsolidationSheet {
  const giPLA = aprFiles.get('APR4120-GI-PLA')!;
  const omcPLA = aprFiles.get('APR4120-OMC-PLA')!;
  const nhrPLA = aprFiles.get('APR4120-NHR-PLA')!;
  const hrPLA = aprFiles.get('APR4110-HR-PLA');  // Optional: HR-PLA for HR leaves

  const blocks = getToLEBlocks();
  const totalDataRows = 16 * 62;
  const allData: OutputRow[] = new Array(totalDataRows);

  // Build blocks 2-16 (LE-specific) first
  for (let b = 1; b < blocks.length; b++) {
    const block = blocks[b];
    const le2 = block.le2;
    const le1 = block.le1;

    // Pre-compute masks with TRIM
    const giMaskBDCache: Map<string, Uint8Array> = new Map();
    const giMaskAY = precomputeMask(giPLA.colAY, le2, true);
    const omcMaskAY = precomputeMask(omcPLA.colAY, le2, true);
    const nhrMaskBDCache: Map<string, Uint8Array> = new Map();
    const nhrMaskAY = precomputeMask(nhrPLA.colAY, le2, true);

    const blockRows: OutputRow[] = new Array(62);

    for (const node of KR_TREE_62) {
      const row = createEmptyRow(TOLE_TOTAL_COLS);
      fillRowMetadata(row, node, le1, le2);

      if (node.nodeType === 'GI') {
        // GI-PLA: 2 crit BD+AY, TRIM
        let bdMask = giMaskBDCache.get(node.bd);
        if (!bdMask) {
          bdMask = precomputeMask(giPLA.colBD, node.bd, true);
          giMaskBDCache.set(node.bd, bdMask);
        }
        const mask = combineMasks(bdMask, giMaskAY);
        for (let p = 0; p < PERIOD_COL_COUNT; p++) {
          const values = getPeriodCol(giPLA.data, APR_COL.PERIOD_START + p);
          row[APR_COL.PERIOD_START + p] = sumWithMask(values, mask);
        }
      } else if (node.nodeType === 'OMC') {
        // OMC-PLA: 2 crit BD+AY, TRIM, no IF wrapper
        const omcMaskBD = precomputeMask(omcPLA.colBD, node.bd, true);
        const mask = combineMasks(omcMaskBD, omcMaskAY);
        for (let p = 0; p < PERIOD_COL_COUNT; p++) {
          const values = getPeriodCol(omcPLA.data, APR_COL.PERIOD_START + p);
          row[APR_COL.PERIOD_START + p] = sumWithMask(values, mask);
        }
      } else if (node.nodeType === 'NHR') {
        // NHR-PLA: 2 crit BD+AY, TRIM, NO col shift
        let bdMask = nhrMaskBDCache.get(node.bd);
        if (!bdMask) {
          bdMask = precomputeMask(nhrPLA.colBD, node.bd, true);
          nhrMaskBDCache.set(node.bd, bdMask);
        }
        const mask = combineMasks(bdMask, nhrMaskAY);
        for (let p = 0; p < PERIOD_COL_COUNT; p++) {
          const values = getPeriodCol(nhrPLA.data, APR_COL.PERIOD_START + p);
          row[APR_COL.PERIOD_START + p] = sumWithMask(values, mask);
        }
      } else if (node.nodeType === 'HR' && hrPLA && hrPLA.colJW) {
        // HR-PLA (4110): SUMPRODUCT with JW key (HR1+HR2+HR3+LE2)
        // Source HAS HR2=SAL/BON/INS/PIT and LE2
        const hrBeSuffix = node.hrBeSuffix || '';
        const hrPrefix = node.bePrefix.replace(/-$/, '');
        const jwKey = [hrPrefix, hrBeSuffix, le2].filter(p => p && p.trim()).join('-');
        const jwMask = precomputeMask(hrPLA.colJW, jwKey, true);
        for (let p = 0; p < PERIOD_COL_COUNT; p++) {
          const values = getPeriodCol(hrPLA.data, APR_COL.PERIOD_START + p);
          row[APR_COL.PERIOD_START + p] = sumWithMask(values, jwMask);
        }
      }

      blockRows[node.offset] = row;
    }

    // Pass 2: Aggregation (bottom-up)
    for (let i = KR_TREE_62.length - 1; i >= 0; i--) {
      const node = KR_TREE_62[i];
      const row = blockRows[node.offset];
      if (node.nodeType === 'SINGLE_REF' && node.refOffset !== undefined) {
        computeSingleRef(row, blockRows[node.refOffset]);
      } else if (node.nodeType === 'CHILD_SUM' && node.childOffsets) {
        computeChildSum(row, node.childOffsets.map(o => blockRows[o]));
      } else if (node.nodeType === 'SUM_RANGE' && node.sumRange) {
        const [start, end] = node.sumRange;
        const rangeRows = [];
        for (let r = start; r <= end; r++) rangeRows.push(blockRows[r]);
        computeSumRange(row, rangeRows);
      }
    }

    for (let r = 0; r < 62; r++) {
      allData[block.startDataRow + r] = blockRows[r];
    }

    onProgress?.(b, 16);
  }

  // Block 1 TOTAL: GI/OMC direct SUMPRODUCT, NHR cross-block SUM
  const totalBlock = blocks[0];
  const totalRows: OutputRow[] = new Array(62);

  for (const node of KR_TREE_62) {
    const row = createEmptyRow(TOLE_TOTAL_COLS);
    fillRowMetadata(row, node, '', '');

    if (node.nodeType === 'GI') {
      // GI TOTAL: SUMPRODUCT direct (AY empty matches via TRIM comparison)
      const bdMask = precomputeMask(giPLA.colBD, node.bd, true);
      const ayMask = precomputeMask(giPLA.colAY, '', true);
      const mask = combineMasks(bdMask, ayMask);
      for (let p = 0; p < PERIOD_COL_COUNT; p++) {
        const values = getPeriodCol(giPLA.data, APR_COL.PERIOD_START + p);
        row[APR_COL.PERIOD_START + p] = sumWithMask(values, mask);
      }
    } else if (node.nodeType === 'OMC') {
      // OMC TOTAL: SUMPRODUCT direct
      const bdMask = precomputeMask(omcPLA.colBD, node.bd, true);
      const ayMask = precomputeMask(omcPLA.colAY, '', true);
      const mask = combineMasks(bdMask, ayMask);
      for (let p = 0; p < PERIOD_COL_COUNT; p++) {
        const values = getPeriodCol(omcPLA.data, APR_COL.PERIOD_START + p);
        row[APR_COL.PERIOD_START + p] = sumWithMask(values, mask);
      }
    } else if (node.nodeType === 'NHR') {
      // NHR TOTAL: cross-block SUM from LE blocks (NHR-PLA now has LE2)
      const leRows = [];
      for (let b = 1; b < blocks.length; b++) {
        leRows.push(allData[blocks[b].startDataRow + node.offset]);
      }
      computeCrossBlockSum(row, leRows);
    } else if (node.nodeType === 'HR') {
      // HR TOTAL: cross-block SUM from LE blocks (APR4110-HR-PLA has LE2)
      const leRows = [];
      for (let b = 1; b < blocks.length; b++) {
        leRows.push(allData[blocks[b].startDataRow + node.offset]);
      }
      computeCrossBlockSum(row, leRows);
    }

    totalRows[node.offset] = row;
  }

  // Aggregation for TOTAL
  for (let i = KR_TREE_62.length - 1; i >= 0; i--) {
    const node = KR_TREE_62[i];
    const row = totalRows[node.offset];
    if (node.nodeType === 'SINGLE_REF' && node.refOffset !== undefined) {
      computeSingleRef(row, totalRows[node.refOffset]);
    } else if (node.nodeType === 'CHILD_SUM' && node.childOffsets) {
      computeChildSum(row, node.childOffsets.map(o => totalRows[o]));
    } else if (node.nodeType === 'SUM_RANGE' && node.sumRange) {
      const [start, end] = node.sumRange;
      const rangeRows = [];
      for (let r = start; r <= end; r++) rangeRows.push(totalRows[r]);
      computeSumRange(row, rangeRows);
    }
  }

  for (let r = 0; r < 62; r++) {
    allData[totalBlock.startDataRow + r] = totalRows[r];
  }

  onProgress?.(16, 16);

  return {
    name: 'PLA1-ToLE',
    sheetId: 'PLA1',
    header: header.map(r => r.slice(0, TOLE_TOTAL_COLS)),
    data: allData,
    totalCols: TOLE_TOTAL_COLS,
  };
}

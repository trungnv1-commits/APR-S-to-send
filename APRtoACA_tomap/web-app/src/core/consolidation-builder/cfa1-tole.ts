/**
 * CFA1-ToLE: 999 rows x 283 cols. 16 blocks x 62 rows. SUMIFS formulas.
 * Sources: APR4120-GI-CFA, APR4120-OMC-CFA, APR4120-NHR-CFA, APR4110-HR-CFA
 */
import type { APRFileMap } from '../../types/apr';
import { APR_COL, getPeriodCol } from '../../types/apr';
import type { ConsolidationSheet, OutputRow } from '../../types/consolidation';
import { KR_TREE_62 } from './shared/kr-tree-template';
import { getToLEBlocks } from './shared/block-layout';
import { precomputeMask, combineMasks, sumWithMask, sumifs, sumifsWithTrimTarget } from '../formula-engine';
import {
  TOLE_TOTAL_COLS, PERIOD_COL_COUNT, createEmptyRow,
  fillRowMetadata, computeSingleRef, computeChildSum, computeSumRange, computeCrossBlockSum
} from './shared/formula-utils';

export function buildCFA1ToLE(
  aprFiles: APRFileMap,
  header: OutputRow[],
  onProgress?: (block: number, total: number) => void
): ConsolidationSheet {
  const giCFA = aprFiles.get('APR4120-GI-CFA')!;
  const omcCFA = aprFiles.get('APR4120-OMC-CFA')!;
  const nhrCFA = aprFiles.get('APR4120-NHR-CFA')!;
  const hrCFA = aprFiles.get('APR4110-HR-CFA')!;

  const blocks = getToLEBlocks();
  const totalDataRows = 16 * 62; // 992
  const allData: OutputRow[] = new Array(totalDataRows);

  // Build blocks 2-16 (LE-specific) first, then block 1 (TOTAL)
  for (let b = 1; b < blocks.length; b++) {
    const block = blocks[b];
    const le2 = block.le2;
    const le1 = block.le1;

    // Pre-compute criteria masks for this LE
    const giMaskAY = precomputeMask(giCFA.colAY, le2);
    const nhrMaskBD: Map<string, Uint8Array> = new Map();
    const nhrMaskAY = precomputeMask(nhrCFA.colAY, le2);

    // Build 62 rows for this block (bottom-up for correct dependency resolution)
    const blockRows: OutputRow[] = new Array(62);

    // Pass 1: Compute all leaf nodes first
    for (const node of KR_TREE_62) {
      const row = createEmptyRow(TOLE_TOTAL_COLS);
      fillRowMetadata(row, node, le1, le2);

      if (node.nodeType === 'GI') {
        // GI-CFA [+2]: SUMIFS 1 crit AY
        for (let p = 0; p < PERIOD_COL_COUNT; p++) {
          const values = getPeriodCol(giCFA.data, APR_COL.PERIOD_START + p);
          row[APR_COL.PERIOD_START + p] = sumWithMask(values, giMaskAY);
        }
      } else if (node.nodeType === 'OMC') {
        // OMC-CFA [+7]: SUMIFS 1 crit AY with IF(TRIM(CLEAN(...)))
        for (let p = 0; p < PERIOD_COL_COUNT; p++) {
          const values = getPeriodCol(omcCFA.data, APR_COL.PERIOD_START + p);
          row[APR_COL.PERIOD_START + p] = sumifsWithTrimTarget(values, omcCFA.colAY, le2);
        }
      } else if (node.nodeType === 'NHR') {
        // NHR-CFA: SUMIFS 2 crit BD+AY
        let bdMask = nhrMaskBD.get(node.bd);
        if (!bdMask) {
          bdMask = precomputeMask(nhrCFA.colBD, node.bd);
          nhrMaskBD.set(node.bd, bdMask);
        }
        const mask = combineMasks(bdMask, nhrMaskAY);
        for (let p = 0; p < PERIOD_COL_COUNT; p++) {
          const values = getPeriodCol(nhrCFA.data, APR_COL.PERIOD_START + p);
          row[APR_COL.PERIOD_START + p] = sumWithMask(values, mask);
        }
      } else if (node.nodeType === 'HR') {
        // HR-CFA: SUMIFS with JW key (HR1+HR2+HR3+LE2)
        // Source now has HR2=SAL/BON/INS/PIT breakdown
        const hrBeSuffix = node.hrBeSuffix || '';
        const hrPrefix = node.bePrefix.replace(/-$/, '');
        const jwKey = [hrPrefix, hrBeSuffix, le2].filter(p => p && p.trim()).join('-');
        const jwMask = precomputeMask(hrCFA.colJW!, jwKey);
        for (let p = 0; p < PERIOD_COL_COUNT; p++) {
          const values = getPeriodCol(hrCFA.data, APR_COL.PERIOD_START + p);
          row[APR_COL.PERIOD_START + p] = sumWithMask(values, jwMask);
        }
      }

      blockRows[node.offset] = row;
    }

    // Pass 2: Compute aggregation nodes (bottom-up order)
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

    // Store in allData
    for (let r = 0; r < 62; r++) {
      allData[block.startDataRow + r] = blockRows[r];
    }

    onProgress?.(b, 16);
  }

  // Build Block 1 (TOTAL): cross-block SUM for leaves, same aggregation for parents
  const totalBlock = blocks[0];
  const totalRows: OutputRow[] = new Array(62);

  for (const node of KR_TREE_62) {
    const row = createEmptyRow(TOLE_TOTAL_COLS);
    fillRowMetadata(row, node, '', '');

    if (node.nodeType === 'GI' || node.nodeType === 'NHR' || node.nodeType === 'HR') {
      // Cross-block SUM from blocks 2-16
      const leRows = [];
      for (let b = 1; b < blocks.length; b++) {
        leRows.push(allData[blocks[b].startDataRow + node.offset]);
      }
      computeCrossBlockSum(row, leRows);
    } else if (node.nodeType === 'OMC') {
      // OMC EXCEPTION: direct SUMIFS with empty AY (matches all)
      for (let p = 0; p < PERIOD_COL_COUNT; p++) {
        const values = getPeriodCol(omcCFA.data, APR_COL.PERIOD_START + p);
        row[APR_COL.PERIOD_START + p] = sumifsWithTrimTarget(values, omcCFA.colAY, '');
      }
    }

    totalRows[node.offset] = row;
  }

  // Aggregation for TOTAL block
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
    name: 'CFA1-ToLE',
    sheetId: 'CFA1',
    header: header.map(r => r.slice(0, TOLE_TOTAL_COLS)),
    data: allData,
    totalCols: TOLE_TOTAL_COLS,
  };
}

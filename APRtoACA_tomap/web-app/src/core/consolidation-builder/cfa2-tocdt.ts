/**
 * CFA2-ToCDT: 7944 rows x 284 cols. 128 blocks (8 CDT x 16 LE) x 62 rows. SUMPRODUCT.
 * Sources: APR4120-GI-CFA, APR4120-OMC-CFA, APR4120-NHR-CFA, APR4110-HR-CFA
 * Key differences from CFA1: SUMPRODUCT, CDT dimension, NHR col shift +1, JX key
 */
import type { APRFileMap } from '../../types/apr';
import { APR_COL, getPeriodCol } from '../../types/apr';
import type { ConsolidationSheet, OutputRow } from '../../types/consolidation';
import { KR_TREE_62 } from './shared/kr-tree-template';
import { getToCDTBlocks } from './shared/block-layout';
import { CDT_ORDER } from '../../types/config';
import { precomputeMask, combineMasks, sumWithMask } from '../formula-engine';
import {
  TOCDT_TOTAL_COLS, PERIOD_COL_COUNT, createEmptyRow,
  fillRowMetadata, computeSingleRef, computeChildSum, computeSumRange, computeCrossBlockSum
} from './shared/formula-utils';

export function buildCFA2ToCDT(
  aprFiles: APRFileMap,
  header: OutputRow[],
  onProgress?: (block: number, total: number) => void
): ConsolidationSheet {
  const giCFA = aprFiles.get('APR4120-GI-CFA')!;
  const omcCFA = aprFiles.get('APR4120-OMC-CFA')!;
  const nhrCFA = aprFiles.get('APR4120-NHR-CFA')!;
  const hrCFA = aprFiles.get('APR4110-HR-CFA')!;

  const blocks = getToCDTBlocks();
  const totalDataRows = 128 * 62; // 7936
  const allData: OutputRow[] = new Array(totalDataRows);

  let progressCount = 0;

  // Process each CDT group
  for (let cdtIdx = 0; cdtIdx < CDT_ORDER.length; cdtIdx++) {
    const cdt1 = CDT_ORDER[cdtIdx];

    // Pre-compute CDT masks
    const giMaskS = precomputeMask(giCFA.colS, cdt1);
    const omcMaskS = precomputeMask(omcCFA.colS, cdt1);
    const nhrMaskS = precomputeMask(nhrCFA.colS, cdt1);

    // Build LE blocks (leIdx 1-15) first
    for (let leIdx = 0; leIdx < 15; leIdx++) {
      const blockIdx = cdtIdx * 16 + leIdx + 1;
      const block = blocks[blockIdx];
      const le2 = block.le2;
      const le1 = block.le1;

      // LE masks
      const giMaskAY = precomputeMask(giCFA.colAY, le2);
      const omcMaskAY = precomputeMask(omcCFA.colAY, le2);
      const nhrMaskAY = precomputeMask(nhrCFA.colAY, le2);

      const nhrMaskBDCache: Map<string, Uint8Array> = new Map();

      const blockRows: OutputRow[] = new Array(62);

      // Pass 1: Leaf nodes
      for (const node of KR_TREE_62) {
        const row = createEmptyRow(TOCDT_TOTAL_COLS);
        fillRowMetadata(row, node, le1, le2, cdt1);

        if (node.nodeType === 'GI') {
          // GI: 3 crit S+AY+BD
          const giMaskBD = precomputeMask(giCFA.colBD, node.bd);
          const mask = combineMasks(giMaskS, giMaskAY, giMaskBD);
          for (let p = 0; p < PERIOD_COL_COUNT; p++) {
            const values = getPeriodCol(giCFA.data, APR_COL.PERIOD_START + p);
            row[APR_COL.PERIOD_START + p] = sumWithMask(values, mask);
          }
        } else if (node.nodeType === 'OMC') {
          // OMC: 3 crit S+BD+AY
          const omcMaskBD = precomputeMask(omcCFA.colBD, node.bd);
          const mask = combineMasks(omcMaskS, omcMaskBD, omcMaskAY);
          for (let p = 0; p < PERIOD_COL_COUNT; p++) {
            const values = getPeriodCol(omcCFA.data, APR_COL.PERIOD_START + p);
            row[APR_COL.PERIOD_START + p] = sumWithMask(values, mask);
          }
        } else if (node.nodeType === 'NHR') {
          // NHR: 3 crit S+BD+AY, SHIFT +1 COL
          let nhrMaskBD = nhrMaskBDCache.get(node.bd);
          if (!nhrMaskBD) {
            nhrMaskBD = precomputeMask(nhrCFA.colBD, node.bd);
            nhrMaskBDCache.set(node.bd, nhrMaskBD);
          }
          const mask = combineMasks(nhrMaskS, nhrMaskBD, nhrMaskAY);
          for (let p = 0; p < PERIOD_COL_COUNT; p++) {
            // NHR SHIFT +1: output col X reads from source col X+1
            const srcCol = APR_COL.PERIOD_START + p + 1;
            if (srcCol <= APR_COL.PERIOD_END) {
              const values = getPeriodCol(nhrCFA.data, srcCol);
              row[APR_COL.PERIOD_START + p] = sumWithMask(values, mask);
            } else {
              row[APR_COL.PERIOD_START + p] = 0;
            }
          }
        } else if (node.nodeType === 'HR') {
          // HR-CFA: SUMPRODUCT with JX key (CDT1+HR1+HR2+HR3+LE2)
          const hrBeSuffix = node.hrBeSuffix || '';
          const hrPrefix = node.bePrefix.replace(/-$/, '');
          const jxKey = [cdt1, hrPrefix, hrBeSuffix, le2].filter(p => p && p.trim()).join('-');
          const jxMask = precomputeMask(hrCFA.colJX!, jxKey);
          for (let p = 0; p < PERIOD_COL_COUNT; p++) {
            const values = getPeriodCol(hrCFA.data, APR_COL.PERIOD_START + p);
            row[APR_COL.PERIOD_START + p] = sumWithMask(values, jxMask);
          }
        }

        blockRows[node.offset] = row;
      }

      // Pass 2: Aggregation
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

      progressCount++;
      onProgress?.(progressCount, 128);
    }

    // CDT-Total block (leIdx=0): cross-LE sum, except OMC direct
    const cdtTotalBlock = blocks[cdtIdx * 16];
    const cdtTotalRows: OutputRow[] = new Array(62);

    for (const node of KR_TREE_62) {
      const row = createEmptyRow(TOCDT_TOTAL_COLS);
      fillRowMetadata(row, node, '', '', cdt1);

      if (node.nodeType === 'GI' || node.nodeType === 'NHR' || node.nodeType === 'HR') {
        // Cross-LE SUM
        const leRows = [];
        for (let leIdx = 0; leIdx < 15; leIdx++) {
          const leBlockStart = blocks[cdtIdx * 16 + leIdx + 1].startDataRow;
          leRows.push(allData[leBlockStart + node.offset]);
        }
        computeCrossBlockSum(row, leRows);
      } else if (node.nodeType === 'OMC') {
        // OMC: SUMPRODUCT direct (no cross-block)
        const omcMaskBD = precomputeMask(omcCFA.colBD, node.bd);
        const mask = combineMasks(omcMaskS, omcMaskBD);
        for (let p = 0; p < PERIOD_COL_COUNT; p++) {
          const values = getPeriodCol(omcCFA.data, APR_COL.PERIOD_START + p);
          row[APR_COL.PERIOD_START + p] = sumWithMask(values, mask);
        }
      }

      cdtTotalRows[node.offset] = row;
    }

    // Aggregation for CDT-Total
    for (let i = KR_TREE_62.length - 1; i >= 0; i--) {
      const node = KR_TREE_62[i];
      const row = cdtTotalRows[node.offset];
      if (node.nodeType === 'SINGLE_REF' && node.refOffset !== undefined) {
        computeSingleRef(row, cdtTotalRows[node.refOffset]);
      } else if (node.nodeType === 'CHILD_SUM' && node.childOffsets) {
        computeChildSum(row, node.childOffsets.map(o => cdtTotalRows[o]));
      } else if (node.nodeType === 'SUM_RANGE' && node.sumRange) {
        const [start, end] = node.sumRange;
        const rangeRows = [];
        for (let r = start; r <= end; r++) rangeRows.push(cdtTotalRows[r]);
        computeSumRange(row, rangeRows);
      }
    }

    for (let r = 0; r < 62; r++) {
      allData[cdtTotalBlock.startDataRow + r] = cdtTotalRows[r];
    }

    progressCount++;
    onProgress?.(progressCount, 128);
  }

  return {
    name: 'CFA2-ToCDT',
    sheetId: 'CFA2',
    header: header.map(r => r.slice(0, TOCDT_TOTAL_COLS)),
    data: allData,
    totalCols: TOCDT_TOTAL_COLS,
  };
}

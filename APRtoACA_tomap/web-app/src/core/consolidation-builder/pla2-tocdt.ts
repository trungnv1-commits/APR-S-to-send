/**
 * PLA2-ToCDT: 7944 rows x 284 cols. 128 blocks. SUMPRODUCT+TRIM.
 * Sources: APR4120-GI-PLA, APR4120-OMC-PLA, APR4120-NHR-PLA
 * Like CFA2 but TRIM, PLA sources, NHR shift +1, HR parent SUM only.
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

export function buildPLA2ToCDT(
  aprFiles: APRFileMap,
  header: OutputRow[],
  onProgress?: (block: number, total: number) => void
): ConsolidationSheet {
  const giPLA = aprFiles.get('APR4120-GI-PLA')!;
  const omcPLA = aprFiles.get('APR4120-OMC-PLA')!;
  const nhrPLA = aprFiles.get('APR4120-NHR-PLA')!;
  const hrPLA = aprFiles.get('APR4110-HR-PLA');

  const blocks = getToCDTBlocks();
  const totalDataRows = 128 * 62;
  const allData: OutputRow[] = new Array(totalDataRows);

  let progressCount = 0;

  for (let cdtIdx = 0; cdtIdx < CDT_ORDER.length; cdtIdx++) {
    const cdt1 = CDT_ORDER[cdtIdx];

    const giMaskS = precomputeMask(giPLA.colS, cdt1, true);
    const omcMaskS = precomputeMask(omcPLA.colS, cdt1, true);
    const nhrMaskS = precomputeMask(nhrPLA.colS, cdt1, true);

    // Build LE blocks first
    for (let leIdx = 0; leIdx < 15; leIdx++) {
      const blockIdx = cdtIdx * 16 + leIdx + 1;
      const block = blocks[blockIdx];
      const le2 = block.le2;
      const le1 = block.le1;

      const giMaskAY = precomputeMask(giPLA.colAY, le2, true);
      const omcMaskAY = precomputeMask(omcPLA.colAY, le2, true);
      const nhrMaskAY = precomputeMask(nhrPLA.colAY, le2, true);
      const nhrMaskBDCache: Map<string, Uint8Array> = new Map();

      const blockRows: OutputRow[] = new Array(62);

      for (const node of KR_TREE_62) {
        const row = createEmptyRow(TOCDT_TOTAL_COLS);
        fillRowMetadata(row, node, le1, le2, cdt1);

        if (node.nodeType === 'GI') {
          const giMaskBD = precomputeMask(giPLA.colBD, node.bd, true);
          const mask = combineMasks(giMaskS, giMaskAY, giMaskBD);
          for (let p = 0; p < PERIOD_COL_COUNT; p++) {
            const values = getPeriodCol(giPLA.data, APR_COL.PERIOD_START + p);
            row[APR_COL.PERIOD_START + p] = sumWithMask(values, mask);
          }
        } else if (node.nodeType === 'OMC') {
          const omcMaskBD = precomputeMask(omcPLA.colBD, node.bd, true);
          const mask = combineMasks(omcMaskS, omcMaskBD, omcMaskAY);
          for (let p = 0; p < PERIOD_COL_COUNT; p++) {
            const values = getPeriodCol(omcPLA.data, APR_COL.PERIOD_START + p);
            row[APR_COL.PERIOD_START + p] = sumWithMask(values, mask);
          }
        } else if (node.nodeType === 'NHR') {
          // NHR: 3 crit S+BD+AY, TRIM, SHIFT +1
          let nhrMaskBD = nhrMaskBDCache.get(node.bd);
          if (!nhrMaskBD) {
            nhrMaskBD = precomputeMask(nhrPLA.colBD, node.bd, true);
            nhrMaskBDCache.set(node.bd, nhrMaskBD);
          }
          const mask = combineMasks(nhrMaskS, nhrMaskBD, nhrMaskAY);
          for (let p = 0; p < PERIOD_COL_COUNT; p++) {
            const srcCol = APR_COL.PERIOD_START + p + 1; // SHIFT +1
            if (srcCol <= APR_COL.PERIOD_END) {
              const values = getPeriodCol(nhrPLA.data, srcCol);
              row[APR_COL.PERIOD_START + p] = sumWithMask(values, mask);
            } else {
              row[APR_COL.PERIOD_START + p] = 0;
            }
          }
        } else if (node.nodeType === 'HR' && hrPLA && hrPLA.colJW) {
          // HR-PLA (4110): SUMPRODUCT with CDT1 + JW key
          const hrBeSuffix = node.hrBeSuffix || '';
          const hrPrefix = node.bePrefix.replace(/-$/, '');
          const jwKey = [hrPrefix, hrBeSuffix, le2].filter(p => p && p.trim()).join('-');
          const hrMaskS = precomputeMask(hrPLA.colS, cdt1, true);
          const jwMask = precomputeMask(hrPLA.colJW!, jwKey, true);
          const mask = combineMasks(hrMaskS, jwMask);
          for (let p = 0; p < PERIOD_COL_COUNT; p++) {
            const values = getPeriodCol(hrPLA.data, APR_COL.PERIOD_START + p);
            row[APR_COL.PERIOD_START + p] = sumWithMask(values, mask);
          }
        }

        blockRows[node.offset] = row;
      }

      // Aggregation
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

    // CDT-Total: cross-LE sum, GI/OMC direct for TOTAL
    const cdtTotalBlock = blocks[cdtIdx * 16];
    const cdtTotalRows: OutputRow[] = new Array(62);

    for (const node of KR_TREE_62) {
      const row = createEmptyRow(TOCDT_TOTAL_COLS);
      fillRowMetadata(row, node, '', '', cdt1);

      if (node.nodeType === 'GI') {
        // GI TOTAL: SUMPRODUCT direct
        const giMaskBD = precomputeMask(giPLA.colBD, node.bd, true);
        const mask = combineMasks(giMaskS, giMaskBD);
        for (let p = 0; p < PERIOD_COL_COUNT; p++) {
          const values = getPeriodCol(giPLA.data, APR_COL.PERIOD_START + p);
          row[APR_COL.PERIOD_START + p] = sumWithMask(values, mask);
        }
      } else if (node.nodeType === 'OMC') {
        const omcMaskBD = precomputeMask(omcPLA.colBD, node.bd, true);
        const mask = combineMasks(omcMaskS, omcMaskBD);
        for (let p = 0; p < PERIOD_COL_COUNT; p++) {
          const values = getPeriodCol(omcPLA.data, APR_COL.PERIOD_START + p);
          row[APR_COL.PERIOD_START + p] = sumWithMask(values, mask);
        }
      } else if (node.nodeType === 'NHR') {
        // NHR CDT-Total: cross-LE SUM (NHR-PLA has LE2 data)
        const leRows = [];
        for (let leIdx = 0; leIdx < 15; leIdx++) {
          const leBlockStart = blocks[cdtIdx * 16 + leIdx + 1].startDataRow;
          leRows.push(allData[leBlockStart + node.offset]);
        }
        computeCrossBlockSum(row, leRows);
      } else if (node.nodeType === 'HR') {
        // HR CDT-Total: cross-LE SUM from LE blocks
        const leRows = [];
        for (let leIdx = 0; leIdx < 15; leIdx++) {
          const leBlockStart = blocks[cdtIdx * 16 + leIdx + 1].startDataRow;
          leRows.push(allData[leBlockStart + node.offset]);
        }
        computeCrossBlockSum(row, leRows);
      }

      cdtTotalRows[node.offset] = row;
    }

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
    name: 'PLA2-ToCDT',
    sheetId: 'PLA2',
    header: header.map(r => r.slice(0, TOCDT_TOTAL_COLS)),
    data: allData,
    totalCols: TOCDT_TOTAL_COLS,
  };
}

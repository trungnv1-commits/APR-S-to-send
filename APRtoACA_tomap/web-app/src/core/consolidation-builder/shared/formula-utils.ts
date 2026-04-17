import { APR_COL, getPeriodCol } from '../../../types/apr';
import type { APRFile } from '../../../types/apr';
import type { OutputRow } from '../../../types/consolidation';
import { precomputeMask, combineMasks, sumWithMask } from '../../formula-engine';
import type { KRTreeNode } from './kr-tree-template';

/** Number of period columns (78 to 280 inclusive = 203 cols) */
export const PERIOD_COL_COUNT = APR_COL.PERIOD_END - APR_COL.PERIOD_START + 1;

/** Total columns for ToLE sheets (283) */
export const TOLE_TOTAL_COLS = 283;

/** Total columns for ToCDT/ToKRF sheets (284) */
export const TOCDT_TOTAL_COLS = 284;

export function buildJWKey(hr1: string, hr2: string, hr3: string, le2: string): string {
  return [hr1, hr2, hr3, le2].filter(p => p && p.trim()).join('-');
}

export function buildJXKey(cdt1: string, hr1: string, hr2: string, hr3: string, le2: string): string {
  return [cdt1, hr1, hr2, hr3, le2].filter(p => p && p.trim()).join('-');
}

export function createEmptyRow(totalCols: number): OutputRow {
  return new Array(totalCols).fill(null);
}

/**
 * Parse BD (KRCodeFull) into KR1..KR8 components.
 * E.g. "KRF-BAC-OPX-CAC-MAC-OMC" -> ["KRF","BAC","OPX","CAC","MAC","OMC","",""]
 */
function parseKRComponents(bd: string): string[] {
  const parts = bd ? bd.split('-') : [];
  const kr = new Array(8).fill('');
  for (let i = 0; i < Math.min(parts.length, 8); i++) {
    kr[i] = parts[i];
  }
  return kr;
}

/**
 * Fill ALL metadata columns for a KR tree row.
 * Populates: IO (col 0), FNF (col 8), KR1-KR8 (cols 9-16), KR Name (col 17),
 *            CDT1 (col 18), HR1-HR3 (cols 41-43), LE1-LE2 (cols 49-50),
 *            BD (col 55), BE (col 56)
 */
export function fillRowMetadata(
  row: OutputRow,
  node: KRTreeNode,
  le1: string,
  le2: string,
  cdt1: string = ''
): void {
  const bd = node.bd;
  // BE = FilterFull: includes bePrefix + LE1 + LE2
  // E.g. bePrefix="NHRC-", le1="V", le2="VGOH" -> "NHRC-V-VGOH"
  // For HR leaves: bePrefix="HRC-", hrBeSuffix="SAL", le1="V", le2="VGOH" -> "HRC-SAL-V-VGOH"
  let be: string;
  const leStr = [le1, le2].filter(v => v && v.trim()).join('-');
  if (node.nodeType === 'HR' && node.hrBeSuffix) {
    be = node.bePrefix + node.hrBeSuffix + (leStr ? '-' + leStr : '');
  } else {
    be = node.bePrefix ? (node.bePrefix + leStr) : leStr;
  }

  // Col 0: I/O
  row[APR_COL.IO] = 'O';
  // Col 1: ZBlock1_Category = ACTUAL for all ACA output rows
  row[1] = 'ACTUAL';
  // Col 8: FNF (KR Type)
  row[APR_COL.FNF] = 'FNF';

  // Cols 9-16: KR1 through KR8 (parse from BD)
  const krParts = parseKRComponents(bd);
  row[APR_COL.KR1] = krParts[0];
  row[APR_COL.KR2] = krParts[1];
  row[APR_COL.KR3] = krParts[2];
  row[APR_COL.KR4] = krParts[3];
  row[APR_COL.KR5] = krParts[4];
  row[APR_COL.KR6] = krParts[5];
  row[APR_COL.KR7] = krParts[6];
  row[APR_COL.KR8] = krParts[7];

  // Col 17: KR Name
  row[APR_COL.KR_NAME] = node.krName;

  // Col 18: CDT1
  if (cdt1) row[APR_COL.CDT1] = cdt1;

  // Cols 41-43: HR1, HR2, HR3
  if (node.nodeType === 'HR' && node.hrBeSuffix) {
    const hrPrefix = node.bePrefix.replace(/-$/, '');
    const suffixParts = node.hrBeSuffix.split('-');
    row[APR_COL.HR1] = hrPrefix;
    row[APR_COL.HR2] = suffixParts[0] || '';
    row[APR_COL.HR3] = suffixParts.slice(1).join('-') || '';
  } else if (node.bePrefix) {
    const prefix = node.bePrefix.replace(/-$/, '');
    row[APR_COL.HR1] = prefix;
  }

  // Cols 49-50: LE1, LE2
  row[APR_COL.LE1] = le1;
  row[APR_COL.LE2] = le2;

  // Col 55: BD (KRCodeFull)
  row[APR_COL.BD] = bd;
  // Col 56: BE (FilterFull)
  row[APR_COL.BE] = be;
}

/**
 * Fill metadata for PLA3 sub-block rows (13-row template).
 */
export function fillPLA3SubRowMetadata(
  row: OutputRow,
  bd: string,
  beSuffix: string,
  krName: string
): void {
  row[APR_COL.IO] = 'O';
  row[APR_COL.FNF] = 'FNF';
  const krParts = parseKRComponents(bd);
  row[APR_COL.KR1] = krParts[0];
  row[APR_COL.KR2] = krParts[1];
  row[APR_COL.KR3] = krParts[2];
  row[APR_COL.KR4] = krParts[3];
  row[APR_COL.KR5] = krParts[4];
  row[APR_COL.KR6] = krParts[5];
  row[APR_COL.KR7] = krParts[6];
  row[APR_COL.KR8] = krParts[7];
  row[APR_COL.KR_NAME] = krName;
  row[APR_COL.BD] = bd;
  row[APR_COL.BE] = beSuffix;
  if (beSuffix) {
    const parts = beSuffix.split('-');
    row[APR_COL.HR1] = parts[0] || '';
    row[APR_COL.HR2] = parts[1] || '';
    row[APR_COL.HR3] = parts.slice(2).join('-') || '';
  }
}

export function computeSingleRef(row: OutputRow, refRow: OutputRow): void {
  for (let p = APR_COL.PERIOD_START; p <= APR_COL.PERIOD_END; p++) {
    row[p] = refRow[p];
  }
}

export function computeChildSum(row: OutputRow, childRows: OutputRow[]): void {
  for (let p = APR_COL.PERIOD_START; p <= APR_COL.PERIOD_END; p++) {
    let sum = 0;
    for (const child of childRows) {
      sum += (typeof child[p] === 'number' ? child[p] as number : 0);
    }
    row[p] = sum;
  }
}

export function computeSumRange(row: OutputRow, rangeRows: OutputRow[]): void {
  computeChildSum(row, rangeRows);
}

export function computeCrossBlockSum(row: OutputRow, blockRows: OutputRow[]): void {
  for (let p = APR_COL.PERIOD_START; p <= APR_COL.PERIOD_END; p++) {
    let sum = 0;
    for (const br of blockRows) {
      sum += (typeof br[p] === 'number' ? br[p] as number : 0);
    }
    row[p] = sum;
  }
}

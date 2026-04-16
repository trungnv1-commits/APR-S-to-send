/**
 * Build SO-330: concatenate all 7 sheets (CFA1-3, PLA1-3, PD221) as
 * values-only into a single flat sheet. Pure copy — every cell value
 * is copied exactly as-is from each source sheet's data array.
 *
 * Col H (index 7) is overwritten with the source sheet identifier
 * (CFA1, CFA2, CFA3, PLA1, PLA2, PLA3, PD221) for every data row
 * in that block.
 */
import type { ConsolidationSheet, OutputRow } from '../types/consolidation';

const COL_H = 7; // Column H = ZBlock2 / ALT

const SHEET_ORDER: ReadonlyArray<string> = [
  'CFA1', 'CFA2', 'CFA3', 'PLA1', 'PLA2', 'PLA3', 'PD221',
];

// Mapping from sheetId to the tag written into col H
const SHEET_TAG: Record<string, string> = {
  CFA1: 'CFA1', CFA2: 'CFA2', CFA3: 'CFA3',
  PLA1: 'PLA1', PLA2: 'PLA2', PLA3: 'PLA3',
  PD221: 'PD221',
};

const SUPPLEMENTARY_SOURCES: ReadonlyArray<string> = [
  '220. SI-PRM-PLA4-ACT-PL3',
  '230. SI-PRM-PLA4-ACT-PL4',
  '240. SI-PRM-PLA4-ACT-PL5',
  '250. SI-PRM-PLA4-ACT-PL6',
  '260. SI-PRM-PLA4-ACT-PL7',
];

export function buildSO330(sheets: ConsolidationSheet[]): ConsolidationSheet {
  const header = sheets[0].header;
  const totalCols = Math.max(...sheets.map(s => s.totalCols));
  const data: OutputRow[] = [];

  for (const id of SHEET_ORDER) {
    const sheet = sheets.find(s => s.sheetId === id);
    if (!sheet) continue;

    const tag = SHEET_TAG[id] || id;

    // Separator row: col A = "Source: {name}", col H = tag
    const sep: OutputRow = new Array(totalCols).fill(null);
    sep[0] = `Source: ${sheet.name}`;
    sep[COL_H] = tag;
    data.push(sep);

    // Copy EVERY data row as-is — pure value copy, no filtering
    for (let r = 0; r < sheet.data.length; r++) {
      const src = sheet.data[r];
      // Create new row with exact same values
      const dst: OutputRow = new Array(totalCols).fill(null);
      for (let c = 0; c < src.length; c++) {
        dst[c] = src[c];
      }
      // Overwrite col H with source tag (ACA sheets only; PD221 keeps original)
      if (id !== 'PD221') dst[COL_H] = tag;
      data.push(dst);
    }
  }

  // 5 supplementary placeholder blocks (separator only, no data)
  for (const name of SUPPLEMENTARY_SOURCES) {
    const sep: OutputRow = new Array(totalCols).fill(null);
    sep[0] = `Source: ${name}`;
    data.push(sep);
  }

  console.log(`[SO-330] Concatenated ${data.length} rows from ${SHEET_ORDER.length} sheets + ${SUPPLEMENTARY_SOURCES.length} placeholders`);

  return {
    name: 'SO-330',
    sheetId: 'SO330',
    header,
    data,
    totalCols,
  };
}

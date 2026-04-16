/** A cell value in the output */
export type CellValue = number | string | null;

/** One row in the output sheet */
export type OutputRow = CellValue[];

/** Complete output sheet */
export interface ConsolidationSheet {
  name: string;
  /** Sheet identifier for formula text generation: CFA1, CFA2, CFA3, PLA1, PLA2, PLA3 */
  sheetId?: "CFA1" | "CFA2" | "CFA3" | "PLA1" | "PLA2" | "PLA3" | "PD221" | "SO330";
  header: OutputRow[];    // 7 rows from template
  data: OutputRow[];      // Data rows (from row 8 onward)
  totalCols: number;
}

/** Block definition */
export interface BlockDef {
  blockIndex: number;
  startDataRow: number;   // 0-based index in data[]
  rowCount: number;
  le1: string;
  le2: string;
  cdt1: string;
  isTotal: boolean;
}

/** Progress event */
export interface ConsolidationProgress {
  phase: 'loading' | 'building' | 'validating' | 'exporting';
  sheetName: string;
  currentBlock: number;
  totalBlocks: number;
  percent: number;
}

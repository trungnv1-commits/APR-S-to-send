/** Column index constants for the 281-column APR layout */
export const APR_COL = {
  IO: 0,
  CAT: 1, PCK: 2, SCN: 3, SRC: 4, FF: 5, RUN: 6,
  ALT: 7, FNF: 8,
  KR1: 9, KR2: 10, KR3: 11, KR4: 12,
  KR5: 13, KR6: 14, KR7: 15, KR8: 16,
  KR_NAME: 17,
  CDT1: 18, CDT2: 19, CDT3: 20, CDT4: 21,
  S: 18,  // Alias: col S in Excel = CDT1
  PT_NOW1: 22, PT_NOW2: 23, PT_NOW_DU: 24,
  PT_PREV1: 25, PT_PREV2: 26, PT_PREV_DU: 27,
  OWN_TYPE: 28, AI_TYPE: 29,
  CTY1: 30, CTY2: 31, OS_TYPE: 32,
  FU1: 33, FU2: 34,
  CH: 35,
  EGT1: 36, EGT2: 37, EGT3: 38, EGT4: 39, EGT5: 40,
  HR1: 41, HR2: 42, HR3: 43,
  AP: 41, AQ: 42, AR: 43,  // Aliases for HR1/HR2/HR3
  SEC: 44,
  PX: 45, PPC: 46, NP: 47,
  LE1: 49, LE2: 50,
  AX: 49, AY: 50,  // Aliases for LE1/LE2
  UNIT: 51, TDBU: 52,
  BD: 55,  // KRCodeFull
  BE: 56,  // FilterFull
  PERIOD_START: 78,  // First monthly period col
  PERIOD_END: 280,
} as const;

/** APR file identity + metadata */
export interface APRFileDescriptor {
  id: string;
  fileName: string;
  krType: 'GI' | 'OMC' | 'NHR' | 'HR' | 'PPS' | 'TESE' | 'NOEM';
  side: 'CFA' | 'PLA';
  aprSeries: '4110' | '4120';
}

/** Parsed APR file: raw 2D array (header already skipped) */
export interface APRFile {
  descriptor: APRFileDescriptor;
  /** Data rows as raw arrays (each element = cell value). Header rows excluded. */
  data: (string | number | null)[][];
  /** Column data pre-extracted for fast lookup */
  colS: string[];     // CDT1 (col 18)
  colAY: string[];    // LE2 (col 50)
  colBD: string[];    // KRCodeFull (col 55)
  colBE: string[];    // FilterFull (col 56)
  colAP: string[];    // HR1 (col 41)
  colAQ: string[];    // HR2 (col 42)
  colAR: string[];    // HR3 (col 43)
  /** Composite keys pre-computed */
  colJW?: string[];   // HR-CFA: TEXTJOIN(HR1,HR2,HR3,LE2)
  colJX?: string[];   // HR-CFA: TEXTJOIN(CDT1,HR1,HR2,HR3,LE2)
  colJY?: string[];   // HR-CFA: custom for CFA3
  colJV?: string[];   // HR-PLA: custom for PLA3
  colAK?: string[];   // PPR-NOEM: HR group filter (EGT5/Group)
}

/** Collection of all loaded APR files, keyed by id */
export type APRFileMap = Map<string, APRFile>;

/** Extract a numeric period column from data rows */
export function getPeriodCol(data: (string | number | null)[][], periodColIndex: number): Float64Array {
  const arr = new Float64Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const v = data[i][periodColIndex];
    arr[i] = typeof v === 'number' ? v : 0;
  }
  return arr;
}

/** Extract a string column from data rows */
export function getStringCol(data: (string | number | null)[][], colIndex: number): string[] {
  return data.map(row => {
    const v = row[colIndex];
    return v == null ? '' : String(v);
  });
}

/** Convert Excel column letter to 0-based index. E.g., "A"->0, "EC"->132 */
export function excelColToIndex(col: string): number {
  let idx = 0;
  for (let i = 0; i < col.length; i++) {
    idx = idx * 26 + (col.charCodeAt(i) - 64);
  }
  return idx - 1;
}

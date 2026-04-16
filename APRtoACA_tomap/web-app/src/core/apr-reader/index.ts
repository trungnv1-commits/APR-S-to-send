import * as XLSX from 'xlsx';
import { APR_COL, getStringCol } from '../../types/apr';
import type { APRFile, APRFileMap } from '../../types/apr';
import { matchFile } from './file-registry';

function buildCompositeKey(...parts: string[]): string {
  return parts.filter(p => p && p.trim()).join('-');
}

function preExtractColumns(data: (string | number | null)[][]) {
  return {
    colS:  getStringCol(data, APR_COL.S),
    colAY: getStringCol(data, APR_COL.AY),
    colBD: getStringCol(data, APR_COL.BD),
    colBE: getStringCol(data, APR_COL.BE),
    colAP: getStringCol(data, APR_COL.AP),
    colAQ: getStringCol(data, APR_COL.AQ),
    colAR: getStringCol(data, APR_COL.AR),
  };
}

export async function readAPRFile(file: File): Promise<APRFile | null> {
  const descriptor = matchFile(file.name);
  if (!descriptor) return null;

  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rawData: (string | number | null)[][] = XLSX.utils.sheet_to_json(sheet, { header: 1 });

  // Skip 7 header rows
  const data = rawData.slice(7);
  const cols = preExtractColumns(data);

  const aprFile: APRFile = {
    descriptor,
    data,
    ...cols,
  };

  // Build composite keys for HR-CFA files
  if (descriptor.krType === 'HR' && descriptor.side === 'CFA') {
    // JW = TEXTJOIN(HR1, HR2, HR3, LE2) for CFA1
    aprFile.colJW = cols.colAP.map((_, i) =>
      buildCompositeKey(cols.colAP[i], cols.colAQ[i], cols.colAR[i], cols.colAY[i]));
    // JX = TEXTJOIN(CDT1, HR1, HR2, HR3, LE2) for CFA2
    aprFile.colJX = cols.colS.map((_, i) =>
      buildCompositeKey(cols.colS[i], cols.colAP[i], cols.colAQ[i], cols.colAR[i], cols.colAY[i]));
    // JY = TEXTJOIN(BD, BE) for CFA3
    aprFile.colJY = cols.colBD.map((_, i) =>
      buildCompositeKey(cols.colBD[i], cols.colBE[i]));
  }

  // JW for APR4110-HR-PLA (PLA1/PLA2 HR leaves)
  if (descriptor.id === 'APR4110-HR-PLA') {
    aprFile.colJW = cols.colAP.map((_, i) =>
      buildCompositeKey(cols.colAP[i], cols.colAQ[i], cols.colAR[i], cols.colAY[i]));
  }

  // JV for APR4120-HR-PLA (PLA3)
  if (descriptor.id === 'APR4120-HR-PLA') {
    aprFile.colJV = cols.colBD.map((_, i) =>
      buildCompositeKey(cols.colBD[i], cols.colBE[i]));
  }

  // PPR-NOEM: pre-extract $AK column (col 36) used by NOEM SUMIFS
  if (descriptor.id === 'PPR-NOEM') {
    aprFile.colAK = getStringCol(data, 36);
  }

  return aprFile;
}

export async function readAllAPRFiles(
  files: File[],
  onProgress?: (loaded: number, total: number) => void
): Promise<APRFileMap> {
  const map: APRFileMap = new Map();
  for (let i = 0; i < files.length; i++) {
    const result = await readAPRFile(files[i]);
    if (result) {
      map.set(result.descriptor.id, result);
    }
    onProgress?.(i + 1, files.length);
  }
  return map;
}

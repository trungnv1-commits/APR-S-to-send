import * as XLSX from 'xlsx';
import type { ConfigData, PD530KRNode } from '../types/config';
import { LE_ORDER, CDT_ORDER } from '../types/config';

export function loadConfig(buffer: ArrayBuffer): ConfigData {
  const wb = XLSX.read(buffer, { type: 'array' });

  const pd530KRTree: PD530KRNode[] = [];
  const pd530Sheet = wb.Sheets['CONFIG PD530'];

  if (pd530Sheet) {
    const rawData: unknown[][] = XLSX.utils.sheet_to_json(pd530Sheet, { header: 1 });
    for (let r = 1; r < rawData.length; r++) {
      const row = rawData[r] as (string | number | null)[];
      if (!row || !row[51]) continue;
      pd530KRTree.push({
        kr1: String(row[11] || ''),
        kr2: String(row[12] || ''),
        kr3: String(row[13] || ''),
        kr4: String(row[14] || ''),
        kr5: String(row[15] || ''),
        kr6: String(row[16] || ''),
        kr7: String(row[17] || ''),
        kr8: String(row[18] || ''),
        krName: String(row[19] || ''),
        hr1: String(row[42] || ''),
        hr2: String(row[43] || ''),
        hr3: String(row[44] || ''),
        krCodeFull: String(row[51] || ''),
        filterFull: String(row[52] || ''),
      });
    }
  }

  return {
    pd530KRTree,
    leValues: [...LE_ORDER],
    cdtValues: [...CDT_ORDER],
  };
}

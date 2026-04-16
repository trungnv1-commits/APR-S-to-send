import type { APRFileMap } from '../../types/apr';
import type { ConsolidationSheet, OutputRow, ConsolidationProgress } from '../../types/consolidation';
import { buildCFA1ToLE } from './cfa1-tole';
import { buildCFA2ToCDT } from './cfa2-tocdt';
import { buildCFA3ToKRF } from './cfa3-tokrf';
import { buildPLA1ToLE } from './pla1-tole';
import { buildPLA2ToCDT } from './pla2-tocdt';
import { buildPLA3ToKRF } from './pla3-tokrf';

export type ProgressCallback = (progress: ConsolidationProgress) => void;

export function buildAllConsolidations(
  aprFiles: APRFileMap,
  header: OutputRow[],
  onProgress?: ProgressCallback
): ConsolidationSheet[] {
  const sheets: ConsolidationSheet[] = [];

  const builders = [
    { name: 'CFA1-ToLE', fn: buildCFA1ToLE, totalBlocks: 16 },
    { name: 'CFA2-ToCDT', fn: buildCFA2ToCDT, totalBlocks: 128 },
    { name: 'CFA3-ToKRF', fn: buildCFA3ToKRF, totalBlocks: 10 },
    { name: 'PLA1-ToLE', fn: buildPLA1ToLE, totalBlocks: 16 },
    { name: 'PLA2-ToCDT', fn: buildPLA2ToCDT, totalBlocks: 128 },
    { name: 'PLA3-ToKRF', fn: buildPLA3ToKRF, totalBlocks: 44 },
  ];

  const totalWork = builders.reduce((sum, b) => sum + b.totalBlocks, 0);
  let completedWork = 0;

  for (const builder of builders) {
    const sheet = builder.fn(aprFiles, header, (block, total) => {
      onProgress?.({
        phase: 'building',
        sheetName: builder.name,
        currentBlock: block,
        totalBlocks: total,
        percent: Math.round(((completedWork + block) / totalWork) * 100),
      });
    });
    sheets.push(sheet);
    completedWork += builder.totalBlocks;
  }

  return sheets;
}

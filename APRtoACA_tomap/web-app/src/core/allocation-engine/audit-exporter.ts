/**
 * Audit workbook exporter.
 *
 *   buildAuditWorkbook(result, pd221, period) -> ArrayBuffer (.xlsx)
 *
 * Produces a 4-sheet workbook for one period (default M2601):
 *   1. PL_Trace        — waterfall step-by-step per venture, real Excel formulas
 *   2. CostBlock_Detail — every PD221 row consumed, with KR codes
 *   3. Drivers         — PBC / PBR / PBIS / PBCP values used
 *   4. Summary         — exec-style pivot (PL waterfall × ventures)
 *
 * The user can change any input cell in PL_Trace and see Result_PL recompute
 * via cell formulas. CostBlock_Detail links back to PD221 row numbers.
 */
import * as XLSX from 'xlsx';
import type { ConsolidationSheet } from '../../types/consolidation';
import { APR_COL } from '../../types/apr';
import type {
  AllocationResult, VentureCode, WaterfallStep,
} from './types';
import { VENTURES, HQ_CODES } from './types';
import { COST_BLOCKS, GI_KR_PARTS } from './cost-blocks';
import { findRowsByKRPath, buildPeriodColMap, isCDT1Leaf } from './cost-reader';

const PL_HEADER_ROW = 2;  // 1-indexed Excel row where step rows start
const NUM_FMT = '#,##0.00;[Red](#,##0.00);-';
const PCT_FMT = '0.00%';

export function buildAuditWorkbook(
  result: AllocationResult,
  pd221: ConsolidationSheet,
  period: string = 'M2601',
): ArrayBuffer {
  const trace = result.traces?.find(t => t.period === period);
  if (!trace) {
    throw new Error(
      `No trace for period "${period}". Available: ${
        result.traces?.map(t => t.period).slice(0, 5).join(', ') ?? '(none)'
      }`,
    );
  }
  const periodColMap = buildPeriodColMap(pd221);
  const periodCol = periodColMap.get(period);
  if (periodCol == null) {
    throw new Error(`Period "${period}" not found in PD221 header`);
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildPLTraceSheet(trace), 'PL_Trace');
  XLSX.utils.book_append_sheet(wb, buildCostBlockDetailSheet(pd221, period, periodCol), 'CostBlock_Detail');
  XLSX.utils.book_append_sheet(wb, buildDriversSheet(trace), 'Drivers');
  XLSX.utils.book_append_sheet(wb, buildSummarySheet(trace), 'Summary');
  XLSX.utils.book_append_sheet(wb, buildUnassignedSheet(pd221, period, periodCol), 'Unassigned_KR');

  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
}

// ─── Sheet 1: PL_Trace ──────────────────────────────────────────────────
//
// Layout per venture (stacked):
//   Title row
//   Header row
//   GI row (start of chain)
//   PL2 row (subtracts OMC)
//   PL3 row (subtracts TESE)
//   PL4 row (subtracts PPS)
//   PL5 row (subtracts COMP)
//   PL6 row (subtracts AVHR+GAC+CPX venture-direct)
//   PL7-AVHR_HQ sub-row
//   PL7-RNT_HQ sub-row
//   PL7-GAC_other_HQ sub-row
//   PL7-CPX_HQ sub-row
//   PL7 final row
//   blank row
//
// Real Excel formulas:
//   HQ_Allocated = HQ_Pool * Share (cell formula)
//   Total_Subtract = Direct + HQ_Allocated
//   Result_PL = Input_PL - Total_Subtract
//   Input_PL of PL{n} = Result_PL of previous step

interface PLTraceColumns {
  level: number;
  costBlock: number;
  driver: number;
  direct: number;
  hqPool: number;
  share: number;
  hqAlloc: number;
  totalSub: number;
  inputPL: number;
  resultPL: number;
  note: number;
}
const COLS: PLTraceColumns = {
  level: 0, costBlock: 1, driver: 2,
  direct: 3, hqPool: 4, share: 5, hqAlloc: 6, totalSub: 7,
  inputPL: 8, resultPL: 9, note: 10,
};
const HEADERS = [
  'Step', 'Cost Block', 'Driver',
  'Direct', 'HQ Pool', 'Share %', 'HQ Allocated', 'Total Subtract',
  'Input PL', 'Result PL', 'Note',
];

function buildPLTraceSheet(trace: import('./types').VentureWaterfallTrace) {
  const aoa: unknown[][] = [];
  aoa.push([`PL Trace — Period ${trace.period} (formulas active; edit Direct/HQ Pool/Share to see Result_PL recompute)`]);

  for (const venture of VENTURES) {
    aoa.push([]); // blank
    aoa.push([`▼ ${venture}`]);
    aoa.push(HEADERS);
    const headerRow = aoa.length;  // 1-indexed Excel row for the header
    appendVentureRows(aoa, trace, venture, headerRow);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Inject formulas + number formatting after the sheet is built.
  // XLSX.utils.aoa_to_sheet already wrote values; we replace specific cells
  // with { f: '...', t: 'n' } where needed.
  applyFormulasAndFormats(ws, aoa);

  // Column widths
  ws['!cols'] = [
    { wch: 18 }, { wch: 28 }, { wch: 10 },
    { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 14 }, { wch: 16 },
    { wch: 14 }, { wch: 14 }, { wch: 60 },
  ];
  return ws;
}

function appendVentureRows(
  aoa: unknown[][], trace: import('./types').VentureWaterfallTrace,
  v: VentureCode, headerRow: number,
): void {
  // GI starter row: only result_PL = GI[v]
  aoa.push([
    'GI', '(starting value)', '—',
    '', '', '', '', '',
    '', trace.GI[v], 'Gross Inflow venture-direct',
  ]);

  // Push one row per step. We rely on trace.steps to be in order:
  // PL2, PL3, PL4, PL5, PL6, PL7-AVHR_HQ, PL7-RNT_HQ, PL7-GAC_other_HQ, PL7-CPX_HQ, PL7
  for (const step of trace.steps) {
    aoa.push([
      step.level,
      step.costBlock,
      step.driver,
      step.direct[v],
      step.hqDropped ? `${step.hqPool} (dropped — PNL)` : step.hqPool,
      step.share?.[v] ?? '',
      step.hqAllocated[v],
      step.direct[v] + step.hqAllocated[v],
      '',  // input PL — filled by formula
      '',  // result PL — filled by formula
      step.note,
    ]);
  }
  void headerRow;
}

function applyFormulasAndFormats(ws: XLSX.WorkSheet, aoa: unknown[][]): void {
  // Walk every row; rows where col A starts with PL/PL7- get formulas.
  for (let r = 0; r < aoa.length; r++) {
    const row = aoa[r];
    if (!row || row.length === 0) continue;
    const stepName = String(row[COLS.level] ?? '');
    const isMainStep = /^PL[2-7]$/.test(stepName);
    const isSubStep = stepName.startsWith('PL7-');
    const isGI = stepName === 'GI';
    const excelRow = r + 1;

    if (isGI) {
      // Format Result PL only
      setNumberFormat(ws, COLS.resultPL, excelRow, NUM_FMT);
      continue;
    }

    if (isMainStep || isSubStep) {
      // Format share as %
      const shareCellRef = XLSX.utils.encode_cell({ r, c: COLS.share });
      if (ws[shareCellRef] && typeof ws[shareCellRef].v === 'number') {
        ws[shareCellRef].z = PCT_FMT;
      }

      // HQ Allocated formula = HQ Pool × Share (only when not dropped/composite)
      const hqPoolCell = ws[XLSX.utils.encode_cell({ r, c: COLS.hqPool })];
      const hqPoolIsNumeric = hqPoolCell && typeof hqPoolCell.v === 'number';
      if (hqPoolIsNumeric && ws[shareCellRef] && typeof ws[shareCellRef].v === 'number') {
        const hqAllocCell = XLSX.utils.encode_cell({ r, c: COLS.hqAlloc });
        const hqPoolRef = XLSX.utils.encode_cell({ r, c: COLS.hqPool });
        const shareRef = XLSX.utils.encode_cell({ r, c: COLS.share });
        ws[hqAllocCell] = { t: 'n', f: `${hqPoolRef}*${shareRef}` };
      }
      setNumberFormat(ws, COLS.hqAlloc, excelRow, NUM_FMT);
      setNumberFormat(ws, COLS.direct, excelRow, NUM_FMT);
      setNumberFormat(ws, COLS.hqPool, excelRow, NUM_FMT);

      // Total Subtract: only for main steps (sub-steps have no own Total)
      if (isMainStep) {
        const directRef = XLSX.utils.encode_cell({ r, c: COLS.direct });
        const hqAllocRef = XLSX.utils.encode_cell({ r, c: COLS.hqAlloc });
        const totalSubCell = XLSX.utils.encode_cell({ r, c: COLS.totalSub });

        // Composite main steps (PL5 has 2 subs, PL6 has 2, PL7 has 4) sum their subs.
        const PL_SUB_COUNT: Record<string, number> = { 'PL5': 2, 'PL6': 2, 'PL7': 4 };
        const subCount = PL_SUB_COUNT[stepName] ?? 0;
        if (subCount > 0) {
          const subTopRow = r - subCount;
          const subBottomRow = r - 1;
          const dRange = `${XLSX.utils.encode_cell({ r: subTopRow, c: COLS.direct })}:${XLSX.utils.encode_cell({ r: subBottomRow, c: COLS.direct })}`;
          const gRange = `${XLSX.utils.encode_cell({ r: subTopRow, c: COLS.hqAlloc })}:${XLSX.utils.encode_cell({ r: subBottomRow, c: COLS.hqAlloc })}`;
          // For PL7, subs have direct=0; for PL5, both direct + HQ alloc contribute.
          ws[totalSubCell] = { t: 'n', f: `SUM(${dRange})+SUM(${gRange})` };
        } else {
          ws[totalSubCell] = { t: 'n', f: `${directRef}+${hqAllocRef}` };
        }
        setNumberFormat(ws, COLS.totalSub, excelRow, NUM_FMT);

        // Input PL = Result PL of previous step row
        const inputCell = XLSX.utils.encode_cell({ r, c: COLS.inputPL });
        const prevResultRef = XLSX.utils.encode_cell({ r: prevStepRow(aoa, r), c: COLS.resultPL });
        ws[inputCell] = { t: 'n', f: prevResultRef };

        // Result PL = Input - Total Subtract
        const resultCell = XLSX.utils.encode_cell({ r, c: COLS.resultPL });
        ws[resultCell] = { t: 'n', f: `${inputCell}-${totalSubCell}` };

        setNumberFormat(ws, COLS.inputPL, excelRow, NUM_FMT);
        setNumberFormat(ws, COLS.resultPL, excelRow, NUM_FMT);
      }
    }
  }
}

/** Find the row index (0-based in aoa) of the previous main step (GI or PL{n}). */
function prevStepRow(aoa: unknown[][], curRow: number): number {
  for (let r = curRow - 1; r >= 0; r--) {
    const s = String(aoa[r]?.[COLS.level] ?? '');
    if (s === 'GI' || /^PL[2-6]$/.test(s)) return r;
    if (s === 'PL7') return r;  // shouldn't happen but safe
  }
  return curRow - 1;
}

function setNumberFormat(ws: XLSX.WorkSheet, col: number, excelRow: number, fmt: string): void {
  const ref = XLSX.utils.encode_cell({ r: excelRow - 1, c: col });
  if (ws[ref] && typeof ws[ref].v !== 'string') {
    ws[ref].z = fmt;
  }
}

// ─── Sheet 2: CostBlock_Detail ──────────────────────────────────────────

function buildCostBlockDetailSheet(
  pd221: ConsolidationSheet,
  period: string,
  periodCol: number,
): XLSX.WorkSheet {
  const aoa: unknown[][] = [];
  const colLetter = excelColLetter(periodCol);
  aoa.push([`Cost Block Detail — Period ${period} (Excel column ${colLetter}, 0-idx ${periodCol})`]);
  aoa.push(['Only CDT1-leaf rows shown (CDT2/CDT3/CDT4 empty). PD221 Row# is the Excel row number — open PD221 and jump there to verify.']);
  aoa.push([
    'Cost Block', 'KR Path', 'PD221 Row#',
    'KR1', 'KR2', 'KR3', 'KR4', 'KR5', 'KR6',
    'CDT1', 'Category', `${period} Value (col ${colLetter})`,
  ]);

  // GI first
  emitBlock(aoa, pd221, 'GI', GI_KR_PARTS, periodCol);

  // Then all cost blocks
  for (const code of Object.keys(COST_BLOCKS)) {
    emitBlock(aoa, pd221, code, COST_BLOCKS[code].krParts, periodCol);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Format last col as number
  for (let r = 3; r < aoa.length; r++) {
    setNumberFormat(ws, 11, r + 1, NUM_FMT);
  }

  ws['!cols'] = [
    { wch: 16 }, { wch: 28 }, { wch: 10 },
    { wch: 6 }, { wch: 6 }, { wch: 6 }, { wch: 6 }, { wch: 6 }, { wch: 6 },
    { wch: 8 }, { wch: 12 }, { wch: 14 },
  ];
  return ws;
}

function emitBlock(
  aoa: unknown[][], pd221: ConsolidationSheet,
  blockName: string, krParts: string[], periodCol: number,
): void {
  const rows = findRowsByKRPath(pd221, krParts);
  const krPath = krParts.join('-');
  let directSum = 0;
  let hqSum = 0;
  let zeroSkipped = 0;
  let nonLeafSkipped = 0;
  for (const ri of rows) {
    const dataRow = pd221.data[ri];
    // Mirror engine's CDT1-leaf filter — otherwise audit shows CDT3 rows
    // the engine intentionally ignores (avoids double-count).
    if (!isCDT1Leaf(dataRow)) { nonLeafSkipped++; continue; }
    const cdt1 = String(dataRow[APR_COL.CDT1] ?? '').trim();
    const value = dataRow[periodCol];
    const numVal = typeof value === 'number' ? value : 0;
    const isVenture = (VENTURES as readonly string[]).includes(cdt1);
    const isHQ = (HQ_CODES as readonly string[]).includes(cdt1);
    if (!isVenture && !isHQ) continue;
    if (isVenture) directSum += numVal;
    if (isHQ) hqSum += numVal;
    if (numVal === 0) { zeroSkipped++; continue; }
    aoa.push([
      blockName, krPath, ri + 8,
      String(dataRow[APR_COL.KR1] ?? ''),
      String(dataRow[APR_COL.KR2] ?? ''),
      String(dataRow[APR_COL.KR3] ?? ''),
      String(dataRow[APR_COL.KR4] ?? ''),
      String(dataRow[APR_COL.KR5] ?? ''),
      String(dataRow[APR_COL.KR6] ?? ''),
      cdt1,
      isVenture ? 'direct' : 'HQ pool',
      numVal,
    ]);
  }
  if (zeroSkipped > 0 || nonLeafSkipped > 0) {
    const notes: string[] = [];
    if (zeroSkipped > 0) notes.push(`${zeroSkipped} zero`);
    if (nonLeafSkipped > 0) notes.push(`${nonLeafSkipped} non-CDT1-leaf`);
    aoa.push([
      blockName, krPath, '', '', '', '', '', '', '',
      `(${notes.join(', ')} hidden)`, 'hidden', 0,
    ]);
  }
  aoa.push([
    `${blockName} SUBTOTAL`, '', '', '', '', '', '', '', '',
    '(TER+AST+SMI+VIS)', 'direct sum', directSum,
  ]);
  aoa.push([
    `${blockName} SUBTOTAL`, '', '', '', '', '', '', '', '',
    '(SAP+HQ1+HQ2+MGM)', 'HQ pool sum', hqSum,
  ]);
  aoa.push([]);
}

// ─── Sheet 3: Drivers ───────────────────────────────────────────────────

function buildDriversSheet(trace: import('./types').VentureWaterfallTrace): XLSX.WorkSheet {
  const aoa: unknown[][] = [];
  aoa.push([`Drivers — Period ${trace.period}`]);
  aoa.push([]);
  aoa.push(['Driver', 'TER', 'AST', 'SMI', 'VIS', 'Sum', 'Source', 'Note']);

  const d = trace.drivers;
  if (d.HC) {
    aoa.push(['HC (headcount)', d.HC.TER, d.HC.AST, d.HC.SMI, d.HC.VIS,
              d.HC.TER + d.HC.AST + d.HC.SMI + d.HC.VIS,
              'Driver_Allocation.xlsx', 'Raw input']);
  }
  if (d.PBC) {
    aoa.push(['PBC (HC / sum)', d.PBC.TER, d.PBC.AST, d.PBC.SMI, d.PBC.VIS,
              d.PBC.TER + d.PBC.AST + d.PBC.SMI + d.PBC.VIS,
              'derived', 'PBC[v] = HC[v] / Σ HC']);
  }
  if (d.PBR) {
    aoa.push(['PBR (HN-only)', d.PBR.TER, d.PBR.AST, d.PBR.SMI, d.PBR.VIS,
              d.PBR.TER + d.PBR.AST + d.PBR.SMI + d.PBR.VIS,
              'derived', 'SG ventures excluded; used for RNT']);
  }
  if (d.PBIS) {
    aoa.push(['PBIS (hard input)', d.PBIS.TER, d.PBIS.AST, d.PBIS.SMI, d.PBIS.VIS,
              d.PBIS.TER + d.PBIS.AST + d.PBIS.SMI + d.PBIS.VIS,
              'Driver_Allocation.xlsx', 'Used for TESE; fallback PBC if empty']);
  } else {
    aoa.push(['PBIS', '', '', '', '', '', 'fallback PBC', 'PBIS empty for this period']);
  }
  if (d.PBCP) {
    aoa.push(['PBCP (hard input)', d.PBCP.TER, d.PBCP.AST, d.PBCP.SMI, d.PBCP.VIS,
              d.PBCP.TER + d.PBCP.AST + d.PBCP.SMI + d.PBCP.VIS,
              'Driver_Allocation.xlsx', 'Framework ready (not wired in v3)']);
  } else {
    aoa.push(['PBCP', '', '', '', '', '', '—', 'Not used in v3']);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  // Format ratio rows as %
  for (let r = 3; r < aoa.length; r++) {
    const row = aoa[r];
    if (!row) continue;
    const label = String(row[0] ?? '');
    if (label.startsWith('PBC') || label.startsWith('PBR') || label.startsWith('PBIS') || label.startsWith('PBCP')) {
      for (let c = 1; c <= 5; c++) setNumberFormat(ws, c, r + 1, PCT_FMT);
    } else if (label.startsWith('HC')) {
      for (let c = 1; c <= 5; c++) setNumberFormat(ws, c, r + 1, NUM_FMT);
    }
  }
  ws['!cols'] = [
    { wch: 22 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 },
    { wch: 22 }, { wch: 50 },
  ];
  return ws;
}

// ─── Sheet 4: Summary ───────────────────────────────────────────────────

function buildSummarySheet(trace: import('./types').VentureWaterfallTrace): XLSX.WorkSheet {
  const aoa: unknown[][] = [];
  aoa.push([`PL Allocation Summary — Period ${trace.period}`]);
  aoa.push([]);
  aoa.push(['', 'TER', 'AST', 'SMI', 'VIS', 'Total']);
  aoa.push(['GI',
    trace.GI.TER, trace.GI.AST, trace.GI.SMI, trace.GI.VIS,
    trace.GI.TER + trace.GI.AST + trace.GI.SMI + trace.GI.VIS,
  ]);

  const stepByLevel = (lvl: WaterfallStep['level']) => trace.steps.find(s => s.level === lvl);

  /** Emit one row showing only direct values (PNL/TT or sub-step). */
  const emitDirect = (label: string, step: WaterfallStep) => {
    aoa.push([label,
      step.direct.TER, step.direct.AST, step.direct.SMI, step.direct.VIS,
      step.direct.TER + step.direct.AST + step.direct.SMI + step.direct.VIS,
    ]);
  };

  /** Emit one row showing only HQ allocation values (HQ pool × share). */
  const emitHQAlloc = (label: string, step: WaterfallStep) => {
    aoa.push([label,
      step.hqAllocated.TER, step.hqAllocated.AST, step.hqAllocated.SMI, step.hqAllocated.VIS,
      step.hqAllocated.TER + step.hqAllocated.AST + step.hqAllocated.SMI + step.hqAllocated.VIS,
    ]);
  };

  /** Emit the result row (PL2..PL7 final). */
  const emitResult = (label: string, lvl: 'PL2'|'PL3'|'PL4'|'PL5'|'PL6'|'PL7') => {
    const pl = trace.finalPL[lvl];
    aoa.push([label, pl.TER, pl.AST, pl.SMI, pl.VIS, pl.TER + pl.AST + pl.SMI + pl.VIS]);
  };

  // ─── PL2: OMC + CAC-OTH direct (HQ pools kept for PL6 redistribution) ───
  const omc = stepByLevel('PL2');
  if (omc) {
    const hqNote = omc.hqPool !== 0 ? ` [HQ pool ${omc.hqPool.toFixed(2)} kept for PL6]` : '';
    emitDirect(`− OMC + CAC-OTH direct${hqNote}`, omc);
  }
  emitResult('PL2 = GI − OMC − CAC-OTH', 'PL2');

  // ─── PL3: TESE (direct + HQ alloc via PBIS/PBC) ───
  const tese = stepByLevel('PL3');
  if (tese) {
    emitDirect('− TESE direct', tese);
    emitHQAlloc(`− TESE HQ × ${tese.driver}  [pool ${tese.hqPool.toFixed(2)} redistributed]`, tese);
  }
  emitResult('PL3', 'PL3');

  // ─── PL4: PPS (PNL, HQ dropped) ───
  const pps = stepByLevel('PL4');
  if (pps) {
    const hqNote = pps.hqPool !== 0 ? ` [HQ pool ${pps.hqPool.toFixed(2)} dropped — PNL]` : '';
    emitDirect(`− PPS direct${hqNote}`, pps);
  }
  emitResult('PL4', 'PL4');

  // ─── PL5: COMP (PBC) + COS-OPS-OTH (PBIS) — multiple cost blocks ───
  const pl5Comp = stepByLevel('PL5-COMP');
  if (pl5Comp) {
    emitDirect('− COMP direct', pl5Comp);
    emitHQAlloc(`− COMP HQ × ${pl5Comp.driver}  [pool ${pl5Comp.hqPool.toFixed(2)} redistributed]`, pl5Comp);
  }
  const pl5Cos = stepByLevel('PL5-COS_OPS_OTH');
  if (pl5Cos) {
    emitDirect('− COS-OPS-OTH direct', pl5Cos);
    emitHQAlloc(`− COS-OPS-OTH HQ × ${pl5Cos.driver}  [pool ${pl5Cos.hqPool.toFixed(2)} redistributed]`, pl5Cos);
  }
  emitResult('PL5', 'PL5');

  // ─── PL6: 2 sub-steps — venture-direct (HQ kept for PL7) + OMC HQ × PBC ───
  const pl6Direct = stepByLevel('PL6-DIRECT');
  if (pl6Direct) {
    emitDirect(`− AVHR+GAC+CPX direct  [HQ pool ${pl6Direct.hqPool.toFixed(2)} kept for PL7]`, pl6Direct);
  }
  const pl6OmcHq = stepByLevel('PL6-OMC_HQ');
  if (pl6OmcHq) {
    emitHQAlloc(`− OMC + CAC-OTH HQ × ${pl6OmcHq.driver}  [pool ${pl6OmcHq.hqPool.toFixed(2)} redistributed]`, pl6OmcHq);
  }
  emitResult('PL6', 'PL6');

  // ─── PL7: 4 HQ sub-pools (each contributes; result line shows sum) ───
  const pl7Avhr = stepByLevel('PL7-AVHR_HQ');
  const pl7Rnt = stepByLevel('PL7-RNT_HQ');
  const pl7Gac = stepByLevel('PL7-GAC_other_HQ');
  const pl7Cpx = stepByLevel('PL7-CPX_HQ');
  if (pl7Avhr) emitHQAlloc(`− AVHR HQ × ${pl7Avhr.driver}  [pool ${pl7Avhr.hqPool.toFixed(2)}]`, pl7Avhr);
  if (pl7Rnt) emitHQAlloc(`− RNT HQ × ${pl7Rnt.driver}  [pool ${pl7Rnt.hqPool.toFixed(2)}]`, pl7Rnt);
  if (pl7Gac) emitHQAlloc(`− GAC_other HQ × ${pl7Gac.driver}  [pool ${pl7Gac.hqPool.toFixed(2)}]`, pl7Gac);
  if (pl7Cpx) emitHQAlloc(`− CPX HQ × ${pl7Cpx.driver}  [pool ${pl7Cpx.hqPool.toFixed(2)}]`, pl7Cpx);
  emitResult('PL7 (EBT)', 'PL7');

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  for (let r = 3; r < aoa.length; r++) {
    for (let c = 1; c <= 5; c++) setNumberFormat(ws, c, r + 1, NUM_FMT);
  }
  ws['!cols'] = [
    { wch: 36 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 14 },
  ];
  return ws;
}

// ─── Sheet 5: Unassigned_KR (cost rows NOT covered by any cost block) ────
//
// Scans all CDT1-leaf rows in PD221 (CDT1 ∈ ventures/HQ, CDT2/3/4 empty).
// For each row, determines its KR "leaf path" (longest sequence of
// non-empty KR codes starting at KR1). If that path doesn't equal any
// cost block's krParts in COST_BLOCKS (or GI), the row is "unassigned" —
// engine reads zero from it. Group by KR path so user can decide which
// new cost blocks to add.

function buildUnassignedSheet(
  pd221: ConsolidationSheet,
  period: string,
  periodCol: number,
): XLSX.WorkSheet {
  // Build set of "assigned" KR paths from current cost-blocks.ts.
  const assignedPaths = new Set<string>();
  for (const spec of Object.values(COST_BLOCKS)) {
    assignedPaths.add(spec.krParts.join('|'));
  }
  assignedPaths.add(GI_KR_PARTS.join('|'));

  // Aggregate unassigned CDT1-leaf rows by KR leaf path.
  interface Bucket {
    krPath: string[];
    rows: number[];           // PD221 data-row indices
    cdt1Set: Set<string>;
    sumAtPeriod: number;
  }
  const buckets = new Map<string, Bucket>();

  for (let r = 0; r < pd221.data.length; r++) {
    const row = pd221.data[r];
    if (!isCDT1Leaf(row)) continue;
    const cdt1 = String(row[APR_COL.CDT1] ?? '').trim();
    if (!(VENTURES as readonly string[]).includes(cdt1)
        && !(HQ_CODES as readonly string[]).includes(cdt1)) continue;
    // Extract leaf KR path (KR1..KRn where KR{n+1} is empty).
    const krPath: string[] = [];
    for (let i = 0; i < 8; i++) {
      const v = String(row[APR_COL.KR1 + i] ?? '').trim();
      if (v === '') break;
      krPath.push(v);
    }
    if (krPath.length === 0) continue;  // KR1 empty = CDT0 total, skip
    const key = krPath.join('|');
    if (assignedPaths.has(key)) continue;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { krPath, rows: [], cdt1Set: new Set(), sumAtPeriod: 0 };
      buckets.set(key, bucket);
    }
    bucket.rows.push(r);
    bucket.cdt1Set.add(cdt1);
    const v = row[periodCol];
    if (typeof v === 'number') bucket.sumAtPeriod += v;
  }

  const aoa: unknown[][] = [];
  aoa.push([
    `Unassigned KR Paths — CDT1-leaf rows NOT used by any cost block (period ${period}).`,
  ]);
  aoa.push([
    'These costs are silently dropped from the PL waterfall. Review each row, decide whether',
    'to add it as a new cost block (assign to a PL level + driver), or confirm it should stay excluded.',
  ]);
  aoa.push([]);
  aoa.push([
    'KR Path', 'KR1', 'KR2', 'KR3', 'KR4', 'KR5', 'KR6', 'KR7', 'KR8',
    '# Rows', 'CDT1 entities', `${period} Sum (col ${excelColLetter(periodCol)})`,
    'First PD221 Row#', 'Suggested PL / driver',
  ]);

  // Sort buckets by absolute sum descending (largest unassigned first).
  const sorted = [...buckets.values()].sort(
    (a, b) => Math.abs(b.sumAtPeriod) - Math.abs(a.sumAtPeriod),
  );

  for (const b of sorted) {
    const kr = [0, 1, 2, 3, 4, 5, 6, 7].map(i => b.krPath[i] ?? '');
    aoa.push([
      b.krPath.join('-'),
      ...kr,
      b.rows.length,
      [...b.cdt1Set].sort().join(' '),
      b.sumAtPeriod,
      b.rows[0] + 8,  // Excel row of first occurrence
      suggestPLDriver(b.krPath),
    ]);
  }

  if (sorted.length === 0) {
    aoa.push(['(no unassigned KR paths — every CDT1-leaf cost row is consumed by a cost block)']);
  } else {
    aoa.push([]);
    aoa.push([`Total unassigned paths: ${sorted.length}`]);
    const grandSum = sorted.reduce((s, b) => s + b.sumAtPeriod, 0);
    aoa.push([`Grand total cost at ${period}: ${grandSum.toFixed(2)} (these will not flow into PL2..PL7)`]);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  // Format sum column as number
  for (let r = 5; r < aoa.length; r++) {
    setNumberFormat(ws, 11, r + 1, NUM_FMT);
  }
  ws['!cols'] = [
    { wch: 32 },
    { wch: 6 }, { wch: 6 }, { wch: 6 }, { wch: 6 }, { wch: 6 }, { wch: 6 }, { wch: 6 }, { wch: 6 },
    { wch: 7 }, { wch: 28 }, { wch: 16 }, { wch: 12 }, { wch: 38 },
  ];
  return ws;
}

/** Heuristic suggestion for which PL level + driver the unassigned block belongs to.
 *  Based on the top-level KR structure observed in PRM Illustration. */
function suggestPLDriver(krPath: string[]): string {
  const [k1, k2, k3, k4] = krPath;
  if (k1 === 'BAC' && k2 === 'OPX' && k3 === 'CAC') return 'PL6/PL7 candidate (AVHR family); driver=PBC';
  if (k1 === 'BAC' && k2 === 'OPX' && k3 === 'GAC') return 'PL6/PL7 candidate (GAC family); driver=PBC';
  if (k1 === 'BAC' && k2 === 'OPX' && k3 === 'COS') return 'PL4/PL5 candidate (COS family); driver=PNL or PBC?';
  if (k1 === 'BAC' && k2 === 'CPX') return 'PL6/PL7 candidate (CPX family); driver=PBC';
  if (k1 === 'BAC' && k2 === 'OTH') return 'PL5 candidate (BAC-OTH/COMP family); driver=PBC';
  if (k1 === 'GI') return 'GI-side (revenue)';
  if (k1 === 'KRF') return 'PRM root marker (skip)';
  void k4;
  return '?';
}

/** Convert 0-based column index to Excel letter (e.g., 0 -> 'A', 132 -> 'EC'). */
function excelColLetter(idx0: number): string {
  let n = idx0 + 1;
  let out = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

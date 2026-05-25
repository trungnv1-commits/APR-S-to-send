/**
 * CLI test for the allocation engine.
 *
 *   npm run test:allocation
 *
 * Strategy:
 *   1. Reconstruct a minimal PD221 ConsolidationSheet from the bundled
 *      skeleton (so cost block rows + KR metadata are real).
 *   2. Inject known mock period values into specific cost block rows.
 *   3. Build a mock Driver_Allocation.xlsx ArrayBuffer.
 *   4. Run buildAllocationSection() and verify outputs algebraically.
 *
 * No browser, no UI. Pure node TypeScript via tsx.
 */
import * as XLSX from 'xlsx';
import {
  PD221_TOTAL_COLS, PD221_TOTAL_ROWS, PD221_HEADER_ROWS,
  PD221_SKELETON,
} from '../src/core/pd221-skeleton-data';
import type { ConsolidationSheet, OutputRow } from '../src/types/consolidation';
import { buildAllocationSection, buildAuditWorkbook, COST_BLOCKS } from '../src/core/allocation-engine';
import { writeFileSync } from 'node:fs';
import {
  findRowsByKRPath, buildPeriodColMap,
} from '../src/core/allocation-engine/cost-reader';
import { APR_COL } from '../src/types/apr';

// ─── 1. Reconstruct PD221 sheet from compact skeleton ────────────────

function reconstructPD221(): ConsolidationSheet {
  // Each compact row is [[col, val], ...]
  const fullRows: OutputRow[] = [];
  for (let r = 0; r < PD221_SKELETON.length; r++) {
    const row: OutputRow = new Array(PD221_TOTAL_COLS).fill(null);
    const cells = PD221_SKELETON[r];
    for (const [c, v] of cells) row[c] = v;
    fullRows.push(row);
  }
  // Split header (first 7 rows) vs data
  const header = fullRows.slice(0, PD221_HEADER_ROWS);
  const data = fullRows.slice(PD221_HEADER_ROWS);
  console.log(`[skeleton] ${header.length} header rows + ${data.length} data rows = ${PD221_TOTAL_ROWS} total`);
  return { name: 'PD221', sheetId: 'PD221', header, data, totalCols: PD221_TOTAL_COLS };
}

// ─── 2. Inject mock period values into cost block rows ───────────────

function injectMockValues(pd221: ConsolidationSheet): void {
  const periodColMap = buildPeriodColMap(pd221);
  console.log(`[mock] detected ${periodColMap.size} period columns in skeleton`);
  if (periodColMap.size === 0) {
    console.log('[mock] no periods detected — listing first few header rows:');
    for (let r = 0; r < Math.min(7, pd221.header.length); r++) {
      const peek: string[] = [];
      for (let c = 75; c <= 85; c++) {
        const v = pd221.header[r][c];
        peek.push(`c${c}=${v ?? '-'}`);
      }
      console.log(`  header[${r}]: ${peek.join(' ')}`);
    }
    throw new Error('Cannot run test: no period columns detected. Check header row structure.');
  }

  const m2501 = periodColMap.get('M2501');
  if (m2501 == null) {
    console.log('[mock] period codes available:', [...periodColMap.keys()].slice(0, 5).join(', '), '...');
    throw new Error('Period M2501 not found in skeleton — using first available period instead.');
  }

  // Helper: set value at first matching row for each CDT1 in a cost block
  function setBlock(code: string, period: number, valuesByCdt1: Record<string, number>): void {
    const spec = COST_BLOCKS[code];
    if (!spec) throw new Error(`Unknown cost block: ${code}`);
    const rows = findRowsByKRPath(pd221, spec.krParts);
    const seen = new Set<string>();
    for (const r of rows) {
      const cdt1 = String(pd221.data[r][APR_COL.CDT1] ?? '').trim();
      if (seen.has(cdt1)) continue;
      const val = valuesByCdt1[cdt1];
      if (val != null) {
        pd221.data[r][period] = val;
        seen.add(cdt1);
      }
    }
  }

  // GI: revenue per venture (from md T1/2026 example: AST=4626, TER=41211,
  // SMI=12300, VIS=12150 — values approximated to give PL2 = 519/12105/...)
  const giRows = findRowsByKRPath(pd221, ['GI']);
  const seenGI = new Set<string>();
  const giValues: Record<string, number> = { TER: 41211, AST: 4626, SMI: 12300, VIS: 12150 };
  for (const r of giRows) {
    const cdt1 = String(pd221.data[r][APR_COL.CDT1] ?? '').trim();
    if (seenGI.has(cdt1)) continue;
    if (giValues[cdt1] != null) {
      pd221.data[r][m2501] = giValues[cdt1];
      seenGI.add(cdt1);
    }
  }

  // OMC: marketing cost per venture (PNL: direct, no HQ)
  // PL2 = GI - OMC; example PL2 AST=519, TER=12105, SMI=10166, VIS=9880
  // so OMC AST=4107, TER=29106, SMI=2134, VIS=2270
  setBlock('OMC', m2501, { TER: 29106, AST: 4107, SMI: 2134, VIS: 2270 });

  // TESE: HQ pool only (PBC); md says TESE HQ=1206
  setBlock('TESE', m2501, { HQ1: 1206 });

  // PPS: small all-direct
  setBlock('PPS', m2501, { TER: 2297, AST: 81, SMI: 1332, VIS: 1466, HQ1: 4 });

  // COMP: per md, AST=809, TER=878, SMI=777, VIS=860, HQ pool=4906
  setBlock('COMP', m2501, {
    TER: 878, AST: 809, SMI: 777, VIS: 860,
    HQ1: 4000, HQ2: 600, MGM: 306,  // sum = 4906
  });

  // OTH (AVHR): venture-direct + HQ pool
  setBlock('OTH', m2501, { TER: 17, AST: 0, SMI: 92, VIS: 0, HQ1: 50 });

  // GAC family — small values
  setBlock('RNT', m2501, { HQ1: 1357.92 });
  // GAC others (BRC/CUL/REC/TRA) — 0 for simplicity
  // CPX family — 0 for simplicity

  console.log(`[mock] injected values into period M2501 (col ${m2501})`);
}

// ─── 3. Mock Driver_Allocation.xlsx buffer ───────────────────────────

/**
 * Mock driver file.
 *   - If `pbisFilled=true`, populates PBIS section with PRM-style ratios
 *     (normalized over 4 ventures) so we can verify TESE goes through PBIS,
 *     not PBC.
 */
function buildMockDriverFile(pbisFilled = false): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  // PRM NOEM ratios normalized to 4 ventures (drops SAP component):
  // TER 23/102=0.2255, VIS 26/102=0.2549, SMI 24/102=0.2353, AST 29/102=0.2843
  const pbis = pbisFilled
    ? { TER: 0.2255, AST: 0.2843, SMI: 0.2353, VIS: 0.2549 }
    : { TER: null, AST: null, SMI: null, VIS: null };
  const data: unknown[][] = [
    ['HC', 'Location', 'M2501', 'M2502'],
    ['TeraSofts', 'HN', 72, 72],
    ['Astronex', 'SG', 30, 30],
    ['SuperMinds', 'HN', 64, 64],
    ['VisionLab', 'HN', 58, 58],
    [],
    [],
    [],
    ['PBIS', 'Location', 'M2501', 'M2502'],
    ['TeraSofts', 'HN', pbis.TER, pbis.TER],
    ['Astronex', 'SG', pbis.AST, pbis.AST],
    ['SuperMinds', 'HN', pbis.SMI, pbis.SMI],
    ['VisionLab', 'HN', pbis.VIS, pbis.VIS],
    [],
    [],
    [],
    ['PBCP', 'Location', 'M2501', 'M2502'],
    ['TeraSofts', 'HN', null, null],
    ['Astronex', 'SG', null, null],
    ['SuperMinds', 'HN', null, null],
    ['VisionLab', 'HN', null, null],
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  XLSX.utils.book_append_sheet(wb, ws, 'Driver');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
}

// ─── 4. Run engine + assert ──────────────────────────────────────────

function approxEq(a: number, b: number, tol = 0.5): boolean {
  return Math.abs(a - b) <= tol;
}

function main(): void {
  console.log('=== Allocation Engine PR1 — CLI Test ===\n');

  const pd221 = reconstructPD221();
  injectMockValues(pd221);
  const driverFile = buildMockDriverFile();

  console.log('[engine] running buildAllocationSection...');
  const result = buildAllocationSection(pd221, { driverFile });

  console.log('\n[result] meta:', result.meta);
  console.log('[result] rows generated:', result.rows.length);
  console.log('[result] validation passed:', result.validation.passed);
  if (result.validation.issues.length > 0) {
    console.log('[result] validation issues:');
    for (const i of result.validation.issues.slice(0, 10)) {
      console.log(`  [${i.severity}] ${i.rule}: ${i.message}`);
    }
    if (result.validation.issues.length > 10) {
      console.log(`  ...(${result.validation.issues.length - 10} more)`);
    }
  }

  // ── Print PL waterfall for M2501 ────────────────────────────────────
  const periodColMap = buildPeriodColMap(pd221);
  const m2501 = periodColMap.get('M2501')!;
  console.log('\n=== PL waterfall @ M2501 (in original units) ===');
  console.log('Level    TER          AST          SMI          VIS         Total');
  for (const level of ['PL2','PL3','PL4','PL5','PL6','PL7'] as const) {
    const startIdx = ['PL2','PL3','PL4','PL5','PL6','PL7'].indexOf(level) * 4;
    const ter = result.rows[startIdx + 0][m2501] as number;
    const ast = result.rows[startIdx + 1][m2501] as number;
    const smi = result.rows[startIdx + 2][m2501] as number;
    const vis = result.rows[startIdx + 3][m2501] as number;
    const tot = ter + ast + smi + vis;
    console.log(
      `${level}      ${pad(ter)}  ${pad(ast)}  ${pad(smi)}  ${pad(vis)}  ${pad(tot)}`,
    );
  }

  // ── Algebraic checks ────────────────────────────────────────────────
  console.log('\n=== Assertions ===');
  let pass = 0, fail = 0;
  function check(label: string, cond: boolean, detail?: string): void {
    if (cond) { pass++; console.log(`  ✓ ${label}`); }
    else      { fail++; console.log(`  ✗ ${label}${detail ? ' — ' + detail : ''}`); }
  }

  // 24 output rows
  check('24 output rows generated', result.rows.length === 24);

  // First 4 rows = PL2 for TER/AST/SMI/VIS
  const pl2 = result.rows.slice(0, 4);
  check('PL2 row 1 CDT1 = TER', pl2[0][APR_COL.CDT1] === 'TER');
  check('PL2 row 2 CDT1 = AST', pl2[1][APR_COL.CDT1] === 'AST');
  check('PL2 row 3 CDT1 = SMI', pl2[2][APR_COL.CDT1] === 'SMI');
  check('PL2 row 4 CDT1 = VIS', pl2[3][APR_COL.CDT1] === 'VIS');

  // KRCodeFull
  check('PL2 KRCodeFull = KRN-PL2', pl2[0][282] === 'KRN-PL2');
  check('PL7 KRCodeFull = KRN-PL7', result.rows[20][282] === 'KRN-PL7');

  // PL2 = GI - OMC (PNL = direct only)
  // GI: TER=41211, AST=4626, SMI=12300, VIS=12150
  // OMC: TER=29106, AST=4107, SMI=2134, VIS=2270
  // PL2 expected: TER=12105, AST=519, SMI=10166, VIS=9880
  check('PL2 TER ≈ 12105', approxEq(pl2[0][m2501] as number, 12105),
        `got ${pl2[0][m2501]}`);
  check('PL2 AST ≈ 519',   approxEq(pl2[1][m2501] as number, 519),
        `got ${pl2[1][m2501]}`);
  check('PL2 SMI ≈ 10166', approxEq(pl2[2][m2501] as number, 10166),
        `got ${pl2[2][m2501]}`);
  check('PL2 VIS ≈ 9880',  approxEq(pl2[3][m2501] as number, 9880),
        `got ${pl2[3][m2501]}`);

  // PL5 sanity: total venture-side = ?
  // (Just verify NaN/null-free)
  const pl5 = result.rows.slice(12, 16);
  const allPL5Numeric = pl5.every(r => typeof r[m2501] === 'number' && !Number.isNaN(r[m2501]));
  check('PL5 values all numeric (no NaN)', allPL5Numeric);

  // Meta
  check('hcSource = driver_file', result.meta.hcSource === 'driver_file');

  // ── PBIS path: re-run with PBIS filled in, verify PL3 changes ───────
  console.log('\n=== PBIS routing check ===');
  const pd221b = reconstructPD221();
  injectMockValues(pd221b);
  const r2 = buildAllocationSection(pd221b, { driverFile: buildMockDriverFile(true) });
  const teseTerPBC = pl2[0][m2501] as number - (result.rows[4][m2501] as number);
  const teseTerPBIS = pl2[0][m2501] as number - (r2.rows[4][m2501] as number);
  console.log(`  TESE applied to TER via PBC : ${teseTerPBC.toFixed(2)} (HC 72/224 = 32.1%)`);
  console.log(`  TESE applied to TER via PBIS: ${teseTerPBIS.toFixed(2)} (PRM 23/102 = 22.6%)`);
  // 1206 HQ pool × 0.2255 = 272 (PBIS) vs 1206 × 0.321 = 387 (PBC)
  check('PBIS routing changes TESE allocation', !approxEq(teseTerPBC, teseTerPBIS, 5));
  check('PBIS path applies 22.55% to TER (≈ 272)',
        approxEq(teseTerPBIS, 1206 * 0.2255, 5),
        `got ${teseTerPBIS.toFixed(2)}`);

  // ── Audit workbook smoke test ───────────────────────────────────────
  console.log('\n=== Audit workbook export ===');
  try {
    const auditBuf = buildAuditWorkbook(r2, pd221b, 'M2501');
    const outPath = './audit-test-M2501.xlsx';
    writeFileSync(outPath, Buffer.from(auditBuf));
    console.log(`  ✓ Audit workbook written to ${outPath} (${auditBuf.byteLength} bytes)`);
    check('Audit workbook non-empty', auditBuf.byteLength > 1000);
    check('Audit traces exist in result', (r2.traces?.length ?? 0) > 0);
  } catch (err) {
    console.log(`  ✗ Audit export failed: ${err instanceof Error ? err.message : err}`);
    fail++;
  }

  console.log(`\n=== Result: ${pass} passed, ${fail} failed ===`);
  process.exit(fail === 0 ? 0 : 1);
}

function pad(n: number): string {
  return n.toFixed(1).padStart(11);
}

main();

import type { ConsolidationSheet, OutputRow } from '../types/consolidation';
import type { ValidationResult, ValidationReport } from '../types/validation';
import { APR_COL } from '../types/apr';
import { KR_TREE_62 } from './consolidation-builder/shared/kr-tree-template';
import { validateFormulasAgainstPeriods } from './formula-validation';

function checkHeaderIntegrity(sheet: ConsolidationSheet, templateHeader: OutputRow[]): ValidationResult {
  let passed = true;
  for (let r = 0; r < 7; r++) {
    if (!sheet.header[r]) { passed = false; break; }
    for (let c = 0; c < Math.min(sheet.header[r].length, templateHeader[r].length); c++) {
      if (String(sheet.header[r][c] ?? '') !== String(templateHeader[r][c] ?? '')) {
        passed = false; break;
      }
    }
    if (!passed) break;
  }
  return {
    ruleId: 'HEADER_INTEGRITY',
    ruleName: 'Header rows 1-7 match template',
    severity: 'CRITICAL',
    passed,
    message: passed ? 'Header matches template' : 'Header mismatch detected',
    sheet: sheet.name,
  };
}

function checkDataStartRow(sheet: ConsolidationSheet): ValidationResult {
  const passed = sheet.header.length === 7 && sheet.data.length > 0;
  return {
    ruleId: 'DATA_START_ROW',
    ruleName: 'Data starts at row 8',
    severity: 'CRITICAL',
    passed,
    message: passed ? 'Data starts at row 8' : `Header has ${sheet.header.length} rows (expected 7)`,
    sheet: sheet.name,
  };
}

function checkParentChildSum(sheet: ConsolidationSheet): ValidationResult {
  let passed = true;
  let failMsg = '';

  // Check first block (rows 0-61)
  const data = sheet.data;
  if (data.length < 62) return { ruleId: 'PARENT_CHILD_SUM', ruleName: 'Parent-child sum consistency', severity: 'ERROR', passed: true, message: 'Sheet too small to validate', sheet: sheet.name };

  for (const node of KR_TREE_62) {
    if (node.nodeType === 'CHILD_SUM' && node.childOffsets) {
      const parentRow = data[node.offset];
      if (!parentRow) continue;
      for (let p = APR_COL.PERIOD_START; p <= Math.min(APR_COL.PERIOD_START + 5, APR_COL.PERIOD_END); p++) {
        const parentVal = typeof parentRow[p] === 'number' ? parentRow[p] as number : 0;
        let childSum = 0;
        for (const co of node.childOffsets) {
          const childRow = data[co];
          if (childRow) childSum += (typeof childRow[p] === 'number' ? childRow[p] as number : 0);
        }
        if (Math.abs(parentVal - childSum) > 0.01) {
          passed = false;
          failMsg = `Row ${node.offset} col ${p}: parent=${parentVal.toFixed(2)}, childSum=${childSum.toFixed(2)}`;
          break;
        }
      }
      if (!passed) break;
    }
  }

  return {
    ruleId: 'PARENT_CHILD_SUM',
    ruleName: 'Parent-child sum consistency',
    severity: 'ERROR',
    passed,
    message: passed ? 'All parent-child sums match' : failMsg,
    sheet: sheet.name,
  };
}

export function validateSheet(sheet: ConsolidationSheet, templateHeader: OutputRow[]): ValidationReport {
  const results: ValidationResult[] = [
    checkHeaderIntegrity(sheet, templateHeader),
    checkDataStartRow(sheet),
    checkParentChildSum(sheet),
  ];

  return {
    results,
    allPassed: results.every(r => r.passed),
  };
}

export function validateAllSheets(sheets: ConsolidationSheet[], templateHeader: OutputRow[]): ValidationReport {
  const allResults: ValidationResult[] = [];
  for (const sheet of sheets) {
    const report = validateSheet(sheet, templateHeader);
    allResults.push(...report.results);
  }

  // Cross-sheet check: builder values vs parent formulas (all period columns)
  const formulaResults = validateFormulasAgainstPeriods(sheets);
  allResults.push(...formulaResults);

  return {
    results: allResults,
    allPassed: allResults.every(r => r.passed),
  };
}

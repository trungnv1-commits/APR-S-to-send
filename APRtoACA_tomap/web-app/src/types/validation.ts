export type ValidationSeverity = 'CRITICAL' | 'ERROR' | 'WARNING';

export interface ValidationResult {
  ruleId: string;
  ruleName: string;
  severity: ValidationSeverity;
  passed: boolean;
  message: string;
  sheet?: string;
  row?: number;
  col?: number;
}

export interface ValidationReport {
  results: ValidationResult[];
  allPassed: boolean;
}

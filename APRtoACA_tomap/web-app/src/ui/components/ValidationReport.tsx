import { CheckCircle, AlertTriangle, XCircle } from 'lucide-react';
import type { ValidationReport as Report } from '../../types/validation';

interface ValidationReportProps {
  report: Report | null;
}

export function ValidationReport({ report }: ValidationReportProps) {
  if (!report) return null;

  const critical = report.results.filter(r => r.severity === 'CRITICAL' && !r.passed);
  const errors = report.results.filter(r => r.severity === 'ERROR' && !r.passed);
  const passed = report.results.filter(r => r.passed);

  return (
    <div className="bg-white border rounded-lg p-6 space-y-3">
      <div className="flex items-center gap-2">
        <h3 className="text-lg font-semibold">Validation</h3>
        {report.allPassed ? (
          <span className="bg-green-100 text-green-800 text-xs px-2 py-0.5 rounded-full">All Passed</span>
        ) : (
          <span className="bg-red-100 text-red-800 text-xs px-2 py-0.5 rounded-full">Issues Found</span>
        )}
      </div>

      {critical.length > 0 && (
        <div className="space-y-1">
          {critical.map((r, i) => (
            <div key={i} className="flex items-start gap-2 text-sm text-red-700 bg-red-50 p-2 rounded">
              <XCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span><strong>[{r.sheet}]</strong> {r.ruleName}: {r.message}</span>
            </div>
          ))}
        </div>
      )}

      {errors.length > 0 && (
        <div className="space-y-1">
          {errors.map((r, i) => (
            <div key={i} className="flex items-start gap-2 text-sm text-orange-700 bg-orange-50 p-2 rounded">
              <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span><strong>[{r.sheet}]</strong> {r.ruleName}: {r.message}</span>
            </div>
          ))}
        </div>
      )}

      <div className="text-sm text-green-700">
        <CheckCircle className="h-4 w-4 inline mr-1" />
        {passed.length} checks passed
      </div>
    </div>
  );
}

/**
 * Standalone UI for the Cost Allocation Engine (PR1 sandbox).
 *
 * - Accessible at: http://localhost:5174/#allocation
 * - Does NOT touch the main pipeline UI.
 * - Lets user upload PD221 (from ACA_Output.xlsx) + Driver_Allocation.xlsx,
 *   runs buildAllocationSection() in browser, displays results.
 */
import { useState, useCallback, useMemo } from 'react';
import { Activity, ArrowLeft, Upload, Play, AlertCircle, CheckCircle, Download } from 'lucide-react';
import * as XLSX from 'xlsx';

import { buildAllocationSection, buildAuditWorkbook } from '@pipeline2/core/allocation-engine';
import type { AllocationResult } from '@pipeline2/core/allocation-engine';
import { buildPeriodColMap } from '@pipeline2/core/allocation-engine/cost-reader';
import type { ConsolidationSheet } from '@pipeline2/types/consolidation';
import { parseWorkbookToPD221 } from './parse-pd221';

const VENTURES = ['TER', 'AST', 'SMI', 'VIS'] as const;
const PL_LEVELS = ['PL2', 'PL3', 'PL4', 'PL5', 'PL6', 'PL7'] as const;
type Venture = typeof VENTURES[number];
type PLLevel = typeof PL_LEVELS[number];

export function AllocationSandbox() {
  const [pd221File, setPD221File] = useState<File | null>(null);
  const [driverFile, setDriverFile] = useState<File | null>(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<AllocationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [periodMap, setPeriodMap] = useState<Map<string, number> | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState<string>('M2601');
  // Cache the parsed PD221 sheet so audit export doesn't have to reparse the upload.
  const [pd221Cache, setPD221Cache] = useState<ConsolidationSheet | null>(null);

  const periodOptions = useMemo(() => {
    if (!periodMap) return [];
    return [...periodMap.keys()];
  }, [periodMap]);

  const handleRun = useCallback(async () => {
    if (!pd221File) { setError('Please upload a PD221 / ACA workbook'); return; }
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const pd221Buf = await pd221File.arrayBuffer();
      const pd221 = parseWorkbookToPD221(pd221Buf);
      const driverBuf = driverFile ? await driverFile.arrayBuffer() : null;
      const r = buildAllocationSection(pd221, { driverFile: driverBuf });
      setResult(r);
      setPD221Cache(pd221);
      setPeriodMap(buildPeriodColMap(pd221));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  }, [pd221File, driverFile]);

  const handleDownloadAudit = useCallback(() => {
    if (!result || !pd221Cache) return;
    try {
      const buf = buildAuditWorkbook(result, pd221Cache, selectedPeriod);
      const blob = new Blob([buf], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Allocation_Audit_${selectedPeriod}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [result, pd221Cache, selectedPeriod]);

  const handleDownload = useCallback(() => {
    if (!result) return;
    // Build a small workbook with the 24 allocation rows + header.
    const wb = XLSX.utils.book_new();
    const headers = ['Level', 'Venture', ...periodOptions];
    const rows: unknown[][] = [headers];
    for (let i = 0; i < result.rows.length; i++) {
      const r = result.rows[i];
      const level = PL_LEVELS[Math.floor(i / 4)];
      const venture = VENTURES[i % 4];
      const row: unknown[] = [level, venture];
      for (const p of periodOptions) {
        const colIdx = periodMap?.get(p);
        row.push(colIdx != null ? r[colIdx] : null);
      }
      rows.push(row);
    }
    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'PL_Summary');
    XLSX.writeFile(wb, 'PL_Summary_PR1.xlsx');
  }, [result, periodOptions, periodMap]);

  return (
    <div className="min-h-screen w-full bg-slate-50">
      {/* Top bar */}
      <header className="sticky top-0 z-10 w-full bg-white/90 backdrop-blur border-b border-slate-200">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-gradient-to-br from-amber-500 to-amber-700">
              <Activity className="h-4 w-4 text-white" strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">Allocation Engine Sandbox</div>
              <div className="text-[11px] text-slate-500">PR1 — standalone UI, isolated from main pipeline</div>
            </div>
          </div>
          <a
            href="#"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to pipeline
          </a>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-6 py-10">
        <div className="mb-8">
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
            Cost Allocation Engine
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Upload PD221 sheet + driver inputs · Engine runs entirely in browser ·
            No mutation of main pipeline output
          </p>
        </div>

        {/* Step 1: Upload */}
        <section className="mb-8 grid gap-4 sm:grid-cols-2">
          <FileBox
            label="PD221 / ACA workbook"
            sublabel="Sheet named 'PD221' will be auto-detected"
            file={pd221File}
            onChange={setPD221File}
            accept=".xlsx"
            required
          />
          <FileBox
            label="Driver_Allocation.xlsx (optional)"
            sublabel="HC + PBIS + PBCP — falls back to PPR-NOEM / degraded if missing"
            file={driverFile}
            onChange={setDriverFile}
            accept=".xlsx"
          />
        </section>

        {/* Step 2: Run */}
        <section className="mb-8 flex items-center justify-between rounded-lg border border-slate-200 bg-white p-4">
          <div>
            <div className="text-sm font-semibold text-slate-900">Run engine</div>
            <div className="mt-0.5 text-xs text-slate-500">
              Compute PL2–PL7 across all detected periods (203 max). Browser-side, ~1–3s.
            </div>
          </div>
          <button
            onClick={handleRun}
            disabled={running || !pd221File}
            className="inline-flex items-center gap-2 rounded-md bg-amber-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-amber-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <Play className="h-4 w-4" />
            {running ? 'Computing…' : 'Run allocation'}
          </button>
        </section>

        {/* Error */}
        {error && (
          <div className="mb-6 flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4">
            <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-600" />
            <div>
              <div className="text-sm font-semibold text-rose-900">Engine error</div>
              <div className="mt-0.5 text-xs text-rose-700">{error}</div>
            </div>
          </div>
        )}

        {/* Results */}
        {result && (
          <>
            <ResultMeta result={result} />
            <ValidationPanel result={result} />
            <ResultsTable
              result={result}
              periodMap={periodMap}
              periodOptions={periodOptions}
              selectedPeriod={selectedPeriod}
              onSelectPeriod={setSelectedPeriod}
              onDownload={handleDownload}
              onDownloadAudit={handleDownloadAudit}
            />
          </>
        )}
      </main>

      <footer className="mx-auto mt-12 w-full max-w-6xl border-t border-slate-200 px-6 py-6">
        <div className="text-[11px] text-slate-400">
          Allocation Engine v2.1 (PR1 sandbox) · isolated from main pipeline
        </div>
      </footer>
    </div>
  );
}

// ─── Sub components ───────────────────────────────────────────────────

interface FileBoxProps {
  label: string;
  sublabel: string;
  file: File | null;
  onChange: (f: File | null) => void;
  accept: string;
  required?: boolean;
}

function FileBox({ label, sublabel, file, onChange, accept, required }: FileBoxProps) {
  return (
    <label className={`block cursor-pointer rounded-lg border-2 border-dashed p-5 transition-colors ${
      file ? 'border-emerald-300 bg-emerald-50/50' : 'border-slate-200 bg-white hover:border-slate-300'
    }`}>
      <input
        type="file"
        accept={accept}
        className="sr-only"
        onChange={e => onChange(e.target.files?.[0] ?? null)}
      />
      <div className="flex items-start gap-3">
        <Upload className={`mt-0.5 h-4 w-4 flex-shrink-0 ${file ? 'text-emerald-600' : 'text-slate-400'}`} />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-slate-900">
            {label}{required && <span className="ml-1 text-rose-500">*</span>}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">{sublabel}</div>
          {file && (
            <div className="mt-2 truncate text-xs font-medium text-emerald-700">
              ✓ {file.name} ({(file.size / 1024 / 1024).toFixed(1)} MB)
            </div>
          )}
        </div>
      </div>
    </label>
  );
}

function ResultMeta({ result }: { result: AllocationResult }) {
  const sourceColor = {
    driver_file: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    ppr_noem_fallback: 'text-amber-700 bg-amber-50 border-amber-200',
    no_data: 'text-rose-700 bg-rose-50 border-rose-200',
  }[result.meta.hcSource];
  const sourceLabel = {
    driver_file: 'Driver file',
    ppr_noem_fallback: 'PPR-NOEM fallback',
    no_data: 'No HC data (degraded)',
  }[result.meta.hcSource];

  return (
    <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Stat label="Rows generated" value={result.rows.length.toString()} />
      <Stat label="Periods computed" value={result.meta.periodsComputed.toString()} />
      <Stat
        label="HC source"
        value={sourceLabel}
        badgeClass={sourceColor}
      />
      <Stat
        label="Degraded periods"
        value={result.meta.degradedPeriods.length.toString()}
        badgeClass={result.meta.degradedPeriods.length > 0
          ? 'text-amber-700 bg-amber-50 border-amber-200'
          : undefined}
      />
    </div>
  );
}

function Stat({ label, value, badgeClass }: { label: string; value: string; badgeClass?: string }) {
  return (
    <div className={`rounded-lg border bg-white px-4 py-3 ${badgeClass ?? 'border-slate-200'}`}>
      <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">{label}</div>
      <div className="mt-1 text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function ValidationPanel({ result }: { result: AllocationResult }) {
  const { passed, issues } = result.validation;
  if (issues.length === 0 && passed) {
    return (
      <div className="mb-6 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
        <CheckCircle className="h-4 w-4 text-emerald-600" />
        <span className="text-sm text-emerald-800">All validation rules passed</span>
      </div>
    );
  }
  return (
    <div className={`mb-6 rounded-lg border p-4 ${passed ? 'border-amber-200 bg-amber-50' : 'border-rose-200 bg-rose-50'}`}>
      <div className="text-sm font-semibold">
        {passed ? 'Passed with warnings' : 'Validation failed'} ({issues.length} {issues.length === 1 ? 'issue' : 'issues'})
      </div>
      <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs">
        {issues.slice(0, 20).map((iss, idx) => (
          <li key={idx} className="text-slate-700">
            <span className={`font-mono mr-1.5 ${
              iss.severity === 'CRITICAL' ? 'text-rose-700' :
              iss.severity === 'ERROR' ? 'text-rose-600' : 'text-amber-700'
            }`}>[{iss.severity}]</span>
            <span className="font-medium">{iss.rule}</span>
            {iss.period && <span className="text-slate-500"> @ {iss.period}</span>}: {iss.message}
          </li>
        ))}
        {issues.length > 20 && (
          <li className="text-slate-500">… and {issues.length - 20} more</li>
        )}
      </ul>
    </div>
  );
}

interface ResultsTableProps {
  result: AllocationResult;
  periodMap: Map<string, number> | null;
  periodOptions: string[];
  selectedPeriod: string;
  onSelectPeriod: (p: string) => void;
  onDownload: () => void;
  onDownloadAudit: () => void;
}

function ResultsTable({ result, periodMap, periodOptions, selectedPeriod, onSelectPeriod, onDownload, onDownloadAudit }: ResultsTableProps) {
  const colIdx = periodMap?.get(selectedPeriod);
  const valueOf = (rowIdx: number): number | null => {
    if (colIdx == null) return null;
    const v = result.rows[rowIdx][colIdx];
    return typeof v === 'number' ? v : null;
  };
  const fmt = (n: number | null): string => {
    if (n == null) return '—';
    return n.toLocaleString('en-US', { maximumFractionDigits: 1 });
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 p-4">
        <div className="flex items-center gap-3">
          <div className="text-sm font-semibold text-slate-900">PL Waterfall by Venture</div>
          <select
            value={selectedPeriod}
            onChange={e => onSelectPeriod(e.target.value)}
            className="rounded border border-slate-200 px-2 py-1 text-xs"
          >
            {periodOptions.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onDownloadAudit}
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
            title={`Detailed 4-sheet audit workbook for ${selectedPeriod} with Excel formulas, KR codes, source PD221 row numbers`}
          >
            <Download className="h-3.5 w-3.5" />
            Export Audit ({selectedPeriod})
          </button>
          <button
            onClick={onDownload}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export full PL_Summary.xlsx
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th className="px-4 py-2 text-left font-semibold text-slate-600">Level</th>
              {VENTURES.map(v => (
                <th key={v} className="px-4 py-2 text-right font-semibold text-slate-600">{v}</th>
              ))}
              <th className="px-4 py-2 text-right font-semibold text-slate-600">Total</th>
            </tr>
          </thead>
          <tbody>
            {PL_LEVELS.map((level, levelIdx) => {
              const rowVals = VENTURES.map((_, vIdx) => valueOf(levelIdx * 4 + vIdx));
              const total = rowVals.reduce<number>((s, v) => s + (v ?? 0), 0);
              return (
                <tr key={level} className="border-t border-slate-100">
                  <td className="px-4 py-2 font-mono text-slate-700">{level}</td>
                  {rowVals.map((v, i) => (
                    <td key={i} className={`px-4 py-2 text-right tabular-nums ${
                      v != null && v < 0 ? 'text-rose-600' : 'text-slate-900'
                    }`}>{fmt(v)}</td>
                  ))}
                  <td className="px-4 py-2 text-right font-semibold tabular-nums text-slate-900">{fmt(total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

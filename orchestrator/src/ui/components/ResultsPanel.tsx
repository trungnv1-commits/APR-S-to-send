import { useState } from 'react';
import { Download, CheckCircle2, XCircle, AlertTriangle, ChevronDown, ChevronRight, Info, CloudUpload, Loader2 } from 'lucide-react';
import type { ProcessResult } from '../../api/pipeline1-client';
import { uploadBQDirect } from '../../api/pipeline1-client';
import type { ConsolidationSheet } from '@pipeline2/types/consolidation';
import type { ValidationReport, ValidationResult } from '@pipeline2/types/validation';
import { downloadAllSheets, downloadPD221, downloadSO330, downloadSheet } from '@pipeline2/core/exporter';

const ALL_SHEETS = [
  'APR4120-GI-PLA', 'APR4120-OMC-PLA', 'APR4120-OMC-CFA',
  'APR4120-TESE-PLA', 'APR4120-PPS-PLA', 'APR4120-NHR-PLA',
  'APR4120-GI-CFA', 'APR4120-NHR-CFA', 'APR4110-HR-CFA',
  'APR4110-HR-PLA', 'APR4120-HR-PLA', 'PPR-NOEM',
];

interface ResultsPanelProps {
  processResults: ProcessResult[];
  acaSheets: ConsolidationSheet[];
  validation: ValidationReport | null;
  selectedSheets: string[] | null;
}

export function ResultsPanel({ processResults, acaSheets, validation, selectedSheets }: ResultsPanelProps) {
  const [showValidation, setShowValidation] = useState(false);
  const [showPassed, setShowPassed] = useState(false);
  const [bqStatus, setBqStatus] = useState<'idle' | 'uploading' | 'success' | 'error'>('idle');
  const [bqResult, setBqResult] = useState<string>('');

  const okSheets = processResults.filter(r => r.status === 'ok');
  const failedSheets = processResults.filter(r => r.status === 'error');
  const totalTime = okSheets.reduce((sum, r) => sum + (r.time || 0), 0);
  const skippedSheets = selectedSheets
    ? ALL_SHEETS.filter(s => !selectedSheets.includes(s))
    : [];

  const pd221 = acaSheets.find(s => s.sheetId === 'PD221');
  const so330 = acaSheets.find(s => s.sheetId === 'SO330');

  const critical = validation?.results.filter(r => !r.passed && r.severity === 'CRITICAL') || [];
  const errors = validation?.results.filter(r => !r.passed && r.severity === 'ERROR') || [];
  const warnings = validation?.results.filter(r => !r.passed && r.severity === 'WARNING') || [];
  const passed = validation?.results.filter(r => r.passed) || [];
  const totalIssues = critical.length + errors.length + warnings.length;

  return (
    <div className="space-y-6">
      {/* Summary banner */}
      <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-5 py-4">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 flex-shrink-0 mt-0.5" strokeWidth={2.5} />
          <div className="flex-1">
            <div className="text-sm font-semibold text-emerald-900">Pipeline completed</div>
            <div className="text-xs text-emerald-700 mt-0.5 font-mono">
              <span className="tabular-nums">{okSheets.length}</span> APR sheets &middot;{' '}
              <span className="tabular-nums">{acaSheets.length}</span> ACA outputs &middot;{' '}
              <span className="tabular-nums">{totalTime.toFixed(1)}s</span>
              {validation && (
                <>
                  {' '}&middot;{' '}
                  <span className={validation.allPassed ? 'text-emerald-700' : 'text-amber-700'}>
                    <span className="tabular-nums">{passed.length}/{validation.results.length}</span> validation passed
                  </span>
                </>
              )}
            </div>
            {skippedSheets.length > 0 && (
              <div className="mt-2 flex items-start gap-2 text-xs text-slate-600 bg-white/60 border border-emerald-100 rounded px-2.5 py-1.5">
                <Info className="h-3.5 w-3.5 text-slate-500 flex-shrink-0 mt-0.5" />
                <div>
                  <span className="font-medium">{skippedSheets.length} sheet(s) skipped:</span>{' '}
                  <span className="font-mono text-slate-700">{skippedSheets.join(', ')}</span>
                  <div className="text-slate-500 mt-0.5">ACA may have zero-filled cells for these sources.</div>
                </div>
              </div>
            )}
            {failedSheets.length > 0 && (
              <div className="mt-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded px-2.5 py-1.5">
                <span className="font-semibold">{failedSheets.length} failed:</span>{' '}
                {failedSheets.map(r => r.sheet).join(', ')}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Primary downloads */}
      <section>
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-3">
          Primary Downloads
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            onClick={() => downloadAllSheets(acaSheets)}
            className="flex items-center gap-3 px-4 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-left"
          >
            <Download className="h-4 w-4 flex-shrink-0" strokeWidth={2.5} />
            <div className="min-w-0">
              <div className="text-sm font-semibold">ACA_Output.xlsx</div>
              <div className="text-[11px] opacity-80 font-mono">6 sheets</div>
            </div>
          </button>
          {pd221 ? (
            <button
              onClick={() => downloadPD221(pd221)}
              className="flex items-center gap-3 px-4 py-3 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors text-left"
            >
              <Download className="h-4 w-4 text-violet-600 flex-shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900">PD221.xlsx</div>
                <div className="text-[11px] text-slate-500 font-mono">23,413 rows</div>
              </div>
            </button>
          ) : <div />}
          {so330 ? (
            <button
              onClick={() => downloadSO330(so330)}
              className="flex items-center gap-3 px-4 py-3 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors text-left"
            >
              <Download className="h-4 w-4 text-emerald-600 flex-shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900">SO-330.xlsx</div>
                <div className="text-[11px] text-slate-500 font-mono">Flat view</div>
              </div>
            </button>
          ) : <div />}
        </div>
      </section>

      {/* BigQuery Upload */}
      {so330 && (
        <section>
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-3">
            Upload to BigQuery
          </h2>
          <div className="border border-slate-200 rounded-lg p-4 flex items-center justify-between">
            <div>
              <div className="text-sm font-medium text-slate-900">Upload SO-330 to so_rows_v2</div>
              <div className="text-xs text-slate-500 mt-0.5">
                Target: fp-a-project.alloc_input.so_rows_v2
                {bqResult && <span className="ml-2 font-mono">{bqResult}</span>}
              </div>
            </div>
            <button
              disabled={bqStatus === 'uploading'}
              onClick={async () => {
                if (!so330) return;
                try {
                  setBqStatus('uploading');
                  setBqResult('Sending data to server...');
                  const r = await uploadBQDirect(so330.header, so330.data, so330.totalCols);
                  if (r?.status === 'ok') {
                    setBqStatus('success');
                    setBqResult(r.rows_uploaded + ' rows uploaded');
                  } else {
                    setBqStatus('error');
                    setBqResult((r as any)?.msg || 'Unknown error');
                  }
                } catch (err) {
                  setBqStatus('error');
                  setBqResult(err instanceof Error ? err.message : String(err));
                }
              }}
              className={'inline-flex items-center gap-2 h-10 px-5 rounded-md font-medium text-sm transition-colors ' + (
                bqStatus === 'uploading' ? 'bg-slate-100 text-slate-400 cursor-wait' :
                bqStatus === 'success' ? 'bg-emerald-600 text-white' :
                bqStatus === 'error' ? 'bg-rose-600 text-white hover:bg-rose-700' :
                'bg-violet-600 text-white hover:bg-violet-700'
              )}
            >
              {bqStatus === 'uploading' ? (
                <><Loader2 className="h-4 w-4 animate-spin" /> Uploading...</>
              ) : bqStatus === 'success' ? (
                <><CheckCircle2 className="h-4 w-4" /> Uploaded</>
              ) : (
                <><CloudUpload className="h-4 w-4" /> Upload to BigQuery</>
              )}
            </button>
            <p className="text-[10px] text-slate-400 mt-2">
              Sends SO-330 data directly to BigQuery (no file download needed).
            </p>
          </div>
        </section>
      )}

      {/* APR files table */}
      {okSheets.length > 0 && (
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              APR Files
            </h2>
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
              {okSheets.length} file{okSheets.length !== 1 ? 's' : ''}
              {skippedSheets.length > 0 && (
                <span className="text-slate-400"> &middot; {skippedSheets.length} skipped</span>
              )}
            </span>
          </div>
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="text-left font-semibold px-4 py-2">Sheet name</th>
                  <th className="text-right font-semibold px-4 py-2 w-28">Rows</th>
                  <th className="text-right font-semibold px-4 py-2 w-20">Time</th>
                  <th className="w-12"></th>
                </tr>
              </thead>
              <tbody>
                {okSheets.map(r => (
                  <tr key={r.sheet} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 transition-colors group">
                    <td className="px-4 py-2 font-mono text-xs text-slate-900">{r.sheet}</td>
                    <td className="px-4 py-2 text-right text-xs text-slate-600 tabular-nums font-mono">
                      {r.output_rows?.toLocaleString() || 0}
                    </td>
                    <td className="px-4 py-2 text-right text-xs text-slate-500 tabular-nums font-mono">
                      {r.time}s
                    </td>
                    <td className="px-2 py-2 text-center">
                      <a
                        href={'/api/download/' + r.sheet + '.xlsx'}
                        download
                        className="inline-flex items-center justify-center h-7 w-7 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"
                        aria-label={'Download ' + r.sheet}
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Individual ACA sheets */}
      {acaSheets.length > 0 && (
        <section>
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-3">
            Individual ACA Sheets
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {acaSheets.map(sheet => (
              <button
                key={sheet.name}
                onClick={() => downloadSheet(sheet)}
                className="flex items-center justify-between px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 hover:border-slate-300 transition-colors group"
              >
                <div className="text-left min-w-0 flex-1">
                  <div className="text-xs font-medium text-slate-900 font-mono truncate">{sheet.name}</div>
                  <div className="text-[10px] text-slate-500 tabular-nums font-mono">
                    {sheet.data.length.toLocaleString()} rows
                  </div>
                </div>
                <Download className="h-3.5 w-3.5 text-slate-400 group-hover:text-slate-700 transition-colors flex-shrink-0 ml-2" />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Validation */}
      {validation && (
        <section>
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <button
              onClick={() => setShowValidation(!showValidation)}
              className="w-full px-5 py-3 flex items-center justify-between hover:bg-slate-50 transition-colors text-left"
            >
              <div className="flex items-center gap-3">
                {validation.allPassed ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" strokeWidth={2.5} />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-600" strokeWidth={2.5} />
                )}
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    Validation &middot;{' '}
                    <span className="tabular-nums">{passed.length}/{validation.results.length}</span> passed
                  </div>
                  {totalIssues > 0 && (
                    <div className="text-xs text-amber-700 mt-0.5">
                      {critical.length > 0 && <span className="mr-2">{critical.length} critical</span>}
                      {errors.length > 0 && <span className="mr-2">{errors.length} error{errors.length !== 1 ? 's' : ''}</span>}
                      {warnings.length > 0 && <span>{warnings.length} warning{warnings.length !== 1 ? 's' : ''}</span>}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>{showValidation ? 'Hide' : 'Show'} details</span>
                {showValidation ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              </div>
            </button>

            {showValidation && (
              <div className="border-t border-slate-200 divide-y divide-slate-100">
                {critical.length > 0 && <IssueGroup severity="critical" issues={critical} />}
                {errors.length > 0 && <IssueGroup severity="error" issues={errors} />}
                {warnings.length > 0 && <IssueGroup severity="warning" issues={warnings} />}

                <div>
                  <button
                    onClick={() => setShowPassed(!showPassed)}
                    className="w-full px-5 py-2.5 flex items-center justify-between hover:bg-slate-50 transition-colors text-left text-xs"
                  >
                    <span className="text-emerald-700 font-medium">
                      <CheckCircle2 className="h-3 w-3 inline mr-1.5" />
                      {passed.length} passed
                    </span>
                    <span className="text-slate-400">{showPassed ? 'Hide' : 'Show'}</span>
                  </button>
                  {showPassed && (
                    <div className="px-5 py-2 space-y-1 max-h-60 overflow-y-auto">
                      {passed.map((r, i) => (
                        <div key={i} className="text-[11px] text-slate-600 font-mono flex items-center gap-2">
                          <CheckCircle2 className="h-2.5 w-2.5 text-emerald-500 flex-shrink-0" />
                          <span>{r.ruleName}</span>
                          {r.sheet && <span className="text-slate-400">&middot; {r.sheet}</span>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function IssueGroup({ severity, issues }: { severity: 'critical' | 'error' | 'warning'; issues: ValidationResult[] }) {
  const config = {
    critical: { label: 'Critical', bg: 'bg-rose-50', text: 'text-rose-700', icon: XCircle },
    error: { label: 'Errors', bg: 'bg-amber-50', text: 'text-amber-700', icon: AlertTriangle },
    warning: { label: 'Warnings', bg: 'bg-amber-50', text: 'text-amber-600', icon: AlertTriangle },
  }[severity];
  const Icon = config.icon;

  return (
    <div className="px-5 py-3">
      <div className={'text-[10px] font-semibold uppercase tracking-wider ' + config.text + ' mb-2'}>
        {config.label} &middot; {issues.length}
      </div>
      <div className="space-y-1.5">
        {issues.map((r, i) => (
          <div key={i} className={'flex items-start gap-2 px-3 py-2 rounded border ' + config.bg + ' border-slate-200 text-xs'}>
            <Icon className={'h-3.5 w-3.5 flex-shrink-0 mt-0.5 ' + config.text} />
            <div className="flex-1 min-w-0">
              <div className="font-mono">
                <span className="font-semibold">[{r.sheet}]</span> {r.ruleName}
              </div>
              <div className="text-slate-600 mt-0.5">{r.message}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

import { CheckCircle2, XCircle, Loader2, Circle } from 'lucide-react';
import type { UnifiedProgress } from '../../orchestration/progress-types';
import type { UploadResult, ProcessResult } from '../../api/pipeline1-client';

interface ProcessingPanelProps {
  progress: UnifiedProgress;
  uploadResults: UploadResult[];
  processResults: ProcessResult[];
  selectedSheets: string[] | null;
}

const PHASE_LABEL: Record<string, string> = {
  uploading: 'Uploading RAW files',
  'processing-raw': 'Generating APR sheets',
  transferring: 'Transferring APR files to browser',
  'loading-config': 'Loading config & template',
  'processing-aca': 'Building ACA consolidation',
  validating: 'Running validation',
};

export function ProcessingPanel({ progress, uploadResults, processResults, selectedSheets }: ProcessingPanelProps) {
  const percent = progress.overallPercent;
  const label = PHASE_LABEL[progress.phase] || progress.phase;

  // Build activity log: for each selected sheet, show its status
  const allSheets = selectedSheets || processResults.map(r => r.sheet);
  const resultMap = new Map(processResults.map(r => [r.sheet, r]));

  return (
    <div className="space-y-4">
      {/* Progress card */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Loader2 className="h-4 w-4 text-blue-600 animate-spin" strokeWidth={2.5} />
            <div>
              <div className="text-sm font-semibold text-slate-900">{label}</div>
              <div className="text-xs text-slate-500 mt-0.5">{progress.message}</div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-semibold text-slate-900 tabular-nums leading-none">{percent}%</div>
          </div>
        </div>
        <div className="px-5 pb-4">
          <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-blue-600 h-full rounded-full transition-all duration-300"
              style={{ width: percent + '%' }}
            />
          </div>
        </div>
      </div>

      {/* Upload results inline summary */}
      {uploadResults.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg">
          <div className="px-5 py-3 border-b border-slate-100">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Upload Results</h3>
          </div>
          <div className="px-5 py-3 flex flex-wrap gap-1.5">
            {uploadResults.map((r, i) => (
              <span
                key={i}
                className={'inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] ' + (
                  r.status === 'ok'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                )}
              >
                {r.status === 'ok' ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                <span className="font-mono">{r.type || r.file}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Activity log */}
      {allSheets.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Activity Log
            </h3>
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
              <span className="text-emerald-600 font-semibold">{processResults.filter(r => r.status === 'ok').length}</span>
              <span className="text-slate-400">/{allSheets.length}</span>
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {allSheets.map((sheetName, i) => {
              const r = resultMap.get(sheetName);
              const status = r?.status;
              return (
                <div key={i} className="px-5 py-2 flex items-center gap-3 text-sm hover:bg-slate-50 transition-colors">
                  {status === 'ok' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 flex-shrink-0" strokeWidth={2.5} />
                  ) : status === 'error' ? (
                    <XCircle className="h-3.5 w-3.5 text-rose-500 flex-shrink-0" strokeWidth={2.5} />
                  ) : r ? (
                    <Loader2 className="h-3.5 w-3.5 text-blue-500 animate-spin flex-shrink-0" />
                  ) : (
                    <Circle className="h-3.5 w-3.5 text-slate-300 flex-shrink-0" />
                  )}
                  <span className={'flex-1 font-mono text-xs ' + (status ? 'text-slate-900' : 'text-slate-400')}>
                    {sheetName}
                  </span>
                  {r?.output_rows !== undefined && (
                    <span className="text-[11px] text-slate-500 tabular-nums font-mono w-24 text-right">
                      {r.output_rows.toLocaleString()} rows
                    </span>
                  )}
                  {r?.time !== undefined && (
                    <span className="text-[11px] text-slate-400 tabular-nums font-mono w-12 text-right">
                      {r.time}s
                    </span>
                  )}
                  {!r && (
                    <span className="text-[11px] text-slate-400 w-36 text-right">queued</span>
                  )}
                  {r?.msg && (
                    <span className="text-[11px] text-rose-600 truncate max-w-xs">{r.msg}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

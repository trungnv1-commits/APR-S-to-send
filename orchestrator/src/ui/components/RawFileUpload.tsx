import { useCallback } from 'react';
import { Upload, CheckCircle2, FileSpreadsheet, X, AlertCircle } from 'lucide-react';
import type { UploadResult } from '../../api/pipeline1-client';

const EXPECTED_TYPES = [
  'GI', 'OMC', 'TESE', 'PPS', 'PE_Split', 'PM_Unpivot', 'HR_Data', 'APR-SEC',
];

export function isDriverAllocationFile(name: string): boolean {
  const n = name.toLowerCase();
  return n.includes('driver_allocation') || n.includes('driver-allocation');
}

function detectType(name: string): string | null {
  const n = name.toLowerCase();
  if (n.includes('gi') && n.includes('raw')) return 'GI';
  if (n.includes('omc') && n.includes('raw')) return 'OMC';
  if (n.includes('tese')) return 'TESE';
  if (n.includes('pps')) return 'PPS';
  if (n.includes('pe_split') || n.includes('pe-split')) return 'PE_Split';
  if (n.includes('pm_unpivot') || n.includes('pm-unpivot')) return 'PM_Unpivot';
  if (n.includes('pi_unpivot')) return 'PI_Unpivot';
  if (n.includes('hr_data') || n.includes('hr-data')) return 'HR_Data';
  if (n.includes('apr-sec') || n.includes('apr_sec')) return 'APR-SEC';
  if (isDriverAllocationFile(name)) return 'DRIVER';
  return null;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1024 / 1024).toFixed(1) + ' MB';
}

interface RawFileUploadProps {
  files: File[];
  onFilesChange: (files: File[]) => void;
  uploadResults?: UploadResult[];
}

export function RawFileUpload({ files, onFilesChange, uploadResults = [] }: RawFileUploadProps) {
  const detectedTypes = new Set(files.map(f => detectType(f.name)).filter(Boolean));
  const coverage = EXPECTED_TYPES.filter(t => detectedTypes.has(t)).length;

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const dropped = Array.from(e.dataTransfer.files).filter(
      f => f.name.endsWith('.xlsx') || f.name.endsWith('.xlsm')
    );
    onFilesChange([...files, ...dropped]);
  }, [files, onFilesChange]);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      onFilesChange([...files, ...Array.from(e.target.files)]);
    }
  }, [files, onFilesChange]);

  const removeFile = useCallback((idx: number) => {
    onFilesChange(files.filter((_, i) => i !== idx));
  }, [files, onFilesChange]);

  return (
    <div className="space-y-4">
      {/* Drop zone */}
      <div
        onDragOver={e => e.preventDefault()}
        onDrop={handleDrop}
        onClick={() => document.getElementById('raw-file-input')?.click()}
        className="border-2 border-dashed border-slate-300 rounded-lg px-6 py-8 text-center hover:border-blue-400 hover:bg-blue-50/30 transition-colors cursor-pointer group"
        role="button"
        tabIndex={0}
      >
        <div className="inline-flex h-10 w-10 rounded-full bg-slate-100 group-hover:bg-blue-100 items-center justify-center mb-2 transition-colors">
          <Upload className="h-4 w-4 text-slate-600 group-hover:text-blue-600" strokeWidth={2} />
        </div>
        <p className="text-sm text-slate-700">
          <span className="font-medium">Drop files here</span> or <span className="text-blue-600 underline">click to browse</span>
        </p>
        <p className="text-xs text-slate-500 mt-1">.xlsx &middot; .xlsm &middot; max 50MB each</p>
        <input
          id="raw-file-input"
          type="file"
          multiple
          accept=".xlsx,.xlsm"
          className="hidden"
          onChange={handleFileInput}
        />
      </div>

      {/* Coverage indicator */}
      {files.length > 0 && (
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span className="font-mono tabular-nums">
              <span className={coverage === EXPECTED_TYPES.length ? 'text-emerald-600 font-semibold' : 'text-slate-900 font-semibold'}>
                {coverage}
              </span>
              <span className="text-slate-400">/{EXPECTED_TYPES.length}</span>
            </span>
            <span>source types detected</span>
          </div>
          {coverage < EXPECTED_TYPES.length && (
            <span className="text-xs text-amber-600 flex items-center gap-1">
              <AlertCircle className="h-3 w-3" />
              Missing: {EXPECTED_TYPES.filter(t => !detectedTypes.has(t)).join(', ')}
            </span>
          )}
        </div>
      )}

      {/* File table */}
      {files.length > 0 && (
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500">
                <th className="text-left font-semibold px-4 py-2">File</th>
                <th className="text-left font-semibold px-3 py-2 w-24">Type</th>
                <th className="text-right font-semibold px-3 py-2 w-20">Size</th>
                <th className="text-left font-semibold px-3 py-2 w-20">Status</th>
                <th className="w-8"></th>
              </tr>
            </thead>
            <tbody>
              {files.map((file, idx) => {
                const type = detectType(file.name);
                const result = uploadResults.find(r => r.file === file.name);
                const status = result?.status;
                return (
                  <tr key={idx} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 group transition-colors">
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-2">
                        <FileSpreadsheet className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
                        <span className="text-slate-700 truncate">{file.name}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      {type ? (
                        <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 uppercase tracking-wider">
                          {type}
                        </span>
                      ) : (
                        <span className="text-[10px] text-amber-600">unknown</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right text-xs text-slate-500 tabular-nums">
                      {formatSize(file.size)}
                    </td>
                    <td className="px-3 py-2">
                      {status === 'ok' ? (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-600">
                          <CheckCircle2 className="h-3 w-3" />
                          OK
                        </span>
                      ) : status === 'error' || status === 'unknown_type' ? (
                        <span className="inline-flex items-center gap-1 text-xs text-amber-600">
                          <AlertCircle className="h-3 w-3" />
                          {status}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">ready</span>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      <button
                        onClick={(e) => { e.stopPropagation(); removeFile(idx); }}
                        className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600 transition-all"
                        aria-label={'Remove ' + file.name}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

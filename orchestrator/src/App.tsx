import { useState, useCallback, useEffect } from 'react';
import { Activity, RotateCcw, Circle } from 'lucide-react';
import { usePipeline } from './orchestration/use-pipeline';
import { getConfigStatus } from './api/pipeline1-client';
import { RawFileUpload, isDriverAllocationFile } from './ui/components/RawFileUpload';
import { OutputSheetSelector } from './ui/components/OutputSheetSelector';
import { ProcessingPanel } from './ui/components/ProcessingPanel';
import { ResultsPanel } from './ui/components/ResultsPanel';
import { AllocationSandbox } from './ui/allocation-sandbox/AllocationSandbox';

function useHashRoute(): string {
  const [hash, setHash] = useState<string>(typeof window !== 'undefined' ? window.location.hash : '');
  useEffect(() => {
    const handler = () => setHash(window.location.hash);
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  }, []);
  return hash;
}

interface ConfigStats {
  CDT1: number; CDT2: number; PT1: number;
  OwnType: number; EGT: number; PD530_KR: number;
}

const PHASE_STEP: Record<string, number> = {
  idle: 1, uploading: 1, 'processing-raw': 2,
  transferring: 3, 'loading-config': 3,
  'processing-aca': 4, validating: 5, complete: 5, error: 0,
};

const PHASE_LABEL: Record<string, string> = {
  idle: 'Ready', uploading: 'Uploading', 'processing-raw': 'Processing',
  transferring: 'Transferring', 'loading-config': 'Loading',
  'processing-aca': 'Building', validating: 'Validating',
  complete: 'Complete', error: 'Error',
};

function App() {
  const hash = useHashRoute();
  if (hash === '#allocation') {
    return <AllocationSandbox />;
  }
  return <PipelineApp />;
}

function PipelineApp() {
  const {
    progress, uploadResults, processResults,
    acaSheets, validation, error,
    runFullPipeline, reset,
  } = usePipeline();

  const [rawFiles, setRawFiles] = useState<File[]>([]);
  const [selectedSheets, setSelectedSheets] = useState<string[] | null>(null);
  const [stats, setStats] = useState<ConfigStats | null>(null);
  const [backendOnline, setBackendOnline] = useState(false);

  useEffect(() => {
    getConfigStatus().then((data: any) => {
      setStats({
        CDT1: data?.pd510?.cdt1 || 0,
        CDT2: data?.pd510?.cdt2 || 0,
        PT1: data?.pd510?.pt1 || 0,
        OwnType: data?.pd510?.owntype || 0,
        EGT: data?.pd510?.egt || 0,
        PD530_KR: data?.pd530?.kr || 0,
      });
      setBackendOnline(true);
    }).catch(() => setBackendOnline(false));
  }, []);

  const handleStart = useCallback((sheets: string[]) => {
    if (rawFiles.length === 0) return;
    setSelectedSheets(sheets);
    // Split: Driver_Allocation.xlsx goes to allocation engine; rest goes to RAW pipeline.
    const driverFile = rawFiles.find(f => isDriverAllocationFile(f.name)) ?? null;
    const rawOnly = rawFiles.filter(f => !isDriverAllocationFile(f.name));
    runFullPipeline(rawOnly, sheets, driverFile);
  }, [rawFiles, runFullPipeline]);

  const phase = progress.phase;
  const isProcessing = !['idle', 'complete', 'error'].includes(phase);
  const currentStep = PHASE_STEP[phase] || 1;

  return (
    <div className="min-h-screen w-full bg-slate-50">
      {/* Top bar - full width background, centered content */}
      <header className="sticky top-0 z-10 w-full bg-white/90 backdrop-blur border-b border-slate-200">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-gradient-to-br from-blue-500 to-blue-700">
              <Activity className="h-4 w-4 text-white" strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-sm font-semibold leading-none text-slate-900">APR-S</div>
              <div className="mt-0.5 text-[11px] text-slate-500">Pipeline v1.2</div>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <a
              href="#allocation"
              className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
              title="Standalone allocation engine sandbox (PR1)"
            >
              Allocation Engine ↗
            </a>
            <div className="flex items-center gap-2">
              <Circle
                className={'h-2 w-2 fill-current ' + (backendOnline ? 'text-emerald-500' : 'text-rose-500')}
              />
              <span className="text-xs text-slate-600">
                {backendOnline ? 'Online' : 'Offline'}
              </span>
            </div>
            <div className="hidden items-center gap-1.5 text-xs text-slate-500 sm:flex">
              <span>Step</span>
              <span className="font-semibold tabular-nums text-slate-900">{currentStep}</span>
              <span>/ 5</span>
              <span className="text-slate-300">·</span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide">
                {PHASE_LABEL[phase]}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="mx-auto w-full max-w-6xl px-6 py-10">
        {/* Hero */}
        <div className="mb-8 flex items-end justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
              RAW &rarr; APR &rarr; ACA
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Financial consolidation pipeline &middot; 12 APR sheets &middot; 6 ACA outputs + PD221 + SO-330
            </p>
          </div>
          {(phase === 'complete' || phase === 'error') && (
            <button
              onClick={() => { reset(); setRawFiles([]); setSelectedSheets(null); }}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 transition-colors hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Start over
            </button>
          )}
        </div>

        {/* Config metrics */}
        {stats && (
          <section className="mb-8">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Config Status
              </h2>
              {backendOnline && (
                <span className="text-[11px] text-slate-400">Loaded from Config510,530_Old</span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
              {[
                { k: 'CDT1', v: stats.CDT1 },
                { k: 'CDT2', v: stats.CDT2 },
                { k: 'PT1', v: stats.PT1 },
                { k: 'OwnType', v: stats.OwnType },
                { k: 'EGT', v: stats.EGT },
                { k: 'PD530 KR', v: stats.PD530_KR },
              ].map(m => (
                <div key={m.k} className="rounded-lg border border-slate-200 bg-white px-4 py-3">
                  <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">{m.k}</div>
                  <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{m.v}</div>
                </div>
              ))}
            </div>
          </section>
        )}

        {error && (
          <div className="mb-6 rounded-lg border border-rose-200 bg-rose-50 p-4" role="alert">
            <div className="text-sm font-semibold text-rose-900">Pipeline Error</div>
            <div className="mt-0.5 text-xs text-rose-700">{error}</div>
          </div>
        )}

        {phase === 'idle' && (
          <>
            <section className="mb-8 border-t border-slate-200 pt-8">
              <div className="mb-4">
                <h2 className="text-lg font-semibold text-slate-900">1. Upload RAW files</h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  Drop 7-8 source Excel files to generate 12 APR sheets
                </p>
              </div>
              <RawFileUpload files={rawFiles} onFilesChange={setRawFiles} />
            </section>

            <section className="border-t border-slate-200 pt-8">
              <OutputSheetSelector
                disabled={rawFiles.length === 0}
                onProcess={handleStart}
              />
            </section>
          </>
        )}

        {isProcessing && (
          <ProcessingPanel
            progress={progress}
            uploadResults={uploadResults}
            processResults={processResults}
            selectedSheets={selectedSheets}
          />
        )}

        {phase === 'complete' && (
          <ResultsPanel
            processResults={processResults}
            acaSheets={acaSheets}
            validation={validation}
            selectedSheets={selectedSheets}
          />
        )}
      </main>

      <footer className="mx-auto mt-12 w-full max-w-6xl border-t border-slate-200 px-6 py-6">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>APR-S v1.2 &middot; Enterprise Financial Consolidation</span>
          <span className="tabular-nums">FastAPI :8000 &middot; Vite :5174</span>
        </div>
      </footer>
    </div>
  );
}

export default App;

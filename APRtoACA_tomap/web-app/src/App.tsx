import { useState, useCallback } from 'react';
import { FileUpload } from './ui/components/FileUpload';
import { ProgressPanel } from './ui/components/ProgressPanel';
import { PreviewPanel } from './ui/components/PreviewPanel';
import { DownloadPanel } from './ui/components/DownloadPanel';
import { ValidationReport } from './ui/components/ValidationReport';
import { readAllAPRFiles } from './core/apr-reader';
import { loadConfig } from './core/config-loader';
import { loadTemplate } from './core/template-loader';
import { buildAllConsolidations } from './core/consolidation-builder';
import { buildPD221 } from './core/consolidation-builder/pd221-pla4';
import { buildSO330 } from './core/so330-builder';
import { validateAllSheets } from './core/validation-engine';
import type { ConsolidationSheet, ConsolidationProgress } from './types/consolidation';
import type { ValidationReport as VReport } from './types/validation';

type AppStep = 'upload' | 'processing' | 'results';

function App() {
  const [step, setStep] = useState<AppStep>('upload');
  const [aprFiles, setAprFiles] = useState<Map<string, File>>(new Map());
  const [configFile, setConfigFile] = useState<File | null>(null);
  const [templateFile, setTemplateFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<ConsolidationProgress | null>(null);
  const [sheets, setSheets] = useState<ConsolidationSheet[]>([]);
  const [validation, setValidation] = useState<VReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isReady = aprFiles.size >= 12 && configFile && templateFile;

  const handleProcess = useCallback(async () => {
    if (!configFile || !templateFile) return;

    try {
      setStep('processing');
      setError(null);
      setProgress({ phase: 'loading', sheetName: 'Reading APR files...', currentBlock: 0, totalBlocks: 0, percent: 0 });

      // Read all APR files
      const aprFileMap = await readAllAPRFiles(
        Array.from(aprFiles.values()),
        (loaded, total) => {
          setProgress({
            phase: 'loading',
            sheetName: `Reading APR files (${loaded}/${total})`,
            currentBlock: loaded,
            totalBlocks: total,
            percent: Math.round((loaded / total) * 10),
          });
        }
      );

      // Load config
      setProgress({ phase: 'loading', sheetName: 'Loading config...', currentBlock: 0, totalBlocks: 0, percent: 12 });
      const configBuffer = await configFile.arrayBuffer();
      const _config = loadConfig(configBuffer);

      // Load template
      setProgress({ phase: 'loading', sheetName: 'Loading template...', currentBlock: 0, totalBlocks: 0, percent: 15 });
      const templateBuffer = await templateFile.arrayBuffer();
      const header = loadTemplate(templateBuffer);

      // Build all consolidation sheets
      const result = buildAllConsolidations(aprFileMap, header, (prog) => {
        setProgress({ ...prog, percent: 15 + Math.round(prog.percent * 0.8) });
      });

            // Build PD221 (uses bundled skeleton, no template needed)
      setProgress({ phase: 'building', sheetName: 'PD221. PD Actual Calculate-ACA', currentBlock: 0, totalBlocks: 0, percent: 92 });
      const pd221 = buildPD221(aprFileMap, (cur, tot) => {
        setProgress({
          phase: 'building',
          sheetName: 'PD221 (' + cur + '/' + tot + ' leaf SUMIFS)',
          currentBlock: cur,
          totalBlocks: tot,
          percent: 92 + Math.round((cur / tot) * 2),
        });
      });
      result.push(pd221);

      // Build SO-330 (concatenate all 7 sheets as values)
      setProgress({ phase: 'building', sheetName: 'SO-330 (concatenating values)', currentBlock: 0, totalBlocks: 0, percent: 94 });
      const so330 = buildSO330(result);
      result.push(so330);

      setSheets(result);

      // Validate
      setProgress({ phase: 'validating', sheetName: 'Running validation...', currentBlock: 0, totalBlocks: 0, percent: 95 });
      const vReport = validateAllSheets(result, header);
      setValidation(vReport);

      setProgress({ phase: 'exporting', sheetName: 'Complete!', currentBlock: 0, totalBlocks: 0, percent: 100 });
      setStep('results');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStep('upload');
    }
  }, [aprFiles, configFile, templateFile]);

  const handleReset = useCallback(() => {
    setStep('upload');
    setSheets([]);
    setValidation(null);
    setProgress(null);
    setError(null);
  }, []);

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">APR to ACA Converter</h1>
            <p className="text-sm text-gray-500">Convert 12 APR files into 6 ACA + PD221 + SO-330</p>
          </div>
          {step === 'results' && (
            <button
              onClick={handleReset}
              className="text-sm bg-gray-100 text-gray-700 px-4 py-2 rounded hover:bg-gray-200"
            >
              Start Over
            </button>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded">
            <strong>Error:</strong> {error}
          </div>
        )}

        {step === 'upload' && (
          <>
            <FileUpload
              files={aprFiles}
              configFile={configFile}
              templateFile={templateFile}
              onFilesChange={setAprFiles}
              onConfigChange={setConfigFile}
              onTemplateChange={setTemplateFile}
            />
            <button
              disabled={!isReady}
              onClick={handleProcess}
              className={`w-full py-3 px-6 rounded-lg font-medium text-lg transition-colors ${
                isReady
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'bg-gray-200 text-gray-400 cursor-not-allowed'
              }`}
            >
              {isReady ? 'Process & Generate ACA Output' : `Upload all files (${aprFiles.size + (configFile ? 1 : 0) + (templateFile ? 1 : 0)}/13)`}
            </button>
          </>
        )}

        {step === 'processing' && (
          <ProgressPanel progress={progress} isProcessing={true} />
        )}

        {step === 'results' && (
          <>
            <DownloadPanel sheets={sheets} />
            <ValidationReport report={validation} />
            <PreviewPanel sheets={sheets} />
          </>
        )}
      </main>
    </div>
  );
}

export default App;

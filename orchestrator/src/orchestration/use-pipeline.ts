import { useState, useCallback } from 'react';
import {
  uploadRawFiles, processSheets,
  type ProcessResult, type UploadResult,
} from '../api/pipeline1-client';
import { fetchAPRFilesFromServer, fetchConfigFile, fetchTemplateFile } from './file-transfer';
import type { UnifiedProgress } from './progress-types';

// Pipeline 2 core imports via @pipeline2 alias
import { readAllAPRFiles } from '@pipeline2/core/apr-reader';
import { loadConfig } from '@pipeline2/core/config-loader';
import { loadTemplate } from '@pipeline2/core/template-loader';
import { buildAllConsolidations } from '@pipeline2/core/consolidation-builder';
import { buildPD221 } from '@pipeline2/core/consolidation-builder/pd221-pla4';
import { buildSO330 } from '@pipeline2/core/so330-builder';
import { validateAllSheets } from '@pipeline2/core/validation-engine';
import { buildAllocationSection } from '@pipeline2/core/allocation-engine';
import { applyAllocationToPD221 } from '@pipeline2/core/allocation-engine/output-builder';
import { buildPeriodColMap } from '@pipeline2/core/allocation-engine/cost-reader';
import type { ConsolidationSheet } from '@pipeline2/types/consolidation';
import type { ValidationReport } from '@pipeline2/types/validation';
import type { AllocationResult } from '@pipeline2/core/allocation-engine';

const ALL_OUTPUT_SHEETS = [
  'APR4120-GI-PLA', 'APR4120-OMC-PLA', 'APR4120-OMC-CFA',
  'APR4120-TESE-PLA', 'APR4120-PPS-PLA', 'APR4120-NHR-PLA',
  'APR4120-GI-CFA', 'APR4120-NHR-CFA',
  'APR4110-HR-CFA', 'APR4110-HR-PLA', 'APR4120-HR-PLA',
  'PPR-NOEM',
];

export function usePipeline() {
  const [progress, setProgress] = useState<UnifiedProgress>({
    phase: 'idle', message: '', overallPercent: 0,
  });
  const [uploadResults, setUploadResults] = useState<UploadResult[]>([]);
  const [processResults, setProcessResults] = useState<ProcessResult[]>([]);
  const [acaSheets, setAcaSheets] = useState<ConsolidationSheet[]>([]);
  const [validation, setValidation] = useState<ValidationReport | null>(null);
  const [allocation, setAllocation] = useState<AllocationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runFullPipeline = useCallback(async (rawFiles: File[], selectedSheets?: string[], driverAllocFile?: File | null) => {
    try {
      setError(null);

      // Phase 1: Upload RAW files to Pipeline 1
      setProgress({ phase: 'uploading', message: 'Uploading RAW files...', overallPercent: 5 });
      const upResults = await uploadRawFiles(rawFiles);
      setUploadResults(upResults);

      // Phase 2: Process RAW to APR on server
      setProgress({ phase: 'processing-raw', message: 'Processing RAW to APR (server-side)...', overallPercent: 15 });
      const pResults = await processSheets(selectedSheets && selectedSheets.length > 0 ? selectedSheets : ALL_OUTPUT_SHEETS);
      setProcessResults(pResults);
      const okCount = pResults.filter(r => r.status === 'ok').length;
      if (okCount === 0) {
        throw new Error('All sheets failed: ' + pResults.map(r => r.msg).filter(Boolean).join('; '));
      }
      setProgress({
        phase: 'processing-raw',
        message: `${okCount}/${pResults.length} APR sheets generated`,
        overallPercent: 35,
        pipeline1Results: pResults,
      });

      // Phase 3: Transfer APR files from server to browser
      setProgress({ phase: 'transferring', message: 'Fetching APR files...', overallPercent: 37 });
      const aprFiles = await fetchAPRFilesFromServer((fetched, total) => {
        setProgress({
          phase: 'transferring',
          message: `Downloading APR files (${fetched}/${total})`,
          overallPercent: 37 + Math.round((fetched / total) * 10),
          detail: { current: fetched, total },
        });
      });

      // Fetch config + template from server
      setProgress({ phase: 'loading-config', message: 'Loading config & template...', overallPercent: 48 });
      const [configFile, templateFile] = await Promise.all([
        fetchConfigFile(),
        fetchTemplateFile(),
      ]);

      // Phase 4: Process APR to ACA in browser (Pipeline 2 logic)
      setProgress({ phase: 'processing-aca', message: 'Reading APR files...', overallPercent: 50 });
      const aprFileMap = await readAllAPRFiles(aprFiles, (loaded, total) => {
        setProgress({
          phase: 'processing-aca',
          message: `Reading APR files (${loaded}/${total})`,
          overallPercent: 50 + Math.round((loaded / total) * 5),
          detail: { current: loaded, total },
        });
      });

      // Load config in browser
      const configBuffer = await configFile.arrayBuffer();
      loadConfig(configBuffer);

      // Load template in browser
      const templateBuffer = await templateFile.arrayBuffer();
      const header = loadTemplate(templateBuffer);

      // Build 6 ACA consolidation sheets
      const result = buildAllConsolidations(aprFileMap, header, (prog) => {
        setProgress({
          phase: 'processing-aca',
          message: `Building ${prog.sheetName} (${prog.currentBlock}/${prog.totalBlocks})`,
          overallPercent: 55 + Math.round(prog.percent * 0.30),
          detail: { current: prog.currentBlock, total: prog.totalBlocks },
        });
      });

      // Build PD221
      setProgress({ phase: 'processing-aca', message: 'Building PD221...', overallPercent: 85 });
      const pd221 = buildPD221(aprFileMap, (cur, tot) => {
        setProgress({
          phase: 'processing-aca',
          message: `PD221 (${cur}/${tot} leaf SUMIFS)`,
          overallPercent: 85 + Math.round((cur / tot) * 3),
        });
      });
      result.push(pd221);

      // Run allocation engine + fill PRM-PL2..PL7 leaves in PD221
      setProgress({ phase: 'processing-aca', message: 'Running allocation engine...', overallPercent: 89 });
      const pprNoem = aprFileMap.get('PPR-NOEM') ?? null;
      const driverBuf = driverAllocFile ? await driverAllocFile.arrayBuffer() : null;
      const allocResult = buildAllocationSection(pd221, { pprNoem, driverFile: driverBuf });
      const periodColMap = buildPeriodColMap(pd221);
      const fillStats = applyAllocationToPD221(
        pd221,
        allocResult.traces?.map(t => ({
          period: t.period,
          GI: t.GI, PL2: t.finalPL.PL2, PL3: t.finalPL.PL3, PL4: t.finalPL.PL4,
          PL5: t.finalPL.PL5, PL6: t.finalPL.PL6, PL7: t.finalPL.PL7,
        })) ?? [],
        periodColMap,
      );
      console.log(`[allocation] filled ${fillStats.periodsFilled} period cells across ${fillStats.rowsFilled} PRM-PL rows`);
      if (fillStats.missingCdt1.length > 0) {
        console.warn('[allocation] Missing CDT1 mappings:', fillStats.missingCdt1);
      }
      setAllocation(allocResult);

      // Build SO-330 (now includes allocation values via PD221 mutation above)
      setProgress({ phase: 'processing-aca', message: 'Building SO-330...', overallPercent: 92 });
      const so330 = buildSO330(result);
      result.push(so330);

      setAcaSheets(result);

      // Phase 4b: Validate
      setProgress({ phase: 'validating', message: 'Running validation...', overallPercent: 95 });
      const vReport = validateAllSheets(result, header);
      setValidation(vReport);

      // Phase 5: Complete
      setProgress({ phase: 'complete', message: 'Pipeline complete!', overallPercent: 100 });

    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      setProgress({ phase: 'error', message: msg, overallPercent: 0 });
    }
  }, []);

  const reset = useCallback(() => {
    setProgress({ phase: 'idle', message: '', overallPercent: 0 });
    setUploadResults([]);
    setProcessResults([]);
    setAcaSheets([]);
    setValidation(null);
    setAllocation(null);
    setError(null);
  }, []);

  return {
    progress,
    uploadResults,
    processResults,
    acaSheets,
    validation,
    allocation,
    error,
    runFullPipeline,
    reset,
  };
}

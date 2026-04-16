import type { ProcessResult } from '../api/pipeline1-client';

export type PipelinePhase =
  | 'idle'
  | 'uploading'
  | 'processing-raw'
  | 'transferring'
  | 'loading-config'
  | 'processing-aca'
  | 'validating'
  | 'complete'
  | 'error';

export interface UnifiedProgress {
  phase: PipelinePhase;
  message: string;
  overallPercent: number;
  detail?: {
    current: number;
    total: number;
  };
  pipeline1Results?: ProcessResult[];
}

export const PHASE_LABELS: Record<PipelinePhase, string> = {
  idle: 'Ready',
  uploading: 'Uploading RAW files',
  'processing-raw': 'Processing RAW to APR',
  transferring: 'Transferring APR files',
  'loading-config': 'Loading config & template',
  'processing-aca': 'Building ACA consolidation',
  validating: 'Running validation',
  complete: 'Complete',
  error: 'Error',
};

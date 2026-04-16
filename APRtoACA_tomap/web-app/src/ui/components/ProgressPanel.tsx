import type { ConsolidationProgress } from '../../types/consolidation';

interface ProgressPanelProps {
  progress: ConsolidationProgress | null;
  isProcessing: boolean;
}

export function ProgressPanel({ progress, isProcessing }: ProgressPanelProps) {
  if (!isProcessing && !progress) return null;

  const percent = progress?.percent ?? 0;
  const sheetName = progress?.sheetName ?? 'Initializing...';
  const phase = progress?.phase ?? 'loading';

  return (
    <div className="bg-white border rounded-lg p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold">Processing</h3>
        <span className="text-sm text-gray-500">{percent}%</span>
      </div>

      <div className="w-full bg-gray-200 rounded-full h-3">
        <div
          className="bg-blue-600 h-3 rounded-full transition-all duration-300"
          style={{ width: `${percent}%` }}
        />
      </div>

      <div className="text-sm text-gray-600">
        <span className="font-medium">{phase === 'building' ? 'Building' : phase}: </span>
        {sheetName}
        {progress && progress.currentBlock > 0 && (
          <span className="ml-2 text-gray-400">
            (block {progress.currentBlock}/{progress.totalBlocks})
          </span>
        )}
      </div>
    </div>
  );
}

import { Download } from 'lucide-react';
import type { ConsolidationSheet } from '../../types/consolidation';
import { downloadSheet, downloadAllSheets, downloadPD221, downloadSO330 } from '../../core/exporter';

interface DownloadPanelProps {
  sheets: ConsolidationSheet[];
}

export function DownloadPanel({ sheets }: DownloadPanelProps) {
  if (sheets.length === 0) return null;

  return (
    <div className="bg-white border rounded-lg p-6 space-y-4">
      <h3 className="text-lg font-semibold">Download Results</h3>

      <button
        onClick={() => downloadAllSheets(sheets)}
        className="w-full flex items-center justify-center gap-2 bg-blue-600 text-white py-3 px-4 rounded-lg hover:bg-blue-700 transition-colors font-medium"
      >
        <Download className="h-5 w-5" />
        Download ACA 6 sheets (ACA_Output.xlsx)
      </button>
      {sheets.find(s => s.sheetId === 'PD221') && (
        <button
          onClick={() => downloadPD221(sheets.find(s => s.sheetId === 'PD221')!)}
          className="w-full flex items-center justify-center gap-2 bg-purple-600 text-white py-3 px-4 rounded-lg hover:bg-purple-700 transition-colors font-medium"
        >
          <Download className="h-5 w-5" />
          Download PD221 (PD221.xlsx - large file)
        </button>
      )}
      {sheets.find(s => s.sheetId === 'SO330') && (
        <button
          onClick={() => downloadSO330(sheets.find(s => s.sheetId === 'SO330')!)}
          className="w-full flex items-center justify-center gap-2 bg-green-600 text-white py-3 px-4 rounded-lg hover:bg-green-700 transition-colors font-medium"
        >
          <Download className="h-5 w-5" />
          Download SO-330 (SO-330.xlsx - all values)
        </button>
      )}


      <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
        {sheets.map(sheet => (
          <button
            key={sheet.name}
            onClick={() => downloadSheet(sheet)}
            className="flex items-center gap-2 bg-gray-100 text-gray-700 py-2 px-3 rounded hover:bg-gray-200 transition-colors text-sm"
          >
            <Download className="h-4 w-4" />
            {sheet.name}
          </button>
        ))}
      </div>
    </div>
  );
}

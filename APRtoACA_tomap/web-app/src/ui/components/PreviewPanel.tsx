import { useState, useMemo } from 'react';
import type { ConsolidationSheet } from '../../types/consolidation';

interface PreviewPanelProps {
  sheets: ConsolidationSheet[];
}

const VISIBLE_ROWS = 50;
const VISIBLE_COLS = 30;

export function PreviewPanel({ sheets }: PreviewPanelProps) {
  const [activeTab, setActiveTab] = useState(0);
  const [scrollRow, setScrollRow] = useState(0);
  const [scrollCol, setScrollCol] = useState(0);

  const sheet = sheets[activeTab];
  if (!sheet) return null;

  const allRows = useMemo(() => [...sheet.header, ...sheet.data], [sheet]);
  const totalRows = allRows.length;
  const totalCols = sheet.totalCols;

  const visibleRows = allRows.slice(scrollRow, scrollRow + VISIBLE_ROWS);
  const colStart = scrollCol;
  const colEnd = Math.min(scrollCol + VISIBLE_COLS, totalCols);

  return (
    <div className="bg-white border rounded-lg overflow-hidden">
      {/* Tabs */}
      <div className="flex border-b overflow-x-auto">
        {sheets.map((s, i) => (
          <button
            key={s.name}
            className={`px-4 py-2 text-sm font-medium whitespace-nowrap ${
              i === activeTab
                ? 'bg-blue-50 text-blue-700 border-b-2 border-blue-700'
                : 'text-gray-600 hover:bg-gray-50'
            }`}
            onClick={() => { setActiveTab(i); setScrollRow(0); setScrollCol(0); }}
          >
            {s.name}
          </button>
        ))}
      </div>

      {/* Info bar */}
      <div className="px-4 py-2 bg-gray-50 text-xs text-gray-500 flex gap-4">
        <span>{totalRows} rows x {totalCols} cols</span>
        <span>Data rows: {sheet.data.length}</span>
      </div>

      {/* Scroll controls */}
      <div className="px-4 py-1 flex gap-2 text-xs">
        <label>
          Row: <input
            type="number"
            min={0}
            max={Math.max(0, totalRows - VISIBLE_ROWS)}
            value={scrollRow}
            onChange={e => setScrollRow(Math.max(0, parseInt(e.target.value) || 0))}
            className="w-20 border rounded px-1"
          />
        </label>
        <label>
          Col: <input
            type="number"
            min={0}
            max={Math.max(0, totalCols - VISIBLE_COLS)}
            value={scrollCol}
            onChange={e => setScrollCol(Math.max(0, parseInt(e.target.value) || 0))}
            className="w-20 border rounded px-1"
          />
        </label>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="text-xs border-collapse w-full">
          <thead>
            <tr>
              <th className="border px-1 py-0.5 bg-gray-100 sticky left-0">#</th>
              {Array.from({ length: colEnd - colStart }, (_, i) => (
                <th key={i} className="border px-1 py-0.5 bg-gray-100 whitespace-nowrap">
                  {colStart + i}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, ri) => (
              <tr key={ri} className={scrollRow + ri < 7 ? 'bg-yellow-50' : ''}>
                <td className="border px-1 py-0.5 bg-gray-50 text-gray-400 sticky left-0">
                  {scrollRow + ri + 1}
                </td>
                {Array.from({ length: colEnd - colStart }, (_, ci) => {
                  const val = row ? row[colStart + ci] : null;
                  return (
                    <td key={ci} className="border px-1 py-0.5 whitespace-nowrap max-w-[120px] truncate">
                      {val == null ? '' : typeof val === 'number' ? val.toLocaleString(undefined, { maximumFractionDigits: 2 }) : String(val)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Play } from 'lucide-react';

interface SheetDef {
  id: string;
  name: string;
  description: string;
}

const OUTPUT_SHEETS: SheetDef[] = [
  { id: 'APR4120-GI-PLA', name: 'APR4120-GI-PLA', description: 'Gross Inflow · Plan' },
  { id: 'APR4120-OMC-PLA', name: 'APR4120-OMC-PLA', description: 'Online Marketing · Plan' },
  { id: 'APR4120-OMC-CFA', name: 'APR4120-OMC-CFA', description: 'Online Marketing · CFA' },
  { id: 'APR4120-TESE-PLA', name: 'APR4120-TESE-PLA', description: 'Tech Service · Plan' },
  { id: 'APR4120-PPS-PLA', name: 'APR4120-PPS-PLA', description: 'Partner Profit · Plan' },
  { id: 'APR4120-NHR-PLA', name: 'APR4120-NHR-PLA', description: 'Non-HR Cost · Plan' },
  { id: 'APR4120-GI-CFA', name: 'APR4120-GI-CFA', description: 'Gross Inflow · CFA' },
  { id: 'APR4120-NHR-CFA', name: 'APR4120-NHR-CFA', description: 'Non-HR Cost · CFA' },
  { id: 'APR4110-HR-CFA', name: 'APR4110-HR-CFA', description: 'HR 4110 · CFA' },
  { id: 'APR4110-HR-PLA', name: 'APR4110-HR-PLA', description: 'HR 4110 · Plan' },
  { id: 'APR4120-HR-PLA', name: 'APR4120-HR-PLA', description: 'HR 4120 · Plan' },
  { id: 'PPR-NOEM', name: 'PPR-NOEM', description: 'Employee headcount' },
];

interface OutputSheetSelectorProps {
  disabled: boolean;
  onProcess: (selected: string[]) => void;
}

export function OutputSheetSelector({ disabled, onProcess }: OutputSheetSelectorProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set(OUTPUT_SHEETS.map(s => s.id)));

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  };

  const allSelected = selected.size === OUTPUT_SHEETS.length;

  return (
    <>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">2. Select output sheets</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Choose which APR sheets to generate. Unselected sheets will be skipped.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <button
            onClick={() => setSelected(new Set(OUTPUT_SHEETS.map(s => s.id)))}
            className="text-blue-600 hover:text-blue-700 font-medium transition-colors"
          >
            Select all
          </button>
          <span className="text-slate-300">·</span>
          <button
            onClick={() => setSelected(new Set())}
            className="text-slate-600 hover:text-slate-900 font-medium transition-colors"
          >
            Clear
          </button>
        </div>
      </div>

      <div className="border border-slate-200 rounded-lg overflow-hidden divide-y divide-slate-100">
        {OUTPUT_SHEETS.map(sheet => {
          const checked = selected.has(sheet.id);
          return (
            <label
              key={sheet.id}
              className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 cursor-pointer transition-colors"
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(sheet.id)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
              />
              <span className="text-sm font-medium text-slate-900 w-48">{sheet.name}</span>
              <span className="text-xs text-slate-500">{sheet.description}</span>
            </label>
          );
        })}
      </div>

      <div className="flex items-center justify-between mt-5">
        <div className="text-xs text-slate-500">
          <span className="font-semibold text-slate-900 tabular-nums">{selected.size}</span>
          <span> of {OUTPUT_SHEETS.length} selected</span>
          {!allSelected && selected.size > 0 && (
            <span className="ml-2 text-amber-600">
              · {OUTPUT_SHEETS.length - selected.size} will be skipped
            </span>
          )}
        </div>
        <button
          disabled={disabled || selected.size === 0}
          onClick={() => onProcess(Array.from(selected))}
          className={'inline-flex items-center gap-2 h-10 px-5 rounded-md font-medium text-sm transition-colors ' + (
            disabled || selected.size === 0
              ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
              : 'bg-blue-600 text-white hover:bg-blue-700'
          )}
        >
          <Play className="h-3.5 w-3.5" strokeWidth={2.5} />
          {disabled ? 'Upload files first' : 'Process ' + selected.size + ' sheet' + (selected.size !== 1 ? 's' : '')}
        </button>
      </div>
    </>
  );
}

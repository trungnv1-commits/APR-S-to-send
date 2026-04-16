import type { APRFileDescriptor } from '../../types/apr';

export const APR_FILE_REGISTRY: APRFileDescriptor[] = [
  { id: 'APR4110-HR-CFA',   fileName: 'APR4110-HR-CFA.xlsx',     krType: 'HR',   side: 'CFA', aprSeries: '4110' },
  { id: 'APR4110-HR-PLA',   fileName: 'APR4110-HR-PLA.xlsx',     krType: 'HR',   side: 'PLA', aprSeries: '4110' },
  { id: 'APR4120-GI-CFA',   fileName: 'APR4120-GI-CFA.xlsx',     krType: 'GI',   side: 'CFA', aprSeries: '4120' },
  { id: 'APR4120-GI-PLA',   fileName: 'APR4120-GI-PLA (3).xlsx', krType: 'GI',   side: 'PLA', aprSeries: '4120' },
  { id: 'APR4120-HR-PLA',   fileName: 'APR4120-HR-PLA.xlsx',     krType: 'HR',   side: 'PLA', aprSeries: '4120' },
  { id: 'APR4120-NHR-CFA',  fileName: 'APR4120-NHR-CFA.xlsx',    krType: 'NHR',  side: 'CFA', aprSeries: '4120' },
  { id: 'APR4120-NHR-PLA',  fileName: 'APR4120-NHR-PLA.xlsx',    krType: 'NHR',  side: 'PLA', aprSeries: '4120' },
  { id: 'APR4120-OMC-CFA',  fileName: 'APR4120-OMC-CFA.xlsx',    krType: 'OMC',  side: 'CFA', aprSeries: '4120' },
  { id: 'APR4120-OMC-PLA',  fileName: 'APR4120-OMC-PLA.xlsx',    krType: 'OMC',  side: 'PLA', aprSeries: '4120' },
  { id: 'APR4120-PPS-PLA',  fileName: 'APR4120-PPS-PLA.xlsx',    krType: 'PPS',  side: 'PLA', aprSeries: '4120' },
  { id: 'APR4120-TESE-PLA', fileName: 'APR4120-TESE-PLA.xlsx',   krType: 'TESE', side: 'PLA', aprSeries: '4120' },
  // PPR-NOEM is the headcount source used by PD221 (NNEM/NOEM blocks).
  // Not a true APR file but loaded through the same pipeline.
  { id: 'PPR-NOEM',         fileName: 'PPR-NOEM.xlsx',           krType: 'NOEM', side: 'PLA', aprSeries: '4120' },
];

/** Canonicalise a file name for matching: lowercase, strip " (N)" suffix,
 *  treat `_` and `-` as equivalent separators. */
function canonical(name: string): string {
  return name
    .replace(/\s*\(\d+\)\s*(?=\.xlsx$)/i, '')
    .replace(/_/g, '-')
    .toLowerCase();
}

/** Match uploaded file name to a registry descriptor */
export function matchFile(name: string): APRFileDescriptor | undefined {
  let match = APR_FILE_REGISTRY.find(d => d.fileName === name);
  if (match) return match;
  // Normalised equality: handles "(N)" suffixes and _<->- differences
  const c = canonical(name);
  match = APR_FILE_REGISTRY.find(d => canonical(d.fileName) === c);
  if (match) return match;
  // Fuzzy: match by id pattern (also normalised _<->-)
  for (const d of APR_FILE_REGISTRY) {
    if (c.includes(canonical(d.id))) return d;
  }
  return undefined;
}

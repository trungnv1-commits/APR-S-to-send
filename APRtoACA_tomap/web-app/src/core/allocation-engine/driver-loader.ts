/**
 * Parse Driver_Allocation.xlsx (sheet "Driver") into structured DriverData.
 *
 * Sheet layout (from user spec):
 *   - 3 sections in column A: "HC", "PBIS", "PBCP"
 *   - Each section: header row + 4 venture rows
 *   - Column B: Location (HN/SG)
 *   - Columns C+: monthly periods (M2501, M2502, ...)
 *
 * Section detection: scan column A case-insensitively for the labels.
 */
import * as XLSX from 'xlsx';
import type { DriverData, HCPerVenture, ShareByVenture, Location, VentureCode } from './types';
import { VENTURES } from './types';
import { NAME_TO_VENTURE, normalizeVentureName } from './cost-blocks';

interface ParsedSection {
  label: 'HC' | 'PBIS' | 'PBCP';
  startRow: number;
  periodCodes: string[];          // header row of section (M2501, M2502, ...)
  periodColIndices: number[];     // matching column indices in sheet
  rows: Array<{
    venture: VentureCode;
    location: Location;
    values: Record<string, number>;  // periodCode -> value
  }>;
}

function asString(v: unknown): string {
  return v == null ? '' : String(v);
}

function isPeriodCode(s: string): boolean {
  return /^[MQHY]\d{2,4}$/.test(s.trim());
}

/**
 * Parse Driver_Allocation.xlsx ArrayBuffer.
 * Throws if file is malformed or missing required sections.
 * Caller decides whether to surface the error or fall back to PPR-NOEM.
 */
export function parseDriverFile(buffer: ArrayBuffer): DriverData {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: false, cellFormula: false });
  const sheetName = wb.SheetNames.includes('Driver') ? 'Driver' : wb.SheetNames[0];
  if (!sheetName) throw new Error('Driver_Allocation: no sheets found');
  const ws = wb.Sheets[sheetName];
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null, blankrows: true });

  const hc = parseSection(grid, 'HC');
  const pbis = parseSection(grid, 'PBIS');
  const pbcp = parseSection(grid, 'PBCP');

  if (!hc) throw new Error('Driver_Allocation: section "HC" not found in column A');

  // Build location from HC section (HC is the source of truth for location).
  const location: Record<VentureCode, Location> = {} as Record<VentureCode, Location>;
  for (const r of hc.rows) location[r.venture] = r.location;
  // Default any missing venture to HN to avoid undefined.
  for (const v of VENTURES) if (!location[v]) location[v] = 'HN';

  const data: DriverData = {
    hc: pivotByPeriod(hc, 'hc') as Record<string, HCPerVenture>,
    pbis: pbis ? (pivotByPeriod(pbis, 'share') as Record<string, ShareByVenture>) : {},
    pbcp: pbcp ? (pivotByPeriod(pbcp, 'share') as Record<string, ShareByVenture>) : {},
    location,
  };
  return data;
}

function parseSection(
  grid: unknown[][],
  label: 'HC' | 'PBIS' | 'PBCP',
): ParsedSection | null {
  // Find row whose col A matches the label (case-insensitive)
  let startRow = -1;
  for (let r = 0; r < grid.length; r++) {
    const cell = asString(grid[r]?.[0]).trim().toUpperCase();
    if (cell === label) { startRow = r; break; }
  }
  if (startRow < 0) return null;

  // Extract period codes from header row of section
  const headerRow = grid[startRow] ?? [];
  const periodCodes: string[] = [];
  const periodColIndices: number[] = [];
  for (let c = 2; c < headerRow.length; c++) {
    const v = asString(headerRow[c]).trim();
    if (isPeriodCode(v)) {
      periodCodes.push(v);
      periodColIndices.push(c);
    }
  }

  // Read venture rows: scan startRow+1 onwards until blank row in col A or label change
  const rows: ParsedSection['rows'] = [];
  for (let r = startRow + 1; r < grid.length; r++) {
    const nameRaw = asString(grid[r]?.[0]).trim();
    if (!nameRaw) break;  // section ends at blank row in col A
    const upper = nameRaw.toUpperCase();
    if (upper === 'HC' || upper === 'PBIS' || upper === 'PBCP') break;

    const code = NAME_TO_VENTURE[normalizeVentureName(nameRaw)];
    if (!code) continue;  // unknown venture name, skip silently

    const loc = asString(grid[r]?.[1]).trim().toUpperCase();
    const location: Location = loc === 'SG' ? 'SG' : 'HN';

    const values: Record<string, number> = {};
    for (let i = 0; i < periodCodes.length; i++) {
      const v = grid[r]?.[periodColIndices[i]];
      if (typeof v === 'number') values[periodCodes[i]] = v;
      else if (typeof v === 'string') {
        // Excel stores % as numbers usually; tolerate "12%" string just in case.
        const cleaned = v.replace('%', '').trim();
        const n = Number(cleaned);
        if (Number.isFinite(n)) {
          values[periodCodes[i]] = label === 'HC' ? n : n / 100;
        }
      }
    }
    rows.push({ venture: code, location, values });
  }

  return { label, startRow, periodCodes, periodColIndices, rows };
}

/**
 * Pivot section data to: { period -> { venture -> value } }.
 * Periods with NO data for any venture are omitted (so PBIS empty rows
 * properly become "undefined for this period" -> fallback PBC kicks in).
 */
function pivotByPeriod(
  section: ParsedSection,
  kind: 'hc' | 'share',
): Record<string, Record<VentureCode, number>> {
  const out: Record<string, Record<VentureCode, number>> = {};
  for (const period of section.periodCodes) {
    let anyValue = false;
    const bucket: Record<VentureCode, number> = { TER: 0, AST: 0, SMI: 0, VIS: 0 };
    for (const r of section.rows) {
      const v = r.values[period];
      if (v != null && Number.isFinite(v)) {
        bucket[r.venture] = v;
        anyValue = true;
      }
    }
    // For HC: keep period only if at least one venture has a value.
    // For share (PBIS/PBCP): same — empty period -> not in dict -> fallback PBC.
    if (anyValue) out[period] = bucket;
    void kind;  // currently same logic, reserved for future kind-specific behavior
  }
  return out;
}

/**
 * Pre-compute a boolean mask: 1 where criteria matches, 0 otherwise.
 */
export function precomputeMask(
  col: string[],
  target: string,
  useTrim: boolean = false
): Uint8Array {
  const mask = new Uint8Array(col.length);
  const t = useTrim ? target.trim() : target;
  for (let i = 0; i < col.length; i++) {
    const v = useTrim ? (col[i] || '').trim() : (col[i] || '');
    mask[i] = v === t ? 1 : 0;
  }
  return mask;
}

/**
 * Combine multiple masks with AND logic.
 */
export function combineMasks(...masks: Uint8Array[]): Uint8Array {
  if (masks.length === 0) return new Uint8Array(0);
  const len = masks[0].length;
  const result = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    let ok = 1;
    for (const m of masks) {
      if (!m[i]) { ok = 0; break; }
    }
    result[i] = ok;
  }
  return result;
}

/**
 * Fast sum using pre-computed mask.
 */
export function sumWithMask(values: Float64Array, mask: Uint8Array): number {
  let total = 0;
  for (let i = 0; i < values.length; i++) {
    if (mask[i]) total += values[i];
  }
  return total;
}

/**
 * SUMIFS equivalent: sum values where all criteria match.
 */
export function sumifs(
  sumRange: Float64Array,
  ...criteriaPairs: [string[], string][]
): number {
  let total = 0;
  for (let i = 0; i < sumRange.length; i++) {
    let allMatch = true;
    for (const [range, target] of criteriaPairs) {
      if ((range[i] || '') !== target) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) total += sumRange[i];
  }
  return total;
}

/**
 * SUMIFS with TRIM+CLEAN on target (for OMC IF wrapper in CFA1).
 * Empty target matches all rows.
 */
export function sumifsWithTrimTarget(
  sumRange: Float64Array,
  criteriaRange: string[],
  targetValue: string
): number {
  const target = targetValue.trim();
  if (target === '') {
    let total = 0;
    for (let i = 0; i < sumRange.length; i++) total += sumRange[i];
    return total;
  }
  let total = 0;
  for (let i = 0; i < sumRange.length; i++) {
    if ((criteriaRange[i] || '') === target) total += sumRange[i];
  }
  return total;
}

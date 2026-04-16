/**
 * CFA3-ToKRF: 621 rows x 284 cols.
 * Structure: GI (3 rows) + 47 KR nodes x 13 HR rows = 614 data rows.
 * Sources: APR4120-GI-CFA, APR4120-OMC-CFA, APR4120-NHR-CFA, APR4110-HR-CFA
 */
import type { APRFileMap } from "../../types/apr";
import { APR_COL, getPeriodCol } from "../../types/apr";
import type { ConsolidationSheet, OutputRow } from "../../types/consolidation";
import { KR_TREE_62 } from "./shared/kr-tree-template";
import type { KRTreeNode } from "./shared/kr-tree-template";
import { precomputeMask, combineMasks, sumWithMask } from "../formula-engine";
import {
  TOCDT_TOTAL_COLS, PERIOD_COL_COUNT, createEmptyRow,
  computeChildSum, computeSumRange
} from "./shared/formula-utils";

const HR_TMPL = [
  { h: 0,  hr1: "",     hr2: "",    hr3: "",     t: "TOTAL" },
  { h: 1,  hr1: "NHRC", hr2: "",    hr3: "",     t: "NHRC" },
  { h: 2,  hr1: "HRC",  hr2: "",    hr3: "",     t: "HRC_TOTAL" },
  { h: 3,  hr1: "HRC",  hr2: "SAL", hr3: "",     t: "HR_LEAF" },
  { h: 4,  hr1: "HRC",  hr2: "BON", hr3: "",     t: "BON_TOTAL" },
  { h: 5,  hr1: "HRC",  hr2: "BON", hr3: "GI",   t: "HR_LEAF" },
  { h: 6,  hr1: "HRC",  hr2: "BON", hr3: "PL2",  t: "HR_LEAF" },
  { h: 7,  hr1: "HRC",  hr2: "BON", hr3: "PL3",  t: "HR_LEAF" },
  { h: 8,  hr1: "HRC",  hr2: "BON", hr3: "PL7",  t: "HR_LEAF" },
  { h: 9,  hr1: "HRC",  hr2: "BON", hr3: "SAL",  t: "HR_LEAF" },
  { h: 10, hr1: "HRC",  hr2: "BON", hr3: "NOEM", t: "HR_LEAF" },
  { h: 11, hr1: "HRC",  hr2: "PIT", hr3: "",     t: "HR_LEAF" },
  { h: 12, hr1: "HRC",  hr2: "INS", hr3: "",     t: "HR_LEAF" },
] as const;

function buildBE(hr1: string, hr2: string, hr3: string): string {
  return [hr1, hr2, hr3].filter(v => v).join("-");
}

function fillMeta(row: OutputRow, bd: string, krName: string, hr1: string, hr2: string, hr3: string): void {
  row[APR_COL.IO] = "O";
  row[APR_COL.FNF] = "FNF";
  const parts = bd ? bd.split("-") : [];
  for (let i = 0; i < 8; i++) row[APR_COL.KR1 + i] = parts[i] || "";
  row[APR_COL.KR_NAME] = krName;
  row[APR_COL.HR1] = hr1;
  row[APR_COL.HR2] = hr2;
  row[APR_COL.HR3] = hr3;
  row[APR_COL.BD] = bd;
  row[APR_COL.BE] = buildBE(hr1, hr2, hr3);
}

function isLeaf(n: KRTreeNode): boolean {
  return n.nodeType === "GI" || n.nodeType === "OMC" || n.nodeType === "NHR" || n.nodeType === "HR";
}

/** Resolve SINGLE_REF chain: returns the actual BD a node ultimately points to */
function resolveBD(offset: number, tree: KRTreeNode[]): string | null {
  const n = tree[offset];
  if (!n) return null;
  if (n.nodeType === "SINGLE_REF" && n.refOffset !== undefined) {
    return resolveBD(n.refOffset, tree);
  }
  return n.bd;
}

function sumPeriods(target: OutputRow, sources: OutputRow[]): void {
  for (let p = APR_COL.PERIOD_START; p <= APR_COL.PERIOD_END; p++) {
    let s = 0;
    for (const src of sources) s += (typeof src[p] === "number" ? src[p] as number : 0);
    target[p] = s;
  }
}

export function buildCFA3ToKRF(
  aprFiles: APRFileMap,
  header: OutputRow[],
  onProgress?: (block: number, total: number) => void
): ConsolidationSheet {
  const giCFA = aprFiles.get("APR4120-GI-CFA")!;
  const omcCFA = aprFiles.get("APR4120-OMC-CFA")!;
  const nhrCFA = aprFiles.get("APR4120-NHR-CFA")!;
  const hrCFA = aprFiles.get("APR4110-HR-CFA")!;

  const bdToNode = new Map<string, KRTreeNode>();
  for (const n of KR_TREE_62) {
    if (n.offset >= 3 && !bdToNode.has(n.bd)) bdToNode.set(n.bd, n);
  }
  const krNodes = [...bdToNode.values()];
  const totalDataRows = 3 + krNodes.length * 13;
  const allData: OutputRow[] = new Array(totalDataRows);
  const bdStartRow = new Map<string, number>();

  // GI (3 rows)
  for (let i = 0; i < 3; i++) {
    const node = KR_TREE_62[i];
    const row = createEmptyRow(TOCDT_TOTAL_COLS);
    fillMeta(row, node.bd, node.krName, "", "", "");
    if (node.nodeType === "GI") {
      const mask = precomputeMask(giCFA.colBD, node.bd);
      for (let p = 0; p < PERIOD_COL_COUNT; p++) {
        row[APR_COL.PERIOD_START + p] = sumWithMask(
          getPeriodCol(giCFA.data, APR_COL.PERIOD_START + p), mask);
      }
    }
    allData[i] = row;
  }
  for (let p = APR_COL.PERIOD_START; p <= APR_COL.PERIOD_END; p++) {
    allData[1][p] = allData[2][p];
    allData[0][p] = allData[2][p];
  }

  // 47 KR nodes x 13 HR rows
  for (let k = 0; k < krNodes.length; k++) {
    const node = krNodes[k];
    const startRow = 3 + k * 13;
    bdStartRow.set(node.bd, startRow);
    const block: OutputRow[] = new Array(13);

    for (const tmpl of HR_TMPL) {
      const row = createEmptyRow(TOCDT_TOTAL_COLS);
      fillMeta(row, node.bd, node.krName, tmpl.hr1, tmpl.hr2, tmpl.hr3);

      // NHRC row: ALWAYS try NHR-CFA / OMC-CFA match (BD-based)
      // This handles cases where primary node is CHILD_SUM but BD exists in source
      if (tmpl.t === "NHRC") {
        const source = node.nodeType === "OMC" ? omcCFA : nhrCFA;
        const mask = precomputeMask(source.colBD, node.bd);
        for (let p = 0; p < PERIOD_COL_COUNT; p++) {
          row[APR_COL.PERIOD_START + p] = sumWithMask(
            getPeriodCol(source.data, APR_COL.PERIOD_START + p), mask);
        }
      }
      // HR_LEAF rows: ALWAYS try HR-CFA match (if BD not in source, result = 0)
      // This allows BD=KRF-BAC-OTH-OTH-COMP block to get HR data even though
      // its primary node is CHILD_SUM (not HR leaf)
      else if (tmpl.t === "HR_LEAF") {
        const bdMask = precomputeMask(hrCFA.colBD, node.bd, true);
        const hr1Mask = precomputeMask(hrCFA.colAP, tmpl.hr1, true);
        const hr2Mask = precomputeMask(hrCFA.colAQ, tmpl.hr2, true);
        const mask = tmpl.hr3
          ? combineMasks(bdMask, hr1Mask, hr2Mask, precomputeMask(hrCFA.colAR, tmpl.hr3, true))
          : combineMasks(bdMask, hr1Mask, hr2Mask);
        for (let p = 0; p < PERIOD_COL_COUNT; p++) {
          row[APR_COL.PERIOD_START + p] = sumWithMask(
            getPeriodCol(hrCFA.data, APR_COL.PERIOD_START + p), mask);
        }
      }
      block[tmpl.h] = row;
    }

    // Aggregate within block (Excel: HRC = SAL+PIT+INS, BON shown separately).
    // BON total (block[4]) is computed for display breakdown only, NOT summed into HRC.
    computeSumRange(block[4], block.slice(5, 11));
    computeChildSum(block[2], [block[3], block[11], block[12]]);
    computeChildSum(block[0], [block[1], block[2]]);

    for (let r = 0; r < 13; r++) allData[startRow + r] = block[r];
    onProgress?.(k + 1, krNodes.length);
  }

  // Parent nodes: bottom-up
  for (let k = krNodes.length - 1; k >= 0; k--) {
    const node = krNodes[k];
    if (isLeaf(node)) continue;
    const startRow = bdStartRow.get(node.bd)!;

    let childBDs: string[] = [];
    if (node.childOffsets) {
      // Resolve SINGLE_REF chain for each child (e.g. offset 49 -> 50 -> KRF-BAC-OTH-OTH-COMP)
      childBDs = [...new Set(
        node.childOffsets.map(o => resolveBD(o, KR_TREE_62)).filter(Boolean) as string[]
      )];
    } else if (node.sumRange) {
      const bds = new Set<string>();
      for (let o = node.sumRange[0]; o <= node.sumRange[1]; o++) {
        const rb = resolveBD(o, KR_TREE_62);
        if (rb) bds.add(rb);
      }
      childBDs = [...bds];
    } else if (node.refOffset !== undefined) {
      const rb = resolveBD(node.refOffset, KR_TREE_62);
      if (rb) childBDs = [rb];
    }

    // Exclude self BD to avoid double counting (e.g. OTH-OTH parent has child OTH-OTH itself)
    const externalChildBDs = childBDs.filter(bd => bd !== node.bd);

    for (let h = 0; h < 13; h++) {
      const parentRow = allData[startRow + h];
      // ADD external children to existing parent values (don't overwrite)
      // Self BD is implicitly included because parentRow already has its Pass 1 data
      for (let p = APR_COL.PERIOD_START; p <= APR_COL.PERIOD_END; p++) {
        let sum = (typeof parentRow[p] === "number" ? parentRow[p] as number : 0);
        for (const cbd of externalChildBDs) {
          const cs = bdStartRow.get(cbd);
          if (cs !== undefined) {
            const childRow = allData[cs + h];
            sum += (typeof childRow[p] === "number" ? childRow[p] as number : 0);
          }
        }
        parentRow[p] = sum;
      }
    }
  }

  return {
    name: "CFA3-ToKRF",
    sheetId: "CFA3",
    header: header.map(r => r.slice(0, TOCDT_TOTAL_COLS)),
    data: allData,
    totalCols: TOCDT_TOTAL_COLS,
  };
}

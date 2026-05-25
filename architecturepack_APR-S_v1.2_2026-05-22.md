# ArchitecturePack: APR-S
**Version:** v1.2
**Date:** 2026-05-22
**Owner:** Apero Technologies Group
**Source basis (current codebase as of 2026-05-22):**
- `RAWtoAPR/webapp/` (Pipeline 1: RAW → APR, FastAPI/Python)
- `APRtoACA_tomap/web-app/src/core/` (Pipeline 2: APR → ACA + Allocation Engine, React/TS)
- `orchestrator/` (Unified React frontend, port 5174)
- `pipeline_flow_APR-S.md` (functional flow doc by KRF)
- `Layer_Event-v1.txt` (Task classification reference — `OneDrive/ACA_Folder/Archive/`)

**Changes since v1.2 (2026-04-15):**
- ✚ Cost Allocation Engine (PL2 → PL7 waterfall) — `allocation-engine/` module
- ✚ `Driver_Allocation.xlsx` input (HC + PBIS + PBCP per period)
- ✚ `applyAllocationToPD221()` — fills PRM-PL{n} venture rows + forces HQ rows = 0
- ✚ BigQuery upload chain (`bq_uploader.py`, `row_to_cell.py`)
- ✚ BigQuery cell-format tables: `so_rows_v2 → so_cell_raw_v2 → so_cell_processed_v2 → fpa_t3_core.so_cell` / `ACTUAL_FPA_T.fpa_actual_apr`
- ✚ Pre-allocation logic (PM_Split → PE_Split) — documented for GAC manual pre-process
- ✚ HR-pipeline cache invalidation by mtime (`_extracted/` cache)
- ✚ SAP HQ-overhead treatment (engine forces SAP × PRM-PL{n} = 0)

---

## 0. Overview & Scope

### 0.1 System Purpose
APR-S v1.2 is a **3-stage financial consolidation pipeline** that:
1. Converts 8 RAW operational files → 12 APR files (281 cols each)
2. Builds 1 ACA workbook (6 consolidation sheets + PD221 + SO-330)
3. Runs cost allocation engine (PL2 → PL7) on PD221, then optionally uploads SO-330 to BigQuery

### 0.2 Pipeline Chain
```
RAW Files (8)
   │
   ▼  Pipeline 1 (RAWtoAPR) — Python/FastAPI :8000
12 APR Files (281 cols)
   │
   ▼  Pipeline 2 (APRtoACA) — React/SheetJS browser
PD221 (23,413 rows) + 6 ACA + Driver_Allocation
   │
   ▼  Allocation Engine — browser
PD221 with PRM-PL2..PL7 filled (4 ventures × 6 PL)
   │
   ▼  SO-330 builder — browser
SO-330 (38,299 rows)
   │
   ▼  BigQuery uploader (optional) — Python :8000
fpa-t-494007.{fpa_t3_core.so_cell | ACTUAL_FPA_T.fpa_actual_apr}
```

### 0.3 Components
| Layer | Tech | Port | Role |
|---|---|---|---|
| **Orchestrator UI** | React 19 + TS + Vite | 5174 | Unified frontend, step wizard, progress |
| **Pipeline 1 BE** | Python 3.12 + FastAPI + openpyxl + pandas | 8000 | RAW→APR conversion, BigQuery uploader |
| **Pipeline 2 Core** | React/TS + SheetJS (`@pipeline2` alias) | (browser) | APR→ACA + Allocation Engine |
| **Shared Config** | `Config510,530_Old.xlsx`, `PPR_Template.xlsx` | (BE) | Served by Pipeline 1, consumed by both |
| **BigQuery** | `fp-a-project` (staging) + `fpa-t-494007` (final) | — | Cell-format storage, downstream analytics |

---

## 1. EntityRelationshipDescription

### 1.1 Source Entities (RAW Layer — Pipeline 1 Input)

| Entity | File | Cols | Key Fields | Role |
|---|---|---|---|---|
| **GI** | `RAW_GI_T3_*.xlsx` | 14 | pnl, marketer, partner, VND, Period | Gross Inflow (revenue) |
| **OMC** | `RAW_OMC_T3_*.xlsx` | 16 | pnl, marketer, partner, VND, Period | Online Marketing Cost |
| **TESE** | `TESE (toPL3)_*.xlsx` | 5 (embedded) | Categories, Amount, Period | Tech Service Cost (Server) |
| **PPS** | `PPS (toPL4)_*.xlsx` | 11 (embedded) | MKTer, partner, VND, Period | Partner Profit Share |
| **PM_Unpivot** | `RAW_PM_Unpivot_T3_*.xlsm` | 36 | CDT1, Budget Code, Amount, Period | Multi-purpose for CFA sheets |
| **PE_Split** | `PE_Split_T3_*.xlsm` | 37 | CDT1, Budget Code, Chi phi phan bo, Status, Period | Non-HR cost (GAC/AVHR/COS-OPS-OTH/TESE-LIC/API) |
| **HR_Data** | `HR_Data.xlsx` | ~22 | CDT chain, EmpTrack, Count, Period | Headcount (PPR-NOEM source) |
| **APR-SEC-HQ** | `APR-SEC - HQ.xlsm` | 5 sheets | APR3120/3310/3320-PLA | HR salary HQ pipeline |
| **APR-SEC-NonHQ** | `APR-SEC - Non-HQ.xlsm` | 5 sheets | APR3120/3310/3320-PLA | HR salary non-HQ pipeline |
| **Driver_Allocation** ✨ | `Driver_Allocation.xlsx` | 26 | HC, PBIS, PBCP per period | Allocation engine drivers |

### 1.2 Config Entities (Shared Reference)

| Entity | Source | Role | Lookup Pattern |
|---|---|---|---|
| **ConfigPD510.CDT1** | rows 64-129 | PnL/Category → CDT1 | col D → col B |
| **ConfigPD510.CDT2_main** | rows 1229-1876 | Marketer → CDT2 | col E → col C |
| **ConfigPD510.CDT2_pm** | rows 136-179 | Old budget → CDT2 (PM only) | col D → col B |
| **ConfigPD510.PT1** | rows 270-552 | Product ID → Product Type | col G → col F |
| **ConfigPD510.OwnType** | rows 746-868 | Partner → Ownership | col D → col B |
| **ConfigPD510.EGT** | rows 1228-1728 | Marketer → 5 EGT levels | col E → cols F-J |
| **ConfigPD510.LE1/LE2** | rows 239-263 | Phap nhan ↔ LE2 ↔ Country | col F ↔ col B ↔ col D |
| **ConfigPD530.KR_Tree** | rows 11-134 | KR1-8 hierarchy + KRCodeFull + HR1-3 | col 54 → cols 11-19, 43-45 |
| **PPR_Template** | `PPR_Template.xlsx` | 7-row header, 281-col output shell | — |
| **PD221_Skeleton** ✨ | bundled `pd221-skeleton-data.ts` (~5MB) | 19,203 rows + formulas in col 286 (KA) | — |

### 1.3 Intermediate Entities (Pipeline 1 Output → Pipeline 2 Input)

12 APR files (281 cols each, rows 1-7 = template header):

| # | Entity | Source | KR Output | Data Row |
|---|---|---|---|---|
| 1 | APR4120-GI-PLA | GI | KRF-GI-GI-GI | row 8 |
| 2 | APR4120-GI-CFA | PM_Unpivot (KR1=GI) | KRF-GI-GI-GI | row 8 |
| 3 | APR4120-OMC-PLA | OMC | KRF-BAC-OPX-CAC-MAC-OMC | row 8 |
| 4 | APR4120-OMC-CFA | OMC (Period CFA) | same | row 8 |
| 5 | APR4120-TESE-PLA | TESE (dynamic KR) | KRF-BAC-OPX-COS-OPS-TESE-{SERV/LIC/API} | row 8 |
| 6 | APR4120-PPS-PLA | PPS | KRF-BAC-OPX-COS-OPS-PPS | row 8 |
| 7 | APR4120-NHR-PLA | PE_Split | Dynamic (20+ KR) | row 8 |
| 8 | APR4120-NHR-CFA | PM_Unpivot (exclude GI/OMC/HRC) | Dynamic | row 8 |
| 9 | APR4110-HR-CFA | PM_Unpivot (HR1=HRC) | KRF-BAC-OTH-OTH-COMP | row 8 |
| 10 | APR4110-HR-PLA | APR-SEC-HQ + Non-HQ (3310 spill+3320 sumifs) | same | **row 9** |
| 11 | APR4120-HR-PLA | APR-SEC (3320 spill+sumifs) | 6 unique KR | **row 9** |
| 12 | PPR-NOEM | HR_Data | — | row 8 (spill A8) |

### 1.4 Pipeline 2 Output Entities

| Entity | Rows | Cols | Block Structure | Source APR |
|---|---|---|---|---|
| **CFA1-ToLE** | ~999 | 283 | 16 × 62 | 4 CFA files |
| **CFA2-ToCDT** | ~7,944 | 284 | 128 × 62 | 4 CFA files |
| **CFA3-ToKRF** | ~622 | 284 | 1+9 × 62 | 4 CFA files |
| **PLA1-ToLE** | ~999 | 283 | 16 × 62 | 3 PLA files |
| **PLA2-ToCDT** | ~7,944 | 284 | 128 × 62 | 3 PLA files |
| **PLA3-ToKRF** | ~620 | 284 | 1+43 × 13 | 6 PLA files |
| **PD221** | 19,203 | 287 | Hybrid skeleton + JS-eval + engine fill | 8 APR/PPR + skeleton + engine |
| **SO-330** | 38,299 | 287 | Concatenation (7 sheets) | CFA1-3 + PLA1-3 + PD221 |

### 1.5 BigQuery Entities ✨

| Table | Project.Dataset.Table | Schema | Role |
|---|---|---|---|
| **so_rows_v2** | `fp-a-project.alloc_input.so_rows_v2` | ROW format (1 row = 1 SO-330 row + period cols) | Raw upload from SO-330 xlsx |
| **so_cell_raw_v2** | `fp-a-project.alloc_stage.so_cell_raw_v2` | CELL format (unpivoted) | Intermediate cells |
| **so_cell_processed_v2** | `fp-a-project.alloc_stage.so_cell_processed_v2` | CELL format, cleaned | Final cells in fp-a-project |
| **so_cell** | `fpa-t-494007.fpa_t3_core.so_cell` | 116 cols (109 common + 7 generated) | Plan target |
| **fpa_actual_apr** ✨ | `fpa-t-494007.ACTUAL_FPA_T.fpa_actual_apr` | 117 cols (110 common + 7 generated, +`is_rollup`) | Actual target |

7 generated cols: `cell_id` (CELL-UUID), `entry_id` (= batch UUID), `yb_full_code` (KR1-8 + CDT1-HR1 concat), `xperiod_code` (= now_np), `zb_full_code` (cat-pack-src-freq | scn | alt), `created_at`, `updated_at`.

### 1.6 Relationship Diagram

```
[RAW × 8] ──── Pipeline 1 ────► [APR × 12]
   │           (UnifiedParser +                │
   │            UnifiedMapper +                │
   │            HRPipeline +                   │
   │            PPRNoemPipeline)               │
   │                                           ▼
[Config PD510] ◄──── shared ────► [APR Reader]
[Config PD530]                          │
[PPR_Template]                          ▼
                                  [Consolidation × 6]
                                        │
[PD221 Skeleton] ◄──── embedded ──► [PD221 Builder]
                                        │
[Driver_Allocation] ◄────────────► [Allocation Engine]
                                        │  applyAllocationToPD221:
                                        │  ─ fill 4 venture × 6 PL rows
                                        │  ─ force HQ × 6 PL = 0
                                        ▼
                                  [SO-330 Builder]
                                        │
                                  [Validation × 10 rules]
                                        │
                              ┌─────────┴─────────┐
                              ▼                   ▼
                       [Download xlsx]    [Upload to BigQuery]
                                                  │
                                              [so_rows_v2]
                                                  │
                                          [row → cell convert]
                                                  │
                                          [so_cell_processed_v2]
                                                  │
                                          [Copy to fpa-t-494007]
```

---

## 2. ProcessDescription

### 2.1 End-to-End (5 Phases + 1 optional)

| Phase | % | Location | Process | Output |
|---|---|---|---|---|
| 1. Upload | 0–10 | BE FastAPI | `POST /api/upload` stores RAW files; auto-detect type by filename | UploadResult[] |
| 2. Generate APR | 10–35 | BE FastAPI | `POST /api/process` parses → maps (8 layers) → aggregates → generates `.xlsx`; special routes: HR-PLA (APR_SEC_HQ), PPR-NOEM | 12 `.xlsx` |
| 3. Transfer | 35–50 | Orchestrator | Loop `GET /api/download/{file}` → wrap as `File`; fetch config + template + (optional) Driver_Allocation | File[] in memory |
| 4. Build ACA | 50–85 | Browser | `readAllAPRFiles()` → `buildAllConsolidations()` × 6 → `buildPD221()` (skeleton + JS-eval SUMIFS) | 7 ConsolidationSheet |
| 4b. Allocation Engine ✨ | 85–92 | Browser | `buildAllocationSection(pd221, {driverFile, pprNoem})` → `applyAllocationToPD221()` mutates PRM-PL rows | 24 × 203 = 4,872 cells filled |
| 5. SO-330 + Validate | 92–100 | Browser | `buildSO330(7sheets)` → `validateAllSheets()` → exporter | 3 xlsx + report |
| 6. Upload BQ (optional) | — | BE FastAPI | `POST /api/upload-bq{,-direct,-from-output}` → `upload_so330_to_bq()` → `convert_rows_to_cells()` | Rows in BigQuery |

### 2.2 Pipeline 1 — Parser/Mapper/Aggregator (BE)

**Decision tree per RAW file:**
```
detect_sheet_type(filename) → SHEET_CONFIGS[type]
read_mode == "simple"   → pd.read_excel(sheet, header)
read_mode == "embedded" → pd.read_excel header=None, slice cols
```

**8-layer mapping (UnifiedMapper):**
1. CDT1 = `cdt1_lookup[split_pipe(pnl_raw)]` or `"HQ1"`
2. CDT4 = `raw[col_marketer]`; CDT2 = `cdt2_lookup[CDT4]` or `cdt2_pm_lookup[split_pipe(cdt2_raw)]`
3. PT2 = `raw[col_product_id]`; PT1 = `pt1_lookup[PT2]` or `"OT"`
4. OwnType = `"IH"` if empty else `owntype_lookup[partner]` or `"PN"`
5. EGT1-5 = `egt_lookup[CDT4]` (GI/OMC only)
6. LE2 = `le2_lookup[phap_nhan]`; LE1 = `le1_lookup[LE2]` (PM only)
7. HR1 = `cfg.hr1_default` OR `hr1_lookup[budget_code.split("|")[0]]`
8. KR Block = `cfg.kr_codes` (static) OR `PD530.resolve_kr_from_raw(key)` (dynamic)

**Special pipelines:**
- **HR-PLA** (`hr_pipeline.py`) — read APR3120/3310/3320-PLA from APR-SEC.xlsm with mtime-validated cache (`_extracted/`); spill from row 9
- **PPR-NOEM** (`ppr_noem_pipeline.py`) — read HR_Data; spill from A8, SUMIFS by BE+KE+KF

**Aggregation:** group by 40-dim key → sum per period → `APRGenerator` writes to PPR_Template shell.

### 2.3 Pipeline 2 — APR Reader + Consolidation Builders (FE)

**APR Reader** (`apr-reader/index.ts`): for each file → `XLSX.read(buffer)` → `sheet_to_json({header:1}).slice(7)` → pre-extract columns S(18)/AY(50)/BD(55)/BE(56)/AP/AQ/AR + composite keys (JW/JX/JY/JV/AK depending on file type).

**6 Consolidation Builders:**
- **CFA1/PLA1-ToLE** — 16 blocks × 62 rows, SUMIFS or SUMPRODUCT
- **CFA2/PLA2-ToCDT** — 128 blocks × 62 rows, SUMPRODUCT[+TRIM]
- **CFA3/PLA3-ToKRF** — 1 main + 9-43 sub-blocks
- Each block iterates 62 KR-tree offsets — LEAF nodes evaluate against APR data via pre-computed masks; PARENT nodes accumulate via CHILD_SUM / SUM_RANGE / SINGLE_REF / CROSS_BLOCK.

**PD221 Hybrid Builder** (`pd221-pla4.ts`):
- Reconstructs 19,203-row skeleton from `pd221-skeleton-data.ts`
- For each row's formula in col 286 (KA):
  - If `=SUMIFS(<known_source>!...)` → parse criteria → evaluate JS against APR sheet → write literal to period cols 78-280
  - If parent (`=EC..-EC..`, `=SUM(EC..:EC..)`, etc.) → resolve recursively using P_* regex patterns (10+ patterns: P_SUM_RANGE, P_SUBTRACT, P_IFERROR_ALLOC, P_IFERROR_TAX_ALLOC, …)

### 2.4 Allocation Engine ✨ (`allocation-engine/`)

`buildAllocationSection(pd221, {driverFile, pprNoem})` → computes 6 PL levels × 4 ventures per period.

```
1. buildPeriodColMapWithProvenance(pd221)
2. validateSkeleton(pd221) → V8 sanity check
3. Resolve HC source: Driver_Allocation.xlsx → PPR-NOEM fallback → "no_data"
4. Synthesize Q/H/Y aggregates from monthly HC (+ PBIS/PBCP shares)
5. resolveAllRows(pd221) — cache row indices for each cost block
6. For each period: computeWaterfall(pd221, resolved, period, hc, driverData)
7. buildAllocationRows() — 4 venture × 6 PL = 24 rows in 287-col shape
8. validateDrivers + validateWaterfall + buildReport
```

**Cost block registry** (`cost-blocks.ts`):
| Group | Codes | KR path | Driver |
|---|---|---|---|
| PL2 | OMC, CAC-OTH | BAC-OPX-CAC-* | PBC |
| PL3 | TESE | BAC-OPX-COS-OPS-TESE | PBC |
| PL4 | PPS | BAC-OPX-COS-OPS-PPS | PNL (drop) |
| PL5 | COMP, COS-OPS-OTH | BAC-OTH-OTH-COMP; BAC-OPX-COS-OPS-OTH | PBC; PBIS |
| PL6/PL7 GAC | RNT, BRC, CUL, REC, TRA, GAC-OTH, GAC-MGM-OTH | BAC-OPX-GAC-* | PBR(RNT); PBC(others) |
| PL6/PL7 OTH | OTH (AVHR) | BAC-OPX-CAC-MAC-OTH | PBC |
| PL7 CPX | CPX-PAR/INF-OTH/INF-SET/BIZ/DEV/OTH | BAC-CPX-CPX-* | PBC |

`applyAllocationToPD221(pd221, waterfalls, periodColMap)`:
- For each PL level → locate skeleton row by KRCF (col 282) + CDT1 (col 18)
- Write engine value into the 4 venture rows
- **Force HQ rows (SAP/HQ1/HQ2/MGM) = 0** at all 6 PL levels (`HQ_ZEROED_AT_PRM`)

### 2.5 SO-330 Builder

Pure values-only concatenation of [CFA1, CFA2, CFA3, PLA1, PLA2, PLA3, PD221] with `Source:` separator + tag in col H, plus 5 supplementary placeholder blocks (`220..260. SI-PRM-PLA4-ACT-PL3..PL7`).

### 2.6 BigQuery Upload Chain ✨

```
SO-330.xlsx
   │
   ▼  upload_so330_to_bq() — engine/bq_uploader.py
fp-a-project.alloc_input.so_rows_v2   (ROW format, 1 row per Excel row + period cols)
   │
   ▼  convert_rows_to_cells() — engine/row_to_cell.py
fp-a-project.alloc_stage.so_cell_raw_v2       (unpivoted, 1 row per cell)
   │
   ▼  MERGE  (dedup by upload_batch_id)
fp-a-project.alloc_stage.so_cell_processed_v2  (cleaned, final)
   │
   ▼  INSERT (manual / scripted)
fpa-t-494007.{fpa_t3_core.so_cell | ACTUAL_FPA_T.fpa_actual_apr}
```

Each ROW carries `upload_batch_id`, `source_file`, `source_row_no`, `so_row_id`, `uploaded_at`. The conversion stage adds 7 generated columns (`cell_id`, `entry_id`, `yb_full_code`, `xperiod_code`, `zb_full_code`, `created_at`, `updated_at`).

### 2.7 Validation (10 rules)

| # | Rule | Severity |
|---|---|---|
| 1 | HEADER_INTEGRITY (7-row match) | CRITICAL |
| 2 | DATA_START_ROW (row 8+) | CRITICAL |
| 3 | PARENT_CHILD_SUM (sampled) | ERROR |
| 4 | CROSS_BLOCK_TOTAL | ERROR |
| 5 | CDT_TOTAL_BALANCE | ERROR |
| 6 | NHR_COL_SHIFT (+1) | ERROR |
| 7 | HR_KEY_FORMAT (JW/JX/JY/JV) | ERROR |
| 8 | SOURCE_RANGE_CHECK | WARNING |
| 9 | SPOT_CHECK (5 random cells) | ERROR |
| 10 | OMC_EXCEPTION | WARNING |

Plus engine-side `validateSkeleton`, `validateDrivers`, `validateWaterfall` (V8+V9 issues, degradation warnings).

### 2.8 Pre-allocation logic (manual, before pipeline)

Documented in `pipeline_flow_APR-S.md` §2.6.1 — for GAC family (RNT, BRC, CUL, REC, TRA, …), 1 PM hoá đơn tổng split sang nhiều CDT1 theo tỷ lệ PE-Split:
1. **Direct Subtract** — PM có CDT1 ∈ {TER, SMI, AST, VIS} → trừ thẳng venture đó
2. **Pro-rata** — `PM_allocated[CDT1_i] = (PE[CDT1_i] / Σ PE) × PM_remaining` (mẫu số loại CDT1 đã Direct)

Bước này hiện vẫn thủ công (Excel/Python ngoài pipeline) — `PE_Split` được pre-allocate trước khi upload vào Pipeline 1.

---

## 3. UIWireFrame

### 3.1 Orchestrator Layout (port 5174)

```
┌─────────────────────────────────────────────────────────────┐
│  APR-S Pipeline                                             │
│  Upload raw Excel files, generate APR + ACA outputs.        │
├─────────────────────────────────────────────────────────────┤
│  Config Status                                              │
│  [CDT1: 46] [CDT2: 478] [PT1: 184] [OwnType: 116]           │
│  [EGT: 501] [PD530_KR: 73]                                  │
├─────────────────────────────────────────────────────────────┤
│  Step 1: Upload Raw Files                                   │
│   ┌─────────────────────────────────────────────────────┐   │
│   │  Drag & drop files here or click to browse          │   │
│   │  Supports: RAW_GI, RAW_OMC, TESE, PPS, PE_Split,    │   │
│   │            PM_Unpivot, HR_Data, APR-SEC HQ/NonHQ,   │   │
│   │            Driver_Allocation                        │   │
│   └─────────────────────────────────────────────────────┘   │
│   [RAW_GI_T3_2026.xlsx → GI ✓]                              │
│   [RAW_OMC_T3_2026.xlsx → OMC ✓]                            │
│   …                                                         │
│   [Driver_Allocation.xlsx → Driver ✓]                       │
├─────────────────────────────────────────────────────────────┤
│  Step 2: Select Output Sheets & Process                     │
│  ☑ APR4120-GI-PLA  ☑ APR4120-OMC-PLA  ☑ APR4120-OMC-CFA     │
│  ☑ APR4120-TESE-PLA  ☑ APR4120-PPS-PLA  ☑ APR4120-NHR-PLA   │
│  ☑ APR4120-GI-CFA  ☑ APR4120-NHR-CFA  ☑ APR4110-HR-CFA      │
│  ☑ APR4110-HR-PLA  ☑ APR4120-HR-PLA  ☑ PPR-NOEM             │
│                                                             │
│  [Process Selected]   Select All | Deselect All             │
├─────────────────────────────────────────────────────────────┤
│  Processing                                          85%    │
│  [=====================================------------]        │
│  Building PD221 (4,200/4,872 leaf SUMIFS)                   │
│  Running allocation engine...                               │
├─────────────────────────────────────────────────────────────┤
│  Results                                                    │
│  ┌─────────────────────────┐  ┌────────────────────────┐   │
│  │ [Download ACA_Output]   │  │ [Download SO-330]      │   │
│  │ [Download PD221]        │  │ [Upload to BigQuery]   │   │
│  └─────────────────────────┘  └────────────────────────┘   │
│  Validation: 34/34 passed     Allocation: ok               │
└─────────────────────────────────────────────────────────────┘
```

### 3.2 Components
- **RawFileUpload** — drag-drop zone, file list with type detection
- **OutputSheetSelector** — 12 checkboxes + Select All / Process
- **ProcessingPanel** — unified progress bar + phase label + per-sheet status + allocation log
- **ResultsPanel** — success banner + download buttons (ACA/PD221/SO-330) + Upload BQ button + validation summary
- **AllocationSandbox** (alt route `#allocation`) — standalone sandbox UI for engine testing

### 3.3 Design System
- Light mode, enterprise/minimal
- Primary `#2563EB` (blue-600), Success `#10B981`, Warning `#F59E0B`, Error `#EF4444`
- `max-w-4xl` single-column, white cards + `border-slate-200` + `rounded-lg`

---

## 4. UserFlows

### 4.1 Happy Path (Full Pipeline)

```
Actor: Finance Ops user
Precondition: 8 RAW files + (optional) Driver_Allocation.xlsx ready

1. Open http://localhost:5174
   → Config Status pills load via GET /api/config/status
2. Drag & drop 8-9 files into upload zone
   → System detects sheet types by filename pattern
3. Review checkboxes (12 pre-selected by default), click Process
4. System runs 5-phase pipeline:
   - Phase 1 (Upload): POST /api/upload
   - Phase 2 (RAW→APR): POST /api/process
   - Phase 3 (Transfer): loop GET /api/download/{file} + config + template
   - Phase 4 (Build ACA): readAllAPRFiles → buildAllConsolidations → buildPD221
   - Phase 4b (Allocation): buildAllocationSection + applyAllocationToPD221
   - Phase 5 (SO-330 + Validate): buildSO330 + validateAllSheets
5. Download outputs (3 xlsx) or click "Upload to BigQuery"
   → POST /api/upload-bq-direct triggers upload_so330_to_bq + row_to_cell
6. (Optional) Re-run with corrected data → Step 2 only
```

### 4.2 Error Flow (Missing File)
```
1. Upload 6 of 8 RAW files (missing APR-SEC-HQ)
2. Process with APR4110-HR-PLA checked
3. BE returns ProcessResult status=error msg="Upload APR-SEC-HQ.xlsm..."
4. UI shows red badge on that sheet, continues with successful sheets
5. Validation report flags missing data
```

### 4.3 BigQuery Upload Flow ✨
```
1. After pipeline complete, click "Upload to BigQuery"
2. FE serializes SO-330 sparse JSON → POST /api/upload-bq-direct
3. BE reconstructs xlsx → upload_so330_to_bq() inserts to so_rows_v2
   (DELETE WHERE source_file=X, then CSV load APPEND)
4. Auto-trigger convert_rows_to_cells(batch_id):
   - MERGE into so_cell_raw_v2 (unpivot period cols)
   - MERGE into so_cell_processed_v2 (cleaning)
5. (Manual) INSERT batch into fpa-t-494007 target table via copy script
```

### 4.4 Standalone Sub-pipeline Flows
- Pipeline 1 alone: `http://localhost:8000/` → Jinja2 HTML UI (legacy preserved)
- Pipeline 2 alone: `http://localhost:5173/` → original React UI (standalone)
- Allocation Sandbox: `http://localhost:5174/#allocation` → engine-only testing

---

## 5. Complex Logic

### 5.1 UnifiedMapper 8-layer chain
**Difficulty: HIGH** — 5 sheet types share 1 engine via `SHEET_CONFIGS`.
Critical branches: `"|" in cdt1_key` split; `cdt2_lookup_type` (main/pm); `hr1_default` tri-state (`""` / `"NHRC"` / `None` → PD530); `kr_resolve_mode` (static / dynamic_from_pnl / dynamic_from_budget).

### 5.2 NHR-PLA 2-zone SUMIFS
PE_Split with 2 zones:
- Zone 1 (cols 79-132): sum=`Chi phi phan bo`, criteria=BD+BE+CI(R2)
- Zone 2 (cols 133-281): sum=`Chi phi phan bo`, criteria=BD+BE+CK(R5)+Status="Approve"

### 5.3 HR-PLA 4-step (APR-SEC.xlsm)
**Difficulty: VERY HIGH.** Pipeline reads APR3120-PLA + APR3310-PLA (spill, row 9) + APR3320-PLA (SUMIFS) → output APR4110-HR-PLA + APR4120-HR-PLA. XLSM auto-cached as extracted xlsx in `_extracted/` for 10-15x speed; cache invalidates on source mtime change.

### 5.4 PPR-NOEM special structure
- Spill starts at A8 (not I8) — includes Z BLOCK
- BE8 has its own TEXTJOIN formula
- SUMIFS match keys: BE + KE(R4=Year) + KF(R2=CDT group)

### 5.5 Composite keys (JW/JX/JY/JV)
- **JW** (HR-CFA, APR4110-HR-PLA): `TEXTJOIN("-", TRUE, AP, AQ, AR, AY)` = HR1-HR2-HR3-LE2
- **JX** (HR-CFA → CFA2): `TEXTJOIN(..., S, AP, AQ, AR, AY)` = CDT1-HR1-HR2-HR3-LE2
- **JY** (HR-CFA → CFA3): `TEXTJOIN(..., BD, BE)` = KRCodeFull-FilterFull
- **JV** (APR4120-HR-PLA → PLA3): `TEXTJOIN(..., BD, BE)`

### 5.6 PD221 hybrid evaluation
- Skeleton bundled as 5MB JS module (~19,203 rows)
- Col 286 (KA) formula text: LEAF SUMIFS → JS parse + evaluate; PARENT (=EC..+EC..) → recursive resolve via 10+ regex patterns

### 5.7 Allocation Engine waterfall ✨
**Difficulty: HIGH.**
```
GI
 │  − OMC.direct − CAC-OTH.direct                  [HQ kept → PL6]
 ▼ PL2
 │  − TESE.direct − TESE.HQ × PBIS                 [PBIS fallback PBC]
 ▼ PL3
 │  − PPS.direct                                   [HQ DROPPED — PNL]
 ▼ PL4
 │  − COMP.alloc − COS-OPS-OTH.alloc               [.alloc = direct + HQ×driver]
 ▼ PL5
 │  − venture_direct(AVHR+GAC+CPX) − (OMC+CAC-OTH).HQ × PBC
 ▼ PL6
 │  − AVHR.HQ × PBC − RNT.HQ × PBR − GAC_other.HQ × PBC − CPX.HQ × PBC
 ▼ PL7 (EBT)
```

### 5.8 SAP HQ-overhead consolidation ✨
SAP is treated identically to HQ1/HQ2/MGM at PRM:
- `HQ_ZEROED_AT_PRM = ['SAP', 'HQ1', 'HQ2', 'MGM']` in `output-builder.ts`
- Cost cells (KRF-BAC-*) keep SAP values for traceability
- PRM-PL{n} SAP cells forced to 0 by engine (`applyAllocationToPD221`)
- SAP NOEM = 0 in Driver_Allocation (Apero HQ employees have CDT1=SAP literal in APR-SEC Non-HQ but no headcount-share allocation), so the engine reallocates SAP cost into the HQ pool → distributes to 4 ventures via PBC
- Source PE_Split `ASA | Super App` → CDT1 mapping in PD510 was changed to HQ1 (cost goes to HQ1 instead of SAP)

### 5.9 BigQuery ROW → CELL conversion ✨
`row_to_cell.py` runs as MERGE statements:
1. so_rows_v2 (ROW format with `Y2007`..`Y3012` etc. as columns) → so_cell_raw_v2 (unpivot via UNION ALL period-by-period)
2. so_cell_raw_v2 → so_cell_processed_v2 (cleaning, optional)
3. (manual) so_cell_processed_v2 → fpa-t-494007.{target} (copy with generated cols)

### 5.10 Period mapping
```
M2007 = col 79 (1-indexed)
+1 per month → M3012 = col 204 (126 monthly)
Q2001 = col 205 → Q3004 = col 248 (44 quarterly)
H2001 = col 249 → H3002 = col 270 (22 half-yearly)
Y20   = col 271 → Y30 = col 281 (11 yearly)
Total: 203 period columns
```

---

## 6. Feature & Layer

### 6.1 System Layers

| Layer | Module | Reads | Writes |
|---|---|---|---|
| **L0: UI** | Orchestrator React | Config status, progress | (none) |
| **L1: API** | FastAPI (main.py) | Uploaded files | /uploads/, /output/ |
| **L2: Parser** | UnifiedParser, PPRNoemPipeline, HRPipeline | RAW files (.xlsx/.xlsm) | In-memory DataFrames |
| **L3: Config** | ConfigPD510, ConfigPD530 | Config510,530_Old.xlsx | In-memory lookups |
| **L4: Mapping** | UnifiedMapper | DataFrame + Config | Mapped rows |
| **L5: Aggregation** | aggregator.py | Mapped rows | Grouped+summed |
| **L6: Generation** | APRGenerator | Template + aggregated | APR .xlsx |
| **L7: APR Reader** | apr-reader/index.ts | 12 APR files | APRFileMap |
| **L8: Consolidation** | consolidation-builder/* | APRFileMap + config | ConsolidationSheet[] |
| **L9: PD221** | pd221-pla4.ts | APRFileMap + skeleton | PD221 sheet |
| **L9b: Allocation Engine** ✨ | allocation-engine/* | PD221 + Driver_Allocation/PPR-NOEM | PD221 mutated (PRM-PL rows) |
| **L10: SO-330** | so330-builder.ts | 7 sheets | SO-330 |
| **L11: Validation** | validation-engine.ts | All sheets | ValidationReport |
| **L12: Export** | exporter.ts | Sheets | xlsx files |
| **L13: BQ Upload** ✨ | bq_uploader.py + row_to_cell.py | SO-330 xlsx | BigQuery tables |

### 6.2 Features

| Feature | Layer | Entities Touched | Owner |
|---|---|---|---|
| Upload RAW file | L1 | File storage | BE |
| Auto-detect sheet type | L2 | UnifiedParser | BE |
| Config health check | L1+L3 | Lookups | BE |
| Generate APR sheet (standard) | L4+L5+L6 | Mapped+aggregated+.xlsx | BE |
| Generate HR-PLA | L2(HRPipeline)+L6 | APR3310/3320 + .xlsx | BE |
| Generate PPR-NOEM | L2(PPRNoemPipeline)+L6 | HR_Data + .xlsx | BE |
| Transfer APR to browser | L1+orchestrator | /output/ files | FE |
| Build 6 ACA consolidations | L7+L8 | APRFileMap + config | FE |
| Build PD221 | L7+L9 | APRFileMap + skeleton | FE |
| **Run allocation engine** ✨ | L7+L9b | PD221 + Driver/PPR-NOEM | FE |
| **Force HQ-PRM = 0** ✨ | L9b | PD221 mutated | FE |
| Build SO-330 | L10 | 7 sheets | FE |
| Validate output | L11 | All sheets | FE |
| Download outputs | L12 | Workbook | FE |
| **Upload to BigQuery** ✨ | L13 | SO-330 xlsx → BQ tables | BE |
| **Pre-allocation PM_Split** | (manual, outside) | PE_Split.xlsm | User (Excel) |

### 6.3 APR-S Layer vs Event System (from Layer_Event-v1.txt)

APR-S v1.2 is a **standalone financial pipeline** with selective BigQuery integration. The reference Event system layers below are used for **Task Classification** only:

| Layer_Event Category | Tables | APR-S Interaction |
|---|---|---|
| **Event Layer** | bpevent, bp_cuie_cuievent (BPLogv2/Comaker/Mongo), +CUI, USIDuty | **None** |
| **EventDetails Layer** | bp_pod_details, bp_cuie_details_cmp, bp_cuie_details | **None** |
| **CalculateKR Output Layer** | bp_poded_cutoff, bp_cmp_cutoff, bp_cuied_cutoff, bp_cuie_details_usi(_lo/_ush/_pc), student_test_details, student_progress_report, cuie_details_extract, **so_rows, so_cell, so_rows_v2, so_cell_processed_v2** | ✚ **WRITES** so_rows_v2, so_cell_raw_v2, so_cell_processed_v2 (via BQ uploader); reads same tables for verification |
| **ExtractEvents Layer** | (TBD) | **None** |

> ⚠️ **Important:** Since v1.2 BigQuery integration was added, APR-S now **writes to the CalculateKR Output Layer** (so_rows_v2, so_cell_processed_v2). Per task classification rules, any modification touching this layer is **Loại C**.

---

## 7. Task Classification

### 7.1 Criteria (from `Layer_Event-v1.txt`)

| Type | Criteria | Approval |
|---|---|---|
| **Loại A** | Only UI/API changes, NO Entity Schema modification | Standard review |
| **Loại B** | Modifies Entity Schema, but does NOT read/write Event/EventDetails tables AND does NOT write CalculateKR/ExtractEvents tables | **POSUP approval** |
| **Loại C** | Reads/writes Event/EventDetails tables OR writes CalculateKR/ExtractEvents tables (`so_rows_*`, `so_cell_*`, `bp_*_cutoff`, etc.) | **POSUP + ARCH approval** |

### 7.2 Common Tasks → Classification

| Task | Type | Reason |
|---|---|---|
| UI redesign (React/CSS/layout) | **A** | UI only |
| FastAPI endpoint additions (non-BQ) | **A** | API only, no schema |
| Fix parsing bug in UnifiedParser | **A** | Logic fix, no schema |
| Hot-reload config endpoint | **A** | API only |
| Edit cost-block constants (rowHint, defaultDriver) | **A** | Logic constant, no schema |
| Edit allocation-engine waterfall logic | **A** | Logic only, no schema |
| Update `pipeline_flow_APR-S.md` | **A** | Doc only |
| Add new config lookup field (e.g., CDT5) | **B** | Modifies Config PD510 schema |
| Add new APR output sheet (e.g., APR4130-XYZ) | **B** | Adds entity to SHEET_CONFIGS/OUTPUT_SHEETS |
| Add new RAW source type | **B** | New source entity |
| Modify PPR_Template column structure | **B** | Schema change on shared template |
| Change PD530 KR Tree node count | **B** | Schema change on config entity |
| Modify PD221 skeleton (pd221-skeleton-data.ts) | **B** | Schema change on bundled skeleton |
| Add new cost block to `cost-blocks.ts` | **B** | Schema change on engine registry |
| Modify `Driver_Allocation.xlsx` schema | **B** | Schema change on driver entity |
| **Upload SO-330 → so_rows_v2** ✨ | **C** | Writes CalculateKR table |
| **Modify `bq_uploader.py` schema/conversion** ✨ | **C** | Touches so_rows_v2 / so_cell_processed_v2 |
| **Modify `row_to_cell.py` MERGE logic** ✨ | **C** | Writes CalculateKR tables |
| **Schema change to fpa-t-494007 tables** ✨ | **C** | Writes CalculateKR Layer |
| **Add new BigQuery target table** ✨ | **C** | New CalculateKR entity |
| Integrate with Event system (read bp_cuie_details) | **C** | Would touch restricted tables |

### 7.3 Recent Tasks Classified (last 30 days)

| Session task | Type | Notes |
|---|---|---|
| ASA → HQ1 mapping in CONFIG PD510 | **B** | Config PD510 schema modification (lookup row content) |
| Restart backend to reload config | **A** | Operational, no schema |
| `consolidateSAPIntoHQ1` in output-builder.ts (added then reverted) | **A** | Logic only, no schema |
| `applyAllocationToPD221` forces HQ rows = 0 | **A** | Logic-only fix in engine |
| Update SO-330 doc & flow markdown | **A** | Doc only |
| Move section 2.8 → 2.6.1 in pipeline_flow | **A** | Doc only |
| Upload `APR_ACTUAL.xlsx` → `fpa-t-494007.ACTUAL_FPA_T.fpa_actual_apr` | **C** | Writes CalculateKR Layer (new actual target) |
| Copy batch from `so_cell_processed_v2` → `fpa-t-494007.fpa_t3_core.so_cell` | **C** | Writes CalculateKR Layer |
| Audit data quality `RAW_ITL_ADJ` (`audit_itl_adj.py`) | **A** | Reports only, no schema |
| `pipeline_flow_APR-S_v2.md` condensed | **A** | Doc only |

### 7.4 Classification Workflow

```
1. Read task description
2. Determine touched entities:
   a. Only React/CSS/FastAPI route logic? → Loại A
   b. Modifies SHEET_CONFIGS / OUTPUT_SHEETS / PD510 / PD530 / PPR_Template /
      PD221 skeleton / cost-blocks.ts / Driver_Allocation.xlsx schema? → Loại B
   c. Reads/writes bp_* tables, OR writes so_rows_v2 / so_cell_raw_v2 /
      so_cell_processed_v2 / so_cell / fpa_actual_apr / (any CalculateKR
      Output Layer table)? → Loại C
3. If Loại B → request POSUP approval + show ArchitecturePack diff
4. If Loại C → request POSUP + ARCH approval + detailed impact analysis
5. If Loại A → proceed with standard PR review
```

---

## 8. Suggestions to Improve System Design

### 8.1 Performance
- **Chunked APR generation** — Sequential 12 sheets ≈ 60-90s. Parallel 5 independent sheets (GI/OMC/TESE/PPS/PM) via asyncio → ~20-30s
- **PD221 Web Worker** — 19,203 rows × 203 periods = 3.9M cells evaluated. Offload to Web Worker to unblock UI
- **Incremental re-compute** — Only regenerate affected APR sheets when 1 RAW file changes (currently all 12 regenerate)
- **BigQuery batch write** — Current INSERT INTO ... SELECT one batch at a time. For large historical backfills, use load_table_from_uri with GCS staging

### 8.2 Reliability
- **Validation escalation** — Add `blockingFailure` flag preventing export when CRITICAL rules fail
- **Config hot-reload** ✚ — Config loaded once at startup. Add `POST /api/config/reload` (recent SAP incident root cause)
- **Engine fail-safe** — When `validateSkeleton` fails V8, currently still computes. Add strict mode that aborts
- **BigQuery idempotency** — `upload_so330_to_bq` deletes by `source_file` then re-inserts. For concurrent uploads, add row-level dedup by batch_id

### 8.3 Observability
- **Structured logging** — Console prints → JSON logs with correlation IDs
- **Run history** — Persist last N runs with metadata. Add `/api/runs`
- **Telemetry** — Per-phase, per-sheet timing. Expose `/api/metrics`
- **Audit trail for HQ rows** — Currently engine forces SAP/HQ to 0. Log how much was absorbed into ventures (already in `audit-exporter.ts` but not surfaced in UI)

### 8.4 UX
- **Preview before download** — Sheet preview modal (first 20 rows)
- **Diff view for Re-run** — Show changed cells vs previous run
- **Cell-level drill-down** — Click any output cell → trace to APR rows + formula
- **Engine inspector** — Allocation Sandbox UI exists at `#allocation` route; surface its trace in main flow

### 8.5 Extensibility
- **Plugin SHEET_CONFIGS** — Move SHEET_CONFIGS to JSON for non-code additions
- **KR tree visualization** — Render PD530 62-node tree
- **Config editor UI** — Edit Config510,530 through web app
- **PM→PE pre-allocation automation** — §2.8 still manual; add pipeline step that reads PM_Split + PE_Split and produces adjusted PE_Split

### 8.6 Security (future)
- No auth currently. For multi-user: JWT on `/api/*`, per-user scoped `/uploads/` and `/output/`, audit log
- GCP service account key (`fp-a-project.json`) currently in `keys/` — needs secret-manager hardening
- BigQuery write permissions: scope to least-privileged service account per target dataset

### 8.7 Data Quality
- **RAW schema validation** — Validate column names/types match SHEET_CONFIGS before parsing
- **Reconciliation report** — Sum(USD in RAW) vs Sum(USD in APR) vs Sum(USD in ACA) → flag discrepancies
- **Auto-detect missing CDT1** — Many entries default to "HQ1" via fallback in mapper. Surface count in validation report

---

## 9. Appendix

### 9.1 File Structure

```
APR-S.v1.2/
├── RAWtoAPR/                              # Pipeline 1 (Python/FastAPI)
│   └── webapp/
│       ├── main.py                        # FastAPI routes
│       ├── config/
│       │   ├── config_loader.py
│       │   └── sheet_configs.py
│       ├── engine/
│       │   ├── unified_parser.py
│       │   ├── unified_mapper.py
│       │   ├── aggregator.py
│       │   ├── period_mapping.py
│       │   ├── hr_pipeline.py
│       │   ├── ppr_noem_pipeline.py
│       │   ├── bq_uploader.py            ✨ NEW v1.2
│       │   └── row_to_cell.py            ✨ NEW v1.2
│       ├── generators/apr_generator.py
│       ├── config_data/
│       │   ├── Config510,530_Old.xlsx
│       │   └── PPR_Template.xlsx
│       ├── uploads/                       # RAW staging + _extracted/ cache
│       └── output/                        # 12 APR files
│
├── APRtoACA_tomap/                       # Pipeline 2 (React/SheetJS — standalone)
│   └── web-app/
│       └── src/core/
│           ├── apr-reader/
│           ├── config-loader.ts
│           ├── template-loader.ts
│           ├── consolidation-builder/
│           │   ├── cfa1-tole.ts, cfa2-tocdt.ts, cfa3-tokrf.ts
│           │   ├── pla1-tole.ts, pla2-tocdt.ts, pla3-tokrf.ts
│           │   └── pd221-pla4.ts
│           ├── allocation-engine/         ✨ NEW v1.2
│           │   ├── index.ts               (buildAllocationSection)
│           │   ├── types.ts               (VentureCode, HQ_CODES, DriverType)
│           │   ├── cost-blocks.ts         (COST_BLOCKS registry)
│           │   ├── cost-reader.ts         (period col map, row resolver)
│           │   ├── driver-loader.ts       (Driver_Allocation parser)
│           │   ├── ppr-noem-loader.ts     (fallback HC source)
│           │   ├── drivers.ts             (Q/H/Y aggregate derivation)
│           │   ├── waterfall.ts           (computeWaterfall per period)
│           │   ├── output-builder.ts      (applyAllocationToPD221 + force HQ=0)
│           │   ├── audit-exporter.ts
│           │   └── validation.ts
│           ├── so330-builder.ts
│           ├── pd221-skeleton-data.ts     (~5MB bundled skeleton)
│           ├── formula-engine.ts
│           ├── formula-list-data.ts
│           ├── formula-validation.ts
│           ├── validation-engine.ts
│           └── exporter.ts
│
└── orchestrator/                         # Unified React frontend
    ├── vite.config.ts                    # proxy /api → :8000, @pipeline2 alias
    └── src/
        ├── App.tsx
        ├── api/pipeline1-client.ts
        ├── orchestration/
        │   ├── use-pipeline.ts           # Main 5-phase + 4b allocation hook
        │   ├── file-transfer.ts
        │   └── progress-types.ts
        └── ui/components/
            ├── RawFileUpload.tsx
            ├── OutputSheetSelector.tsx
            ├── ProcessingPanel.tsx
            └── ResultsPanel.tsx
```

### 9.2 API Contract

```
GET  /                              → Jinja2 HTML (legacy standalone UI)
POST /api/upload                    Body: FormData with files[]      → UploadResult[]
POST /api/process                   Body: {sheets: string[]}         → ProcessResult[]
GET  /api/download/{filename}       → File (xlsx)
GET  /api/output/list               → {files: [{filename, size}]}
GET  /api/config/files/{name}       → Config510,530_Old.xlsx | PPR_Template.xlsx
GET  /api/config/status             → {pd510: {...}, pd530: {...}}

POST /api/upload-bq                 ✨ Body: FormData files[]         → upload SO-330 → BigQuery
POST /api/upload-bq-direct          ✨ Body: sparse JSON SO-330       → reconstruct xlsx + upload
POST /api/upload-bq-from-output     ✨ Body: {filename}               → upload from /output/
```

CORS: `allow_origins=["http://localhost:5174", "http://127.0.0.1:5174"]`

### 9.3 Tech Stack Summary

| Component | Library | Version |
|---|---|---|
| Backend | FastAPI | 0.115.6 |
| Backend | uvicorn | 0.34.0 |
| Backend | openpyxl | 3.1.5 |
| Backend | pandas | 2.2.3 |
| Backend | google-cloud-bigquery | ✚ |
| Frontend | React | 19.2.4 |
| Frontend | TypeScript | 6.0.2 |
| Frontend | Vite | 8.0.4 |
| Frontend | SheetJS (xlsx) | 0.18.5 |
| Frontend | Tailwind CSS | 4.2.2 |
| Frontend | Lucide React | 1.8.0 |

### 9.4 Period Mapping (203 columns)

```
M2007 = col 79 → M3012 = col 204   (126 monthly)
Q2001 = col 205 → Q3004 = col 248  (44 quarterly)
H2001 = col 249 → H3002 = col 270  (22 half-yearly)
Y20   = col 271 → Y30 = col 281    (11 yearly)
```

### 9.5 KR-tree levels (62 offsets)

CFA1/PLA1 block (62 rows): 1 TOTAL + 60 sub + 1 sub-total per LE-group.
CFA2/PLA2 block (62 rows): 8 CDT × {7 sub + 1 sub-total} = 62 (mirroring CFA1 within each CDT).
CFA3/PLA3: variable structure (1 main + 9-43 sub).

### 9.6 CDT1 codes

| Code | Entity |
|---|---|
| TER | TeraSofts |
| VIS | VisionLab |
| SMI | SuperMinds |
| AST | Astronex |
| SAP | Super App (Apero HQ overhead — engine forces to 0 at PRM) |
| HQ1 | Headquarters 1 |
| HQ2 | Headquarters 2 |
| MGM | Management |

### 9.7 LE codes (15 legal entities + 1 LEO catch-all)

```
VGOH, VVOT, VVOS, VVOV, VVOH, BGO1, BGO2, SGO1, SGO2,
HGO1, HGO2, CGO1, UGO2, MGO, LEO
```

---

*Document version: 1.1 — consolidated from RAWtoAPR (current main.py) + APRtoACA core/* (allocation-engine added) + orchestrator (use-pipeline.ts with engine integration)*
*Created: 2026-05-22*
*Author: System Architecture Team*
*Approval status: Draft — includes Loại C scope (BigQuery upload integration) which requires POSUP + ARCH sign-off*

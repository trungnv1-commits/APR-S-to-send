# ArchitecturePack: APR-S
**Version:** v1.2
**Date:** 2026-04-15
**Owner:** Apero Technologies Group
**Consolidated from:**
- `RAWtoAPR/DESIGN_WebApp_RawToAPR.md` (Pipeline 1: RAW to APR)
- `APRtoACA_tomap/ArchitecturePack.APRtoACA.md` (Pipeline 2: APR to ACA)
- `orchestrator/` (Unified React frontend + API orchestrator)

---

## 0. Overview & Scope

### 0.1 System Purpose
APR-S v1.2 is an **end-to-end financial consolidation pipeline** that converts 7-8 RAW operational data files into a final ACA workbook (6 consolidation sheets + PD221 + SO-330) through two coordinated sub-pipelines, unified by a single React orchestrator UI.

### 0.2 Pipeline Chain
```
RAW Files (7-8)
   |
   v  Pipeline 1 (RAWtoAPR) -- Python/FastAPI :8000
12 APR Files (281 cols each)
   |
   v  Pipeline 2 (APRtoACA) -- React/SheetJS (browser)
1 ACA Workbook (8 sheets: 6 ACA + PD221 + SO-330)
```

### 0.3 Components
| Layer | Tech | Port | Role |
|-------|------|------|------|
| **Orchestrator UI** | React 19 + TypeScript + Vite | 5174 | Unified frontend, step wizard, progress tracking |
| **Pipeline 1 Backend** | Python 3.12 + FastAPI + pandas + openpyxl | 8000 | RAW to APR conversion, server-side |
| **Pipeline 2 Core** | React/TS + SheetJS (imported via `@pipeline2` alias) | (browser) | APR to ACA consolidation, client-side |
| **Shared Config** | `Config510,530_Old.xlsx`, `PPR_Template.xlsx` | - | Served by Pipeline 1, consumed by both |

---

## 1. EntityRelationshipDescription

### 1.1 Core Entities

#### 1.1.1 Source Entities (RAW Layer - Pipeline 1 Input)
| Entity | File | Rows | Cols | Key Fields | Role |
|--------|------|------|------|-----------|------|
| **GI** | `RAW_GI_ADW.xlsx` | 7,960 | 14 | pnl, marketer, product_id, partner, USD, VND, Period | Gross Inflow (revenue) |
| **OMC** | `RAW_OMC_ADW.xlsx` | 8,503 | 16 | pnl, marketer, product_id, partner, USD, VND, Period, Period CFA | Online Marketing Cost |
| **TESE** | `TESE (toPL3).xlsx` | 101 | 5 (cols 203-207) | Categories, Amount USD, Period | Tech Service Cost (embedded) |
| **PPS** | `PPS (toPL4).xlsx` | 2,630 | 11 (cols 211-221) | MKTer, Ma san pham, Nganh hang, So thanh toan, Period | Partner Profit Share (embedded) |
| **PM_Unpivot** | `RAW_PM_Unpivot.xlsx` | 2,716 | 30 (cols 57-86) | CDT1 split, CDT2*, Budget Code, Phap nhan, Transaction Amt, Period | Multi-purpose source for CFA sheets (embedded) |
| **PE_Split** | `PE_Split.xlsx` | 7,696 | 32 | CDT1, CDT2*, Budget Code, Chi phi phan bo, Status_Final, Period | Non-HR cost with allocation |
| **HR_Data** | `HR_Data.xlsx` | 13,958 | 12 | CDT chain, EmpTrack, EmpGrade, Count, Period | Employee headcount (for PPR-NOEM) |
| **APR-SEC-HQ** | `APR-SEC-HQ.xlsm` | 57 sheets (29MB) | - | APR3310-PLA, APR3320-PLA sheets | HR salary pipeline source |
| **APR-SEC-NonHQ** | `APR-SEC-NonHQ.xlsm` | 25 sheets (25MB) | - | Similar structure | Non-HQ entities |

#### 1.1.2 Config Entities (Shared Reference Data)

| Entity | Source | Rows | Role | Lookup Key |
|--------|--------|------|------|-----------|
| **ConfigPD510.CDT1** | CONFIG PD510 rows 64-129 | 66 | PnL/Category -> CDT1 code | col D -> col B |
| **ConfigPD510.CDT2_main** | rows 1229-1876 | 648 | Marketer (CDT4) -> CDT2 group | col E -> col C |
| **ConfigPD510.CDT2_pm** | rows 136-179 | 44 | Old budget code -> CDT2 (PM_Unpivot only) | col D -> col B |
| **ConfigPD510.PT1** | rows 270-552 | 283 | Product ID -> Product Type | col G -> col F |
| **ConfigPD510.OwnType** | rows 746-868 | 123 | Partner -> Ownership (IH/PN) | col D -> col B |
| **ConfigPD510.EGT** | rows 1228-1728 | 501 | Marketer -> 5 EGT levels | col E -> cols F-J |
| **ConfigPD510.LE1** | rows 239-263 | 25 | LE2 code -> Country group (V/B/S/H/C/U/M) | col B -> col D |
| **ConfigPD510.LE2** | rows 239-263 | 25 | Phap nhan -> LE2 code | col F -> col B |
| **ConfigPD530.KR_Tree** | rows 11-134 | ~62 nodes | KR1-KR8 hierarchy + KRCodeFull + HR1-HR3 defaults | col 54 (raw identifier) -> cols 11-19 |
| **PPR_Template** | PPR_Template.xlsx | 7 header rows | 281-column standard output shell | - |

#### 1.1.3 Intermediate Entities (Pipeline 1 Output = Pipeline 2 Input)

**12 APR Files** (all 281-column structure, rows 1-7 = header from PPR_Template, data from row 8):

| # | Entity | Source Raw | Output Pattern | Row 9 start? |
|---|--------|-----------|----------------|-------------|
| 1 | APR4120-GI-PLA | GI | KRF-GI-GI-GI | No (row 8) |
| 2 | APR4120-GI-CFA | PM_Unpivot (KR1=GI filter) | KRF-GI-GI-GI | No |
| 3 | APR4120-OMC-PLA | OMC | KRF-BAC-OPX-CAC-MAC-OMC | No |
| 4 | APR4120-OMC-CFA | OMC (Period CFA col) | Same as OMC-PLA | No |
| 5 | APR4120-TESE-PLA | TESE (dynamic KR) | KRF-BAC-OPX-COS-OPS-TESE-{API\|SERV\|LIC} | No |
| 6 | APR4120-PPS-PLA | PPS | KRF-BAC-OPX-COS-OPS-PPS | No |
| 7 | APR4120-NHR-PLA | PE_Split (multi-filter) | Dynamic (20+ KR codes) | No |
| 8 | APR4120-NHR-CFA | PM_Unpivot (exclude GI/OMC/HRC) | Dynamic | No |
| 9 | APR4110-HR-CFA | PM_Unpivot (HR1=HRC) | KRF-BAC-OTH-OTH-COMP | No |
| 10 | APR4110-HR-PLA | APR-SEC-HQ.xlsm (spill=APR3310, sumifs=APR3320) | Same | **Yes (row 9)** |
| 11 | APR4120-HR-PLA | APR-SEC-HQ.xlsm (spill+sumifs=APR3320) | 6 unique KR codes | **Yes (row 9)** |
| 12 | PPR-NOEM | HR_Data (headcount) | - | No, **spill from A8 (not I8!)** |

#### 1.1.4 Output Entities (Pipeline 2 Output)

| Entity | Rows | Cols | Blocks | Formula Type | Source APR |
|--------|------|------|--------|--------------|-----------|
| **CFA1-ToLE** | 999 | 283 | 16 x 62 | SUMIFS | 4 CFA files |
| **CFA2-ToCDT** | 7944 | 284 | 128 x 62 | SUMPRODUCT | 4 CFA files |
| **CFA3-ToKRF** | 622 | 284 | 1+9 x 62 | SUMPRODUCT | 4 CFA files |
| **PLA1-ToLE** | 999 | 283 | 16 x 62 | SUMPRODUCT+TRIM | 3 PLA files (no HR leaf) |
| **PLA2-ToCDT** | 7944 | 284 | 128 x 62 | SUMPRODUCT+TRIM | 3 PLA files |
| **PLA3-ToKRF** | 620 | 284 | 1+43 x 13 | SUMPRODUCT | 6 PLA files |
| **PD221** | 23,413 | 287 | Hybrid skeleton | JS-eval + Excel formula | 8 APR/PPR sources |
| **SO-330** | ~15,000 | 283 | Concatenation | Values-only | 7 sheets above |

### 1.2 Relationship Diagram

```
[RAW Sources] --(Pipeline 1: UnifiedParser)--> [Parsed DataFrames]
    |                                               |
    |                                               v
    |                                         [UnifiedMapper]
    |                                               |
    |                             +-----------------+
    |                             |
    |                             v
[Config PD510] ---------> [8-layer lookup: CDT1/2/4, PT1/2, OwnType, EGT, LE1/2, HR1]
[Config PD530] ---------> [KR Block resolution (static or dynamic)]
                              |
                              v
                       [12 mapped rows dicts]
                              |
                              v
                       [Aggregator (group by 40-dim key, sum by period)]
                              |
                              v
                       [APRGenerator writes to PPR_Template shell]
                              |
                              v
                       [12 APR Files in /output/]
                              |
                              v  (orchestrator fetch + wrap as File)
                              |
[PPR_Template] ---------> [TemplateLoader: 7-row header]
[Config PD510/530] ------> [ConfigLoader: 62 KR tree nodes]
                              |
                              v
                       [APR Reader: read 12 APR files, pre-extract columns S/AY/BD/BE/AP/AQ/AR, composite keys JW/JX/JY/JV/AK]
                              |
                              v
                       [ConsolidationBuilder x 6:
                        cfa1-tole, cfa2-tocdt, cfa3-tokrf,
                        pla1-tole, pla2-tocdt, pla3-tokrf]
                              |
                              +--> [PD221 Builder (skeleton-driven hybrid)]
                              |
                              +--> [SO-330 Builder (concatenation)]
                              |
                              v
                       [Validation Engine: 10 rules]
                              |
                              v
                       [Exporter: single workbook + individual sheets]
```

---

## 2. ProcessDescription

### 2.1 End-to-End Pipeline (5 Phases)

| Phase | Runtime | Location | Process | Output |
|-------|---------|----------|---------|--------|
| **1. Upload** | 0-10% | Server (FastAPI) | `POST /api/upload` stores RAW files in `/uploads/`, auto-detects sheet type via filename pattern | `UploadResult[]` |
| **2. Generate APR** | 10-35% | Server (FastAPI) | `POST /api/process` with 12 sheet names. For each: parse RAW -> map (UnifiedMapper 8 layers) -> aggregate (group+sum) -> generate Excel into `/output/`. Special routing for `APR_SEC_HQ` (HR-PLA pipeline) and `PPR-NOEM` (headcount pipeline) | 12 `.xlsx` files |
| **3. Transfer** | 35-50% | Orchestrator | `GET /api/output/list` lists files. Loop `GET /api/download/{filename}` as ArrayBuffer -> wrap as `File` objects. Fetch config + template from `/api/config/files/{filename}` | `File[]` in memory |
| **4. Build ACA** | 50-95% | Browser (SheetJS) | `readAllAPRFiles()` parses 12 files with column pre-extraction. `loadConfig()` + `loadTemplate()` initialize state. `buildAllConsolidations()` runs 6 builders sequentially. `buildPD221()` evaluates SUMIFS leaves in JS + keeps parent formulas. `buildSO330()` concatenates values. | 8 `ConsolidationSheet` objects |
| **5. Validate + Download** | 95-100% | Browser | `validateAllSheets()` runs 10 rules. Exporter writes single workbook (6 ACA) + separate PD221 + SO-330 | User downloads 3 files |

### 2.2 Pipeline 1 Detail: RAW to APR (Server-side)

#### 2.2.1 Parser Decision Tree
```
For each raw file:
  -> Detect sheet_type from filename pattern
  -> Lookup SHEET_CONFIGS[sheet_type]
  -> If read_mode == "simple":
       df = pd.read_excel(path, sheet_name=cfg.sheet_name, header=cfg.header_row)
  -> Elif read_mode == "embedded":
       df_full = pd.read_excel(path, header=None)
       df = df_full.iloc[header_row:, raw_col_start:raw_col_end+1]
       df.columns = first row of slice
       df = df[df[col_period].notna()]
  -> Return standardized DataFrame
```

#### 2.2.2 Unified Mapping (8 layers per row)
```
For each row in DataFrame (sheet_type determines which layers apply):
  Layer 1: CDT1 = cdt1_lookup[split_pipe(raw[col_pnl])] or "HQ1"
  Layer 2: CDT4 = raw[col_marketer] (if exists)
           CDT2 = cdt2_lookup[CDT4] or cdt2_pm_lookup[split_pipe(raw[col_cdt2_raw])]
           CDT3 = ""
  Layer 3: PT2 = raw[col_product_id]; PT1 = pt1_lookup[PT2] or "OT"
  Layer 4: OwnType = "IH" if empty else owntype_lookup[partner] or "PN"
  Layer 5: EGT1-5 = egt_lookup[CDT4] (GI/OMC only)
  Layer 6: LE2 = le2_lookup[phap_nhan]; LE1 = le1_lookup[LE2] (PM_Unpivot only)
  Layer 7: HR1 = cfg.hr1_default OR hr1_lookup[budget_code.split("|")[0]]
  Layer 8: KR Block = cfg.kr_codes (static) OR PD530.resolve_kr_from_raw(key) (dynamic)
```

#### 2.2.3 Special Pipelines (not using UnifiedMapper directly)
- **HR-PLA** (`APR_SEC_HQ`): Load `APR3310-PLA` (spill) + `APR3320-PLA` (SUMIFS source) sheets. Extract unique spill rows + sum groups. Bypass UnifiedMapper.
- **PPR-NOEM**: Load HR_Data, custom headcount pipeline (`ppr_noem_pipeline.py`). Spill from A8 (includes Z Block), SUMIFS uses $KG (Count), match $BE + $KE(R4) + $KF(R2).

#### 2.2.4 Aggregation + Generation
```
groups = {}
For each mapped row:
  key = tuple of (KRType, KR1-8, KRName, CDT1-4, PT1/2, OwnType, EGT1-5, HR1-3, LE1/2, ...)  # 40 dims
  groups[key].values[period] += value_usd
-> Output: {meta, values: {period: sum}}

APRGenerator:
  wb = openpyxl.load_workbook(PPR_Template)
  For each aggregated row at index i:
    row_num = 8 + i  (or 9 for HR-PLA)
    Write KR block (cols 9-18), Filter block (cols 19-53), Technical block (cols 56-57)
    For each period p in values:
      ws.cell(row=row_num, col=PERIOD_TO_COL[p]).value = sum
  wb.save(output_path)
```

### 2.3 Pipeline 2 Detail: APR to ACA (Browser-side)

#### 2.3.1 APR Reader
```typescript
readAllAPRFiles(files: File[]) -> APRFileMap
  For each file:
    descriptor = matchFile(filename)  // fuzzy match registry
    buffer = await file.arrayBuffer()
    wb = XLSX.read(buffer)
    data = XLSX.sheet_to_json(sheet, {header:1}).slice(7)  // skip 7-row header
    colS = getStringCol(data, 18)   // CDT1
    colAY = getStringCol(data, 50)  // LE2
    colBD = getStringCol(data, 55)  // KRCodeFull
    colBE = getStringCol(data, 56)  // FilterFull
    colAP, colAQ, colAR  // HR1, HR2, HR3
    If HR-CFA: colJW = TEXTJOIN(AP,AQ,AR,AY); colJX = TEXTJOIN(S,AP,AQ,AR,AY); colJY = TEXTJOIN(BD,BE)
    If APR4110-HR-PLA: colJW = TEXTJOIN(AP,AQ,AR,AY)
    If APR4120-HR-PLA: colJV = TEXTJOIN(BD,BE)
    If PPR-NOEM: colAK = col 36
    return APRFile
  -> Map<id, APRFile>
```

#### 2.3.2 Consolidation Builders
Each builder takes `(APRFileMap, header) -> ConsolidationSheet`:
- **CFA1/PLA1**: 16 blocks x 62 rows (1 TOTAL + 15 LE)
- **CFA2/PLA2**: 128 blocks x 62 rows (8 CDT x 16 LE)
- **CFA3/PLA3**: 1 main + 9-43 sub-blocks
- Each block iterates 62 KR tree offsets:
  - LEAF nodes: evaluate SUMIFS/SUMPRODUCT in JS using pre-computed masks
  - PARENT nodes: accumulate from children (CHILD_SUM, SUM_RANGE, SINGLE_REF, CROSS_BLOCK)
- Parent nodes also get Excel formula injected at export time (for recalculation)

#### 2.3.3 PD221 Hybrid
```
skeleton = PD221_SKELETON (23,413 rows pre-bundled in pd221-skeleton-data.ts)
For each row with formula in col 286 (KA):
  If formula matches SUMIFS(<known_source>!...):
    parse criteria -> evaluate in JS for all 203 periods -> cache values
  Else (parent formula like =EC..+EC..):
    leave text, exporter adapts per-column at save time
```

#### 2.3.4 SO-330
Value-only concatenation of [CFA1, CFA2, CFA3, PLA1, PLA2, PLA3, PD221] with source tag in col H + 5 placeholder separator rows for supplementary data sources.

### 2.4 Validation (10 Rules)
| # | Rule | Severity |
|---|------|----------|
| 1 | HEADER_INTEGRITY (7-row match) | CRITICAL |
| 2 | DATA_START_ROW (row 8+) | CRITICAL |
| 3 | PARENT_CHILD_SUM (sampled periods) | ERROR |
| 4 | CROSS_BLOCK_TOTAL (CFA1/PLA1) | ERROR |
| 5 | CDT_TOTAL_BALANCE (CFA2/PLA2) | ERROR |
| 6 | NHR_COL_SHIFT (+1) | ERROR |
| 7 | HR_KEY_FORMAT (JW/JX/JY/JV) | ERROR |
| 8 | SOURCE_RANGE_CHECK | WARNING |
| 9 | SPOT_CHECK (5 random cells) | ERROR |
| 10 | OMC_EXCEPTION (direct SUMIFS in Block 1) | WARNING |

---

## 3. UIWireFrame

### 3.1 Layout (Orchestrator, port 5174)
```
+---------------------------------------------------------------+
|  APR-S Pipeline                                               |
|  Upload raw Excel files, generate APR + ACA outputs.          |
+---------------------------------------------------------------+
|  Config Status                                                |
|  [CDT1: 46] [CDT2: 478] [PT1: 184] [OwnType: 116]             |
|  [EGT: 501] [PD530_KR: 73]                                    |
+---------------------------------------------------------------+
|  Step 1: Upload Raw Files                                     |
|  +---------------------------------------------------------+  |
|  |  Drag & drop files here or click to browse              |  |
|  |  Supports: RAW_GI, RAW_OMC, TESE, PPS, PE_Split, ...    |  |
|  +---------------------------------------------------------+  |
|                                                               |
|  [RAW_GI_ADW.xlsx -> GI (ok)]                                 |
|  [RAW_OMC_ADW.xlsx -> OMC (ok)]                               |
|  [HR_Data.xlsx -> HR_Data (ok)]                               |
|  ...                                                          |
+---------------------------------------------------------------+
|  Step 2: Select Output Sheets & Process                       |
|  [x] APR4120-GI-PLA     [x] APR4120-OMC-PLA  [x] APR4120-OMC-CFA |
|  [x] APR4120-TESE-PLA   [x] APR4120-PPS-PLA  [x] APR4120-NHR-PLA |
|  [x] APR4120-GI-CFA     [x] APR4120-NHR-CFA  [x] APR4110-HR-CFA |
|  [x] APR4110-HR-PLA     [x] APR4120-HR-PLA   [x] PPR-NOEM       |
|                                                               |
|  [Process Selected]   Select All | Deselect All               |
+---------------------------------------------------------------+

(Processing state)
+---------------------------------------------------------------+
|  Uploading RAW files...                           45%         |
|  [=============================------------------]            |
|  RAW_PM_Unpivot.xlsx -> PM_Unpivot (ok)                       |
|  APR Generation:                                              |
|    APR4120-GI-PLA (ok)            1.2s                        |
|    APR4120-OMC-PLA (ok)           1.8s                        |
|    APR4120-NHR-CFA (processing)   ...                         |
+---------------------------------------------------------------+

(Results state)
+---------------------------------------------------------------+
|  Pipeline completed                                           |
|  11 APR sheets generated, 83.4s processing, 8 ACA outputs     |
+---------------------------------------------------------------+
|  ACA Output                                                   |
|  [Download ACA_Output.xlsx (6 sheets)]                        |
|  [Download PD221.xlsx]   [Download SO-330.xlsx]               |
+---------------------------------------------------------------+
|  APR Files (12)                                               |
|  [APR4120-GI-PLA] [APR4120-OMC-PLA] ...                       |
+---------------------------------------------------------------+
|  Validation: All passed (34 / 34 checks)                      |
+---------------------------------------------------------------+
```

### 3.2 Components
- **RawFileUpload**: drag-drop zone, file list with type detection + upload status
- **OutputSheetSelector**: 12 checkboxes, Select All / Deselect All, Process button
- **ProcessingPanel**: unified progress bar + phase label + per-sheet status
- **ResultsPanel**: success banner + primary ACA download + APR download grid + validation summary

### 3.3 Design System (from UI/UX Pro Max skill analysis)
- **Style:** Light mode, enterprise/minimal
- **Typography:** System font stack (-apple-system, Segoe UI, Roboto)
- **Primary color:** `#2563EB` (blue-600) for CTAs
- **Success:** `#10B981` (emerald-500)
- **Warning:** `#F59E0B` (amber-500)
- **Error:** `#EF4444` (red-500)
- **Layout:** Single-column, `max-w-4xl` centered
- **Cards:** White bg + `border-slate-200` + `rounded-lg`

---

## 4. UserFlows

### 4.1 Happy Path Flow (Full Pipeline)

```
Actor: Financial Ops user
Precondition: Has 7-8 RAW files ready

1. User opens http://localhost:5174
   -> System loads Config Status pills (GET /api/config/status)

2. User drags 8 RAW files into drop zone
   -> OR clicks "browse" to select multiple
   -> System detects sheet types by filename (auto-matches pattern)
   -> UI shows detected types in file list (green ok badges)

3. User reviews Step 2 checkboxes (all 12 pre-selected by default)
   -> Optionally deselects sheets they don't need
   -> Clicks "Process Selected"

4. System executes 5-phase pipeline:
   Phase 1 (0-10%):  POST /api/upload with FormData (all files)
                     -> Backend stores in /uploads/, returns UploadResult[]
   Phase 2 (10-35%): POST /api/process {sheets: [...]}
                     -> Backend loops each sheet:
                        - Standard path: parse -> map -> aggregate -> generate
                        - Special: APR_SEC_HQ -> process_hr_pla()
                        - Special: PPR-NOEM -> process_ppr_noem()
                     -> Returns ProcessResult[]
   Phase 3 (35-50%): GET /api/output/list -> list of 12 filenames
                     -> Loop GET /api/download/{name} -> ArrayBuffer -> wrap as File
                     -> GET /api/config/files/Config510,530_Old.xlsx
                     -> GET /api/config/files/PPR_Template.xlsx
   Phase 4 (50-95%): readAllAPRFiles() -> APRFileMap
                     -> loadConfig() + loadTemplate()
                     -> buildAllConsolidations() [6 sheets]
                     -> buildPD221() [23,413 rows]
                     -> buildSO330() [concatenation]
   Phase 5 (95-100%): validateAllSheets() -> ValidationReport
                     -> UI switches to Results state

5. User downloads outputs:
   - "Download ACA_Output.xlsx" (primary, 6 ACA sheets in one workbook)
   - "Download PD221.xlsx" (large, separate)
   - "Download SO-330.xlsx" (values-only)
   - Optional: individual APR files via /api/download/{name}
   - Optional: individual ACA sheet files

6. User clicks "Start over" to reset and process new batch
```

### 4.2 Error Flow: Missing Required File
```
1. User uploads only 5 of 8 RAW files (missing APR-SEC-HQ)
2. User clicks "Process Selected" with APR4110-HR-PLA checked
3. Backend returns ProcessResult with status="error" msg="Upload APR-SEC-HQ.xlsm..."
4. UI shows red badge on that sheet, continues with successful sheets
5. Pipeline 2 runs with partial APR set, missing sheets produce zero-filled rows
6. Validation report flags missing data in final output
```

### 4.3 Partial Re-run Flow
```
1. User has 12 APR files already generated in /output/
2. User re-uploads a corrected RAW_GI_ADW.xlsx
3. User deselects all checkboxes except APR4120-GI-PLA and APR4120-GI-CFA
4. Clicks Process -> only those 2 sheets regenerated
5. Transfer phase fetches all 12 APR files (including unchanged)
6. ACA rebuild uses latest GI data + cached other files
```

### 4.4 Standalone Sub-pipeline Flows
- Pipeline 1 alone: User hits `http://localhost:8000/` -> Jinja2 HTML UI (legacy, preserved)
- Pipeline 2 alone: User hits `http://localhost:5173/` -> original React UI, upload APR files manually

---

## 5. Complex Logic

### 5.1 UnifiedMapper 8-Layer Chain
**Difficulty: HIGH** - 5 sheet types share 1 engine, differentiated only by `SHEET_CONFIGS` dict.

**Critical branches:**
- `"|" in cdt1_key` -> split for PM_Unpivot/PE_Split format `"SHQ2 | Headquarters2"`
- `cfg.cdt2_lookup_type == "main"` vs `"pm"` -> two different lookup tables
- `cfg.hr1_default` tri-state: `""` (GI/OMC), `"NHRC"` (TESE/PPS), `None` (PM -> PD530 lookup)
- `cfg.kr_resolve_mode` tri-state: absent (static from `cfg.kr_codes`), `"dynamic_from_pnl"` (TESE), `"dynamic_from_budget"` (PM/PE_Split)

### 5.2 NHR-PLA 2-Zone SUMIFS
**Source:** PE_Split with filter rules. **Challenge:** Must implement TWO aggregation zones:
- Zone 1 (CA->EB, cols 79-132): sum = "Chi phi phan bo", criteria = BD + BE + CI(R2)
- Zone 2 (EC->JU, cols 133-281): sum = "Chi phi phan bo", criteria = BD + BE + CK(R5) + Status="Approve"

### 5.3 HR-PLA 4-Step Pipeline (APR-SEC-HQ.xlsm)
**Difficulty: VERY HIGH**.
```
SalaryRaw (46,695) + HeaderMap -> APR3110 (12,745) -> APR3120 (22,769, HUB)
  -> APR3310 (1,442, 2-crit SUMIFS) + APR3320 (1,442, 3-crit SUMIFS)
  -> APR4110-HR-PLA (spill from 3310, SUMIFS from 3320, 2 sources!)
  -> APR4120-HR-PLA (spill + SUMIFS both from 3320)
```
- Spill starts at **row 9** (not row 8)
- Web app can read APR3310/3320 directly if user uploads .xlsm (skip 4 steps)
- XLSM auto-cached as extracted .xlsx in `/uploads/_extracted/` for 10-15x speed boost

### 5.4 PPR-NOEM Special Structure
- Spill starts at **column A (col 1), row 8** (not I8/col 9)
- Includes Z BLOCK in spill region
- BE8 has its own TEXTJOIN formula (not spill result)
- SUMIFS match keys: BE + KE(R4 = Year) + KF(R2 = CDT group)

### 5.5 Cross-Block Total in CFA1/PLA1
Block 1 (rows 8-69) TOTAL aggregates across all 15 LE blocks:
- For NHRC/HR/GI leaves: `EC{row} = EC{70+offset} + EC{132+offset} + ... + EC{938+offset}`
- OMC exception: direct SUMIFS (empty AY matches all rows)

### 5.6 NHR Column Shift in CFA2/PLA2
SUMPRODUCT source column = output column + 1:
- Output writes to col EC -> source reads col ED
- Output col ED -> source EE, etc.
- Reason: NHR-CFA has period offset by 1 month vs the template

### 5.7 PD221 Hybrid Evaluation
- Skeleton bundled as 5MB JS module (`pd221-skeleton-data.ts`)
- Per row col 286 (KA) contains formula text
- LEAF (SUMIFS against known source): parse into criteria array, evaluate in JS, cache
- PARENT (=EC<row>+EC<row>): leave as text, exporter substitutes EC with actual column letter

### 5.8 Composite Keys (JW/JX/JY/JV)
HR sheets require TEXTJOIN keys matching format across files:
- **JW** (HR-CFA, APR4110-HR-PLA): `TEXTJOIN("-", TRUE, AP, AQ, AR, AY)` = HR1-HR2-HR3-LE2
- **JX** (HR-CFA for CFA2): `TEXTJOIN("-", TRUE, S, AP, AQ, AR, AY)` = CDT1-HR1-HR2-HR3-LE2
- **JY** (HR-CFA for CFA3): `TEXTJOIN("-", TRUE, BD, BE)` = KRCodeFull-FilterFull
- **JV** (APR4120-HR-PLA for PLA3): `TEXTJOIN("-", TRUE, BD, BE)`

### 5.9 Period Mapping
```
M2007 = col 79 (1-indexed openpyxl)
+1 per month -> M3012 = col 204 (126 monthly)
Q2001 = col 205 -> Q3004 = col 248 (44 quarterly)
H2001 = col 249 -> H3002 = col 270 (22 half-yearly)
Y20 = col 271 -> Y30 = col 281 (11 yearly)
Total: 203 period columns
```

---

## 6. Feature & Layer

### 6.1 System Layers

| Layer | Module | Entities Read | Entities Written |
|-------|--------|---------------|------------------|
| **L0: UI Layer** | Orchestrator React | Config status, progress | (none) |
| **L1: API Layer** | FastAPI routes (main.py) | Uploaded files | `/uploads/`, `/output/` |
| **L2: Parser Layer** | UnifiedParser, PPRNoemPipeline, HRPipeline | RAW files (.xlsx, .xlsm) | In-memory DataFrames |
| **L3: Config Layer** | ConfigPD510, ConfigPD530 | Config510,530_Old.xlsx | In-memory lookup dicts |
| **L4: Mapping Layer** | UnifiedMapper | DataFrames + Config | Mapped row dicts |
| **L5: Aggregation Layer** | aggregator.py | Mapped rows | Grouped+summed rows |
| **L6: Generation Layer** | APRGenerator | Template + aggregated | `.xlsx` APR files |
| **L7: APR Reader Layer** | apr-reader/index.ts | 12 APR files | APRFileMap |
| **L8: Consolidation Layer** | consolidation-builder/* | APRFileMap + config | ConsolidationSheet[] |
| **L9: PD221 Layer** | pd221-pla4.ts | APRFileMap + skeleton | PD221 sheet |
| **L10: SO-330 Layer** | so330-builder.ts | 7 sheets | SO-330 sheet |
| **L11: Validation Layer** | validation-engine.ts | All sheets + header | ValidationReport |
| **L12: Export Layer** | exporter.ts | Sheets | Workbook files |

### 6.2 Features

| Feature | Layer | Entities Touched | Owner |
|---------|-------|------------------|-------|
| Upload RAW file | L1 | File storage | BE |
| Auto-detect sheet type | L2 | UnifiedParser.detect_sheet_type | BE |
| Config health check | L1, L3 | Config lookups | BE |
| Generate single APR | L4, L5, L6 | Mapped rows + aggregated + .xlsx | BE |
| Generate HR-PLA | L2 (HRPipeline), L6 | APR3310/3320 + .xlsx | BE |
| Generate PPR-NOEM | L2 (PPRNoemPipeline), L6 | HR_Data + .xlsx | BE |
| Transfer APR to browser | L1 + orchestrator/api | /output/ files | FE |
| Build 6 ACA consolidations | L7, L8 | APRFileMap + config | FE |
| Build PD221 | L7, L9 | APRFileMap + skeleton | FE |
| Build SO-330 | L10 | 7 sheets | FE |
| Validate output | L11 | All sheets | FE |
| Download (ACA primary) | L12 | Workbook | FE |
| Download (individual) | L12 | Single sheet | FE |
| Progress tracking | All orchestrator hooks | (none) | FE |
| Unified error reporting | All | (none) | FE |

### 6.3 APR-S Layer vs Event System (from Layer_Event-v1.txt)

APR-S v1.2 is a **standalone data consolidation pipeline** and does NOT interact with the Event system layers. Reference mapping below is for Task Classification purposes:

| Layer_Event Category | Tables | APR-S Interaction |
|---------------------|--------|-------------------|
| **Event Layer** | bpevent, bp_cuie_cuievent (BPLogv2/Comaker/Mongo), +CUI, USIDuty | **None** |
| **EventDetails Layer** | bp_pod_details, bp_cuie_details_cmp, bp_cuie_details | **None** |
| **CalculateKR Output Layer** | bp_poded_cutoff, bp_cmp_cutoff, bp_cuied_cutoff, bp_cuie_details_usi(_lo/_ush/_pc), student_test_details, student_progress_report, cuie_details_extract, so_rows, so_cell, so_rows_v2, so_cell_processed_v2 | **None** |
| **ExtractEvents Layer** | (TBD) | **None** |

**Conclusion:** APR-S has ZERO dependency on Event/EventDetails/CalculateKR/ExtractEvents tables. All APR-S entities are file-based (Excel) or config-based (PD510/PD530 lookups).

---

## 7. Task Classification

### 7.1 Classification Criteria (from layerevent.md)

| Type | Criteria | Approval Required |
|------|----------|-------------------|
| **Loai A** | Only UI/API changes, NO Entity Schema modification | (standard review) |
| **Loai B** | Modifies Entity Schema, but does NOT read/write Event/EventDetails tables, does NOT write CalculateKR/ExtractEvents tables | **POSUP approval required** |
| **Loai C** | Reads/writes Event/EventDetails tables OR writes CalculateKR/ExtractEvents tables | **POSUP + ARCH approval required** |

### 7.2 Task Classification for APR-S v1.2 Scope

APR-S v1.2 operates on file-based entities (Excel files + lookup config) and **does NOT touch any Event system tables**. Therefore:

| Task Category | Type | Reason |
|---------------|------|--------|
| UI redesign (React components, styles, layout) | **A** | UI only |
| FastAPI endpoint additions/modifications | **A** | API only, no schema |
| Fix parsing bug in UnifiedParser | **A** | Logic fix, no schema |
| Add new config lookup field (e.g., CDT5) | **B** | Modifies Config PD510 schema (file-based entity) |
| Add new APR output sheet (e.g., APR4130-XYZ) | **B** | Adds entity to SHEET_CONFIGS + OUTPUT_SHEETS |
| Add new RAW source type (e.g., RAW_NEW) | **B** | New source entity |
| Modify PPR_Template column structure | **B** | Schema change on shared template |
| Change PD530 KR Tree node count | **B** | Schema change on config entity |
| Integrate APR-S with Event system (e.g., read bp_cuie_details) | **C** | Would require new layer, touches restricted tables |

**Examples from recent conversation history:**
- "Switch to new RAWtoAPR folder" + "Add CORS + new endpoints" = **Loai A** (API + code restructure, no schema change)
- "Redesign UI with enterprise look" = **Loai A**
- "Install UI/UX Pro Max skill and apply" = **Loai A**
- "Cân đối toàn màn hình" (layout balance) = **Loai A**
- "Đơn giản như này, bỏ bớt các nội dung thừa đi" (simplify UI) = **Loai A**
- "Implement PPR-NOEM pipeline" (if was new) = **Loai B** (new output sheet, modifies OUTPUT_SHEETS schema)

All tasks in the recent session were **Loai A** - safe to proceed with standard review.

### 7.3 Classification Workflow
```
1. Read task description
2. Determine touched entities:
   a. Only React components / CSS / FastAPI route logic? -> Loai A
   b. Modifies SHEET_CONFIGS / OUTPUT_SHEETS / Config PD510/PD530 fields / PPR_Template /
      APR file 281-column structure? -> Loai B
   c. Reads/writes bp_* tables or CalculateKR output tables? -> Loai C
3. If Loai B: Request POSUP approval, show ArchitecturePack diff
4. If Loai C: Request POSUP + ARCH approval, show detailed impact analysis
5. If Loai A: Proceed with implementation, standard PR review
```

---

## 8. Suggestions to Improve System Design

### 8.1 Performance
- **Chunked APR generation**: Current 60-90s for all 12 sheets is sequential. Could parallelize 5 independent sheets (GI/OMC/TESE/PPS/PM_Unpivot) with asyncio workers, reduce to 20-30s.
- **PD221 Web Worker**: 23,413 rows + 203 periods = 4.7M cells evaluated. Offloading to a Web Worker would unblock UI during 10-15s computation.
- **Incremental recompute**: When user re-uploads 1 RAW file, only regenerate affected APR sheets. Currently all 12 always regenerate.

### 8.2 Reliability
- **Validation escalation**: ValidationReport has 10 rules but results are advisory. Add `blockingFailure` flag that prevents export when CRITICAL rules fail.
- **XLSM file cache invalidation**: `/uploads/_extracted/` cache never invalidates on APR-SEC-HQ.xlsm re-upload. Add mtime check.
- **Config hot-reload**: Config is loaded once at server startup. Changes to `Config510,530_Old.xlsx` require restart. Add `POST /api/config/reload`.

### 8.3 Observability
- **Structured logging**: Currently prints to console. Migrate to structured logs (JSON) with correlation IDs per pipeline run.
- **Run history**: Orchestrator has "Recent Activity" placeholder but no implementation. Add `/api/runs` endpoint storing last N runs with metadata.
- **Telemetry**: Add timing metrics per phase, per sheet. Expose `/api/metrics` for monitoring.

### 8.4 UX
- **Preview before download**: Add sheet preview modal (first 20 rows + header) before committing to full download.
- **Diff view for Re-run**: When regenerating, show which cells changed vs previous run.
- **Cell-level drill-down**: Click any ACA output cell to see contributing APR rows + SUMIFS formula trace.

### 8.5 Extensibility
- **Plugin SHEET_CONFIGS**: Move SHEET_CONFIGS to a JSON file so new sheet types can be added without code changes.
- **KR tree visualization**: Render PD530 62-node tree as interactive diagram.
- **Config editor UI**: Allow editing Config510,530 through the web app (currently requires opening Excel).

### 8.6 Security (future)
- Currently no auth. For multi-user deployment:
  - JWT-based auth on all `/api/*` endpoints
  - Scoped `/uploads/` and `/output/` per user
  - Audit log of pipeline runs

### 8.7 Data Quality
- **Schema validation for RAW**: Before parsing, validate column names/types match SHEET_CONFIGS. Today errors appear mid-processing.
- **Reconciliation report**: Post-pipeline, compare Sum(USD in RAW) vs Sum(USD in APR) vs Sum(USD in ACA) and flag discrepancies.

---

## 9. Sync Notes (Post-merge Consistency Check)

### 9.1 Verified Consistent Across Sources
- [x] 281-column APR structure identical in both pipelines
- [x] 7-row header from PPR_Template preserved end-to-end
- [x] Config510,530_Old (not _New) used by both pipelines
- [x] Period column mapping (M2007=col 79 ... Y30=col 281)
- [x] Filename patterns (orchestrator fuzzy matcher handles "APR4120-GI-PLA (3).xlsx" -> APR4120-GI-PLA)

### 9.2 Discrepancies Resolved During Consolidation

| # | Source 1 (RAWtoAPR) | Source 2 (APRtoACA) | Resolution |
|---|-----|-----|-----|
| 1 | 12 APR output sheets (includes PPR-NOEM) | 11 APR input files listed | PPR-NOEM generated in Pipeline 1 but classified as "headcount source" not financial APR in Pipeline 2 Section 4.0. Still 12 files output, 11 consumed as financial + 1 as NOEM source. **Sync: list as 12 output files in this ArchitecturePack.** |
| 2 | Pipeline 1 uses 20-row block layout discussion | Pipeline 2 uses 62-row KR tree | No conflict - Pipeline 1 rows depend on unique aggregation dimensions; Pipeline 2 rows are fixed by KR tree template. |
| 3 | CDT codes listed: TER/VIS/SMI/AST/SAP/HQ1/HQ2/MGM | Same | No conflict |
| 4 | LE codes: VGOH/VVOT/VVOS/VVOV/VVOH/BGO1-2/SGO1-2/HGO1-2/CGO1/UGO2/MGO/LEO (15) | Same 15 entities | No conflict |
| 5 | HR-PLA spill row 9, others row 8 | Generic "data starts row 8" | **Sync: Document explicitly in section 2.2.4 that HR-PLA is exception (row 9).** |

### 9.3 Ambiguities Requiring Clarification
| Question | Current Assumption | Verification Needed |
|----------|-------------------|--------------------|
| Which APR files does APR4110-HR-PLA consume in Pipeline 2? | Used by consolidation sheets needing "detailed HR breakdowns" | Source says "JW key, range $8:$2001". Task to user: confirm PLA3-ToKRF really uses APR4120-HR-PLA only, not 4110. |
| PPR-NOEM in consolidation builders? | Only PD221 uses it (for NNEM/NOEM blocks) | Verify PPR-NOEM appears in SO-330 as separate section or merged. |
| Config410_New usage | Explicitly forbidden | Confirm with POSUP why _New exists and when (if ever) it will be promoted. |

---

## 10. Appendix

### 10.1 File Structure
```
APR-S.v1.2/
|-- RAWtoAPR/                          # Pipeline 1 (Python/FastAPI)
|   |-- webapp/
|   |   |-- main.py                    # FastAPI, CORS, /api/upload, /api/process, /api/output/list, ...
|   |   |-- config/
|   |   |   |-- config_loader.py       # PD510 + PD530
|   |   |   |-- sheet_configs.py       # SHEET_CONFIGS + OUTPUT_SHEETS
|   |   |-- engine/
|   |   |   |-- unified_parser.py
|   |   |   |-- unified_mapper.py
|   |   |   |-- aggregator.py
|   |   |   |-- period_mapping.py
|   |   |   |-- hr_pipeline.py
|   |   |   |-- ppr_noem_pipeline.py   # NEW v1.2
|   |   |-- generators/apr_generator.py
|   |   |-- config_data/
|   |   |   |-- Config510,530_Old.xlsx
|   |   |   |-- PPR_Template.xlsx
|   |   |-- uploads/                    # RAW file staging
|   |   |-- output/                     # 12 APR files
|
|-- APRtoACA_tomap/                    # Pipeline 2 (React/SheetJS - standalone)
|   |-- web-app/
|       |-- src/
|           |-- core/                   # Imported by orchestrator via @pipeline2 alias
|               |-- apr-reader/
|               |-- config-loader.ts
|               |-- template-loader.ts
|               |-- consolidation-builder/
|               |   |-- cfa1-tole.ts
|               |   |-- cfa2-tocdt.ts
|               |   |-- cfa3-tokrf.ts
|               |   |-- pla1-tole.ts
|               |   |-- pla2-tocdt.ts
|               |   |-- pla3-tokrf.ts
|               |   |-- pd221-pla4.ts
|               |-- so330-builder.ts
|               |-- formula-engine.ts
|               |-- validation-engine.ts
|               |-- exporter.ts
|
|-- orchestrator/                      # Unified React frontend (NEW in v1.2)
    |-- vite.config.ts                 # proxy /api -> :8000, @pipeline2 alias
    |-- src/
        |-- App.tsx                    # Single-column minimal layout
        |-- api/pipeline1-client.ts    # HTTP client
        |-- orchestration/
        |   |-- use-pipeline.ts        # Main 5-phase hook
        |   |-- file-transfer.ts       # Fetch APR files -> File objects
        |   |-- progress-types.ts
        |-- ui/components/
            |-- RawFileUpload.tsx
            |-- OutputSheetSelector.tsx
            |-- ProcessingPanel.tsx
            |-- ResultsPanel.tsx
```

### 10.2 API Contract

#### FastAPI Endpoints (Pipeline 1)
```
GET  /                          -> Jinja2 HTML (standalone UI, preserved)
POST /api/upload                Body: FormData with files[]
                                Resp: {results: UploadResult[]}
POST /api/process               Body: {sheets: string[]}
                                Resp: {results: ProcessResult[]}
GET  /api/download/{filename}   -> File (xlsx)
GET  /api/output/list           -> {files: [{filename, size}]}
GET  /api/config/files/{name}   -> Config510,530_Old.xlsx | PPR_Template.xlsx
GET  /api/config/status         -> {pd510: {...counts}, pd530: {...counts}}
```

#### CORS
`allow_origins: ["http://localhost:5174", "http://127.0.0.1:5174"]`

### 10.3 Tech Stack Summary
| Component | Library | Version |
|-----------|---------|---------|
| Backend | FastAPI | 0.115.6 |
| Backend | uvicorn | 0.34.0 |
| Backend | openpyxl | 3.1.5 |
| Backend | pandas | 2.2.3 |
| Frontend | React | 19.2.4 |
| Frontend | TypeScript | 6.0.2 |
| Frontend | Vite | 8.0.4 |
| Frontend | SheetJS (xlsx) | 0.18.5 |
| Frontend | Tailwind CSS | 4.2.2 |
| Frontend | Lucide React | 1.8.0 |

---

*Document version: 1.0 (consolidated from RAWtoAPR v4.0 + APRtoACA v2.0)*
*Created: 2026-04-15*
*Author: System Architecture Team*
*Approval status: Draft (Loai A tasks in recent scope - standard review)*

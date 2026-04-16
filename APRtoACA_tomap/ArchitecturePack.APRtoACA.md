# ArchitecturePack: APR-to-ACA Web App
# Version 2.0 | Apero Technologies Group

---

## SECTION 1: TONG QUAN HE THONG

### 1.1 Muc tieu
Web app doc 11 file APR tu Input_APR, ket hop voi Config510,530_Old va PPR_Template,
de tao ra 6 Consolidation Sheets (ACA output).
KHONG can raw parsing, KHONG can mapping engine -- input da o san dinh dang APR.

### 1.2 Pipeline tong the

11 APR INPUT FILES + CONFIG + TEMPLATE --> 6 ACA OUTPUT SHEETS

Input:
  - 11 file APR trong thu muc Input_APR/ (da co san dinh dang chuan APR 281 cot)
  - Config510,530_Old.xlsx (mapping tables + KR tree)
  - PPR_Template.xlsx (7-dong header template)

Output:
  - 6 Consolidation Sheets: CFA1-ToLE, CFA2-ToCDT, CFA3-ToKRF, PLA1-ToLE, PLA2-ToCDT, PLA3-ToKRF

### 1.3 Strictly Rules
| # | Rule | Chi tiet |
|---|------|----------|
| 1 | Header co dinh dong 1-7 | TAT CA ACA output: header 7 dong dau tu PPR_Template. Du lieu bat dau CHINH XAC tu dong 8. |
| 2 | Config510,530_Old | CHI doc mapping tu Config510,530_Old.xlsx. KHONG dung _New. |
| 3 | Tuan thu Logic_ACA.xlsx | Cong thuc, criteria, source sheet, range -- theo dung Logic_ACA.xlsx. |

---

## SECTION 2: KIEN TRUC KY THUAT

### 2.1 Tech Stack
- Frontend: React 18 + TypeScript + Vite
- UI: TailwindCSS + shadcn/ui
- Excel I/O: SheetJS (xlsx) -- doc/ghi Excel phia client
- Heavy processing: Web Workers (tach thread)
- 100%% client-side, deploy Vercel/Netlify

### 2.2 Module Architecture

NO raw-parser module. NO mapping-engine module.
Input is already in APR format -- the app only needs to READ and CONSOLIDATE.

| Module | File | Responsibility |
|--------|------|----------------|
| config-loader | config-loader.ts | Load Config510,530_Old.xlsx: PD510 mappings + PD530 KR tree |
| template-loader | template-loader.ts | Load PPR_Template.xlsx: 7-row header for all output sheets |
| apr-reader | apr-reader/index.ts | Read all 11 APR input files from Input_APR folder |
| apr-reader | apr-reader/file-registry.ts | Registry of 11 known APR files with expected shapes |
| apr-reader | apr-reader/column-mapper.ts | Map 281 columns to named fields (universal across all 11 files) |
| consolidation-builder | consolidation-builder/cfa1-tole.ts | Build CFA1-ToLE sheet (16 blocks x 62 rows) |
| consolidation-builder | consolidation-builder/cfa2-tocdt.ts | Build CFA2-ToCDT sheet (128 blocks x 62 rows) |
| consolidation-builder | consolidation-builder/cfa3-tokrf.ts | Build CFA3-ToKRF sheet (1 main + 9 sub-blocks) |
| consolidation-builder | consolidation-builder/pla1-tole.ts | Build PLA1-ToLE sheet (16 blocks x 62 rows) |
| consolidation-builder | consolidation-builder/pla2-tocdt.ts | Build PLA2-ToCDT sheet (128 blocks x 62 rows) |
| consolidation-builder | consolidation-builder/pla3-tokrf.ts | Build PLA3-ToKRF sheet (main 55 + 43 sub-blocks x 13) |
| formula-engine | formula-engine.ts | SUMIFS/SUMPRODUCT logic for consolidation |
| validation-engine | validation-engine.ts | 10 validation rules (header, parent-child, cross-block, etc.) |
| ui | ui/ | React components: file upload, progress, preview, download |

---

## SECTION 3: CONFIG DATA MODEL

Source file: Config/Config510,530_Old.xlsx

### 3.1 CONFIG PD510 -- Mapping Tables

| # | Mapping | Row Range | Input Raw Field | Output Code | Valid Values |
|---|---------|-----------|-----------------|-------------|-------------|
| 1 | CDT | 58-234 | raw category | CDT1 | TER, VIS, SMI, AST, SAP, HQ1, HQ2, MGM |
| 2 | LE | 235-263 | phap nhan | LE2 | VGOH, VVOT, VVOS, VVOV, VVOH, BGO1, BGO2, SGO1, SGO2, HGO1, HGO2, CGO1, UGO2, MGO, LEO |
| 3 | PT | 264-742 | raw category | PT1 | GA, TO, OF, HE, ED, PE, EN, VP, OT |
| 4 | OWT | 743-887 | raw partner | OWT | IH, PN |
| 5 | Channel | 888-905 | raw channel | CH | META, GOOG, APLV, TIK, BIGO, KWAI, MINS, OT |
| 6 | EGT | 906-1105 | emp grade | EGT1 | G, C, S, T, P, L |
| 7 | Network-FU1 | 1217-1225 | network name | FU1 | IAS, IAA |
| 8 | CDT4-EGT5 | 1226-1876 | employee namecode | CDT+EGT | per employee |

LE1 to LE2 mapping:
  V = Vietnam: VGOH, VVOT, VVOS, VVOV, VVOH
  B = BVI: BGO1, BGO2
  S = Singapore: SGO1, SGO2
  H = HongKong: HGO1, HGO2
  C = Cayman: CGO1
  U = US: UGO2
  M = Mauritius: MGO
  Others = LEO

### 3.2 CONFIG PD530 -- KR Tree & Sheet Definitions

62 KR nodes. Columns:
  col 11-18: KR1 to KR8
  col 19: KR Name
  col 42-44: HR1, HR2, HR3
  col 51: KRCodeFull = TEXTJOIN of KR1:KR8
  col 52: FilterFull
  col 53: Raw type mapping
  col 54: Aggregate flag

---


## SECTION 4: APR INPUT FILES -- 11 FILES

The system reads 11 ready-made APR files from the Input_APR/ folder.
Each file is already in standard APR format with 281 columns.
NO raw parsing is needed. NO mapping engine is needed.

### 4.0 Summary Table

| # | File | Shape | KRCodeFull | CDT1 values | LE2 values | HR1 | Period range | Notes |
|---|------|-------|-----------|-------------|-----------|-----|-------------|-------|
| 1 | APR4110-HR-CFA.xlsx | 44x281 | KRF-BAC-OTH-OTH-COMP | 7 CDT | 6 LE | HRC | M2503-M2512 | HR CFA, single KR |
| 2 | APR4110-HR-PLA.xlsx | 759x281 | KRF-BAC-OTH-OTH-COMP | 8 CDT | 5 LE (V only) | HRC | M2501-M2601 | HR PLA, employee-level, HR2/HR3 populated |
| 3 | APR4120-GI-CFA.xlsx | 17x281 | KRF-GI-GI-GI | 2 CDT | 5 LE | - | sparse M2505-M2507 | GI revenue CFA, small |
| 4 | APR4120-GI-PLA (3).xlsx | 1100x281 | KRF-GI-GI-GI | 7 CDT | NO LE | - | M2501-M2603 | GI PLA, PT1/PT2/OwnType populated, CDT4=employee |
| 5 | APR4120-HR-PLA.xlsx | 758x281 | 6 unique KR codes | 8 CDT | 5 LE (V only) | HRC | M2501-M2601 | Multi-KR HR PLA, employee-level |
| 6 | APR4120-NHR-CFA.xlsx | 226x281 | 20 unique KR codes | 7 CDT | 10 LE | NHRC | M2503-M2512 | Most diverse KR set |
| 7 | APR4120-NHR-PLA.xlsx | 160x281 | 22 unique KR codes | 7 CDT | NO LE | NHRC | M2007-M3012\! | Data through 2030 |
| 8 | APR4120-OMC-CFA.xlsx | 1158x281 | KRF-BAC-OPX-CAC-MAC-OMC | 7 CDT | - | - | M2502-M2604 | OMC CFA, PT1/PT2/CH populated |
| 9 | APR4120-OMC-PLA.xlsx | 1158x281 | KRF-BAC-OPX-CAC-MAC-OMC | 7 CDT | - | - | M2501-M2603 | OMC PLA, period shifted vs CFA |
| 10 | APR4120-PPS-PLA.xlsx | 923x281 | KRF-BAC-OPX-COS-OPS-PPS | 7 CDT | - | NHRC | M2501-M2601 | Partner profit share |
| 11 | APR4120-TESE-PLA.xlsx | 13x281 | KRF-BAC-OPX-GAC-MGM-OTH | 6 CDT | - | NHRC | M2501-M2602 | Simplest, 6 data rows |

### 4.0.1 Universal Column Mapping (281 cols)

All 11 APR files share this identical column structure:

  Col 0: I/O
  Col 1-6: ZBlock1 (CAT, PCK, SCN, SRC, FF, RUN)
  Col 7: ZBlock2 (ALT)
  Col 8: KR Type (FNF)
  Col 9-16: KR1 through KR8
  Col 17: KR Name
  Col 18-21: CDT1-CDT4
  Col 22-24: PT1, PT2, DU (PTNow)
  Col 25-27: PT1, PT2, DU (PTPrev)
  Col 28-29: OwnType, AIType (PTFix)
  Col 30-32: CTY1, CTY2, OSType (PTSub)
  Col 33-34: FU1, FU2 (Funnel)
  Col 35: CH (Channel)
  Col 36-40: EGT1-EGT5 (Employee)
  Col 41-43: HR1, HR2, HR3
  Col 44: SEC
  Col 45-47: PX, PPC, NP (Period)
  Col 48: (gap)
  Col 49-50: LE1, LE2
  Col 51-52: UNIT, TD-BU (Non-Agg)
  Col 53-54: HMT, BNR (unused)
  Col 55: KRCodeFull (BD)
  Col 56: FilterFull (BE)
  Col 57-76: (unused technical)
  Col 77: P1 label
  Col 78-203: Monthly periods (M2007-M3012, 126 cols)
  Col 204-247: Quarterly (Q2001-Q3004, 44 cols)
  Col 248-269: Half-yearly (H2001-H3002, 22 cols)
  Col 270-280: Yearly (Y20-Y30, 11 cols)

### 4.1 APR4110-HR-CFA.xlsx

**Shape:** 44x281
**KRCodeFull:** KRF-BAC-OTH-OTH-COMP
**Type:** HR CFA

7 CDT (TER,VIS,SMI,AST,SAP,HQ1,HQ2), 6 LE (VGOH,VVOT,VVOS,VVOV,VVOH,BGO2), HRC, HR2=SAL/BON/INS/PIT, HR3 when BON. M2503-M2512. Keys: JW,JX,JY. Consumed by: CFA1-ToLE, CFA2-ToCDT, CFA3-ToKRF.

### 4.2 APR4110-HR-PLA.xlsx

**Shape:** 759x281
**KRCodeFull:** KRF-BAC-OTH-OTH-COMP
**Type:** HR PLA

8 CDT, 5 LE (V only), HRC, employee-level CDT4/EGT. M2501-M2601. Consumed by: PLA3-ToKRF.

### 4.3 APR4120-GI-CFA.xlsx

**Shape:** 17x281
**KRCodeFull:** KRF-GI-GI-GI
**Type:** GI CFA

2 CDT, 5 LE. Sparse M2505-M2507. Only 10 data rows. Consumed by: CFA1-ToLE, CFA2-ToCDT, CFA3-ToKRF.

### 4.4 APR4120-GI-PLA (3).xlsx

**Shape:** 1100x281
**KRCodeFull:** KRF-GI-GI-GI
**Type:** GI PLA

7 CDT, NO LE, PT1/PT2/OwnType/CDT4 populated. M2501-M2603. Consumed by: PLA1-ToLE, PLA2-ToCDT, PLA3-ToKRF.

### 4.5 APR4120-HR-PLA.xlsx

**Shape:** 758x281
**KRCodeFull:** 6 unique KR codes
**Type:** HR PLA multi-KR

8 CDT, 5 LE (V only), HRC, employee-level. M2501-M2601. APR4120 (not 4110). Consumed by: PLA3-ToKRF (JV key, :001).

### 4.6 APR4120-NHR-CFA.xlsx

**Shape:** 226x281
**KRCodeFull:** 20 unique KR codes
**Type:** NHR CFA

7 CDT, 10 LE, NHRC. Most diverse KR set. M2503-M2512. Consumed by: CFA1-ToLE, CFA2-ToCDT, CFA3-ToKRF. 2-crit: BD+AY.

### 4.7 APR4120-NHR-PLA.xlsx

**Shape:** 160x281
**KRCodeFull:** 22 unique KR codes
**Type:** NHR PLA

7 CDT, NO LE, NHRC. M2007-M3012 (extends to 2030\!). Consumed by: PLA1-ToLE, PLA2-ToCDT, PLA3-ToKRF.

### 4.8 APR4120-OMC-CFA.xlsx

**Shape:** 1158x281
**KRCodeFull:** KRF-BAC-OPX-CAC-MAC-OMC
**Type:** OMC CFA

7 CDT, PT1/PT2/CH populated. M2502-M2604. CFA periods shifted +1 vs PLA. Consumed by: CFA1-ToLE, CFA2-ToCDT, CFA3-ToKRF.

### 4.9 APR4120-OMC-PLA.xlsx

**Shape:** 1158x281
**KRCodeFull:** KRF-BAC-OPX-CAC-MAC-OMC
**Type:** OMC PLA

7 CDT, PT1/PT2/CH populated. M2501-M2603. Period 1 month earlier than CFA. Consumed by: PLA1-ToLE, PLA2-ToCDT, PLA3-ToKRF.

### 4.10 APR4120-PPS-PLA.xlsx

**Shape:** 923x281
**KRCodeFull:** KRF-BAC-OPX-COS-OPS-PPS
**Type:** PPS PLA

7 CDT, NHRC. M2501-M2601. Partner profit share. Consumed by: PLA3-ToKRF.

### 4.11 APR4120-TESE-PLA.xlsx

**Shape:** 13x281
**KRCodeFull:** KRF-BAC-OPX-GAC-MGM-OTH
**Type:** TESE PLA

6 CDT, NHRC. M2501-M2602. Simplest file, 6 data rows. Consumed by: PLA3-ToKRF.

---

## SECTION 5: ACA OUTPUT HEADER -- 7 DONG CO DINH

Source: Template/PPR_Template.xlsx, sheet Template, 7 rows x 281 cols.
TUYET DOI ap dung cho TAT CA file output.

| Row | Noi dung |
|-----|----------|
| 1 | Block section labels: IO BLOCK, Z BLOCK, KR BLOCK, FILTER BLOCK, TECHNICAL BLOCK, PERIOD BLOCK |
| 2 | Sub-block labels: I/O, ZBlock1, ZBlock2, KR Type, KR Code, KR Name, CDT, PTNow, PTPrev, PTFix, PTSub, Funnel, Channel, Employee, HR, SEC, Period, LE, Non-Agg, HMT, BNR, KRCodeFull, FilterFull |
| 3 | Column codes: CAT, PCK, SCN, SRC, FF, RUN, ALT, KR1-KR8, CDT1-CDT4, PT1, PT2, DU, OwnType, AIType, CTY1, CTY2, OSType, FU1, FU2, CH, EGT1-EGT4, HR1-HR3, MX, DX, FromPeriod, ToPeriod, LE1, LE2 |
| 4 | Empty |
| 5 | Period codes: M2007, M2008, ... tu col 77 tro di |
| 6 | Period sequential: 1, 2, 3, ... |
| 7 | Technical column names: Z-BLOCK_ZBlock1_Category, NOW-Y-BLOCK_KR Item Code_KR1, ... |

DU LIEU BAT DAU TU DONG 8. KHONG DUOC ghi bat ky data nao vao dong 1-7.

---

## SECTION 6: WHICH APR FILES FEED WHICH CONSOLIDATION SHEETS

### 6.1 CFA Consolidation Sheets

| Consolidation Sheet | APR Input Files | Notes |
|---------------------|-----------------|-------|
| CFA1-ToLE | APR4120-GI-CFA, APR4120-OMC-CFA, APR4120-NHR-CFA, APR4110-HR-CFA | All 4 CFA source files |
| CFA2-ToCDT | APR4120-GI-CFA, APR4120-OMC-CFA, APR4120-NHR-CFA, APR4110-HR-CFA | Same 4 CFA source files |
| CFA3-ToKRF | APR4120-GI-CFA, APR4120-OMC-CFA, APR4120-NHR-CFA, APR4110-HR-CFA | Same 4 CFA source files |

### 6.2 PLA Consolidation Sheets

| Consolidation Sheet | APR Input Files | Notes |
|---------------------|-----------------|-------|
| PLA1-ToLE | APR4120-GI-PLA, APR4120-OMC-PLA, APR4120-NHR-PLA | NO HR-PLA at leaf level |
| PLA2-ToCDT | APR4120-GI-PLA, APR4120-OMC-PLA, APR4120-NHR-PLA | NO HR-PLA at leaf level |
| PLA3-ToKRF | APR4120-GI-PLA, APR4120-OMC-PLA, APR4120-NHR-PLA, APR4120-HR-PLA, APR4120-PPS-PLA, APR4120-TESE-PLA | All 6 PLA source files |

### 6.3 Special Notes

- APR4110-HR-PLA.xlsx: Used by consolidation sheets needing detailed HR breakdowns.
- APR4120-HR-PLA.xlsx: Specifically consumed by PLA3-ToKRF (JV composite key, range $8:$2001).
- OMC-CFA periods are shifted +1 month vs OMC-PLA (M2502 start vs M2501 start).
- PLA1-ToLE and PLA2-ToCDT do NOT use HR-PLA at leaf level -- HR nodes are parent SUMs.
- PLA3-ToKRF uses ALL PLA files including PPS-PLA and TESE-PLA for sub-detail.

---

## SECTION 7: CONSOLIDATION SHEETS (6 sheets) -- from Logic_ACA.xlsx

6 Consolidation Sheets tong hop du lieu tu 11 APR Input Files:
- CFA1-ToLE: Tong hop CFA theo Legal Entity (LE)
- CFA2-ToCDT: Tong hop CFA theo Cost/Dept Type (CDT) x LE
- CFA3-ToKRF: Tong hop CFA theo KR Family (KRF) sub-detail
- PLA1-ToLE: Tong hop PLA theo LE
- PLA2-ToCDT: Tong hop PLA theo CDT x LE
- PLA3-ToKRF: Tong hop PLA theo KRF sub-detail

---

### 7.1 CFA1-ToLE (Section 6 of Logic_ACA)

**Kich thuoc:** 999 rows x 283 cols (A1:JC999)
**Cau truc:** 16 blocks x 62 rows = 992 dong du lieu (row 8-999)

#### 7.1.1 Block Layout

| Block | startRow | endRow | LE1 (AX) | LE2 (AY) | Vai tro |
|-------|----------|--------|----------|----------|--------|
| 1 TOTAL | 8 | 69 | (trong) | (trong) | Tong Group |
| 2 | 70 | 131 | V | VGOH | VGOH |
| 3 | 132 | 193 | V | VVOT | VVOT |
| 4 | 194 | 255 | V | VVOS | VVOS |
| 5 | 256 | 317 | V | VVOV | VVOV |
| 6 | 318 | 379 | V | VVOH | VVOH |
| 7 | 380 | 441 | B | BGO1 | BGO1 |
| 8 | 442 | 503 | B | BGO2 | BGO2 |
| 9 | 504 | 565 | S | SGO1 | SGO1 |
| 10 | 566 | 627 | S | SGO2 | SGO2 |
| 11 | 628 | 689 | H | HGO1 | HGO1 |
| 12 | 690 | 751 | H | HGO2 | HGO2 |
| 13 | 752 | 813 | C | CGO1 | CGO1 |
| 14 | 814 | 875 | U | UGO2 | UGO2 |
| 15 | 876 | 937 | M | MGO | MGO |
| 16 | 938 | 999 | Others | LEO | LEO |

**startRow = 8 + (blockIndex-1) x 62, endRow = startRow + 61**
#### 7.1.2 62-Row KR Template Tree

| Offset | BD (KRCodeFull) | BE | KR Name | Type | Detail | Level |
|--------|----------------|-----|---------|------|--------|-------|
| [+0] | KRF-GI | {LE} | Gross Inflow | SINGLE_REF | =[+1] | L1 |
| [+1] | KRF-GI-GI | {LE} | Gross Inflow | SINGLE_REF | =[+2] | L2 |
| [+2] | KRF-GI-GI-GI | {LE} | Gross Inflow | GI-CFA | 1crit:AY | L3 LEAF |
| [+3] | KRF-BAC | {LE} | Business Activities Cost | CHILD_SUM | =[+4]+[+32]+[+41]+[+46] | L1 |
| [+4] | KRF-BAC-OPX | NHRC-{LE} | Operation Expense | CHILD_SUM | =[+5]+[+10]+[+20] | L2 |
| [+5] | KRF-BAC-OPX-CAC | NHRC-{LE} | Customer Acq Cost | CHILD_SUM | =[+6]+[+9] | L3 |
| [+6] | KRF-BAC-OPX-CAC-MAC | NHRC-{LE} | Marketing Cost | SUM_RANGE | =SUM([+7]:[+8]) | L4 |
| [+7] | KRF-BAC-OPX-CAC-MAC-OMC | NHRC-{LE} | Online Marketing | OMC-CFA | 1crit:AY+IF | L5 LEAF |
| [+8] | KRF-BAC-OPX-CAC-MAC-OTH | NHRC-{LE} | CAC-MAC-Other | NHR-CFA | 2crit:BD+AY | L5 LEAF |
| [+9] | KRF-BAC-OPX-CAC-OTH | NHRC-{LE} | CAC-Other | NHR-CFA | 2crit:BD+AY | L4 LEAF |
| [+10] | KRF-BAC-OPX-COS | NHRC-{LE} | Cost of Service | SINGLE_REF | =[+11] | L3 |
| [+11] | KRF-BAC-OPX-COS-OPS | NHRC-{LE} | COS-Operations | CHILD_SUM | =[+12]+[+13]+[+18]+[+19] | L4 |
| [+12] | KRF-BAC-OPX-COS-OPS-PPS | NHRC-{LE} | Partner Profit Share | NHR-CFA | 2crit:BD+AY | L5 LEAF |
| [+13] | KRF-BAC-OPX-COS-OPS-TESE | NHRC-{LE} | Tech Service Cost | SUM_RANGE | =SUM([+14]:[+17]) | L5 |
| [+14] | KRF-BAC-OPX-COS-OPS-TESE-API | NHRC-{LE} | TESE-API | NHR-CFA | 2crit:BD+AY | L6 LEAF |
| [+15] | KRF-BAC-OPX-COS-OPS-TESE-SERV | NHRC-{LE} | TESE-Server | NHR-CFA | 2crit:BD+AY | L6 LEAF |
| [+16] | KRF-BAC-OPX-COS-OPS-TESE-LIC | NHRC-{LE} | TESE-License | NHR-CFA | 2crit:BD+AY | L6 LEAF |
| [+17] | KRF-BAC-OPX-COS-OPS-TESE-OTH | NHRC-{LE} | TESE-Other | NHR-CFA | 2crit:BD+AY | L6 LEAF |
| [+18] | KRF-BAC-OPX-COS-OPS-DEV | NHRC-{LE} | Dev(Maintain) | NHR-CFA | 2crit:BD+AY | L5 LEAF |
| [+19] | KRF-BAC-OPX-COS-OPS-OTH | NHRC-{LE} | COS-OPS-Other | NHR-CFA | 2crit:BD+AY | L5 LEAF |
| [+20] | KRF-BAC-OPX-GAC | NHRC-{LE} | General Admin | CHILD_SUM | =[+21]+[+24]+[+30]+[+31] | L3 |
| [+21] | KRF-BAC-OPX-GAC-FAC | NHRC-{LE} | Facilities | SUM_RANGE | =SUM([+22]:[+23]) | L4 |
| [+22] | KRF-BAC-OPX-GAC-FAC-RNT | NHRC-{LE} | Office Rental | NHR-CFA | 2crit:BD+AY | L5 LEAF |
| [+23] | KRF-BAC-OPX-GAC-FAC-OTH | NHRC-{LE} | GAC-FAC-Other | NHR-CFA | 2crit:BD+AY | L5 LEAF |
| [+24] | KRF-BAC-OPX-GAC-MGM | NHRC-{LE} | Management | SUM_RANGE | =SUM([+25]:[+29]) | L4 |
| [+25] | KRF-BAC-OPX-GAC-MGM-BRC | NHRC-{LE} | Branding | NHR-CFA | 2crit:BD+AY | L5 LEAF |
| [+26] | KRF-BAC-OPX-GAC-MGM-CUL | NHRC-{LE} | Talent+Culture | NHR-CFA | 2crit:BD+AY | L5 LEAF |
| [+27] | KRF-BAC-OPX-GAC-MGM-REC | NHRC-{LE} | Recruitment | NHR-CFA | 2crit:BD+AY | L5 LEAF |
| [+28] | KRF-BAC-OPX-GAC-MGM-TRA | NHRC-{LE} | Travel | NHR-CFA | 2crit:BD+AY | L5 LEAF |
| [+29] | KRF-BAC-OPX-GAC-MGM-OTH | NHRC-{LE} | MGM-Other | NHR-CFA | 2crit:BD+AY | L5 LEAF |
| [+30] | KRF-BAC-OPX-GAC-DEV | NHRC-{LE} | Dev(In-House) | NHR-CFA | 2crit:BD+AY | L4 LEAF |
| [+31] | KRF-BAC-OPX-GAC-OTH | NHRC-{LE} | GAC-Other | NHR-CFA | 2crit:BD+AY | L4 LEAF |
| [+32] | KRF-BAC-CPX | NHRC-{LE} | Capex+Depreciation | CHILD_SUM | =[+33]+[+40] | L2 |
| [+33] | KRF-BAC-CPX-CPX | NHRC-{LE} | Capex | CHILD_SUM | =[+34]+[+35]+[+38]+[+39] | L3 |
| [+34] | KRF-BAC-CPX-CPX-PAR | NHRC-{LE} | Partnership Dev | NHR-CFA | 2crit:BD+AY | L4 LEAF |
| [+35] | KRF-BAC-CPX-CPX-INF | NHRC-{LE} | Infrastructure | CHILD_SUM | =[+36]+[+37] | L4 |
| [+36] | KRF-BAC-CPX-CPX-INF-SET | NHRC-{LE} | Office Setup | NHR-CFA | 2crit:BD+AY | L5 LEAF |
| [+37] | KRF-BAC-CPX-CPX-INF-OTH | NHRC-{LE} | Infra Other | NHR-CFA | 2crit:BD+AY | L5 LEAF |
| [+38] | KRF-BAC-CPX-CPX-BIZ | NHRC-{LE} | Biz Dev | NHR-CFA | 2crit:BD+AY | L4 LEAF |
| [+39] | KRF-BAC-CPX-CPX-DEV | NHRC-{LE} | Dev(Build) | NHR-CFA | 2crit:BD+AY | L4 LEAF |
| [+40] | KRF-BAC-CPX-OTH | NHRC-{LE} | CPX-Other | NHR-CFA | 2crit:BD+AY | L3 LEAF |
| [+41] | KRF-BAC-ITX | NHRC-{LE} | Interest+Tax | CHILD_SUM | =[+42]+[+45] | L2 |
| [+42] | KRF-BAC-ITX-ITX | NHRC-{LE} | Interest+Tax | CHILD_SUM | =[+43]+[+44] | L3 |
| [+43] | KRF-BAC-ITX-ITX-INT | NHRC-{LE} | Interest | NHR-CFA | 2crit:BD+AY | L4 LEAF |
| [+44] | KRF-BAC-ITX-ITX-TAX | NHRC-{LE} | Tax(CIT) | NHR-CFA | 2crit:BD+AY | L4 LEAF |
| [+45] | KRF-BAC-ITX-OTH | NHRC-{LE} | ITX-Other | NHR-CFA | 2crit:BD+AY | L3 LEAF |
| [+46] | KRF-BAC-OTH | {LE} | BAC-Other | SINGLE_REF | =[+47] | L2 |
| [+47] | KRF-BAC-OTH-OTH | {LE} | BAC-Other | CHILD_SUM | =[+48]+[+49] | L3 |
| [+48] | KRF-BAC-OTH-OTH | NHRC-{LE} | Other(Non-HR) | NHR-CFA | 2crit:BD+AY | L4 LEAF |
| [+49] | KRF-BAC-OTH-OTH | HRC-{LE} | Other(HR) | SINGLE_REF | =[+50] | L4 |
| [+50] | KRF-BAC-OTH-OTH-COMP | HRC-{LE} | Compensation | CHILD_SUM | =[+51]+[+52]+[+59]+[+60] | L5 |
| [+51] | KRF-BAC-OTH-OTH-COMP | HRC-SAL-{LE} | Salary | HR-CFA | 1crit:JW | L6 LEAF |
| [+52] | KRF-BAC-OTH-OTH-COMP | HRC-BON-{LE} | Bonus(total) | SUM_RANGE | =SUM([+53]:[+58]) | L6 |
| [+53] | KRF-BAC-OTH-OTH-COMP | HRC-BON-GI-{LE} | Bonus-GI | HR-CFA | 1crit:JW | L7 LEAF |
| [+54] | KRF-BAC-OTH-OTH-COMP | HRC-BON-PL2-{LE} | Bonus-PL2 | HR-CFA | 1crit:JW | L7 LEAF |
| [+55] | KRF-BAC-OTH-OTH-COMP | HRC-BON-PL3-{LE} | Bonus-PL3 | HR-CFA | 1crit:JW | L7 LEAF |
| [+56] | KRF-BAC-OTH-OTH-COMP | HRC-BON-PL7-{LE} | Bonus-PL7 | HR-CFA | 1crit:JW | L7 LEAF |
| [+57] | KRF-BAC-OTH-OTH-COMP | HRC-BON-SAL-{LE} | Bonus-SAL | HR-CFA | 1crit:JW | L7 LEAF |
| [+58] | KRF-BAC-OTH-OTH-COMP | HRC-BON-NOEM-{LE} | Bonus-NOEM | HR-CFA | 1crit:JW | L7 LEAF |
| [+59] | KRF-BAC-OTH-OTH-COMP | HRC-INS-{LE} | Insurance | HR-CFA | 1crit:JW | L6 LEAF |
| [+60] | KRF-BAC-OTH-OTH-COMP | HRC-PIT-{LE} | PIT | HR-CFA | 1crit:JW | L6 LEAF |
| [+61] | KRF-BAC-OTH-OTH-OTH | NHRC-{LE} | Other-Other-Other | NHR-CFA | 2crit:BD+AY | L4 LEAF |

#### 7.1.3 Exact SUMIFS Formulas

**GI-CFA [+2]: 1 crit AY, range $8:$10000**
```
=SUMIFS('APR4120-GI-CFA'!EC$8:EC$10000,'APR4120-GI-CFA'!$AY$8:$AY$10000,$AY72)
```

**OMC-CFA [+7]: 1 crit AY+IF, range $8:$10000**
```
=SUMIFS('APR4120-OMC-CFA'!EC$8:EC$10000,'APR4120-OMC-CFA'!$AY$8:$AY$10000,
  IF(TRIM(CLEAN($AY77))="","",TRIM(CLEAN($AY77))))
```

**NHR-CFA: 2 crit BD+AY, range $8:$20003**
```
=SUMIFS('APR4120-NHR-CFA'!EC$8:EC$20003,'APR4120-NHR-CFA'!$BD$8:$BD$20003,$BD78,
  'APR4120-NHR-CFA'!$AY$8:$AY$20003,$AY78)
```

**HR-CFA: 1 crit JW composite, range $8:$20003**
```
=SUMIFS('APR4110-HR-CFA'!EC$2:EC$20003,'APR4110-HR-CFA'!$JW$2:$JW$20003,
  TRIM(CLEAN(TEXTJOIN("-",TRUE,$AP121:$AR121,$AY121))))
```
- JW key = TEXTJOIN(AP:HRC, AQ:SAL/BON/INS/PIT, AR:bonus-subtype, AY:LE2)

#### 7.1.4 Block 1 TOTAL Logic
- Parent nodes: SAME as Blocks 2-16
- NHRC/HR/GI leaves: CROSS-BLOCK SUM = EC{70+offset}+EC{132+offset}+...+EC{938+offset}
- OMC [+7] EXCEPTION: SUMIFS direct (AY empty matches all)

---

### 7.2 CFA2-ToCDT (Section 7 of Logic_ACA)

**Kich thuoc:** 7944 rows x 284 cols (A1:JX7944)
**Cau truc:** 128 blocks (8 CDT x 16 LE) x 62 rows = 7936 dong du lieu (row 8-7943)

#### 7.2.1 Block Layout

8 CDT (Cost/Dept Type), moi CDT chua 16 sub-blocks LE (1 CDT-Total + 15 LE):

| cdtIndex | CDT1 (col S) | Dong bat dau | Dong ket thuc | So sub-blocks |
|----------|-------------|-------------|--------------|--------------|
| 0 | TER | 8 | 999 | 16 (1 total + 15 LE) |
| 1 | VIS | 1000 | 1991 | 16 |
| 2 | SMI | 1992 | 2983 | 16 |
| 3 | AST | 2984 | 3975 | 16 |
| 4 | SAP | 3976 | 4967 | 16 |
| 5 | HQ1 | 4968 | 5959 | 16 |
| 6 | HQ2 | 5960 | 6951 | 16 |
| 7 | MGM | 6952 | 7943 | 16 |

**startRow = 8 + (cdtIndex x 16 + leIndex) x 62**
VD: CDT=VIS(1), LE=BGO1(leIndex=6): startRow = 8 + (1x16 + 6) x 62 = 1372

16 LE sub-blocks giong het CFA1-ToLE (leIndex 0=Total, 1-15=15 LE). Xem bang 7.1.1.

#### 7.2.2 62-Row KR Template Tree

GIONG HET CFA1-ToLE (cung 62 dong, cung BD, cung offset). Xem bang 7.1.2.

#### 7.2.3 6 KHAC BIET SO VOI CFA1-ToLE

| # | Khac biet | CFA1-ToLE | CFA2-ToCDT |
|---|-----------|-----------|-------------|
| 1 | Ham tong hop | SUMIFS | SUMPRODUCT |
| 2 | Them chieu CDT | Khong co | Col S = CDT1 (TER/VIS/SMI/AST/SAP/HQ1/HQ2/MGM) |
| 3 | NHR-CFA cot | Cung cot (EC->EC) | DICH +1 COT (EC->ED, ED->EE, ...) |
| 4 | HR composite key | JW = TEXTJOIN(AP:AR, AY) | JX = TEXTJOIN(S, AP:AR, AY) |
| 5 | CDT-Total block | 1 Grand Total (cross 15 LE) | 8 CDT-Totals, moi cai cross 15 LE trong CDT do |
| 6 | Source range | GI/OMC: $8:$10000, NHR: $8:$20003 | Tat ca: $8:$20003 |

#### 7.2.4 Exact SUMPRODUCT Formulas (LE blocks, leIndex=1-15)

**GI-CFA [+2]: 3 crit S+AY+BD, range $8:$20003**
```
=SUMPRODUCT(('APR4120-GI-CFA'!$S$8:$S$20003=$S10)*('APR4120-GI-CFA'!$AY$8:$AY$20003=$AY10)*('APR4120-GI-CFA'!$BD$8:$BD$20003=$BD10)*'APR4120-GI-CFA'!EC$8:EC$20003)
```

**OMC-CFA [+7]: 3 crit S+BD+AY, range $8:$20003**
```
=SUMPRODUCT(('APR4120-OMC-CFA'!$S$8:$S$20003=$S15)*('APR4120-OMC-CFA'!$BD$8:$BD$20003=$BD15)*('APR4120-OMC-CFA'!$AY$8:$AY$20003=$AY15)*'APR4120-OMC-CFA'!EC$8:EC$20003)
```

**NHR-CFA: 3 crit S+BD+AY, DICH +1 COT**
```
=SUMPRODUCT(('APR4120-NHR-CFA'!$S$8:$S$20003=$S78)*('APR4120-NHR-CFA'!$BD$8:$BD$20003=$BD78)*('APR4120-NHR-CFA'!$AY$8:$AY$20003=$AY78)*'APR4120-NHR-CFA'!ED$8:ED$20003)
```
QUY TAC DICH: Output col EC -> NHR source col ED. Output ED -> source EE. LUON +1.

**HR-CFA: 1 crit JX composite, range $2:$20003**
```
=SUMPRODUCT(('APR4110-HR-CFA'!$JX$2:$JX$20003=TRIM(CLEAN(TEXTJOIN("-",TRUE,$S121,$AP121:$AR121,$AY121))))*'APR4110-HR-CFA'!EC$2:EC$20003)
```
JX key: them CDT1 o dau -> "TER-HRC-SAL-VGOH"

#### 7.2.5 CDT-Total Block (leIndex=0) Logic
- Tang me: GIONG LE blocks
- Tang la: CROSS-BLOCK SUM = tong 15 LE tuong ung trong cung CDT
  Tong quat: = Sum {col}{cdtStartRow + le*62 + offset} voi le = 1..15
- NGOAI LE [+7] OMC: SUMPRODUCT truc tiep (KHONG cross-block)

---

### 7.3 CFA3-ToKRF (Section 8 of Logic_ACA)

**Kich thuoc:** 622 rows x 284 cols (A1:JX622)
**Cau truc:** 1 main block (62 dong) + 9 sub-blocks = 10 blocks

#### 7.3.1 Block Layout

| Block | Rows | BD (KRF code) | Mo ta |
|-------|------|--------------|-------|
| 1 (Main) | 8-69 | (cay KR) | Cay KR chinh (62 dong) |
| 2 | 70-131 | KRF-BAC-OPX-CAC-MAC-OMC | Online Marketing Cost |
| 3 | 132-193 | KRF-BAC-OPX-COS-OPS-PPS | Partner Profit Share |
| 4 | 194-255 | KRF-BAC-OPX-COS-OPS-TESE-OTH | TESE Other |
| 5 | 256-317 | KRF-BAC-OPX-GAC-FAC | Facilities |
| 6 | 318-379 | KRF-BAC-OPX-GAC-MGM-CUL | Talent and Culture |
| 7 | 380-441 | KRF-BAC-OPX-GAC-OTH | GAC Other |
| 8 | 442-503 | KRF-BAC-CPX-CPX-INF-SET | Office Setup Fee |
| 9 | 504-565 | KRF-BAC-CPX-OTH + KRF-BAC-ITX | CPX Other + Interest and Tax |
| 10 | 566-621 | KRF-BAC-ITX-OTH + KRF-BAC-OTH | Tax + BAC Other (56 dong) |

#### 7.3.2 KHAC BIET SO VOI CFA1/CFA2

| # | Diem khac | CFA1/CFA2 | CFA3-ToKRF |
|---|-----------|-----------|------------|
| 1 | Chieu phan tich | KR x LE (hoac KR x CDT x LE) | KR -> KRF sub-detail (khong LE, CDT) |
| 2 | Block 1 | SUMIFS/SUMPRODUCT voi criteria LE/CDT | Chi 1 SUMPRODUCT tai [+2] (GI). Dong khac = cross-block SUM |
| 3 | Sub-blocks | Lap lai cung KR tree | Moi sub-block chi tiet 1 nut KRF la |
| 4 | HR col | JW (CFA1) / JX (CFA2) | JY (rieng cho CFA3) |
| 5 | HR range | $2:$20003 | $8:$50003 (lon hon) |

#### 7.3.3 Exact SUMPRODUCT Formulas

**GI-CFA (Block 1, [+2]): 1 crit BD only**
```
=SUMPRODUCT(('APR4120-GI-CFA'!EC$8:EC$20003)*('APR4120-GI-CFA'!$BD$8:$BD$20003=$BD10))
```
Khong co LE hay CDT -- tong hop tat ca.

**NHR-CFA (Sub-blocks): 1 crit BD, KHONG dich cot**
```
=SUMPRODUCT(('APR4120-NHR-CFA'!EC$8:EC$20003)*('APR4120-NHR-CFA'!$BD$8:$BD$20003=$BD194))
```

**HR-CFA (Sub-blocks): 2 crit BD+JY, range $8:$50003, TRIM**
```
=SUMPRODUCT(('APR4110-HR-CFA'!EC$8:EC$50003)*(TRIM('APR4110-HR-CFA'!$BD$8:$BD$50003)=TRIM($BD66))*(TRIM('APR4110-HR-CFA'!$JY$8:$JY$50003)=TRIM($BE66)))
```

**Cross-block SUM (Block 1):** Hau het dong Block 1 (tru [+2]) = cong ngang tu sub-blocks 2-10.
VD: EC11 = EC24 + EC388 + EC570

#### 7.3.4 Tong hop
| Source | Criteria | Cols | Range |
|--------|----------|------|-------|
| APR4120-GI-CFA | 1 (BD) | BD | $8:$20003 |
| APR4120-NHR-CFA | 1 (BD) | BD | $8:$20003 |
| APR4110-HR-CFA | 2 (BD+JY) | BD+JY TRIM | $8:$50003 |

---

### 7.4 PLA1-ToLE (Section 9 of Logic_ACA)

**Kich thuoc:** 999 rows x 283 cols
**Cau truc:** 16 blocks x 62 rows -- GIONG CFA1-ToLE

#### 7.4.1 Block Layout + KR Template
GIONG CFA1-ToLE. Xem bang 7.1.1 va 7.1.2.

#### 7.4.2 KHAC BIET SO VOI CFA1-ToLE

| # | Khac biet | CFA1-ToLE | PLA1-ToLE |
|---|-----------|-----------|-----------|
| 1 | Ham | SUMIFS | SUMPRODUCT + TRIM ca 2 phia |
| 2 | Source | *-CFA | *-PLA (GI-PLA, OMC-PLA, NHR-PLA) |
| 3 | GI criteria | 1 (AY) | 2 (BD + AY) |
| 4 | OMC criteria | 1 (AY) + IF wrapper | 2 (BD + AY), KHONG IF |
| 5 | NHR criteria | 2 (BD + AY) | 2 (BD + AY) giong |
| 6 | NHR dich cot | KHONG | KHONG giong |
| 7 | Block 1 GI/OMC | Cross-block SUM | SUMPRODUCT truc tiep |
| 8 | Block 1 NHR | Cross-block SUM | Cross-block SUM giong |
| 9 | HR | SUMIFS tren JW | Parent SUM only. KHONG co SUMPRODUCT la |

#### 7.4.3 Exact SUMPRODUCT Formulas

**GI-PLA [+2]: 2 crit BD+AY, TRIM**
```
=SUMPRODUCT((TRIM('APR4120-GI-PLA'!$BD$8:$BD$20003)=TRIM($BD72))*(TRIM('APR4120-GI-PLA'!$AY$8:$AY$20003)=TRIM($AY72))*('APR4120-GI-PLA'!EC$8:EC$20003))
```

**GI-PLA TOTAL [+2]: SUMPRODUCT truc tiep (AY rong)**
```
=SUMPRODUCT((TRIM('APR4120-GI-PLA'!$BD$8:$BD$20003)=TRIM($BD10))*(TRIM('APR4120-GI-PLA'!$AY$8:$AY$20003)=TRIM($AY10))*('APR4120-GI-PLA'!EC$8:EC$20003))
```

**OMC-PLA [+7]: 2 crit BD+AY, TRIM, KHONG IF wrapper**
```
=SUMPRODUCT((TRIM('APR4120-OMC-PLA'!$BD$8:$BD$20003)=TRIM($BD77))*(TRIM('APR4120-OMC-PLA'!$AY$8:$AY$20003)=TRIM($AY77))*('APR4120-OMC-PLA'!EC$8:EC$20003))
```

**NHR-PLA: 2 crit BD+AY, TRIM, CUNG COT (khong dich)**
```
=SUMPRODUCT((TRIM('APR4120-NHR-PLA'!$BD$8:$BD$20003)=TRIM($BD88))*(TRIM('APR4120-NHR-PLA'!$AY$8:$AY$20003)=TRIM($AY88))*('APR4120-NHR-PLA'!EC$8:EC$20003))
```

**NHR-PLA TOTAL: Cross-block SUM** =EC88+EC150+EC212+...+EC956

**HR: Parent SUM only** =EC50+EC53

---

### 7.5 PLA2-ToCDT (Section 10 of Logic_ACA)

**Kich thuoc:** 7944 rows x 284 cols
**Cau truc:** 128 blocks (8 CDT x 16 LE) x 62 rows -- GIONG CFA2-ToCDT

#### 7.5.1 Block Layout + KR Template
GIONG CFA2-ToCDT. Xem bang 7.2.1 va 7.1.2.

#### 7.5.2 KHAC BIET SO VOI CFA2-ToCDT

| # | Khac biet | CFA2-ToCDT | PLA2-ToCDT |
|---|-----------|-------------|-------------|
| 1 | SUMPRODUCT style | Khong TRIM | TRIM ca 2 phia |
| 2 | Source | *-CFA | *-PLA |
| 3 | NHR dich cot | Dich +1 (EC->ED) | Dich +1 GIONG CFA2! |
| 4 | CDT-Total GI/OMC | SUMPRODUCT truc tiep | SUMPRODUCT truc tiep giong |
| 5 | CDT-Total NHR | Cross-block SUM | Cross-block SUM giong |
| 6 | HR | SUMPRODUCT tren JX | Parent SUM. KHONG co SUMPRODUCT |

#### 7.5.3 Exact SUMPRODUCT Formulas

**GI-PLA: 3 crit S+AY+BD, TRIM**
```
=SUMPRODUCT((TRIM('APR4120-GI-PLA'!$S$8:$S$20003)=TRIM($S72))*(TRIM('APR4120-GI-PLA'!$AY$8:$AY$20003)=TRIM($AY72))*(TRIM('APR4120-GI-PLA'!$BD$8:$BD$20003)=TRIM($BD72))*('APR4120-GI-PLA'!EC$8:EC$20003))
```

**OMC-PLA: 3 crit S+BD+AY, TRIM**
```
=SUMPRODUCT((TRIM('APR4120-OMC-PLA'!$S$8:$S$20003)=TRIM($S77))*(TRIM('APR4120-OMC-PLA'!$BD$8:$BD$20003)=TRIM($BD77))*(TRIM('APR4120-OMC-PLA'!$AY$8:$AY$20003)=TRIM($AY77))*('APR4120-OMC-PLA'!EC$8:EC$20003))
```

**NHR-PLA: 3 crit S+BD+AY, TRIM, DICH +1 COT**
```
=SUMPRODUCT((TRIM('APR4120-NHR-PLA'!$S$8:$S$20003)=TRIM($S88))*(TRIM('APR4120-NHR-PLA'!$BD$8:$BD$20003)=TRIM($BD88))*(TRIM('APR4120-NHR-PLA'!$AY$8:$AY$20003)=TRIM($AY88))*('APR4120-NHR-PLA'!ED$8:ED$20003))
```
DICH +1: Output EC -> source ED. GIONG CFA2.

**NHR-PLA CDT-Total: Cross-block SUM** =EC88+EC150+...+EC956

**HR: Parent SUM only** =EC50+EC53

---

### 7.6 PLA3-ToKRF (Section 11 of Logic_ACA)

**Kich thuoc:** 620 rows x 284 cols (A2:JX621)
**Cau truc:** 1 main block (55 dong) + 43 sub-blocks x 13 dong = 44 blocks
**KHAC HOAN TOAN VOI CFA3-ToKRF**

#### 7.6.1 Block Layout
Block 1 (Main): rows 8-62, 55 dong (KHONG phai 62!)
43 Sub-blocks: rows 63-621, moi sub-block = 13 dong co dinh
Bat dau: row 63, 76, 89, 102, ..., 609

#### 7.6.2 KHAC BIET SO VOI CFA3-ToKRF

| # | Khac biet | CFA3-ToKRF | PLA3-ToKRF |
|---|-----------|------------|------------|
| 1 | Sub-block size | 62 dong | 13 dong co dinh |
| 2 | So sub-blocks | 9 | 43 |
| 3 | Main block | 62 dong (rows 8-69) | 55 dong (rows 8-62) |
| 4 | Source HR | APR4110-HR-CFA | APR4120-HR-PLA (APR4120!) |
| 5 | HR key col | JY (range $8:$50003) | JV (range $8:$2001) |
| 6 | Sub-block template | Khong deu | Co dinh 13 dong |

#### 7.6.3 Template 13 dong cho moi sub-block

| Offset | BE (HR sub-type) | Cong thuc | Mo ta |
|--------|-----------------|-----------|-------|
| [+0] | (trong) | = [+1] + [+2] | TOTAL = NHRC/OMC + HRC |
| [+1] | (trong)/NHRC | SUMPRODUCT -> NHR-PLA hoac OMC-PLA | NHRC/OMC leaf (1 crit BD) |
| [+2] | (trong) | = [+3] + [+11] + [+12] | HRC TOTAL |
| [+3] | HRC-SAL | SUMPRODUCT -> HR-PLA | Salary leaf |
| [+4] | (trong) | =SUM([+5]:[+10]) | BON TOTAL |
| [+5] | HRC-BON-GI | SUMPRODUCT -> HR-PLA | Bonus GI |
| [+6] | HRC-BON-PL2 | SUMPRODUCT -> HR-PLA | Bonus PL2 |
| [+7] | HRC-BON-PL3 | SUMPRODUCT -> HR-PLA | Bonus PL3 |
| [+8] | HRC-BON-PL7 | SUMPRODUCT -> HR-PLA | Bonus PL7 |
| [+9] | HRC-BON-SAL | SUMPRODUCT -> HR-PLA | Bonus SAL |
| [+10] | HRC-BON-NOEM | SUMPRODUCT -> HR-PLA | Bonus NOEM |
| [+11] | HRC-PIT | SUMPRODUCT -> HR-PLA | PIT |
| [+12] | HRC-INS | SUMPRODUCT -> HR-PLA | Insurance |

#### 7.6.4 Exact SUMPRODUCT Formulas

**GI-PLA (Block 1): 1 crit BD, KHONG TRIM**
```
=SUMPRODUCT(('APR4120-GI-PLA'!EC$8:EC$20003)*('APR4120-GI-PLA'!$BD$8:$BD$20003=$BD10))
```

**OMC-PLA (Sub-block [+1]): 1 crit BD**
```
=SUMPRODUCT(('APR4120-OMC-PLA'!EC$8:EC$20003)*('APR4120-OMC-PLA'!$BD$8:$BD$20003=$BD64))
```

**NHR-PLA (Sub-block [+1]): 1 crit BD, KHONG dich**
```
=SUMPRODUCT(('APR4120-NHR-PLA'!EC$8:EC$20003)*('APR4120-NHR-PLA'!$BD$8:$BD$20003=$BD194))
```

**HR-PLA (Sub-block [+3],[+5]-[+12]): 2 crit BD+JV, TRIM, range $8:$2001**
```
=SUMPRODUCT(('APR4120-HR-PLA'!EC$8:EC$2001)*(TRIM('APR4120-HR-PLA'!$BD$8:$BD$2001)=TRIM($BD66))*(TRIM('APR4120-HR-PLA'!$JV$8:$JV$2001)=TRIM($BE66)))
```

**Cross-block SUM (Block 1):** Nhieu dong Block 1 = cong ngang tu 43 sub-blocks.

#### 7.6.5 Tong hop
| Source | Criteria | Cols | Range | TRIM |
|--------|----------|------|-------|------|
| APR4120-GI-PLA | 1 (BD) | BD | $8:$20003 | KHONG |
| APR4120-OMC-PLA | 1 (BD) | BD | $8:$20003 | KHONG |
| APR4120-NHR-PLA | 1 (BD) | BD | $8:$20003 | KHONG |
| APR4120-HR-PLA | 2 (BD+JV) | BD+JV | $8:$2001 | CO |

---
## SECTION 8: COMPARISON TABLE

| Attr | CFA1 | CFA2 | CFA3 | PLA1 | PLA2 | PLA3 |
|------|------|------|------|------|------|------|
| Size | 999x283 | 7944x284 | 622x284 | 999x283 | 7944x284 | 620x284 |
| Blocks | 16 | 128 | 10 | 16 | 128 | 44 |
| Func | SUMIFS | SUMPRODUCT | SUMPRODUCT | SP+TRIM | SP+TRIM | SP |
| HR src | 4110-CFA | 4110-CFA | 4110-CFA | parent | parent | 4120-PLA |
| HR key | JW | JX | JY | N/A | N/A | JV |
| NHR shift | NO | +1 | NO | NO | +1 | NO |
| GI src | 4120-GI-CFA | 4120-GI-CFA | 4120-GI-CFA | 4120-GI-PLA | 4120-GI-PLA | 4120-GI-PLA |
| OMC src | 4120-OMC-CFA | 4120-OMC-CFA | 4120-OMC-CFA | 4120-OMC-PLA | 4120-OMC-PLA | 4120-OMC-PLA |
| NHR src | 4120-NHR-CFA | 4120-NHR-CFA | 4120-NHR-CFA | 4120-NHR-PLA | 4120-NHR-PLA | 4120-NHR-PLA |

---

## SECTION 9: VALIDATION ENGINE (10 Rules)

| # | Rule | Severity |
|---|------|----------|
| 1 | HEADER_INTEGRITY (7 rows match template) | CRITICAL |
| 2 | DATA_START_ROW (no data before row 8) | CRITICAL |
| 3 | PARENT_CHILD_SUM | ERROR |
| 4 | CROSS_BLOCK_TOTAL (CFA1/PLA1) | ERROR |
| 5 | CDT_TOTAL_BALANCE (CFA2/PLA2) | ERROR |
| 6 | NHR_COL_SHIFT (CFA2/PLA2) | ERROR |
| 7 | HR_KEY_FORMAT | ERROR |
| 8 | SOURCE_RANGE_CHECK | WARNING |
| 9 | SPOT_CHECK (5 cells) | ERROR |
| 10 | OMC_EXCEPTION | WARNING |

---

## SECTION 10: KNOWN ISSUES (6 items)

1. Data error [+57] CFA1 VGOH row 127 - Detect+fix
2. BE col #NAME? - Low impact, recalc TEXTJOIN
3. NHR shift CFA2/PLA2 only - BY DESIGN
| GI src | 4120-GI-CFA | 4120-GI-CFA | 4120-GI-CFA | 4120-GI-PLA | 4120-GI-PLA | 4120-GI-PLA |
| OMC src | 4120-OMC-CFA | 4120-OMC-CFA | 4120-OMC-CFA | 4120-OMC-PLA | 4120-OMC-PLA | 4120-OMC-PLA |
| NHR src | 4120-NHR-CFA | 4120-NHR-CFA | 4120-NHR-CFA | 4120-NHR-PLA | 4120-NHR-PLA | 4120-NHR-PLA |
4. HR range from  - BY DESIGN
5. PLA1/PLA2 no HR leaf - BY DESIGN
6. PLA3 main 55 rows - BY DESIGN

---

## SECTION 11: IMPLEMENTATION PHASES

### Phase 1 (Weeks 1-3): Foundation + APR Sources
1.1 Setup, 1.2 Config, 1.3 Template, 1.4 Parsers, 1.5-1.9 APR builders, 1.10 Tests

### Phase 2 (Weeks 4-6): Consolidation
2.1 KR Tree, 2.2-2.7 Six sheets (parallel), 2.8 Web Workers, 2.9 Tests

### Phase 3 (Weeks 7-8): Validation + UI
3.1 Validation, 3.2-3.6 UI, 3.7 Integration test, 3.8 Performance, 3.9 Issues, 3.10 Deploy

---


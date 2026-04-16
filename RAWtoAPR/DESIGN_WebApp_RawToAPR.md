# THIET KE CHI TIET WEB APP: RAW to APR Converter

## 1. TONG QUAN HE THONG

### 1.1 Muc dich
Web app chuyen doi du lieu Raw thanh **12 file APR output** theo dung template PPR_Template.xlsx, su dung bang lookup tu Config510,530_Old.xlsx.

**12 Output Sheets (tat ca deu co formulas):**

| # | Sheet Name | Loai | RAW Source | Mo ta |
|---|-----------|------|-----------|-------|
| 1 | APR4120-GI-PLA | PLA | GI | Gross Inflow – Plan |
| 2 | APR4120-GI-CFA | CFA | PM_Unpivot | Gross Inflow – Change from Approved |
| 3 | APR4120-OMC-PLA | PLA | OMC (toPL2) | Online Marketing Cost – Plan |
| 4 | APR4120-OMC-CFA | CFA | OMC (toPL2) | Online Marketing Cost – CFA |
| 5 | APR4120-TESE-PLA | PLA | TESE (toPL3) | Tech Service Cost – Plan |
| 6 | APR4120-PPS-PLA | PLA | PPS (toPL4) | Partner Profit Share – Plan |
| 7 | APR4120-NHR-PLA | PLA | PE-Split | Non-HR Cost – Plan (2 vung SUMIFS) |
| 8 | APR4120-NHR-CFA | CFA | PM_Unpivot | Non-HR Cost – CFA |
| 9 | APR4110-HR-PLA | HR-PLA | APR-SEC-HQ.xlsm | HR Cost 4110 – Plan |
| 10 | APR4120-HR-PLA | HR-PLA | APR-SEC-HQ.xlsm | HR Cost 4120 – Plan |
| 11 | APR4110-HR-CFA | CFA | PM_Unpivot | HR Cost – CFA |
| 12 | PPR-NOEM | NOEM | HR_Data | Employee data (spill A8) |

**3 loai chinh:**
- **PLA (Plan):** Source truc tiep tu GI, OMC, TESE, PPS, PE-Split. SUMIFS 2 criteria.
- **CFA (Change from Approved):** Source tu PM_Unpivot. SUMIFS 3-4 criteria (co "Approve").
- **HR-PLA:** Source tu APR-SEC-HQ.xlsm (file ngoai). LET+UNIQUE+CHOOSECOLS phuc tap.

### 1.2 Kien truc tong the
```
+-----------------------------------------------------+
|                    FRONTEND (React)                  |
|  +-------+  +----------+  +--------+  +-----------+ |
|  | Upload |  | Config   |  | Process|  | Download  | |
|  | Module |  | Manager  |  | Engine |  | Module    | |
|  +-------+  +----------+  +--------+  +-----------+ |
+-----------------------------------------------------+
                        |
+-----------------------------------------------------+
|                   BACKEND (Python/FastAPI)            |
|  +----------+  +-----------+  +------------------+  |
|  | File     |  | Mapping   |  | APR Generator    |  |
|  | Parser   |  | Engine    |  | (12 sheets)      |  |
|  +----------+  +-----------+  +------------------+  |
|        |             |               |               |
|  +----------+  +-----------+  +------------------+  |
|  | Config   |  | SPILL     |  | SUMIFS           |  |
|  | PD510/530|  | Engine    |  | Engine           |  |
|  +----------+  +-----------+  +------------------+  |
+-----------------------------------------------------+
```

### 1.3 Tech Stack
- **Frontend**: React + TypeScript + Tailwind CSS
- **Backend**: Python 3.12 + FastAPI
- **Excel Engine**: openpyxl (doc/ghi Excel) + pandas (xu ly data)
- **Deployment**: Docker (optional), co the chay local

### 1.4 Quy trinh 4 buoc tao moi APR sheet (tu Build_APR_Files.xlsx)

Moi sheet output duoc tao qua 4 buoc:

```
Bước 1: SPILL (I8 hoac A8)
  RAW Source → UNIQUE hoac FILTER+UNIQUE
  → Spill vao cols I→BA (metadata + filter dimensions)
  → Moi row = 1 to hop unique cua KR + Filter fields

Bước 2: TECHNICAL (BB-BE)
  BD = KRCodeFull (TEXTJOIN KR codes I:Q)
  BE = FilterFull (TEXTJOIN filter fields S:BC)
  BB(HMT), BC(BNR) = luon trong

Bước 3: PERIOD BLOCK (EC hoac CA → JU)
  SUMIFS formulas tinh gia tri theo tung period
  Cau truc: SUMIFS(RAW!$ValueCol, RAW!$RowKeyCol=$RowKey, RAW!$PeriodCol=PeriodHeader)
  126 Monthly + 44 Quarterly + 22 Half-yearly + 11 Yearly = 203 period cols

Bước 4: COMPOSITE CODES (JV-JY) — chi mot so sheets
  TEXTJOIN formulas noi dimension codes thanh composite keys
```

---

## 2. CÂU TRUC THU MUC DU AN

```
raw-to-apr/
├── backend/
│   ├── main.py                    # FastAPI entry point
│   ├── config/
│   │   ├── config_loader.py       # Load Config510,530_Old.xlsx (PD510 + PD530)
│   │   └── sheet_configs.py       # SHEET_CONFIGS dict (toan bo khac biet 5 sheet)
│   ├── engine/
│   │   ├── unified_parser.py      # UnifiedParser: 1 class doc tat ca raw files
│   │   ├── unified_mapper.py      # UnifiedMapper: 1 class mapping tat ca sheet types
│   │   └── aggregator.py          # Group by filter+KR, sum values
│   ├── generators/
│   │   ├── apr_generator.py       # Generate APR output Excel tu PPR_Template
│   │   └── period_mapping.py      # Map "M2501" -> column index trong template
│   ├── models/
│   │   └── schemas.py             # Pydantic models
│   └── tests/
│       └── ...
├── frontend/
│   ├── src/
│   │   ├── App.tsx
│   │   ├── components/
│   │   │   ├── FileUpload.tsx
│   │   │   ├── SheetSelector.tsx
│   │   │   ├── ProcessingStatus.tsx
│   │   │   ├── ResultPreview.tsx
│   │   │   └── DownloadPanel.tsx
│   │   └── services/
│   │       └── api.ts
│   └── ...
├── config/                        # Config files (copy from source)
│   └── Config510,530_Old.xlsx
├── templates/
│   └── PPR_Template.xlsx
├── input_raw/                     # 8 raw source files
│   ├── RAW_GI_ADW.xlsx            # GI (7,960 rows, 14 cols)
│   ├── RAW_OMC_ADW.xlsx           # OMC (8,503 rows, 16 cols)
│   ├── TESE (toPL3).xlsx          # TESE (101 rows embedded, 5 raw cols)
│   ├── PPS (toPL4).xlsx           # PPS (2,630 rows embedded, 11 raw cols)
│   ├── RAW_PM_Unpivot.xlsx        # PM_Unpivot (2,716 rows, 30 raw cols)
│   ├── PE_Split.xlsx              # PE-Split (7,696 rows, 32 cols) — NHR-PLA source
│   ├── HR_Data.xlsx               # HR_Data (13,958 rows, 12 cols) — PPR-NOEM source
│   └── RAW-HR.FIN.xlsx            # HR Finance (reference)
├── hr/                            # HR source files
│   ├── APR-SEC - HQ.xlsm         # 57 sheets, 29MB — HR-PLA source (APR3310/3320)
│   └── APR-SEC - Non-HQ.xlsm     # 25MB
└── output/                        # Generated 12 APR files
```

---

## 3. CONFIG LOADER CHI TIET

### 3.1 File: `config_loader.py`

Load toan bo Config510,530_Old.xlsx vao memory khi server khoi dong.

#### 3.1.1 CONFIG PD510 - Cac bang lookup

```python
class ConfigPD510:
    """Load va luu tru cac bang lookup tu sheet CONFIG PD510"""

    def __init__(self, filepath: str):
        self.wb = openpyxl.load_workbook(filepath, data_only=True)
        self.ws = self.wb['CONFIG PD510']

        # Load tat ca lookup tables
        self.cdt1_lookup = {}      # D64:D129 -> B64:B129
        self.cdt2_lookup = {}      # E1229:E1876 -> C1229:C1876
        self.cdt2_pm_lookup = {}   # D136:D179 -> B136:B179 (cho PM_Unpivot)
        self.pt1_lookup = {}       # G270:G552 -> F270:F552
        self.owntype_lookup = {}   # D746:D868 -> B746:B868
        self.egt_lookup = {}       # E1228:E1728 -> (F:J)1228:1728
        self.le1_lookup = {}       # B239:B263 -> D239:D263
        self.le2_lookup = {}       # F239:F263 -> B239:B263
```

#### 3.1.2 Bang Lookup CDT1 (CONFIG PD510 rows 64-129)

| Key Column | Value Column | Mo ta |
|-----------|-------------|-------|
| D (col 4) | B (col 2) | Ma PnL/Category -> Ma CDT1 |

**Du lieu mau:**
| Key (D) | Value (B) |
|---------|-----------|
| COR \| TeraSofts | TER |
| Lam viec | TER |
| AI | VIS |
| VisionLab | VIS |
| Documents | TER |
| Cong cu | TER |
| GI | (lookup result) |
| HCM | (lookup result) |
| Game | (lookup result) |
| Tools | (lookup result) |

**Logic:** `XLOOKUP(key, D64:D129, B64:B129)` -> default "HQ1" neu khong tim thay

#### 3.1.3 Bang Lookup CDT2 - Main (rows 1229-1876)

| Key Column | Value Column | Mo ta |
|-----------|-------------|-------|
| E (col 5) - CDT4/marketer | C (col 3) - CDT2 code | Marketer -> CDT2 group |

**Du lieu mau:**
| Key (E=CDT4) | Value (C=CDT2) | CDT1 |
|-------------|----------------|------|
| TrangPH | TECH | HQ1 |
| TuanLA | DEV | SMI |
| LinhHV | MAR | VIS |
| PhuongHT | FINA | HQ2 |

**Logic:** `XLOOKUP(CDT4, E1229:E1876, C1229:C1876)` -> default "" neu khong tim thay

#### 3.1.4 Bang Lookup CDT2 - PM_Unpivot (rows 136-179)

| Key Column | Value Column | Mo ta |
|-----------|-------------|-------|
| D (col 4) - Old code | B (col 2) - CDT2 code | Old CDT code -> CDT2 group |

**Du lieu mau:**
| Key (D) | Value (B) | Name |
|---------|-----------|------|
| TAPF | DEV | FitLab |
| TOD | DEV | App Development |
| TOM | MAR | Marketing |
| TTE | TECH | Tech |
| TFAB | FINA | BOD Assistant |

**Logic PM_Unpivot:** `XLOOKUP(TRIM(LEFT(CC, SEARCH("|",CC)-1)), D136:D179, B136:B179)`

#### 3.1.5 Bang Lookup PT1 - Product Type (rows 270-552)

| Key Column | Value Column | Mo ta |
|-----------|-------------|-------|
| G (col 7) - Product ID | F (col 6) - PT1 code | Product ID -> Product Type |

**Du lieu mau:**
| Key (G=PT2) | Value (F=PT1) |
|-------------|---------------|
| AIP009 | OF |
| AIP016 | OF |
| APB382 | TO |
| AIP020 | TO |

**Logic:** `XLOOKUP(PT2, G270:G552, F270:F552)` -> default "OT" neu khong tim thay

#### 3.1.6 Bang Lookup OwnType (rows 746-868+)

| Key Column | Value Column | Mo ta |
|-----------|-------------|-------|
| D (col 4) - Partner name | B (col 2) - OwnType code | Partner -> Ownership Type |

**Du lieu mau:**
| Key (D=Partner) | Value (B=OwnType) |
|----------------|-------------------|
| Inhouse | IH |
| Inhouse HN | IH |
| Inhouse SG | IH |
| Jebrix Technologies | PN |
| Alpha Games | PN |
| FireAnt | PN |

**Logic:** `IF(partner="", "IH", XLOOKUP(partner, D746:D868, B746:B868, "PN"))`

#### 3.1.7 Bang Lookup EGT (rows 1228-1728)

| Key Column | Value Columns (5 cot) | Mo ta |
|-----------|----------------------|-------|
| E (col 5) - CDT4/marketer | F,G,H,I,J (cols 6-10) | Marketer -> 5 cap EGT |

**Du lieu mau:**
| Key (E=CDT4) | EGT1(F) | EGT2(G) | EGT3(H) | EGT4(I) | EGT5(J) |
|-------------|---------|---------|---------|---------|---------|
| TrangPH | L | X | TE | QA | QA |
| TuanLA | T | X | PR | | |
| LinhHV | L | X | MA | MP | MP |
| OaiNV | P | X | DA | | DE |

**Logic:** `XLOOKUP(CDT4, E1228:E1728, F1228:J1728)` -> spill 5 cot (EGT1-EGT5)

#### 3.1.8 Bang Lookup LE (rows 239-263)

| Lookup | Key | Value | Mo ta |
|--------|-----|-------|-------|
| LE1 | B (LE2 code) | D (Country group) | LE2 -> LE1 |
| LE2 | F (Phap nhan TT) | B (LE2 code) | Phap nhan -> LE2 code |

**Du lieu mau:**
| LE2 Code (B) | LE1 (D) | Phap nhan TT (F) |
|-------------|---------|-------------------|
| VGOH | V | VGOH - APERO HQ |
| VVOT | V | VGO2 - TeraSofts |
| VVOS | V | VVOS - SuperMinds |
| VVOV | V | VVOV - VisionLab |
| BGO1 | G | BGO1 |
| SGO1 | S | SGO1 |

### 3.2 CONFIG PD530 - KR Block Structure

PD530 dinh nghia cau truc cay KR (KR1-KR8) va HR1 mac dinh cho moi loai KR.

**Cau truc cot trong PD530:**
- Cols 11-19: KR Block (KRF, KR1-KR8)
- Col 20: KR Name
- Cols 21-51: Filter Block structure
- Col 43-45: HR1, HR2, HR3
- Col 52: KRCodeFull
- Col 53: FilterFull
- Col 54: Raw type identifier

**Mapping KR code cho tung sheet:**

| Sheet | KR Code Full | Raw Identifier |
|-------|-------------|----------------|
| GI | KRF-GI-GI-GI | GI \| Gross Inflow |
| OMC | KRF-BAC-OPX-CAC-MAC-OMC | OMC \| Online Marketing Cost |
| TESE (API) | KRF-BAC-OPX-COS-OPS-TESE-API | API \| API |
| TESE (SERV) | KRF-BAC-OPX-COS-OPS-TESE-SERV | SC \| Server Cost |
| TESE (LIC) | KRF-BAC-OPX-COS-OPS-TESE-LIC | LC \| License Cost |
| PPS | KRF-BAC-OPX-COS-OPS-PPS | PS \| Profit Share |
| PM (Travel) | KRF-BAC-OPX-GAC-MGM-TRA | BUT \| Travel Cost |
| PM (Branding) | KRF-BAC-OPX-GAC-MGM-BRC | BRC \| Branding Cost |
| PM (Recruitment) | KRF-BAC-OPX-GAC-MGM-REC | REC \| Recruitment Cost |
| PM (Other) | KRF-BAC-OPX-GAC-MGM-OTH | OPO \| Operating - Other |

---

## 4. PARSER CHI TIET (Doc Raw Data) — THIET KE CHUNG 1 ENGINE

### 4.0 THIET KE PARSER THONG NHAT (Unified Parser Engine)

**Nguyen tac:** Tat ca 5 loai sheet (GI, OMC, TESE, PPS, PM_Unpivot) deu dung CHUNG 1 mapping engine.
Diem khac biet DUY NHAT giua cac sheet la **vi tri cot trong Input_Raw** (column nao chua pnl, marketer, product_id, partner, USD, Period...).

=> Moi sheet type chi can 1 **COLUMN_MAP** config de "noi" cot raw vao cac slot logic chung.

```python
# =============================================
# UNIFIED RAW COLUMN CONFIG (toan bo khac biet nam o day)
# =============================================

SHEET_CONFIGS = {
    "GI": {
        "file_pattern": "RAW_GI_ADW.xlsx",
        "sheet_name": "GI",
        "header_row": 0,          # pandas header row (0-indexed)
        "data_start_row": 1,      # pandas data start (0-indexed)
        "read_mode": "simple",    # doc thang bang pandas

        # === COLUMN MAP: ten cot trong file raw -> slot logic ===
        "col_pnl":        "pnl",           # -> CDT1 lookup key
        "col_marketer":   "marketer",       # -> CDT4 (direct) -> CDT2, CDT3, EGT
        "col_product_id": "product_id",     # -> PT2 (direct) -> PT1
        "col_partner":    "partner",        # -> OwnType
        "col_usd":        "USD",            # -> Value (USD)
        "col_vnd":        "VND",            # -> Value (VND)
        "col_period":     "Period",         # -> Period column (M2501 format)

        # === KR BLOCK co dinh ===
        "kr_type": "KRF",
        "kr_codes": ["GI", "GI", "GI", "", "", "", "", ""],
        "kr_name": "Gross Inflow (Revenue, Cash Inflow from Ops)",
        "kr_code_full": "KRF-GI-GI-GI",

        # === FILTER BLOCK overrides ===
        "hr1_default": "",                  # GI: HR1 de trong
        "has_egt": True,                    # GI: co lookup EGT
        "has_le": False,                    # GI: khong co LE block
        "has_pt": True,                     # GI: co PT1/PT2
        "has_owntype": True,                # GI: co OwnType
        "cdt2_lookup_type": "main",         # dung bang E1229:E1876

        # === Cot khong dung trong mapping (metadata) ===
        "extra_cols": ["date", "category", "app_store_name",
                       "package_name", "network", "sub_account_name", "VND_ex"],
    },

    "OMC": {
        "file_pattern": "RAW_OMC_ADW.xlsx",
        "sheet_name": "OMC (toPL2)",
        "header_row": 0,
        "data_start_row": 1,
        "read_mode": "simple",

        # === COLUMN MAP: GIONG HET GI, chi ten cot hoi khac ===
        "col_pnl":        "pnl",           # Giong GI
        "col_marketer":   "marketer",       # Giong GI
        "col_product_id": "product_id",     # Giong GI
        "col_partner":    "partner",        # Giong GI
        "col_usd":        "USD",            # GI: col K (index 10), OMC: col L (index 11) - DICH 1 COT
        "col_vnd":        "VND",            # GI: col L (index 11), OMC: col M (index 12) - DICH 1 COT
        "col_period":     "Period",         # GI: col N (index 13), OMC: col O (index 14) - DICH 1 COT

        # === KR BLOCK khac GI ===
        "kr_type": "KRF",
        "kr_codes": ["BAC", "OPX", "CAC", "MAC", "OMC", "", "", ""],
        "kr_name": "CAC - MAC - Online Marketing Cost",
        "kr_code_full": "KRF-BAC-OPX-CAC-MAC-OMC",

        # === FILTER BLOCK: 100% GIONG GI ===
        "hr1_default": "",
        "has_egt": True,
        "has_le": False,
        "has_pt": True,
        "has_owntype": True,
        "cdt2_lookup_type": "main",

        # === Cot them so voi GI ===
        "extra_cols": ["date", "category", "app_store_name", "package_name",
                       "channel", "channel_account_currency",
                       "Original", "VND_ex", "Period CFA"],
        #
        # KHAC BIET SO VOI GI:
        # - Them cot "Original" (col K, index 10) = gia tri goc theo currency cua channel
        # - Them cot "Period CFA" (col P, index 15) = ky CFA bo sung
        # - Col I: GI goi "network", OMC goi "channel"
        # - Col J: GI goi "sub_account_name", OMC goi "channel_account_currency"
        # - USD/VND/Period dich sang phai 1 cot vi chen "Original" vao giua
        # => NHUNG khi doc bang column NAME thi khong anh huong logic
    },

    "TESE": {
        "file_pattern": "TESE (toPL3).xlsx",
        "sheet_name": "TESE (toPL3)",
        "header_row": 0,           # Header la row dau tien cua vung raw
        "data_start_row": 1,
        "read_mode": "embedded",   # Raw data nam trong file co san APR structure
        "raw_col_start": 203,      # 0-indexed: cot bat dau cua vung raw data
        "raw_col_end": 207,        # 0-indexed: cot ket thuc

        # === COLUMN MAP: CHI 5 COT, RAT DON GIAN ===
        "col_pnl":        "Categories",     # KHAC GI: key CDT1 la "Categories" (ten nganh)
        "col_marketer":   None,              # KHONG CO -> CDT4 = ""
        "col_product_id": None,              # KHONG CO -> PT2 = ""
        "col_partner":    None,              # KHONG CO -> OwnType = ""
        "col_usd":        "Amount (USD)",    # Gia tri USD
        "col_vnd":        "Total Amount (VND)",
        "col_period":     "Period",

        # === KR BLOCK: DYNAMIC tu Categories -> PD530 ===
        # Moi gia tri Categories se resolve ra KR codes khac nhau
        "kr_type": "KRF",
        "kr_resolve_mode": "dynamic_from_pnl",  # dung Categories de tra PD530
        # Mapping Categories -> KR codes (tu PD530 col 54 "Raw"):
        # "API | API"          -> KRF-BAC-OPX-COS-OPS-TESE-API
        # "SC | Server Cost"   -> KRF-BAC-OPX-COS-OPS-TESE-SERV
        # "LC | License Cost"  -> KRF-BAC-OPX-COS-OPS-TESE-LIC
        # (default)            -> KRF-BAC-OPX-COS-OPS-TESE-SERV

        # === FILTER BLOCK: HOAN TOAN DON GIAN ===
        "hr1_default": "NHRC",      # Hardcode NHRC (khong lookup)
        "has_egt": False,            # KHONG co EGT
        "has_le": False,             # KHONG co LE
        "has_pt": False,             # KHONG co PT1/PT2
        "has_owntype": False,        # KHONG co OwnType
        "cdt2_lookup_type": None,    # KHONG co CDT2
        #
        # KHAC BIET SO VOI GI:
        # - Chi co 5 truong raw (GI co 14)
        # - CDT1 tra tu "Categories" (vd: AI, Documents, Game...) thay vi "pnl"
        # - Khong co marketer, product_id, partner -> tat ca CDT2-4, PT, OwnType, EGT de trong
        # - HR1 = "NHRC" (hardcode, GI de trong)
        # - KR Block thay doi theo Categories (GI co dinh)
    },

    "PPS": {
        "file_pattern": "PPS (toPL4).xlsx",
        "sheet_name": "PPS (toPL4)",
        "header_row": 0,
        "data_start_row": 1,
        "read_mode": "embedded",
        "raw_col_start": 211,
        "raw_col_end": 221,

        # === COLUMN MAP: CAC COT BI DAO VI TRI SO VOI GI ===
        "col_pnl":        "Ngành hàng",     # *** KHAC GI: CDT1 tra tu "Nganh hang" (col 6 = index 216) ***
        "col_marketer":   "MKTer",           # *** KHAC GI: CDT4 tu "MKTer" (col 2 = index 212), GI dung "marketer" ***
        "col_product_id": "Mã sản phẩm",    # *** KHAC GI: PT2 tu "Ma san pham" (col 3 = index 213), GI dung "product_id" ***
        "col_partner":    "Đối tác",         # Tuong tu GI "partner" (col 4 = index 214)
        "col_usd":        "Số thanh toán",   # *** PHUC TAP: xem ghi chu ben duoi ***
        "col_vnd":        "Số thanh toán (VND)",
        "col_period":     "Period",          # Col 11 = index 221

        # === KR BLOCK co dinh ===
        "kr_type": "KRF",
        "kr_codes": ["BAC", "OPX", "COS", "OPS", "PPS", "", "", ""],
        "kr_name": "COS - OPS - Partner Profit Share (of PL2)",
        "kr_code_full": "KRF-BAC-OPX-COS-OPS-PPS",

        # === FILTER BLOCK ===
        "hr1_default": "NHRC",     # Hardcode NHRC
        "has_egt": False,           # *** KHAC GI: KHONG lookup EGT ***
        "has_le": False,
        "has_pt": True,             # Co PT1/PT2
        "has_owntype": True,        # Co OwnType
        "cdt2_lookup_type": "main", # Dung bang chinh E1229:E1876

        "extra_cols": ["Thời gian", "Tên sản phẩm", "Số thanh toán (USD)",
                       "Period (for mapping)"],
        #
        # KHAC BIET SO VOI GI - CHI TIET:
        #
        # 1) CDT1: GI dung "pnl" (vd: HCM, Tools, Game)
        #          PPS dung "Nganh hang" (vd: Lam viec, Game, Suc khoe)
        #          => CUNG lookup table, KHAC key column
        #
        # 2) CDT4: GI lay tu "marketer" (col E, index 4)
        #          PPS lay tu "MKTer" (col 2 cua raw area, index 212)
        #          => CDT2, CDT3 van chain tu CDT4 giong GI
        #
        # 3) PT2:  GI lay tu "product_id" (col F, index 5)
        #          PPS lay tu "Ma san pham" (col 3 cua raw area, index 213)
        #          => PT1 van lookup tu PT2 giong GI
        #
        # 4) Value (USD): *** PHUC TAP - 2 FORMAT KHAC NHAU ***
        #    - Period M2501-M2503: "So thanh toan (VND)" co data, "So thanh toan (USD)" = NULL
        #      => Dung cot "So thanh toan" (col 219, numeric) lam value
        #    - Period M2504+:     "So thanh toan (USD)" co data (NHUNG la TEXT format "301,665,457")
        #      => Dung cot "So thanh toan" (col 219, da la numeric) lam value
        #    *** KET LUAN: LUON dung cot "So thanh toan" (col 219) vi no luon la NUMERIC ***
        #
        # 5) EGT: GI co lookup EGT1-5 tu CDT4
        #         PPS KHONG lookup EGT -> tat ca EGT1-5 de trong
        #
        # 6) HR1:  GI de trong
        #          PPS hardcode "NHRC"
    },

    "PM_Unpivot": {
        "file_pattern": "RAW_PM_Unpivot.xlsx",
        "sheet_name": "PM_Unpivot",
        "header_row": 3,            # Header nam o row index 3 (row 4 trong Excel)
        "data_start_row": 4,
        "read_mode": "embedded",
        "raw_col_start": 57,        # Col BF (0-indexed)
        "raw_col_end": 86,          # Col CI

        # === COLUMN MAP: HOAN TOAN KHAC GI ===
        "col_pnl":        "Chủ dự toán (CDT1)",   # *** KHAC GI: CDT1 tu rieng, format "SHQ2 | Headquarters2" ***
        "col_marketer":   None,                     # KHONG CO marketer -> CDT4 = ""
        "col_product_id": None,                     # KHONG CO product_id -> PT2 = ""
        "col_partner":    None,                     # KHONG CO partner -> OwnType = ""
        "col_usd":        "Tổng số tiền thanh toán (Transaction Amount)",  # Col 66
        "col_vnd":        "Số tiền cần thanh toán_VNDex",                  # Col 85
        "col_period":     "Period",                 # Col 86

        # *** Cac cot DAC BIET chi co o PM_Unpivot: ***
        "col_cdt2_raw":   "Chủ dự toán *",         # CDT2 key (col 80), format "TFAB | BOD Assistant"
        "col_le_raw":     "Pháp nhân thanh toán",   # LE2 key (col 63), format "VGO2 - TeraSofts"
        "col_budget":     "Budget Code (HDCode)",    # HR1 key (col 78), format "BUT | Travel Cost"

        # === KR BLOCK: DYNAMIC tu Budget Code -> PD530 ===
        "kr_type": "KRF",
        "kr_resolve_mode": "dynamic_from_budget",
        # Mapping Budget Code -> KR codes (tu PD530 col 54 "Raw"):
        # "BUT | Travel Cost"         -> KRF-BAC-OPX-GAC-MGM-TRA
        # "BRC | Branding Cost"       -> KRF-BAC-OPX-GAC-MGM-BRC
        # "REC | Recruitment Cost"    -> KRF-BAC-OPX-GAC-MGM-REC
        # "OPO | Operating - Other"   -> KRF-BAC-OPX-GAC-MGM-OTH
        # "HCC | HR Culture..."       -> KRF-BAC-OPX-GAC-MGM-CUL
        # "FNS | Facilities..."       -> KRF-BAC-CPX-OTH
        # "CXA | Product Cost..."     -> KRF-BAC-OPX-GAC-DEV
        # "OSF | Office Setup Fee"    -> KRF-BAC-CPX-CPX-INF-SET
        # ... (full mapping tu PD530 col 54 -> col 11-19)

        # === FILTER BLOCK: DAC BIET NHAT ===
        "hr1_default": None,         # *** HR1 LOOKUP tu Budget Code qua PD530 (khong hardcode!) ***
        "has_egt": False,            # KHONG co EGT
        "has_le": True,              # *** CO LE Block (chi PM co!) ***
        "has_pt": False,             # KHONG co PT
        "has_owntype": False,        # KHONG co OwnType
        "cdt2_lookup_type": "pm",    # *** KHAC: dung bang D136:D179 (khong phai E1229) ***
        #
        # KHAC BIET SO VOI GI - TOAN BO:
        #
        # 1) CDT1: GI dung "pnl" (text thuan: "HCM")
        #          PM dung "Chu du toan (CDT1)" format "SHQ2 | Headquarters2"
        #          => Can TRICH XUAT phan truoc "|" roi moi lookup
        #          => Logic: key = raw.split("|")[0].strip()
        #
        # 2) CDT2: GI lookup tu CDT4 (marketer) -> bang E1229:E1876
        #          PM lookup tu "Chu du toan *" format "TFAB | BOD Assistant"
        #          => Trich LEFT truoc "|", lookup bang KHAC: D136:D179 -> B136:B179
        #          => Logic: key = raw.split("|")[0].strip()
        #                    CDT2 = cdt2_pm_lookup[key]
        #
        # 3) CDT3, CDT4: GI co (tu marketer chain)
        #                 PM de TRONG hoan toan
        #
        # 4) PT1, PT2:    GI co (tu product_id chain)
        #                 PM de TRONG hoan toan
        #
        # 5) OwnType:     GI co (tu partner)
        #                 PM de TRONG hoan toan
        #
        # 6) EGT1-5:      GI co (tu CDT4/marketer)
        #                 PM de TRONG hoan toan
        #
        # 7) LE Block:    GI de TRONG
        #    *** PM co LE (DAC BIET!) ***
        #    LE2 = XLOOKUP("Phap nhan thanh toan", PD510.F239:F263, B239:B263)
        #    LE1 = XLOOKUP(LE2, PD510.B239:B263, D239:D263)
        #    VD: "VGO2 - TeraSofts" -> LE2 = "VVOT" -> LE1 = "V"
        #
        # 8) HR1:         GI de TRONG
        #    *** PM LOOKUP tu Budget Code qua PD530 (khong hardcode!) ***
        #    Logic: key = budget_code.split("|")[0].strip()
        #           HR1 = pd530_hr1_lookup[key]
        #    VD: "BUT | Travel Cost" -> HR1 tra PD530 row 37 -> "NHRC"
        #        "HCC | HR Culture" -> HR1 tra PD530 row 35 -> "NHRC"
        #
        # 9) KR Block:    GI co dinh (KRF-GI-GI-GI)
        #    *** PM DYNAMIC tu Budget Code -> resolve KR1-KR8 tu PD530 ***
        #    VD: "BUT | Travel Cost"    -> KR: BAC-OPX-GAC-MGM-TRA
        #        "FNS | Facilities..."  -> KR: BAC-CPX-OTH
        #
        # 10) Value:      GI dung "USD" (col K)
        #     PM dung "Transaction Amount" (col 66)
        #     => Don vi tuy theo Currency (col 65): VND, USD...
        #     => Co them col 85 "So tien can thanh toan_VNDex" (da quy doi VND)
    },
}
```

### 4.0.1 BANG SO SANH COLUMN MAP GIUA 5 SHEET

```
+------------------+------------------+------------------+------------------+------------------+
|    Logic Slot    |       GI         |       OMC        |      TESE        |       PPS        |      PM_Unpivot     |
+------------------+------------------+------------------+------------------+------------------+---------------------+
| CDT1 key         | "pnl"            | "pnl"            | "Categories"     | "Nganh hang"     | "Chu du toan (CDT1)"|
|                  | col B (idx 1)    | col B (idx 1)    | col 204          | col 216          | col 79              |
|                  | VD: "HCM"        | VD: "Game"       | VD: "AI"         | VD: "Lam viec"   | VD: "SHQ2 | HQ2"   |
|                  |                  |                  |                  |                  | *** can split "|"   |
+------------------+------------------+------------------+------------------+------------------+---------------------+
| CDT4 source      | "marketer"       | "marketer"       | (KHONG CO)       | "MKTer"          | (KHONG CO)          |
| (-> CDT2, CDT3,  | col E (idx 4)    | col E (idx 4)    |                  | col 212          |                     |
|  EGT chain)      | VD: "GiangPNT"   | VD: "CucHTK"     |                  | VD: "DucTQ"      |                     |
+------------------+------------------+------------------+------------------+------------------+---------------------+
| CDT2 lookup      | Tu CDT4          | Tu CDT4          | (KHONG CO)       | Tu CDT4          | "Chu du toan *"     |
|                  | Bang E1229       | Bang E1229       |                  | Bang E1229       | col 80, split "|"   |
|                  |                  |                  |                  |                  | Bang D136:D179      |
+------------------+------------------+------------------+------------------+------------------+---------------------+
| PT2 source       | "product_id"     | "product_id"     | (KHONG CO)       | "Ma san pham"    | (KHONG CO)          |
| (-> PT1 chain)   | col F (idx 5)    | col F (idx 5)    |                  | col 213          |                     |
|                  | VD: "HCM083"     | VD: "AGS151"     |                  | VD: "AIP005"     |                     |
+------------------+------------------+------------------+------------------+------------------+---------------------+
| OwnType key      | "partner"        | "partner"        | (KHONG CO)       | "Doi tac"        | (KHONG CO)          |
|                  | col D (idx 3)    | col D (idx 3)    |                  | col 214          |                     |
|                  | VD: "Inhouse"    | VD: "Inhouse"    |                  | VD: "FireAnt"    |                     |
+------------------+------------------+------------------+------------------+------------------+---------------------+
| Value (USD)      | "USD"            | "USD"            | "Amount (USD)"   | "So thanh toan"  | "Transaction Amount"|
|                  | col K (idx 10)   | col L (idx 11)   | col 205          | col 219 (NUMERIC)| col 66              |
|                  | numeric          | numeric          | numeric          | *** LUON numeric  | numeric (VND/USD    |
|                  |                  | +1 col vi them   |                  | Tranh col 218    | tuy Currency col65) |
|                  |                  | "Original"       |                  | vi co TEXT format |                     |
+------------------+------------------+------------------+------------------+------------------+---------------------+
| Value (VND)      | "VND"            | "VND"            | "Total Amount    | "So thanh toan   | "So tien can thanh  |
|                  | col L (idx 11)   | col M (idx 12)   |  (VND)"          |  (VND)"          |  toan_VNDex"        |
|                  |                  |                  | col 206          | col 217          | col 85              |
+------------------+------------------+------------------+------------------+------------------+---------------------+
| Period           | "Period"         | "Period"         | "Period"         | "Period"         | "Period"            |
|                  | col N (idx 13)   | col O (idx 14)   | col 207          | col 221          | col 86              |
|                  | VD: "M2501"      | VD: "M2501"      | VD: "M2501"      | VD: "M2501"      | VD: "M2503"         |
+------------------+------------------+------------------+------------------+------------------+---------------------+
| EGT lookup       | CO (tu CDT4)     | CO (tu CDT4)     | KHONG            | KHONG            | KHONG               |
+------------------+------------------+------------------+------------------+------------------+---------------------+
| LE Block         | KHONG            | KHONG            | KHONG            | KHONG            | CO (tu "Phap nhan") |
+------------------+------------------+------------------+------------------+------------------+---------------------+
| HR1              | "" (trong)       | "" (trong)       | "NHRC" (hardcode)| "NHRC" (hardcode)| LOOKUP tu PD530     |
+------------------+------------------+------------------+------------------+------------------+---------------------+
| KR Block         | Co dinh          | Co dinh          | Dynamic (PD530)  | Co dinh          | Dynamic (PD530)     |
|                  | GI-GI-GI         | BAC-OPX-CAC-     | tu Categories    | BAC-OPX-COS-     | tu Budget Code      |
|                  |                  | MAC-OMC          |                  | OPS-PPS          |                     |
+------------------+------------------+------------------+------------------+------------------+---------------------+
| So cot raw       | 14               | 16               | 5                | 11               | 30                  |
| So dong mau      | 7,960            | 8,503            | 101              | 2,630            | 2,716               |
+------------------+------------------+------------------+------------------+------------------+---------------------+
```

### 4.0.2 UNIFIED MAPPING ENGINE (Code)

```python
class UnifiedMapper:
    """
    1 Engine duy nhat xu ly tat ca 5 sheet types.
    Toan bo khac biet duoc drive boi SHEET_CONFIGS[sheet_type].
    """

    def __init__(self, config510: ConfigPD510, config530: ConfigPD530):
        self.c510 = config510
        self.c530 = config530

    def map_sheet(self, df: pd.DataFrame, sheet_type: str) -> list[dict]:
        cfg = SHEET_CONFIGS[sheet_type]
        results = []
        for _, raw_row in df.iterrows():
            mapped = self._map_one_row(raw_row, cfg)
            if mapped:
                results.append(mapped)
        return results

    def _map_one_row(self, raw: pd.Series, cfg: dict) -> dict:
        # ========== 1. Doc cac truong raw theo column map ==========
        pnl_raw     = self._get_col(raw, cfg.get("col_pnl"))
        marketer_raw = self._get_col(raw, cfg.get("col_marketer"))
        product_raw  = self._get_col(raw, cfg.get("col_product_id"))
        partner_raw  = self._get_col(raw, cfg.get("col_partner"))
        value_usd    = self._get_numeric(raw, cfg.get("col_usd"))
        value_vnd    = self._get_numeric(raw, cfg.get("col_vnd"))
        period       = self._get_col(raw, cfg.get("col_period"))

        if not period or not isinstance(period, str) or not period.startswith("M"):
            return None  # Skip invalid rows

        # ========== 2. CDT Block ==========
        # CDT1
        cdt1_key = pnl_raw
        if cfg.get("col_pnl") and "|" in str(cdt1_key):
            cdt1_key = str(cdt1_key).split("|")[0].strip()   # PM_Unpivot: "SHQ2 | HQ2" -> "SHQ2"
        cdt1 = self.c510.cdt1_lookup.get(str(cdt1_key), "HQ1") if cdt1_key else "HQ1"

        # CDT4
        cdt4 = ""
        if marketer_raw and marketer_raw != 0 and str(marketer_raw).lower() != "null":
            cdt4 = str(marketer_raw)

        # CDT2
        cdt2 = ""
        if cfg.get("cdt2_lookup_type") == "main" and cdt4:
            cdt2 = self.c510.cdt2_lookup.get(cdt4, "")
        elif cfg.get("cdt2_lookup_type") == "pm":
            cc_raw = self._get_col(raw, cfg.get("col_cdt2_raw"))
            if cc_raw and "|" in str(cc_raw):
                cc_key = str(cc_raw).split("|")[0].strip()
                cdt2 = self.c510.cdt2_pm_lookup.get(cc_key, "")

        # CDT3
        cdt3 = self.c510.cdt3_lookup.get(cdt4, "") if cdt4 else ""

        # ========== 3. PT Block ==========
        pt2, pt1 = "", ""
        if cfg.get("has_pt"):
            if product_raw and product_raw != 0 and str(product_raw).lower() != "null":
                pt2 = str(product_raw)
            pt1 = self.c510.pt1_lookup.get(pt2, "OT") if pt2 else "OT"

        # ========== 4. OwnType ==========
        owntype = ""
        if cfg.get("has_owntype"):
            if not partner_raw or str(partner_raw).strip() == "":
                owntype = "IH"
            else:
                owntype = self.c510.owntype_lookup.get(str(partner_raw), "PN")

        # ========== 5. EGT Block ==========
        egt = ("", "", "", "", "")
        if cfg.get("has_egt") and cdt4:
            egt = self.c510.egt_lookup.get(cdt4, ("","","","",""))

        # ========== 6. LE Block (chi PM_Unpivot) ==========
        le1, le2 = "", ""
        if cfg.get("has_le"):
            bl_raw = self._get_col(raw, cfg.get("col_le_raw"))
            if bl_raw:
                le2 = self.c510.le2_lookup.get(str(bl_raw), "")
                le1 = self.c510.le1_lookup.get(le2, "") if le2 else ""

        # ========== 7. HR1 ==========
        hr1 = cfg.get("hr1_default", "")
        if hr1 is None:  # PM_Unpivot: lookup tu Budget Code
            budget_raw = self._get_col(raw, cfg.get("col_budget"))
            if budget_raw and "|" in str(budget_raw):
                budget_key = str(budget_raw).split("|")[0].strip()
                hr1 = self.c530.hr1_lookup.get(budget_key, "")
            else:
                hr1 = ""

        # ========== 8. KR Block ==========
        if cfg.get("kr_resolve_mode") == "dynamic_from_pnl":
            # TESE: resolve tu Categories
            kr_info = self.c530.resolve_kr_from_raw(str(pnl_raw))
        elif cfg.get("kr_resolve_mode") == "dynamic_from_budget":
            # PM_Unpivot: resolve tu Budget Code
            budget_raw = self._get_col(raw, cfg.get("col_budget"))
            budget_key = str(budget_raw).split("|")[0].strip() if budget_raw and "|" in str(budget_raw) else ""
            kr_info = self.c530.resolve_kr_from_raw(budget_key)
        else:
            # GI, OMC, PPS: KR co dinh
            kr_info = {
                "kr_codes": cfg["kr_codes"],
                "kr_code_full": cfg["kr_code_full"],
                "kr_name": cfg["kr_name"],
            }

        # ========== 9. Build output row ==========
        filter_block = {
            "CDT1": cdt1, "CDT2": cdt2, "CDT3": cdt3, "CDT4": cdt4,
            "PT1": pt1, "PT2": pt2, "DU": "",
            "PT1_prev": "", "PT2_prev": "", "DU_prev": "",
            "OwnType": owntype, "AIType": "",
            "CTY1": "", "CTY2": "", "OSType": "",
            "FU1": "", "FU2": "", "CH": "",
            "EGT1": egt[0], "EGT2": egt[1], "EGT3": egt[2],
            "EGT4": egt[3], "EGT5": egt[4],
            "HR1": hr1, "HR2": "", "HR3": "",
            "SEC": "", "PX": "", "PPC": "", "NP": "",
            "LE1": le1, "LE2": le2,
            "UNIT": "", "TD_BU": "",
        }

        return {
            "kr_block": {
                "KRType": cfg["kr_type"],
                "KR1": kr_info["kr_codes"][0], "KR2": kr_info["kr_codes"][1],
                "KR3": kr_info["kr_codes"][2], "KR4": kr_info["kr_codes"][3],
                "KR5": kr_info["kr_codes"][4], "KR6": kr_info["kr_codes"][5],
                "KR7": kr_info["kr_codes"][6], "KR8": kr_info["kr_codes"][7],
                "KRName": kr_info["kr_name"],
            },
            "filter_block": filter_block,
            "technical_block": {
                "KRCodeFull": kr_info["kr_code_full"],
                "FilterFull": "-".join(v for v in filter_block.values() if v),
            },
            "period": period,
            "value_usd": value_usd,
            "value_vnd": value_vnd,
        }
```

### 4.0.3 UNIFIED PARSER (Doc file raw)

```python
class UnifiedParser:
    """Doc raw data tu bat ky file nao, tra ve DataFrame chuan."""

    def parse(self, filepath: str, sheet_type: str) -> pd.DataFrame:
        cfg = SHEET_CONFIGS[sheet_type]

        if cfg["read_mode"] == "simple":
            # GI, OMC: file chi co raw data, doc thang
            df = pd.read_excel(filepath, sheet_name=cfg["sheet_name"],
                               header=cfg["header_row"])
            return df

        elif cfg["read_mode"] == "embedded":
            # TESE, PPS, PM_Unpivot: raw data nam trong 1 vung cua file lon
            df_full = pd.read_excel(filepath, header=None)
            col_start = cfg["raw_col_start"]
            col_end = cfg["raw_col_end"]
            header_row = cfg["header_row"]

            # Cat vung raw data
            df_raw = df_full.iloc[header_row:, col_start:col_end+1].copy()
            df_raw.columns = df_full.iloc[header_row, col_start:col_end+1].tolist()
            df_raw = df_raw.iloc[1:].reset_index(drop=True)  # Bo header row

            # Loc bo dong trong
            period_col = cfg["col_period"]
            df_raw = df_raw[df_raw[period_col].notna()].reset_index(drop=True)

            return df_raw
```

### 4.0.4 HAI RAW SOURCE MOI: PE_Split va HR_Data

#### PE_Split.xlsx (Source cho APR4120-NHR-PLA va NHR-CFA filter)

**File:** Input_Raw/PE_Split.xlsx | **Sheet:** "PE-Split" | **Rows:** 7,696 | **Cols:** 32

| Col | Column Name | Mapping Role |
|-----|------------|-------------|
| 0 | Timestamp | - |
| 1 | Email Address | - |
| 2 | Loai giao dich (Transaction Type) | - (CFA1, CFA2...) |
| 3 | Loai giao dich (Payment Type) | - |
| 4 | Ma doi tac (ID Payee) | - |
| 5 | Ma doi tac (ID Payer) | - |
| **6** | **Chu du toan (CDT1)** | **CDT1 key** — format "CVL \| VisionLab" |
| **7** | **Chu du toan *** | **CDT2 key** — format "TVD \| App Development" |
| **8** | **Budget Code (HDCode)** | **HR1 + KR Block** — format "COM \| COM Total" |
| 9 | Noi dung giao dich | - |
| 10 | Don vi tien te (Currency) | Metadata (VND/USD) |
| **11** | **Tong so tien phat sinh** | **Value (Transaction Amount)** |
| 12 | Thoi diem bat dau su dung dich vu | Period start (YYYYMM, vd: 202501) |
| 13 | Thoi diem ket thuc su dung dich vu | Period end (YYYYMM) |
| 14-16 | Hop dong, Phu luc, Ghi chu | - |
| 17 | ID PESlip | - |
| 18 | ID PELine | - |
| 19 | So tien can thanh toan | Payment amount |
| 20 | Thoi diem can thanh toan | - |
| **21** | **Status_Final** | **Filter** — "Approve" / khac |
| 22 | Status_Log | - (Close, Open) |
| 23 | So tien can thanh toan_VNDex | Value VND (da quy doi) |
| 24 | Thoi diem bat dau su dung | Start date |
| 25 | Thoi diem ket thuc su dung | End date |
| 26 | Thoi gian su dung | Duration (months) |
| **27** | **Chi phi phan bo** | **Value (ALLOCATED cost per month)** |
| 28 | Nam | Year |
| 29 | Thang | Month |
| 30 | Du lieu doi chieu LE | LE reference ID |
| **31** | **Period** | **Period key** — "M2501" format |

**DAC DIEM PE_Split:**
- Cau truc tuong tu PM_Unpivot nhung **THEM phan bo chi phi theo thang** (cols 24-29)
- 1 giao dich co the trai qua nhieu thang → col 27 "Chi phi phan bo" = gia tri DA PHAN BO
- Mapping logic CDT1/CDT2/BudgetCode/Period **GIONG HET PM_Unpivot** — chi ten cot khac
- **NHR-PLA** dung FILTER loai tru GI/OMC/HRC tu PE_Split truoc khi UNIQUE

**Du lieu mau:**
```
Row 1: Timestamp=2025-03-04, CDT1="CVL | VisionLab", CDT2*="TVD | App Dev",
       Budget="COM | COM Total", Amount=532,338,762 VND, Status=Approve, Period=M2501
Row 4: CDT1="COR | TeraSofts", Budget="SC | Server Cost", Amount=532,338,762 VND
Row 9: CDT1="CSM | SuperMinds", Budget="OMC | Online Marketing Cost", Currency=USD, Amount=1000
```

#### HR_Data.xlsx (Source cho PPR-NOEM)

**File:** Input_Raw/HR_Data.xlsx | **Sheet:** (default) | **Rows:** 13,958 | **Cols:** 12

| Col | Column Name | Mapping Role |
|-----|------------|-------------|
| 0 | No | - |
| 1 | ID No. | Employee ID (F.00001) |
| 2 | Namecode | Employee code (DangDVH) |
| **3** | **CDT** | **CDT chain** — "SHQ1_HQ1 I TTE_Tech I I TTES_QA" |
| **4** | **EmpTrack 2 I Ngach 2 I RPT 3** | **Track info** — "TE_Technology I QA_Tester" |
| **5** | **EmpGrade I Cap bac** | **Grade** — "LX", "TX" |
| 6 | Trang thai lao dong | Status — "RWO I Regular Working" |
| **7** | **QUI** | **Quit status** — "Nghi" hoac blank |
| **8** | **Month** | Month (1-12) |
| **9** | **Year** | Year (2025) |
| **10** | **Count** | **Headcount (0/1)** — VALUE cho SUMIFS |
| **11** | **Period** | Period — "M2501" format |

**DAC DIEM HR_Data:**
- Du lieu **nhan su** (headcount), KHONG PHAI tai chinh
- CDT col 3 gop NHIEU cap CDT, phan cach " I " (space-I-space): "SHQ1_HQ1 I TTE_Tech I I TTES_QA"
- PPR-NOEM: spill tu **A8** (khong phai I8!), SUMIFS dung $KG (Count), $KE+$KF (2 period cols, R4+R2)

---

### 4.0.5 APR-SEC-HQ.xlsm — CAC SHEET TRUNG GIAN (Source cho 2 HR-PLA)

**File:** HR/APR-SEC-HQ.xlsm | **57 sheets** | **29MB**

#### SalaryRaw (46,695 rows x 13 cols) — Bang luong tho

| Col | Name | Mo ta | Sample |
|-----|------|-------|--------|
| 0 | Column1 | STT | 1 |
| 1 | Column2 | ID No. | F.00011 |
| 2 | Column3 | Namecode | TrangPH |
| 3 | Column4 | Full Name | Pham Huyen Trang |
| 4 | Column5 | Entity | VGOH I Apero HQ... |
| 5 | Column6 | CDT 1 | SHQ1_Headquarters1 |
| 6 | Column7 | CDT chain | SHQ1_HQ1 I TTE_Tech I I TTES_QA |
| 7 | Column8 | EmpTrack 1 | TE_Technology |
| 8 | Column9 | EmpTrack 2 | TE_Technology I QA_Tester |
| 9 | Column10 | EmpGrade | LX3 |
| 10 | Column11 | Position | Tester |
| **11** | **Attribute** | Column12, Column13... | **Map qua HeaderMap** |
| **12** | **Value** | So tien luong | 17,912,343 |

#### HeaderMap (101 rows x 4 cols) — Anh xa Attribute → Year/CostType/Month

| Year | Cost Type | Month | Custom.1 (Attribute) |
|------|----------|-------|---------------------|
| 2024 | Gross Salary | 1 | Column12 |
| 2024 | Net Salary | 1 | Column13 |
| 2024 | Commission | 1 | Column14 |
| 2024 | Employer Social Insurance | 1 | Column15 |
| 2024 | Gross Salary | 2 | Column16 |
| ... | ... | ... | ... |

#### APR3120-PLA (22,769 rows x 301 cols) — HUB TRUNG TAM

| Vung | Cols | Noi dung |
|------|------|---------|
| KR BLOCK | I(9) – Q(17) | KR Type + KR1-KR8. XLOOKUP tu RAW.xlsm Mapping CDT-EGT5-KRF |
| FILTER BLOCK | S(19) – BA(53) | CDT1-4, PT, OwnType, EGT, HR, LE... XLOOKUP tu CONFIG PD510 |
| TECHNICAL | BD(56) – BE(57) | KRCodeFull = TEXTJOIN(I:Q), FilterFull = TEXTJOIN(S:BB) |
| Raw dims | KA(285)–KN | Full name, Entity, CDT 1, CDT chain, EmpTrack, Grade, Position |
| Values | **col 294 = Amount** | So tien luong |
| Time | col 295=Year, 297=Month | |
| Period | **col 298 = Period** | "M2501" format, tinh = "M" & RIGHT(Year,2) & TEXT(Month,"00") |
| Composite | col 299=KRF-CDT-HR, 300=Composite 1 | |

**Lookup key tu RAW.xlsm:**
- I (KR Type) = `XLOOKUP(KM, RAW!'Mapping CDT-EGT5-KRF'!$O, $BZ:$CI)`
- S (CDT1) = `XLOOKUP(KA, RAW!'CONFIG PD510'!$D$62:$D$118, $B$62:$B$118)`

#### APR3310-PLA (1,442 rows x 418 cols) — SUMMARY VIEW

- Header Row 7 = R7 headers (giong PPR_Template)
- Data tu Row 8
- SUMIFS tu APR3120: `SUMIFS($KH, $BE=$BE, $KL=Period$5)` — **2 criteria** ($BE + $KL)
- **Col 282** = Composite APR4110-HR-PLA (format: "HQ1-TECH-L-X-TE-QA-QA")
- Period block: M2410 bat dau tai col 130, **M2501 tai col 133**

#### APR3320-PLA (1,442 rows x 417 cols) — DETAIL VIEW

- Giong APR3310 nhung SUMIFS **3 criteria**: `SUMIFS($KH, $BD=$BD, $BE=$BE, $KL=Period$5)`
- Them $BD (KRCodeFull) match → giu chi tiet KR codes (nhieu rows hon)
- **Col 282** = Composite APR4120-HR-PLA
- **APR4110-HR-PLA** spill tu APR3310 nhung SUMIFS tu **APR3320** (2 source KHAC NHAU!)
- **APR4120-HR-PLA** spill + SUMIFS cung tu APR3320

---

Tiep theo la chi tiet tung parser (giu lai de tham khao cu the):

### 4.1 GI - Chi tiet

**File:** RAW_GI_ADW.xlsx | **Sheet:** "GI" | **Rows:** 7,960 | **Cols:** 14

| Col Excel | Index | Column Name | Mapping Role |
|-----------|-------|-------------|-------------|
| A | 0 | date | - (khong dung) |
| B | 1 | pnl | **CDT1 key** |
| C | 2 | category | - |
| D | 3 | partner | **OwnType key** |
| E | 4 | marketer | **CDT4 -> CDT2, CDT3, EGT** |
| F | 5 | product_id | **PT2 -> PT1** |
| G | 6 | app_store_name | - |
| H | 7 | package_name | - |
| I | 8 | network | - |
| J | 9 | sub_account_name | - |
| **K** | **10** | **USD** | **Value (USD)** |
| L | 11 | VND | Value (VND) |
| M | 12 | VND_ex | - |
| **N** | **13** | **Period** | **Period key** |

### 4.2 OMC - Chi tiet

**File:** RAW_OMC_ADW.xlsx | **Sheet:** "OMC (toPL2)" | **Rows:** 8,503 | **Cols:** 16

| Col Excel | Index | Column Name | Mapping Role | So voi GI |
|-----------|-------|-------------|-------------|-----------|
| A | 0 | date | - | = GI |
| B | 1 | pnl | **CDT1 key** | = GI |
| C | 2 | category | - | = GI |
| D | 3 | partner | **OwnType key** | = GI |
| E | 4 | marketer | **CDT4 chain** | = GI |
| F | 5 | product_id | **PT2 chain** | = GI |
| G | 6 | app_store_name | - | = GI |
| H | 7 | package_name | - | = GI |
| I | 8 | channel | - | GI: "network" |
| J | 9 | channel_account_currency | - | GI: "sub_account_name" |
| **K** | **10** | **Original** | - | **THEM MOI** (gia tri goc) |
| **L** | **11** | **USD** | **Value (USD)** | GI: col K. **DICH 1 COT** |
| **M** | **12** | **VND** | Value (VND) | GI: col L. **DICH 1 COT** |
| N | 13 | VND_ex | - | GI: col M. DICH 1 COT |
| **O** | **14** | **Period** | **Period key** | GI: col N. **DICH 1 COT** |
| **P** | **15** | **Period CFA** | - | **THEM MOI** |

**Tom tat:** Mapping logic 100% giong GI. Khac biet CHI LA vi tri cot USD/VND/Period dich sang phai 1 vi chen "Original". Khi doc bang column NAME (khong phai index) thi KHONG can thay doi logic.

### 4.3 TESE - Chi tiet

**File:** TESE (toPL3).xlsx | **Sheet:** "TESE (toPL3)" | **Rows:** ~101 | **Raw cols:** 5

| Col Index (raw area) | Column Name | Mapping Role | So voi GI |
|---------------------|-------------|-------------|-----------|
| 203 | Date | - | - |
| **204** | **Categories** | **CDT1 key** | GI: "pnl". **TEN KHAC, Y NGHIA TUONG TU** |
| **205** | **Amount (USD)** | **Value (USD)** | GI: "USD" |
| 206 | Total Amount (VND) | Value (VND) | GI: "VND" |
| **207** | **Period** | **Period key** | = GI |

**Tom tat:** Don gian nhat. Chi co CDT1 duoc lookup, moi thu khac (CDT2-4, PT, OwnType, EGT) de trong. HR1 hardcode "NHRC". KR Block dynamic tu Categories qua PD530.

### 4.4 PPS - Chi tiet

**File:** PPS (toPL4).xlsx | **Sheet:** "PPS (toPL4)" | **Rows:** ~2,630 | **Raw cols:** 11

| Col Index (raw area) | Column Name | Mapping Role | So voi GI |
|---------------------|-------------|-------------|-----------|
| 211 | Thoi gian | - | - |
| **212** | **MKTer** | **CDT4** | GI: "marketer" (col E). **TEN KHAC** |
| **213** | **Ma san pham** | **PT2** | GI: "product_id" (col F). **TEN KHAC** |
| **214** | **Doi tac** | **OwnType key** | GI: "partner" (col D). TEN KHAC |
| 215 | Ten san pham | - | - |
| **216** | **Nganh hang** | **CDT1 key** | GI: "pnl" (col B). **VI TRI + TEN KHAC** |
| 217 | So thanh toan (VND) | Value VND (M2501-M2503) | - |
| 218 | So thanh toan (USD) | *** TEXT format *** | **CANH BAO: co the la text "301,665,457"** |
| **219** | **So thanh toan** | **Value (LUON numeric)** | **DUNG COT NAY** vi luon la so |
| 220 | Period (for mapping) | - (so 202501) | - |
| **221** | **Period** | **Period key** | = GI |

**Diem dac biet ve Value:**
- M2501-M2503: col 217 (VND) co data, col 218 (USD) = NULL, col 219 = numeric value
- M2504+: col 217 = NULL, col 218 = TEXT format, col 219 = numeric value
- **=> LUON doc col 219 ("So thanh toan") vi no luon la NUMERIC**

### 4.5 PM_Unpivot - Chi tiet

**File:** RAW_PM_Unpivot.xlsx | **Sheet:** "PM_Unpivot" | **Rows:** ~2,716 | **Raw cols:** 30

| Col Index | Column Name | Mapping Role | So voi GI |
|-----------|-------------|-------------|-----------|
| 57 | Timestamp | - | - |
| 58 | Email Address | - | - |
| 59 | Loai giao dich | - | - |
| 60 | ID PELine (Advance) | - | - |
| 61 | ID PELine (Urgent) | - | - |
| 62 | ID PILine | - | - |
| **63** | **Phap nhan thanh toan** | **LE2 -> LE1** | **CHI PM CO** |
| 64 | Noi dung giao dich | - | - |
| 65 | Don vi tien te (Currency) | Metadata (VND/USD) | - |
| **66** | **Transaction Amount** | **Value** | GI: "USD" |
| 67 | Ngan hang | - | - |
| 68 | Chi nhanh | - | - |
| 69-77 | So TK, Ten TK, Ghi chu, IDs... | - | - |
| **78** | **Budget Code (HDCode)** | **HR1 key + KR Block** | **CHI PM CO** |
| **79** | **Chu du toan (CDT1)** | **CDT1 key** | GI: "pnl". **FORMAT KHAC: "CODE \| Name"** |
| **80** | **Chu du toan *** | **CDT2 key** | GI: tu marketer. **FORMAT KHAC + BANG LOOKUP KHAC** |
| 81 | Status_Final | - | - |
| 82-84 | Reference, Status_Log, Check trung | - | - |
| 85 | So tien can TT_VNDex | Value VND (da quy doi) | - |
| **86** | **Period** | **Period key** | = GI |

**Xu ly dac biet:**
- CDT1: `"SHQ2 | Headquarters2".split("|")[0].strip()` -> "SHQ2" -> lookup
- CDT2: `"TFAB | BOD Assistant".split("|")[0].strip()` -> "TFAB" -> lookup **bang D136:D179**
- LE2: `"VGO2 - TeraSofts"` -> lookup **bang F239:F263** -> "VVOT"
- LE1: `"VVOT"` -> lookup **bang B239:B263** -> "V"
- HR1: `"BUT | Travel Cost".split("|")[0].strip()` -> "BUT" -> lookup **PD530**
- KR: `"BUT"` -> PD530 row 37 -> KRF-BAC-OPX-GAC-MGM-TRA

---

## 5. MAPPING ENGINE — DUNG CHUNG UnifiedMapper (da dinh nghia o Section 4.0.2)

**QUAN TRONG:** Khong can 5 class Mapper rieng biet. Tat ca logic nam trong `UnifiedMapper._map_one_row()` o Section 4.0.2.

Moi sheet type chi khac nhau boi `SHEET_CONFIGS[sheet_type]` — mot dictionary config. Engine doc config nay de biet:
- Doc cot nao tu raw data (column name mapping)
- Lookup bang nao (CDT2 main vs PM)
- Feature nao bat/tat (has_egt, has_le, has_pt, has_owntype)
- KR block co dinh hay dynamic
- HR1 de trong, hardcode, hay lookup

### 5.1 Luong xu ly chung cho MOI DONG raw data

```
Raw Row (bat ky sheet type nao)
    |
    +-- [1] Doc truong raw theo cfg["col_*"]
    |       Vi du: cfg["col_pnl"] = "pnl" (GI) hoac "Nganh hang" (PPS)
    |
    +-- [2] CDT Block:
    |       cdt1_key = raw[cfg.col_pnl]
    |       if "|" in cdt1_key: split va lay phan truoc (PM_Unpivot)
    |       CDT1 = cdt1_lookup[cdt1_key] || "HQ1"
    |
    |       CDT4 = raw[cfg.col_marketer] (neu co) || ""
    |
    |       if cfg.cdt2_lookup_type == "main":
    |           CDT2 = cdt2_main_lookup[CDT4]
    |       elif cfg.cdt2_lookup_type == "pm":
    |           CDT2 = cdt2_pm_lookup[split(raw[col_cdt2_raw], "|")]
    |
    +-- [3] PT Block (neu cfg.has_pt):
    |       PT2 = raw[cfg.col_product_id] || ""
    |       PT1 = pt1_lookup[PT2] || "OT"
    |
    +-- [4] OwnType (neu cfg.has_owntype):
    |       partner = raw[cfg.col_partner]
    |       OwnType = "" -> "IH" | lookup -> result | not found -> "PN"
    |
    +-- [5] EGT (neu cfg.has_egt):
    |       (EGT1-5) = egt_lookup[CDT4]
    |
    +-- [6] LE (neu cfg.has_le, chi PM):
    |       LE2 = le2_lookup[raw.col_le_raw]
    |       LE1 = le1_lookup[LE2]
    |
    +-- [7] HR1:
    |       if cfg.hr1_default == "": de trong (GI, OMC)
    |       if cfg.hr1_default == "NHRC": hardcode (TESE, PPS)
    |       if cfg.hr1_default is None: lookup PD530 (PM)
    |
    +-- [8] KR Block:
    |       if co dinh: dung cfg.kr_codes (GI, OMC, PPS)
    |       if dynamic: resolve tu PD530 (TESE, PM)
    |
    +-- [9] Output: filter_block + kr_block + period + value
```

### 5.2 Them sheet type moi trong tuong lai

Chi can them 1 entry vao `SHEET_CONFIGS` — KHONG can viet class moi:

```python
SHEET_CONFIGS["NEW_TYPE"] = {
    "col_pnl": "ten_cot_tuong_ung",
    "col_marketer": "ten_cot_hoac_None",
    ...
    "kr_codes": [...],
    "has_egt": True/False,
    ...
}
```

---

## 6. APR GENERATOR - GHI FILE OUTPUT

### 6.1 Template Structure (PPR_Template.xlsx)

**Header co dinh (rows 1-7):**

| Row | Noi dung |
|-----|---------|
| 1 | Block names: IO BLOCK, Z BLOCK, KR BLOCK, FILTER BLOCK, TECHNICAL BLOCK, PERIOD BLOCK |
| 2 | Sub-block names: I/O, ZBlock1, ZBlock2, KR Type, KR Code, KR Name, CDT, PTNow, PTPrev, PTFix, PTSub, Funnel, Channel, Employee, HR, SEC, Period, LE, Non-Agg, HMT, BNR, KRCodeFull, FilterFull + Year headers (2020-2030) |
| 3 | Field names: CAT, PCK, SCN, SRC, FF, RUN, ALT, KR1-KR8, CDT1-CDT4, PT1, PT2, DU, OwnType, AIType, CTY1, CTY2, OSType, FU1, FU2, CH, EGT1-EGT5, HR1-HR3, SEC, PX, PPC, NP, LE1, LE2, UNIT, TD-BU + Monthly dates |
| 4 | (trong) |
| 5 | (trong) |
| 6 | Period codes: M2007, M2008, ... M3012, Q2001-Q3004, H2001-H3002, Y20-Y30 |
| 7 | Period index: 1, 2, 3, ... 126 (monthly), 1-44 (quarterly), 1-22 (half-yearly), 1-11 (yearly) |

**Column mapping (281 cot tong cong):**

| Cot Excel | Index | Noi dung |
|-----------|-------|---------|
| A (1) | IO | I/O flag |
| B (2) | ZBlock1_CAT | Category |
| C (3) | ZBlock1_PCK | Pack |
| D (4) | ZBlock1_SCN | Scenario |
| E (5) | ZBlock1_SRC | Source |
| F (6) | ZBlock1_FF | Frequency |
| G (7) | ZBlock1_RUN | RUN |
| H (8) | ZBlock2_ALT | ALT |
| I (9) | KRType | KR Flow/Nature/Ratio |
| J (10) | KR1 | KR code level 1 |
| K (11) | KR2 | KR code level 2 |
| L (12) | KR3 | KR code level 3 |
| M (13) | KR4 | KR code level 4 |
| N (14) | KR5 | KR code level 5 |
| O (15) | KR6 | KR code level 6 |
| P (16) | KR7 | KR code level 7 |
| Q (17) | KR8 | KR code level 8 |
| R (18) | KRName | Ten KR |
| S (19) | CDT1 | Budget Owner CDT1 |
| T (20) | CDT2 | CDT2 |
| U (21) | CDT3 | CDT3 |
| V (22) | CDT4 | CDT4 (marketer code) |
| W (23) | PT1 | Product Type 1 |
| X (24) | PT2 | Product Type 2 (product_id) |
| Y (25) | DU | Duration |
| Z (26) | PT1_prev | PT1 previous |
| AA (27) | PT2_prev | PT2 previous |
| AB (28) | DU_prev | Duration previous |
| AC (29) | OwnType | Ownership Type |
| AD (30) | AIType | AI Type |
| AE (31) | CTY1 | Country 1 |
| AF (32) | CTY2 | Country 2 |
| AG (33) | OSType | OS Type |
| AH (34) | FU1 | Funnel 1 |
| AI (35) | FU2 | Funnel 2 |
| AJ (36) | CH | Channel |
| AK (37) | EGT1 | Employee Group Type 1 |
| AL (38) | EGT2 | Employee Group Type 2 |
| AM (39) | EGT3 | Employee Group Type 3 |
| AN (40) | EGT4 | Employee Group Type 4 |
| AO (41) | EGT5 | Employee Group Type 5 |
| AP (42) | HR1 | HR Category 1 |
| AQ (43) | HR2 | HR Category 2 |
| AR (44) | HR3 | HR Category 3 |
| AS (45) | SEC | Section |
| AT (46) | PX | Period X |
| AU (47) | PPC | PPC |
| AV (48) | NP | NP |
| AW (49) | (empty) | |
| AX (50) | LE1 | Legal Entity 1 |
| AY (51) | LE2 | Legal Entity 2 |
| AZ (52) | UNIT | Unit |
| BA (53) | TD-BU | TD-BU |
| BB (54) | HMT | |
| BC (55) | BNR | |
| BD (56) | KRCodeFull | Toan bo KR code noi lai |
| BE (57) | FilterFull | Toan bo Filter noi lai |
| BF-BU (58-73) | Technical fields | |
| BV (74+) | (empty) | |
| BW-BZ (77) | (empty) | |
| CA (79+) | PERIOD BLOCK starts | Monthly M2007 |
| ... | ... | ... |

**Period Block mapping (data values):**

| Period Code | Excel Col (0-indexed from CA) | Index |
|------------|---------------------------|-------|
| M2007 | 79 | 1 |
| M2008 | 80 | 2 |
| ... | ... | ... |
| M2501 | 133 | 55 |
| M2502 | 134 | 56 |
| M2503 | 135 | 57 |
| ... | ... | ... |
| M2512 | 144 | 66 |
| ... | ... | ... |
| M3012 | 204 | 126 |
| Q2001 | 205 | 1 (quarterly) |
| ... | ... | ... |
| H2001 | 249 | 1 (half-year) |
| ... | ... | ... |
| Y20 | 271 | 1 (yearly) |
| ... | ... | ... |
| Y30 | 281 | 11 (yearly) |

### 6.2 Period Mapping Logic

```python
PERIOD_TO_COL = {}  # Map "M2501" -> column index in template

# Monthly: M2007=col79, M2008=col80, ..., M3012=col204
base_month_col = 79  # Column for M2007 (row 6 in template)
# M2007 = Jul 2020, counting from there
month_start = (2020, 7)  # Year, Month
for i in range(126):  # 126 months (Jul 2020 - Dec 2030)
    y = month_start[0] + (month_start[1] + i - 1) // 12
    m = (month_start[1] + i - 1) % 12 + 1
    code = f"M{y%100:02d}{m:02d}"
    PERIOD_TO_COL[code] = base_month_col + i

# E.g. M2501 = Jan 2025 = month index 54 -> col 79+54 = col 133
```

### 6.3 Aggregation Strategy

**Quan trong:** Moi dong raw co the cung period, cung filter block -> can **group by** va **sum** values.

```python
def aggregate_rows(mapped_rows: list[dict]) -> list[dict]:
    """
    Group by: tat ca filter_block fields + kr_block fields
    Sum: value (USD)

    Muc dich: 1 dong output = 1 to hop duy nhat cua
    (KR codes + Filter fields), voi values ghi theo period columns
    """
    groups = {}
    for row in mapped_rows:
        # Key = tuple of all non-value fields
        key = _make_group_key(row)
        if key not in groups:
            groups[key] = {
                'meta': row,  # Keep first row's metadata
                'values': {}  # period -> sum of values
            }
        period = row['period']
        if period in groups[key]['values']:
            groups[key]['values'][period] += row['value']
        else:
            groups[key]['values'][period] = row['value']

    return list(groups.values())
```

### 6.4 Excel Writer

```python
class APRGenerator:
    """Generate APR output file tu PPR_Template"""

    def __init__(self, template_path: str):
        self.template_path = template_path

    def generate(self, aggregated_data: list[dict], output_path: str):
        # 1. Copy template
        wb = openpyxl.load_workbook(self.template_path)
        ws = wb['Template']

        # 2. Header rows 1-7 da co san trong template -> GIU NGUYEN

        # 3. Ghi data tu row 8 tro di
        data_start_row = 8

        for idx, group in enumerate(aggregated_data):
            row_num = data_start_row + idx
            meta = group['meta']
            values = group['values']

            # Ghi IO Block
            ws.cell(row=row_num, column=1, value=meta['io_block']['IO'])

            # Ghi Z Block (cols 2-8)
            ws.cell(row=row_num, column=2, value=meta['z_block']['CAT'])
            ws.cell(row=row_num, column=3, value=meta['z_block']['PCK'])
            ws.cell(row=row_num, column=4, value=meta['z_block']['SCN'])
            ws.cell(row=row_num, column=5, value=meta['z_block']['SRC'])
            ws.cell(row=row_num, column=6, value=meta['z_block']['FF'])
            ws.cell(row=row_num, column=7, value=meta['z_block']['RUN'])
            ws.cell(row=row_num, column=8, value=meta['z_block']['ALT'])

            # Ghi KR Block (cols 9-18)
            ws.cell(row=row_num, column=9, value=meta['kr_block']['KRType'])
            for kr_idx in range(1, 9):
                ws.cell(row=row_num, column=9+kr_idx,
                        value=meta['kr_block'][f'KR{kr_idx}'])
            ws.cell(row=row_num, column=18, value=meta['kr_block']['KRName'])

            # Ghi Filter Block (cols 19-53)
            fb = meta['filter_block']
            filter_cols = [
                ('CDT1', 19), ('CDT2', 20), ('CDT3', 21), ('CDT4', 22),
                ('PT1', 23), ('PT2', 24), ('DU', 25),
                ('PT1_prev', 26), ('PT2_prev', 27), ('DU_prev', 28),
                ('OwnType', 29), ('AIType', 30),
                ('CTY1', 31), ('CTY2', 32), ('OSType', 33),
                ('FU1', 34), ('FU2', 35), ('CH', 36),
                ('EGT1', 37), ('EGT2', 38), ('EGT3', 39),
                ('EGT4', 40), ('EGT5', 41),
                ('HR1', 42), ('HR2', 43), ('HR3', 44),
                ('SEC', 45), ('PX', 46), ('PPC', 47), ('NP', 48),
                # col 49 empty
                ('LE1', 50), ('LE2', 51),
                ('UNIT', 52), ('TD_BU', 53),
            ]
            for field, col in filter_cols:
                ws.cell(row=row_num, column=col, value=fb.get(field, ''))

            # Ghi Technical Block (cols 56-57)
            ws.cell(row=row_num, column=56,
                    value=meta['technical_block']['KRCodeFull'])
            ws.cell(row=row_num, column=57,
                    value=meta['technical_block']['FilterFull'])

            # Ghi Period values (cols 79+)
            for period_code, amount in values.items():
                col_idx = PERIOD_TO_COL.get(period_code)
                if col_idx:
                    ws.cell(row=row_num, column=col_idx, value=amount)

        # 4. Save
        wb.save(output_path)
```

---

## 6B. CHI TIET 12 OUTPUT SHEETS — SPILL + SUMIFS (tu Build_APR_Files.xlsx)

### 6B.0 Column Structure chung (Row 7 Header Mapping)

| Block | Cols | R7 Headers | R3 Fields | Vai tro |
|-------|------|-----------|-----------|---------|
| IO BLOCK | A | (trong) | — | Flag I/O |
| Z BLOCK | B–H (7) | ZBlock1_Category...ZBlock2_ALT | CAT,PCK,SCN,SRC,FF,RUN,ALT | Metadata |
| KR Type | I (1) | FNF_FNF | FNF | KRF/KRN. **Spill anchor** |
| KR Code | J–Q (8) | KR Item Code KR1...KR8 | KR1–KR8 | 8 cap ma KR |
| KR Name | R (1) | KR_Item_Name | — | Ten KR |
| FILTER BLOCK | S–BA (35) | CDT_CDT1...TD-BU | CDT1-4,PT,OwnType,EGT,HR,LE... | Filter dimensions |
| TECHNICAL | BB–BE (4) | (trong) | HMT,BNR,KRCodeFull,FilterFull | BD=KRCodeFull, BE=FilterFull |
| (Gap) | BF–BZ (21) | (trong) | — | Vung dem trong |
| PERIOD BLOCK | CA–JU (203) | TIME_X-BLOCK_M2007...Y30 | M2007–M3012,Q,H,Y | SUMIFS values |
| Composite | JV–JY (0-3) | (khong co R7) | Composite codes | Chi 1 so sheets |

**Header co dinh: Row 1–7 (giu nguyen tu PPR_Template.xlsx). Data tu Row 8 (hoac Row 9 cho HR-PLA).**

### 6B.1 BANG TONG HOP 12 SHEETS

```
+-----+-----------------+------+-----------+--------+---------------------------------------------------+---------+-----------+
|  #  | Sheet Name      | Type | RAW Src   | Spill  | SUMIFS Formula                                    | Criteria| Composite |
+-----+-----------------+------+-----------+--------+---------------------------------------------------+---------+-----------+
|  1  | GI-PLA          | PLA  | GI        | I8     | SUMIFS(GI!$KJ, GI!$BE=$BE8, GI!$KK=EC$5)         |    2    | —         |
|  2  | GI-CFA          | CFA  | PM_Unpivot| I8     | SUMIFS(PM!$CH, $BD=$BD8, $BE=$BE8, $CI=EC$5)      |    3    | —         |
|  3  | OMC-PLA         | PLA  | OMC       | I8     | SUMIFS(OMC!$KK, OMC!$BE=$BE8, OMC!$KL=EC$5)       |    2    | JV        |
|  4  | OMC-CFA         | CFA  | OMC       | I8     | SUMIFS(OMC!$KK, OMC!$BE=$BE8, OMC!$KM=EC$5)       |    2    | —         |
|  5  | TESE-PLA        | PLA  | TESE      | I8     | SUMIFS(TESE!$KA, TESE!$BE=$BE8, TESE!$KB=EC$5)    |    2    | —         |
|  6  | PPS-PLA         | PLA  | PPS       | I8     | SUMIFS(PPS!$KF, PPS!$BE=$BE8, PPS!$KH=EC$5)       |    2    | —         |
|  7  | NHR-PLA         | PLA  | PE-Split  | I8     | ⚠️ 2 VUNG (xem chi tiet)                          |   4+4   | JV, JW    |
|  8  | NHR-CFA         | CFA  | PM_Unpivot| I8     | SUMIFS(PM!$CH, $BD=$BD8,$BE=$BE8,$CI=EC$5,$CD=App) |    4    | —         |
|  9  | HR4110-PLA      | HR   | APR-SEC   | I9 ⚠️  | SUMIFS(APR3320!EC, $JV=$BE9)                       |    1    | JW, JX    |
| 10  | HR4120-PLA      | HR   | APR-SEC   | I9 ⚠️  | SUMIFS(APR3320!EC, $BD=$BD9, $JV=$BE9)             |    2    | JV        |
| 11  | HR4110-CFA      | CFA  | PM_Unpivot| I8     | SUMIFS(PM!$CH, $BD=$BD8, $BE=$BE8, $CI=EC$5)       |    3    | JW,JX,JY  |
| 12  | PPR-NOEM        | NOEM | HR_Data   | A8 ⚠️  | SUMIFS(HR!$KG, $BE=$BE8, $KE=EC$4, $KF=EC$2)      |    3    | —         |
+-----+-----------------+------+-----------+--------+---------------------------------------------------+---------+-----------+
```

### 6B.2 SUMIFS — Mapping cot RAW cho tung sheet

**QUAN TRONG:** Moi sheet PLA co SUMIFS cot khac nhau vi raw data nam o cac cot khac nhau trong file RAW.xlsm:

| Sheet | Sum Col (Value) | Row Key Col | Period Col | Period Header Row |
|-------|----------------|-------------|-----------|-------------------|
| **GI-PLA** | GI!**$KJ** (VND_ex) | GI!**$BE** (FilterFull) | GI!**$KK** (Period) | **R5** (=EC$5) |
| **GI-CFA** | PM_Unpivot!**$CH** | **$BD** (KRCodeFull) + **$BE** (FilterFull) | **$CI** (Period) | **R5** |
| **OMC-PLA** | OMC!**$KK** | OMC!**$BE** | OMC!**$KL** | **R5** |
| **OMC-CFA** | OMC!**$KK** | OMC!**$BE** | OMC!**$KM** (Period CFA!) | **R5** |
| **TESE-PLA** | TESE!**$KA** | TESE!**$BE** | TESE!**$KB** | **R5** |
| **PPS-PLA** | PPS!**$KF** | PPS!**$BE** | PPS!**$KH** | **R5** |
| **NHR-PLA zone1** | PE-Split!**$CH** | **$BD**+**$BE** | **$CI**(R2)+**$CJ**(R4) | **R2+R4** |
| **NHR-PLA zone2** | PE-Split!**$CG** | **$BD**+**$BE** | **$CK**(R5)+$CA="Approve" | **R5** |
| **NHR-CFA** | PM_Unpivot!**$CH** | **$BD**+**$BE** | **$CI**(R5)+$CD="Approve" | **R5** |
| **HR4110-PLA** | APR3320!**EC:EC** | **$JV**=$BE9 | (period in EC col) | — |
| **HR4120-PLA** | APR3320!**EC:EC** | **$BD**+**$JV**=$BE9 | (period in EC col) | — |
| **HR4110-CFA** | PM_Unpivot!**$CH** | **$BD**+**$BE** | **$CI**(R5) | **R5** |
| **PPR-NOEM** | HR_Data!**$KG** | **$BE** | **$KE**(R4)+**$KF**(R2) | **R4+R2** ⚠️ |

**Ghi chu cac KHAC BIET quan trong:**
- GI-PLA: sum col = **$KJ** (VND_ex), period col = **$KK**
- OMC-PLA: sum col = **$KK**, period col = **$KL** (khac GI!)
- OMC-CFA: dung **$KM** (Period CFA) thay vi $KL
- TESE-PLA: sum col = **$KA**, period col = **$KB**
- PPS-PLA: sum col = **$KF**, period col = **$KH**
- NHR-PLA: **2 VUNG SUMIFS** voi 2 sum cols + 2 period cols KHAC NHAU
- PPR-NOEM: Period match dung **R4+R2** (khong phai R5!)
- HR-PLA: Spill tai **Row 9** (khong phai Row 8!)

### 6B.3 Chi tiet SPILL formulas

#### PLA sheets (GI, OMC, TESE, PPS):
```
I8 = IF(UNIQUE(SheetName!$I$5:$BE$9987)=0, "", UNIQUE(...))
```
Lay UNIQUE cua toan bo rows tu col I->BE cua RAW sheet. Spill xuong dong 8, 9, 10...

#### CFA sheets (GI-CFA, NHR-CFA, HR-CFA):
```
I8 = IF(UNIQUE(FILTER(PM_Unpivot!I:BE, J="GI" * CD="Approve"))=0, "", ...)
```
FILTER truoc (theo Category + Approve status) roi UNIQUE. Source = PM_Unpivot.

#### NHR-PLA:
```
I8 = LET(x, FILTER(PE-Split!I:BE, J<>"GI" * N<>"OMC" * AP<>"HRC"),
         IF(COUNTA(x)=0, "", UNIQUE(x)))
```
FILTER loai tru GI, OMC, HRC tu PE-Split, roi UNIQUE.

#### HR-PLA (APR4110, APR4120):
```
I9 = LET(rng, '[APR-SEC - HQ.xlsm]APR3310-PLA'!I8:BC50000, v, 14,
         u, UNIQUE(IF(CHOOSECOLS(...)="","",CHOOSECOLS(...))),
         HSTACK(...))
```
⚠️ **DAC BIET:**
- Source = APR-SEC-HQ.xlsm (file ngoai, KHONG PHAI RAW.xlsm!)
- Spill tai **I9** (Row 9, khong phai Row 8!)
- Dung LET + UNIQUE + CHOOSECOLS + HSTACK (phuc tap nhat)
- APR4110: Spill tu APR3310-PLA, SUMIFS tu APR3320-PLA (2 source khac nhau!)
- APR4120: Spill + SUMIFS cung tu APR3320-PLA

#### PPR-NOEM:
```
A8 = IF(UNIQUE(FILTER(HR_Data!$A$9:$BA$50000, $S$9:$S$50000<>""))=0, "", ...)
```
⚠️ **DAC BIET:** Spill tai **A8** (khong phai I8!) — bao gom ca Z BLOCK.
BE8 co formula rieng: `=TEXTJOIN("-",TRUE,S8:BD8)` (khong phai spill result).

### 6B.4 Composite Code Columns (JV-JY)

Chi mot so sheets co them cot composite code:

| Sheet | Col | Formula | Header |
|-------|-----|---------|--------|
| OMC-PLA | JV | TEXTJOIN("-",TRUE,I8:Q8,AP8) | Composite PLA3-toKRF |
| NHR-PLA | JV | TEXTJOIN("-",TRUE,AP8:AY8) | Composte PLA1 |
| NHR-PLA | JW | TEXTJOIN("-",TRUE,I8:Q8,AY8) | Composte PLA2 |
| HR4110-PLA | JW | TEXTJOIN("-",TRUE,AP9:AR9,AY9) | PLA1-ToLE |
| HR4110-PLA | JX | TEXTJOIN("-",TRUE,S9,AP9:AR9,AY9) | PLA2-ToLE |
| HR4120-PLA | JV | TEXTJOIN("-",TRUE,AP9:AR9) | Composite code PLA3 |
| HR4110-CFA | JW | TEXTJOIN("-",TRUE,AP8:AR8,AY8) | CFA1-ToLE |
| HR4110-CFA | JX | TEXTJOIN("-",TRUE,S8,AP8:AR8,AY8) | CFA2-ToLE |
| HR4110-CFA | JY | TEXTJOIN("-",TRUE,AP8:AR8) | PLA3-ToKRF |

### 6B.5 TECHNICAL BLOCK (BD-BE) chi tiet

| Sheet loai | BD8 (KRCodeFull) | BE8 (FilterFull) |
|-----------|-----------------|-----------------|
| 10 sheets binh thuong | Spill result tu I8 | Spill result tu I8 |
| PPR-NOEM | (trong) | **=TEXTJOIN("-",TRUE,S8:BD8)** (formula rieng) |
| 2 HR-PLA | **=TEXTJOIN("-",TRUE,I9:M9)** | **=TEXTJOIN("-",TRUE,S9:T9,AK9:AR9)** |

BB8 (HMT) + BC8 (BNR) = luon **trong** o tat ca sheets.

### 6B.6 DATA FLOW tong quan

```
                    RAW.xlsm
                 (7 source sheets)
    ┌──────────┬──────────┬──────────┬──────────┬──────────┬──────────┬──────────┐
    │    GI    │   OMC    │   TESE   │   PPS    │ PM_Unpivot│ PE-Split │ HR_Data  │
    │ (toPL2)  │ (toPL2)  │ (toPL3)  │ (toPL4)  │          │          │          │
    └────┬─────┴────┬─────┴────┬─────┴────┬─────┴────┬─────┴────┬─────┴────┬─────┘
         │          │          │          │          │          │          │
         ▼          ▼          ▼          ▼          ▼          ▼          ▼
    ┌─────────┐┌─────────┐┌─────────┐┌─────────┐┌─────────┐┌─────────┐┌─────────┐
    │ GI-PLA  ││OMC-PLA  ││TESE-PLA ││ PPS-PLA ││ GI-CFA  ││ NHR-PLA ││PPR-NOEM │
    │         ││OMC-CFA  ││         ││         ││ NHR-CFA ││         ││         │
    │         ││         ││         ││         ││HR41-CFA ││         ││         │
    └─────────┘└─────────┘└─────────┘└─────────┘└─────────┘└─────────┘└─────────┘

                    APR-SEC - HQ.xlsm
                   (2 source sheets)
    ┌────────────────────┬────────────────────┐
    │   APR3310-PLA      │   APR3320-PLA      │
    └────────┬───────────┴────────┬───────────┘
             │                    │
             ▼                    ▼
    ┌──────────────┐    ┌──────────────┐
    │ HR4110-PLA   │    │ HR4120-PLA   │
    │ (spill:3310) │    │ (spill+sum:  │
    │ (sum: 3320)  │    │  3320)       │
    └──────────────┘    └──────────────┘
```

### 6B.7 Implement trong Web App

Trong web app, KHONG dung Excel formulas (SUMIFS/UNIQUE/SPILL). Thay vao do:

```python
# Buoc 1: SPILL = pandas groupby unique combinations
unique_rows = df.drop_duplicates(subset=cols_I_to_BA)

# Buoc 2: TECHNICAL = Python string join
kr_code_full = "-".join([kr for kr in kr_cols if kr])
filter_full = "-".join([f for f in filter_cols if f])

# Buoc 3: SUMIFS = pandas groupby + sum
# VD: GI-PLA
result = raw_gi.groupby(['FilterFull', 'Period'])['VND_ex'].sum()

# Buoc 4: COMPOSITE = Python string join (chi 1 so sheets)
composite = "-".join([hr1, hr2, hr3, le2])
```

**OUTPUT_SHEET_CONFIGS** (tuong tu SHEET_CONFIGS cho input):

```python
OUTPUT_SHEETS = {
    "GI-PLA": {
        "source_sheet": "GI",
        "spill_mode": "unique",          # IF+UNIQUE
        "spill_range": "I:BE",
        "spill_start_row": 8,
        "sumifs_value_col": "KJ",        # Sum column in RAW
        "sumifs_row_key_col": "BE",      # FilterFull match
        "sumifs_period_col": "KK",       # Period column in RAW
        "sumifs_period_header_row": 5,   # R5
        "sumifs_criteria_count": 2,
        "period_start_col": "EC",        # M2501 starts here
        "composite_cols": None,
    },
    "GI-CFA": {
        "source_sheet": "PM_Unpivot",
        "spill_mode": "filter_unique",   # FILTER+UNIQUE
        "spill_filter": {"J": "GI", "CD": "Approve"},
        "spill_start_row": 8,
        "sumifs_value_col": "CH",
        "sumifs_row_key_cols": ["BD", "BE"],  # 2 row keys
        "sumifs_period_col": "CI",
        "sumifs_period_header_row": 5,
        "sumifs_criteria_count": 3,
        "period_start_col": "EC",
        "composite_cols": None,
    },
    "OMC-PLA": {
        "source_sheet": "OMC",
        "spill_mode": "unique",
        "sumifs_value_col": "KK",         # KHAC GI: $KK thay $KJ
        "sumifs_row_key_col": "BE",
        "sumifs_period_col": "KL",         # KHAC GI: $KL thay $KK
        "sumifs_period_header_row": 5,
        "sumifs_criteria_count": 2,
        "composite_cols": {"JV": "TEXTJOIN(I:Q, AP)"},
    },
    "OMC-CFA": {
        "source_sheet": "OMC",
        "spill_mode": "unique",
        "sumifs_value_col": "KK",
        "sumifs_row_key_col": "BE",
        "sumifs_period_col": "KM",         # KHAC PLA: $KM (Period CFA) thay $KL
        "sumifs_period_header_row": 5,
        "sumifs_criteria_count": 2,
    },
    "TESE-PLA": {
        "source_sheet": "TESE",
        "sumifs_value_col": "KA",          # KHAC: $KA
        "sumifs_row_key_col": "BE",
        "sumifs_period_col": "KB",          # KHAC: $KB
    },
    "PPS-PLA": {
        "source_sheet": "PPS",
        "sumifs_value_col": "KF",          # KHAC: $KF
        "sumifs_row_key_col": "BE",
        "sumifs_period_col": "KH",          # KHAC: $KH
    },
    "NHR-PLA": {
        "source_sheet": "PE-Split",
        "spill_mode": "filter_unique",
        "spill_filter_exclude": {"J": "GI", "N": "OMC", "AP": "HRC"},
        "sumifs_zones": [
            # Zone 1: CA8->EB8
            {"value_col": "CH", "row_keys": ["BD","BE"], "period_cols": ["CI","CJ"],
             "period_header_rows": [2, 4], "col_range": "CA:EB"},
            # Zone 2: EC8->JU
            {"value_col": "CG", "row_keys": ["BD","BE"], "period_col": "CK",
             "extra_criteria": {"CA": "Approve"}, "col_range": "EC:JU"},
        ],
        "composite_cols": {
            "JV": "TEXTJOIN(AP:AY)",   # Composte PLA1
            "JW": "TEXTJOIN(I:Q, AY)", # Composte PLA2
        },
    },
    "NHR-CFA": {
        "source_sheet": "PM_Unpivot",
        "spill_filter_exclude": {"J": "GI", "AP": "HRC", "N": "OMC"},
        "sumifs_value_col": "CH",
        "sumifs_row_key_cols": ["BD", "BE"],
        "sumifs_period_col": "CI",
        "sumifs_extra_criteria": {"CD": "Approve"},
        "sumifs_criteria_count": 4,
    },
    "HR4110-PLA": {
        "source_file": "APR-SEC-HQ.xlsm",   # FILE NGOAI!
        "spill_source_sheet": "APR3310-PLA",
        "sumifs_source_sheet": "APR3320-PLA",  # KHAC spill source!
        "spill_start_row": 9,                   # ROW 9!
        "spill_mode": "let_unique_choosecols",
        "sumifs_value_col": "EC",
        "sumifs_row_key_col": "JV",             # Match $JV=$BE9
        "sumifs_criteria_count": 1,
        "technical_bd": "TEXTJOIN(I9:M9)",      # Formula rieng
        "technical_be": "TEXTJOIN(S9:T9,AK9:AR9)",
        "composite_cols": {
            "JW": "TEXTJOIN(AP:AR,AY)",  # PLA1-ToLE
            "JX": "TEXTJOIN(S,AP:AR,AY)", # PLA2-ToLE
        },
    },
    "HR4120-PLA": {
        "source_file": "APR-SEC-HQ.xlsm",
        "spill_source_sheet": "APR3320-PLA",    # Cung 1 source
        "sumifs_source_sheet": "APR3320-PLA",
        "spill_start_row": 9,
        "sumifs_value_col": "EC",
        "sumifs_row_key_cols": ["BD", "JV"],     # 2 criteria
        "sumifs_criteria_count": 2,
        "technical_bd": "TEXTJOIN(I9:Q9)",
        "technical_be": "TEXTJOIN(S9:T9,AK9:AR9)",
        "composite_cols": {"JV": "TEXTJOIN(AP:AR)"},
    },
    "HR4110-CFA": {
        "source_sheet": "PM_Unpivot",
        "spill_filter": {"AP": "HRC", "CD": "Approve"},
        "sumifs_value_col": "CH",
        "sumifs_row_key_cols": ["BD", "BE"],
        "sumifs_period_col": "CI",
        "sumifs_criteria_count": 3,
        "composite_cols": {
            "JW": "TEXTJOIN(AP:AR,AY)",  # CFA1-ToLE
            "JX": "TEXTJOIN(S,AP:AR,AY)", # CFA2-ToLE
            "JY": "TEXTJOIN(AP:AR)",       # PLA3-ToKRF
        },
    },
    "PPR-NOEM": {
        "source_sheet": "HR_Data",
        "spill_mode": "filter_unique",
        "spill_filter": {"S": "<>"},          # S khong trong
        "spill_start_col": "A",               # SPILL TU A8 (khong phai I8!)
        "spill_start_row": 8,
        "sumifs_value_col": "KG",
        "sumifs_row_key_col": "BE",
        "sumifs_period_cols": ["KE", "KF"],    # 2 period cols!
        "sumifs_period_header_rows": [4, 2],   # R4 + R2 (khong phai R5!)
        "sumifs_criteria_count": 3,
        "technical_be": "TEXTJOIN(S8:BD8)",    # Formula rieng
    },
}
```

---

## 7. API ENDPOINTS

### 7.1 Upload & Process

```
POST /api/upload
  - Multipart form: file (raw Excel)
  - Body: sheet_type = "GI" | "OMC" | "TESE" | "PPS" | "PM_Unpivot"
  - Response: { job_id, status, message }

GET /api/status/{job_id}
  - Response: { status: "processing"|"completed"|"error", progress: 0-100 }

GET /api/download/{job_id}
  - Response: APR output file (xlsx)

POST /api/process-batch
  - Multipart form: files[] (nhieu file raw)
  - Body: sheet_types[] (tuong ung voi moi file)
  - Response: { job_id, files_count }

GET /api/config/status
  - Response: { config_loaded: true, lookup_counts: {...} }

POST /api/config/reload
  - Reload config files
```

### 7.2 Processing Flow

```
1. User upload raw file(s) + chon sheet type
2. Backend parse raw data (Parser)
3. Backend apply mapping logic (Mapper)
4. Backend aggregate rows (group by filter+KR, sum values)
5. Backend generate APR output (Generator)
6. User download output file(s)
```

---

## 8. FRONTEND DESIGN

### 8.1 Main Screen Layout

```
+----------------------------------------------------------+
|  RAW to APR Converter                              v1.0  |
+----------------------------------------------------------+
|                                                          |
|  +-- Step 1: Upload Raw Files -----------------------+  |
|  |                                                    |  |
|  |  [Drop files here or click to browse]              |  |
|  |                                                    |  |
|  |  +--------+--------+--------+--------+--------+   |  |
|  |  |  GI    |  OMC   | TESE   |  PPS   | PM_Unp |   |  |
|  |  | raw.xlsx| raw.xlsx| raw   | raw    | raw    |   |  |
|  |  +--------+--------+--------+--------+--------+   |  |
|  +----------------------------------------------------+  |
|                                                          |
|  +-- Step 2: Config Status ---------------------------+  |
|  |  Config PD510: Loaded (1876 rows)                  |  |
|  |  Config PD530: Loaded (134 rows)                   |  |
|  |  Lookup CDT1: 66 entries                           |  |
|  |  Lookup PT1: 283 entries                           |  |
|  |  Lookup OwnType: 123 entries                       |  |
|  |  Lookup EGT: 500 entries                           |  |
|  +----------------------------------------------------+  |
|                                                          |
|  +-- Step 3: Process ---------------------------------+  |
|  |  [ Process All ]  [ Process Selected ]              |  |
|  |                                                    |  |
|  |  GI:  ████████████████████ 100% - 7960 rows        |  |
|  |  OMC: ████████████░░░░░░░░  60% - 5102/8503 rows   |  |
|  |  TESE: ░░░░░░░░░░░░░░░░░░░  Pending                |  |
|  +----------------------------------------------------+  |
|                                                          |
|  +-- Step 4: Download --------------------------------+  |
|  |  [ Download APR_GI.xlsx ]                          |  |
|  |  [ Download APR_OMC.xlsx ]                         |  |
|  |  [ Download All as ZIP ]                           |  |
|  +----------------------------------------------------+  |
+----------------------------------------------------------+
```

### 8.2 Preview/Validation Panel

```
+-- Preview: APR_GI.xlsx (first 20 rows) ------------------+
|  KRType | KR1 | KR2 | CDT1 | CDT2 | CDT4   | PT1 | ... |
|---------|-----|-----|------|------|--------|-----|-----|
|  KRF    | GI  | GI  | TER  | TECH | HoangNC| TO  | ... |
|  KRF    | GI  | GI  | VIS  | MAR  | LinhHV | OF  | ... |
+-----------------------------------------------------------+
|  Total rows: 1,234 | Periods: M2501-M2503 | Errors: 0    |
+-----------------------------------------------------------+
```

---

## 9. DATA FLOW CHI TIET TUNG SHEET

### 9.1 GI Data Flow

```
RAW_GI_ADW.xlsx (7960 rows x 14 cols)
    │
    ├── pnl ──────────────────────→ CDT1 = XLOOKUP(pnl, PD510.D64→B64) || "HQ1"
    │
    ├── marketer ──→ CDT4 = IF(marketer=0|null, "", marketer)
    │                  ├──────────→ CDT2 = XLOOKUP(CDT4, PD510.E1229→C1229) || ""
    │                  ├──────────→ CDT3 = XLOOKUP(CDT4, H1310.Mid.D→AN) || ""
    │                  └──────────→ EGT1-5 = XLOOKUP(CDT4, PD510.E1228→F:J) || ""
    │
    ├── product_id ──→ PT2 = IF(product_id=0|null, "", product_id)
    │                    └────────→ PT1 = XLOOKUP(PT2, PD510.G270→F270) || "OT"
    │
    ├── partner ─────────────────→ OwnType = IF(blank,"IH", XLOOKUP(partner, PD510.D746→B746) || "PN")
    │
    ├── USD ─────────────────────→ Value (ghi vao Period column)
    │
    └── Period ──────────────────→ Xac dinh column trong Period Block

    KR Block co dinh: KRF-GI-GI-GI
    HR1: (trong)
    LE1, LE2: (trong)
```

### 9.2 OMC Data Flow
**100% giong GI**, chi khac:
- KR Block: KRF-BAC-OPX-CAC-MAC-OMC
- Raw data them 2 cot: Original, Period CFA

### 9.3 TESE Data Flow

```
TESE_raw (N rows x 5 cols)
    │
    ├── Categories ──────────────→ CDT1 = XLOOKUP(Categories, PD510.D64→B64) || "HQ1"
    │
    ├── Amount (USD) ────────────→ Value
    │
    └── Period ──────────────────→ Period column

    KR Block: tu Categories resolve qua PD530 (API/SERV/LIC/OTH)
    HR1: "NHRC" (hardcode)
    Tat ca filter fields khac: (trong)
```

### 9.4 PPS Data Flow

```
PPS_raw (N rows x 11 cols)
    │
    ├── Nganh hang (col 6) ─────→ CDT1 = XLOOKUP(Nganh hang, PD510.D64→B64) || "HQ1"
    │                              *** KHAC GI: key la Nganh hang, khong phai pnl ***
    │
    ├── MKTer (col 2) ──→ CDT4 = IF(MKTer=0|null, "", MKTer)
    │                       ├───→ CDT2 = XLOOKUP(CDT4, PD510.E1229→C1229)
    │                       ├───→ CDT3 = ""
    │                       └───→ EGT: KHONG lookup
    │
    ├── Ma san pham (col 3) ──→ PT2 = IF(Ma SP=0|null, "", Ma SP)
    │                             └──→ PT1 = XLOOKUP(PT2, PD510.G270→F270) || "OT"
    │
    ├── Doi tac (col 4) ────────→ OwnType = IF(blank,"IH", XLOOKUP || "PN")
    │
    ├── So thanh toan (USD) ────→ Value
    │
    └── Period ─────────────────→ Period column

    KR Block: KRF-BAC-OPX-COS-OPS-PPS
    HR1: "NHRC" (hardcode)
```

### 9.5 PM_Unpivot Data Flow

```
PM_Unpivot_raw (N rows x 25 cols)
    │
    ├── CB: Chu du toan (CDT1) ─→ CDT1 = XLOOKUP(LEFT(CB,"|"), PD510.D64→B64)
    │                              *** HOAN TOAN KHAC: truong rieng, format "CODE | Name" ***
    │
    ├── CC: Chu du toan * ──────→ CDT2 = XLOOKUP(LEFT(CC,"|"), PD510.D136→B136)
    │                              *** KHAC: dung bang lookup D136:D179, khong phai E1229 ***
    │
    ├── BL: Phap nhan tt ───────→ LE2 = XLOOKUP(BL, PD510.F239→B239)
    │                              └──→ LE1 = XLOOKUP(LE2, PD510.B239→D239)
    │                              *** THEM MOI: chi PM_Unpivot co LE Block ***
    │
    ├── CA: Budget Code ────────→ HR1 = XLOOKUP(CA, PD530.BB→AQ)
    │                              └──→ KR Block (resolve tu PD530)
    │                              *** KHAC: HR1 co lookup that, khong hardcode ***
    │
    ├── BO: Transaction Amount ─→ Value
    │
    └── CI: Period ─────────────→ Period column

    CDT3, CDT4: (trong)
    PT1, PT2, OwnType, EGT: (trong)
```

---

### 9.6 PE_Split Data Flow (Source cho NHR-PLA)

```
PE_Split.xlsx (7,696 rows x 32 cols)
    │
    ├── "Chu du toan (CDT1)" [col 6] ──→ CDT1 = split("|")[0] → XLOOKUP(PD510.D64→B64)
    │                                     VD: "CVL | VisionLab" → "CVL" → lookup
    │
    ├── "Chu du toan *" [col 7] ────────→ CDT2 = split("|")[0] → XLOOKUP(PD510.D136→B136)
    │                                     VD: "TVD | App Dev" → "TVD" → lookup bang PM
    │
    ├── "Budget Code (HDCode)" [col 8] ─→ HR1 = lookup PD530
    │                                     KR Block = resolve tu PD530
    │                                     VD: "COM | COM Total" → HR1, KR codes
    │
    ├── "Chi phi phan bo" [col 27] ─────→ Value (DA PHAN BO theo thang)
    │
    ├── "Status_Final" [col 21] ────────→ Filter: chi lay "Approve"
    │
    └── "Period" [col 31] ──────────────→ Period column (M2501)

    NHR-PLA: FILTER loai tru J<>"GI", N<>"OMC", AP<>"HRC" truoc khi UNIQUE
    KR Block: Dynamic tu Budget Code qua PD530
    LE1, LE2: (trong — PE_Split KHONG co cot Phap nhan thanh toan nhu PM_Unpivot)
```

### 9.7 HR_Data Data Flow (Source cho PPR-NOEM)

```
HR_Data.xlsx (13,958 rows x 12 cols)
    │
    ├── "CDT" [col 3] ─────────────────→ Parse " I " separator → CDT1, CDT2, CDT3...
    │                                     VD: "SHQ1_HQ1 I TTE_Tech I I TTES_QA"
    │                                     → CDT1=SHQ1, CDT2=TTE, CDT3=..., CDT4=TTES
    │
    ├── "EmpTrack 2" [col 4] ──────────→ EGT/Track dimensions
    │                                     VD: "TE_Technology I QA_Tester"
    │
    ├── "EmpGrade" [col 5] ────────────→ Grade dimension (LX, TX...)
    │
    ├── "Count" [col 10] ──────────────→ Value (headcount 0/1)
    │
    └── "Period" [col 11] ─────────────→ Period (M2501)

    PPR-NOEM: Spill tu A8 (KHONG PHAI I8!)
    SUMIFS: $KG (Count), match $BE + $KE(R4) + $KF(R2)
    Du lieu NHAN SU, KHONG PHAI tai chinh
```

### 9.8 APR-SEC-HQ.xlsm Data Flow (Source cho 2 HR-PLA)

```
APR-SEC-HQ.xlsm
    │
    │  SalaryRaw (46,695 rows) + HeaderMap (101 rows)
    │  Column12 → (2024, Gross Salary, Month 1)
    │      │
    │      ▼ Pivot + Unstack
    │  APR3110-PLA (12,745 rows)
    │      │
    │      ▼ XLOOKUP tu RAW.xlsm (KR Type, CDT1) + TEXTJOIN (BD, BE, Period)
    │  APR3120-PLA (22,769 rows) ★ HUB ★
    │  col 294=Amount | col 298=Period | col 56=BD(KRCodeFull) | col 57=BE(FilterFull)
    │      │
    │      ├─── SUMIFS 2cr ($BE+$KL) ──→ APR3310-PLA (1,442 rows) = SUMMARY
    │      │                              Col 282 = Composite APR4110-HR-PLA
    │      │
    │      └─── SUMIFS 3cr ($BD+$BE+$KL) → APR3320-PLA (1,442 rows) = DETAIL
    │                                       Col 282 = Composite APR4120-HR-PLA
    │
    ▼ Output sang APR-ALL.xlsx:
    │
    ├── APR4110-HR-PLA: Spill I9 tu APR3310-PLA
    │                    SUMIFS EC9 tu APR3320-PLA (1 criteria: $JV=$BE9)
    │                    *** 2 SOURCE KHAC NHAU! ***
    │
    └── APR4120-HR-PLA: Spill I9 tu APR3320-PLA
                         SUMIFS EC9 tu APR3320-PLA (2 criteria: $BD+$JV=$BE9)
                         *** CUNG 1 SOURCE ***
```

---

## 10. VALIDATION & ERROR HANDLING

### 10.1 Input Validation

| Check | Mo ta | Action |
|-------|-------|--------|
| Column check | Verify required columns exist | Error + list missing cols |
| Period format | Must match pattern M\d{4} | Warning + skip row |
| Value type | USD/VND must be numeric | Warning + set 0 |
| Empty file | No data rows | Error |
| Duplicate check | Same row appears twice | Warning + deduplicate |

### 10.2 Mapping Validation

| Check | Mo ta | Action |
|-------|-------|--------|
| CDT1 not found | pnl/category not in lookup | Default "HQ1" + log warning |
| PT1 not found | product_id not in lookup | Default "OT" + log warning |
| OwnType not found | partner not in lookup | Default "PN" + log warning |
| CDT4 = 0/null | Invalid marketer | Set "" (empty) |
| Period out of range | Period not in M2007-M3012 | Error + skip row |

### 10.3 Output Validation

| Check | Mo ta |
|-------|-------|
| Row count | Output rows <= input rows (after aggregation) |
| Value sum | Total USD in output = Total USD in input |
| Period coverage | All input periods present in output |
| No empty KR | Every row must have KRType + at least KR1 |
| No empty CDT1 | Every row must have CDT1 (at least "HQ1") |

---

## 11. OUTPUT FILE NAMING

```
Format: APR_{SheetType}_{Period}_{Timestamp}.xlsx

Vi du:
  APR_GI_M2501-M2503_20250409.xlsx
  APR_OMC_M2501-M2503_20250409.xlsx
  APR_TESE_M2501_20250409.xlsx
  APR_PPS_M2501_20250409.xlsx
  APR_PM_M2503_20250409.xlsx
```

---

## 12. BANG TOM TAT KHAC BIET GIUA CAC SHEET

*Tat ca khac biet duoc goi gon trong SHEET_CONFIGS — KHONG can code rieng.*

| Feature | GI | OMC | TESE | PPS | PM_Unpivot |
|---------|----|----|------|-----|-----------|
| **File** | RAW_GI_ADW.xlsx | RAW_OMC_ADW.xlsx | TESE (toPL3).xlsx | PPS (toPL4).xlsx | RAW_PM_Unpivot.xlsx |
| **Read mode** | simple (pandas) | simple (pandas) | embedded (col 203-207) | embedded (col 211-221) | embedded (col 57-86) |
| **So dong** | 7,960 | 8,503 | 101 | 2,630 | 2,716 |
| **So cot raw** | 14 | 16 | 5 | 11 | 30 |
| --- | --- | --- | --- | --- | --- |
| **CDT1 key col** | "pnl" (B) | "pnl" (B) | "Categories" (204) | "Nganh hang" (216) | "Chu du toan CDT1" (79) |
| **CDT1 key format** | Text thuan | Text thuan | Text thuan | Text thuan | **"CODE \| Name" -> split** |
| **CDT4 source col** | "marketer" (E) | "marketer" (E) | *KHONG CO* | "MKTer" (212) | *KHONG CO* |
| **CDT2 lookup** | CDT4 -> E1229 | CDT4 -> E1229 | *KHONG CO* | CDT4 -> E1229 | CC split\| -> **D136** |
| **PT2 source col** | "product_id" (F) | "product_id" (F) | *KHONG CO* | "Ma san pham" (213) | *KHONG CO* |
| **OwnType col** | "partner" (D) | "partner" (D) | *KHONG CO* | "Doi tac" (214) | *KHONG CO* |
| **EGT** | CO (tu CDT4) | CO (tu CDT4) | KHONG | KHONG | KHONG |
| **LE Block** | KHONG | KHONG | KHONG | KHONG | **CO** (col 63) |
| **HR1** | "" (trong) | "" (trong) | "NHRC" hardcode | "NHRC" hardcode | **Lookup PD530** (col 78) |
| **KR Block** | Co dinh | Co dinh | **Dynamic** (PD530) | Co dinh | **Dynamic** (PD530) |
| **KR code** | GI-GI-GI | BAC-OPX-CAC-MAC-OMC | Tu Categories | BAC-OPX-COS-OPS-PPS | Tu Budget Code |
| --- | --- | --- | --- | --- | --- |
| **Value (USD) col** | "USD" (K, idx10) | "USD" (L, idx11) | "Amount USD" (205) | **"So thanh toan" (219)** | "Transaction Amt" (66) |
| **Value (VND) col** | "VND" (L, idx11) | "VND" (M, idx12) | "Total VND" (206) | "So TT VND" (217) | "VNDex" (85) |
| **Period col** | "Period" (N, idx13) | "Period" (O, idx14) | "Period" (207) | "Period" (221) | "Period" (86) |
| --- | --- | --- | --- | --- | --- |
| **Diem dac biet** | Baseline | +Original, +PeriodCFA, USD/VND/Period dich 1 col | Don gian nhat, chi CDT1+HR1 | VND/USD co 2 format, LUON dung col 219 | Phuc tap nhat: LE, HR1 lookup, KR dynamic, split "\|" |

---

## 13. DEPLOYMENT & CONFIGURATION

### 13.1 Environment Variables

```env
# Paths
CONFIG_FILE=./config/Config510,530_Old.xlsx
TEMPLATE_FILE=./templates/PPR_Template.xlsx
OUTPUT_DIR=./output/

# Server
HOST=0.0.0.0
PORT=8000
DEBUG=true

# Processing
MAX_FILE_SIZE_MB=50
MAX_ROWS_PER_FILE=50000
```

### 13.2 Docker Setup

```dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY . .
EXPOSE 8000
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

### 13.3 Requirements

```
fastapi>=0.104
uvicorn>=0.24
openpyxl>=3.1
pandas>=2.1
python-multipart>=0.0.6
```

---

## 14. TESTING STRATEGY

### 14.1 Unit Tests

| Module | Test Cases |
|--------|-----------|
| ConfigLoader | Load all lookup tables, verify counts |
| GIParser | Parse valid file, missing columns, empty file |
| GIMapper | CDT1 lookup, CDT4 null handling, PT1 default "OT", OwnType "IH"/"PN" |
| PPSMapper | Nganh hang -> CDT1, MKTer -> CDT4, NHRC hardcode |
| PMMapper | CB format parse, CC LEFT\| extract, LE chain, HR1 lookup |
| APRGenerator | Template preserved, data at row 8+, period column mapping |
| Aggregation | Group by, sum values, no duplicates |

### 14.2 Integration Tests

1. Upload RAW_GI_ADW.xlsx -> verify APR output structure
2. Upload RAW_OMC_ADW.xlsx -> verify KR codes differ from GI
3. Upload TESE -> verify only CDT1 + HR1=NHRC
4. Upload PPS -> verify CDT1 from Nganh hang, CDT4 from MKTer
5. Upload PM_Unpivot -> verify LE block, CDT2 from D136:D179

### 14.3 Validation Checks

- Sum(USD) in raw = Sum(USD) in APR output
- Unique combinations count matches aggregated row count
- All Period codes mapped to correct columns
- Header rows 1-7 unchanged from template

---

## 13. KIEN TRUC APR-SEC-HQ.xlsm (Source cho 2 HR-PLA sheets)

### 13.1 Tong quan Sheets trong APR-SEC-HQ.xlsm

| Nhom | Sheets | Rows | Vai tro |
|------|--------|------|---------|
| Raw Data | **SalaryRaw** | 46,695 x 13 | Bang luong tho: STT, ID, Name, Entity, CDT, EmpTrack, Grade, Attribute, Value |
| Raw Data | **HeaderMap** | 101 x 4 | Anh xa Attribute → (Year, CostType, Month). VD: Column12 → (2024, Gross Salary, 1) |
| Raw Data | **Index.** | 299 x 159 | Danh sach nhan vien (reference) |
| Processing | **APR3110-PLA** | 12,745 x 17 | Unstack SalaryRaw theo Attribute thanh cot rieng |
| Processing | **APR3120-PLA** | **22,769 x 301** | **★ HUB TRUNG TAM ★** Col 294=Amount, 298=Period, 56=BD(KRCodeFull), 57=BE(FilterFull) |
| Output | **APR3310-PLA** | 1,442 x 418 | Summary — SUMIFS 2cr ($BE+$KL). Col 282=Composite. Period M2501 tai col 133 |
| Output | **APR3320-PLA** | 1,442 x 417 | Detail — SUMIFS 3cr ($BD+$BE+$KL). Col 282=Composite. Period M2501 tai col 133 |
| Monthly | T1.24→T11.25 | ~160-324 rows | Bang luong chi tiet tung thang (45 sheets!) |
| Monthly | Com T1.24→Com T11.25 | ~8-33 rows | Commission tung thang |
| Monthly | Thuong H1.24, H2.24, H1.25 | ~128-191 rows | Thuong nua nam |
| External | RAW.xlsm | — | 'Mapping CDT-EGT5-KRF' (O→BZ:CI), 'CONFIG PD510' (D62:D118→B62:B118) |

### 13.2 Pipeline Tinh Toan HR (4 buoc)

```
┌─────────────────────────────────────────────────────────────────┐
│                     APR-SEC - HQ.xlsm                          │
│                                                                 │
│  ① SalaryRaw (46,695 dong)                                     │
│     Format: STT | EmpID | EmpName | ... | Attribute | Value    │
│     + HeaderMap (anh xa: Column12 → Year=2025, CostType, Mon=1)│
│         │                                                       │
│         ▼  Pivot / Transform                                    │
│  ② APR3110-PLA (12,745 dong)                                   │
│     Unstack theo Attribute thanh cot rieng                      │
│     + XLOOKUP tu RAW.xlsm (Mapping CDT-EGT5-KRF, CONFIG PD510)│
│         │                                                       │
│         ▼  XLOOKUP + TEXTJOIN                                   │
│  ③ APR3120-PLA (22,769 dong) ★ HUB TRUNG TAM ★                │
│     • KA:KN = raw dimensions tu APR3110                         │
│     • KH = Amount (luong) | KI = Year | KK = Month             │
│     • I (KR Type) = XLOOKUP(KM, RAW!'Mapping CDT-EGT5-KRF')   │
│     • S (CDT1) = XLOOKUP(KA, RAW!'CONFIG PD510' $D$62:$B$62)  │
│     • KL (Period) = "M" & RIGHT(Year,2) & TEXT(Month,"00")     │
│     • BD (KRCodeFull) = TEXTJOIN("-",TRUE, I:Q)                │
│     • BE (FilterFull) = TEXTJOIN("-",TRUE, S:BB)               │
│         │                                                       │
│         ├──────────────────────┐                                │
│         ▼  SUMIFS (2 criteria) ▼  SUMIFS (3 criteria)           │
│  ③b APR3310-PLA (1,154 dong)  ③ APR3320-PLA (1,442 dong)      │
│     SUMMARY VIEW:               DETAIL VIEW:                   │
│     SUMIFS($KH, $BE, $KL=R5)    SUMIFS($KH, $BD, $BE, $KL=R5) │
│     Chi $BE + Period             $BD + $BE + Period             │
│     → Aggregate KR codes         → Giu chi tiet KR codes       │
│         │                              │                        │
└─────────┼──────────────────────────────┼────────────────────────┘
          │                              │
          ▼                              ▼
┌─────────────────────┐  ┌─────────────────────┐
│ APR4110-HR-PLA      │  │ APR4120-HR-PLA      │
│ (trong APR-ALL.xlsx)│  │ (trong APR-ALL.xlsx)│
│                     │  │                     │
│ Spill I9 tu APR3310 │  │ Spill I9 tu APR3320│
│ SUMIFS tu APR3320   │  │ SUMIFS tu APR3320   │
│ 1 criteria: $JV     │  │ 2 criteria: $BD+$JV │
└─────────────────────┘  └─────────────────────┘
```

### 13.3 Chi tiet Buoc ② → ③: Cac cot lookup trong APR3120-PLA

| Cot APR3120 | Formula/Logic | Source |
|-------------|---------------|--------|
| KA:KN | Raw dimensions | Tu APR3110-PLA (direct) |
| KH | Amount (luong) | Tu APR3110-PLA |
| KI | Year | Tu APR3110-PLA |
| KK | Month | Tu APR3110-PLA |
| **I (KR Type)** | XLOOKUP(KM, RAW!'Mapping CDT-EGT5-KRF'!$O, $BZ:$CI) | RAW.xlsm |
| **S (CDT1)** | XLOOKUP(KA, RAW!'CONFIG PD510'!$D$62:$D$118, $B$62:$B$118) | RAW.xlsm (Config PD510) |
| **KL (Period)** | ="M" & RIGHT(Year,2) & TEXT(Month,"00") | Tinh tu KI+KK → "M2507" |
| **BD (KRCodeFull)** | =TEXTJOIN("-",TRUE, I:Q) | Tu cac cot KR da lookup |
| **BE (FilterFull)** | =TEXTJOIN("-",TRUE, S:BB) | Tu cac cot Filter da lookup |

### 13.4 Diem mau chot APR3310 vs APR3320

| | APR3310-PLA (Summary) | APR3320-PLA (Detail) |
|---|---|---|
| Rows | 1,154 | 1,442 |
| SUMIFS criteria | 2: **$BE** + $KL | 3: **$BD** + **$BE** + $KL |
| Diem khac | KHONG dung $BD → aggregate nhieu KR codes | Giu chi tiet KR codes |
| Dung boi | APR4110-HR-PLA (spill source) | APR4120-HR-PLA (spill + SUMIFS source) |
| | | APR4110-HR-PLA (SUMIFS source) |

**DIEM DAC BIET:** APR4110-HR-PLA spill tu APR3310 (summary) nhung SUMIFS tu APR3320 (detail) — **2 source sheets KHAC NHAU!**

### 13.5 Implement HR pipeline trong Web App

Trong web app, HR pipeline can xu ly **TRUOC** khi tao 2 sheets APR4110/4120-HR-PLA:

```python
class HRPipeline:
    """
    Xu ly 4 buoc tu SalaryRaw → APR3310/3320 de tao input cho HR-PLA sheets.
    User can upload APR-SEC-HQ.xlsm HOAC upload truc tiep APR3310/3320 da tinh san.
    """

    def process(self, apr_sec_file):
        # Option A: Doc truc tiep APR3310/3320 neu da co san
        apr3310_df = pd.read_excel(apr_sec_file, sheet_name='APR3310-PLA')
        apr3320_df = pd.read_excel(apr_sec_file, sheet_name='APR3320-PLA')

        # Option B: Tinh tu SalaryRaw (phuc tap hon)
        # Step 1: SalaryRaw → APR3110 (pivot)
        # Step 2: APR3110 + CONFIG lookups → APR3120 (hub)
        # Step 3: APR3120 → APR3310 (SUMIFS 2cr) + APR3320 (SUMIFS 3cr)

        return apr3310_df, apr3320_df

    def generate_hr4110(self, apr3310_df, apr3320_df):
        """APR4110-HR-PLA: Spill tu 3310, SUMIFS tu 3320"""
        unique_rows = apr3310_df[cols_I_to_BA].drop_duplicates()  # Spill
        # SUMIFS: match $JV = $BE9 (1 criteria)
        for _, row in unique_rows.iterrows():
            filter_full = row['BE']  # FilterFull
            values = apr3320_df[apr3320_df['JV'] == filter_full] \
                .groupby('Period')['Value'].sum()
            # Ghi vao period columns

    def generate_hr4120(self, apr3320_df):
        """APR4120-HR-PLA: Spill + SUMIFS cung tu 3320"""
        unique_rows = apr3320_df[cols_I_to_BA].drop_duplicates()  # Spill
        # SUMIFS: match $BD + $JV=$BE9 (2 criteria)
        for _, row in unique_rows.iterrows():
            kr_full = row['BD']
            filter_full = row['BE']
            values = apr3320_df[
                (apr3320_df['BD'] == kr_full) &
                (apr3320_df['JV'] == filter_full)
            ].groupby('Period')['Value'].sum()
```

---

## 14. FULL DATA LINEAGE — TOAN BO LUONG DU LIEU

### 14.1 Bang tong hop 12 sheets

| File Source | Sheet Source | Trung gian | Sheet Dich (APR-ALL) | Spill | SUMIFS Pattern |
|------------|-------------|-----------|---------------------|-------|---------------|
| RAW.xlsm | GI | (truc tiep) | **APR4120-GI-PLA** | IF+UNIQUE (I8) | SUMIFS($KJ, $BE, $KK=R5) — 2cr |
| RAW.xlsm | PM_Unpivot | (truc tiep) | **APR4120-GI-CFA** | IF+UNIQUE+FILTER (I8) | SUMIFS($CH, $BD, $BE, $CI=R5) — 3cr |
| RAW.xlsm | OMC (toPL2) | (truc tiep) | **APR4120-OMC-PLA** | IF+UNIQUE (I8) | SUMIFS($KK, $BE, $KL=R5) — 2cr |
| RAW.xlsm | OMC (toPL2) | (truc tiep) | **APR4120-OMC-CFA** | IF+UNIQUE (I8) | SUMIFS($KK, $BE, $KM=R5) — 2cr |
| RAW.xlsm | TESE (toPL3) | (truc tiep) | **APR4120-TESE-PLA** | IF+UNIQUE (I8) | SUMIFS($KA, $BE, $KB=R5) — 2cr |
| RAW.xlsm | PPS (toPL4) | (truc tiep) | **APR4120-PPS-PLA** | IF+UNIQUE (I8) | SUMIFS($KF, $BE, $KH=R5) — 2cr |
| RAW.xlsm | PE-Split | (truc tiep) | **APR4120-NHR-PLA** | LET+FILTER+UNIQUE (I8) | 2 vung: CA8($CH,4cr) + EC8($CG,4cr+Approve) |
| RAW.xlsm | PM_Unpivot | (truc tiep) | **APR4120-NHR-CFA** | IF+UNIQUE+FILTER (I8) | SUMIFS($CH,$BD,$BE,$CI=R5,$CD=Approve) — 4cr |
| RAW.xlsm | PM_Unpivot | (truc tiep) | **APR4110-HR-CFA** | IF+UNIQUE+FILTER (I8) | SUMIFS($CH, $BD, $BE, $CI=R5) — 3cr |
| RAW.xlsm | HR_Data | (truc tiep) | **PPR-NOEM** | IF+UNIQUE+FILTER (A8) | SUMIFS($KG, $BE, $KE=R4, $KF=R2) — 3cr |
| APR-SEC-HQ | SalaryRaw+HeaderMap | APR3110→APR3120→**APR3310** | **APR4110-HR-PLA** | LET+UNIQUE+CHOOSECOLS (I9) | SUMIFS(APR3320!EC, $JV=$BE9) — 1cr |
| APR-SEC-HQ | SalaryRaw+HeaderMap | APR3110→APR3120→**APR3320** | **APR4120-HR-PLA** | LET+UNIQUE+CHOOSECOLS (I9) | SUMIFS(APR3320!EC, $BD+$JV=$BE9) — 2cr |

### 14.2 Diem mau chot

1. **APR3120-PLA la HUB TRUNG TAM**: Moi bao cao HR deu SUMIFS tu sheet nay voi 2 khoa tong hop (BD=KRCodeFull, BE=FilterFull) + KL (Period thang).

2. **APR4110-HR-PLA: 2 source KHAC NHAU** — Spill tu APR3310 (summary) nhung SUMIFS tu APR3320 (detail).

3. **10 sheets khac: Source TRUC TIEP tu RAW.xlsm** (1 layer).
   **HR-PLA sheets: Source qua 4 layers** (SalaryRaw → APR3110 → APR3120 → APR3310/3320 → APR-ALL).

4. **CFA sheets** thong nhat dung PM_Unpivot lam source. **OMC-CFA** la ngoai le dung truc tiep OMC sheet nhung voi period col khac ($KM thay $KL).

---

## 15. LUU Y QUAN TRONG KHI IMPLEMENT

### 15.1 Template & Structure
1. **Template header PHAI giu nguyen 100%** - Rows 1-7 copy nguyen si tu PPR_Template.xlsx
2. **Data ghi tu row 8** - Khong ghi de len header. **NGOAI TRU** HR-PLA sheets ghi tu **Row 9**
3. **Su dung Config510,530_Old** (KHONG phai _New)
4. **12 output files** - Moi file 1 sheet, dung PPR_Template lam khung

### 15.2 Input Raw Differences
5. **CDT3 lookup tu H1310.Mid.2** - File nay khong co san -> CDT3 se de trong hoac can user upload them
6. **PPS Value column** - LUON dung cot "So thanh toan" (col 219, numeric). TRANH col 218 (co the la TEXT "301,665,457")
7. **PM_Unpivot encoding** - Unicode Vietnamese bi loi trong mot so truong (vd: "T?m ?ng") -> can xu ly
8. **PM_Unpivot format "CODE | Name"** - CDT1, CDT2, Budget Code deu co format nay -> can split("|")[0].strip()

### 15.3 SUMIFS Column Mapping (QUAN TRONG NHAT)
9. **Moi sheet PLA co SUMIFS cot KHAC NHAU:**
   - GI: sum=$KJ, period=$KK
   - OMC-PLA: sum=$KK, period=$KL
   - OMC-CFA: sum=$KK, period=**$KM** (Period CFA!)
   - TESE: sum=$KA, period=$KB
   - PPS: sum=$KF, period=$KH
   - NHR/CFA: sum=$CH, period=$CI
   - PPR-NOEM: sum=$KG, period=$KE+$KF (2 cols!)
   **=> Khong the dung chung 1 cot, PHAI config rieng cho tung sheet**

### 15.4 Dac biet cac sheet
10. **NHR-PLA co 2 VUNG SUMIFS:**
    - Zone 1 (CA→EB): sum $CH, criteria $BD+$BE+$CI(R2)+$CJ(R4)
    - Zone 2 (EC→JU): sum $CG, criteria $BD+$BE+$CK(R5)+$CA="Approve"
    **=> Can implement 2 vong SUMIFS rieng biet**

11. **HR-PLA sheets (APR4110, APR4120) — PIPELINE 4 BUOC:**
    - Source = **APR-SEC-HQ.xlsm** (KHONG PHAI RAW.xlsm!)
    - Pipeline: SalaryRaw(46,695) → APR3110(12,745) → **APR3120(22,769 = HUB)** → APR3310/3320
    - APR3120-PLA la **HUB TRUNG TAM** — moi bao cao SUMIFS tu day
    - APR3120 dung XLOOKUP tu RAW.xlsm (Mapping CDT-EGT5-KRF, CONFIG PD510) de lay KR Type, CDT1
    - APR3120 tinh Period = "M" & RIGHT(Year,2) & TEXT(Month,"00") va BD/BE = TEXTJOIN
    - APR3310 = Summary (SUMIFS 2cr: $BE+$KL), APR3320 = Detail (SUMIFS 3cr: $BD+$BE+$KL)
    - APR4110: spill tu **APR3310** nhung SUMIFS tu **APR3320** (2 source KHAC NHAU!)
    - APR4120: spill + SUMIFS cung tu APR3320
    - Spill tai **Row 9** (khong phai Row 8!), BD/BE co TEXTJOIN formula rieng
    **=> Can user upload APR-SEC-HQ.xlsm HOAC truc tiep APR3310/3320 da tinh san**

12. **PPR-NOEM:**
    - Spill tu **A8** (bao gom ca Z BLOCK, khong phai I8!)
    - Period match dung **R4+R2** (khong phai R5!)
    - BE8 co formula rieng (khong phai spill result)

13. **PLA vs CFA:**
    - PLA: source truc tiep, 2 criteria SUMIFS
    - CFA: source tu PM_Unpivot, 3-4 criteria, them $CD="Approve" filter

14. **Composite Code Columns (JV-JY):**
    - Chi 6/12 sheets co: OMC-PLA, NHR-PLA, HR4110-PLA, HR4120-PLA, HR4110-CFA
    - Moi sheet co formula TEXTJOIN khac nhau -> config rieng

15. **Aggregation van bat buoc** - UNIQUE trong SPILL = group by tat ca cols I:BE (hoac A:BA)
    Sau do SUMIFS tinh tong value theo period cho moi unique row

---

*Document version: 4.0*
*Created: 2026-04-09*
*Updated: 2026-04-09 — v2: 12 sheets, SPILL+SUMIFS architecture*
*Updated: 2026-04-09 — v3: Them Section 13 (APR-SEC-HQ.xlsm pipeline HR 4 buoc) + Section 14 (Full Data Lineage)*
*Updated: 2026-04-09 — v4: Them PE_Split.xlsx (7,696 rows, 32 cols), HR_Data.xlsx (13,958 rows, 12 cols). Doc chi tiet APR-SEC-HQ.xlsm (57 sheets: SalaryRaw, HeaderMap, APR3120-HUB, APR3310, APR3320). Cap nhat Data Flow 9.6-9.8.*
*Based on: Mapping Logic_RawtoAPR.xlsx, Build_APR_Files.xlsx (v3+HR), PPR_Template.xlsx, Config510,530_Old.xlsx, PE_Split.xlsx, HR_Data.xlsx, APR-SEC-HQ.xlsm*

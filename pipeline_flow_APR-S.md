# Pipeline APR-S v1.2 — Flow Documentation by KRF

> **Mục đích**: Tài liệu nghiệp vụ mô tả luồng data của pipeline APR-S, tổ chức theo các nhóm KRF chính.
> **Đối tượng đọc**: Finance team, accountants, business analyst — không cần kiến thức backend.
> **Ngày**: 2026-05-20

---

## Phần I — Tổng quan

### Kiến trúc tổng thể

```
   ┌─────────────────────┐
   │  10 RAW input files │  (Apero nhập tay / upload)
   └──────────┬──────────┘
              ▼
   ┌─────────────────────┐
   │  Pipeline xử lý     │  (RAW → APR sheets)
   └──────────┬──────────┘
              ▼
   ┌─────────────────────┐
   │  12 APR sheets      │  (intermediate, đã chuẩn hoá)
   └──────────┬──────────┘
              ▼
   ┌─────────────────────┐
   │  PD221 — PD Actual  │  (aggregated theo KR + CDT1)
   └──────────┬──────────┘
              ▼
   ┌─────────────────────┐
   │  Allocation Engine  │  (compute PL2 → PL7)
   └──────────┬──────────┘
              ▼
   ┌─────────────────────┐
   │  SO-330             │  (final output, upload BQ)
   └─────────────────────┘
```

### Quick-reference: KRF → Source → PL level

> Mỗi dòng dưới đây liệt kê **KRF mới** + **HDCode cũ tương ứng** (theo format `KRF (HDCode | mô tả)`) để dễ tra ngược khi cần soi `PE_Split` cột `Budget Code (HDCode)`.

| KRF mới (HDCode cũ) | Source RAW file | APR output sheet | Trừ tại PL |
|---|---|---|---|
| **GI** (`GI \| Gross Inflow`) | `RAW_GI_*.xlsx` | APR4120-GI-PLA | baseline PL2 |
| **OMC** (`OMC \| Online Marketing Cost`) | `RAW_OMC_*.xlsx` | APR4120-OMC-PLA | PL2 |
| **CAC-OTH** (`CXB \| Biz Development`, các budget marketing khác) | `PE_Split_*.xlsm` | APR4120-NHR-PLA | PL2 |
| **TESE-SERV** (`SC \| Server Cost`) | `TESE (toPL3)_*.xlsx` | APR4120-TESE-PLA | PL3 |
| **TESE-LIC** (`LC \| License Cost`) / **TESE-API** (`API \| API Cost`) | `PE_Split_*.xlsm` | APR4120-NHR-PLA | PL3 |
| **PPS** (`PS \| Profit Share`) | `PPS (toPL4)_*.xlsx` | APR4120-PPS-PLA | PL4 |
| **COMP** (`NIS \| Net Income Staff` + `INT \| Insurance Total` + `PIT \| PIT Total` + `BON \| Bonus`) | `APR-SEC HQ + Non-HQ` | APR4110-HR-PLA + APR4120-HR-PLA | PL5 |
| **COS-OPS-OTH** (`CSO \| Service Cost - Other`, `OPO \| Operating - Other`) | `PE_Split_*.xlsm` | APR4120-NHR-PLA | PL5 |
| **GAC family** — **RNT** (`OFR \| Office Rental Cost`), **BRC** (`BRC \| Branding Cost`), **CUL** (`HCC \| HR Culture Activities Cost`), **REC** (`REC \| Recruitment`), **TRA** (`BUT \| Travel Cost`), **GAC-OTH** (`OGA \| GAC - Other`), **GAC-MGM-OTH** (`FNS / OSF / …`) | `PE_Split_*.xlsm` | APR4120-NHR-PLA | PL6 direct + PL7 HQ |
| **AVHR** (`OTMC \| Other Marketing Cost`, …) | `PE_Split_*.xlsm` | APR4120-NHR-PLA | PL6 direct + PL7 HQ |

---

## Phần II — Mô tả chi tiết theo KRF

### 2.1 GI — Gross Inflow (Doanh thu)

**KR**: `KRF-GI-GI-GI` · **Vai trò**: Baseline doanh thu cho PL2

#### 1. Nguồn dữ liệu
- **File**: `RAW_GI_T3_*.xlsx` (Apero upload)
- **Sheet**: `GI`

#### 2. Cột lấy data

| Cột | Tên | Mục đích |
|---|---|---|
| B | `pnl` | → map CDT1 (TeraSofts/VisionLab/...) |
| C | `category` | Phân loại sản phẩm |
| D | `partner` | Đối tác |
| E | `marketer` | → map CDT4 |
| F | `product_id` | Mã sản phẩm |
| L | `VND` | **Giá trị doanh thu (VND)** |
| N | `Period` | Kỳ (M2501, M2502, ...) |

#### 3. Luồng tính toán

```
RAW_GI rows (~8,200 rows/tháng)
   ↓ Filter Period non-null
   ↓ Group by (CDT1, CDT2, CDT4, Partner, Period)
   ↓ Sum VND
APR4120-GI-PLA (~1,100 unique rows aggregate)
   ↓ Pull qua SUMIFS theo KR + CDT1
PD221 row GI (KRF-GI-GI-GI per CDT1)
   ↓ Engine đọc làm input PL2
PL2 = GI − OMC − CAC-OTH
```

#### 4. Sơ đồ

```
[RAW_GI.xlsx]
     │ (cột pnl → CDT1, cột VND → value, cột Period)
     ▼
[APR4120-GI-PLA]
     │ (SUMIFS BY KR + CDT1)
     ▼
[PD221: GI rows by CDT1]
     │ (engine read direct)
     ▼
PL2 baseline
```

---

### 2.2 OMC + CAC-OTH — Customer Acquisition Cost (Marketing)

**KR**: `KRF-BAC-OPX-CAC-MAC-OMC` (OMC) + `KRF-BAC-OPX-CAC-OTH` (CAC-OTH)  
**Vai trò**: Trừ ở PL2; HQ pool giữ lại để redistribute ở PL6

#### 1. Nguồn dữ liệu

| Sub-block (KRF mới) | HDCode cũ (trong PE_Split) | File | Sheet |
|---|---|---|---|
| **OMC** (`OMC \| Online Marketing Cost`) | `OMC` (embedded trong RAW_OMC) | `RAW_OMC_T3_*.xlsx` | `OMC (toPL2)` |
| **CAC-OTH** (`CXB \| Biz Development`, `BRC \| Branding Cost` (non-GAC), `OTMC \| Other Marketing Cost`, …) | `CXB`, một số budget marketing khác không thuộc OMC | `PE_Split_T3_*.xlsm` | `PE-Split` (filter budget code = CAC-OTH) |

#### 2. Cột lấy data

**OMC** (RAW_OMC):

| Cột | Tên | Mục đích |
|---|---|---|
| B | `pnl` | → CDT1 |
| D | `partner` | Đối tác (Google/Apple/Facebook/...) |
| E | `marketer` | → CDT4 |
| L | `VND` | Số tiền marketing |
| N | `Period` | Kỳ |

**CAC-OTH** (PE-Split):

| Cột | Tên | Mục đích |
|---|---|---|
| G | `Chủ dự toán (CDT1)` | → CDT1 |
| I | `Budget Code (HDCode)` | Filter chỉ chấp nhận budget có KR map → `KRF-BAC-OPX-CAC-OTH` |
| V | `Status_Final` | Filter = "Approve" |
| AB | `Chi phí phân bổ_VNDex` | Giá trị |
| AG | `Period` | Kỳ |

#### 3. Luồng tính toán

```
RAW_OMC ─┐
         ├─→ Mapper: KRF-BAC-OPX-CAC-MAC-OMC → APR4120-OMC-PLA
         │
PE-Split ┘── (budget = CAC-OTH) ─→ Mapper → APR4120-NHR-PLA (KR=CAC-OTH)

   ↓ PD221 SUMIFS pull cả 2 nguồn
PD221 rows:
   ├─ OMC (KRF-BAC-OPX-CAC-MAC-OMC) by CDT1
   └─ CAC-OTH (KRF-BAC-OPX-CAC-OTH) by CDT1

   ↓ Engine PL2 deduction
PL2 = GI − OMC.direct − CAC-OTH.direct   [HQ pool kept for PL6 × PBC]
```

#### 4. Sơ đồ

```
[RAW_OMC]                    [PE_Split (filter CAC-OTH)]
    │                              │
    ▼                              ▼
[APR4120-OMC-PLA]            [APR4120-NHR-PLA]
    │                              │
    └──────────┬───────────────────┘
               ▼
        [PD221: OMC + CAC-OTH rows]
               │
               ├─→ PL2: trừ direct portion (4 ventures)
               └─→ PL6: HQ pool redistribute × PBC
```

---

### 2.3 TESE — Tech Service Cost (Server + License + API)

**KR**: `KRF-BAC-OPX-COS-OPS-TESE` (parent) + 3 sub-cat: SERV/LIC/API  
**Vai trò**: Trừ ở PL3 + HQ redistribute × PBIS (fallback PBC)

#### 1. Nguồn dữ liệu — **PHỨC TẠP** (3 sub-cat, 2 nguồn khác nhau)

| Sub-block (KRF mới) | HDCode cũ (trong PE_Split) | Source file | Source sheet | KR6 |
|---|---|---|---|---|
| **TESE-SERV** (`SC \| Server Cost`) | `SC` (embedded in TESE RAW) | `TESE (toPL3)_*.xlsx` | `TESE (toPL3)` | SERV |
| **TESE-LIC** (`LC \| License Cost`) | `LC` | `PE_Split_T3_*.xlsm` | `PE-Split` (budget = LC) | LIC |
| **TESE-API** (`API \| API Cost`) | `API` | `PE_Split_T3_*.xlsm` | `PE-Split` (budget = API) | API |

#### 2. Cột lấy data

**TESE-SERV** (TESE RAW):

| Cột | Tên | Mục đích |
|---|---|---|
| (cột raw 203-207) | Embedded mode | Mapper auto-detect |
| - | `Categories` | Phân loại (HQ/Documents/iOS/...) |
| - | `Total Amount (VND)` | Số tiền |
| - | `Period` | Kỳ |

**TESE-LIC / API** (PE-Split):

| Cột | Tên | Mục đích |
|---|---|---|
| G | `Chủ dự toán (CDT1)` | → CDT1 |
| I | `Budget Code (HDCode)` | LC → LIC, API → API |
| AB | `Chi phí phân bổ_VNDex` | Giá trị |
| AG | `Period` | Kỳ |

#### 3. Luồng tính toán

```
TESE (toPL3) RAW ─┐
                  ├─→ APR4120-TESE-PLA (~107 rows raw, ~6 rows aggregate)
                  │
PE-Split LIC/API ─┘── APR4120-NHR-PLA (filtered theo KR6=LIC/API)

   ↓ PD221:
      R1448-R1455: TESE-SERV (8 CDT1) ← SUMIFS từ APR4120-TESE-PLA
      R1438-R1445: TESE-LIC (8 CDT1)  ← SUMIFS từ APR4120-NHR-PLA
      R1428-R1435: TESE-API (8 CDT1)  ← SUMIFS từ APR4120-NHR-PLA
      R1418-R1425: TESE aggregate = SUM(API + LIC + SERV)

   ↓ Engine đọc TESE aggregate (KR5=TESE, KR6 empty)
PL3 = PL2 − TESE.direct − TESE.HQ × PBIS_share
```

#### 4. Sơ đồ

```
[TESE (toPL3) RAW]      [PE_Split (filter LC + API)]
     │                          │
     ▼                          ▼
[APR4120-TESE-PLA]      [APR4120-NHR-PLA]
     │                          │
     ▼                          ▼
[PD221: SERV rows]      [PD221: LIC + API rows]
     │                          │
     └──────────┬───────────────┘
                ▼
        [PD221: TESE aggregate = SUM(SERV+LIC+API)]
                │
                ▼
         PL3 deduction
            ├─ direct (4 venture) trừ trực tiếp
            └─ HQ pool × PBIS → redistribute
```

---

### 2.4 PPS — Partner Profit Share

**KR**: `KRF-BAC-OPX-COS-OPS-PPS` (HDCode cũ: `PS | Profit Share`)  
**Vai trò**: Trừ ở PL4 (direct only, HQ pool **dropped** — PNL)

#### 1. Nguồn dữ liệu
- **File**: `PPS (toPL4)_T2_*.xlsx`
- **Sheet**: `PPS (toPL4)`

#### 2. Cột lấy data

| Cột | Tên | Mục đích |
|---|---|---|
| - | `Ngành hàng` | → CDT1 |
| - | `MKTer` | → CDT4 |
| - | `Mã sản phẩm` | Product ID |
| - | `Đối tác` | Partner name |
| - | `Số thanh toán (VND)` | **Giá trị PPS (VND)** |
| - | `Period` | Kỳ |

#### 3. Luồng tính toán

```
PPS RAW (~2,900 rows)
   ↓ Embedded read (col 211-221)
   ↓ Filter + aggregate by (CDT1, Partner, Period)
APR4120-PPS-PLA (~1,057 rows)
   ↓ PD221 SUMIFS
PD221 row PPS (KRF-BAC-OPX-COS-OPS-PPS)
   ↓ Engine PL4
PL4 = PL3 − PPS.direct       [HQ pool dropped — không redistribute]
```

#### 4. Sơ đồ

```
[PPS (toPL4) RAW]
     │
     ▼
[APR4120-PPS-PLA]
     │
     ▼
[PD221: PPS rows by CDT1]
     │
     └─→ PL4: chỉ trừ direct (4 venture)
                HQ pool BIẾN MẤT (PNL convention)
```

---

### 2.5 COMP — Staff Compensation (Lương + Insurance + PIT + Bonus)

**KR**: `KRF-BAC-OTH-OTH-COMP` (aggregate gồm 4 thành phần — KRF mới + HDCode cũ tương ứng):

| Sub-component (KRF mới) | HDCode cũ |
|---|---|
| **SAL** (`NIS \| Net Income Staff`) | `NIS` |
| **BON** (`BON \| Bonus(total)` — chi tiết: `BON-GI / BON-PL2 / BON-PL3 / BON-PL7 / BON-SAL / BON-NOEM`) | `BON` family |
| **INS** (`INT \| Insurance Total`) | `INT` |
| **PIT** (`PIT \| PIT Total`) | `PIT` |

**Vai trò**: Trừ ở PL5 (direct + HQ × PBC)

#### 1. Nguồn dữ liệu

| File | Sheet (auto-extract) | Vai trò |
|---|---|---|
| `APR-SEC - HQ.xlsm` | APR3310-PLA, APR3320-PLA | HR data nội bộ HQ |
| `APR-SEC - Non-HQ.xlsm` | APR3310-PLA, APR3320-PLA | HR data các venture |

#### 2. Cột lấy data

Đây là pipeline đặc biệt cho HR — đọc 2 sheet con từ file Excel:

| Cột (trong APR3310-PLA) | Tên | Mục đích |
|---|---|---|
| V | (mã CDT4) | Tên/code nhân viên |
| (HR cols) | NIS / PIT / INS / BON | 4 thành phần compensation |
| (Period cols) | Mxxxx | Giá trị từng kỳ |

Mapper tự tổng hợp 4 thành phần (NIS+PIT+INS+BON) thành COMP aggregate.

#### 3. Luồng tính toán

```
APR-SEC HQ + Non-HQ
   ↓ Auto-extract 2 sheet (APR3310-PLA + APR3320-PLA)
   ↓ Filter + aggregate per employee + period
   ↓ Group COMP = SAL + INS + PIT + BON
APR4110-HR-PLA (~3,038 rows)
APR4120-HR-PLA (~3,022 rows, by JV composite key)
   ↓ PD221 SUMIFS
PD221 R1788 (COMP aggregate, HR2 empty)
   ↓ Engine PL5
PL5 = PL4 − COMP.alloc − COS-OPS-OTH.alloc
   COMP.alloc = COMP.direct + COMP.HQ × PBC
```

#### 4. Sơ đồ

```
[APR-SEC HQ.xlsm]              [APR-SEC Non-HQ.xlsm]
       │                              │
       ▼                              ▼
[APR3310-PLA + APR3320-PLA extract from each]
       │
       ▼
[hr_pipeline aggregate]
       │
       ├─→ APR4110-HR-PLA  (per employee × period)
       └─→ APR4120-HR-PLA  (by JV composite key)
              │
              ▼
       [PD221: COMP aggregate row]
              │
              ▼
       PL5 deduction
          ├─ direct (4 venture)
          └─ HQ pool × PBC redistribute
```

---

### 2.6 GAC — General Admin Cost (7 sub-blocks)

**KR**: `KRF-BAC-OPX-GAC-*` (7 sub-blocks: RNT/BRC/CUL/REC/TRA/GAC-MGM-OTH/GAC-OTH)  
**Vai trò**: Trừ ở PL6 (direct) + PL7 (HQ pool redistribute)

#### 1. Nguồn dữ liệu — Tất cả từ PE-Split

> **Quy ước đặt tên:** Cột "KRF mới" hiển thị code dùng trong KR path mới. Cột "HDCode cũ" hiển thị mã HDCode tương ứng trong file `PE_Split` (cột I) trước khi mapper resolve sang KR mới qua PD530.

| Sub-block (KRF mới) | KR path | HDCode cũ (trong PE_Split) |
|---|---|---|
| **RNT** (`OFR \| Office Rental Cost`) | KRF-BAC-OPX-GAC-FAC-RNT | `OFR` |
| **BRC** (`BRC \| Branding Cost`) | KRF-BAC-OPX-GAC-MGM-BRC | `BRC` |
| **CUL** (`HCC \| HR Culture Activities Cost`) | KRF-BAC-OPX-GAC-MGM-CUL | `HCC` |
| **REC** (`REC \| Recruitment`) | KRF-BAC-OPX-GAC-MGM-REC | `REC` |
| **TRA** (`BUT \| Travel Cost`) | KRF-BAC-OPX-GAC-MGM-TRA | `BUT` |
| **GAC-MGM-OTH** (`FNS \| Facilities for New Staff`, `OPO \| Operating - Other`, `OSF \| Office Setup Fee`, …) | KRF-BAC-OPX-GAC-MGM-OTH | (gộp nhiều HDCode) |
| **GAC-OTH** (`OGA \| GAC - Other`) | KRF-BAC-OPX-GAC-OTH | `OGA` |

**File**: `PE_Split_T3_*.xlsm`, sheet `PE-Split`

#### 2. Cột lấy data (chung cho cả 7 sub-blocks)

| Cột | Tên | Mục đích |
|---|---|---|
| G | `Chủ dự toán (CDT1)` | → CDT1 |
| H | `Chủ dự toán *` | → CDT2 (PM name) |
| I | `Budget Code (HDCode)` | → Resolve KR + HR1 qua PD530 |
| V | `Status_Final` | Filter "Approve" |
| AB | `Chi phí phân bổ_VNDex` | **Giá trị (VND)** |
| AF | `Dữ liệu đối chiếu LE` | → Resolve Legal Entity |
| AG | `Period` | Kỳ |

#### 3. Luồng tính toán

```
PE-Split (~71,000 rows, sau filter ~35,000)
   ↓ Mapper resolve KR từ Budget Code via PD530
   ↓ Aggregate by (KR + CDT1 + LE + PT)
APR4120-NHR-PLA (~147 unique rows aggregate)
   ↓ PD221 SUMIFS pull theo KRCodeFull
PD221 rows:
   ├─ RNT block (1 row aggregate + 8 CDT1 leaves)
   ├─ BRC block
   ├─ CUL block
   ├─ REC block
   ├─ TRA block
   ├─ GAC-MGM-OTH block
   └─ GAC-OTH block

   ↓ Engine PL6 + PL7
PL6 = PL5 − Σ(GAC sub-blocks).direct  [HQ kept cho PL7]
PL7 = PL6 − RNT.HQ × PBR − (other GAC).HQ × PBC
        (PBR cho RNT vì SG venture không đóng góp rental)
```

#### 4. Sơ đồ

```
[PE_Split.xlsm]
       │ (filter budget code: OFR/BRC/HCC/REC/BUT/...)
       ▼
[unified_mapper + PD530 lookup]
       │
       ▼
[APR4120-NHR-PLA]  ← chứa 7 GAC sub-blocks
       │
       ▼
[PD221: 7 GAC blocks (mỗi block 8 CDT1)]
       │
       ├─→ PL6: direct của 4 ventures
       │      (HQ pool giữ lại cho PL7)
       │
       └─→ PL7: HQ pool redistribute
             ├─ RNT.HQ × PBR (HN-only)
             └─ {BRC, CUL, REC, TRA, MGM-OTH, GAC-OTH}.HQ × PBC
```

---

#### 5. Pre-allocation logic (PM_Split → PE_Split) — Thao tác thủ công TRƯỚC pipeline

> **Đây là bước thủ công hiện đang xử lý ngoài pipeline**, thực hiện trước khi PE_Split được đẩy vào hệ thống. Mục đích: phân bổ số tổng từ PM (Payment) sang chi tiết CDT1 của PE (Plan/Estimate) sao cho khớp dự toán. Bước này áp dụng RÕ NHẤT cho các sub-block GAC như `OFR | Office Rental Cost`, `BUT | Travel Cost`, `HCC | HR Culture Activities Cost`, v.v. — nơi 1 hóa đơn PM tổng cần "rải" cho nhiều CDT1 theo dự toán PE.

##### 5.1. Bối cảnh — Vì sao cần bước này

- **PM_Split** (sheet trong `RAW_PM_Unpivot_T3_*.xlsm`) chứa các giao dịch payment thực tế — thường chỉ có **1 hóa đơn / 1 dòng tổng** cho 1 KRF (chưa phân rã theo CDT1).
- **PE_Split** chứa dự toán **đã chi tiết tới từng CDT1** cho cùng KRF đó.
- Pipeline downstream (APR4120, PD221, Engine) yêu cầu mọi dòng phải có CDT1 cụ thể → cần một bước "rải" số PM theo tỷ lệ PE.

##### 5.2. Cơ chế phân bổ — 2 bước

**Bước 1 — Trừ trực tiếp (Direct Subtract)**

Nếu dòng PM **đã có sẵn CDT1** và CDT1 đó thuộc **4 venture được phép trừ trực tiếp**:

| Venture cho phép Direct |
|---|
| `TER` (TeraSofts) |
| `SMI` (SuperMinds) |
| `AST` (Astronex) |
| `VIS` (VisionLab) |

→ Trừ thẳng số PM đó cho venture tương ứng, **KHÔNG** đưa vào pool pro-rata.

> ⚠️ **Không** áp dụng Direct Subtract cho các code HQ (`SHQ1`, `SHQ2`, `SSAP`, `SMGM`, v.v.) vì các code HQ vốn sẽ được Engine phân bổ ở PL2-PL7.

**Bước 2 — Pro-rata theo tỷ lệ PE (Pro-rata Allocate)**

Phần PM còn lại (sau khi đã trừ direct) được phân bổ cho các CDT1 trong PE theo công thức:

```
PM_allocated[CDT1_i] = (PE[CDT1_i] / SUM(PE[CDT1_*])) × PM_remaining
```

Trong đó:
- `PE[CDT1_i]` = số dự toán PE của CDT1 thứ i cho cùng KRF
- `SUM(PE[CDT1_*])` = tổng dự toán PE của tất cả CDT1 cho KRF đó
- `PM_remaining` = PM_total − Σ(Direct Subtract)

##### 5.3. Ví dụ thực tế — `OFR | Office Rental Cost` M2601 (số liệu thật)

> Số liệu trích trực tiếp từ `RAW_PM_Unpivot_T3_2026_forPM.xlsm` sheet `PM_Split` và `PE_Split_T3_forPM.xlsm` sheet `PE-Split` ngày 2026-05-20, lọc theo `Period = M2601` và `HDCode = OFR | Office Rental Cost` (KRF mới: **RNT**).

**Input — PM_Split M2601 / OFR (8 dòng, tổng = -1,042,545,740 VND):**

| # | CDT1 | Amount (VND) | Diễn giải |
|---|---|---:|---|
| 1 | `CAH \| Astronex` | **-90,856,700** | Astronex TT tien thue VP thang 01.26 ID PM01518-1 |
| 2 | `SHQ2 \| Headquarters2` | -521,740 | Card charge (OPENAI *CHATGPT SUBSCR) |
| 3 | `SHQ2 \| Headquarters2` | -1,695,394 | Card charge (KLINGAI.COM) |
| 4 | `SHQ2 \| Headquarters2` | -6,080,182 | Apero HQ TT bo sung tien dat coc thue VP Taisei 2026 |
| 5 | `SHQ2 \| Headquarters2` | -869,992,448 | Apero HQ TT tien thue VP Q1.2026 PM01515 (Taisei) |
| 6 | `SHQ2 \| Headquarters2` | +34,650,000 | Astronex TT VP Taisei Q1.2026 (refund) |
| 7 | `SHQ2 \| Headquarters2` | -34,650,000 | Astronex TT VP Taisei Q1.2026 (charge) |
| 8 | `SHQ2 \| Headquarters2` | -73,399,276 | Apero HQ TT chi phi dien nuoc VP T1 PM01626 |
|   | **Tổng** | **-1,042,545,740** |   |

Phân tích:
- **1 dòng có CDT1 = AST/CAH** (direct attribution): -90,856,700
- **7 dòng còn lại CDT1 = SHQ2** (HQ pool, cần phân bổ): -951,689,040

**Input — PE-Split M2601 / OFR (sau khi đã aggregate theo CDT1):**

| CDT1 | PE (VND) |
|---|---:|
| `SHQ2 \| Headquarters2` | 995,399,748 |
| `CAH \| Astronex` | 65,477,469 |
| **Tổng PE** | **1,060,877,217** |

**Áp dụng logic 2 bước:**

```
─── Bước 1 — Direct Subtract ───
  AST PM_direct = -90,856,700  (1 hóa đơn có CDT1=CAH)

─── Bước 2 — Pro-rata phần còn lại ───
  PM_remaining = -1,042,545,740 - (-90,856,700) = -951,689,040

  Mẫu số PE loại bỏ AST (vì AST đã direct):
    PE_non-AST = 995,399,748  (chỉ còn SHQ2)

  SHQ2 = -951,689,040 × (995,399,748 / 995,399,748) = -951,689,040
  AST  = -90,856,700  (direct)
  ────────────────────────────
  Total = -1,042,545,740 ✓
```

**So sánh với "naive pro-rata" (không áp dụng direct):**

| CDT1 | User logic (đúng) | Naive pro-rata | Chênh lệch |
|---|---:|---:|---:|
| `CAH \| Astronex` | **-90,856,700** | -64,346,048 | **-26,510,652** |
| `SHQ2 \| Headquarters2` | **-951,689,040** | -978,199,691 | **+26,510,652** |
| Total | -1,042,545,740 | -1,042,545,740 | 0 |

> ⚠️ Nếu chỉ chạy pro-rata thuần (như công thức mặc định trong cột `PM Allocated to row` của PE-Split), AST bị **thiếu 26.5 triệu** và HQ bị **dư 26.5 triệu** — về sau khi Engine phân bổ HQ pool ở PL2-PL7, AST sẽ nhận một phần dư đó qua driver → kết quả không khớp với hoá đơn thực tế.

##### 5.4. Output — File được pipeline đọc

- File `PE_Split_T3_*.xlsm` sheet `PE-Split` được **cập nhật trực tiếp** với các số đã pre-allocate.
- Sau bước này, PE_Split sẽ là nguồn duy nhất cho các KRF GAC ở trên (RNT, BRC, CUL, REC, TRA, GAC-MGM-OTH, GAC-OTH) cũng như các KRF dùng PE-Split khác (mục 2.2 CAC-OTH, 2.3 TESE-LIC/API, 2.7 AVHR/COS-OPS-OTH) — pipeline xử lý bình thường, không cần biết về PM_Split.

##### 5.5. Quy tắc & lưu ý

| Quy tắc | Mô tả |
|---|---|
| **Chỉ 4 venture được Direct** | TER, SMI, AST, VIS — không áp dụng cho HQ codes |
| **Direct trừ trước, Pro-rata sau** | Tránh double counting |
| **Mẫu số loại bỏ CDT1 đã Direct** | Khi tính pro-rata, không bao gồm CDT1 đã được trừ trực tiếp ở Bước 1 |
| **PM Total = Σ Direct + Σ Pro-rata** | Phải khớp tuyệt đối, không được phép sai số (kiểm tra bằng SUM cuối cùng) |
| **Yêu cầu PE phải có đủ CDT1** | Nếu PE thiếu CDT1 nào → phải bổ sung trước khi pre-allocate, nếu không số sẽ "biến mất" |

##### 5.6. Sơ đồ luồng

```
[PM_Split.xlsm]                    [PE_Split (chưa pre-allocate)]
   │ KRF tổng                          │ KRF chi tiết CDT1
   ▼                                   ▼
   ┌─────────────────────────────────────────────────┐
   │  Pre-allocation thủ công (Excel/Python)         │
   │                                                 │
   │  Bước 1: Direct Subtract                        │
   │   • PM có CDT1 ∈ {TER, SMI, AST, VIS}           │
   │   • → Trừ thẳng vào venture đó                  │
   │                                                 │
   │  Bước 2: Pro-rata                               │
   │   • PM_remaining = PM_total − Σ Direct          │
   │   • Phân bổ theo tỷ lệ PE[CDT1] / Σ PE          │
   └─────────────────────────────────────────────────┘
                       │
                       ▼
        [PE_Split_T3_*.xlsm] (đã pre-allocate)
                       │
                       ▼
                Pipeline APR-S (auto)
```

##### 5.7. Khuyến nghị tự động hóa (future improvement)

- Đưa logic này vào pipeline như một bước trung gian giữa input upload và `APRtoACA`:
  - Thêm sheet `PM_Split_Adjusted` lưu kết quả Direct + Pro-rata để audit.
  - Kiểm tra invariant: `PM_Total = Σ(PE_allocated)` cho từng KRF.
  - Cảnh báo nếu KRF có PM nhưng PE thiếu CDT1 breakdown.

---

### 2.7 OTH — AVHR + COS-OPS-OTH

Bao gồm 2 cost block không thuộc nhóm GAC:

| KRF mới | HDCode cũ (trong PE_Split) | KR path | Vai trò | PL |
|---|---|---|---|---|
| **AVHR** (`OTMC \| Other Marketing Cost`, `BRC \| Branding Cost` non-GAC, …) | `OTMC`, các budget marketing không thuộc OMC | `KRF-BAC-OPX-CAC-MAC-OTH` | Chi phí marketing không phải OMC | PL6 direct + PL7 HQ × PBC |
| **COS-OPS-OTH** (`CSO \| Service Cost - Other`, `OPO \| Operating - Other`) | `CSO`, `OPO` | `KRF-BAC-OPX-COS-OPS-OTH` | Chi phí Operations khác (không phải TESE/PPS) | PL5 direct + PL5 HQ × PBIS |

#### 1. Nguồn dữ liệu — Cùng từ PE-Split

| File | Sheet |
|---|---|
| `PE_Split_T3_*.xlsm` | `PE-Split` |

#### 2. Cột lấy data — Giống GAC (mục 2.6)

Budget Code filter:
- AVHR → budget có KR map đến `KRF-BAC-OPX-CAC-MAC-OTH`
- COS-OPS-OTH → budget có KR map đến `KRF-BAC-OPX-COS-OPS-OTH`

#### 3. Luồng tính toán

```
PE-Split
   ↓ Mapper + PD530 resolve KR
   ↓ Aggregate
APR4120-NHR-PLA
   ↓ PD221 SUMIFS
PD221:
   ├─ AVHR block (KRF-BAC-OPX-CAC-MAC-OTH)
   └─ COS-OPS-OTH block (KRF-BAC-OPX-COS-OPS-OTH)

   ↓ Engine
PL5 trừ COS-OPS-OTH.alloc (direct + HQ × PBIS)
PL6 trừ AVHR.direct  [HQ kept cho PL7]
PL7 trừ AVHR.HQ × PBC
```

#### 4. Sơ đồ

```
[PE_Split.xlsm]
     │
     ▼
[APR4120-NHR-PLA]
     │
     ├──→ AVHR rows → PL6 direct + PL7 HQ × PBC
     │
     └──→ COS-OPS-OTH rows → PL5 (direct + HQ × PBIS)
```

---

## Phần III — Allocation Engine: PL2 → PL7

### 3.1 Nguồn dữ liệu Engine sử dụng

Engine **không đọc RAW** — chỉ đọc các sheet đã được pipeline build sẵn:

| Source | Vai trò |
|---|---|
| **PD221** (in-memory sheet) | Chứa toàn bộ cost blocks (GI, OMC, TESE, PPS, COMP, GAC, OTH, CPX...) đã aggregate theo KR + CDT1 |
| **Driver_Allocation.xlsx** *(optional)* | HC (Headcount) + PBIS + PBCP per period |
| **PPR-NOEM** *(fallback)* | HC từ HR_Data nếu không có Driver file |

### 3.2 Cách Engine lookup data

Engine match rows trong PD221 theo **KR path** (chuỗi BAC-OPX-...). Ví dụ:

- Đọc OMC: tìm rows có KR1=BAC, KR2=OPX, KR3=CAC, KR4=MAC, KR5=OMC, KR6 trống
- Đọc TESE: tìm rows có KR5=TESE, KR6 trống (lấy aggregate, không lấy sub-cat)
- Đọc COMP: tìm rows KR4=COMP, HR2 trống (lấy aggregate, không lấy SAL/INS/PIT riêng)

Mỗi cost block tách thành 2 phần theo CDT1:

| Loại CDT1 | Phân loại |
|---|---|
| TER, AST, SMI, VIS | **direct** — chi phí trực tiếp của venture |
| SAP, HQ1, HQ2, MGM | **HQ pool** — chi phí trung tâm cần redistribute |

### 3.3 Input → Output Engine

**Input:**
- 1× PD221 sheet (cost data đã aggregate, period values)
- 1× Driver_Allocation.xlsx (HC + PBIS + PBCP per period)

**Output:**
- 4 ventures × 6 PL levels = **24 giá trị** per period
- × 203 periods (M2007 → Y30) = **4,872 cells** total
- Fill vào PD221 PRM-PL2..PL7 leaf rows (KRCodeFull = KRF-PRM-...-PL{n})

### 3.4 Sơ đồ waterfall PL2 → PL7

```
                 ┌─────────────┐
                 │     GI      │  Revenue cho 4 ventures
                 └──────┬──────┘
                        │
                   ▼ subtract:
                   OMC.direct + CAC-OTH.direct
                   [HQ pool 2 cost blocks GIỮ cho PL6]
                        │
                 ┌──────▼──────┐
                 │     PL2     │  Profit Before HR, After Marketing
                 └──────┬──────┘
                        │
                   ▼ subtract:
                   TESE.direct + TESE.HQ × PBIS
                        │
                 ┌──────▼──────┐
                 │     PL3     │  Profit After Tech Services
                 └──────┬──────┘
                        │
                   ▼ subtract:
                   PPS.direct  [HQ pool DROPPED — vanish]
                        │
                 ┌──────▼──────┐
                 │     PL4     │  Profit After Partner Profit Share
                 └──────┬──────┘
                        │
                   ▼ subtract:
                   COMP.direct + COMP.HQ × PBC
                   COS-OPS-OTH.direct + COS-OPS-OTH.HQ × PBIS
                        │
                 ┌──────▼──────┐
                 │     PL5     │  Profit After HR (Compensation)
                 └──────┬──────┘
                        │
                   ▼ subtract:
                   venture-direct of (AVHR + GAC family + CPX family)
                   + (OMC + CAC-OTH).HQ × PBC ← carry-over from PL2
                        │
                 ┌──────▼──────┐
                 │     PL6     │  Profit After All Venture OpEx
                 └──────┬──────┘
                        │
                   ▼ subtract:
                   AVHR.HQ × PBC
                   RNT.HQ × PBR
                   GAC_other.HQ × PBC
                   CPX.HQ × PBC
                        │
                 ┌──────▼──────┐
                 │  PL7 (EBT)  │  Earnings Before Tax
                 └─────────────┘
```

### 3.5 Logic chi tiết per PL + Drivers

#### Driver definitions

| Driver | Ý nghĩa | Cách tính |
|---|---|---|
| **PBC** | Per-headCount (theo nhân sự) | HC[venture] / Σ HC tất cả ventures |
| **PBR** | Per-headcount HN-only | Tương tự PBC nhưng venture ở SG được 0 (RNT context: SG có văn phòng riêng) |
| **PBIS** | Per-installation share | Đọc trực tiếp từ Driver_Allocation.xlsx, fallback PBC |
| **PBCP** | Per-click/per-impression | Đọc Driver_Allocation, fallback PBC |
| **PNL** | Drop (vanish) | HQ pool BIẾN MẤT khỏi waterfall (Profit & Loss not redistributed) |
| **TT** | Total (Kept aside) | HQ pool không redistribute ngay — chuyển sang PL cuối |

#### Công thức chi tiết per PL

**PL2 = GI − OMC.direct − CAC-OTH.direct**
- 4 venture rows nhận engine compute
- HQ pool của OMC + CAC-OTH **giữ lại** chuyển sang PL6

**PL3 = PL2 − [TESE.direct + TESE.HQ × PBIS_share]**
- TESE HQ pool được redistribute via PBIS (Per-Installation)
- Nếu PBIS rỗng → fallback PBC
- AST có thể nhận phần lớn nếu installations chính ở AST

**PL4 = PL3 − PPS.direct**
- HQ pool của PPS **bị drop** (PNL convention)
- Lý do: PPS là partner profit share — không có concept HQ allocation

**PL5 = PL4 − COMP.alloc − COS-OPS-OTH.alloc**
- COMP.alloc = COMP.direct + COMP.HQ × PBC
- COS-OPS-OTH.alloc = COS-OPS-OTH.direct + COS-OPS-OTH.HQ × PBIS

**PL6 = PL5 − venture_direct(AVHR + GAC family + CPX family) − (OMC + CAC-OTH).HQ × PBC**
- Venture direct trừ trực tiếp (4 ventures)
- HQ pool của AVHR/GAC/CPX **giữ lại** cho PL7
- (OMC + CAC-OTH).HQ pool đến đây redistribute (carry-over từ PL2)

**PL7 = PL6 − Σ HQ redistribute (4 nguồn)**
- AVHR.HQ × PBC
- RNT.HQ × PBR (chỉ HN, SG = 0)
- GAC_other.HQ × PBC (= BRC + CUL + REC + TRA + GAC-MGM-OTH + GAC-OTH)
- CPX.HQ × PBC (6 sub-blocks: PAR + INF-OTH + INF-SET + BIZ + DEV + OTH)

---

## Phần IV — Phụ lục

### 4.1 Driver definitions (tóm tắt)

| Driver | Nguồn | Áp dụng cho HQ pool của |
|---|---|---|
| PBC | HC tính từ Driver_Allocation hoặc PPR-NOEM | COMP, AVHR, GAC-others, CPX, OMC, CAC-OTH |
| PBR | HC tính HN-only | RNT (chỉ HN-based ventures) |
| PBIS | Driver_Allocation.xlsx | TESE, COS-OPS-OTH |
| PBCP | Driver_Allocation.xlsx | (reserved — chưa dùng trong v1.2) |
| PNL | (n/a) | PPS, OMC HQ (cũ — đã đổi sang PBC), CPX HQ |
| TT | (n/a) | AVHR+GAC+CPX direct ở PL6 |

### 4.2 Quick reference: KR codes

#### Income (PL2 numerator)

| KR | Cost block |
|---|---|
| KRF-GI-GI-GI | Gross Inflow (Revenue) |

#### Operating expenses (BAC-OPX)

| KR | Cost block | PL trừ |
|---|---|---|
| KRF-BAC-OPX-CAC-MAC-OMC | Online Marketing Cost | PL2 |
| KRF-BAC-OPX-CAC-OTH | CAC - Other | PL2 |
| KRF-BAC-OPX-CAC-MAC-OTH | AVHR (Marketing Other) | PL6 |
| KRF-BAC-OPX-COS-OPS-TESE | Tech Service (aggregate) | PL3 |
| KRF-BAC-OPX-COS-OPS-TESE-SERV | Server Cost | (sub-cat) |
| KRF-BAC-OPX-COS-OPS-TESE-LIC | License Cost | (sub-cat) |
| KRF-BAC-OPX-COS-OPS-TESE-API | API Cost | (sub-cat) |
| KRF-BAC-OPX-COS-OPS-PPS | Partner Profit Share | PL4 |
| KRF-BAC-OPX-COS-OPS-OTH | COS-OPS Other | PL5 |
| KRF-BAC-OPX-GAC-FAC-RNT | Office Rental | PL6/PL7 |
| KRF-BAC-OPX-GAC-MGM-BRC | Branding | PL6/PL7 |
| KRF-BAC-OPX-GAC-MGM-CUL | Culture Activities | PL6/PL7 |
| KRF-BAC-OPX-GAC-MGM-REC | Recruitment | PL6/PL7 |
| KRF-BAC-OPX-GAC-MGM-TRA | Travel | PL6/PL7 |
| KRF-BAC-OPX-GAC-MGM-OTH | GAC-MGM Other | PL6/PL7 |
| KRF-BAC-OPX-GAC-OTH | GAC parent Other | PL6/PL7 |

#### Compensation (BAC-OTH)

| KR | Cost block | PL |
|---|---|---|
| KRF-BAC-OTH-OTH-COMP | Staff Compensation (SAL+INS+PIT+BON aggregate) | PL5 |

#### Capital Expense (BAC-CPX)

| KR | Cost block | PL |
|---|---|---|
| KRF-BAC-CPX-CPX-PAR | Partnership Development | PL7 (HQ) |
| KRF-BAC-CPX-CPX-INF-OTH | Infrastructure Other | PL7 (HQ) |
| KRF-BAC-CPX-CPX-INF-SET | Office Setup Fee | PL7 (HQ) |
| KRF-BAC-CPX-CPX-BIZ | Biz Development | PL7 (HQ) |
| KRF-BAC-CPX-CPX-DEV | Development (Build Apps) | PL7 (HQ) |
| KRF-BAC-CPX-CPX-OTH | CPX Other | PL7 (HQ) |

#### Profit Margin (PRM) — Output rows

| KR | Description | Row range trong PD221 |
|---|---|---|
| KRF-PRM-BHR-AOMC-PL2 | PL2 — After Marketing | R18019-18029 |
| KRF-PRM-BHR-ATESE-PL3 | PL3 — After Tech Services | R19105-19115 |
| KRF-PRM-BHR-APPS-PL4 | PL4 — After Partner Profit Share | R19121-19131 |
| KRF-PRM-AHR-ABON-PL5 | PL5 — After Staff (Compensation) | R19137-19147 |
| KRF-PRM-AHR-AVHR-PL6 | PL6 — After All Venture Cost | R19152-19162 |
| KRF-PRM-AINT-EBT-PL7 | PL7 — EBT (Earnings Before Tax) | R19169-19179 |

---

*Document version 1.0 · Generated 2026-05-20 · APR-S Pipeline v1.2*

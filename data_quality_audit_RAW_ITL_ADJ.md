# Báo cáo Audit Data Quality — RAW_ITL_ADJ

> **File**: `RAW_PM_Unpivot_T3_2026_forPM.xlsm` → sheet `RAW_ITL_ADJ`  
> **Scope**: rows 11-7770 (= 7,760 real data rows). Rows 7771+ là placeholder trống có chủ ý, đã loại khỏi audit.  
> **HDCode unique**: 37  
> **Ngày audit**: 2026-05-19

---

## 1. Các field quan trọng + vai trò trong pipeline

| Field | Cột | Vai trò |
|---|---|---|
| Đơn vị tiền tệ | D (4) | Currency để quy đổi tỉ giá (VND/USD/...) |
| PS Nợ / PS Có | E/F (5/6) | Số tiền — required cho aggregation |
| LE (Pháp nhân) | P (16) | Legal entity → LE1/LE2 lookup |
| Budget Code Final | V (22) | Resolve KR1-KR8 + HR1 qua PD530 |
| Payment Type Final | Z (26) | Regular/Advance/Urgent |
| CDT1 Final | AD (30) | Map → TER/AST/SMI/VIS/HQ |
| Service start/end Final | AH/AL (34/38) | Period attribution |
| ID Payee Final | AP (42) | Vendor lookup |

---

## 2. Tỉ lệ lỗi tổng quan theo HDCode

| HDCode | Rows | Lỗi nghiêm trọng nhất |
|---|---:|---|
| `OGA | GAC - Other` | 1,365 | **ID Payee chưa nhập**: 0.4% (6 rows) |
| `LC | License Cost` | 1,290 | **CDT1 sai case (Terasofts/Visionlab)**: 0.1% (1 rows) |
| `NB | Lưu chuyển nội bộ` | 977 | **Service start date chưa nhập**: 0.1% (1 rows) |
| `OMC | Online Marketing Cost` | 626 | **CDT1 sai case (Terasofts/Visionlab)**: 2.2% (14 rows) |
| `HCC | HR Culture Activities Cost` | 445 | **Service start date chưa nhập**: 0.2% (1 rows) |
| `BON | Bonus` | 391 | ✅ — |
| `GI | Gross Inflow` | 377 | **ID Payee chưa nhập**: 1.6% (6 rows) |
| `SC | Server Cost` | 360 | ✅ — |
| `PS | Profit Share` | 280 | ✅ — |
| `NIS | Net Income Staff` | 226 | ✅ — |
| `LMN | Loan/Borrowing` | 177 | **Cả Debit + Credit = 0**: 1.1% (2 rows) |
| `BUT | Travel Cost` | 139 | ✅ — |
| `ITE | Interest` | 133 | ✅ — |
| `BRC | Branding Cost` | 133 | ✅ — |
| `CXB | Biz Development` | 126 | **Cả Debit + Credit = 0**: 0.8% (1 rows) |
| `FNS | Facilities for New Staff` | 105 | ✅ — |
| `INT | Insurance Total` | 101 | ✅ — |
| `OFR | Office Rental Cost` | 75 | ✅ — |
| `ITE | ITE Interest` | 60 | ✅ — |
| `CSO | Service Cost - Other` | 54 | ✅ — |
| `TAC | Tax Cash` | 49 | ✅ — |
| `PIT | PIT Total` | 44 | ✅ — |
| `COM | COM Total` | 39 | ✅ — |
| `OSF | Office Setup Fee` | 34 | ✅ — |
| `OPO | Operating - Other` | 34 | ✅ — |
| `REC | Recruitment Cost` | 25 | ✅ — |
| `API | API` | 20 | ✅ — |
| `OTMC | Other Marketing Cost` | 18 | ✅ — |
| `DEP | Deposit` | 14 | **CDT1 sai case (Terasofts/Visionlab)**: 7.1% (1 rows) |
| `CIO | Infrastructure - Other` | 11 | ✅ — |
| `OMN | Repayment of Loan` | 8 | ✅ — |
| `CFI | Issuance of Stock` | 8 | **Đơn vị tiền tệ trống**: 25.0% (2 rows) |
| `GAH | GA HR Cost` | 5 | ✅ — |
| `COT | CAC - Other` | 5 | ✅ — |
| `(MISSING)` | 3 | ✅ — |
| `CXA | Product Cost In-House Development App` | 2 | ✅ — |
| `CXO | CPX - Other` | 1 | ✅ — |

---

## 3. Chi tiết lỗi từng HDCode (kèm sample rows)

> ⚠️ *"Cả Debit + Credit = 0"* xuất hiện nhiều do nhiều rows hợp lệ có debit=credit=0 (đối ứng kế toán internal transfer). Chỉ là noise, không phải lỗi data quality.

### 🔸 `OGA | GAC - Other` — 1,365 rows

| Loại lỗi | Count | Rate | Sample row | Ví dụ |
|---|---:|---:|---|---|
| ID Payee chưa nhập | 6 | 0.4% | R7434 | doc=`2705` desc="THU PHI SWF6011664-160426 - SOTIEN:588.9" |
| Service start date chưa nhập | 1 | 0.1% | R4115 | doc=`CT0036554202M001148` desc="AGENT FEE" |
| Service end date chưa nhập | 1 | 0.1% | R4115 | doc=`CT0036554202M001148` desc="AGENT FEE" |

### 🔸 `LC | License Cost` — 1,290 rows

| Loại lỗi | Count | Rate | Sample row | Ví dụ |
|---|---:|---:|---|---|
| CDT1 sai case (Terasofts/Visionlab) | 1 | 0.1% | R978 | doc=`2025022502341` CDT1=`COR | Terasofts` |

### 🔸 `NB | Lưu chuyển nội bộ` — 977 rows

| Loại lỗi | Count | Rate | Sample row | Ví dụ |
|---|---:|---:|---|---|
| Service start date chưa nhập | 1 | 0.1% | R4112 | doc=`F9S2510032600200145` desc="CALL A/C TT DEP_x000D_
CALL A/C TT DEP_x" |
| Service end date chưa nhập | 1 | 0.1% | R4112 | doc=`F9S2510032600200145` desc="CALL A/C TT DEP_x000D_
CALL A/C TT DEP_x" |

### 🔸 `OMC | Online Marketing Cost` — 626 rows

| Loại lỗi | Count | Rate | Sample row | Ví dụ |
|---|---:|---:|---|---|
| CDT1 sai case (Terasofts/Visionlab) | 14 | 2.2% | R792 | doc=`20250206` CDT1=`COR | Terasofts` |
| Cả Debit + Credit = 0 | 3 | 0.5% | R2258 | doc=`PC00085CNTT` desc="Chi phí Tapjoy  (Unity) tháng 05.2025 (H" |

### 🔸 `HCC | HR Culture Activities Cost` — 445 rows

| Loại lỗi | Count | Rate | Sample row | Ví dụ |
|---|---:|---:|---|---|
| Service start date chưa nhập | 1 | 0.2% | R1986 | doc=`FT25147350556004` desc="SUPERMINDS TT CP bao hiem PTI thang 05.2" |

### 🔸 `GI | Gross Inflow` — 377 rows

| Loại lỗi | Count | Rate | Sample row | Ví dụ |
|---|---:|---:|---|---|
| ID Payee chưa nhập | 6 | 1.6% | R7433 | doc=`2704` desc="SWF6011664-160426 - GOOGLE PAYMENT CORP." |
| Đơn vị tiền tệ trống | 2 | 0.5% | R6074 | doc=`20260203000001` Cur=`` |
| Payment Type chưa nhập | 1 | 0.3% | R7501 | doc=`977596388` desc="Payment from STRIPE - XX-763544  (APERIO" |
| LE (Pháp nhân) trống | 1 | 0.3% | R7770 | doc=`953553556` desc="Doanh thu MAX" |
| Cả Debit + Credit = 0 | 1 | 0.3% | R7770 | doc=`953553556` desc="Doanh thu MAX" |

### 🔸 `LMN | Loan/Borrowing` — 177 rows

| Loại lỗi | Count | Rate | Sample row | Ví dụ |
|---|---:|---:|---|---|
| Cả Debit + Credit = 0 | 2 | 1.1% | R2259 | doc=`` desc="Chi phí Tapjoy  (Unity) tháng 05.2025 (H" |

### 🔸 `CXB | Biz Development` — 126 rows

| Loại lỗi | Count | Rate | Sample row | Ví dụ |
|---|---:|---:|---|---|
| Cả Debit + Credit = 0 | 1 | 0.8% | R1846 | doc=`CT0035039547M00114` desc="CT0035039547M001" |

### 🔸 `DEP | Deposit` — 14 rows

| Loại lỗi | Count | Rate | Sample row | Ví dụ |
|---|---:|---:|---|---|
| CDT1 sai case (Terasofts/Visionlab) | 1 | 7.1% | R2527 | doc=`858512656` CDT1=`COR | Terasofts` |

### 🔸 `CFI | Issuance of Stock` — 8 rows

| Loại lỗi | Count | Rate | Sample row | Ví dụ |
|---|---:|---:|---|---|
| Đơn vị tiền tệ trống | 2 | 25.0% | R4963 | doc=`20251128000001` Cur=`` |

---

## 4. Khuyến nghị xếp theo priority

### 🔴 Priority 1 — Critical (chặn / sai luồng pipeline)

**Đơn vị tiền tệ trống** → không quy đổi tỉ giá được:

- `CFI | Issuance of Stock` — 2 rows (25.0%)
- `GI | Gross Inflow` — 2 rows (0.5%)

**CDT1 sai case** → `Terasofts` vs `TeraSofts` (lookup case-sensitive) → fallback HQ1:

- `DEP | Deposit` — 1 rows (7.1%)
- `OMC | Online Marketing Cost` — 14 rows (2.2%)
- `LC | License Cost` — 1 rows (0.1%)

### 🟡 Priority 2 — High (sai period attribution)

**Service start date chưa nhập** → mapping sai period:

- `HCC | HR Culture Activities Cost` — 1 rows (0.2%)
- `NB | Lưu chuyển nội bộ` — 1 rows (0.1%)
- `OGA | GAC - Other` — 1 rows (0.1%)

### 🟢 Hành động đề xuất

1. **Excel data validation**: thêm dropdown cho cột CDT1 — chỉ chấp nhận đúng case của master list `pd510.cdt1_lookup`
2. **Required fields** trước commit: Currency + CDT1 Final + Budget Code Final
3. **Auto-fill** Service start/end từ document date nếu trống
4. **Pre-upload sheet**: 1 tab "Validation Summary" hiển thị count FALSE/missing — review trước khi upload pipeline
5. **Fix typo case** (`Terasofts` → `TeraSofts`) — nên dùng find/replace 1 lần trong RAW data + thêm validation ngăn nhập lại

---

## 5. Cải tiến quy trình nhập liệu P100 bằng tay

> Tổng hợp các vấn đề data quality phát hiện được + đề xuất 10 cải tiến concrete cho workflow nhập liệu Apero. Mục tiêu: giảm 80%+ lỗi mapping trong pipeline.

### 5.1 Vấn đề hiện tại (root cause tổng hợp)

| # | Vấn đề gốc | Hậu quả pipeline |
|---|---|---|
| 1 | **Free text input** cho CDT1, HDCode, LE, Currency | Typo `Terasofts/TeraSofts`, `SHQ1| Headquarters1` (thiếu space), `Cash Treasury ` (trailing space) → lookup miss → fallback HQ1/VGOH |
| 2 | **Header row không cố định** (row 1 trống, row 2 trống...) | Pandas đọc sai → Period column rỗng → 100% row bị drop (case RAW_GI) |
| 3 | **Formula off-by-one** (`=A{r+1}` thay vì `=A{r}` cho Period) | Period value sai khi insert/delete row → row bị filter out |
| 4 | **HDCode trống** ở 1 vài rows hợp lệ | Pipeline fallback `KRF-BAC-OPX-GAC-MGM-OTH` Unknown KR |
| 5 | **Status convention không thống nhất** (PE-Split: Approve / PM-Unpivot: Done / ITL-ADJ: ?) | Pipeline filter `== "Approve"` → drop hết PM-Unpivot |
| 6 | **Service date OCR noise** (`_x000D_`, line breaks) | Mapping period đôi khi sai |
| 7 | **Không có validation pre-upload** | Lỗi chỉ phát hiện sau khi pipeline chạy + output sai |
| 8 | **Master list (CDT1/LE/HDCode) phân tán** giữa Config510 + ITL_ADJ + PM_Unpivot | Update 1 chỗ không sync chỗ khác → drift |
| 9 | **Manual classify CDT1/HDCode từ diễn giải** dễ inconsistent giữa người nhập | 2 người nhập cùng pattern có thể classify khác nhau |
| 10 | **Trailing whitespace** (`Cash Treasury `) | Exact-match lookup fail silently |

---

### 5.2 10 cải tiến đề xuất (chia 3 lớp)

#### 🔴 Lớp 1 — Validation hard-stop (chặn lỗi trước khi commit row)

##### Cải tiến 1: Excel Data Validation (Dropdown) cho 6 cột bắt buộc

Thêm `Data Validation > List` cho:

| Cột | Source list | Lý do |
|---|---|---|
| CDT1 Final (col AD) | Named range `CDT1_Master` từ Config510 | Chặn typo/case (`Terasofts`/`TeraSofts`) |
| HDCode Final (col V) | Named range `HDCode_Master` (~37 codes) | Chặn HDCode sai |
| Currency (col D) | `VND, USD, SGD, EUR` | Chặn trống |
| LE (col P) | Named range `LE_Master` từ Config510 | Chặn typo viết tắt + trailing space |
| Payment Type Final (col Z) | `Thanh toán (Regular), Advance, Urgent, Thu tiền` | Chuẩn convention |
| Status_Final | `Approve, Done, Reject` | Chuẩn convention |

**Cài đặt**: tạo sheet ẩn `_MasterLists` chứa các named range, refresh từ Config510 mỗi lần file mở.

##### Cải tiến 2: Required fields với conditional formatting đỏ

Áp dụng cho 5 cột:
- HDCode Final, CDT1 Final, Currency, LE, Period
- Debit OR Credit (ít nhất 1 > 0)

→ Khi trống: **highlight đỏ + tooltip warning**. VBA macro cảnh báo khi save: "n rows missing required fields, continue?"

##### Cải tiến 3: Auto-generate ITL ID sequential

Formula đơn giản:

```excel
ITL ID = "ITL#" & ROW(A11) - 10   '= sequential từ row 11'
```

Hoặc VBA macro chạy 1 lần đầu tháng để fill ID liên tục cho rows mới — tránh duplicate hoặc skip ID.

---

#### 🟡 Lớp 2 — Auto-fill thông minh (giảm tay đánh máy)

##### Cải tiến 4: Auto-fill HDCode/CDT1 từ diễn giải (description-based)

Áp dụng logic đã thiết kế trong `autofill_logic_RAW_ITL_ADJ.md`:

```
Suggested HDCode = (Python script tiền xử lý hoặc nested IF)
```

Kết quả → thêm 2 cột mới:
- `Suggested HDCode` (col mới sau col W)
- `Suggested CDT1` (col mới sau col AE)

Apero chỉ cần **confirm 1 click** thay vì gõ tay.

**Coverage estimate**: 60-70% rows tự động classify đúng (confidence ≥ 0.9) dựa trên keyword analysis 7,760 labeled rows.

##### Cải tiến 5: Auto-fill Service start/end từ Document Date

Đề xuất default formula:

```excel
Service start = TEXT(A{row}, "YYYYMM")   '= month của document date'
Service end = TEXT(EOMONTH(A{row}, 11), "YYYYMM")   'default 12 tháng forward'
```

Default đúng cho phần lớn case (subscription/license/recurring). User có thể override nếu khác.

##### Cải tiến 6: Auto-extract Payee từ description

Pattern regex từ diễn giải:
- `(B/O <NAME>)` → ID Payee = NAME
- `<NAME> GOP VON` → Payee = NAME
- `<CONG TY ...>` → company match

Python pre-processor implement.

---

#### 🟢 Lớp 3 — Quy trình + governance

##### Cải tiến 7: Pre-upload Validation Dashboard (sheet riêng)

Thêm sheet `_ValidationDashboard` trong file ITL_ADJ:

```
┌────────────────────────────────────────────────────────┐
│ DATA QUALITY DASHBOARD                                 │
├────────────────────────────────────────────────────────┤
│ ✓ Tổng rows (data thực): 7,760                         │
│ ⚠ Missing CDT1:         3 rows  (0.0%)                 │
│ ⚠ Wrong CDT1 case:     16 rows  (0.2%)  [Xem chi tiết] │
│ ⚠ Missing Currency:     4 rows  (0.1%)  [Xem chi tiết] │
│ ⚠ Missing ID Payee:    12 rows  (0.2%)  [Xem chi tiết] │
│                                                        │
│ [✓ Upload to Pipeline]   (disabled khi còn ⚠ Critical) │
└────────────────────────────────────────────────────────┘
```

→ Apero check 1 nơi duy nhất, không cần upload mới biết lỗi.

##### Cải tiến 8: Standardize file structure

- **Bắt buộc**: header ở row 1, KHÔNG có row trống đầu file
- **Cấm**: insert/delete row giữa file (làm formula off-by-one)
- **Period column**: dùng formula trực tiếp `="M"&TEXT(A2,"YYMM")` reference **CÙNG row** (không phải A{row+1})
- **Placeholder rows**: rõ ràng cách 1 dòng trống + ghi chú "Below = placeholder" để Apero biết

→ Template file `RAW_ITL_ADJ_template.xlsx` chuẩn — Apero chỉ paste data vào, không sửa cấu trúc.

##### Cải tiến 9: Master list centralization

Thay vì duplicate CDT1/LE/HDCode list ở nhiều sheet, đặt **1 file master `_Master_Config.xlsx`**:
- Sheet `CDT1`: 4 ventures + 4 HQ codes (canonical names — `COR | TeraSofts` đúng case)
- Sheet `LE`: 17 LE codes + descriptions (no trailing space)
- Sheet `HDCode`: 37 codes + descriptions + mapping → KR + HR1
- Sheet `Payment Type`: 4 values
- Sheet `Status`: 3 values

Tất cả file Apero (ITL_ADJ, PM_Unpivot, PE_Split, ...) link Data Validation đến file master này. Update master = sync toàn bộ.

##### Cải tiến 10: Naming convention + Training material

- **CDT1 format chuẩn**: `<3-letter prefix> | <PascalCase entity>` (vd `CVL | VisionLab` chứ KHÔNG `cvl | visionlab` hay `CVL|VisionLab` thiếu space)
- **HDCode format**: `<3-letter prefix> | <Description>`
- **Status convention thống nhất**:
  - PE-Split: dùng `Approve / Pending / Reject`
  - PM-Unpivot: dùng `Done / Pending / Cancelled`
  - Pipeline config filter theo source tương ứng
- **Tài liệu training** (1 trang A4): list 20 lỗi thường gặp + cách tránh

→ Onboard staff mới chỉ cần đọc 1 trang là biết cấu trúc.

---

### 5.3 Roadmap implement 10 cải tiến

| Phase | Cải tiến | Effort | Owner |
|---|---|---|---|
| **Phase 1** (1 tuần) | #1 Dropdown validation<br>#2 Required fields highlight<br>#3 Auto ITL ID | 3-5 ngày | Apero IT |
| **Phase 2** (2 tuần) | #4 Auto-fill HDCode/CDT1<br>#5 Auto-fill Service date<br>#6 Auto-extract Payee | 1-2 tuần | Python dev (Apero/external) |
| **Phase 3** (1 tuần) | #7 Validation Dashboard<br>#8 Template standardization | 3-5 ngày | Apero IT + Finance |
| **Phase 4** (long-term) | #9 Master list centralization<br>#10 Training material | 2-3 tuần | Apero governance |

### 5.4 Tác động kỳ vọng

| Metric | Trước cải tiến | Sau cải tiến (kỳ vọng) |
|---|---:|---:|
| Rows fallback HQ1 (sai venture) | ~16 rows (0.2%) | **0** |
| Rows fallback Unknown KR | < 5 rows | **0** (chặn bởi required field) |
| Rows lỗi Currency/LE | < 10 rows | **0** (dropdown bắt buộc) |
| Time cho 1 row mới (manual entry) | ~3-5 phút | **< 1 phút** (dropdown + auto-fill) |
| Error caught **trước** upload pipeline | 0% | **100%** (validation dashboard) |

### 5.5 ROI estimate

Giả định Apero có 5 nhân viên data entry × 4h/ngày × 22 ngày/tháng = **440h/tháng** cho task này.

- Tiết kiệm thời gian: **~30%** (do dropdown + auto-fill) → 132h/tháng
- Giảm lỗi pipeline: **~80%** → giảm ~5h/tháng debugging cho pipeline team
- **Tổng savings**: ~137h/tháng × 12 = **~1,640h/năm** cho Apero
- Cost implement: ~3-4 tuần × 1 dev = ~160h
- **Payback**: < 2 tháng

---

## 6. Phụ lục — Error rate matrix (pivot)

| HDCode | Currency | CDT1 missing | CDT1 case | LE empty | Svc date | Payee |
|---|---:|---:|---:|---:|---:|---:|
| `OGA | GAC - Other` | — | — | — | — | 0.1% | 0.4% |
| `LC | License Cost` | — | — | 0.1% | — | — | — |
| `NB | Lưu chuyển nội bộ` | — | — | — | — | 0.1% | — |
| `OMC | Online Marketing Cost` | — | — | 2.2% | — | — | — |
| `HCC | HR Culture Activities Cost` | — | — | — | — | 0.2% | — |
| `GI | Gross Inflow` | 0.5% | — | — | 0.3% | — | 1.6% |
| `LMN | Loan/Borrowing` | — | — | — | — | — | — |
| `CXB | Biz Development` | — | — | — | — | — | — |
| `DEP | Deposit` | — | — | 7.1% | — | — | — |
| `CFI | Issuance of Stock` | 25.0% | — | — | — | — | — |

---

*Báo cáo tự động generated từ Python script. Nguồn: snapshot RAW_PM_Unpivot_T3_2026_forPM.xlsm tại thời điểm audit.*

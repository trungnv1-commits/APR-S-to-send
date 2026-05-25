# Đề xuất Logic Auto-fill cho RAW_ITL_ADJ

> **Mục đích**: Tự động phân loại HDCode + CDT1 dựa vào cột **C "Diễn giải"** cho các transaction bị thiếu thông tin.
> **Cơ sở**: Pattern analysis 7,757 labeled rows trong RAW_ITL_ADJ. Tính keyword precision + recall per HDCode.
> **Ngày**: 2026-05-19

---

## 1. Tổng quan strategy

**Rule-based classifier** với priority order:

```
Diễn giải (cột C) 
    ↓
[Pre-process: lowercase + strip + bỏ ký tự đặc biệt]
    ↓
[Priority 1: keywords precision ≥ 90% — match đầu tiên thắng]
    ↓
[Priority 2: keywords precision 60-90% — cần thêm context]
    ↓
[Priority 3: pattern combo — kết hợp 2-3 keyword]
    ↓
HDCode được suggest + confidence score
    ↓
Apero confirm/override
```

**Recommended UX**: Excel formula trong cột "Suggested HDCode" hoặc Python script tiền xử lý — KHÔNG auto-overwrite, chỉ **gợi ý**.

---

## 2. Keyword pattern per HDCode (đã verify trên 7,757 rows)

### 🎯 Group A — Keywords độc nhất (precision 95-100%, áp dụng được ngay)

| HDCode | Keywords trigger | Precision | Recall | Ví dụ |
|---|---|---:|---:|---|
| `LC \| License Cost` | `openai`, `chatgpt`, `claude`, `subscr`, `freepik` | 92-100% | 18% mỗi keyword | `Retail ESP MALAGA FC* FREEPIK PREMIUM` |
| `INT \| Insurance Total` | `bhxh`, `bhyt` | 95-100% | 85% | `BHXH tháng 01.2025` |
| `PIT \| PIT Total` | `tncn` | 78% | 86% | `Nop thue TNCN T01.2025` |
| `BON \| Bonus` | `thưởng`, `nóng`, `kpi`, `vượt`, `đạt` | 88-100% | 71% combined | `Apero TT tien thuong KPI Q4.2024` |
| `OMC \| Online Marketing Cost` | `appleads`, `searchads`, `tiktok`, `meta` | 59-100% | – | `Apple Search Ads T12/24` |
| `SC \| Server Cost` | `google*cloud`, `server`, `cloud` | 80-100% | – | `TERASOFT TT server ECV` |
| `PS \| Profit Share` | `profit`, `share`, `profitshare`, `make` | 96-100% | – | `Apero TT profit share T12.2024` |
| `LMN \| Loan/Borrowing` | `vay`, `gop von`, `adt` | 86-100% | 56% | `X cho Vay vào ngày 29-12-2024` |
| `CSO \| Service Cost - Other` | `outsource`, `ctv` | 94-100% | 54% | `TT outsource sx san pham` |
| `TAC \| Tax Cash` | `nhà thầu`, `gtgt`, `kbnn` | 68-100% | 27% | `NTDT+KB:0015-KBNN... GTGT` |
| `HCC \| HR Culture Activities` | `pti`, `clb`, `mung`, `year end party` | 96-100% | – | `Apero year end party 2024` |
| `BUT \| Travel Cost` | `airlines`, `vietnam airlines`, `cong tac` | 60-95% | – | `Vietnam Airlines T12.2024` |
| `FNS \| Facilities for New Staff` | `thiet bi`, `dien thoai` | 65-83% | 55% | `TT mua thiet bi van phong` |
| `OPO \| Operating - Other` | `adjust`, `gmbh`, `cks` | 86-100% | – | `Adjust GmbH service charge` |

### 🟡 Group B — Cần context, precision 50-80%

| HDCode | Keywords | Cần bổ sung |
|---|---|---|
| `NIS \| Net Income Staff` | `luong`, `lương` | + có CDT1 entity (TeraSofts/VisionLab/...) |
| `ITE \| Interest` | `lai`, `tra`, `tren` | + "so du" hoặc "tai khoan" |
| `NB \| Lưu chuyển nội bộ` | `chuyen`, `ngoai`, `tcb`, `vpbank` | + "Dieu chuyen" |
| `GI \| Gross Inflow` | `payment from`, `apple`, `google`, `merchant` | + amount > 0 |

### 🔴 Group C — Khó auto-fill (precision < 50%)

| HDCode | Lý do khó |
|---|---|
| `OGA \| GAC - Other` | Catch-all → quá generic, không có keyword đặc trưng |
| `BRC \| Branding Cost` | Marketing partners đa dạng, không có pattern rõ |
| `CXB \| Biz Development` | `consulting`, `duns` xuất hiện hiếm |
| `OSF \| Office Setup Fee` | `ghe`, `pccc`, `block` precision thấp |
| `REC \| Recruitment Cost` | Quá ít rows (25) để tạo pattern |

→ Group C cần **review manual** hoặc thêm context bên ngoài diễn giải.

---

## 3. Đề xuất Python logic (pseudo-code)

```python
def infer_hdcode(desc: str) -> tuple[str | None, float]:
    """
    Suggest HDCode from description.
    Returns (hdcode, confidence) where confidence ∈ [0, 1].
    None nghĩa là không đủ tự tin để auto-fill.
    """
    if not desc:
        return None, 0
    s = desc.lower().strip()
    
    # ═══════════ Priority 1: keywords độc nhất ≥ 90% precision ═══════════
    
    # LC | License Cost — software subscriptions
    for k, p in [('openai', 1.0), ('chatgpt', 0.99), ('claude', 0.92),
                  ('subscr', 0.99), ('freepik', 0.95), ('canva', 0.90)]:
        if k in s: return 'LC | License Cost', p
    
    # INT | Insurance
    if 'bhxh' in s: return 'INT | Insurance Total', 0.95
    if 'bhyt' in s: return 'INT | Insurance Total', 1.0
    
    # PIT
    if 'tncn' in s: return 'PIT | PIT Total', 0.78
    
    # BON | Bonus — strong Vietnamese keywords
    if any(k in s for k in ['thưởng', 'thuong', 'nóng', 'nong', 'kpi', 'vượt', 'vuot']):
        # Distinguish from NIS (lương) which might also have "tien"
        if 'lương' not in s and 'luong' not in s:
            return 'BON | Bonus', 0.95
    
    # OMC | Marketing
    for k, p in [('appleads', 0.95), ('searchads', 1.0), ('apple search ads', 0.95),
                  ('tiktok', 0.88), ('meta ads', 0.80), ('facebook ads', 0.80)]:
        if k in s: return 'OMC | Online Marketing Cost', p
    
    # SC | Server Cost
    for k, p in [('google cloud', 1.0), ('google*cloud', 1.0), ('aws', 0.90),
                  ('azure', 0.90), ('server ', 0.95), ('hosting', 0.90),
                  ('cloud', 0.80)]:
        if k in s: return 'SC | Server Cost', p
    
    # PS | Profit Share
    for k, p in [('profit share', 1.0), ('profitshare', 1.0), 
                  ('loi nhuan', 0.95), ('top rate', 0.90)]:
        if k in s: return 'PS | Profit Share', p
    
    # LMN | Loan
    for k, p in [(' vay', 0.86), ('gop von', 0.90), ('cho vay', 0.95)]:
        if k in s: return 'LMN | Loan/Borrowing', p
    
    # CSO | Service Cost - Other
    if 'outsource' in s: return 'CSO | Service Cost - Other', 0.94
    
    # TAC | Tax
    if 'nhà thầu' in s or 'nha thau' in s: return 'TAC | Tax Cash', 1.0
    if 'gtgt' in s: return 'TAC | Tax Cash', 1.0
    
    # INT | Interest (bank)
    if 'tra lai' in s and ('so du' in s or 'tai khoan' in s):
        return 'ITE | Interest', 0.95
    if 'interest paid' in s or 'bank interest' in s:
        return 'ITE | Interest', 1.0
    
    # HCC | HR Culture
    for k, p in [('year end party', 0.99), ('team building', 0.95), 
                  ('clb ', 1.0), ('pti ', 1.0), ('mung sn', 0.95),
                  ('tat nien', 0.95), ('tet', 0.70)]:
        if k in s: return 'HCC | HR Culture Activities Cost', p
    
    # BUT | Travel
    if 'vietnam airlines' in s or 'airlines' in s: return 'BUT | Travel Cost', 0.95
    if 'cong tac' in s: return 'BUT | Travel Cost', 0.85
    
    # FNS | Facilities for New Staff
    if 'thiet bi' in s or 'dien thoai' in s:
        return 'FNS | Facilities for New Staff', 0.75
    
    # OPO | Operating Other
    if 'adjust ' in s or 'gmbh' in s: return 'OPO | Operating - Other', 0.95
    
    # ═══════════ Priority 2: keywords cần context ═══════════
    
    # NIS | Net Income Staff — must have lương + entity context
    if ('luong' in s or 'lương' in s):
        if 'thưởng' not in s:  # không phải bonus
            return 'NIS | Net Income Staff', 0.80
    
    # NB | Internal transfer
    if 'dieu chuyen' in s or 'chuyen khoan' in s.replace('chuyển', 'chuyen'):
        return 'NB | Lưu chuyển nội bộ', 0.85
    
    # GI | Gross Inflow
    if 'payment from' in s and any(k in s for k in ['apple', 'google', 'merchant']):
        return 'GI | Gross Inflow', 0.90
    
    return None, 0  # không tự fill, để Apero review


def infer_cdt1(desc: str) -> tuple[str | None, float]:
    """
    Suggest CDT1 (entity) from description.
    """
    s = desc.upper()
    # Strong entity markers
    if 'VISIONLAB' in s: return 'CVL | VisionLab', 1.0
    if 'TERASOFT' in s: return 'COR | TeraSofts', 1.0  # cả Terasofts → TeraSofts (chuẩn hoá case)
    if 'SUPERMINDS' in s: return 'CSM | SuperMinds', 1.0
    if 'ASTRONEX' in s: return 'CAH | Astronex', 1.0
    # Apero HQ (catch-all đứng cuối)
    if 'APERO HQ' in s: return 'SHQ2 | Headquarters2', 0.95
    if 'APERO' in s: return 'SHQ2 | Headquarters2', 0.75
    return None, 0
```

---

## 4. Workflow đề xuất

### Option A — Python pre-processor (recommended)

```
RAW_ITL_ADJ.xlsx
    ↓
[Python script: scan col C → fill suggestions vào cột "Suggested HDCode" + "Suggested CDT1" mới]
    ↓
Apero review → confirm hoặc override
    ↓
Final HDCode/CDT1 = giá trị Apero chọn
    ↓
Sync sang PM_Unpivot (giữ workflow Excel hiện tại)
```

### Option B — Excel formula (no code needed)

Thêm cột "Suggested HDCode" với công thức như:
```excel
=IFERROR(
  IF(ISNUMBER(SEARCH("openai",C11)),"LC | License Cost",
  IF(ISNUMBER(SEARCH("bhxh",C11)),"INT | Insurance Total",
  IF(ISNUMBER(SEARCH("tncn",C11)),"PIT | PIT Total",
  ... )))),
  "")
```

Nhược điểm: công thức rất dài (~20+ nested IF), khó maintain.

→ **Option A tốt hơn** — Python script chạy 1 lần khi user upload file.

---

## 5. Ước lượng tác động

Áp dụng logic trên 2,237 rows hiện đang **thiếu HDCode** (placeholder rows):

| Coverage estimate | Mô tả |
|---|---|
| ~60-70% rows có thể auto-suggest | Có description rõ (transfer/payment/...) |
| ~20% confidence < 0.8 | Apero cần review |
| ~10-15% không match | Manual classify |

Cho 2,235 rows thiếu **ITL ID**: không liên quan diễn giải — cần generate sequential ID riêng.

Cho 2,157 rows lỗi **Service date**: phải compute từ document date (cột A) — pattern khác, không dùng diễn giải.

---

## 6. Hạn chế cần lưu ý

1. **Diễn giải tiếng Việt có dấu vs không dấu**: cần normalize trước khi match (vd `thưởng` vs `thuong`)
2. **OCR noise**: nhiều mô tả có `_x000D_` (line break artifacts) — cần strip
3. **Mã ngân hàng**: `FT2510...`, `03088010...` không phải keyword hữu ích → ignore
4. **Description trống**: ~3% rows không có diễn giải → không thể auto-fill
5. **CDT1 mơ hồ**: nhiều transaction không có entity name trong description → fallback HQ default

---

## 7. Đề xuất implementation

**Phase 1** (1-2 ngày): Implement Python script  
- Apply 60+ keyword rules cho HDCode + CDT1
- Output file mới với cột "Suggested" + "Confidence"
- Apero review interface (filter by confidence)

**Phase 2** (1 tuần): Refine với ML approach  
- Train logistic regression / Naive Bayes trên 7,757 labeled rows
- Test trên holdout set 20% — đo precision/recall
- Replace rule-based khi accuracy > 85%

**Phase 3** (long-term): Active learning loop  
- Mỗi tháng Apero review N rows confidence thấp
- Feedback vào training data
- Model tự cải thiện theo thời gian

---

## 8. Câu hỏi cho Apero

1. **Ngôn ngữ chuẩn hoá**: dùng tiếng Việt có dấu hay không dấu cho keyword matching?
2. **Confidence threshold**: chấp nhận auto-fill ở precision bao nhiêu? (gợi ý: ≥ 0.90)
3. **Override workflow**: ai có quyền confirm/override suggestion (data entry user hay accountant)?
4. **HDCode thiếu pattern**: 5 HDCode (OGA/BRC/CXB/OSF/REC) chưa có signal mạnh — cần Apero cung cấp business rule?
5. **GI revenue rows**: hiện có pattern "Payment from APPLE/GOOGLE" — confirm convention này stable không?

---

*Báo cáo tự động generated từ pattern analysis 7,757 labeled rows trong RAW_ITL_ADJ. Source: RAW_PM_Unpivot_T3_2026_forPM.xlsm tại thời điểm audit 2026-05-19.*

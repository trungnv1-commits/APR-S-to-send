# COST ALLOCATION ENGINE v3 — Logic Phân Bổ

> **Input:** PD221 sheet (full 203 periods) + `Driver_Allocation.xlsx` (HC + PBIS + PBCP)
> **Output:** PL2..PL7 per venture × 203 periods, **append vào cuối PD221** (rows 23414+)
> **Rule:** HQ-side costs (SAP/HQ1/HQ2/MGM) → fully redistributed to 4 ventures via PBC/PBR/PBIS/PBCP
>
> **🔄 v2.1 → v3 changes** (xem CHANGELOG ở cuối):
> - **TESE đổi driver `PBC` → `PBIS`** (hard-input ratio từ Driver file, fallback PBC khi period rỗng)
> - **PBIS/PBCP áp dụng Q/H/Y averaging** giống HC (tránh fallback PBC ở period quý/năm)
> - Spec hóa rõ: PBIS = số cứng do user nhập, KHÔNG derive từ HC
> - Driver mapping table cập nhật trong STEP 8

---

## STEP 0 — INPUTS

### 0.1 Static config

```python
VENTURES = ['AST', 'TER', 'SMI', 'VIS']     # output entities (cố định 4)
HQ_CODES = ['SAP', 'HQ1', 'HQ2', 'MGM']     # phân bổ về 4 ventures

NAME_TO_CODE = {
    'TeraSofts':  'TER',
    'Astronex':   'AST',
    'SuperMinds': 'SMI',
    'VisionLab':  'VIS',
}
```

> SAP/HQ1/HQ2/MGM trong PD221 KHÔNG xuất ra ngoài — toàn bộ cost của 4 entity này được redistribute vào TER/AST/SMI/VIS theo driver tương ứng.

### 0.2 Driver inputs file: `Driver_Allocation.xlsx`

**1 sheet `Driver`**, 3 section detect qua label cột A:

| Cột A | Cột B | Cột C..N |
|-------|-------|----------|
| `HC` | Location | M2501, M2502, … |
| TeraSofts | HN | 30, 30, … (số đầu người) |
| Astronex  | SG | 72, 72, … |
| ... | | |
| (blank) | | |
| `PBIS` | Location | M2501, M2502, … |
| TeraSofts | HN | 0.2255, 0.2255, … (% share, **hard input**) |
| Astronex  | SG | 0.2843, 0.2843, … |
| ... | | |
| (blank) | | |
| `PBCP` | Location | M2501, M2502, … |
| ... | | (chưa dùng trong v3, framework sẵn sàng) |

**Quy tắc input PBIS/PBCP:**
- Số trong file là **share cuối cùng** áp dụng trực tiếp lên cost pool (không chuẩn hóa lại trong engine).
- Sum 4 ventures per period **phải ≈ 1.0** (validation V7).
- Để rỗng (null) cho period nào → engine **fallback PBC** cho period đó (compute từ HC).

### 0.3 HC fallback chain (giữ nguyên v2.1)

```python
def resolve_hc(period) -> tuple[dict | None, str]:
    if driver_file_loaded() and hc_has_period(period):
        return read_driver_hc(period), 'driver_file'
    if ppr_noem_loaded():
        return derive_hc_from_ppr_noem(period), 'ppr_noem_fallback'
    return None, 'no_data'
```

### 0.4 Q/H/Y period derivation cho ratio drivers

Áp dụng **đồng nhất** cho HC, PBIS, PBCP — average monthly:

```python
PBIS_Q1_2026 = avg(PBIS_M2601, PBIS_M2602, PBIS_M2603)
PBIS_H1_2026 = avg(PBIS_M2601 ... PBIS_M2606)
PBIS_Y2026   = avg(PBIS_M2601 ... PBIS_M2612)
```

**v3 fix:** v2.1 chỉ áp dụng Q/H/Y averaging cho HC. v3 áp dụng cho cả PBIS/PBCP. Không thì TESE @ Q2601 sẽ fallback PBC, không khớp PRM.

---

## STEP 1 — COMPUTE / RESOLVE DRIVERS

```python
hc, source = resolve_hc(period)
if hc is None:
    return DEGRADED_MODE  # STEP 7

# PBC: share theo HC (4 ventures)
hc_total = sum(hc.values())
PBC = {v: hc[v] / hc_total for v in VENTURES}

# PBR: share HN-only (location-aware)
hn_total = sum(hc[v] for v in VENTURES if location[v] == 'HN')
PBR = {v: (hc[v] / hn_total if location[v] == 'HN' else 0) for v in VENTURES}

# PBIS / PBCP: HARD INPUT, fallback PBC
def resolve_driver(name, period):
    if name == 'PBIS':
        return driver_file.pbis[period] if pbis_has_period(period) else PBC
    if name == 'PBCP':
        return driver_file.pbcp[period] if pbcp_has_period(period) else PBC
    if name == 'PBC':
        return PBC
    if name == 'PBR':
        return PBR
    if name in ('PNL', 'TT'):
        return None  # special-cased: direct only
    raise ValueError(name)
```

---

## STEP 2 — READ SOURCE DATA (PD221)

Đọc cost theo CDT1 tại period column. KR hierarchy: J=KR1, K=KR2, L=KR3, M=KR4, N=KR5, O=KR6, S=CDT1.

```python
def read_cost(kr_path, period_col):
    rows = pd221[pd221.matches_path(kr_path)]
    venture_direct = {v: rows[rows.CDT1 == v][period_col].sum() for v in VENTURES}
    hq_pool = rows[rows.CDT1.isin(HQ_CODES)][period_col].sum()
    return venture_direct, hq_pool
```

### 2.1 Cost block registry (verified, v3 không đổi từ v2.1)

| Code | KR Path | Rows | Driver v3 | (v2.1) |
|------|---------|------|-----------|--------|
| OMC | BAC-OPX-CAC-MAC-OMC | 703-1000 | PNL | PNL |
| OTH (AVHR) | BAC-OPX-CAC-MAC-OTH | 1349-1356 | PBC | PBC |
| PPS | BAC-OPX-COS-OPS-PPS | 1408-1416 | PNL | PNL |
| **TESE** | BAC-OPX-COS-OPS-TESE-{API/SERV/LIC} | 1418-1466 | **PBIS** 🔄 | PBC |
| RNT | BAC-OPX-GAC-FAC-RNT | 1509-1516 | PBR | PBR |
| BRC | BAC-OPX-GAC-MGM-BRC | 1539-1546 | PBC | PBC |
| CUL | BAC-OPX-GAC-MGM-CUL | 1549-1556 | PBC | PBC |
| REC | BAC-OPX-GAC-MGM-REC | 1559-1566 | PBC | PBC |
| TRA | BAC-OPX-GAC-MGM-TRA | 1569-1576 | PBC | PBC |
| CPX-PAR | BAC-CPX-CPX-PAR | 1641-1648 | PBC | PBC |
| CPX-INF-OTH | BAC-CPX-CPX-INF-OTH | 1661-1668 | PBC | PBC |
| CPX-INF-SET | BAC-CPX-CPX-INF-SET | 1671-1678 | PBC | PBC |
| CPX-BIZ | BAC-CPX-CPX-BIZ | 1681-1688 | PBC | PBC |
| CPX-DEV | BAC-CPX-CPX-DEV | 1691-1698 | PBC | PBC |
| CPX-OTH | BAC-CPX-CPX-OTH | 1701-1708 | PBC | PBC |
| COMP | BAC-OTH-OTH-COMP | 1788-1795 | PBC | PBC |

**Notes (giữ từ v2.1):**
- `SET` thuộc CPX (BAC-CPX-CPX-INF-SET), KHÔNG thuộc GAC.
- GAC = RNT + BRC + CUL + REC + TRA (5 sub-codes).
- CPX = PAR + INF-OTH + INF-SET + BIZ + DEV + OTH (6 sub-codes).

---

## STEP 3 — ALLOCATION FUNCTION

```python
def allocate(cost_code, driver, period):
    """venture_direct + share(driver) × hq_pool"""
    direct, hq_pool = read_cost(cost_code, period)
    result = dict(direct)

    if driver in ('PNL', 'TT'):
        return result  # no HQ realloc

    share = resolve_driver(driver, period)
    for v in VENTURES:
        result[v] += hq_pool * share[v]
    return result
```

### 3.1 GAC composition

```python
def allocate_GAC(period):
    return sum_dicts([
        allocate('RNT', 'PBR', period),
        allocate('BRC', 'PBC', period),
        allocate('CUL', 'PBC', period),
        allocate('REC', 'PBC', period),
        allocate('TRA', 'PBC', period),
    ])
```

### 3.2 CPX composition

```python
def allocate_CPX(period):
    return sum_dicts([
        allocate(c, 'PBC', period) for c in [
            'CPX-PAR', 'CPX-INF-OTH', 'CPX-INF-SET',
            'CPX-BIZ', 'CPX-DEV', 'CPX-OTH',
        ]
    ])
```

---

## STEP 4 — PL WATERFALL

```
PL2 = GI - OMC                          (OMC=PNL, direct only)
PL3 = PL2 - TESE                        (TESE=PBIS) 🔄 v3
PL4 = PL3 - PPS                         (PPS=PNL, direct only)
PL5 = PL4 - COMP                        (COMP=PBC)
PL6 = PL5 - AVHR_ven - GAC_ven - CPX_ven   (venture-direct only)
PL7 = PL6 - HQ_alloc(AVHR + GAC + CPX)     (HQ pool redistribute)
```

Implementation:

```python
GI = read_venture_direct('GI', period)

OMC  = allocate('OMC',  'PNL',  period)
TESE = allocate('TESE', 'PBIS', period)  # 🔄 v3: PBC → PBIS
PPS  = allocate('PPS',  'PNL',  period)
COMP = allocate('COMP', 'PBC',  period)

PL2 = {v: GI[v]  - OMC[v]  for v in VENTURES}
PL3 = {v: PL2[v] - TESE[v] for v in VENTURES}
PL4 = {v: PL3[v] - PPS[v]  for v in VENTURES}
PL5 = {v: PL4[v] - COMP[v] for v in VENTURES}

# PL6: venture-direct only của AVHR + GAC + CPX
AVHR_ven = read_cost('OTH', period)[0]
GAC_ven  = sum_direct(['RNT','BRC','CUL','REC','TRA'], period)
CPX_ven  = sum_direct(['CPX-PAR','CPX-INF-OTH','CPX-INF-SET',
                       'CPX-BIZ','CPX-DEV','CPX-OTH'], period)
PL6 = {v: PL5[v] - AVHR_ven[v] - GAC_ven[v] - CPX_ven[v] for v in VENTURES}

# PL7: redistribute HQ pools
AVHR_hq    = read_cost('OTH', period)[1]
GAC_rnt_hq = read_cost('RNT', period)[1]
GAC_other_hq = sum_hq(['BRC','CUL','REC','TRA'], period)
CPX_hq     = sum_hq(['CPX-PAR','CPX-INF-OTH','CPX-INF-SET',
                     'CPX-BIZ','CPX-DEV','CPX-OTH'], period)

PBC = resolve_driver('PBC', period)
PBR = resolve_driver('PBR', period)
hq_alloc = {v: AVHR_hq    * PBC[v]
              + GAC_rnt_hq * PBR[v]
              + GAC_other_hq * PBC[v]
              + CPX_hq    * PBC[v]
            for v in VENTURES}
PL7 = {v: PL6[v] - hq_alloc[v] for v in VENTURES}
```

### Reference numbers (T1/2026, sau v3 — PBIS = NOEM normalized)

| PL | TER | AST | SMI | VIS | Total 4V |
|----|----:|----:|----:|----:|---------:|
| PL2 | 12,105 | 519 | 10,166 | 9,880 | 32,670 |
| PL3 (v2.1 PBC) | 11,717 | 357 | 9,821 | 9,568 | 31,464 |
| **PL3 (v3 PBIS)** | **11,833** | **191** | **8,277** | **9,550** | **29,851** |

PL3 v3 đã sát PRM Illustration (29,851 vs 26,138; gap còn lại do PRM dùng 5-entity model với SAP column). Verify cụ thể bằng CLI:

```bash
cd APRtoACA_tomap/web-app && npm run test:allocation
# Expect: "TESE applied to TER via PBIS: 271.95 (PRM 23/102 = 22.6%)"
```

---

## STEP 5 — VALIDATION

| # | Rule | Severity | v3 update |
|---|------|----------|-----------|
| V1 | sum(PL[level]) ≈ pd221_aggregate[level] | ERROR | |
| V2 | sum(PL6) > sum(PL7) (HQ pool đã chia) | ERROR | |
| V3 | PL7[v] = PL6[v] - hq_alloc[v] cho từng venture | CRITICAL | |
| V4 | sum(hq_alloc) ≈ AVHR_hq + GAC_rnt_hq + GAC_other_hq + CPX_hq | ERROR | |
| V5 | sum(PBC)=1, sum(PBR)=1, PBR[SG]=0 | CRITICAL | |
| V6 | Cross-check vs PD221 PRM Illustration (delta ≤ 1%) | WARNING | |
| **V7** | **sum(PBIS[period]) ≈ 1.0 ± 0.01** (nếu defined) | **ERROR** 🔄 | nâng severity vì giờ TESE phụ thuộc PBIS |
| V8 | Cost block row ranges match skeleton | CRITICAL | |

---

## STEP 6 — OUTPUT (giữ nguyên v2.1)

PL_Summary section append vào **cuối PD221** (KHÔNG tạo sheet riêng).

- Skeleton kết thúc row 23,413
- Engine ghi từ row **23,414** trở đi
- 4 venture × 6 PL level = **24 rows mới**

### Schema 24 rows

| Col | Value |
|-----|-------|
| 0 (I/O) | `SHO` |
| 1 (ZBlock1) | `ACTUAL` |
| 7 (ZBlock2) | `ALLOC` |
| 8 (KRType) | `KRN` |
| 9-16 (KR1-KR8) | (empty) |
| 17 (KR Name) | `PL2 — After MKT`, ..., `PL7 — EBT` |
| 18 (CDT1) | `TER` / `AST` / `SMI` / `VIS` |
| 78-280 | computed values per period |
| 282 (KRCodeFull) | `KRN-PL2`, ..., `KRN-PL7` |
| 286 (Formula KA) | (empty) |

### Row order

```
23414: KRN-PL2 | TER
23415: KRN-PL2 | AST
23416: KRN-PL2 | SMI
23417: KRN-PL2 | VIS
23418: KRN-PL3 | TER
...
23437: KRN-PL7 | VIS
```

SO-330 builder copy toàn bộ PD221 → tự động pick up 24 row. **Không sửa SO-330 builder**.

---

## STEP 7 — DEGRADED MODE

Khi `resolve_hc()` trả về `None`:

```python
# - PL2..PL5: compute bình thường (chỉ cần direct, hoặc TESE PBIS có thể có sẵn không qua HC)
# - PL6: compute bình thường (direct only)
# - PL7: hq_alloc = 0 → PL7 = PL6
# - Add flag: 'PL7_DEGRADED'
```

> **v3 note:** Khi HC null nhưng PBIS có giá trị, TESE vẫn redistribute được (PBIS không phụ thuộc HC). Engine sẽ tận dụng. Chỉ PL5/PL6/PL7 (PBC/PBR drivers) suy giảm.

---

## STEP 8 — DRIVER MAPPING REFERENCE (v3)

| Cost block | Driver v3 | PL level | Note |
|------------|-----------|----------|------|
| OMC | PNL | PL2 | Direct only |
| **TESE** | **PBIS** 🔄 | **PL3** | **Hard input từ Driver file, fallback PBC** |
| PPS | PNL | PL4 | Direct only |
| COMP | PBC | PL5 | HQ pool ~4-5M → PBC |
| AVHR (OTH) | PBC | PL6 (TT) / PL7 (HQ) | |
| GAC-RNT | PBR | PL6 / PL7 | SG ventures excluded |
| GAC-others (BRC/CUL/REC/TRA) | PBC | PL6 / PL7 | |
| CPX-all (PAR/INF-OTH/INF-SET/BIZ/DEV/OTH) | PBC | PL6 / PL7 | SET ở CPX, không phải GAC |

**PBCP:** Framework có sẵn (đọc từ Driver file, fallback PBC), nhưng v3 chưa map vào cost block nào. Để dành cho future use.

---

## CHANGELOG: v2.1 → v3

1. **TESE driver: PBC → PBIS.** Lý do: PRM Illustration dùng NOEM key ratio để redistribute TESE_unalloc, không phải HC ratio. PBIS section trong `Driver_Allocation.xlsx` là nơi user nhập trực tiếp NOEM ratio (đã chuẩn hóa về 4 ventures, sum = 1.0).
2. **PBIS = hard input.** Engine KHÔNG derive PBIS từ HC. User chịu trách nhiệm điền đúng (sum ≈ 1.0 mỗi period).
3. **Q/H/Y averaging mở rộng cho PBIS/PBCP.** v2.1 chỉ áp dụng cho HC; v3 áp dụng cho cả 3 section. Nếu thiếu, period quý/năm sẽ silent-fallback PBC và lệch không rõ nguyên do.
4. **V7 nâng severity WARNING → ERROR.** TESE giờ phụ thuộc PBIS nên sum(PBIS) lệch khỏi 1.0 sẽ ảnh hưởng trực tiếp PL3.
5. **PBCP framework sẵn sàng, chưa wire.** Để extension dễ — chỉ cần đổi `'PBC'` thành `'PBCP'` ở waterfall cho cost block tương ứng khi cần.
6. **Code change tối thiểu:** 3 file engine, 2 edit chính:
   - `waterfall.ts:81` — `applyDriver(tese, 'PBC', ...)` → `applyDriver(tese, 'PBIS', ...)`
   - `waterfall.ts:119` — xóa `void resolveDriver` (giờ thực sự được gọi qua applyDriver)
   - `index.ts` — áp dụng `deriveAggregatePeriods` cho `driverData.pbis` và `driverData.pbcp`

---

## CHANGELOG: v2 → v2.1 (giữ tham chiếu)

1. HC source: hardcode → `Driver_Allocation.xlsx` (sheet `Driver`, section `HC`).
2. HC fallback chain: Driver → PPR-NOEM → degraded.
3. PBIS/PBCP framework: đọc trực tiếp từ file, fallback PBC.
4. Period coverage: full 203 periods, Q/H/Y derived AVG monthly.
5. Cost block row ranges verified.
6. SET reclassified: CPX-INF-SET, không phải GAC.
7. Output append 24 row cuối PD221 thay vì sheet riêng. SO-330 tự pick up.
8. Validation V7 (PBIS sum=100%) và V8 (skeleton row range startup check) added.
9. Venture name mapping case-insensitive, ignore-space.
10. Location-aware PBR: đọc từ cột `Location` trong file.

# COST ALLOCATION ENGINE v2.1 — Logic Phân Bổ

> **Input:** PD221 sheet (full 203 periods) + `Driver_Allocation.xlsx` (HC/PBIS/PBCP)
> **Output:** PL2..PL7 per venture × 203 periods, **append vào cuối PD221** (rows 23414+)
> **Rule:** HQ/SAP/MGM costs → redistributed to 4 ventures via PBC/PBR/PBIS/PBCP
>
> **🔄 v2.1 changes** (xem CHANGELOG ở cuối file):
> - HC nguồn từ file Excel `Driver_Allocation.xlsx`, có fallback tới PPR-NOEM
> - PBIS/PBCP đọc trực tiếp từ file (đã pre-computed share %), fallback PBC khi empty
> - Cost block row ranges verified với skeleton thực tế
> - **SET là sub-block của CPX** (không phải GAC) — theo cấu trúc KR path
> - Output append vào cuối PD221 thay vì sheet riêng → SO-330 tự pick up

---

## STEP 0 — INPUTS

### 0.1 Static config

```python
VENTURES = ['AST', 'TER', 'SMI', 'VIS']
HQ_CODES = ['SAP', 'HQ1', 'HQ2', 'MGM']

# Venture name → code map (case-insensitive, ignore-space)
NAME_TO_CODE = {
    'TeraSofts':  'TER',
    'Astronex':   'AST',
    'SuperMinds': 'SMI',
    'VisionLab':  'VIS',
}
```

### 0.2 Driver inputs file: `Driver_Allocation.xlsx`

**1 sheet `Driver`**, 3 sections detect bằng label ở cột A:

| Cột A | Cột B | Cột C..N |
|-------|-------|----------|
| `HC` | (header) | M2501, M2502, … |
| TeraSofts | HN | 30, 30, … |
| Astronex  | SG | 72, 72, … |
| SuperMinds | HN | 64, 64, … |
| VisionLab | HN | 58, 58, … |
| (blank) | | |
| `PBIS` | (header) | M2501, M2502, … |
| TeraSofts | HN | 12%, 16%, … (% share — có thể empty) |
| ... |
| (blank) | | |
| `PBCP` | (header) | M2501, M2502, … |
| ... |

**Engine parser**:
- Scan cột A tìm label `HC` / `PBIS` / `PBCP` (case-insensitive) → xác định section start
- 4 row sau mỗi label = 4 venture
- Column B = `Location` (HN/SG)
- Column C+ = monthly periods (M-codes)

### 0.3 HC fallback chain

```python
def resolve_hc(period: str) -> tuple[dict | None, str]:
    """Returns (hc_dict, source_tag). Pipeline never crashes."""
    # Layer 1: Driver_Allocation.xlsx HC section
    if driver_file_loaded() and hc_has_period(period):
        return read_driver_hc(period), 'driver_file'

    # Layer 2: PPR-NOEM (auto-derive from headcount data)
    if ppr_noem_loaded():
        return derive_hc_from_ppr_noem(period), 'ppr_noem_fallback'

    # Layer 3: degraded mode
    return None, 'no_data'
```

### 0.4 Period derivation cho ratio drivers

Driver file chỉ có monthly. Q/H/Y ratios = **AVG monthly** (không sum, vì là tỷ lệ):

```python
PBC_Q1_2026 = avg(PBC_M2601, PBC_M2602, PBC_M2603)
PBC_H1_2026 = avg(PBC_M2601 ... PBC_M2606)
PBC_Y2026   = avg(PBC_M2601 ... PBC_M2612)
```

---

## STEP 1 — COMPUTE DRIVERS

```python
hc, source = resolve_hc(period)
if hc is None:
    return DEGRADED_MODE  # see STEP 7

# PBC: share among all 4 ventures
hc_total = sum(hc.values())
PBC = {v: hc[v] / hc_total for v in VENTURES}
# T1/2026 example: AST=13.39%, TER=32.14%, SMI=28.57%, VIS=25.89%

# PBR: share among HN-only ventures (location-aware)
hn_total = sum(hc[v] for v in VENTURES if location[v] == 'HN')
PBR = {v: (hc[v] / hn_total if location[v] == 'HN' else 0) for v in VENTURES}
# T1/2026: TER=37.11%, SMI=32.99%, VIS=29.90%, AST=0 (SG)

# PBIS, PBCP: read directly if defined for this period, else fallback PBC
def resolve_driver(name: str, period: str) -> dict[str, float]:
    if name == 'PBIS' and pbis_has_period(period):
        return read_pbis(period)  # already in %
    if name == 'PBCP' and pbcp_has_period(period):
        return read_pbcp(period)
    return PBC  # fallback (with log warning)
```

---

## STEP 2 — READ SOURCE DATA (PD221)

Đọc chi phí theo CDT1 (venture code) tại từng period column.
KR hierarchy: `J=KR1 (col 9), K=KR2 (col 10), L=KR3 (col 11), M=KR4 (col 12), N=KR5 (col 13), O=KR6 (col 14), S=CDT1 (col 18)`

```python
def read_cost(kr_path_filter, period_col):
    """Read cost block, split venture-direct vs HQ pool."""
    rows = pd221[pd221.matches_path(kr_path_filter)]
    venture_direct = {v: rows[rows.CDT1 == v][period_col].sum() for v in VENTURES}
    hq_pool = rows[rows.CDT1.isin(HQ_CODES)][period_col].sum()
    return venture_direct, hq_pool
```

### 2.1 Cost block registry (verified với skeleton)

| Code | KR Path | Rows | Driver default |
|------|---------|------|----------------|
| **OMC** | KRF-BAC-OPX-CAC-MAC-OMC | 703-1000 | PNL (1-1) |
| **OTH** (AVHR) | KRF-BAC-OPX-CAC-MAC-OTH | 1349-1356 | PBC |
| **PPS** | KRF-BAC-OPX-COS-OPS-PPS | 1408-1416 | PNL+PBC |
| **TESE** | KRF-BAC-OPX-COS-OPS-TESE-{API/SERV/LIC} | 1418-1466 | PBC |
| **RNT** | KRF-BAC-OPX-GAC-FAC-RNT | 1509-1516 | **PBR** |
| **BRC** | KRF-BAC-OPX-GAC-MGM-BRC | 1539-1546 | PBC |
| **CUL** | KRF-BAC-OPX-GAC-MGM-CUL | 1549-1556 | PBC |
| **REC** | KRF-BAC-OPX-GAC-MGM-REC | 1559-1566 | PBC |
| **TRA** | KRF-BAC-OPX-GAC-MGM-TRA | 1569-1576 | PBC |
| **CPX-Total** | KRF-BAC-CPX-CPX (parent) | 1631-1638 | (parent, sum of subs) |
| **CPX-PAR** | KRF-BAC-CPX-CPX-PAR | 1641-1648 | PBC |
| **CPX-INF** | KRF-BAC-CPX-CPX-INF | 1651-1658 | (parent) |
| **CPX-INF-OTH** | KRF-BAC-CPX-CPX-INF-OTH | 1661-1668 | PBC |
| **CPX-INF-SET** | KRF-BAC-CPX-CPX-INF-SET | 1671-1678 | PBC |
| **CPX-BIZ** | KRF-BAC-CPX-CPX-BIZ | 1681-1688 | PBC |
| **CPX-DEV** | KRF-BAC-CPX-CPX-DEV | 1691-1698 | PBC |
| **CPX-OTH** | KRF-BAC-CPX-CPX-OTH | 1701-1708 | PBC |
| **COMP** | KRF-BAC-OTH-OTH-COMP | 1788-1795 | PBC |

**Lưu ý quan trọng** (sửa từ v2):
- `SET` (Office Setup Fee) ở rows 1671-1678 thuộc **CPX-INF-SET** sub-block, **KHÔNG phải GAC**.
- GAC family chỉ gồm: RNT + BRC + CUL + REC + TRA (5 sub-codes).
- CPX family gồm: PAR + INF (parent) + INF-OTH + INF-SET + BIZ + DEV + OTH.

---

## STEP 3 — ALLOCATION FUNCTION

```python
def allocate(cost_code: str, driver: str, period: str) -> dict[str, float]:
    """venture_direct + share(driver) × hq_pool"""
    direct, hq_pool = read_cost(cost_code, period)
    result = dict(direct)

    if driver == 'PBC':
        share = compute_PBC(period)
    elif driver == 'PBR':
        share = compute_PBR(period)
    elif driver == 'PBIS':
        share = resolve_driver('PBIS', period)  # may fallback to PBC
    elif driver == 'PBCP':
        share = resolve_driver('PBCP', period)
    elif driver == 'PNL':
        return result  # no HQ realloc
    elif driver == 'TT':
        return result  # venture-direct only
    else:
        raise ValueError(f'Unknown driver: {driver}')

    for v in VENTURES:
        result[v] += hq_pool * share[v]
    return result
```

### 3.1 GAC composition (đã loại SET ra)

```python
def allocate_GAC(period):
    """GAC = RNT(PBR) + BRC + CUL + REC + TRA (PBC each)"""
    return sum_dicts([
        allocate('RNT', 'PBR', period),
        allocate('BRC', 'PBC', period),
        allocate('CUL', 'PBC', period),
        allocate('REC', 'PBC', period),
        allocate('TRA', 'PBC', period),
    ])
```

### 3.2 CPX composition (gồm SET)

```python
def allocate_CPX(period):
    """CPX = PAR + INF-OTH + INF-SET + BIZ + DEV + OTH (all PBC)"""
    return sum_dicts([
        allocate('CPX-PAR', 'PBC', period),
        allocate('CPX-INF-OTH', 'PBC', period),
        allocate('CPX-INF-SET', 'PBC', period),  # ← SET ở đây, không phải GAC
        allocate('CPX-BIZ', 'PBC', period),
        allocate('CPX-DEV', 'PBC', period),
        allocate('CPX-OTH', 'PBC', period),
    ])
```

---

## STEP 4 — PL WATERFALL

```
PL2 = GI - OMC                          (Revenue - MKT, OMC=PNL)
PL3 = PL2 - TESE                        (After Tech, TESE=PBC)
PL4 = PL3 - PPS                         (After P.Share, PPS=PNL+PBC)
PL5 = PL4 - COMP                        (After Staff, COMP=PBC)
PL6 = PL5 - AVHR_ven - GAC_ven - CPX_ven   (Venture OpEx, TT only — chưa phân bổ HQ)
PL7 = PL6 - HQ_alloc(AVHR + GAC + CPX)     (EBT — HQ pool phân bổ về 4 ventures)
```

Implement:

```python
GI = read_venture_direct('GI', period)         # {AST, TER, SMI, VIS}

# PL2..PL5: full allocation
OMC  = allocate('OMC', 'PNL', period)
TESE = allocate('TESE', 'PBC', period)
PPS  = allocate('PPS', 'PNL', period)          # 99% direct, HQ residual → PBC nội bộ
COMP = allocate('COMP', 'PBC', period)

PL2 = {v: GI[v] - OMC[v] for v in VENTURES}
PL3 = {v: PL2[v] - TESE[v] for v in VENTURES}
PL4 = {v: PL3[v] - PPS[v] for v in VENTURES}
PL5 = {v: PL4[v] - COMP[v] for v in VENTURES}

# PL6: venture-direct ONLY for AVHR/GAC/CPX
AVHR_ven = read_cost('OTH', period)[0]
GAC_ven  = read_cost_group_direct(['RNT','BRC','CUL','REC','TRA'], period)
CPX_ven  = read_cost_group_direct(['CPX-PAR','CPX-INF-OTH','CPX-INF-SET',
                                    'CPX-BIZ','CPX-DEV','CPX-OTH'], period)
PL6 = {v: PL5[v] - AVHR_ven[v] - GAC_ven[v] - CPX_ven[v] for v in VENTURES}

# PL7: redistribute HQ pools
AVHR_hq = read_cost('OTH', period)[1]
GAC_rnt_hq = read_cost('RNT', period)[1]                  # PBR
GAC_other_hq = sum_hq_pools(['BRC','CUL','REC','TRA'], period)  # PBC
CPX_hq = sum_hq_pools(['CPX-PAR','CPX-INF-OTH','CPX-INF-SET',
                        'CPX-BIZ','CPX-DEV','CPX-OTH'], period) # PBC

PBC = compute_PBC(period); PBR = compute_PBR(period)
hq_alloc = {v: AVHR_hq * PBC[v]
              + GAC_rnt_hq * PBR[v]
              + GAC_other_hq * PBC[v]
              + CPX_hq * PBC[v]
            for v in VENTURES}
PL7 = {v: PL6[v] - hq_alloc[v] for v in VENTURES}
```

### Reference numbers (T1/2026, sẽ verify lại sau khi implement)

|  PL  |   AST   |   TER   |   SMI   |   VIS   | Total 4V | Note |
|------|--------:|--------:|--------:|--------:|---------:|------|
| PL2  |     519 |  12,105 |  10,166 |   9,880 |   32,669 | |
| PL3  |     354 |  11,702 |   8,200 |   9,528 |   29,784 | |
| PL4  |     273 |   9,405 |   6,868 |   8,062 |   24,608 | |
| PL5  |  −1,193 |   6,950 |   4,689 |   5,932 |   16,377 | |
| PL6  |  −1,365 |   6,933 |   4,597 |   5,932 |   16,096 | TT only |
| PL7  |  −1,731 |   5,551 |   3,369 |   4,819 |   12,008 | After HQ |

> Số trên từ md v2 gốc, chưa adjust theo SET = CPX. Sẽ recalculate sau PR1.

---

## STEP 5 — VALIDATION

| # | Rule | Severity |
|---|------|----------|
| V1 | `sum(PL[level].values()) ≈ pd221_aggregate[level]` (rounding 0.01) | ERROR |
| V2 | `sum(PL6) > sum(PL7)` (HQ pool đã được chia) | ERROR |
| V3 | `PL7[v] = PL6[v] - hq_alloc[v]` cho từng venture | CRITICAL |
| V4 | `sum(hq_alloc) ≈ AVHR_hq + GAC_rnt_hq + GAC_other_hq + CPX_hq` | ERROR |
| V5 | `sum(PBC) = 1.0`, `sum(PBR) = 1.0`, `PBR[SG_ventures] = 0` | CRITICAL |
| V6 | Cross-check với PD221 PRM rows 19109-19180 (delta ≤ 1%) | WARNING |
| **V7 (mới)** | `sum(PBIS row) ≈ 1.0 ± 0.01` per period (nếu defined) | WARNING |
| **V8 (mới)** | Cost block row ranges (STEP 2.1) phải match skeleton — startup check | CRITICAL (fail fast) |

---

## STEP 6 — OUTPUT (NEW)

PL_Summary section append vào **cuối PD221** (KHÔNG tạo sheet riêng).

### 6.1 Vị trí

- Skeleton hiện kết thúc ở row 23,413
- Engine ghi rows mới từ **row 23,414** trở đi
- 4 venture × 6 PL level = **24 rows mới**

### 6.2 Schema 24 rows mới

| Col | Value | Note |
|-----|-------|------|
| 0 (I/O) | `SHO` | |
| 1 (ZBlock1) | `ACTUAL` | |
| 7 (ZBlock2) | `ALLOC` | distinguish khỏi `PLA4` |
| 8 (KRType) | **`KRN`** | "KR-NEW" cho allocation summary |
| 9-16 (KR1-KR8) | (empty) | dùng KR Name only |
| 17 (KR Name) | `PL2 — After MKT`, `PL3 — After Tech`, ... | |
| 18 (CDT1) | `TER` / `AST` / `SMI` / `VIS` | |
| 78-280 (Periods) | computed values | engine fills |
| 282 (KRCodeFull) | `KRN-PL2`, ..., `KRN-PL7` | for SUMIFS lookup |
| 286 (Formula KA) | (empty — đã pre-computed) | |

### 6.3 Row order

```
23414: KRN-PL2 | TER
23415: KRN-PL2 | AST
23416: KRN-PL2 | SMI
23417: KRN-PL2 | VIS
23418: KRN-PL3 | TER
...
23437: KRN-PL7 | VIS
```

### 6.4 SO-330 propagation

SO-330 builder đã copy toàn bộ PD221 → tự động pick up 24 rows mới. **Không cần sửa SO-330 builder**.

---

## STEP 7 — DEGRADED MODE

Khi `resolve_hc()` trả về `None` (cả Driver_Allocation và PPR-NOEM đều thiếu):

```python
if hc is None:
    log.warn(f'No HC for {period} — HQ pool unallocated, PL7 = PL6 effectively')
    # Still output 24 rows, but:
    # - PL2..PL5 vẫn compute như bình thường (không cần HC)
    # - PL6 vẫn compute (TT only, không cần HC)
    # - PL7 = PL6 (vì hq_alloc = 0)
    # - Add validation flag: 'PL7_DEGRADED'
```

→ Pipeline KHÔNG crash. SO-330 vẫn export. User thấy warning rõ trong validation report.

---

## STEP 8 — DRIVER MAPPING REFERENCE

| Cost block | Default driver | PL level | Note |
|------------|----------------|----------|------|
| OMC | PNL (1-1) | PL2 | Marketing direct map |
| TESE | PBC | PL3 | HQ pool → PBC |
| PPS | PNL + PBC residual | PL4 | 99% direct, ~4M HQ → PBC |
| COMP | PBC | PL5 | HQ pool LỚN nhất → PBC |
| AVHR (OTH) | PBC | PL6 (TT) / PL7 (HQ) | |
| GAC-RNT | **PBR** | PL6 / PL7 | AST excluded (SG) |
| GAC-others (BRC/CUL/REC/TRA) | PBC | PL6 / PL7 | |
| CPX-all (PAR/INF-OTH/INF-SET/BIZ/DEV/OTH) | PBC | PL6 / PL7 | SET nằm trong CPX |

---

## CHANGELOG: v2 → v2.1

1. **HC source**: từ hardcode → đọc từ `Driver_Allocation.xlsx` (sheet `Driver`, section `HC`).
2. **HC fallback chain**: Driver file → PPR-NOEM → degraded mode (no crash).
3. **PBIS/PBCP**: đọc trực tiếp từ file (đã pre-computed %), fallback PBC khi empty.
4. **Period coverage**: full 203 periods, Q/H/Y derived as AVG monthly cho ratio drivers.
5. **Cost block row ranges**: verified với skeleton thực tế (đặc biệt CPX 1628-1708, COMP 1788-1795).
6. **SET reclassified**: SET = `KRF-BAC-CPX-CPX-INF-SET` (CPX sub-block), KHÔNG còn nằm trong GAC family.
7. **Output**: append 24 rows ở cuối PD221 (rows 23414-23437) thay vì sheet riêng. SO-330 tự pick up.
8. **Validation**: thêm V7 (PBIS sum=100%) và V8 (skeleton row range startup check).
9. **Venture name mapping**: case-insensitive, ignore-space (TeraSofts ≈ Terasofts).
10. **Location-aware PBR**: thay vì hardcode `AST=0`, đọc từ cột `Location` (HN/SG) trong file.

# Module 1.1. Mapping LE

## Luong day du de ra CL6 = "VVOH - Astronex" (Mapping_LE, PE-Split)

Tong cong 4 buoc, xuyen qua 4 sheet: **PE-Split -> PE_Unpivot -> PI_Unpivot -> PM_Unpivot**.

---

## Buoc 1 — PE-Split: Lay ID doi chieu tu cot CJ

`PE-Split!CJ6` (header: "Du lieu doi chieu LE") = **"PI00002-1"** — gia tri hardcode (nhap tay).

Day la diem khoi dau. CJ trong PE-Split khong co cong thuc, la du lieu goc nguoi dung dien.

---

## Buoc 2 — PE-Split -> PE_Unpivot: Dung CJ lam khoa tra cuu CK

`PE-Split!CL6` (cong thuc):

```
=IF(OR(CJ6="", CJ6=" "),
    "VGOH - APERO HQ",
    XLOOKUP(CJ6, PE_Unpivot!$CJ:$CJ, PE_Unpivot!$CK:$CK, "Khong tim thay")
)
```

- CJ6 = "PI00002-1" -> khong rong -> thuc hien XLOOKUP:
  - Tim "PI00002-1" trong cot CJ cua **PE_Unpivot** (Du lieu doi chieu LE)
  - Tra ve gia tri cot CK cua **PE_Unpivot** (Phap nhan raw)
  - -> Khop tai row 6 cua PE_Unpivot -> CK6 = **"VVOH - Astronex"**

---

## Buoc 3 — Ben trong PE_Unpivot: CJ6 duoc tinh tu dau?

`PE_Unpivot!CJ6` (cong thuc):

```
=IFERROR(
    IF(ISNUMBER(SEARCH("Tam ung", BI6)),
        XLOOKUP(BX6, PM_Unpivot!$BX:$BX, PM_Unpivot!$BV:$BV),   ← nhanh Tam ung
        XLOOKUP(BX6, PI_Unpivot!$BW:$BW, PI_Unpivot!$BY:$BY)     ← nhanh Regular
    ),
"")
```

Hai input tu du lieu goc PE:

| O | Header | Gia tri | Loai |
|---|--------|---------|------|
| `PE_Unpivot!BI6` | Loai giao dich (Payment Type) | "Thanh toan (Regular)" | Hardcode |
| `PE_Unpivot!BX6` | ID PELine | "PE00002-1" | Hardcode |

- BI6 khong chua "Tam ung" -> di **nhanh Regular**: `XLOOKUP("PE00002-1", PI_Unpivot!BW:BW, PI_Unpivot!BY:BY)`
  - Tim PE00002-1 trong cot BW cua **PI_Unpivot** (ID PELine)
  - Tra ve cot BY (ID PILine)
  - -> Khop tai row 7 -> **"PI00002-1"** -> Day la gia tri CJ6 cua PE_Unpivot.

---

## Buoc 4 — PE_Unpivot: CK6 tra cuu Phap nhan tu PM_Unpivot

`PE_Unpivot!CK6` (cong thuc):

```
=IF(OR(CJ6="", ISNA(CJ6)),
    "VGOH - APERO HQ",
    IF(ISNUMBER(SEARCH("PI", CJ6)),
        IFERROR(XLOOKUP(CJ6, PM_Unpivot!$BZ:$BZ, PM_Unpivot!$BL:$BL), "VGOH - APERO HQ"),
        IFERROR(XLOOKUP(CJ6, PM_Unpivot!$BV:$BV, PM_Unpivot!$BL:$BL), "VGOH - APERO HQ")
    )
)
```

- CJ6 = "PI00002-1" -> chua "PI" -> dung cot BZ:
  `XLOOKUP("PI00002-1", PM_Unpivot!BZ:BZ, PM_Unpivot!BL:BL)`
  - Tim "PI00002-1" trong cot BZ (ID PILine) cua **PM_Unpivot**
  - Tra ve cot BL (Phap nhan thanh toan)
  - -> Khop tai row 637 -> **"VVOH - Astronex"** ✅

---

## So do tong the

```
┌─────────────────────────────────────────────────┐
│  PE-Split!BX6 = "PE00002-1"  (ID PELine)        │  ← Du lieu goc
│  PE-Split!BI6 = "Thanh toan (Regular)"           │  ← Du lieu goc
└──────────────────────┬──────────────────────────┘
                       │
          [PE_Unpivot!CJ6]
                       ▼
    XLOOKUP(PE00002-1 → PI_Unpivot!BW→BY)
    PI_Unpivot row 7: BW="PE00002-1" → BY="PI00002-1"
                       │
                       ▼
          CJ6 (PE_Unpivot) = "PI00002-1"
                       │
          [PE_Unpivot!CK6]
                       ▼
    chua "PI" → XLOOKUP(PI00002-1 → PM_Unpivot!BZ→BL)
    PM_Unpivot row 637: BZ="PI00002-1" → BL="VVOH - Astronex"
                       │
                       ▼
          CK6 (PE_Unpivot) = "VVOH - Astronex"
                       │
┌──────────────────────┴──────────────────────────┐
│  PE-Split!CJ6 = "PI00002-1"  (hardcode)         │
│  CL6: XLOOKUP(CJ6 → PE_Unpivot!CJ→CK)          │
│     → CK6 = "VVOH - Astronex"                   │
└─────────────────────────────────────────────────┘
                       │
                       ▼
          CL6 = "VVOH - Astronex" ✅
```

**Luu y:** PE-Split!CJ6 (hardcode "PI00002-1") la chinh ID PILine — no bo qua toan bo buoc tinh CJ o PE_Unpivot va tra thang vao ket qua CK cua PE_Unpivot. Tuc la PE-Split dang dung PE_Unpivot nhu mot bang tra cuu trung gian da duoc tinh san.

---

## Buoc cuoi: Mapping tiep voi Config510_OLD

Sau khi co CL6 = "VVOH - Astronex", tiep tuc lookup vao **Config PD510 bang LE** (B237:F263):

```
LE2 = XLOOKUP("VVOH - Astronex", PD510!F239:F263, PD510!B239:B263)
    → F243 = "VVOH - Astronex" → B243 = "VVOH"
    → LE2 = "VVOH"

LE1 = XLOOKUP("VVOH", PD510!B239:B263, PD510!D239:D263)
    → B243 = "VVOH" → D243 = "V"
    → LE1 = "V"
```

| Buoc | Gia tri | Nguon |
|------|---------|-------|
| CL6 (Phap nhan) | "VVOH - Astronex" | PE-Split -> PE_Unpivot -> PI_Unpivot -> PM_Unpivot |
| LE2 | "VVOH" | XLOOKUP(CL6, PD510!F239→B239) |
| LE1 | "V" (Vietnam) | XLOOKUP(LE2, PD510!B239→D239) |

### Bang LE trong Config PD510 (B239:F263):

| LE2 Code (B) | Name (C) | LE1 Country (D) | Phap nhan TT (F) |
|-------------|----------|-----------------|-------------------|
| VGOH | Apero HQ Jsc | V | VGOH - APERO HQ |
| VVOT | Terasofts Jsc | V | VGO2 - TeraSofts |
| VVOS | Superminds Jsc | V | VVOS - SuperMinds |
| VVOV | Visionlab Jsc | V | VVOV - VisionLab |
| VVOH | Astronex Jsc | V | VVOH - Astronex |
| BGO1 | Apero Technologies Group Corp | G | BGO1 |
| SGO1 | Tpc Invest Pte. Ltd | S | SGO1 |

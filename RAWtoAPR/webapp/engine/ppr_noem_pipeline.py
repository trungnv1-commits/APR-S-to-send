import pandas as pd
from collections import defaultdict


def _load_hr_data(path: str) -> pd.DataFrame:
    """Load HR_Data supporting both simple and embedded (template with raw area) formats."""
    df_full = pd.read_excel(path, header=None)
    ncols = df_full.shape[1]

    if ncols > 200:
        # Embedded: find CDT header row, typically row 2
        headers_row = 2
        data_start = 3
        raw_col_start = None
        for c in range(ncols):
            if df_full.iloc[headers_row, c] == "CDT":
                raw_col_start = c
                break
        if raw_col_start is None:
            raise ValueError("Embedded HR_Data: CDT header not found")
        raw_col_end = raw_col_start + 9
        headers = [str(df_full.iloc[headers_row, c]).strip() for c in range(raw_col_start, raw_col_end)]
        df_raw = df_full.iloc[data_start:, raw_col_start:raw_col_end].copy()
        df_raw.columns = headers
        df_raw = df_raw.reset_index(drop=True)
        if "Period" in df_raw.columns:
            df_raw = df_raw[df_raw["Period"].notna()].reset_index(drop=True)
        return df_raw
    return pd.read_excel(path)


def _text_before(s: str, sep: str) -> str:
    """Excel TEXTBEFORE equivalent."""
    if not s or pd.isna(s):
        return ""
    s = str(s)
    idx = s.find(sep)
    return s[:idx] if idx >= 0 else s


def _text_after(s: str, sep: str) -> str:
    """Excel TEXTAFTER equivalent."""
    if not s or pd.isna(s):
        return ""
    s = str(s)
    idx = s.find(sep)
    return s[idx + len(sep):] if idx >= 0 else ""


def _map_row(row, c510):
    """Apply Excel formulas from HR_Data spec to extract filter block dimensions.

    Input fields (from HR_Data raw):
      - JZ = CDT: "SHQ1_Headquarters1 I TTE_Tech I  I TTES_Software Quality Assurance"
      - KA = EmpTrack 2: "TE_Technology I QA_Tester"
      - KB = EmpGrade: "LX3"
      - KD = QUI: "Nghỉ" or empty
    """
    cdt_raw = str(row.get("CDT", "") or "")
    emptrack = str(row.get("EmpTrack 2 I Ngạch 2 I RPT 3", "") or "")
    grade = str(row.get("EmpGrade I Cấp bậc", "") or "")

    # 1. CDT1 = XLOOKUP(TEXTBEFORE(JZ,"_"), PD510.D64:D129 -> B64:B129)
    cdt1_key = _text_before(cdt_raw, "_")
    cdt1 = c510.cdt1_lookup.get(cdt1_key, "")

    # 2. CDT2 = XLOOKUP(TEXTBEFORE(TEXTAFTER(JZ," I "),"_"), PD510.D136:D179 -> B136:B179)
    after_i = _text_after(cdt_raw, " I ")
    cdt2_key = _text_before(after_i, "_")
    cdt2 = c510.cdt2_pm_lookup.get(cdt2_key, "")

    # 3. EGT1 = LEFT(KB, 1)
    egt1 = grade[0] if grade else ""

    # 4. EGT2 = RIGHT(KB, 1)
    egt2 = grade[-1] if grade else ""

    # 5. EGT3 = TEXTBEFORE(TEXTAFTER(KA," I "), "_")
    emp_after = _text_after(emptrack, " I ")
    egt3 = _text_before(emp_after, "_")

    # 7. EGT5 = same as EGT3 per spec
    egt5 = egt3

    # 6. EGT4 = IF(EGT5 in {GS,2DA,2DR,3DR}, IF(EGT1="L","GS","Y"), XLOOKUP(EGT5, D992:D1012 -> B992:B1012))
    if egt5 in ("GS", "2DA", "2DR", "3DR"):
        egt4 = "GS" if egt1 == "L" else "Y"
    else:
        egt4 = c510.egt4_lookup.get(egt5, "")

    return {
        "CDT1": cdt1, "CDT2": cdt2, "CDT3": "", "CDT4": "",
        "EGT1": egt1, "EGT2": egt2, "EGT3": egt3, "EGT4": egt4, "EGT5": egt5,
    }


def process_ppr_noem(hr_data_path: str, template_path: str, output_path: str, c510=None):
    """Process PPR-NOEM headcount per Excel spec.

    Requires c510 (ConfigPD510) for CDT1/CDT2/EGT4 lookups.
    """
    if c510 is None:
        from config.config_loader import ConfigPD510
        from pathlib import Path as _P
        cfg_path = _P(template_path).parent / "Config510,530_Old.xlsx"
        c510 = ConfigPD510(str(cfg_path))

    df = _load_hr_data(hr_data_path)
    print(f"  HR_Data loaded: {len(df)} rows")

    if "CDT" not in df.columns:
        raise ValueError(f"CDT column not found")
    df = df[df["CDT"].notna()].copy()
    df = df[df["CDT"].astype(str).str.strip() != ""]
    print(f"  After CDT-not-empty filter: {len(df)} rows")

    # Apply Excel formulas
    dims_list = [_map_row(row, c510) for _, row in df.iterrows()]
    dims_df = pd.DataFrame(dims_list)
    df = df.reset_index(drop=True)
    for c in dims_df.columns:
        df["_" + c] = dims_df[c]

    # Fixed KR block: KRType=KRN, KR1=NOEM, KRName="No. of Employees"
    kr_block = {
        "KRType": "KRN",
        "KR1": "NOEM", "KR2": "", "KR3": "", "KR4": "",
        "KR5": "", "KR6": "", "KR7": "", "KR8": "",
        "KRName": "No. of Employees",
    }

    dim_cols = ["_CDT1", "_CDT2", "_CDT3", "_CDT4",
                "_EGT1", "_EGT2", "_EGT3", "_EGT4", "_EGT5"]

    unique_keys = df[dim_cols].drop_duplicates().reset_index(drop=True)
    print(f"  Unique dimension combinations: {len(unique_keys)}")

    grouped = df.groupby(dim_cols + ["Period"], dropna=False)["Count"].sum().reset_index()
    combo_to_values = defaultdict(lambda: defaultdict(float))
    for _, row in grouped.iterrows():
        key = tuple(row[c] for c in dim_cols)
        period = row["Period"]
        if isinstance(period, str) and period.startswith("M"):
            v = row["Count"]
            combo_to_values[key][period] += float(v) if pd.notna(v) else 0

    aggregated = []
    for _, urow in unique_keys.iterrows():
        key = tuple(urow[c] for c in dim_cols)
        values = dict(combo_to_values.get(key, {}))
        filter_block = {
            "CDT1": urow["_CDT1"], "CDT2": urow["_CDT2"],
            "CDT3": urow["_CDT3"], "CDT4": urow["_CDT4"],
            "PT1": "", "PT2": "", "DU": "",
            "PT1_prev": "", "PT2_prev": "", "DU_prev": "",
            "OwnType": "", "AIType": "",
            "CTY1": "", "CTY2": "", "OSType": "",
            "FU1": "", "FU2": "", "CH": "",
            "EGT1": urow["_EGT1"], "EGT2": urow["_EGT2"], "EGT3": urow["_EGT3"],
            "EGT4": urow["_EGT4"], "EGT5": urow["_EGT5"],
            "HR1": "", "HR2": "", "HR3": "",
            "SEC": "", "PX": "", "PPC": "", "NP": "",
            "LE1": "", "LE2": "", "UNIT": "", "TD_BU": "",
        }
        # BD = TEXTJOIN("-", TRUE, S:BC) per Excel spec
        kr_code_full = "-".join(v for v in filter_block.values() if v)
        filter_full = kr_code_full
        aggregated.append({
            "meta": {
                "kr_block": kr_block,
                "filter_block": filter_block,
                "technical_block": {"KRCodeFull": kr_code_full, "FilterFull": filter_full},
            },
            "values": values,
        })

    print(f"  Output: {len(aggregated)} unique rows")
    from generators.apr_generator import APRGenerator
    gen = APRGenerator(template_path)
    gen.generate(aggregated, output_path, data_start_row=8)
    return len(df), len(aggregated), 0

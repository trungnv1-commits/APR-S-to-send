import openpyxl
import time
from pathlib import Path
from collections import defaultdict
from engine.period_mapping import PERIOD_TO_COL, compute_aggregates

FILTER_COLS = [
    "CDT1","CDT2","CDT3","CDT4",
    "PT1","PT2","DU","PT1_prev","PT2_prev","DU_prev",
    "OwnType","AIType","CTY1","CTY2","OSType",
    "FU1","FU2","CH",
    "EGT1","EGT2","EGT3","EGT4","EGT5",
    "HR1","HR2","HR3","SEC","PX","PPC","NP",
    None, "LE1","LE2","UNIT","TD_BU",
]

EXTRACT_DIR = Path(__file__).parent.parent / "uploads" / "_extracted"


def _extract_sheets(src_xlsm: str, sheet_names: list) -> dict:
    """Extract needed sheets from large .xlsm to small .xlsx (values only, cached).

    Cache is only reused when the cached .xlsx is newer than the source .xlsm.
    If the user uploads a fresher .xlsm, mtime check forces re-extraction so the
    pipeline never silently reads stale data (HR-pipeline bug observed when
    cached extract was 5 days older than the uploaded source).
    """
    EXTRACT_DIR.mkdir(parents=True, exist_ok=True)
    src_name = Path(src_xlsm).stem
    src_mtime = Path(src_xlsm).stat().st_mtime
    results = {}
    needed = []
    for sn in sheet_names:
        dest = EXTRACT_DIR / f"{src_name}__{sn}.xlsx"
        cache_fresh = (
            dest.exists()
            and dest.stat().st_size > 1000
            and dest.stat().st_mtime >= src_mtime
        )
        if cache_fresh:
            results[sn] = str(dest)
            print(f"    [cache] {sn} -> {dest.name} ({dest.stat().st_size // 1024}KB)")
        else:
            if dest.exists():
                print(f"    [stale] {sn} cache ({dest.stat().st_mtime:.0f}) older than source ({src_mtime:.0f}) — re-extracting")
            needed.append(sn)
    if not needed:
        return results

    print(f"  Opening {Path(src_xlsm).name} to extract {needed}...")
    t0 = time.time()
    wb = openpyxl.load_workbook(src_xlsm, data_only=True, read_only=True, keep_vba=True)
    for sn in needed:
        if sn not in wb.sheetnames:
            print(f"    [skip] {sn} not found")
            continue
        dest = EXTRACT_DIR / f"{src_name}__{sn}.xlsx"
        ws_src = wb[sn]
        max_col = min(ws_src.max_column or 300, 300)
        wb_new = openpyxl.Workbook()
        ws_new = wb_new.active
        ws_new.title = sn
        row_count = 0
        for row in ws_src.iter_rows(min_row=1, max_row=ws_src.max_row, max_col=max_col, values_only=True):
            ws_new.append(list(row))
            row_count += 1
        wb_new.save(str(dest))
        wb_new.close()
        results[sn] = str(dest)
        print(f"    [extracted] {sn}: {row_count} rows -> {dest.name} ({dest.stat().st_size // 1024}KB)")
    wb.close()
    print(f"  Extraction done in {round(time.time() - t0, 1)}s")
    return results


def _read_spill_rows(ws, max_row):
    rows = []
    for r in range(8, max_row + 1):
        kr_type = ws.cell(r, 9).value
        if not kr_type:
            continue
        rd = {"KRType": str(kr_type or "")}
        for ki in range(8):
            rd[f"KR{ki+1}"] = str(ws.cell(r, 10 + ki).value or "")
        rd["KRName"] = str(ws.cell(r, 18).value or "")
        fb = {}
        for i, fname in enumerate(FILTER_COLS):
            if fname is None:
                continue
            fb[fname] = str(ws.cell(r, 19 + i).value or "")
        rd["filter_block"] = fb
        rd["BD"] = str(ws.cell(r, 56).value or "")
        rd["BE"] = str(ws.cell(r, 57).value or "")
        jv_val = ws.cell(r, 282).value
        rd["JV"] = str(jv_val or "") if ws.max_column >= 282 else rd["BE"]
        rows.append(rd)
    return rows


def _read_sumifs_data(ws, max_row, max_col, criteria_cols):
    period_codes = {}
    for c in range(79, max_col + 1):
        pc = ws.cell(5, c).value
        if pc and isinstance(pc, str) and pc[0] in "MQHY":
            period_codes[c] = pc
    sum_data = defaultdict(lambda: defaultdict(float))
    for r in range(8, max_row + 1):
        bd_val = str(ws.cell(r, 56).value or "")
        be_val = str(ws.cell(r, 57).value or "")
        jv_val = str(ws.cell(r, 282).value or "") if max_col >= 282 else be_val
        if "JV" in criteria_cols and "BD" in criteria_cols:
            key = (bd_val, jv_val)
        elif "JV" in criteria_cols:
            key = (jv_val,)
        else:
            key = (be_val,)
        for c, pc in period_codes.items():
            v = ws.cell(r, c).value
            if v and isinstance(v, (int, float)):
                sum_data[key][pc] += v
    return sum_data, period_codes


def process_hr_pla(apr_sec_files, ocfg, template_path, output_path):
    """Process HR-PLA. Auto-extracts .xlsm sheets to .xlsx for 10-15x speed."""
    if isinstance(apr_sec_files, str):
        apr_sec_files = [apr_sec_files]

    spill_sheet = ocfg["apr_sec_spill_sheet"]
    sumifs_sheet = ocfg["apr_sec_sumifs_sheet"]
    criteria_cols = ocfg.get("sumifs_criteria", ["JV"])
    data_start_row = ocfg.get("spill_start_row", 9)
    needed_sheets = list(set([spill_sheet, sumifs_sheet]))

    all_spill_rows = []
    all_sum_data = defaultdict(lambda: defaultdict(float))
    total_periods = {}

    for fpath in apr_sec_files:
        fname = Path(fpath).name
        is_xlsm = fname.lower().endswith(".xlsm")

        if is_xlsm:
            print(f"  [{fname}] Auto-extracting {needed_sheets} to .xlsx...")
            extracted = _extract_sheets(fpath, needed_sheets)
        else:
            extracted = {spill_sheet: fpath, sumifs_sheet: fpath}

        # Spill source
        if spill_sheet in extracted:
            print(f"  Reading spill from {Path(extracted[spill_sheet]).name}...")
            wb = openpyxl.load_workbook(extracted[spill_sheet], data_only=True)
            ws = wb[spill_sheet] if spill_sheet in wb.sheetnames else wb.active
            rows = _read_spill_rows(ws, ws.max_row)
            all_spill_rows.extend(rows)
            wb.close()
            print(f"    {spill_sheet}: {len(rows)} spill rows")

        # SUMIFS source
        if sumifs_sheet in extracted:
            print(f"  Reading SUMIFS from {Path(extracted[sumifs_sheet]).name}...")
            wb = openpyxl.load_workbook(extracted[sumifs_sheet], data_only=True)
            ws = wb[sumifs_sheet] if sumifs_sheet in wb.sheetnames else wb.active
            sdata, pcodes = _read_sumifs_data(ws, ws.max_row, ws.max_column, criteria_cols)
            for key, periods in sdata.items():
                for pc, val in periods.items():
                    all_sum_data[key][pc] += val
            total_periods.update(pcodes)
            wb.close()
            print(f"    {sumifs_sheet}: {len(sdata)} SUMIFS keys")

    print(f"  Merged: {len(all_spill_rows)} spill rows, {len(all_sum_data)} SUMIFS keys")

    aggregated = []
    seen_keys = set()
    for srow in all_spill_rows:
        if "JV" in criteria_cols and "BD" in criteria_cols:
            match_key = (srow["BD"], srow["JV"])
        elif "JV" in criteria_cols:
            match_key = (srow["JV"],)
        else:
            match_key = (srow["JV"],)
        if match_key in seen_keys:
            continue
        seen_keys.add(match_key)
        values = dict(all_sum_data.get(match_key, {}))
        kr_block = {f"KR{i+1}": srow[f"KR{i+1}"] for i in range(8)}
        kr_block["KRType"] = srow["KRType"]
        kr_block["KRName"] = srow["KRName"]
        aggregated.append({
            "meta": {
                "kr_block": kr_block,
                "filter_block": srow["filter_block"],
                "technical_block": {"KRCodeFull": srow["BD"], "FilterFull": srow["BE"]},
            },
            "values": values,
        })

    print(f"  Output: {len(aggregated)} unique rows")
    from generators.apr_generator import APRGenerator
    gen = APRGenerator(template_path)
    gen.generate(aggregated, output_path, data_start_row=data_start_row)
    return len(all_spill_rows), len(aggregated), len(total_periods)

from collections import defaultdict


def _make_group_key(row: dict) -> tuple:
    kr = row["kr_block"]
    fb = row["filter_block"]
    parts = [
        kr["KRType"], kr["KR1"], kr["KR2"], kr["KR3"], kr["KR4"],
        kr["KR5"], kr["KR6"], kr["KR7"], kr["KR8"], kr["KRName"],
    ]
    parts.extend(fb.values())
    return tuple(parts)


def aggregate_rows(mapped_rows: list[dict], period_key: str = "period") -> list[dict]:
    groups = {}
    for row in mapped_rows:
        key = _make_group_key(row)
        period = row.get(period_key) or row.get("period")
        if not period:
            continue
        if key not in groups:
            groups[key] = {"meta": row, "values": defaultdict(float)}
        groups[key]["values"][period] += row["value_usd"]
    return [{"meta": g["meta"], "values": dict(g["values"])} for g in groups.values()]


def apply_output_filters(mapped_rows: list[dict], ocfg: dict) -> list[dict]:
    """Apply include/exclude filters based on output sheet config."""
    filtered = mapped_rows

    # Status filter (CFA sheets require Approve)
    req_status = ocfg.get("filter_require_status")
    if req_status:
        filtered = [r for r in filtered if r.get("status") == req_status]

    # KR1 include
    inc_kr1 = ocfg.get("filter_include_kr1")
    if inc_kr1:
        filtered = [r for r in filtered if r["kr_block"]["KR1"] in inc_kr1]

    # KR1 exclude
    exc_kr1 = ocfg.get("filter_exclude_kr1")
    if exc_kr1:
        filtered = [r for r in filtered if r["kr_block"]["KR1"] not in exc_kr1]

    # KRCodeFull exclude (check if any excluded keyword appears in KRCodeFull)
    exc_krfull = ocfg.get("filter_exclude_in_krfull")
    if exc_krfull:
        def _kr_full_str(r):
            tb = r.get("technical_block", {})
            if tb.get("KRCodeFull"):
                return tb["KRCodeFull"]
            kr = r["kr_block"]
            return "-".join(v for v in [kr.get(f"KR{i+1}","") for i in range(8)] if v)
        filtered = [r for r in filtered if not any(kw in _kr_full_str(r).split("-") for kw in exc_krfull)]

    # HR1 include
    inc_hr1 = ocfg.get("filter_include_hr1")
    if inc_hr1:
        filtered = [r for r in filtered if r["filter_block"].get("HR1", "") in inc_hr1]

    # Budget exclude (e.g. "NB | Luu chuyen noi bo" internal transfer)
    exc_budget = ocfg.get("filter_exclude_budget")
    if exc_budget:
        filtered = [r for r in filtered if r.get("budget_raw", "") not in exc_budget]

    # HR1 exclude
    exc_hr1 = ocfg.get("filter_exclude_hr1")
    if exc_hr1:
        filtered = [r for r in filtered if r["filter_block"].get("HR1", "") not in exc_hr1]

    return filtered

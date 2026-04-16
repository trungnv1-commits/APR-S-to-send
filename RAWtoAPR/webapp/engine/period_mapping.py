PERIOD_TO_COL = {}
_base_col = 79  # M2007 = col 79 (1-indexed in openpyxl)
_start_year, _start_month = 2020, 7

for i in range(126):
    y = _start_year + (_start_month + i - 1) // 12
    m = (_start_month + i - 1) % 12 + 1
    code = f"M{y % 100:02d}{m:02d}"
    PERIOD_TO_COL[code] = _base_col + i

_q_base = 205
for yi in range(11):
    year = 2020 + yi
    for qi in range(4):
        code = f"Q{year % 100:02d}{qi + 1:02d}"
        PERIOD_TO_COL[code] = _q_base + yi * 4 + qi

_h_base = 249
for yi in range(11):
    year = 2020 + yi
    for hi in range(2):
        code = f"H{year % 100:02d}{hi + 1:02d}"
        PERIOD_TO_COL[code] = _h_base + yi * 2 + hi

_y_base = 271
for yi in range(11):
    year = 2020 + yi
    code = f"Y{year % 100:02d}"
    PERIOD_TO_COL[code] = _y_base + yi

QUARTER_MAP = {}
HALF_MAP = {}
YEAR_MAP = {}

for i in range(126):
    y = _start_year + (_start_month + i - 1) // 12
    m = (_start_month + i - 1) % 12 + 1
    mcode = f"M{y % 100:02d}{m:02d}"
    q = (m - 1) // 3 + 1
    qcode = f"Q{y % 100:02d}{q:02d}"
    h = 1 if m <= 6 else 2
    hcode = f"H{y % 100:02d}{h:02d}"
    ycode = f"Y{y % 100:02d}"
    QUARTER_MAP.setdefault(qcode, []).append(mcode)
    HALF_MAP.setdefault(hcode, []).append(mcode)
    YEAR_MAP.setdefault(ycode, []).append(mcode)


def compute_aggregates(monthly_values: dict) -> dict:
    all_values = dict(monthly_values)
    for qcode, months in QUARTER_MAP.items():
        total = sum(monthly_values.get(m, 0) for m in months)
        if total != 0:
            all_values[qcode] = total
    for hcode, months in HALF_MAP.items():
        total = sum(monthly_values.get(m, 0) for m in months)
        if total != 0:
            all_values[hcode] = total
    for ycode, months in YEAR_MAP.items():
        total = sum(monthly_values.get(m, 0) for m in months)
        if total != 0:
            all_values[ycode] = total
    return all_values

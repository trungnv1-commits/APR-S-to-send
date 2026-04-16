import openpyxl
from copy import copy
from pathlib import Path
from engine.period_mapping import PERIOD_TO_COL, compute_aggregates

FILTER_COL_MAP = [
    ("CDT1", 19), ("CDT2", 20), ("CDT3", 21), ("CDT4", 22),
    ("PT1", 23), ("PT2", 24), ("DU", 25),
    ("PT1_prev", 26), ("PT2_prev", 27), ("DU_prev", 28),
    ("OwnType", 29), ("AIType", 30),
    ("CTY1", 31), ("CTY2", 32), ("OSType", 33),
    ("FU1", 34), ("FU2", 35), ("CH", 36),
    ("EGT1", 37), ("EGT2", 38), ("EGT3", 39), ("EGT4", 40), ("EGT5", 41),
    ("HR1", 42), ("HR2", 43), ("HR3", 44),
    ("SEC", 45), ("PX", 46), ("PPC", 47), ("NP", 48),
    ("LE1", 50), ("LE2", 51), ("UNIT", 52), ("TD_BU", 53),
]


class APRGenerator:
    def __init__(self, template_path: str):
        self.template_path = template_path

    def generate(self, aggregated_data: list[dict], output_path: str, sheet_name: str = "Template", data_start_row: int = 8):
        wb = openpyxl.load_workbook(self.template_path)
        ws = wb[sheet_name] if sheet_name in wb.sheetnames else wb.active
        data_start = data_start_row

        for idx, group in enumerate(aggregated_data):
            row_num = data_start + idx
            meta = group["meta"]
            monthly_values = group["values"]
            all_values = compute_aggregates(monthly_values)
            kr = meta["kr_block"]
            fb = meta["filter_block"]
            tb = meta["technical_block"]

            # Z Block - SRC = ACT
            ws.cell(row=row_num, column=5, value="ACT")

            # KR Block
            ws.cell(row=row_num, column=9, value=kr["KRType"])
            for ki in range(8):
                v = kr[f"KR{ki+1}"]
                if v:
                    ws.cell(row=row_num, column=10 + ki, value=v)
            ws.cell(row=row_num, column=18, value=kr["KRName"])

            # Filter Block
            for field, col in FILTER_COL_MAP:
                v = fb.get(field, "")
                if v:
                    ws.cell(row=row_num, column=col, value=v)

            # Technical Block
            ws.cell(row=row_num, column=56, value=tb["KRCodeFull"])
            ws.cell(row=row_num, column=57, value=tb["FilterFull"])

            # Period values
            for period_code, amount in all_values.items():
                col_idx = PERIOD_TO_COL.get(period_code)
                if col_idx and amount != 0:
                    ws.cell(row=row_num, column=col_idx, value=amount)

        wb.save(output_path)
        wb.close()
        return output_path

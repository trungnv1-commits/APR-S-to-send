import openpyxl
from pathlib import Path

class ConfigPD510:
    def __init__(self, filepath: str):
        wb = openpyxl.load_workbook(filepath, data_only=True)
        ws = wb['CONFIG PD510']
        self.cdt1_lookup = {}
        self.cdt2_lookup = {}
        self.cdt2_pm_lookup = {}
        self.pt1_lookup = {}
        self.owntype_lookup = {}
        self.egt_lookup = {}
        self.le1_lookup = {}
        self.le2_lookup = {}
        self.egt4_lookup = {}

        self._load_cdt1(ws)
        self._load_cdt2_main(ws)
        self._load_cdt2_pm(ws)
        self._load_pt1(ws)
        self._load_owntype(ws)
        self._load_egt(ws)
        self._load_le(ws)
        self._load_egt4(ws)
        wb.close()

    def _load_cdt1(self, ws):
        for r in range(64, 134):
            key = ws.cell(r, 4).value
            val = ws.cell(r, 2).value
            if key and val:
                self.cdt1_lookup[str(key).strip()] = str(val).strip()

    def _load_cdt2_main(self, ws):
        for r in range(1229, 1877):
            key = ws.cell(r, 5).value
            val = ws.cell(r, 3).value
            if key and val:
                self.cdt2_lookup[str(key).strip()] = str(val).strip()

    def _load_cdt2_pm(self, ws):
        for r in range(136, 180):
            key = ws.cell(r, 4).value
            val = ws.cell(r, 2).value
            if key and val:
                self.cdt2_pm_lookup[str(key).strip()] = str(val).strip()

    def _load_pt1(self, ws):
        for r in range(270, 553):
            key = ws.cell(r, 7).value
            val = ws.cell(r, 6).value
            if key and val:
                self.pt1_lookup[str(key).strip()] = str(val).strip()

    def _load_owntype(self, ws):
        for r in range(746, 869):
            key = ws.cell(r, 4).value
            val = ws.cell(r, 2).value
            if key and val:
                self.owntype_lookup[str(key).strip()] = str(val).strip()

    def _load_egt(self, ws):
        for r in range(1228, 1729):
            key = ws.cell(r, 5).value
            if key:
                egt = tuple(str(ws.cell(r, c).value or '').strip() for c in range(6, 11))
                self.egt_lookup[str(key).strip()] = egt

    def _load_le(self, ws):
        for r in range(239, 264):
            code = ws.cell(r, 2).value
            country = ws.cell(r, 4).value
            phap_nhan = ws.cell(r, 6).value
            if code:
                code_s = str(code).strip()
                if country:
                    self.le1_lookup[code_s] = str(country).strip()
                if phap_nhan:
                    self.le2_lookup[str(phap_nhan).strip()] = code_s

    def _load_egt4(self, ws):
        for r in range(992, 1013):
            key = ws.cell(r, 4).value
            val = ws.cell(r, 2).value
            if key and val:
                self.egt4_lookup[str(key).strip()] = str(val).strip()


class ConfigPD530:
    def __init__(self, filepath: str):
        wb = openpyxl.load_workbook(filepath, data_only=True)
        ws = wb['CONFIG PD530']
        self.hr1_lookup = {}   # key -> HR1 string (backward compat)
        self.hr_lookup = {}    # key -> (HR1, HR2, HR3) tuple
        self.kr_lookup = {}
        self._load(ws)
        wb.close()

    def _load(self, ws):
        for r in range(11, 135):
            raw_code = ws.cell(r, 54).value
            if not raw_code:
                continue
            raw_key = str(raw_code).split("|")[0].strip() if "|" in str(raw_code) else str(raw_code).strip()
            hr1 = ws.cell(r, 43).value
            hr2 = ws.cell(r, 44).value
            hr3 = ws.cell(r, 45).value
            if hr1:
                hr1_s = str(hr1).strip()
                hr2_s = str(hr2).strip() if hr2 else ""
                hr3_s = str(hr3).strip() if hr3 else ""
                self.hr1_lookup[raw_key] = hr1_s
                self.hr_lookup[raw_key] = (hr1_s, hr2_s, hr3_s)
            # KR1-KR8 at cols 12-19
            kr_codes = []
            for c in range(12, 20):
                v = ws.cell(r, c).value
                kr_codes.append(str(v).strip() if v else "")
            # KRType at col 11 (KRF/KRR/KRN)
            kr_type = ws.cell(r, 11).value
            kr_type_s = str(kr_type).strip() if kr_type else ""
            # Try cached formula first (col 52 = TEXTJOIN("-",TRUE,K:S))
            kr_code_full_cached = ws.cell(r, 52).value
            if kr_code_full_cached:
                kr_code_full = str(kr_code_full_cached).strip()
            else:
                # Fallback: rebuild from KRType + KR1-KR8 (skip empties)
                parts = [kr_type_s] + kr_codes
                kr_code_full = "-".join(p for p in parts if p)
            kr_name = ws.cell(r, 20).value
            if kr_code_full and any(kr_codes):
                self.kr_lookup[raw_key] = {
                    "kr_codes": kr_codes,
                    "kr_code_full": kr_code_full,
                    "kr_name": str(kr_name or "").strip(),
                }

    def resolve_kr_from_raw(self, raw_key: str) -> dict:
        if raw_key in self.kr_lookup:
            return self.kr_lookup[raw_key]
        return {
            "kr_codes": ["BAC", "OPX", "GAC", "MGM", "OTH", "", "", ""],
            "kr_code_full": "KRF-BAC-OPX-GAC-MGM-OTH",
            "kr_name": "Unknown",
        }


def load_configs(config_dir: str) -> tuple:
    filepath = str(Path(config_dir) / "Config510,530_Old.xlsx")
    pd510 = ConfigPD510(filepath)
    pd530 = ConfigPD530(filepath)
    return pd510, pd530

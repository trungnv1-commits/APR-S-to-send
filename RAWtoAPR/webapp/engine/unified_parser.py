import pandas as pd
import re
from config.sheet_configs import SHEET_CONFIGS


class UnifiedParser:
    def parse(self, filepath: str, sheet_type: str) -> pd.DataFrame:
        cfg = SHEET_CONFIGS[sheet_type]
        if cfg["read_mode"] == "simple":
            return self._parse_simple(filepath, cfg)
        elif cfg["read_mode"] == "embedded":
            return self._parse_embedded(filepath, cfg)
        raise ValueError(f"Unknown read_mode: {cfg['read_mode']}")

    @staticmethod
    def _pick_best_sheet(filepath: str, base_name: str, period_col: str) -> str:
        """When multiple sheets match base name (e.g. 'OMC (toPL2)' and 'OMC (toPL2) (2)'),
        pick the one with most rows that have the period column populated."""
        xls = pd.ExcelFile(filepath)
        if base_name not in xls.sheet_names:
            # Not found as-is; try fuzzy (case-insensitive strip)
            for s in xls.sheet_names:
                if s.strip().lower() == str(base_name).strip().lower():
                    base_name = s
                    break
            else:
                return base_name  # keep original, let pandas raise
        # Find all sheet variants matching base name (with/without " (N)" suffix)
        base_stripped = re.sub(r"\s*\(\d+\)\s*$", "", base_name).strip()
        candidates = []
        for s in xls.sheet_names:
            s_stripped = re.sub(r"\s*\(\d+\)\s*$", "", s).strip()
            if s_stripped == base_stripped or s == base_name:
                candidates.append(s)
        if len(candidates) <= 1:
            return base_name
        # Pick sheet with most non-null rows in period_col
        best_sheet = base_name
        best_count = -1
        for s in candidates:
            try:
                df = pd.read_excel(filepath, sheet_name=s)
                if period_col in df.columns:
                    cnt = df[period_col].notna().sum()
                else:
                    cnt = len(df)
                if cnt > best_count:
                    best_count = cnt
                    best_sheet = s
            except Exception:
                continue
        return best_sheet

    def _parse_simple(self, filepath: str, cfg: dict) -> pd.DataFrame:
        sheet = cfg["sheet_name"]
        period_col = cfg["col_period"]
        # Auto-pick richest sheet if there are duplicates
        if sheet is not None and not isinstance(sheet, int):
            sheet = self._pick_best_sheet(filepath, sheet, period_col)
        df = pd.read_excel(filepath, sheet_name=sheet, header=cfg["header_row"])
        if period_col in df.columns:
            df = df[df[period_col].notna()].reset_index(drop=True)
        return df

    def _parse_embedded(self, filepath: str, cfg: dict) -> pd.DataFrame:
        sheet = cfg.get("sheet_name")
        cs, ce = cfg["raw_col_start"], cfg["raw_col_end"]
        hr = cfg["header_row"]
        period_col = cfg["col_period"]

        # Read target sheet (explicit sheet_name)
        if sheet is not None:
            df_full = pd.read_excel(filepath, sheet_name=sheet, header=None)
        else:
            df_full = pd.read_excel(filepath, header=None)

        # Auto-detect: embedded (wide template) vs flat (raw data only)
        # Embedded: file has >= raw_col_end+1 columns at expected header row
        total_cols = df_full.shape[1]
        is_embedded = total_cols > ce and hr < df_full.shape[0] and                       df_full.iloc[hr, cs:ce+1].notna().any()

        if is_embedded:
            df_raw = df_full.iloc[hr:, cs:ce+1].copy()
            raw_cols = [str(c).strip() if c and not pd.isna(c) else f"col_{i}"
                        for i, c in enumerate(df_full.iloc[hr, cs:ce+1])]
        else:
            # Flat layout: auto-find header row by searching for period_col name
            header_row = None
            search_limit = min(10, df_full.shape[0])
            for r in range(search_limit):
                row_vals = [str(v).strip() if not pd.isna(v) else "" for v in df_full.iloc[r, :].tolist()]
                if period_col in row_vals:
                    header_row = r
                    break
            if header_row is None:
                # Fallback: try row 0 or row 1
                header_row = 1 if df_full.shape[0] > 1 else 0
            df_raw = df_full.iloc[header_row:, :].copy()
            raw_cols = [str(c).strip() if c and not pd.isna(c) else f"col_{i}"
                        for i, c in enumerate(df_full.iloc[header_row, :])]

        # Deduplicate column names
        seen = {}
        for i, col in enumerate(raw_cols):
            if col in seen:
                seen[col] += 1
                raw_cols[i] = f"{col}_{seen[col]}"
            else:
                seen[col] = 1
        df_raw.columns = raw_cols
        df_raw = df_raw.iloc[1:].reset_index(drop=True)

        if period_col in df_raw.columns:
            df_raw = df_raw[df_raw[period_col].notna()].reset_index(drop=True)
        return df_raw

    @staticmethod
    def detect_sheet_type(filename: str) -> str | None:
        fn = filename.upper()
        if "GI" in fn and "RAW" in fn: return "GI"
        if "OMC" in fn and "RAW" in fn: return "OMC"
        if "TESE" in fn: return "TESE"
        if "PPS" in fn: return "PPS"
        if "PE_SPLIT" in fn or "PE-SPLIT" in fn: return "PE_Split"
        if "PM_UNPIVOT" in fn or "PM UNPIVOT" in fn: return "PM_Unpivot"
        if "HR_DATA" in fn or "HR DATA" in fn: return "HR_Data"
        if "PI_UNPIVOT" in fn or "PI UNPIVOT" in fn: return "PI_Unpivot"
        if "APR-SEC" in fn or "APR_SEC" in fn:
            if "NON" in fn or "NONHQ" in fn or "NON-HQ" in fn:
                return "APR_SEC_NONHQ"
            return "APR_SEC_HQ"
        return None

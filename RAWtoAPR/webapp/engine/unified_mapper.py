import pandas as pd
from config.sheet_configs import SHEET_CONFIGS
from config.config_loader import ConfigPD510, ConfigPD530


class UnifiedMapper:
    def __init__(self, c510: ConfigPD510, c530: ConfigPD530):
        self.c510 = c510
        self.c530 = c530
        self.le_piline_lookup = {}  # PILine ID -> Phap nhan (built from PM_Unpivot)
        self.le_pmline_lookup = {}  # PMLine ID -> Phap nhan (built from PM_Unpivot)

    def build_le_reference(self, pm_unpivot_df):
        """Build PILine/PMLine -> Phap nhan lookup from PM_Unpivot DataFrame."""
        import pandas as pd
        pi_col = "ID PILine"
        pm_col = "ID PMLine"
        bl_col = "Pháp nhân thanh toán"
        if bl_col in pm_unpivot_df.columns:
            for idx in range(len(pm_unpivot_df)):
                row = pm_unpivot_df.iloc[idx]
                bl = row.get(bl_col)
                if pd.isna(bl) or not bl:
                    continue
                bl_s = str(bl).strip()
                if pi_col in pm_unpivot_df.columns:
                    pi = row.get(pi_col)
                    if pd.notna(pi) and str(pi).strip():
                        self.le_piline_lookup[str(pi).strip()] = bl_s
                if pm_col in pm_unpivot_df.columns:
                    pm = row.get(pm_col)
                    if pd.notna(pm) and str(pm).strip():
                        self.le_pmline_lookup[str(pm).strip()] = bl_s
        print(f"  LE ref built: {len(self.le_piline_lookup)} PILine, {len(self.le_pmline_lookup)} PMLine entries")

    def build_le_from_pi_unpivot(self, pi_unpivot_df):
        """Extend LE lookup with PI_Unpivot data. PILines not in PM_Unpivot get default VGOH - APERO HQ."""
        import pandas as pd
        added = 0
        pi_col = "ID PILine"
        if pi_col not in pi_unpivot_df.columns:
            print("  PI_Unpivot: ID PILine column not found")
            return
        for idx in range(len(pi_unpivot_df)):
            pi_id = pi_unpivot_df.iloc[idx].get(pi_col)
            if pd.isna(pi_id):
                continue
            pi_s = str(pi_id).strip()
            if pi_s in self.le_piline_lookup:
                continue
            self.le_piline_lookup[pi_s] = "VGOH - APERO HQ"
            added += 1
        print(f"  PI_Unpivot: added {added} PILine entries (default VGOH). Total: {len(self.le_piline_lookup)}")

    def map_sheet(self, df: pd.DataFrame, sheet_type: str) -> list[dict]:
        cfg = SHEET_CONFIGS[sheet_type]
        results = []
        for idx in range(len(df)):
            mapped = self._map_one_row(df.iloc[idx], cfg)
            if mapped:
                results.append(mapped)
        return results

    def _get_col(self, row, col_name):
        if not col_name or col_name not in row.index:
            return None
        v = row[col_name]
        if isinstance(v, pd.Series):
            v = v.iloc[0]
        if pd.isna(v):
            return None
        return v

    def _get_numeric(self, row, col_name):
        v = self._get_col(row, col_name)
        if v is None:
            return 0
        if isinstance(v, str):
            try:
                return float(v.replace(",", ""))
            except (ValueError, AttributeError):
                return 0
        try:
            return float(v)
        except (ValueError, TypeError):
            return 0

    def _split_pipe(self, val):
        if val and "|" in str(val):
            return str(val).split("|")[0].strip()
        return str(val).strip() if val else ""

    def _map_one_row(self, raw, cfg: dict) -> dict | None:
        pnl_raw = self._get_col(raw, cfg.get("col_pnl"))
        marketer_raw = self._get_col(raw, cfg.get("col_marketer"))
        product_raw = self._get_col(raw, cfg.get("col_product_id"))
        partner_raw = self._get_col(raw, cfg.get("col_partner"))
        value_usd = self._get_numeric(raw, cfg.get("col_usd"))
        value_vnd = self._get_numeric(raw, cfg.get("col_vnd"))
        period = self._get_col(raw, cfg.get("col_period"))
        period_cfa = self._get_col(raw, cfg.get("col_period_cfa"))

        if not period or not isinstance(period, str) or not period.startswith("M"):
            return None

        # CDT1
        cdt1_key = self._split_pipe(pnl_raw) if pnl_raw else ""
        cdt1 = self.c510.cdt1_lookup.get(cdt1_key, "HQ1") if cdt1_key else "HQ1"

        # CDT4
        cdt4 = ""
        if marketer_raw and marketer_raw != 0 and str(marketer_raw).lower() != "null":
            cdt4 = str(marketer_raw).strip()

        # CDT2
        cdt2 = ""
        if cfg.get("cdt2_lookup_type") == "main" and cdt4:
            cdt2 = self.c510.cdt2_lookup.get(cdt4, "")
        elif cfg.get("cdt2_lookup_type") == "pm":
            cc_raw = self._get_col(raw, cfg.get("col_cdt2_raw"))
            if cc_raw:
                cc_key = self._split_pipe(cc_raw)
                cdt2 = self.c510.cdt2_pm_lookup.get(cc_key, "")

        cdt3 = ""

        # PT
        pt2, pt1 = "", ""
        if cfg.get("has_pt"):
            if product_raw and product_raw != 0 and str(product_raw).lower() != "null":
                pt2 = str(product_raw).strip()
            pt1 = self.c510.pt1_lookup.get(pt2, "OT") if pt2 else ""

        # OwnType
        owntype = ""
        if cfg.get("has_owntype"):
            if not partner_raw or str(partner_raw).strip() == "":
                owntype = "IH"
            else:
                owntype = self.c510.owntype_lookup.get(str(partner_raw).strip(), "PN")

        # EGT
        egt = ("", "", "", "", "")
        if cfg.get("has_egt") and cdt4:
            egt = self.c510.egt_lookup.get(cdt4, ("", "", "", "", ""))

        # LE
        le1, le2 = "", ""
        if cfg.get("has_le"):
            phap_nhan = ""
            if cfg.get("le_lookup_mode") == "via_pm_unpivot":
                # PE_Split: lookup PILine ID -> Phap nhan via PM_Unpivot reference
                le_ref = self._get_col(raw, cfg.get("col_le_ref"))
                if le_ref and str(le_ref).strip():
                    le_ref_s = str(le_ref).strip()
                    if "PI" in le_ref_s:
                        phap_nhan = self.le_piline_lookup.get(le_ref_s, "")
                    else:
                        phap_nhan = self.le_pmline_lookup.get(le_ref_s, "")
                if not phap_nhan:
                    phap_nhan = "VGOH - APERO HQ"
            else:
                # PM_Unpivot: direct col_le_raw = Phap nhan thanh toan
                phap_nhan = str(self._get_col(raw, cfg.get("col_le_raw")) or "").strip()
            if phap_nhan:
                le2 = self.c510.le2_lookup.get(phap_nhan, "")
                le1 = self.c510.le1_lookup.get(le2, "") if le2 else ""

        # HR1, HR2, HR3
        hr1 = cfg.get("hr1_default", "")
        hr2, hr3 = "", ""
        if hr1 is None:
            budget_raw = self._get_col(raw, cfg.get("col_budget"))
            if budget_raw:
                budget_key = self._split_pipe(budget_raw)
                hr_tuple = self.c530.hr_lookup.get(budget_key)
                if hr_tuple:
                    hr1, hr2, hr3 = hr_tuple
                else:
                    hr1 = self.c530.hr1_lookup.get(budget_key, "")
            else:
                hr1 = ""

        # KR Block
        if cfg.get("kr_resolve_mode") == "dynamic_from_pnl":
            kr_info = self.c530.resolve_kr_from_raw(str(pnl_raw or ""))
        elif cfg.get("kr_resolve_mode") == "dynamic_from_budget":
            budget_raw = self._get_col(raw, cfg.get("col_budget"))
            budget_key = self._split_pipe(budget_raw) if budget_raw else ""
            kr_info = self.c530.resolve_kr_from_raw(budget_key)
        else:
            kr_info = {
                "kr_codes": cfg["kr_codes"],
                "kr_code_full": cfg["kr_code_full"],
                "kr_name": cfg["kr_name"],
            }

        fb = {
            "CDT1": cdt1, "CDT2": cdt2, "CDT3": cdt3, "CDT4": cdt4,
            "PT1": pt1, "PT2": pt2, "DU": "",
            "PT1_prev": "", "PT2_prev": "", "DU_prev": "",
            "OwnType": owntype, "AIType": "",
            "CTY1": "", "CTY2": "", "OSType": "",
            "FU1": "", "FU2": "", "CH": "",
            "EGT1": egt[0], "EGT2": egt[1], "EGT3": egt[2], "EGT4": egt[3], "EGT5": egt[4],
            "HR1": hr1, "HR2": hr2, "HR3": hr3,
            "SEC": "", "PX": "", "PPC": "", "NP": "",
            "LE1": le1, "LE2": le2, "UNIT": "", "TD_BU": "",
        }
        filter_full = "-".join(v for v in fb.values() if v)
        return {
            "kr_block": {
                "KRType": cfg["kr_type"],
                "KR1": kr_info["kr_codes"][0], "KR2": kr_info["kr_codes"][1],
                "KR3": kr_info["kr_codes"][2], "KR4": kr_info["kr_codes"][3],
                "KR5": kr_info["kr_codes"][4], "KR6": kr_info["kr_codes"][5],
                "KR7": kr_info["kr_codes"][6], "KR8": kr_info["kr_codes"][7],
                "KRName": kr_info["kr_name"],
            },
            "filter_block": fb,
            "technical_block": {
                "KRCodeFull": kr_info["kr_code_full"],
                "FilterFull": filter_full,
            },
            "period": period,
            "period_cfa": period_cfa if period_cfa and isinstance(period_cfa, str) else None,
            "value_usd": value_usd,
            "value_vnd": value_vnd,
            "status": self._get_col(raw, cfg.get("col_status")) or "Reject",
            "budget_raw": str(self._get_col(raw, cfg.get("col_budget")) or ""),
        }

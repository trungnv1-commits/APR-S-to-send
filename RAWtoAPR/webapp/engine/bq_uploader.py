import re, uuid, os
import pandas as pd
import numpy as np
from datetime import datetime, timezone
from google.cloud import bigquery

# ============================================================
# CONFIG
# ============================================================
PROJECT_ID = "fp-a-project"
DS_INPUT = "alloc_input"
SO_ROWS_TABLE = f"{PROJECT_ID}.{DS_INPUT}.so_rows_v2"
# GCS staging removed - direct DataFrame upload


# ============================================================
# COLUMN NORMALIZATION (from notebook Cell 3-4)
# ============================================================
def normalize_col(name):
    s = "" if name is None else str(name)
    s = s.strip()
    if s.lower().startswith("unnamed"):
        return ""
    s = s.replace("\n", " ").replace("\r", " ")
    s = s.replace("/", "_").replace("-", "_")
    s = re.sub(r"\s+", "_", s)
    s = re.sub(r"__+", "_", s)
    return s.strip("_").lower()

TIME_PATTERNS = {
    "month": re.compile(r"^time.*_m\d{4}(_|$)", re.IGNORECASE),
    "quarter": re.compile(r"^time.*_q\d{4}(_|$)", re.IGNORECASE),
    "half": re.compile(r"^time.*_h\d{4}(_|$)", re.IGNORECASE),
    "year": re.compile(r"^time.*_y\d{2,4}(_|$)", re.IGNORECASE),
}

def is_time_col_norm(c):
    c_lower = (c or "").lower().strip()
    return any(p.search(c_lower) for p in TIME_PATTERNS.values())

# ============================================================
# RENAME MAP (from notebook Cell 4)
# ============================================================
BASE_RENAME_MAP = {}
BASE_RENAME_MAP.update({
    "now_y_block_krblock_krtype": "now_y_block_fnf_fnf",
    "now_y_block_krblock_fnf_fnf": "now_y_block_fnf_fnf",
    "now_y_block_krtype": "now_y_block_fnf_fnf",
    "now_y_block_fnf_fnf": "now_y_block_fnf_fnf",
})
for i in range(1, 9):
    BASE_RENAME_MAP.update({
        f"now_y_block_krblock_kr_code_kr{i}": f"now_y_block_kr_item_code_kr{i}",
        f"now_y_block_krblock_kr_type_code_kr{i}": f"now_y_block_kr_item_code_kr{i}",
        f"now_y_block_kr_code_kr{i}": f"now_y_block_kr_item_code_kr{i}",
        f"now_y_block_kr_type_code_kr{i}": f"now_y_block_kr_item_code_kr{i}",
        f"now_y_block_kr_item_code_kr{i}": f"now_y_block_kr_item_code_kr{i}",
    })
BASE_RENAME_MAP.update({
    "now_y_block_krblock_kr_name": "now_y_block_kr_item_name",
    "now_y_block_krblock_kr_type_name": "now_y_block_kr_item_name",
    "now_y_block_kr_name": "now_y_block_kr_item_name",
    "now_y_block_kr_type_name": "now_y_block_kr_item_name",
    "now_y_block_kr_item_name": "now_y_block_kr_item_name",
    "z_block_zblock2_alt": "now_zblock2_alt",
    "now_zblock2_alt": "now_zblock2_alt",
})
for i in range(1, 5):
    BASE_RENAME_MAP[f"now_y_block_filterblock_cdt_cdt{i}"] = f"now_y_block_cdt_cdt{i}"
BASE_RENAME_MAP.update({
    "now_y_block_filterblock_ptnow_pt1": "now_y_block_ptnow_pt1",
    "now_y_block_filterblock_ptnow_pt2": "now_y_block_ptnow_pt2",
    "now_y_block_filterblock_ptnow_duration": "now_y_block_ptnow_duration",
    "now_y_block_filterblock_ptprev_pt1": "now_y_block_ptprev_pt1",
    "now_y_block_filterblock_ptprev_pt2": "now_y_block_ptprev_pt2",
    "now_y_block_filterblock_ptprev_duration": "now_y_block_ptprev_duration",
    "now_y_block_filterblock_ptfix_owntype": "now_y_block_ptfix_owntype",
    "now_y_block_filterblock_ptfix_aitype": "now_y_block_ptfix_aitype",
    "now_y_block_filterblock_ptsub_cty1": "now_y_block_ptsub_cty1",
    "now_y_block_filterblock_ptsub_cty2": "now_y_block_ptsub_cty2",
    "now_y_block_filterblock_ptsub_ostype": "now_y_block_ptsub_ostype",
    "now_y_block_filterblock_funnel_fu1": "now_y_block_funnel_fu1",
    "now_y_block_filterblock_funnel_fu2": "now_y_block_funnel_fu2",
    "now_y_block_filterblock_channel_ch": "now_y_block_channel_ch",
    "now_y_block_filterblock_employee_egt1": "now_y_block_employee_egt1",
    "now_y_block_filterblock_employee_egt2": "now_y_block_employee_egt2",
    "now_y_block_filterblock_employee_egt3": "now_y_block_employee_egt3",
    "now_y_block_filterblock_employee_egt4": "now_y_block_employee_egt4",
    "now_y_block_filterblock_hr_hr1": "now_y_block_hr_hr1",
    "now_y_block_filterblock_hr_hr2": "now_y_block_hr_hr2",
    "now_y_block_filterblock_hr_hr3": "now_y_block_hr_hr3",
    "now_y_block_filterblock_sec": "now_y_block_sec",
    "now_y_block_filterblock_period_mx": "now_y_block_period_mx",
    "now_y_block_filterblock_period_dx": "now_y_block_period_dx",
    "now_y_block_filterblock_period_ppc": "now_y_block_period_ppc",
    "now_y_block_filterblock_period_np": "now_y_block_period_np",
    "now_y_block_filterblock_le_le1": "now_y_block_le_le1",
    "now_y_block_filterblock_le_le2": "now_y_block_le_le2",
    "now_y_block_filterblock_unit": "now_y_block_unit",
    "from_y_block_filterblock_period_dx": "now_y_block_period_dx",
    "from_y_block_filterblock_period_ppc": "now_y_block_period_ppc",
    "from_y_block_filterblock_period_np": "now_y_block_period_np",
    "from_y_block_filterblock_le_le1": "now_y_block_le_le1",
    "from_y_block_filterblock_le_le2": "now_y_block_le_le2",
    "from_y_block_filterblock_unit": "now_y_block_unit",
})

TIME_NP_RE = re.compile(r"^time_x_block_np_m(\d{4})_value$")

def apply_rename(col):
    c2 = BASE_RENAME_MAP.get(col, col)
    m = TIME_NP_RE.match(c2)
    return f"time_x_block_m{m.group(1)}_value" if m else c2

# ============================================================
# BQ SCHEMA LOADER
# ============================================================
def load_bq_schema(bq_client):
    table = bq_client.get_table(SO_ROWS_TABLE)
    schema_fields = [
        {"name": f.name, "type": f.field_type, "mode": f.mode or "NULLABLE"}
        for f in table.schema
    ]
    schema_cols = [x["name"] for x in schema_fields]
    schema_types = {x["name"]: x["type"].upper() for x in schema_fields}
    schema_norm_set = set(normalize_col(c) for c in schema_cols if normalize_col(c))
    norm_to_real = {}
    for real in schema_cols:
        k = normalize_col(real)
        if k and k not in norm_to_real:
            norm_to_real[k] = real
    return schema_fields, schema_cols, schema_types, schema_norm_set, norm_to_real

# ============================================================
# TYPE CASTING
# ============================================================
def to_numeric_safe(s, scale=9):
    x = pd.to_numeric(s, errors="coerce")
    return x.round(scale) if scale is not None else x

def cast_by_bq_type(df_in, schema_types):
    out = df_in.copy()
    for c in out.columns:
        t = schema_types.get(c, "STRING")
        if out[c].dtype == "object" or str(out[c].dtype).startswith("string"):
            out[c] = out[c].replace({"#REF!": pd.NA, "#VALUE!": pd.NA, "#DIV/0!": pd.NA})
        if t in ("STRING", "GEOGRAPHY", "JSON"):
            out[c] = out[c].astype("string")
        elif t in ("INT64", "INTEGER"):
            out[c] = pd.to_numeric(out[c], errors="coerce").astype("Int64")
        elif t in ("FLOAT64", "FLOAT"):
            out[c] = pd.to_numeric(out[c], errors="coerce").astype("float64")
        elif t in ("NUMERIC", "BIGNUMERIC"):
            out[c] = to_numeric_safe(out[c], scale=9)
        elif t in ("BOOL", "BOOLEAN"):
            out[c] = out[c].map(lambda v: (
                True if str(v).strip().lower() in ("true", "1", "yes") else
                False if str(v).strip().lower() in ("false", "0", "no") else pd.NA
            )).astype("boolean")
        elif t == "DATE":
            out[c] = pd.to_datetime(out[c], errors="coerce").dt.date
        elif t in ("TIMESTAMP", "DATETIME"):
            out[c] = pd.to_datetime(out[c], errors="coerce")
        else:
            out[c] = out[c].astype("string")
    return out

# ============================================================
# MAIN UPLOAD FUNCTION
# ============================================================
def upload_so330_to_bq(filepath: str, key_path: str) -> dict:
    '''Upload SO-330.xlsx to BigQuery so_rows_v2 table.

    Args:
        filepath: Path to SO-330.xlsx file
        key_path: Path to GCP service account JSON key

    Returns:
        dict with status, rows_uploaded, batch_id, message
    '''
    os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = key_path
    bq_client = bigquery.Client(project=PROJECT_ID)
    # Direct upload - no GCS client needed

    # 1. Load BQ schema
    schema_fields, schema_cols, schema_types, schema_norm_set, norm_to_real = load_bq_schema(bq_client)

    # 2. Read Excel + detect header
    xls = pd.ExcelFile(filepath, engine="openpyxl")
    # Pick sheet (prefer SO-330)
    sheet_name = xls.sheet_names[0]
    for s in xls.sheet_names:
        if "SO" in s.upper() or "330" in s:
            sheet_name = s
            break

    # Scan header rows
    preview = pd.read_excel(filepath, sheet_name=sheet_name, header=None, nrows=20, engine="openpyxl")
    best_row, best_score = 0, -1
    for r in range(min(20, len(preview))):
        cols_norm = [normalize_col(x) for x in preview.iloc[r, :].tolist()]
        cols_remapped = [apply_rename(c) for c in cols_norm]
        matched = len(set(c for c in cols_remapped if c) & schema_norm_set)
        time_like = sum(1 for c in cols_remapped if is_time_col_norm(c))
        score = matched * 3 + time_like * 2
        if score > best_score:
            best_score = score
            best_row = r

    # 3. Read data
    df = pd.read_excel(filepath, sheet_name=sheet_name, header=best_row, engine="openpyxl")
    df.columns = [normalize_col(c) for c in df.columns]
    df.columns = [apply_rename(c) for c in df.columns]
    df = df.loc[:, [c for c in df.columns if c]]
    df = df.dropna(how="all")

    # Remove junk rows
    for c in ["time_x_block_upload_at", "i_o"]:
        if c in df.columns:
            df.drop(columns=[c], inplace=True)

    # Forward fill Z-Block
    z_cols = [c for c in df.columns if c.startswith("z_block") or c == "now_zblock2_alt"]
    if z_cols:
        df[z_cols] = df[z_cols].ffill()

    # Keep rows with data
    t_cols = [c for c in df.columns if is_time_col_norm(c)]
    if z_cols and t_cols:
        df = df[df[z_cols].notna().any(axis=1) | df[t_cols].notna().any(axis=1)]

    rows_cleaned = len(df)

    # 4. Auto-add new time columns
    new_time_cols = [c for c in t_cols if c not in schema_norm_set]
    if new_time_cols:
        for c in new_time_cols:
            try:
                bq_client.query(f"ALTER TABLE `{SO_ROWS_TABLE}` ADD COLUMN IF NOT EXISTS `{c}` NUMERIC").result()
            except Exception:
                pass
        schema_fields, schema_cols, schema_types, schema_norm_set, norm_to_real = load_bq_schema(bq_client)

    # 5. Align schema
    rename_dict = {c: norm_to_real[c] for c in df.columns if c in norm_to_real}
    df = df.rename(columns=rename_dict)
    for c in schema_cols:
        if c not in df.columns:
            df[c] = pd.NA
    df = df[schema_cols].copy()

    # 6. Add metadata
    batch_id = str(uuid.uuid4())
    source_filename = os.path.basename(filepath)
    df["source_row_no"] = np.arange(1, len(df) + 1)
    df["so_row_id"] = [f"{batch_id}:{i:06d}" for i in range(1, len(df) + 1)]
    df["uploaded_at"] = datetime.now(timezone.utc).isoformat()
    df["upload_batch_id"] = batch_id
    df["source_file"] = source_filename

    # 7. Cast types
    df_cast = cast_by_bq_type(df, schema_types)

    # 8. Dedup: delete old data for this source
    q_del = f"DELETE FROM `{SO_ROWS_TABLE}` WHERE source_file = @src"
    bq_client.query(q_del, job_config=bigquery.QueryJobConfig(
        query_parameters=[bigquery.ScalarQueryParameter("src", "STRING", source_filename)]
    )).result()

    # 9. Upload to BigQuery via CSV buffer (avoids pyarrow type issues)
    import io
    csv_buffer = io.BytesIO()
    df_cast.to_csv(csv_buffer, index=False)
    csv_buffer.seek(0)
    job_config = bigquery.LoadJobConfig(
        source_format=bigquery.SourceFormat.CSV,
        skip_leading_rows=1,
        allow_quoted_newlines=True,
        write_disposition=bigquery.WriteDisposition.WRITE_APPEND,
        schema=[bigquery.SchemaField(f["name"], f["type"], mode=f.get("mode", "NULLABLE")) for f in schema_fields],
    )
    bq_client.load_table_from_file(csv_buffer, SO_ROWS_TABLE, job_config=job_config).result()

    return {
        "status": "ok",
        "rows_uploaded": len(df_cast),
        "rows_cleaned": rows_cleaned,
        "batch_id": batch_id,
        "source_file": source_filename,
        "sheet": sheet_name,
        "header_row": best_row,
        "table": SO_ROWS_TABLE,
    }

import re
from google.cloud import bigquery

PROJECT_ID = "fp-a-project"
DS_INPUT = "alloc_input"
DS_STAGE = "alloc_stage"
SO_ROWS_TABLE = f"{PROJECT_ID}.{DS_INPUT}.so_rows_v2"
SO_CELL_RAW_TABLE = f"{PROJECT_ID}.{DS_STAGE}.so_cell_raw_v2"
SO_CELL_PROCESSED_TABLE = f"{PROJECT_ID}.{DS_STAGE}.so_cell_processed_v2"

TIME_REGEX = re.compile(r"^time.*_m\d{4}(_|$)", re.IGNORECASE)

CORE_ATTRS = [
    "z_block_zblock1_category", "z_block_zblock1_pack",
    "z_block_zblock1_scenario", "z_block_zblock1_source",
    "z_block_zblock1_frequency", "z_block_zblock1_run",
    "now_zblock2_alt",
    "now_y_block_fnf_fnf",
    "now_y_block_kr_item_code_kr1", "now_y_block_kr_item_code_kr2",
    "now_y_block_kr_item_code_kr3", "now_y_block_kr_item_code_kr4",
    "now_y_block_kr_item_code_kr5", "now_y_block_kr_item_code_kr6",
    "now_y_block_kr_item_code_kr7", "now_y_block_kr_item_code_kr8",
    "now_y_block_kr_item_name",
    "now_y_block_cdt_cdt1", "now_y_block_cdt_cdt2",
    "now_y_block_cdt_cdt3", "now_y_block_cdt_cdt4",
    "now_y_block_ptnow_pt1", "now_y_block_ptnow_pt2", "now_y_block_ptnow_duration",
    "now_y_block_ptprev_pt1", "now_y_block_ptprev_pt2", "now_y_block_ptprev_duration",
    "now_y_block_ptfix_owntype", "now_y_block_ptfix_aitype",
    "now_y_block_ptsub_cty1", "now_y_block_ptsub_cty2", "now_y_block_ptsub_ostype",
    "now_y_block_funnel_fu1", "now_y_block_funnel_fu2",
    "now_y_block_channel_ch",
    "now_y_block_employee_egt1", "now_y_block_employee_egt2",
    "now_y_block_employee_egt3", "now_y_block_employee_egt4",
    "now_y_block_employee_egt5",
    "now_y_block_hr_hr1", "now_y_block_hr_hr2", "now_y_block_hr_hr3",
    "now_y_block_sec",
    "now_y_block_period_px", "now_y_block_period_ppc", "now_y_block_period_np",
    "now_y_block_le_le1", "now_y_block_le_le2",
    "now_y_block_unit", "now_y_block_td_bu",
]

METADATA_COLS = [
    "upload_batch_id", "uploaded_at", "source_file",
    "uploaded_by", "source_row_no", "so_row_id",
]


def convert_rows_to_cells(batch_id: str, key_path: str) -> dict:
    """Convert so_rows_v2 (ROW format) to so_cell_processed_v2 (CELL format).

    Ports Notebook 2 MERGE/UNPIVOT logic: 1 row x 126 periods = 126 cells.
    """
    import os
    os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = key_path
    bq = bigquery.Client(project=PROJECT_ID)

    # 1. Detect TIME columns from so_rows schema
    cols_q = f"""
    SELECT column_name FROM `{PROJECT_ID}.{DS_INPUT}.INFORMATION_SCHEMA.COLUMNS`
    WHERE table_name = 'so_rows_v2' ORDER BY ordinal_position
    """
    all_cols = [r[0] for r in bq.query(cols_q).result()]
    time_cols = [c for c in all_cols if TIME_REGEX.search(c.lower().strip())]

    if not time_cols:
        return {"status": "error", "msg": "No TIME columns found in so_rows_v2"}

    # 2. Get all columns from so_cell target table
    table_raw = bq.get_table(SO_CELL_RAW_TABLE)
    all_bq_cols = [f.name for f in table_raw.schema]

    # 3. Build SELECT clause for attrs (with safe TIMESTAMP cast)
    select_parts = []
    for c in (METADATA_COLS + CORE_ATTRS):
        if c == "uploaded_at":
            select_parts.append(f"SAFE_CAST(`{c}` AS TIMESTAMP) AS `{c}`")
        else:
            select_parts.append(f"`{c}`")
    select_clause = ",\n    ".join(select_parts)

    # 4. Build TIME columns for UNPIVOT
    time_cols_quoted = ", ".join([f"`{c}`" for c in time_cols])

    # 5. Build INSERT/VALUES based on target schema
    source_data_cols = set(METADATA_COLS + CORE_ATTRS + ["now_np", "now_value", "time_col_name"])
    insert_cols = ", ".join([f"`{c}`" for c in all_bq_cols])
    values_parts = []
    for col in all_bq_cols:
        if col in source_data_cols:
            if col == "uploaded_at":
                values_parts.append("SAFE_CAST(S.`uploaded_at` AS TIMESTAMP)")
            else:
                values_parts.append(f"S.`{col}`")
        else:
            values_parts.append("NULL")
    values_str = ", ".join(values_parts)

    # 6. Build UPDATE SET
    update_cols = ["uploaded_at", "source_file", "uploaded_by", "source_row_no"] + CORE_ATTRS + ["now_value", "time_col_name"]
    update_set = ",\n    ".join([f"T.`{c}` = S.`{c}`" for c in update_cols if c in all_bq_cols])

    # 7. Execute MERGE into so_cell_raw
    sql_merge = f"""
    MERGE `{SO_CELL_RAW_TABLE}` T
    USING (
      WITH unpivoted AS (
        SELECT
          {select_clause},
          LOWER(time_col) AS time_col_name,
          REGEXP_EXTRACT(LOWER(time_col), r'_m(\d{{4}})') AS period_yymm,
          SAFE_CAST(val AS NUMERIC) AS now_value
        FROM `{SO_ROWS_TABLE}`
        UNPIVOT(val FOR time_col IN ({time_cols_quoted}))
        WHERE upload_batch_id = @b
          AND val IS NOT NULL
      )
      SELECT *, CONCAT('M', period_yymm) AS now_np
      FROM unpivoted
    ) S
    ON T.upload_batch_id = S.upload_batch_id
       AND T.so_row_id = S.so_row_id
       AND T.now_np = S.now_np
    WHEN MATCHED THEN
      UPDATE SET {update_set}
    WHEN NOT MATCHED THEN
      INSERT ({insert_cols})
      VALUES ({values_str})
    """

    job_cfg = bigquery.QueryJobConfig(
        query_parameters=[bigquery.ScalarQueryParameter("b", "STRING", batch_id)]
    )

    bq.query(sql_merge, job_config=job_cfg).result()

    # Count cells in raw
    q_count = f"SELECT COUNT(*) as cnt FROM `{SO_CELL_RAW_TABLE}` WHERE upload_batch_id = @b"
    raw_count = list(bq.query(q_count, job_config=job_cfg).result())[0]["cnt"]

    # 8. MERGE into so_cell_processed (copy from raw)
    select_s_cols = []
    for col in all_bq_cols:
        if col == "uploaded_at":
            select_s_cols.append(f"CAST(S_RAW.`{col}` AS TIMESTAMP) AS `{col}`")
        else:
            select_s_cols.append(f"S_RAW.`{col}`")
    select_s_str = ",\n    ".join(select_s_cols)

    sql_merge_proc = f"""
    MERGE `{SO_CELL_PROCESSED_TABLE}` T
    USING (
      SELECT {select_s_str}
      FROM `{SO_CELL_RAW_TABLE}` S_RAW
      WHERE S_RAW.upload_batch_id = @b
    ) S
    ON T.upload_batch_id = S.upload_batch_id
       AND T.so_row_id = S.so_row_id
       AND T.now_np = S.now_np
    WHEN MATCHED THEN
      UPDATE SET
        uploaded_at = CAST(S.uploaded_at AS TIMESTAMP),
        source_file = S.source_file,
        uploaded_by = S.uploaded_by,
        source_row_no = S.source_row_no,
        {", ".join([f"`{c}` = S.`{c}`" for c in CORE_ATTRS])},
        now_value = S.now_value,
        time_col_name = S.time_col_name
    WHEN NOT MATCHED THEN
      INSERT ({", ".join([f"`{col}`" for col in all_bq_cols])})
      VALUES ({", ".join([
          f"CAST(S.`uploaded_at` AS TIMESTAMP)" if col == "uploaded_at" else f"S.`{col}`"
          for col in all_bq_cols
      ])})
    """

    bq.query(sql_merge_proc, job_config=job_cfg).result()

    proc_count = list(bq.query(
        f"SELECT COUNT(*) as cnt FROM `{SO_CELL_PROCESSED_TABLE}` WHERE upload_batch_id = @b",
        job_config=job_cfg
    ).result())[0]["cnt"]

    return {
        "status": "ok",
        "batch_id": batch_id,
        "cells_raw": raw_count,
        "cells_processed": proc_count,
        "time_cols_unpivoted": len(time_cols),
    }

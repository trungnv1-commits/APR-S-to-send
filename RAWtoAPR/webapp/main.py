import os, sys, shutil, time, traceback
from pathlib import Path
from fastapi import FastAPI, UploadFile, File, Request
from fastapi.responses import HTMLResponse, FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi.middleware.cors import CORSMiddleware

BASE_DIR = Path(__file__).parent
sys.path.insert(0, str(BASE_DIR))

from config.config_loader import load_configs
from config.sheet_configs import SHEET_CONFIGS, OUTPUT_SHEETS
from engine.unified_parser import UnifiedParser
from engine.unified_mapper import UnifiedMapper
from engine.aggregator import aggregate_rows, apply_output_filters
from generators.apr_generator import APRGenerator

app = FastAPI(title="RAW to APR Converter")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5174", "http://127.0.0.1:5174"],
    allow_methods=["*"],
    allow_headers=["*"],
)
templates = Jinja2Templates(directory=str(BASE_DIR / "templates"))
app.mount("/static", StaticFiles(directory=str(BASE_DIR / "static")), name="static")

UPLOAD_DIR = BASE_DIR / "uploads"
OUTPUT_DIR = BASE_DIR / "output"
CONFIG_DIR = Path(os.environ.get("CONFIG_DIR", str(BASE_DIR / "config_data")))
TEMPLATE_FILE = Path(os.environ.get("TEMPLATE_FILE", str(BASE_DIR / "config_data" / "PPR_Template.xlsx")))
UPLOAD_DIR.mkdir(exist_ok=True)
OUTPUT_DIR.mkdir(exist_ok=True)

print(f"Loading configs from {CONFIG_DIR}...")
pd510, pd530 = load_configs(str(CONFIG_DIR))
print(f"  CDT1: {len(pd510.cdt1_lookup)} | CDT2: {len(pd510.cdt2_lookup)} | PT1: {len(pd510.pt1_lookup)}")
print(f"  OwnType: {len(pd510.owntype_lookup)} | EGT: {len(pd510.egt_lookup)} | PD530 KR: {len(pd530.kr_lookup)}")
print("Configs loaded OK.")

parser = UnifiedParser()
mapper = UnifiedMapper(pd510, pd530)
generator = APRGenerator(str(TEMPLATE_FILE))

uploaded_files = {}


@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    outputs = sorted(OUTPUT_DIR.glob("*.xlsx"))
    return templates.TemplateResponse("index.html", {
        "request": request,
        "uploaded": uploaded_files,
        "output_sheets": list(OUTPUT_SHEETS.keys()),
        "outputs": [f.name for f in outputs],
        "config_stats": {
            "CDT1": len(pd510.cdt1_lookup), "CDT2": len(pd510.cdt2_lookup),
            "PT1": len(pd510.pt1_lookup), "OwnType": len(pd510.owntype_lookup),
            "EGT": len(pd510.egt_lookup), "PD530_KR": len(pd530.kr_lookup),
        },
    })


@app.post("/api/upload")
async def upload_files(files: list[UploadFile] = File(...)):
    results = []
    for file in files:
        sheet_type = UnifiedParser.detect_sheet_type(file.filename)
        if not sheet_type:
            results.append({"file": file.filename, "status": "unknown_type"})
            continue
        dest = UPLOAD_DIR / file.filename
        with open(dest, "wb") as f:
            shutil.copyfileobj(file.file, f)
        uploaded_files[sheet_type] = str(dest)
        results.append({"file": file.filename, "type": sheet_type, "status": "ok"})
    return {"results": results}


@app.post("/api/process")
async def process(request: Request):
    body = await request.json()
    selected = body.get("sheets", list(OUTPUT_SHEETS.keys()))
    results = []
    for sheet_name in selected:
        if sheet_name not in OUTPUT_SHEETS:
            results.append({"sheet": sheet_name, "status": "error", "msg": "Unknown output sheet"})
            continue
        ocfg = OUTPUT_SHEETS[sheet_name]
        src_type = ocfg["source_type"]

        # HR-PLA: special pipeline from APR-SEC-HQ.xlsm + APR-SEC-Non-HQ.xlsm
        if src_type == "APR_SEC_HQ":
            if "APR_SEC_HQ" not in uploaded_files and "APR_SEC_NONHQ" not in uploaded_files:
                results.append({"sheet": sheet_name, "status": "error", "msg": "Upload APR-SEC-HQ.xlsm and/or APR-SEC-Non-HQ.xlsm"})
                continue
            try:
                t0 = time.time()
                from engine.hr_pipeline import process_hr_pla
                hr_files = []
                if "APR_SEC_HQ" in uploaded_files:
                    hr_files.append(uploaded_files["APR_SEC_HQ"])
                if "APR_SEC_NONHQ" in uploaded_files:
                    hr_files.append(uploaded_files["APR_SEC_NONHQ"])
                spill_n, agg_n, periods_n = process_hr_pla(
                    hr_files, ocfg, str(TEMPLATE_FILE),
                    str(OUTPUT_DIR / f"{sheet_name}.xlsx")
                )
                elapsed = round(time.time() - t0, 2)
                results.append({
                    "sheet": sheet_name, "status": "ok",
                    "raw_rows": spill_n, "mapped_rows": agg_n,
                    "output_rows": agg_n, "time": elapsed,
                })
            except Exception as e:
                traceback.print_exc()
                results.append({"sheet": sheet_name, "status": "error", "msg": str(e)})
            continue

        # PPR-NOEM: special pipeline for HR_Data headcount
        if sheet_name == "PPR-NOEM":
            if "HR_Data" not in uploaded_files:
                results.append({"sheet": sheet_name, "status": "error", "msg": "Upload HR_Data.xlsx"})
                continue
            try:
                t0 = time.time()
                from engine.ppr_noem_pipeline import process_ppr_noem
                raw_n, agg_n, _ = process_ppr_noem(
                    uploaded_files["HR_Data"], str(TEMPLATE_FILE),
                    str(OUTPUT_DIR / f"{sheet_name}.xlsx"),
                    c510=pd510
                )
                elapsed = round(time.time() - t0, 2)
                results.append({
                    "sheet": sheet_name, "status": "ok",
                    "raw_rows": raw_n, "mapped_rows": agg_n,
                    "output_rows": agg_n, "time": elapsed,
                })
            except Exception as e:
                traceback.print_exc()
                results.append({"sheet": sheet_name, "status": "error", "msg": str(e)})
            continue

        if src_type not in uploaded_files:
            results.append({"sheet": sheet_name, "status": "error", "msg": f"Raw file for {src_type} not uploaded"})
            continue
        try:
            t0 = time.time()
            df = parser.parse(uploaded_files[src_type], src_type)

            # Build LE reference from PM_Unpivot + PI_Unpivot if needed for PE_Split
            if src_type == "PE_Split" and not mapper.le_piline_lookup:
                if "PM_Unpivot" in uploaded_files:
                    pm_df = parser.parse(uploaded_files["PM_Unpivot"], "PM_Unpivot")
                    mapper.build_le_reference(pm_df)
                if "PI_Unpivot" in uploaded_files:
                    import pandas as _pd
                    pi_df = _pd.read_excel(uploaded_files["PI_Unpivot"])
                    mapper.build_le_from_pi_unpivot(pi_df)

            mapped = mapper.map_sheet(df, src_type)

            # Apply output-specific filters (CFA/NHR)
            mapped = apply_output_filters(mapped, ocfg)

            period_key = "period"
            pcol = ocfg.get("period_col", "col_period")
            if pcol == "col_period_cfa":
                period_key = "period_cfa"

            aggregated = aggregate_rows(mapped, period_key)
            out_path = str(OUTPUT_DIR / f"{sheet_name}.xlsx")
            data_start = ocfg.get("spill_start_row", 8)
            generator.generate(aggregated, out_path, data_start_row=data_start)
            elapsed = round(time.time() - t0, 2)
            results.append({
                "sheet": sheet_name, "status": "ok",
                "raw_rows": len(df), "mapped_rows": len(mapped),
                "output_rows": len(aggregated), "time": elapsed,
            })
        except Exception as e:
            traceback.print_exc()
            results.append({"sheet": sheet_name, "status": "error", "msg": str(e)})
    return {"results": results}






GCP_KEY_PATH = str(BASE_DIR.parent.parent / 'keys' / 'fp-a-project.json')

@app.post('/api/upload-bq')
async def upload_to_bq(files: list[UploadFile] = File(...)):
    results = []
    for file in files:
        dest = UPLOAD_DIR / file.filename
        with open(dest, 'wb') as f:
            shutil.copyfileobj(file.file, f)
        try:
            from engine.bq_uploader import upload_so330_to_bq
            result = upload_so330_to_bq(str(dest), GCP_KEY_PATH)
            results.append(result)
        except Exception as e:
            traceback.print_exc()
            results.append({'status': 'error', 'file': file.filename, 'msg': str(e)})
    return {'results': results}


@app.post('/api/upload-bq-direct')
async def upload_bq_direct(request: Request):
    """Upload SO-330 data directly from browser to BigQuery.
    Receives sparse JSON: {header: [[col,val],...], rows: [[[col,val],...], ...], totalCols: N}
    Reconstructs xlsx temp file then uploads to BQ."""
    import openpyxl
    body = await request.json()
    header_data = body.get('header', [])
    rows_data = body.get('rows', [])
    total_cols = body.get('totalCols', 287)
    filename = body.get('filename', 'SO-330.xlsx')
    try:
        # Build xlsx from sparse data
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = 'SO-330'
        for r_idx, sparse_row in enumerate(header_data + rows_data):
            for col_idx, val in sparse_row:
                ws.cell(row=r_idx + 1, column=col_idx + 1, value=val)
        tmp_path = str(UPLOAD_DIR / filename)
        wb.save(tmp_path)
        wb.close()
        # Upload to BQ
        from engine.bq_uploader import upload_so330_to_bq
        result = upload_so330_to_bq(tmp_path, GCP_KEY_PATH)
        # Auto-convert ROW → CELL after upload
        if result.get('status') == 'ok' and result.get('batch_id'):
            try:
                from engine.row_to_cell import convert_rows_to_cells
                cell_result = convert_rows_to_cells(result['batch_id'], GCP_KEY_PATH)
                result['convert'] = cell_result
            except Exception as conv_err:
                result['convert'] = {'status': 'error', 'msg': str(conv_err)}
        return result
    except Exception as e:
        traceback.print_exc()
        return JSONResponse({'status': 'error', 'msg': str(e)}, status_code=500)


@app.post('/api/upload-bq-from-output')
async def upload_bq_from_output(request: Request):
    """Upload SO-330.xlsx from /output/ directory directly to BigQuery."""
    body = await request.json()
    filename = body.get('filename', 'SO-330.xlsx')
    fpath = OUTPUT_DIR / filename
    if not fpath.exists():
        return JSONResponse({'error': f'{filename} not found in output'}, status_code=404)
    try:
        from engine.bq_uploader import upload_so330_to_bq
        result = upload_so330_to_bq(str(fpath), GCP_KEY_PATH)
        return result
    except Exception as e:
        traceback.print_exc()
        return JSONResponse({'status': 'error', 'msg': str(e)}, status_code=500)


@app.get("/api/output/list")
async def list_outputs():
    files = sorted(OUTPUT_DIR.glob("*.xlsx"))
    return {"files": [{"filename": f.name, "size": f.stat().st_size} for f in files]}


@app.get("/api/config/files/{filename}")
async def serve_config_file(filename: str):
    allowed = {"Config510,530_Old.xlsx", "PPR_Template.xlsx"}
    if filename not in allowed:
        return JSONResponse({"error": "Not allowed"}, status_code=403)
    fpath = CONFIG_DIR / filename
    if not fpath.exists():
        return JSONResponse({"error": "Not found"}, status_code=404)
    return FileResponse(str(fpath), filename=filename,
                        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


@app.get("/api/download/{filename}")
async def download(filename: str):
    fpath = OUTPUT_DIR / filename
    if not fpath.exists():
        return JSONResponse({"error": "File not found"}, status_code=404)
    return FileResponse(str(fpath), filename=filename,
                        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


@app.get("/api/config/status")
async def config_status():
    return {
        "pd510": {
            "cdt1": len(pd510.cdt1_lookup), "cdt2": len(pd510.cdt2_lookup),
            "cdt2_pm": len(pd510.cdt2_pm_lookup), "pt1": len(pd510.pt1_lookup),
            "owntype": len(pd510.owntype_lookup), "egt": len(pd510.egt_lookup),
            "le1": len(pd510.le1_lookup), "le2": len(pd510.le2_lookup),
        },
        "pd530": {"hr1": len(pd530.hr1_lookup), "kr": len(pd530.kr_lookup)},
    }

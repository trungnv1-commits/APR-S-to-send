export interface UploadResult {
  file: string;
  type?: string;
  status: 'ok' | 'unknown_type' | 'error';
}

export interface ProcessResult {
  sheet: string;
  status: 'ok' | 'error';
  raw_rows?: number;
  mapped_rows?: number;
  output_rows?: number;
  time?: number;
  msg?: string;
}

export interface OutputFileInfo {
  filename: string;
  size: number;
}

const API_BASE = '/api';

export async function uploadRawFiles(files: File[]): Promise<UploadResult[]> {
  const fd = new FormData();
  for (const f of files) fd.append('files', f);
  const res = await fetch(`${API_BASE}/upload`, { method: 'POST', body: fd });
  if (!res.ok) throw new Error(`Upload failed: ${res.statusText}`);
  const data = await res.json();
  return data.results;
}

export async function processSheets(sheets: string[]): Promise<ProcessResult[]> {
  const res = await fetch(`${API_BASE}/process`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sheets }),
  });
  if (!res.ok) throw new Error(`Process failed: ${res.statusText}`);
  const data = await res.json();
  return data.results;
}

export async function listOutputFiles(): Promise<OutputFileInfo[]> {
  const res = await fetch(`${API_BASE}/output/list`);
  if (!res.ok) throw new Error(`List outputs failed: ${res.statusText}`);
  const data = await res.json();
  return data.files;
}

export async function downloadOutputFile(filename: string): Promise<ArrayBuffer> {
  const res = await fetch(`${API_BASE}/download/${filename}`);
  if (!res.ok) throw new Error(`Failed to download ${filename}: ${res.statusText}`);
  return res.arrayBuffer();
}

export async function downloadConfigFile(filename: string): Promise<ArrayBuffer> {
  const res = await fetch(`${API_BASE}/config/files/${filename}`);
  if (!res.ok) throw new Error(`Failed to download config ${filename}: ${res.statusText}`);
  return res.arrayBuffer();
}


export async function getConfigStatus(): Promise<unknown> {
  const res = await fetch(`${API_BASE}/config/status`);
  if (!res.ok) throw new Error('Config status failed');
  return res.json();
}


export interface BQUploadResult {
  status: string;
  rows_uploaded?: number;
  batch_id?: string;
  table?: string;
  msg?: string;
}

export async function uploadToBQ(file: File): Promise<BQUploadResult[]> {
  const fd = new FormData();
  fd.append('files', file);
  const res = await fetch(`${API_BASE}/upload-bq`, { method: 'POST', body: fd });
  if (!res.ok) throw new Error('BQ upload failed: ' + res.statusText);
  const data = await res.json();
  return data.results;
}



export async function uploadBQDirect(
  header: (string | number | null)[][],
  data: (string | number | null)[][],
  totalCols: number
): Promise<BQUploadResult> {
  // Convert to sparse format: only send non-null cells per row
  const sparsify = (rows: (string | number | null)[][]) =>
    rows.map(row => {
      const cells: [number, string | number][] = [];
      for (let c = 0; c < row.length; c++) {
        if (row[c] != null && row[c] !== '') cells.push([c, row[c] as string | number]);
      }
      return cells;
    });

  const body = {
    header: sparsify(header),
    rows: sparsify(data),
    totalCols,
    filename: 'SO-330.xlsx',
  };

  const res = await fetch(API_BASE + '/upload-bq-direct', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ msg: res.statusText }));
    throw new Error(err.msg || err.error || res.statusText);
  }
  return res.json();
}

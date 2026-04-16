import { downloadOutputFile, downloadConfigFile, listOutputFiles } from '../api/pipeline1-client';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function wrapAsFile(buffer: ArrayBuffer, filename: string): File {
  const blob = new Blob([buffer], { type: XLSX_MIME });
  return new File([blob], filename, { type: XLSX_MIME });
}

export async function fetchAPRFilesFromServer(
  onProgress?: (fetched: number, total: number) => void
): Promise<File[]> {
  const fileList = await listOutputFiles();
  const aprFiles = fileList.filter(f => f.filename.endsWith('.xlsx'));
  const files: File[] = [];

  for (let i = 0; i < aprFiles.length; i++) {
    const info = aprFiles[i];
    const buffer = await downloadOutputFile(info.filename);
    files.push(wrapAsFile(buffer, info.filename));
    onProgress?.(i + 1, aprFiles.length);
  }

  return files;
}

export async function fetchConfigFile(): Promise<File> {
  const buffer = await downloadConfigFile('Config510,530_Old.xlsx');
  return wrapAsFile(buffer, 'Config510,530_Old.xlsx');
}

export async function fetchTemplateFile(): Promise<File> {
  const buffer = await downloadConfigFile('PPR_Template.xlsx');
  return wrapAsFile(buffer, 'PPR_Template.xlsx');
}

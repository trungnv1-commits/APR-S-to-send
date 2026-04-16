import { useCallback, useRef } from 'react';
import { Upload, CheckCircle, XCircle, FileSpreadsheet } from 'lucide-react';
import { APR_FILE_REGISTRY, matchFile } from '../../core/apr-reader/file-registry';

interface FileUploadProps {
  files: Map<string, File>;
  configFile: File | null;
  templateFile: File | null;
  onFilesChange: (files: Map<string, File>) => void;
  onConfigChange: (file: File | null) => void;
  onTemplateChange: (file: File | null) => void;
}

export function FileUpload({
  files, configFile, templateFile,
  onFilesChange, onConfigChange, onTemplateChange
}: FileUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = useCallback((fileList: FileList) => {
    const newFiles = new Map(files);
    for (const file of Array.from(fileList)) {
      const name = file.name.toLowerCase();
      if (name.includes('config510') || name.includes('config530')) {
        onConfigChange(file);
      } else if (name.includes('ppr_template') || name.includes('template')) {
        onTemplateChange(file);
      } else {
        const desc = matchFile(file.name);
        if (desc) {
          newFiles.set(desc.id, file);
        }
      }
    }
    onFilesChange(newFiles);
  }, [files, onFilesChange, onConfigChange, onTemplateChange]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files.length > 0) {
      handleFiles(e.dataTransfer.files);
    }
  }, [handleFiles]);

  const aprCount = files.size;
  const totalNeeded = 14;
  const loadedCount = aprCount + (configFile ? 1 : 0) + (templateFile ? 1 : 0);

  return (
    <div className="space-y-4">
      <div
        className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-50 transition-colors"
        onDrop={onDrop}
        onDragOver={e => e.preventDefault()}
        onClick={() => inputRef.current?.click()}
      >
        <Upload className="mx-auto h-12 w-12 text-gray-400 mb-3" />
        <p className="text-lg font-medium text-gray-700">
          Drop Excel files here or click to browse
        </p>
        <p className="text-sm text-gray-500 mt-1">
          {loadedCount}/{totalNeeded} files loaded
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".xlsx,.xls"
          className="hidden"
          onChange={e => e.target.files && handleFiles(e.target.files)}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Config & Template */}
        <FileStatus label="Config510,530_Old.xlsx" loaded={!!configFile} fileName={configFile?.name} />
        <FileStatus label="PPR_Template.xlsx" loaded={!!templateFile} fileName={templateFile?.name} />

        {/* 11 APR files */}
        {APR_FILE_REGISTRY.map(desc => (
          <FileStatus
            key={desc.id}
            label={desc.id}
            loaded={files.has(desc.id)}
            fileName={files.get(desc.id)?.name}
          />
        ))}
      </div>
    </div>
  );
}

function FileStatus({ label, loaded, fileName }: { label: string; loaded: boolean; fileName?: string }) {
  return (
    <div className={`flex items-center gap-2 p-2 rounded text-sm ${loaded ? 'bg-green-50 text-green-800' : 'bg-gray-50 text-gray-500'}`}>
      {loaded ? (
        <CheckCircle className="h-4 w-4 text-green-600 flex-shrink-0" />
      ) : (
        <XCircle className="h-4 w-4 text-gray-400 flex-shrink-0" />
      )}
      <FileSpreadsheet className="h-4 w-4 flex-shrink-0" />
      <span className="truncate">{loaded ? fileName || label : label}</span>
    </div>
  );
}

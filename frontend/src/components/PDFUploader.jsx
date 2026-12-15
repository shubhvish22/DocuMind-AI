import { useState } from "react";
import { Upload, FileText, X, LoaderCircle, CheckCircle2, AlertCircle } from "lucide-react";
import { uploadPDFs } from "../services/api";

function formatFileSize(bytes) {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export default function PDFUploader({ onUploaded }) {
  const [files, setFiles] = useState([]);
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState(null); // { type: 'success' | 'error', message: '' }
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (selectedFiles) => {
    const pdfs = Array.from(selectedFiles).filter(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    );

    setFiles((previous) => {
      const combined = [...previous, ...pdfs];

      return combined.filter(
        (file, index, self) =>
          index === self.findIndex(
            (item) => item.name === file.name && item.size === file.size
          )
      );
    });

    setStatus(null);
  };

  const removeFile = (index) => {
    setFiles((previous) => previous.filter((_, i) => i !== index));
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (e.dataTransfer?.files?.length) {
      handleFiles(e.dataTransfer.files);
    }
  };

  const handleUpload = async () => {
    if (!files.length || loading) return;

    setLoading(true);
    setProgress(0);
    setStatus(null);

    try {
      const response = await uploadPDFs(files, setProgress);
      const { uploaded = [], errors = [] } = response.data;

      if (uploaded.length) {
        onUploaded?.(uploaded);
      }

      setFiles([]);

      if (errors.length === 0) {
        setStatus({
          type: "success",
          message: `Successfully processed and indexed ${uploaded.length} document(s).`
        });
      } else {
        const errorDetails = errors
          .map((item) => `${item.filename}: ${item.error}`)
          .join(" | ");

        setStatus({
          type: uploaded.length ? "warning" : "error",
          message: `${uploaded.length} processed, ${errors.length} failed. (${errorDetails})`
        });
      }
    } catch (error) {
      setStatus({
        type: "error",
        message:
          error.response?.data?.error ||
          "PDF upload failed. Check backend connection."
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-sm">
      <div className="flex items-center gap-3 mb-5">
        <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 shrink-0">
          <Upload size={20} />
        </div>
        <div>
          <h2 className="font-semibold text-lg text-zinc-100">Upload Documents</h2>
          <p className="text-xs text-zinc-400">
            Upload PDF documents for automatic vector indexing
          </p>
        </div>
      </div>

      <label
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`border-2 border-dashed rounded-xl p-8 flex flex-col items-center justify-center cursor-pointer transition ${
          isDragging
            ? "border-blue-500 bg-blue-500/5"
            : "border-zinc-800 hover:border-zinc-700 bg-zinc-950/40 hover:bg-zinc-950/70"
        }`}
      >
        <Upload size={32} className={`mb-3 ${isDragging ? "text-blue-400" : "text-zinc-500"}`} />

        <p className="font-medium text-sm text-zinc-200">
          {isDragging ? "Drop your PDF files here" : "Click to browse or drag & drop PDFs"}
        </p>

        <p className="text-xs text-zinc-500 mt-1.5">
          PDF format only · Maximum 50 MB per file
        </p>

        <input
          type="file"
          accept=".pdf,application/pdf"
          multiple
          className="hidden"
          onChange={(event) => {
            handleFiles(event.target.files);
            event.target.value = "";
          }}
        />
      </label>

      {files.length > 0 && (
        <div className="mt-5 space-y-2.5">
          <div className="flex items-center justify-between text-xs text-zinc-400 px-1">
            <span>Selected files ({files.length})</span>
            <button
              onClick={() => setFiles([])}
              disabled={loading}
              className="text-xs text-zinc-500 hover:text-zinc-300 disabled:opacity-50"
            >
              Clear all
            </button>
          </div>

          <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
            {files.map((file, index) => (
              <div
                key={`${file.name}-${file.size}-${index}`}
                className="flex items-center justify-between bg-zinc-950/80 border border-zinc-800/80 p-2.5 rounded-xl text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="text-red-400 shrink-0" size={16} />
                  <div className="min-w-0">
                    <p className="font-medium truncate text-zinc-200">{file.name}</p>
                    <p className="text-[11px] text-zinc-500">{formatFileSize(file.size)}</p>
                  </div>
                </div>

                <button
                  onClick={() => removeFile(index)}
                  disabled={loading}
                  className="p-1 rounded text-zinc-500 hover:text-zinc-300 disabled:opacity-40"
                  title="Remove file"
                >
                  <X size={15} />
                </button>
              </div>
            ))}
          </div>

          <button
            onClick={handleUpload}
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium text-xs sm:text-sm p-3 rounded-xl mt-3 transition shadow-sm shadow-blue-900/30 flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <LoaderCircle className="animate-spin" size={16} />
                <span>Processing & Indexing PDFs...</span>
              </>
            ) : (
              `Upload and Index ${files.length} Document(s)`
            )}
          </button>

          {loading && (
            <div className="w-full bg-zinc-800 rounded-full h-1.5 overflow-hidden mt-2">
              <div
                className="bg-blue-500 h-1.5 rounded-full transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          )}
        </div>
      )}

      {status && (
        <div
          className={`mt-4 p-3 rounded-xl border flex items-start gap-2.5 text-xs ${
            status.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300"
              : status.type === "warning"
              ? "bg-amber-500/10 border-amber-500/20 text-amber-300"
              : "bg-red-500/10 border-red-500/20 text-red-300"
          }`}
        >
          {status.type === "success" ? (
            <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-400" />
          ) : (
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
          )}
          <span className="leading-relaxed break-words">{status.message}</span>
        </div>
      )}
    </div>
  );
}

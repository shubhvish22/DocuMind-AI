import { useEffect, useState, useCallback } from "react";
import {
  FileText,
  Search,
  Sparkles,
  MessageSquare,
  Trash2,
  ExternalLink,
  Upload,
  LoaderCircle,
  X,
  RefreshCw,
  Copy,
  Check
} from "lucide-react";
import {
  API_BASE_URL,
  getDocuments,
  deleteDocument,
  summarizeDocument
} from "../services/api";
import PDFUploader from "../components/PDFUploader";
import MarkdownRenderer from "../components/MarkdownRenderer";

export default function Documents({ onOpenDocumentInChat }) {
  const [documents, setDocuments] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [showUploader, setShowUploader] = useState(false);
  const [error, setError] = useState("");

  // AI Executive Summary Drawer/Modal State
  const [summaryDoc, setSummaryDoc] = useState(null);
  const [summaryText, setSummaryText] = useState("");
  const [summarizing, setSummarizing] = useState(false);
  const [summaryError, setSummaryError] = useState("");
  const [copiedSummary, setCopiedSummary] = useState(false);

  const loadDocs = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await getDocuments();
      setDocuments(response.data.documents || []);
    } catch {
      setError("Unable to load documents from the backend.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await getDocuments();
        if (!active) return;
        setDocuments(response.data.documents || []);
      } catch {
        if (!active) return;
        setError("Unable to load documents from the backend.");
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const handleDelete = async (doc) => {
    if (!window.confirm(`Delete "${doc.filename}" and its vector index?`)) return;
    try {
      await deleteDocument(doc.id);
      if (summaryDoc?.id === doc.id) {
        setSummaryDoc(null);
        setSummaryText("");
      }
      await loadDocs();
    } catch {
      setError("Failed to delete document.");
    }
  };

  const handleSummarize = async (doc) => {
    setSummaryDoc(doc);
    setSummaryText("");
    setSummaryError("");
    setSummarizing(true);
    try {
      const res = await summarizeDocument(doc.id);
      setSummaryText(res.data.summary || "No summary returned.");
    } catch (err) {
      setSummaryError(
        err?.response?.data?.error ||
          "Failed to generate summary. Ensure Ollama is running locally."
      );
    } finally {
      setSummarizing(false);
    }
  };

  const handleCopySummary = async () => {
    if (!summaryText) return;
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch (err) {
      console.error("Failed to copy summary:", err);
    }
  };

  const filteredDocs = documents.filter((doc) =>
    (doc.filename || "").toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <main className="flex-1 min-w-0 h-screen overflow-y-auto bg-zinc-950 text-white p-6 sm:p-8 custom-scrollbar">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800/80 pb-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-100">
              Document Library
            </h1>
            <p className="text-zinc-400 text-sm mt-1">
              Manage indexed PDFs, inspect full files, launch AI chat, or generate executive summaries.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={loadDocs}
              disabled={loading}
              className="px-3 py-2 rounded-xl border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-300 transition flex items-center gap-1.5"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => setShowUploader((prev) => !prev)}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition shadow-sm shadow-blue-900/30 flex items-center gap-1.5"
            >
              <Upload size={14} />
              <span>{showUploader ? "Hide Uploader" : "Upload PDFs"}</span>
            </button>
          </div>
        </div>

        {showUploader && (
          <div className="max-w-2xl">
            <PDFUploader
              onUploaded={() => {
                loadDocs();
              }}
            />
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
            {error}
          </div>
        )}

        {/* Search Toolbar */}
        <div className="flex items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search documents by filename..."
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900/90 pl-9 pr-4 py-2 text-xs sm:text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-blue-500/80 transition"
            />
          </div>

          <span className="text-xs text-zinc-500 font-mono">
            {filteredDocs.length} / {documents.length} PDFs
          </span>
        </div>

        {/* Documents Grid & Summary Drawer */}
        <div className={`grid gap-6 ${summaryDoc ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1"}`}>
          <div className="space-y-3">
            {filteredDocs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-10 text-center">
                <FileText size={30} className="mx-auto text-zinc-600 mb-3" />
                <h3 className="text-sm font-medium text-zinc-300">
                  {documents.length === 0
                    ? "No Documents Indexed Yet"
                    : "No Matching Documents"}
                </h3>
                <p className="text-xs text-zinc-500 mt-1">
                  {documents.length === 0
                    ? "Click 'Upload PDFs' above to add your first document."
                    : "Try adjusting your filename search filter."}
                </p>
              </div>
            ) : (
              filteredDocs.map((doc) => (
                <div
                  key={doc.id}
                  className={`rounded-2xl border p-4 bg-zinc-900/80 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    summaryDoc?.id === doc.id
                      ? "border-blue-500/60 ring-1 ring-blue-500/20"
                      : "border-zinc-800/90 hover:border-zinc-700/80"
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400 shrink-0">
                      <FileText size={19} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3
                        className="text-sm font-semibold text-zinc-100 truncate"
                        title={doc.filename}
                      >
                        {doc.filename}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500 mt-1 font-mono">
                        <span className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-zinc-300">
                          {doc.pages} pages
                        </span>
                        <span className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-zinc-300">
                          {doc.chunks} chunks
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSummarize(doc)}
                      disabled={summarizing && summaryDoc?.id === doc.id}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-amber-300 transition flex items-center gap-1.5"
                      title="Generate AI Executive Summary"
                    >
                      <Sparkles size={13} />
                      <span>Summarize</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenDocumentInChat?.(doc.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-blue-600/15 hover:bg-blue-600 border border-blue-500/30 hover:border-blue-500 text-xs font-medium text-blue-300 hover:text-white transition flex items-center gap-1.5"
                      title="Chat with this document"
                    >
                      <MessageSquare size={13} />
                      <span>Ask AI</span>
                    </button>

                    <a
                      href={`${API_BASE_URL}/documents/${encodeURIComponent(doc.id)}/pdf`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700 transition"
                      title="Open PDF in new tab"
                    >
                      <ExternalLink size={15} />
                    </a>

                    <button
                      type="button"
                      onClick={() => handleDelete(doc)}
                      className="p-1.5 rounded-lg border border-transparent text-zinc-500 hover:text-red-400 hover:bg-red-500/10 hover:border-red-500/20 transition"
                      title="Delete document"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Executive Summary Panel */}
          {summaryDoc && (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/90 p-5 flex flex-col max-h-[650px]">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-zinc-800/80">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles size={16} className="text-amber-400 shrink-0" />
                  <h2 className="text-sm font-semibold text-zinc-100 truncate">
                    Executive Summary: {summaryDoc.filename}
                  </h2>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {summaryText && (
                    <button
                      type="button"
                      onClick={handleCopySummary}
                      className="px-2 py-1 rounded-md text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition flex items-center gap-1"
                    >
                      {copiedSummary ? (
                        <>
                          <Check size={12} className="text-emerald-400" />
                          <span className="text-emerald-400">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy size={12} />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSummaryDoc(null)}
                    className="p-1 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
                    title="Close summary"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto pt-4 pr-1 custom-scrollbar">
                {summarizing ? (
                  <div className="flex flex-col items-center justify-center py-16 text-zinc-400 text-xs gap-3">
                    <LoaderCircle size={24} className="animate-spin text-blue-400" />
                    <span>Generating stratified executive summary via Qwen 2.5...</span>
                  </div>
                ) : summaryError ? (
                  <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-300">
                    {summaryError}
                  </div>
                ) : (
                  <MarkdownRenderer content={summaryText} />
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

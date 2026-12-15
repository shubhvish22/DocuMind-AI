import { FileText, Trash2, RefreshCw, MessageSquare } from "lucide-react";

export default function DocumentList({
  documents = [],
  onDelete,
  onRefresh,
  onOpenInChat,
  loading = false
}) {
  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-sm flex flex-col">
      <div className="flex justify-between items-center mb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
            <FileText size={20} />
          </div>
          <div>
            <h2 className="font-semibold text-lg text-zinc-100">
              Indexed Documents
            </h2>
            <p className="text-xs text-zinc-400">
              {documents.length === 0
                ? "No PDFs currently indexed"
                : `${documents.length} searchable PDF ${documents.length === 1 ? "document" : "documents"}`}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="p-2 rounded-lg border border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:text-zinc-100 hover:border-zinc-700 disabled:opacity-50 transition"
          title="Refresh documents"
          aria-label="Refresh documents"
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
        </button>
      </div>

      {documents.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4 border border-dashed border-zinc-800 rounded-xl bg-zinc-950/30">
          <FileText size={28} className="text-zinc-600 mb-2.5" />
          <p className="text-zinc-300 text-sm font-medium">
            No documents uploaded yet
          </p>
          <p className="text-zinc-500 text-xs mt-1 max-w-xs">
            Upload a PDF on the left to build hybrid semantic &amp; keyword embeddings.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1 custom-scrollbar">
          {documents.map((doc) => (
            <div
              key={doc.id}
              className="flex justify-between items-center gap-3 bg-zinc-950/70 hover:bg-zinc-950 border border-zinc-800/80 hover:border-zinc-700/80 p-3 rounded-xl transition"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-9 h-9 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 shrink-0">
                  <FileText size={17} />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-zinc-200 truncate" title={doc.filename}>
                    {doc.filename}
                  </p>
                  <div className="flex items-center gap-2 text-[11px] text-zinc-500 mt-0.5 font-mono">
                    <span>{doc.pages} pages</span>
                    <span>·</span>
                    <span>{doc.chunks} chunks</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {onOpenInChat && (
                  <button
                    type="button"
                    onClick={() => onOpenInChat(doc.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-blue-600/15 hover:bg-blue-600 border border-blue-500/30 hover:border-blue-500 text-blue-300 hover:text-white text-xs font-medium transition flex items-center gap-1.5"
                    title="Open document in AI Chat"
                  >
                    <MessageSquare size={13} />
                    <span>Ask AI</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onDelete(doc.id)}
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/20 transition"
                  title="Delete document"
                  aria-label={`Delete ${doc.filename}`}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

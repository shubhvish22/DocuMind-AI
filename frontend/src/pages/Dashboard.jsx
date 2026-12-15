import { useEffect, useState, useCallback } from "react";
import {
  FileText,
  MessageSquare,
  BrainCircuit,
  Database,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  ArrowRight
} from "lucide-react";
import PDFUploader from "../components/PDFUploader";
import DocumentList from "../components/DocumentList";
import { getDocuments, deleteDocument, checkHealth } from "../services/api";

export default function Dashboard({
  onNavigate,
  onStartChat,
  onOpenDocumentInChat
}) {
  const [documents, setDocuments] = useState([]);
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadDashboardData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [docsRes, healthRes] = await Promise.all([
        getDocuments(),
        checkHealth().catch(() => null)
      ]);
      setDocuments(docsRes.data.documents || []);
      if (healthRes?.data) {
        setHealth(healthRes.data);
      }
    } catch (err) {
      const detail = err?.response?.data?.error;
      setError(
        detail ||
          "Unable to connect to Flask backend. Ensure the server is running on port 5000."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [docsRes, healthRes] = await Promise.all([
          getDocuments(),
          checkHealth().catch(() => null)
        ]);
        if (!active) return;
        setDocuments(docsRes.data.documents || []);
        if (healthRes?.data) {
          setHealth(healthRes.data);
        }
        setError("");
      } catch (err) {
        if (!active) return;
        const detail = err?.response?.data?.error;
        setError(
          detail ||
            "Unable to connect to Flask backend. Ensure the server is running on port 5000."
        );
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  async function handleDelete(id) {
    if (!window.confirm("Delete this PDF and its vector embeddings?")) return;

    try {
      await deleteDocument(id);
      await loadDashboardData();
    } catch {
      setError("Unable to delete document.");
    }
  }

  const totalChunks = documents.reduce((acc, d) => acc + (d.chunks || 0), 0);
  const totalPages = documents.reduce((acc, d) => acc + (d.pages || 0), 0);
  const totalQuestions = health?.total_questions ?? 0;

  return (
    <main className="flex-1 min-w-0 h-screen overflow-y-auto bg-zinc-950 text-white p-6 sm:p-8 custom-scrollbar">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Top Hero Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800/80 pb-6">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[11px] font-medium mb-2.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  error ? "bg-red-400" : "bg-emerald-400 animate-pulse"
                }`}
              />
              <span>{error ? "Backend Disconnected" : "Local Hybrid RAG Online"}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-100">
              Welcome to DocuMind AI
            </h1>
            <p className="text-zinc-400 text-sm mt-1">
              Upload technical PDFs, generate hybrid search indices, and ask grounded questions with exact page citations.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate("Documents")}
                className="px-3.5 py-2 rounded-xl border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 transition"
              >
                Document Library
              </button>
            )}
            {onStartChat && (
              <button
                type="button"
                onClick={onStartChat}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition shadow-sm shadow-blue-900/30 flex items-center gap-1.5"
              >
                <span>Start AI Chat</span>
                <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Connection Error Recovery Banner */}
        {error && (
          <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="text-red-400 shrink-0 mt-0.5" size={18} />
              <div>
                <p className="text-sm font-medium text-red-300">{error}</p>
                <p className="text-xs text-red-400/80 mt-0.5">
                  Start the Flask API from the root environment using python backend\app.py
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={loadDashboardData}
              disabled={loading}
              className="px-3.5 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-500/30 text-xs font-medium text-red-200 transition flex items-center gap-1.5 shrink-0 self-start sm:self-center"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              <span>Retry Connection</span>
            </button>
          </div>
        )}

        {/* Ollama Warning Banner when Backend is Online but Ollama is Stopped */}
        {!error && health && !health.ollama_connected && (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-start gap-3">
            <AlertCircle className="text-amber-400 shrink-0 mt-0.5" size={18} />
            <div>
              <p className="text-sm font-medium text-amber-200">
                Ollama LLM service is not detected
              </p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                PDF indexing works, but chat inference requires Ollama running locally (ollama serve with model {health.model || "qwen2.5:3b"}).
              </p>
            </div>
          </div>
        )}

        {/* KPI Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            icon={<FileText size={20} />}
            title="Indexed Documents"
            value={documents.length}
            subtitle={`${totalPages} total PDF pages`}
            accent="blue"
          />
          <StatCard
            icon={<Database size={20} />}
            title="Searchable Chunks"
            value={totalChunks}
            subtitle="FAISS + BM25 hybrid index"
            accent="emerald"
          />
          <StatCard
            icon={<MessageSquare size={20} />}
            title="Questions Asked"
            value={totalQuestions}
            subtitle={`${health?.total_conversations ?? 0} saved conversations`}
            accent="violet"
          />
          <StatCard
            icon={<BrainCircuit size={20} />}
            title="AI Engine"
            value={health?.model ? health.model.split(":")[0] : "Qwen 2.5"}
            subtitle={
              health?.ollama_connected ? (
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <CheckCircle2 size={11} />
                  <span>Ollama Connected</span>
                </span>
              ) : error ? (
                <span className="text-red-400">API Offline</span>
              ) : (
                <span className="text-amber-400">Waiting for Ollama</span>
              )
            }
            accent="amber"
          />
        </div>

        {/* Uploader & Document List Split */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <PDFUploader onUploaded={loadDashboardData} />

          <DocumentList
            documents={documents}
            onDelete={handleDelete}
            onRefresh={loadDashboardData}
            onOpenInChat={onOpenDocumentInChat}
            loading={loading}
          />
        </div>
      </div>
    </main>
  );
}

function StatCard({ icon, title, value, subtitle, accent = "blue" }) {
  const accentClasses = {
    blue: "text-blue-400 bg-blue-500/10 border-blue-500/20",
    emerald: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
    violet: "text-violet-400 bg-violet-500/10 border-violet-500/20",
    amber: "text-amber-400 bg-amber-500/10 border-amber-500/20"
  };

  return (
    <div className="bg-zinc-900/90 border border-zinc-800/90 rounded-2xl p-5 hover:border-zinc-700/80 transition">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-medium text-zinc-400 uppercase tracking-wider">
          {title}
        </span>
        <div
          className={`w-9 h-9 rounded-xl border flex items-center justify-center ${
            accentClasses[accent] || accentClasses.blue
          }`}
        >
          {icon}
        </div>
      </div>
      <div className="text-2xl font-bold text-zinc-100 tabular-nums">
        {value}
      </div>
      <div className="text-xs text-zinc-500 mt-1">{subtitle}</div>
    </div>
  );
}

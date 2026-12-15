import { useEffect, useState, useCallback } from "react";
import {
  Activity,
  Cpu,
  Database,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Sliders
} from "lucide-react";
import { checkHealth } from "../services/api";

export default function Settings() {
  const [health, setHealth] = useState(null);
  const [latencyMs, setLatencyMs] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const runDiagnostics = useCallback(async () => {
    setLoading(true);
    setError("");
    const start = performance.now();
    try {
      const res = await checkHealth();
      setLatencyMs(Math.round(performance.now() - start));
      setHealth(res.data);
    } catch {
      setLatencyMs(null);
      setError("Flask backend API is unreachable.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const start = performance.now();
    (async () => {
      try {
        const res = await checkHealth();
        if (!active) return;
        setLatencyMs(Math.round(performance.now() - start));
        setHealth(res.data);
      } catch {
        if (!active) return;
        setError("Flask backend API is unreachable.");
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const cfg = health?.config || {};

  return (
    <main className="flex-1 min-w-0 h-screen overflow-y-auto bg-zinc-950 text-white p-6 sm:p-8 custom-scrollbar">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800/80 pb-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-100">
              System &amp; Engine Settings
            </h1>
            <p className="text-zinc-400 text-sm mt-1">
              Live RAG pipeline telemetry, model status, and security configuration.
            </p>
          </div>

          <button
            type="button"
            onClick={runDiagnostics}
            disabled={loading}
            className="px-4 py-2 rounded-xl border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 transition flex items-center gap-2 shrink-0 self-start sm:self-center"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            <span>Run Live Diagnostics</span>
          </button>
        </div>

        {/* Live Health Status Banner */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                  error
                    ? "bg-red-500/10 border-red-500/20 text-red-400"
                    : "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                }`}
              >
                <Activity size={20} />
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider text-zinc-500 font-semibold">
                  Flask REST API
                </p>
                <p className="text-sm font-bold text-zinc-100 mt-0.5">
                  {error ? "Disconnected" : "Connected & Healthy"}
                </p>
                <p className="text-xs text-zinc-400 mt-0.5 font-mono">
                  {latencyMs !== null ? `Response time: ${latencyMs} ms` : "Port 5000"}
                </p>
              </div>
            </div>
            {error ? (
              <XCircle className="text-red-400 shrink-0" size={20} />
            ) : (
              <CheckCircle2 className="text-emerald-400 shrink-0" size={20} />
            )}
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                  health?.ollama_connected
                    ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                    : "bg-amber-500/10 border-amber-500/20 text-amber-400"
                }`}
              >
                <Cpu size={20} />
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider text-zinc-500 font-semibold">
                  Ollama Inference Runtime
                </p>
                <p className="text-sm font-bold text-zinc-100 mt-0.5">
                  {health?.ollama_connected
                    ? health?.ollama_model_ready
                      ? `Online (${health.model})`
                      : "Online (Model Not Found)"
                    : "Not Detected"}
                </p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {health?.ollama_connected
                    ? "Ready for grounded chat & summarization"
                    : "Run ollama serve locally for inference"}
                </p>
              </div>
            </div>
            {health?.ollama_connected ? (
              <CheckCircle2 className="text-emerald-400 shrink-0" size={20} />
            ) : (
              <XCircle className="text-amber-400 shrink-0" size={20} />
            )}
          </div>
        </div>

        {/* Active Configuration Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-zinc-500 font-semibold mb-2">
              <Cpu size={14} className="text-blue-400" />
              <span>LLM Inference Model</span>
            </div>
            <p className="text-lg font-bold text-blue-400">
              {health?.model || "qwen2.5:3b"}
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Temperature 0.2 · Prompt-injection guarded system role
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-zinc-500 font-semibold mb-2">
              <Database size={14} className="text-emerald-400" />
              <span>Embedding &amp; Vector Store</span>
            </div>
            <p className="text-sm font-bold text-zinc-200 truncate" title={health?.embedding_model}>
              {health?.embedding_model ||
                "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"}
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              FAISS IndexFlatIP (Cosine) + Code-Aware BM25Okapi
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-zinc-500 font-semibold mb-2">
              <Sliders size={14} className="text-violet-400" />
              <span>Chunking &amp; Retrieval Parameters</span>
            </div>
            <p className="text-sm font-bold text-zinc-200 font-mono">
              {cfg.chunk_size ?? 800} chars · {cfg.chunk_overlap ?? 150} overlap · Top-{cfg.top_k ?? 10}
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Filename-aware priority + directness reranker + ±2 context expansion
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-zinc-500 font-semibold mb-2">
              <ShieldCheck size={14} className="text-emerald-400" />
              <span>Security Guardrails</span>
            </div>
            <p className="text-sm font-bold text-zinc-200">
              Max {cfg.max_file_size_mb ?? 50} MB PDF · {cfg.max_pdf_pages ?? 500} pages limit
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              UUIDv4 path isolation · %PDF- magic byte checks · CSP headers
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}

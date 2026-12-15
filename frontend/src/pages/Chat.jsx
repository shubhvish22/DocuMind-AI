import { useState, useEffect, useRef } from "react";
import API, {
  API_BASE_URL,
  getConversation,
  updateConversation,
  deleteConversation,
  sendChatMessage
} from "../services/api";
import MarkdownRenderer from "../components/MarkdownRenderer";

import {
  Send,
  Bot,
  User,
  FileText,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Sparkles,
  BookOpen,
  CheckCircle2,
  Trash2,
  Pencil,
  Check,
  X,
  Plus,
  Menu,
  Copy,
  Download
} from "lucide-react";

function getUniqueSources(sources = []) {
  const seen = new Set();

  const unique = sources.filter((source) => {
    const key = `${source.document_id || source.filename}-${source.page}`;

    if (seen.has(key)) return false;

    seen.add(key);
    return true;
  });

  // Sort sources in chronological reading order: by document, then by ascending page number
  return unique.sort((a, b) => {
    const docA = a.filename || a.document_id || "";
    const docB = b.filename || b.document_id || "";
    const docCompare = docA.localeCompare(docB);
    if (docCompare !== 0) return docCompare;

    return (Number(a.page) || 0) - (Number(b.page) || 0);
  });
}

export default function Chat({
  isSidebarOpen = true,
  onToggleSidebar,
  initialDocumentId = "",
  conversationId,
  onSelectConversation,
  onConversationsChanged
}) {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [conversationTitle, setConversationTitle] = useState("New Conversation");
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");

  const [documents, setDocuments] = useState([]);
  const [selectedDocumentId, setSelectedDocumentId] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState("fit");
  const [expandedSources, setExpandedSources] = useState({});
  const [documentError, setDocumentError] = useState("");
  const [copiedMessageIndex, setCopiedMessageIndex] = useState(null);

  const messagesEndRef = useRef(null);

  const handleCopyResponse = async (text, idx) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMessageIndex(idx);
      setTimeout(() => setCopiedMessageIndex(null), 2000);
    } catch (err) {
      console.error("Failed to copy response:", err);
    }
  };

  // Auto-scroll chat to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  // Load uploaded PDFs on mount (and honor initialDocumentId if chosen)
  useEffect(() => {
    let active = true;
    const loadDocuments = async () => {
      try {
        const response = await API.get("/documents");
        if (!active) return;
        const docs = response.data.documents || [];
        setDocuments(docs);

        if (docs.length > 0) {
          const preferred = initialDocumentId && docs.some((d) => d.id === initialDocumentId)
            ? initialDocumentId
            : docs[0].id;
          setSelectedDocumentId(preferred);
        }
      } catch {
        if (!active) return;
        setDocumentError("Unable to load uploaded documents.");
      }
    };

    loadDocuments();
    return () => {
      active = false;
    };
  }, [initialDocumentId]);

  // Load conversation messages and title when conversationId changes
  useEffect(() => {
    let active = true;
    const loadConversationData = async () => {
      if (!conversationId) {
        await Promise.resolve();
        if (!active) return;
        setMessages([]);
        setConversationTitle("New Conversation");
        return;
      }

      try {
        const response = await getConversation(conversationId);
        if (!active) return;
        setMessages(response.data.messages || []);
        setConversationTitle(response.data.title || "Untitled Conversation");
      } catch (err) {
        console.error("Failed to load conversation:", err);
      }
    };

    loadConversationData();
    return () => {
      active = false;
    };
  }, [conversationId]);

  const handleExportMarkdown = () => {
    if (!messages.length) return;
    const lines = [
      `# ${conversationTitle || "DocuMind AI Conversation"}`,
      "",
      ...(selectedDocument ? [`Document: ${selectedDocument.filename}`, ""] : []),
      "---",
      ""
    ];

    messages.forEach((msg) => {
      const speaker = msg.role === "user" ? "User" : "DocuMind Assistant";
      lines.push(`## ${speaker}`, "", msg.text || "", "");
      const sources = getUniqueSources(msg.sources || []);
      if (msg.role === "assistant" && sources.length > 0) {
        lines.push("**Citations:**");
        sources.forEach((s) => {
          lines.push(`- ${s.filename || "Document"} (Page ${s.page})`);
        });
        lines.push("");
      }
    });

    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeTitle = (conversationTitle || "chat")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    link.href = url;
    link.download = `${safeTitle || "documind-chat"}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const selectedDocument = documents.find(
    (doc) => doc.id === selectedDocumentId
  );

  // Embedded PDF URL with page & zoom hash (FitH fits full width without cropping)
  const zoomHash = zoom === "fit" ? "view=FitH" : `zoom=${zoom}`;
  const pdfUrl = selectedDocumentId
    ? `${API_BASE_URL}/documents/${encodeURIComponent(
        selectedDocumentId
      )}/pdf#page=${currentPage}&${zoomHash}`
    : "";

  // Send chat question
  const sendMessage = async (e) => {
    e?.preventDefault();

    if (!question.trim() || loading) return;

    const currentQuestion = question.trim();

    setMessages((prev) => [
      ...prev,
      { role: "user", text: currentQuestion }
    ]);

    setQuestion("");
    setLoading(true);

    try {
      const response = await sendChatMessage(currentQuestion, conversationId);

      const newAnswer = response.data.answer || "No answer received.";
      const newSources = response.data.sources || [];

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: newAnswer,
          sources: newSources
        }
      ]);

      if (response.data.conversation_id) {
        if (!conversationId) {
          onSelectConversation?.(response.data.conversation_id);
        }
        if (response.data.conversation_title) {
          setConversationTitle(response.data.conversation_title);
        }
        onConversationsChanged?.();
      }
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text:
            error.response?.data?.error ||
            "Unable to connect to the backend.",
          sources: []
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  // Rename current conversation
  const handleStartRename = () => {
    if (!conversationId) return;
    setIsEditingTitle(true);
    setTitleDraft(conversationTitle);
  };

  const handleSaveRename = async () => {
    const trimmed = titleDraft.trim();
    if (!trimmed || !conversationId) {
      setIsEditingTitle(false);
      return;
    }

    try {
      await updateConversation(conversationId, trimmed);
      setConversationTitle(trimmed);
      setIsEditingTitle(false);
      onConversationsChanged?.();
    } catch (err) {
      console.error("Failed to rename conversation:", err);
    }
  };

  // Delete current conversation
  const handleDeleteCurrentChat = async () => {
    if (!conversationId) {
      setMessages([]);
      return;
    }

    if (!window.confirm("Delete this conversation?")) return;

    try {
      await deleteConversation(conversationId);
      onSelectConversation?.(null);
      setMessages([]);
      setConversationTitle("New Conversation");
      onConversationsChanged?.(conversationId);
    } catch (err) {
      console.error("Failed to delete conversation:", err);
    }
  };

  // Navigate to a citation inside the PDF viewer
  const openCitation = (source) => {
    if (!source.page) return;

    const targetDoc = documents.find(
      (doc) =>
        (source.document_id && doc.id === source.document_id) ||
        (source.filename && doc.filename === source.filename)
    );

    if (!targetDoc) {
      setDocumentError("The cited document is no longer available.");
      return;
    }

    setDocumentError("");
    setSelectedDocumentId(targetDoc.id);
    setCurrentPage(Number(source.page));
  };

  const toggleSource = (messageIndex, sourceIndex) => {
    const key = `${messageIndex}-${sourceIndex}`;

    setExpandedSources((prev) => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const changePage = (value) => {
    if (!selectedDocument) return;

    const page = Number(value);

    if (
      Number.isInteger(page) &&
      page >= 1 &&
      page <= selectedDocument.pages
    ) {
      setCurrentPage(page);
    }
  };

  const changeZoom = (amount) => {
    setZoom((prev) => {
      const current = prev === "fit" ? 100 : Number(prev);
      return Math.min(250, Math.max(50, current + amount));
    });
  };

  const toggleFitZoom = () => {
    setZoom((prev) => (prev === "fit" ? 100 : "fit"));
  };

  const suggestedQuestions = [
    "What are the main topics covered in this document?",
    "Summarize the key findings and conclusions.",
    "What are the important technical specifications?"
  ];

  return (
    <main className="flex-1 min-w-0 h-screen flex flex-col bg-zinc-950 text-zinc-100 overflow-hidden font-sans">
      {/* Top Header */}
      <header className="h-14 shrink-0 border-b border-zinc-800/80 px-4 sm:px-6 flex items-center justify-between bg-zinc-950/70 backdrop-blur-md">
        {/* Left: Chat Title & Sidebar Toggle */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1 mr-4">
          {/* Hide/Show sidebar toggle button with lines */}
          <button
            onClick={onToggleSidebar}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-850 border border-transparent hover:border-zinc-800 transition flex items-center justify-center shrink-0"
            title={isSidebarOpen ? "Hide sidebar" : "Show sidebar"}
            aria-label="Toggle sidebar"
          >
            <Menu size={18} />
          </button>

          <div className="w-8 h-8 rounded-lg bg-blue-600/10 border border-blue-500/20 flex items-center justify-center text-blue-400 shrink-0">
            <Sparkles size={18} />
          </div>

          {isEditingTitle ? (
            <div className="flex items-center gap-1.5 max-w-sm w-full">
              <input
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSaveRename();
                  if (e.key === "Escape") setIsEditingTitle(false);
                }}
                autoFocus
                className="bg-zinc-900 border border-blue-500/80 rounded-md px-2 py-1 text-xs text-zinc-100 outline-none w-full"
              />
              <button
                onClick={handleSaveRename}
                className="p-1 rounded text-emerald-400 hover:bg-zinc-800"
                title="Save title"
              >
                <Check size={14} />
              </button>
              <button
                onClick={() => setIsEditingTitle(false)}
                className="p-1 rounded text-zinc-400 hover:bg-zinc-800"
                title="Cancel"
              >
                <X size={14} />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-sm font-semibold tracking-wide text-zinc-100 truncate max-w-[240px] sm:max-w-md">
                {conversationTitle}
              </h1>
              {conversationId && (
                <button
                  onClick={handleStartRename}
                  className="p-1 rounded text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900 transition"
                  title="Rename chat"
                >
                  <Pencil size={13} />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right: Actions & Selected Document Badge */}
        <div className="flex items-center gap-2.5 shrink-0">
          {selectedDocument && (
            <div className="hidden md:flex items-center gap-2 px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-xs text-zinc-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="max-w-[180px] truncate">
                {selectedDocument.filename}
              </span>
              <span className="text-zinc-500 text-[11px]">
                ({selectedDocument.pages}p)
              </span>
            </div>
          )}

          <button
            onClick={() => onSelectConversation?.(null)}
            className="text-xs text-zinc-300 hover:text-white px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 transition flex items-center gap-1.5"
            title="Start a new chat"
          >
            <Plus size={14} />
            <span className="hidden sm:inline">New Chat</span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="text-xs text-zinc-300 hover:text-white px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 transition flex items-center gap-1.5"
              title="Export conversation as Markdown"
            >
              <Download size={13} />
              <span className="hidden sm:inline">Export</span>
            </button>
          )}

          {(conversationId || messages.length > 0) && (
            <button
              onClick={handleDeleteCurrentChat}
              className="text-xs text-zinc-400 hover:text-red-400 px-2.5 py-1.5 rounded-lg hover:bg-zinc-900 border border-transparent hover:border-zinc-800 transition flex items-center gap-1.5"
              title="Delete conversation"
            >
              <Trash2 size={13} />
              <span className="hidden sm:inline">Delete</span>
            </button>
          )}
        </div>
      </header>

      {/* Split Screen Layout */}
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row">
        {/* PDF Viewer Panel - Fixed balanced 50% split, not maximized */}
        <section className="flex flex-col w-full lg:w-1/2 flex-1 min-w-0 min-h-0 border-r border-zinc-800/80 bg-zinc-950">
          {/* Sleek Unified PDF Toolbar */}
          <div className="h-12 shrink-0 border-b border-zinc-800/80 px-3 sm:px-4 flex items-center justify-between gap-2 bg-zinc-900/60 overflow-x-auto">
            {/* Left: Document Picker */}
            <div className="flex items-center gap-1.5 min-w-[120px] max-w-[200px] flex-1">
              <FileText className="text-red-400 shrink-0" size={15} />
              <select
                value={selectedDocumentId}
                onChange={(e) => {
                  setSelectedDocumentId(e.target.value);
                  setCurrentPage(1);
                  setDocumentError("");
                }}
                className="w-full bg-zinc-900 border border-zinc-700/80 rounded-md py-1 px-2 text-xs text-zinc-200 focus:outline-none focus:border-blue-500 truncate cursor-pointer"
              >
                <option value="">Select a document...</option>
                {documents.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.filename}
                  </option>
                ))}
              </select>
            </div>

            {/* Center: Compact Page Navigation */}
            {selectedDocument && (
              <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 rounded-lg text-xs shrink-0">
                <button
                  type="button"
                  onClick={() => changePage(currentPage - 1)}
                  disabled={currentPage <= 1}
                  className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 disabled:opacity-30 disabled:hover:bg-transparent transition cursor-pointer"
                  title="Previous page"
                >
                  <ChevronLeft size={14} />
                </button>

                <div className="flex items-center gap-1 text-[11px] text-zinc-400">
                  <input
                    type="number"
                    min="1"
                    max={selectedDocument.pages}
                    value={currentPage}
                    onChange={(e) => changePage(e.target.value)}
                    className="w-9 rounded bg-zinc-950 border border-zinc-700 px-1 py-0.5 text-center text-zinc-200 font-mono text-[11px] focus:outline-none focus:border-blue-500"
                  />
                  <span>/</span>
                  <span className="font-mono text-zinc-300">
                    {selectedDocument.pages}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => changePage(currentPage + 1)}
                  disabled={currentPage >= selectedDocument.pages}
                  className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 disabled:opacity-30 disabled:hover:bg-transparent transition cursor-pointer"
                  title="Next page"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}

            {/* Right: Zoom & Reset Controls */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => changeZoom(-15)}
                disabled={!selectedDocument}
                className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 disabled:opacity-30 transition cursor-pointer"
                title="Zoom out (-15%)"
              >
                <ZoomOut size={14} />
              </button>

              <button
                type="button"
                onClick={toggleFitZoom}
                disabled={!selectedDocument}
                className={`px-2 py-0.5 rounded text-[11px] font-mono transition tabular-nums border cursor-pointer ${
                  zoom === "fit"
                    ? "text-blue-400 bg-blue-500/10 border-blue-500/30 font-semibold"
                    : "text-zinc-300 hover:text-blue-300 hover:bg-zinc-800 border-zinc-800"
                }`}
                title={zoom === "fit" ? "Fit to Width (active). Click for 100%" : "Click to Fit to Width"}
              >
                {zoom === "fit" ? "Fit Width" : `${zoom}%`}
              </button>

              <button
                type="button"
                onClick={() => changeZoom(15)}
                disabled={!selectedDocument}
                className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 disabled:opacity-30 transition cursor-pointer"
                title="Zoom in (+15%)"
              >
                <ZoomIn size={14} />
              </button>

              {selectedDocument && (
                <button
                  type="button"
                  onClick={() => {
                    setCurrentPage(1);
                    setZoom("fit");
                  }}
                  className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition ml-0.5 cursor-pointer"
                  title="Reset to first page & Fit Width"
                >
                  <RotateCcw size={13} />
                </button>
              )}
            </div>
          </div>

          {/* PDF Viewer Body */}
          <div className="flex-1 min-h-0 bg-zinc-950 relative">
            {documentError ? (
              <div className="h-full flex items-center justify-center text-red-400 text-xs p-6 text-center">
                {documentError}
              </div>
            ) : selectedDocument ? (
              <iframe
                key={pdfUrl}
                src={pdfUrl}
                title="DocuMind PDF Viewer"
                className="w-full h-full border-0 bg-white"
              />
            ) : (
              <div className="h-full flex flex-col items-center justify-center p-8 text-center text-zinc-500">
                <div className="w-14 h-14 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-600 mb-4">
                  <FileText size={26} />
                </div>
                <h3 className="text-sm font-medium text-zinc-300">
                  No Document Selected
                </h3>
                <p className="text-xs text-zinc-500 max-w-sm mt-1.5 leading-relaxed">
                  Choose a PDF from the dropdown above or upload documents from
                  the Dashboard to inspect pages alongside the AI chat.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* AI Chat Panel - Spacious 50% split ChatGPT-style container */}
        <section className="flex flex-col w-full lg:w-1/2 flex-1 min-w-0 min-h-0 bg-zinc-950">
          {/* Chat Panel Subtitle Bar */}
          <div className="h-12 shrink-0 border-b border-zinc-800/80 px-5 flex items-center justify-between bg-zinc-900/40">
            <div className="flex items-center gap-2">
              <Bot className="text-blue-400" size={17} />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Grounded Assistant
              </h2>
            </div>
            <span className="text-[11px] text-zinc-500 font-mono">
              Model: Qwen 2.5
            </span>
          </div>

          {/* Messages Scroll Area */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
            {messages.length === 0 && (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 my-auto">
                <div className="w-12 h-12 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 mb-3.5">
                  <Sparkles size={22} />
                </div>
                <h3 className="text-sm font-medium text-zinc-200">
                  Ask Anything About Your Documents
                </h3>
                <p className="text-xs text-zinc-500 max-w-xs mt-1.5 leading-relaxed">
                  Answers are derived strictly from your document context with
                  verifiable citations you can click to view.
                </p>

                {selectedDocument && (
                  <div className="mt-6 w-full space-y-2 max-w-sm">
                    <p className="text-[11px] uppercase tracking-wider text-zinc-600 font-semibold mb-2">
                      Suggested Questions
                    </p>
                    {suggestedQuestions.map((promptText, idx) => (
                      <button
                        key={idx}
                        onClick={() => {
                          setQuestion(promptText);
                        }}
                        className="w-full text-left text-xs bg-zinc-900/90 hover:bg-zinc-800/90 border border-zinc-800/90 hover:border-zinc-700 text-zinc-300 p-2.5 rounded-xl transition flex items-center gap-2"
                      >
                        <Sparkles size={12} className="text-blue-400 shrink-0" />
                        <span className="truncate">{promptText}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {messages.map((message, index) => {
              const uniqueSources = getUniqueSources(message.sources || []);
              const isUser = message.role === "user";

              return (
                <div
                  key={index}
                  className={`flex gap-2.5 ${
                    isUser ? "justify-end" : "justify-start"
                  }`}
                >
                  {!isUser && (
                    <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-blue-400 shrink-0 mt-0.5">
                      <Bot size={15} />
                    </div>
                  )}

                  <div
                    className={`${
                      isUser
                        ? "max-w-[85%] sm:max-w-[78%] min-w-0"
                        : "flex-1 min-w-0 max-w-full sm:max-w-[94%]"
                    }`}
                  >
                    {/* Message Bubble */}
                    <div
                      className={`text-xs sm:text-sm leading-relaxed ${
                        isUser
                          ? "bg-blue-600 text-white rounded-2xl rounded-tr-sm px-4 py-2.5 shadow-sm shadow-blue-900/20 font-medium"
                          : "bg-zinc-900/90 border border-zinc-800/80 text-zinc-200 rounded-2xl rounded-tl-sm p-4 shadow-md"
                      }`}
                    >
                      {isUser ? (
                        <p className="whitespace-pre-wrap">{message.text}</p>
                      ) : (
                        <div className="space-y-3">
                          <MarkdownRenderer content={message.text} />

                          {/* ChatGPT-style message bottom bar */}
                          <div className="flex items-center justify-between pt-2.5 mt-2 border-t border-zinc-800/60 text-[11px] text-zinc-500">
                            <span className="font-mono text-[10px] text-zinc-500">
                              DocuMind Grounded
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyResponse(message.text, index)}
                              className="flex items-center gap-1 px-2 py-0.5 rounded text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/80 transition"
                              title="Copy full explanation"
                            >
                              {copiedMessageIndex === index ? (
                                <>
                                  <Check size={12} className="text-emerald-400" />
                                  <span className="text-emerald-400 font-medium">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy size={12} />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Citations & Evidence Panel */}
                    {!isUser && uniqueSources.length > 0 && (
                      <div className="mt-2.5 space-y-2">
                        <div className="flex items-center gap-1.5 px-1 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                          <BookOpen size={13} className="text-blue-400" />
                          <span>Sources & Evidence ({uniqueSources.length})</span>
                        </div>

                        <div className="space-y-2">
                          {uniqueSources.map((source, sourceIndex) => {
                            const key = `${index}-${sourceIndex}`;
                            const expanded = !!expandedSources[key];
                            const isCurrentDocAndPage =
                              selectedDocument &&
                              (selectedDocument.id === source.document_id ||
                                selectedDocument.filename === source.filename) &&
                              currentPage === Number(source.page);

                            return (
                              <div
                                key={key}
                                className={`rounded-xl border transition-all text-xs bg-zinc-900/60 ${
                                  isCurrentDocAndPage
                                    ? "border-blue-500/50 ring-1 ring-blue-500/20 bg-blue-500/5"
                                    : "border-zinc-800/80 hover:border-zinc-700/80"
                                }`}
                              >
                                {/* Card Header */}
                                <div className="p-2.5 flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0 flex-1">
                                    <span className="shrink-0 px-2 py-0.5 rounded-md bg-blue-500/10 border border-blue-500/25 text-blue-400 font-mono text-[11px] font-medium">
                                      P. {source.page}
                                    </span>

                                    <span
                                      className="text-zinc-300 font-medium truncate text-xs"
                                      title={source.filename || "Uploaded document"}
                                    >
                                      {source.filename || "Uploaded document"}
                                    </span>

                                    {typeof source.score === "number" && (
                                      <span className="hidden sm:inline-block shrink-0 px-1.5 py-0.2 text-[10px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded">
                                        {(source.score * 100).toFixed(0)}% match
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => openCitation(source)}
                                      className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition ${
                                        isCurrentDocAndPage
                                          ? "bg-blue-600 text-white shadow-sm"
                                          : "text-blue-400 hover:text-blue-300 hover:bg-blue-500/10 border border-blue-500/20"
                                      }`}
                                      title="Open cited page in viewer"
                                    >
                                      {isCurrentDocAndPage ? (
                                        <>
                                          <CheckCircle2 size={12} />
                                          <span>Viewing</span>
                                        </>
                                      ) : (
                                        <>
                                          <span>View</span>
                                          <ExternalLink size={11} />
                                        </>
                                      )}
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => toggleSource(index, sourceIndex)}
                                      className="p-1 rounded text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition"
                                      aria-label="Toggle evidence excerpt"
                                      title={expanded ? "Hide snippet" : "Show snippet"}
                                    >
                                      {expanded ? (
                                        <ChevronUp size={14} />
                                      ) : (
                                        <ChevronDown size={14} />
                                      )}
                                    </button>
                                  </div>
                                </div>

                                {/* Collapsible Evidence Snippet */}
                                {expanded && (
                                  <div className="px-3 pb-3 pt-1 border-t border-zinc-800/80 mt-1">
                                    <p className="text-[10px] uppercase font-semibold text-zinc-500 mb-1 tracking-wider">
                                      Retrieved Excerpt
                                    </p>
                                    <div className="border-l-2 border-blue-500/50 pl-2.5 py-1 text-[11px] text-zinc-300 whitespace-pre-wrap leading-relaxed bg-zinc-950/60 rounded-r-md">
                                      {source.text || "Evidence text unavailable."}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {isUser && (
                    <div className="w-7 h-7 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-300 shrink-0 mt-0.5">
                      <User size={15} />
                    </div>
                  )}
                </div>
              );
            })}

            {loading && (
              <div className="flex gap-2.5 items-center">
                <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-blue-400 shrink-0">
                  <Bot size={15} />
                </div>
                <div className="bg-zinc-900 border border-zinc-800/80 px-3.5 py-2.5 rounded-2xl rounded-tl-sm text-xs text-zinc-400 flex items-center gap-2 shadow-sm">
                  <span className="w-2 h-2 rounded-full bg-blue-400 animate-ping" />
                  <span>DocuMind is reasoning over document context...</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Chat Input Container */}
          <div className="p-3.5 border-t border-zinc-800/80 bg-zinc-950/80 backdrop-blur-sm">
            <form onSubmit={sendMessage} className="flex gap-2 items-center">
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={
                  selectedDocument
                    ? `Ask anything about ${selectedDocument.filename}...`
                    : "Ask about your uploaded PDFs..."
                }
                className="flex-1 min-w-0 rounded-xl border border-zinc-800 bg-zinc-900/90 px-3.5 py-2.5 text-xs sm:text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-blue-500/80 focus:ring-1 focus:ring-blue-500/40 transition"
              />

              <button
                type="submit"
                disabled={loading || !question.trim()}
                className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-40 disabled:hover:bg-blue-600 transition flex items-center justify-center shrink-0 shadow-sm shadow-blue-900/30"
                title="Send message"
              >
                <Send size={15} />
              </button>
            </form>

            <div className="flex items-center justify-between text-[11px] text-zinc-500 px-1 mt-2 font-sans">
              <span>Click any citation card to view evidence in the PDF</span>
              <span>Enter to send</span>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

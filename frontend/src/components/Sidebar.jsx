import { useState } from "react";
import {
  LayoutDashboard,
  MessageSquare,
  Files,
  Settings,
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  MessageCircle,
  Menu
} from "lucide-react";
import { updateConversation, deleteConversation } from "../services/api";

export default function Sidebar({
  isOpen = true,
  onToggleSidebar,
  activePage,
  onNavigate,
  conversations = [],
  currentConversationId,
  onSelectConversation,
  onNewChat,
  onRefreshConversations
}) {
  const [editingId, setEditingId] = useState(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [deletingId, setDeletingId] = useState(null);

  const menuItems = [
    { name: "Dashboard", icon: LayoutDashboard },
    { name: "AI Chat", icon: MessageSquare },
    { name: "Documents", icon: Files },
    { name: "Settings", icon: Settings }
  ];

  const handleStartRename = (conv, e) => {
    e.stopPropagation();
    setEditingId(conv.id);
    setEditingTitle(conv.title || "");
  };

  const handleSaveRename = async (convId, e) => {
    e.stopPropagation();
    const trimmed = editingTitle.trim();
    if (!trimmed) {
      setEditingId(null);
      return;
    }

    try {
      await updateConversation(convId, trimmed);
      setEditingId(null);
      onRefreshConversations?.();
    } catch (err) {
      console.error("Failed to rename conversation:", err);
    }
  };

  const handleCancelRename = (e) => {
    e.stopPropagation();
    setEditingId(null);
  };

  const handleDelete = async (convId, e) => {
    e.stopPropagation();
    if (!window.confirm("Delete this conversation?")) return;

    setDeletingId(convId);
    try {
      await deleteConversation(convId);
      onRefreshConversations?.(convId);
    } catch (err) {
      console.error("Failed to delete conversation:", err);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <aside
      className={`shrink-0 border-r border-zinc-800/80 bg-zinc-950 flex flex-col h-screen select-none transition-[width,opacity] duration-300 ease-in-out overflow-hidden ${
        isOpen
          ? "w-64 opacity-100"
          : "w-0 opacity-0 pointer-events-none border-r-0"
      }`}
    >
      <div className="w-64 flex flex-col h-full shrink-0">
        {/* Brand Header */}
      <div className="p-4 pb-3.5 border-b border-zinc-800/60">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 shadow-sm shadow-blue-500/50 shrink-0" />
            <h2 className="text-base font-bold text-zinc-100 truncate">DocuMind AI</h2>
          </div>

          {/* Hide Sidebar button with lines */}
          <button
            onClick={onToggleSidebar}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-850 transition flex items-center justify-center shrink-0"
            title="Hide sidebar"
            aria-label="Hide sidebar"
          >
            <Menu size={18} />
          </button>
        </div>

        <p className="text-[11px] text-zinc-500 mt-1">PDF Knowledge Workspace</p>

        {/* New Chat Button */}
        <button
          onClick={onNewChat}
          className="w-full mt-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white p-2.5 flex items-center justify-center gap-2 text-xs font-medium transition shadow-sm shadow-blue-900/30"
        >
          <Plus size={16} />
          <span>New Chat</span>
        </button>
      </div>

      {/* Primary Navigation */}
      <nav className="p-3 space-y-1 border-b border-zinc-800/60">
        {menuItems.map(({ name, icon: Icon }) => (
          <button
            key={name}
            onClick={() => onNavigate(name)}
            className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition text-left ${
              activePage === name
                ? "bg-zinc-800/90 text-blue-400"
                : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60"
            }`}
          >
            <Icon size={16} />
            <span>{name}</span>
          </button>
        ))}
      </nav>

      {/* Chat History Section */}
      <div className="flex-1 min-h-0 flex flex-col p-3 pt-3">
        <div className="flex items-center justify-between px-2 mb-2">
          <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
            Recent Chats ({conversations.length})
          </span>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
          {conversations.length === 0 ? (
            <div className="text-center py-8 text-zinc-600 text-xs px-2">
              <MessageCircle size={20} className="mx-auto mb-2 opacity-50" />
              <p>No chat history yet.</p>
              <p className="text-[10px] text-zinc-700 mt-1">Start a conversation to see it here.</p>
            </div>
          ) : (
            conversations.map((conv) => {
              const isActive =
                activePage === "AI Chat" && currentConversationId === conv.id;
              const isEditing = editingId === conv.id;

              return (
                <div
                  key={conv.id}
                  onClick={() => {
                    if (!isEditing) {
                      onSelectConversation?.(conv.id);
                      onNavigate?.("AI Chat");
                    }
                  }}
                  className={`group relative flex items-center justify-between rounded-lg px-2.5 py-2 text-xs transition cursor-pointer ${
                    isActive
                      ? "bg-zinc-800 text-blue-400 font-medium shadow-sm"
                      : "text-zinc-300 hover:bg-zinc-900/80 hover:text-zinc-100"
                  }`}
                >
                  {isEditing ? (
                    <div
                      className="flex items-center gap-1 w-full"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        value={editingTitle}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleSaveRename(conv.id, e);
                          if (e.key === "Escape") handleCancelRename(e);
                        }}
                        autoFocus
                        className="flex-1 min-w-0 bg-zinc-950 border border-blue-500/80 rounded px-1.5 py-0.5 text-xs text-zinc-100 outline-none"
                      />
                      <button
                        onClick={(e) => handleSaveRename(conv.id, e)}
                        className="p-1 rounded text-emerald-400 hover:bg-zinc-800"
                        title="Save"
                      >
                        <Check size={13} />
                      </button>
                      <button
                        onClick={handleCancelRename}
                        className="p-1 rounded text-zinc-400 hover:bg-zinc-800"
                        title="Cancel"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 min-w-0 flex-1 pr-1">
                        <MessageSquare
                          size={13}
                          className={`shrink-0 ${
                            isActive ? "text-blue-400" : "text-zinc-500 group-hover:text-zinc-400"
                          }`}
                        />
                        <span className="truncate text-xs" title={conv.title}>
                          {conv.title || "Untitled Chat"}
                        </span>
                      </div>

                      {/* Hover action icons */}
                      <div className="hidden group-hover:flex items-center gap-1 shrink-0">
                        <button
                          onClick={(e) => handleStartRename(conv, e)}
                          className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200"
                          title="Rename chat"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          onClick={(e) => handleDelete(conv.id, e)}
                          disabled={deletingId === conv.id}
                          className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-red-400"
                          title="Delete chat"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Footer Info */}
      <div className="p-3 border-t border-zinc-800/60 text-[11px] text-zinc-500 flex items-center justify-between">
        <span>DocuMind v1.0</span>
        <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] text-zinc-400 font-mono">
          Local RAG
        </span>
      </div>
      </div>
    </aside>
  );
}

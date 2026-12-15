import { useState, useEffect, useCallback } from "react";
import { Menu } from "lucide-react";
import Sidebar from "./components/Sidebar";
import Dashboard from "./pages/Dashboard";
import Chat from "./pages/Chat";
import Documents from "./pages/Documents";
import Settings from "./pages/Settings";
import { getConversations } from "./services/api";

function App() {
  const [activePage, setActivePage] = useState("Dashboard");
  const [currentConversationId, setCurrentConversationId] = useState(null);
  const [initialDocumentId, setInitialDocumentId] = useState("");
  const [conversations, setConversations] = useState([]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  const toggleSidebar = () => setIsSidebarOpen((prev) => !prev);

  // Load conversations from backend (event/callback safe)
  const refreshConversations = useCallback(
    async (deletedId) => {
      try {
        const response = await getConversations();
        const list = response.data.conversations || [];
        setConversations(list);

        if (deletedId && currentConversationId === deletedId) {
          setCurrentConversationId(null);
        }
      } catch (err) {
        console.error("Failed to load conversations:", err);
      }
    },
    [currentConversationId]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await getConversations();
        if (!active) return;
        setConversations(response.data.conversations || []);
      } catch (err) {
        console.error("Failed to load conversations:", err);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const handleNewChat = () => {
    setCurrentConversationId(null);
    setActivePage("AI Chat");
  };

  const handleSelectConversation = (id) => {
    setCurrentConversationId(id);
    setActivePage("AI Chat");
  };

  const handleOpenDocumentInChat = (docId) => {
    setInitialDocumentId(docId);
    setCurrentConversationId(null);
    setActivePage("AI Chat");
  };

  return (
    <div className="flex min-h-screen w-full bg-zinc-950 text-white font-sans relative overflow-x-hidden">
      {!isSidebarOpen && activePage !== "AI Chat" && (
        <button
          type="button"
          onClick={toggleSidebar}
          className="fixed top-4 left-4 z-50 p-2 rounded-xl bg-zinc-900/90 border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 transition shadow-lg flex items-center justify-center cursor-pointer backdrop-blur-sm"
          title="Open sidebar"
          aria-label="Open sidebar"
        >
          <Menu size={18} />
        </button>
      )}

      <Sidebar
        isOpen={isSidebarOpen}
        onToggleSidebar={toggleSidebar}
        activePage={activePage}
        onNavigate={setActivePage}
        conversations={conversations}
        currentConversationId={currentConversationId}
        onSelectConversation={handleSelectConversation}
        onNewChat={handleNewChat}
        onRefreshConversations={refreshConversations}
      />

      {activePage === "Dashboard" && (
        <Dashboard
          onNavigate={setActivePage}
          onStartChat={handleNewChat}
          onOpenDocumentInChat={handleOpenDocumentInChat}
        />
      )}

      {activePage === "AI Chat" && (
        <Chat
          isSidebarOpen={isSidebarOpen}
          onToggleSidebar={toggleSidebar}
          initialDocumentId={initialDocumentId}
          conversationId={currentConversationId}
          onSelectConversation={setCurrentConversationId}
          onConversationsChanged={refreshConversations}
        />
      )}

      {activePage === "Documents" && (
        <Documents onOpenDocumentInChat={handleOpenDocumentInChat} />
      )}

      {activePage === "Settings" && <Settings />}
    </div>
  );
}

export default App;

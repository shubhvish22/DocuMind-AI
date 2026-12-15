import axios from "axios";

export const API_BASE_URL = import.meta.env.VITE_API_URL || "/api";

const API = axios.create({
  baseURL: API_BASE_URL,
  timeout: 120000,
});

export const uploadPDFs = (files, onProgress) => {
  const formData = new FormData();

  files.forEach(file => formData.append("files", file));

  return API.post("/upload", formData, {
    onUploadProgress: event => {
      if (event.total) {
        onProgress?.(
          Math.round(event.loaded * 100 / event.total)
        );
      }
    },
  });
};

export const checkHealth = () => API.get("/health");

export const getDocuments = () => API.get("/documents");

export const deleteDocument = id => API.delete(`/documents/${id}`);

// Conversations & Chat History
export const getConversations = () => API.get("/conversations");

export const getConversation = id => API.get(`/conversations/${id}`);

export const createConversation = title =>
  API.post("/conversations", { title });

export const updateConversation = (id, title) =>
  API.put(`/conversations/${id}`, { title });

export const deleteConversation = id =>
  API.delete(`/conversations/${id}`);

export const sendChatMessage = (question, conversationId) =>
  API.post("/chat", {
    question,
    conversation_id: conversationId || undefined
  });

export const summarizeDocument = documentId =>
  API.post("/summarize", { document_id: documentId || undefined });

export default API;

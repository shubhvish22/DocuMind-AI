import API from "./api";

export const checkBackend = async () => {
  try {
    const response = await API.get("/health");
    return response.data;
  } catch (error) {
    console.error("Backend connection failed:", error);
    throw error;
  }
};
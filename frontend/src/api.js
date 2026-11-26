import axios from "axios";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? "/api" : "http://127.0.0.1:8000");

const client = axios.create({
  baseURL: API_BASE_URL,
  timeout: 120000,
});

function buildHeaders(apiKey) {
  const trimmed = (apiKey || "").trim();
  return trimmed ? { "X-OpenAI-API-Key": trimmed } : {};
}

export function extractErrorMessage(err, fallback = "Something went wrong.") {
  if (err?.response?.data?.detail) {
    return err.response.data.detail;
  }
  if (err?.response?.data?.error) {
    return err.response.data.error;
  }
  if (err?.message) {
    return err.message;
  }
  return fallback;
}

export async function getHealth() {
  const { data } = await client.get("/health");
  return data;
}

export async function listVideos() {
  const { data } = await client.get("/videos");
  return data;
}

export async function processVideo(url, apiKey) {
  const { data } = await client.post(
    "/process_video",
    { url },
    { headers: buildHeaders(apiKey) }
  );
  return data;
}

export async function askQuestion({ question, videoId, history, topK = 4, apiKey }) {
  const { data } = await client.post(
    "/ask",
    {
      question,
      video_id: videoId,
      history,
      top_k: topK,
    },
    { headers: buildHeaders(apiKey) }
  );
  return data;
}

export async function getVideoTranscript(videoId) {
  const { data } = await client.get(`/videos/${encodeURIComponent(videoId)}/transcript`);
  return data;
}

export async function deleteVideo(videoId) {
  const { data } = await client.delete(`/videos/${encodeURIComponent(videoId)}`);
  return data;
}

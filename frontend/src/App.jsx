import { useEffect, useRef, useState } from "react";
import {
  askQuestion,
  deleteVideo,
  extractErrorMessage,
  getHealth,
  getVideoTranscript,
  listVideos,
  processVideo,
} from "./api";
import ChatPanel from "./components/ChatPanel";
import SettingsModal from "./components/SettingsModal";
import VideoLoaderForm from "./components/VideoLoaderForm";
import VideoSidebar from "./components/VideoSidebar";

const SESSION_KEY_STORAGE = "yt_rag_openai_key";
const THEME_STORAGE = "yt_rag_theme";

export default function App() {
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem(THEME_STORAGE);
    if (saved) return saved === "dark";
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? true;
  });

  const [health, setHealth] = useState({
    status: "checking",
    api_key_configured: true,
    llm_model: "",
  });
  const [apiKey, setApiKey] = useState(() => sessionStorage.getItem(SESSION_KEY_STORAGE) || "");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [videos, setVideos] = useState([]);
  const [activeVideo, setActiveVideo] = useState(null);
  const [transcriptsByVideo, setTranscriptsByVideo] = useState({});
  const [loadingTranscriptFor, setLoadingTranscriptFor] = useState(null);
  const [seekSeconds, setSeekSeconds] = useState(null);

  const [chatsByVideo, setChatsByVideo] = useState({});
  const [loadingVideo, setLoadingVideo] = useState(false);
  const [videoError, setVideoError] = useState("");
  const [isAsking, setIsAsking] = useState(false);

  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const announceTimerRef = useRef(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    localStorage.setItem(THEME_STORAGE, darkMode ? "dark" : "light");
  }, [darkMode]);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        const [healthData, videoData] = await Promise.all([getHealth(), listVideos()]);
        if (cancelled) return;
        setHealth(healthData);
        const list = videoData.videos || [];
        setVideos(list);
        if (list.length > 0) {
          const active =
            list.find((v) => v.video_id === videoData.active_video_id) || list[0];
          setActiveVideo(active);
        }
      } catch {
        if (!cancelled) {
          setHealth({ status: "offline", api_key_configured: false, llm_model: "" });
        }
      }
    }

    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  const activeVideoId = activeVideo?.video_id || null;
  const hasCachedTranscript = Boolean(activeVideoId && transcriptsByVideo[activeVideoId]);

  useEffect(() => {
    if (!activeVideoId || hasCachedTranscript) {
      return;
    }

    let cancelled = false;
    Promise.resolve()
      .then(() => {
        if (!cancelled) setLoadingTranscriptFor(activeVideoId);
        return getVideoTranscript(activeVideoId);
      })
      .then((data) => {
        if (!cancelled) {
          setTranscriptsByVideo((prev) => ({
            ...prev,
            [activeVideoId]: data.segments || [],
          }));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTranscriptsByVideo((prev) => ({
            ...prev,
            [activeVideoId]: [],
          }));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingTranscriptFor((curr) => (curr === activeVideoId ? null : curr));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeVideoId, hasCachedTranscript]);

  const handleAnnounce = (text) => {
    clearTimeout(announceTimerRef.current);
    setLiveAnnouncement("");
    if (!text) return;
    announceTimerRef.current = setTimeout(() => {
      setLiveAnnouncement(text);
    }, 350);
  };

  const handleSaveApiKey = (nextKey) => {
    setApiKey(nextKey);
    if (nextKey) {
      sessionStorage.setItem(SESSION_KEY_STORAGE, nextKey);
    } else {
      sessionStorage.removeItem(SESSION_KEY_STORAGE);
    }
  };

  const handleLoadVideo = async (url) => {
    setVideoError("");
    setLoadingVideo(true);
    setSeekSeconds(null);

    try {
      const processed = await processVideo(url, apiKey);
      setActiveVideo(processed);
      setVideos((prev) => {
        const filtered = prev.filter((v) => v.video_id !== processed.video_id);
        return [processed, ...filtered];
      });
    } catch (err) {
      const msg = extractErrorMessage(err, "Failed to process YouTube video.");
      setVideoError(msg);
      if (err?.response?.status === 401) {
        setSettingsOpen(true);
      }
    } finally {
      setLoadingVideo(false);
    }
  };

  const handleSelectVideo = (video) => {
    setActiveVideo(video);
    setSeekSeconds(null);
    setVideoError("");
  };

  const handleDeleteVideo = async (videoId) => {
    try {
      const res = await deleteVideo(videoId);
      setVideos((prev) => {
        const next = prev.filter((v) => v.video_id !== videoId);
        if (activeVideo?.video_id === videoId) {
          const nextActive =
            next.find((v) => v.video_id === res.active_video_id) || next[0] || null;
          setActiveVideo(nextActive);
          setSeekSeconds(null);
        }
        return next;
      });
      setChatsByVideo((prev) => {
        const copy = { ...prev };
        delete copy[videoId];
        return copy;
      });
      setTranscriptsByVideo((prev) => {
        const copy = { ...prev };
        delete copy[videoId];
        return copy;
      });
    } catch (err) {
      setVideoError(extractErrorMessage(err, "Could not remove video."));
    }
  };

  const handleSendQuestion = async (questionText) => {
    if (!activeVideo) return;
    const videoId = activeVideo.video_id;
    const currentHistory = (chatsByVideo[videoId] || [])
      .filter((m) => !m.isError)
      .map((m) => ({ role: m.role, content: m.content }));

    const userMsg = {
      id: `user-${Date.now()}`,
      role: "user",
      content: questionText,
    };

    setChatsByVideo((prev) => ({
      ...prev,
      [videoId]: [...(prev[videoId] || []), userMsg],
    }));
    setIsAsking(true);

    try {
      const result = await askQuestion({
        question: questionText,
        videoId,
        history: currentHistory,
        apiKey,
      });

      const assistantMsg = {
        id: `assistant-${Date.now()}`,
        role: "assistant",
        content: result.answer,
        sources: result.sources || [],
      };

      setChatsByVideo((prev) => ({
        ...prev,
        [videoId]: [...(prev[videoId] || []), assistantMsg],
      }));
    } catch (err) {
      const errMsg = extractErrorMessage(err, "Failed to get an answer.");
      if (err?.response?.status === 401) {
        setSettingsOpen(true);
      }
      setChatsByVideo((prev) => ({
        ...prev,
        [videoId]: [
          ...(prev[videoId] || []),
          {
            id: `error-${Date.now()}`,
            role: "assistant",
            content: errMsg,
            isError: true,
          },
        ],
      }));
    } finally {
      setIsAsking(false);
    }
  };

  const handleClearChat = () => {
    if (!activeVideo) return;
    setChatsByVideo((prev) => ({
      ...prev,
      [activeVideo.video_id]: [],
    }));
  };

  const activeMessages = activeVideo ? chatsByVideo[activeVideo.video_id] || [] : [];
  const needsKeySetup =
    health.status === "ok" && !health.api_key_configured && !apiKey.trim();

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <div aria-live="polite" className="visually-hidden">
        {liveAnnouncement}
      </div>

      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-600 text-white shadow-sm">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M21.58 7.19a2.75 2.75 0 00-1.94-1.94C17.93 4.8 12 4.8 12 4.8s-5.93 0-7.64.45A2.75 2.75 0 002.42 7.19 28.7 28.7 0 002 12a28.7 28.7 0 00.42 4.81 2.75 2.75 0 001.94 1.94c1.71.45 7.64.45 7.64.45s5.93 0 7.64-.45a2.75 2.75 0 001.94-1.94A28.7 28.7 0 0022 12a28.7 28.7 0 00-.42-4.81zM10 15.2V8.8l5.6 3.2-5.6 3.2z" />
              </svg>
            </span>
            <div>
              <h1 className="text-base font-bold tracking-tight">YT Chatbot RAG</h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                FAISS vector retrieval + OpenAI Q&amp;A
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                health.status === "ok"
                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                  : health.status === "offline"
                  ? "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300"
                  : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  health.status === "ok"
                    ? "bg-emerald-500"
                    : health.status === "offline"
                    ? "bg-red-500"
                    : "bg-slate-400"
                }`}
              />
              {health.status === "ok"
                ? `API Ready${health.llm_model ? ` · ${health.llm_model}` : ""}`
                : health.status === "offline"
                ? "Backend Offline"
                : "Connecting..."}
            </span>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                needsKeySetup
                  ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              }`}
            >
              {needsKeySetup ? "Set API Key" : "API Key"}
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {darkMode ? "Light" : "Dark"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-4 px-4 py-5 sm:px-6">
        {needsKeySetup && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            <p>
              <strong>OpenAI API key not detected in backend/.env.</strong> Set it in{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono dark:bg-amber-900/60">
                backend/.env
              </code>{" "}
              or click <strong>Set API Key</strong> to supply one for this session.
            </p>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
            >
              Configure Key
            </button>
          </div>
        )}

        <VideoLoaderForm
          onLoadVideo={handleLoadVideo}
          isLoading={loadingVideo}
          serverError={videoError}
          onAnnounce={handleAnnounce}
        />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5 xl:col-span-4">
            <VideoSidebar
              activeVideo={activeVideo}
              videos={videos}
              transcriptSegments={activeVideoId ? transcriptsByVideo[activeVideoId] || [] : []}
              transcriptLoading={Boolean(activeVideoId && loadingTranscriptFor === activeVideoId)}
              seekSeconds={seekSeconds}
              onSelectVideo={handleSelectVideo}
              onDeleteVideo={handleDeleteVideo}
              onSeekTimestamp={(secs) => setSeekSeconds(secs)}
            />
          </div>

          <div className="lg:col-span-7 xl:col-span-8">
            <ChatPanel
              activeVideo={activeVideo}
              messages={activeMessages}
              isAsking={isAsking}
              onSendQuestion={handleSendQuestion}
              onClearChat={handleClearChat}
              onSeekTimestamp={(secs) => setSeekSeconds(secs)}
            />
          </div>
        </div>
      </main>

      <SettingsModal
        key={settingsOpen ? "settings-open" : "settings-closed"}
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        apiKey={apiKey}
        onSaveApiKey={handleSaveApiKey}
        serverHasKey={health.api_key_configured}
      />
    </div>
  );
}

import { useMemo, useState } from "react";
import { formatDuration } from "../utils/youtube";

export default function VideoSidebar({
  activeVideo,
  videos,
  transcriptSegments,
  transcriptLoading,
  seekSeconds,
  onSelectVideo,
  onDeleteVideo,
  onSeekTimestamp,
}) {
  const [activeTab, setActiveTab] = useState("overview");
  const [transcriptQuery, setTranscriptQuery] = useState("");

  const filteredSegments = useMemo(() => {
    const q = transcriptQuery.trim().toLowerCase();
    if (!q) return transcriptSegments;
    return transcriptSegments.filter(
      (seg) =>
        seg.text.toLowerCase().includes(q) ||
        seg.timestamp.toLowerCase().includes(q)
    );
  }, [transcriptSegments, transcriptQuery]);

  if (!activeVideo) {
    return (
      <aside className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-6 text-center dark:border-slate-800 dark:bg-slate-900/60">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
          <svg
            className="h-6 w-6"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M21.58 7.19a2.75 2.75 0 00-1.94-1.94C17.93 4.8 12 4.8 12 4.8s-5.93 0-7.64.45A2.75 2.75 0 002.42 7.19 28.7 28.7 0 002 12a28.7 28.7 0 00.42 4.81 2.75 2.75 0 001.94 1.94c1.71.45 7.64.45 7.64.45s5.93 0 7.64-.45a2.75 2.75 0 001.94-1.94A28.7 28.7 0 0022 12a28.7 28.7 0 00-.42-4.81zM10 15.2V8.8l5.6 3.2-5.6 3.2z" />
          </svg>
        </div>
        <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          No video loaded yet
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Paste any YouTube URL above to fetch its transcript, build a FAISS vector index, and ask grounded questions.
        </p>
      </aside>
    );
  }

  const embedSrc =
    seekSeconds !== null
      ? `https://www.youtube.com/embed/${activeVideo.video_id}?start=${Math.max(0, Math.floor(seekSeconds))}&autoplay=1`
      : `https://www.youtube.com/embed/${activeVideo.video_id}`;

  return (
    <aside className="flex flex-col gap-4">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="aspect-video w-full bg-slate-950">
          <iframe
            key={`${activeVideo.video_id}-${seekSeconds ?? "init"}`}
            src={embedSrc}
            title={activeVideo.title || "YouTube video player"}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="h-full w-full border-0"
          />
        </div>

        <div className="p-4 space-y-3">
          <div>
            <h2 className="text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
              {activeVideo.title}
            </h2>
            {activeVideo.author && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {activeVideo.author}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5 text-[11px] font-medium">
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {formatDuration(activeVideo.duration_seconds)}
            </span>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {activeVideo.word_count?.toLocaleString()} words
            </span>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {activeVideo.chunk_count} chunks
            </span>
            <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              {activeVideo.language}
              {activeVideo.is_generated ? " (auto)" : ""}
            </span>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div
          role="tablist"
          aria-label="Video tools"
          className="grid grid-cols-2 border-b border-slate-200 p-1 dark:border-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "overview"}
            onClick={() => setActiveTab("overview")}
            className={`rounded-xl py-2 text-xs font-semibold transition ${
              activeTab === "overview"
                ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            Session Videos ({videos.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "transcript"}
            onClick={() => setActiveTab("transcript")}
            className={`rounded-xl py-2 text-xs font-semibold transition ${
              activeTab === "transcript"
                ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            Transcript
          </button>
        </div>

        {activeTab === "overview" ? (
          <div className="max-h-72 overflow-y-auto p-3 space-y-2">
            {videos.map((video) => {
              const isActive = video.video_id === activeVideo.video_id;
              return (
                <div
                  key={video.video_id}
                  className={`group flex items-center gap-2.5 rounded-xl border p-2 transition ${
                    isActive
                      ? "border-red-300 bg-red-50/70 dark:border-red-500/40 dark:bg-red-950/25"
                      : "border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectVideo(video)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <img
                      src={video.thumbnail_url}
                      alt=""
                      className="h-11 w-16 shrink-0 rounded-lg object-cover bg-slate-200 dark:bg-slate-800"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {video.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {formatDuration(video.duration_seconds)} · {video.chunk_count} chunks
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteVideo(video.video_id)}
                    aria-label={`Remove ${video.title}`}
                    className="rounded-lg p-1.5 text-xs text-slate-400 opacity-70 transition hover:bg-red-100 hover:text-red-700 group-hover:opacity-100 dark:hover:bg-red-950/60 dark:hover:text-red-300"
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-3 space-y-2.5">
            <label className="block">
              <span className="visually-hidden">Search transcript</span>
              <input
                type="search"
                value={transcriptQuery}
                onChange={(e) => setTranscriptQuery(e.target.value)}
                placeholder="Search transcript..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:border-red-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>

            <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
              {transcriptLoading ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Loading transcript...
                </p>
              ) : filteredSegments.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No matching transcript lines.
                </p>
              ) : (
                filteredSegments.map((seg, idx) => (
                  <button
                    key={`${seg.start}-${idx}`}
                    type="button"
                    onClick={() => onSeekTimestamp(seg.start)}
                    className="flex w-full items-start gap-2 rounded-lg p-1.5 text-left text-xs transition hover:bg-slate-100 dark:hover:bg-slate-800/70"
                  >
                    <span className="mt-0.5 shrink-0 rounded bg-red-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300">
                      {seg.timestamp}
                    </span>
                    <span className="leading-relaxed text-slate-700 dark:text-slate-300">
                      {seg.text}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

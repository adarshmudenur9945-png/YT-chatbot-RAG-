import { Fragment, useEffect, useId, useRef, useState } from "react";
import { parseTimestampToSeconds } from "../utils/youtube";

const STARTER_PROMPTS = [
  "Summarize the main points of this video",
  "What are the top 3 key takeaways?",
  "What tools, frameworks, or examples are mentioned?",
  "Explain the core argument in simple terms",
];

function renderFormattedInline(text, onSeekTimestamp) {
  // Parse **bold**, `code`, and [MM:SS] or [H:MM:SS] timestamp links safely
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[\d{1,2}:\d{2}(?::\d{2})?\])/g;
  const parts = String(text || "").split(tokenRegex);

  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[0.85em] text-slate-800 dark:bg-slate-800 dark:text-slate-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (/^\[\d{1,2}:\d{2}(?::\d{2})?\]$/.test(part)) {
      const label = part.slice(1, -1);
      return (
        <button
          key={idx}
          type="button"
          onClick={() => onSeekTimestamp(parseTimestampToSeconds(label))}
          className="mx-0.5 inline-flex items-center rounded bg-red-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-red-700 transition hover:bg-red-200 dark:bg-red-950/60 dark:text-red-300 dark:hover:bg-red-900/70"
          title={`Jump video to ${label}`}
        >
          {label}
        </button>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function FormattedMessage({ content, onSeekTimestamp }) {
  const lines = String(content || "").split(/\r?\n/);

  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {lines.map((line, index) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={index} className="h-1" />;

        if (trimmed.startsWith("### ")) {
          return (
            <h4 key={index} className="pt-1 text-sm font-bold text-slate-900 dark:text-white">
              {renderFormattedInline(trimmed.slice(4), onSeekTimestamp)}
            </h4>
          );
        }
        if (trimmed.startsWith("## ")) {
          return (
            <h3 key={index} className="pt-1 text-base font-bold text-slate-900 dark:text-white">
              {renderFormattedInline(trimmed.slice(3), onSeekTimestamp)}
            </h3>
          );
        }
        if (/^[-*]\s+/.test(trimmed)) {
          return (
            <div key={index} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-red-500" aria-hidden="true" />
              <p className="flex-1">{renderFormattedInline(trimmed.replace(/^[-*]\s+/, ""), onSeekTimestamp)}</p>
            </div>
          );
        }
        if (/^\d+\.\s+/.test(trimmed)) {
          const match = trimmed.match(/^(\d+\.)\s+(.*)$/);
          return (
            <div key={index} className="flex items-start gap-2 pl-1">
              <span className="shrink-0 font-semibold text-slate-600 dark:text-slate-400">
                {match[1]}
              </span>
              <p className="flex-1">{renderFormattedInline(match[2], onSeekTimestamp)}</p>
            </div>
          );
        }

        return <p key={index}>{renderFormattedInline(trimmed, onSeekTimestamp)}</p>;
      })}
    </div>
  );
}

export default function ChatPanel({
  activeVideo,
  messages,
  isAsking,
  onSendQuestion,
  onClearChat,
  onSeekTimestamp,
}) {
  const [question, setQuestion] = useState("");
  const [copiedId, setCopiedId] = useState(null);
  const formRef = useRef(null);
  const textareaRef = useRef(null);
  const messagesEndRef = useRef(null);
  const inputId = useId();

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isAsking]);

  const handleSubmit = (event) => {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || !activeVideo || isAsking) return;
    onSendQuestion(trimmed);
    setQuestion("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleTextareaKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (event.nativeEvent.isComposing || event.keyCode === 229) {
        return;
      }
      formRef.current?.requestSubmit();
    }
  };

  const handleCopy = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1500);
    } catch {
      // Clipboard write unavailable
    }
  };

  return (
    <section
      aria-label="Video chat"
      className="flex min-h-[540px] flex-col rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {activeVideo ? `Chatting about: ${activeVideo.title}` : "Ask questions about the video"}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Answers are grounded in retrieved transcript chunks with timestamp citations.
          </p>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={onClearChat}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Clear chat
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {!activeVideo ? (
          <div className="flex h-full min-h-[320px] flex-col items-center justify-center text-center px-4">
            <div className="rounded-2xl bg-slate-100 p-4 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 10h8m-8 4h5m-7 6l-3 2V5a2 2 0 012-2h14a2 2 0 012 2v11a2 2 0 01-2 2H6z" />
              </svg>
            </div>
            <h3 className="mt-4 text-base font-semibold text-slate-800 dark:text-slate-100">
              Load a YouTube video to start chatting
            </h3>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Once indexed, you can summarize the video, ask deep follow-up questions, search the transcript, and click timestamps to jump directly to the moment.
            </p>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full min-h-[300px] flex-col items-center justify-center space-y-5 px-2">
            <div className="text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Video indexed and ready
              </span>
              <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
                What would you like to know?
              </h3>
            </div>

            <div className="grid w-full max-w-xl grid-cols-1 gap-2 sm:grid-cols-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isAsking}
                  onClick={() => onSendQuestion(prompt)}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-left text-xs font-medium text-slate-700 transition hover:border-red-300 hover:bg-red-50/70 hover:text-red-700 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-red-500/40 dark:hover:bg-red-950/30 dark:hover:text-red-300"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === "user";
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[90%] sm:max-w-[82%] rounded-2xl px-4 py-3 ${
                    isUser
                      ? "bg-red-600 text-white"
                      : msg.isError
                      ? "border border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                      : "border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
                  }`}
                >
                  {isUser ? (
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</p>
                  ) : (
                    <FormattedMessage content={msg.content} onSeekTimestamp={onSeekTimestamp} />
                  )}

                  {!isUser && !msg.isError && (
                    <div className="mt-2.5 flex items-center justify-end gap-2 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.content)}
                        className="text-[11px] font-medium text-slate-500 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                      >
                        {copiedId === msg.id ? "Copied" : "Copy answer"}
                      </button>
                    </div>
                  )}
                </div>

                {!isUser && Array.isArray(msg.sources) && msg.sources.length > 0 && (
                  <div className="source-accordion mt-1.5 max-w-[90%] sm:max-w-[82%]">
                    <details className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900">
                      <summary className="font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200">
                        <span>
                          Sources ({msg.sources.length} transcript {msg.sources.length === 1 ? "excerpt" : "excerpts"})
                        </span>
                      </summary>
                      <div className="mt-2.5 space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                        {msg.sources.map((src) => (
                          <div
                            key={`${msg.id}-${src.chunk_index}`}
                            className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-950"
                          >
                            <div className="mb-1 flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => onSeekTimestamp(src.start_time)}
                                className="rounded bg-red-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-red-700 hover:bg-red-200 dark:bg-red-950/60 dark:text-red-300"
                              >
                                {src.timestamp}
                              </button>
                              <span className="text-[10px] font-medium text-slate-400">
                                Match {(Math.max(0, src.score) * 100).toFixed(0)}%
                              </span>
                            </div>
                            <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                              {src.text}
                            </p>
                          </div>
                        ))}
                      </div>
                    </details>
                  </div>
                )}
              </div>
            );
          })
        )}

        {isAsking && (
          <div className="flex items-start">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              <span className="inline-flex items-center gap-2">
                <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
                Searching transcript and generating answer...
              </span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className="border-t border-slate-200 p-3 dark:border-slate-800"
      >
        <label htmlFor={inputId} className="visually-hidden">
          Ask a question about the video
        </label>
        <div className="flex items-end gap-2">
          <textarea
            ref={textareaRef}
            id={inputId}
            rows={1}
            value={question}
            onChange={(e) => {
              setQuestion(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
            }}
            onKeyDown={handleTextareaKeyDown}
            disabled={!activeVideo || isAsking}
            placeholder={
              activeVideo
                ? "Ask anything about this video... (Enter to send, Shift+Enter for new line)"
                : "Load a video first to ask a question..."
            }
            className="max-h-36 min-h-[42px] flex-1 resize-none rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-red-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-500/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-500 dark:focus:bg-slate-950"
          />
          <button
            type="submit"
            disabled={!activeVideo || isAsking || !question.trim()}
            className="inline-flex h-[42px] shrink-0 items-center justify-center rounded-xl bg-red-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Send
          </button>
        </div>
      </form>
    </section>
  );
}

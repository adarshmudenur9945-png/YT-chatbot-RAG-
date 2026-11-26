import { useId, useRef, useState } from "react";
import { SAMPLE_VIDEOS, YOUTUBE_URL_PATTERN } from "../utils/youtube";

export default function VideoLoaderForm({ onLoadVideo, isLoading, serverError, onAnnounce }) {
  const [url, setUrl] = useState("");
  const [fallbackInvalid, setFallbackInvalid] = useState(false);
  const [ariaInvalid, setAriaInvalid] = useState("false");
  const [showErrorText, setShowErrorText] = useState(false);

  const inputRef = useRef(null);
  const hasInteractedRef = useRef(false);
  const hasBlurredRef = useRef(false);
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();

  const syncValidationState = (input, { announce = false, forceMark = false } = {}) => {
    if (!input) return true;
    const isValid = input.validity.valid;
    const supportsUserInvalid = typeof CSS !== "undefined" && CSS.supports("selector(:user-invalid)");
    const isUserInvalid = supportsUserInvalid
      ? input.matches(":user-invalid")
      : forceMark || (hasInteractedRef.current && hasBlurredRef.current && !isValid);

    if (!supportsUserInvalid) {
      setFallbackInvalid(isUserInvalid);
    }

    const shouldFlag = isUserInvalid || (forceMark && !isValid);
    setAriaInvalid(shouldFlag ? "true" : "false");
    setShowErrorText(shouldFlag);

    if (shouldFlag && announce) {
      onAnnounce?.("YouTube URL: Please enter a valid YouTube video URL or 11-character video ID.");
    } else if (!shouldFlag) {
      onAnnounce?.("");
    }

    return isValid;
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const input = inputRef.current;
    hasInteractedRef.current = true;
    hasBlurredRef.current = true;

    if (!syncValidationState(input, { announce: false, forceMark: true })) {
      input?.focus();
      return;
    }

    onLoadVideo(url.trim());
  };

  const handleSampleClick = (sampleUrl) => {
    setUrl(sampleUrl);
    setFallbackInvalid(false);
    setAriaInvalid("false");
    setShowErrorText(false);
    onLoadVideo(sampleUrl);
  };

  const describedBy = showErrorText ? `${hintId} ${errorId}` : hintId;

  return (
    <section
      aria-label="Load YouTube video"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-3">
        <div className="field-group">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1.5">
            <label
              htmlFor={inputId}
              className="text-sm font-semibold text-slate-800 dark:text-slate-100"
            >
              YouTube Video URL or ID
            </label>
            <span id={hintId} className="text-xs text-slate-500 dark:text-slate-400">
              Supports watch, youtu.be, Shorts, and Live links
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="flex-1">
              <input
                ref={inputRef}
                id={inputId}
                name="youtubeUrl"
                type="text"
                required
                pattern={YOUTUBE_URL_PATTERN}
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  hasInteractedRef.current = true;
                  if (ariaInvalid === "true" || hasBlurredRef.current) {
                    syncValidationState(e.target);
                  }
                }}
                onBlur={(e) => {
                  hasBlurredRef.current = true;
                  if (hasInteractedRef.current) {
                    syncValidationState(e.target, { announce: true });
                  }
                }}
                onInvalid={(e) => {
                  e.preventDefault();
                  syncValidationState(e.target, { forceMark: true });
                }}
                aria-invalid={ariaInvalid}
                aria-describedby={describedBy}
                data-error={errorId}
                placeholder="https://www.youtube.com/watch?v=..."
                disabled={isLoading}
                className={`field-input w-full rounded-xl border bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 transition focus:border-red-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-500 dark:focus:bg-slate-950 ${
                  fallbackInvalid ? "user-invalid-fallback" : "border-slate-300"
                }`}
              />
              <p
                id={errorId}
                className="field-error mt-1.5 items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
              >
                <span role="img" aria-label="Error">
                  ⚠
                </span>
                <span>Enter a valid YouTube link (e.g. youtube.com/watch?v=...) or 11-character ID.</span>
              </p>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoading ? (
                <>
                  <span
                    className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"
                    aria-hidden="true"
                  />
                  <span>Indexing...</span>
                </>
              ) : (
                <span>Load Video</span>
              )}
            </button>
          </div>
        </div>

        {serverError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            {serverError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Try an example:
          </span>
          {SAMPLE_VIDEOS.map((sample) => (
            <button
              key={sample.url}
              type="button"
              disabled={isLoading}
              onClick={() => handleSampleClick(sample.url)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-red-500/50 dark:hover:bg-red-950/30 dark:hover:text-red-300"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </form>
    </section>
  );
}

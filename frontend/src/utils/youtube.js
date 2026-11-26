export function formatDuration(totalSeconds) {
  const secs = Math.max(0, Math.round(totalSeconds || 0));
  const hours = Math.floor(secs / 3600);
  const minutes = Math.floor((secs % 3600) / 60);
  const remSeconds = secs % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(remSeconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(remSeconds).padStart(2, "0")}`;
}

export function parseTimestampToSeconds(label) {
  const parts = String(label || "")
    .trim()
    .split(":")
    .map((n) => Number.parseInt(n, 10));
  if (parts.some(Number.isNaN)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

export const YOUTUBE_URL_PATTERN =
  "^(?:https?:\\/\\/)?(?:(?:www\\.|m\\.|music\\.)?youtube\\.com\\/(?:watch\\?.*v=[0-9A-Za-z_-]{11}.*|(?:shorts|embed|live|v)\\/[0-9A-Za-z_-]{11}.*)|(?:www\\.)?youtube-nocookie\\.com\\/embed\\/[0-9A-Za-z_-]{11}.*|youtu\\.be\\/[0-9A-Za-z_-]{11}.*)|[0-9A-Za-z_-]{11}$";

export const SAMPLE_VIDEOS = [
  {
    label: "3Blue1Brown — Attention in Transformers",
    url: "https://www.youtube.com/watch?v=eMlx5fFNoYc",
  },
  {
    label: "Andrej Karpathy — Intro to LLMs",
    url: "https://www.youtube.com/watch?v=zjkBMFhNj_g",
  },
];

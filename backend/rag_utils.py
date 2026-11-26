"""RAG utilities for extracting YouTube transcripts, indexing embeddings, and answering questions."""

from importlib import import_module
import re
from typing import Any
from urllib.parse import parse_qs, urlparse

import numpy as np
import requests

faiss = import_module("faiss")
OpenAI = import_module("openai").OpenAI

if __package__:
    from .config import (
        CHUNK_OVERLAP,
        CHUNK_WORDS,
        EMBEDDING_MODEL,
        LLM_MODEL,
        OPENAI_API_KEY,
        TOP_K,
    )
else:
    from config import (
        CHUNK_OVERLAP,
        CHUNK_WORDS,
        EMBEDDING_MODEL,
        LLM_MODEL,
        OPENAI_API_KEY,
        TOP_K,
    )

VIDEO_ID_RE = re.compile(r"^[0-9A-Za-z_-]{11}$")
YOUTUBE_HOSTS = {
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtube-nocookie.com",
    "www.youtube-nocookie.com",
}


class MissingAPIKeyError(RuntimeError):
    """Raised when no OpenAI API key is configured or provided."""


class InvalidVideoURLError(ValueError):
    """Raised when a YouTube URL or video ID cannot be parsed."""


class TranscriptUnavailableError(RuntimeError):
    """Raised when a video transcript cannot be fetched."""


class OpenAIRequestError(RuntimeError):
    """Raised when an OpenAI API request fails."""


def get_openai_client(api_key: str | None = None) -> Any:
    """Return an OpenAI client using the provided key or configured environment key."""
    resolved_key = (api_key or "").strip() or OPENAI_API_KEY
    if not resolved_key:
        raise MissingAPIKeyError(
            "OpenAI API key is missing. Set OPENAI_API_KEY in backend/.env or provide your API key in Settings."
        )
    return OpenAI(api_key=resolved_key)


def extract_video_id(url: str) -> str | None:
    """Extract an 11-character YouTube video ID from URLs or raw IDs."""
    if not url or not isinstance(url, str):
        return None

    candidate = url.strip()
    if VIDEO_ID_RE.match(candidate):
        return candidate

    if "://" not in candidate and ("youtube." in candidate or "youtu.be" in candidate):
        candidate = f"https://{candidate}"

    parsed = urlparse(candidate)
    host = (parsed.hostname or "").lower()
    path_parts = [part for part in parsed.path.split("/") if part]

    if host == "youtu.be" and path_parts:
        vid = path_parts[0]
        return vid if VIDEO_ID_RE.match(vid) else None

    if host in YOUTUBE_HOSTS:
        query_v = parse_qs(parsed.query).get("v", [])
        if query_v and VIDEO_ID_RE.match(query_v[0]):
            return query_v[0]

        if len(path_parts) >= 2 and path_parts[0] in {"shorts", "embed", "live", "v"}:
            vid = path_parts[1]
            return vid if VIDEO_ID_RE.match(vid) else None

    return None


def format_timestamp(seconds: float) -> str:
    """Format seconds into MM:SS or H:MM:SS."""
    total_seconds = max(0, int(seconds))
    hours, rem = divmod(total_seconds, 3600)
    minutes, secs = divmod(rem, 60)
    if hours > 0:
        return f"{hours}:{minutes:02d}:{secs:02d}"
    return f"{minutes:02d}:{secs:02d}"


def get_video_metadata(video_id: str) -> dict[str, Any]:
    """Fetch public video title and channel via YouTube oEmbed with graceful fallback."""
    watch_url = f"https://www.youtube.com/watch?v={video_id}"
    fallback = {
        "video_id": video_id,
        "title": f"YouTube Video ({video_id})",
        "author": None,
        "thumbnail_url": f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
        "embed_url": f"https://www.youtube.com/embed/{video_id}",
        "watch_url": watch_url,
    }

    try:
        resp = requests.get(
            "https://www.youtube.com/oembed",
            params={"url": watch_url, "format": "json"},
            timeout=4,
        )
        if resp.ok:
            data = resp.json()
            fallback["title"] = data.get("title") or fallback["title"]
            fallback["author"] = data.get("author_name") or None
            if data.get("thumbnail_url"):
                fallback["thumbnail_url"] = data["thumbnail_url"]
    except Exception:
        pass

    return fallback


def fetch_transcript(video_id: str) -> dict[str, Any]:
    """Fetch transcript segments and metadata for a YouTube video."""
    try:
        YouTubeTranscriptApi = import_module("youtube_transcript_api").YouTubeTranscriptApi
        ytt_api = YouTubeTranscriptApi()

        fetched = None
        try:
            fetched = ytt_api.fetch(video_id, languages=["en", "en-US", "en-GB"])
        except Exception:
            transcript_list = ytt_api.list(video_id)
            transcript_obj = None
            for candidate in transcript_list:
                if not getattr(candidate, "is_generated", False):
                    transcript_obj = candidate
                    break
            if transcript_obj is None:
                transcript_obj = next(iter(transcript_list), None)
            if transcript_obj is None:
                raise TranscriptUnavailableError("No transcript found for this video.")
            fetched = transcript_obj.fetch()

        segments: list[dict[str, Any]] = []
        for item in fetched:
            raw_text = getattr(item, "text", "") if not isinstance(item, dict) else item.get("text", "")
            clean_text = re.sub(r"\s+", " ", raw_text).strip()
            if not clean_text:
                continue
            start = float(getattr(item, "start", 0.0) if not isinstance(item, dict) else item.get("start", 0.0))
            duration = float(getattr(item, "duration", 0.0) if not isinstance(item, dict) else item.get("duration", 0.0))
            segments.append(
                {
                    "text": clean_text,
                    "start": round(start, 2),
                    "duration": round(duration, 2),
                    "timestamp": format_timestamp(start),
                }
            )

        if not segments:
            raise TranscriptUnavailableError("Transcript was empty for this video.")

        full_text = " ".join(seg["text"] for seg in segments)
        last_seg = segments[-1]
        duration_seconds = round(last_seg["start"] + last_seg["duration"], 2)

        return {
            "segments": segments,
            "text": full_text,
            "language": getattr(fetched, "language", "Unknown"),
            "language_code": getattr(fetched, "language_code", "unknown"),
            "is_generated": bool(getattr(fetched, "is_generated", False)),
            "duration_seconds": duration_seconds,
        }
    except TranscriptUnavailableError:
        raise
    except Exception as exc:
        message = str(exc)
        lowered = message.lower()
        if "disabled" in lowered:
            raise TranscriptUnavailableError("Subtitles/transcripts are disabled for this video.") from exc
        if "unavailable" in lowered or "not found" in lowered:
            raise TranscriptUnavailableError("Video is unavailable or has no accessible transcript.") from exc
        raise TranscriptUnavailableError(f"Transcript not available for this video ({message}).") from exc


def get_transcript(video_id: str) -> str | None:
    """Backward-compatible helper returning the plain transcript string or None."""
    try:
        return fetch_transcript(video_id)["text"]
    except Exception:
        return None


def split_text(text: str, chunk_size: int = CHUNK_WORDS, overlap: int = CHUNK_OVERLAP) -> list[str]:
    """Split plain text into overlapping word chunks."""
    words = text.split()
    if not words:
        return []
    step = max(1, chunk_size - overlap)
    chunks: list[str] = []
    for i in range(0, len(words), step):
        piece = " ".join(words[i : i + chunk_size])
        if piece:
            chunks.append(piece)
        if i + chunk_size >= len(words):
            break
    return chunks


def chunk_transcript(
    segments: list[dict[str, Any]],
    chunk_words: int = CHUNK_WORDS,
    overlap_words: int = CHUNK_OVERLAP,
) -> list[dict[str, Any]]:
    """Group timestamped transcript segments into overlapping word-bounded chunks."""
    word_entries: list[tuple[str, float, float]] = []
    for seg in segments:
        start = float(seg.get("start", 0.0))
        end = start + float(seg.get("duration", 0.0))
        for word in str(seg.get("text", "")).split():
            word_entries.append((word, start, end))

    if not word_entries:
        return []

    step = max(1, chunk_words - overlap_words)
    chunks: list[dict[str, Any]] = []

    for start_idx in range(0, len(word_entries), step):
        window = word_entries[start_idx : start_idx + chunk_words]
        if not window:
            break
        start_time = window[0][1]
        end_time = window[-1][2]
        chunks.append(
            {
                "chunk_index": len(chunks),
                "text": " ".join(entry[0] for entry in window),
                "start_time": round(start_time, 2),
                "end_time": round(end_time, 2),
                "timestamp": format_timestamp(start_time),
            }
        )
        if start_idx + chunk_words >= len(word_entries):
            break

    return chunks


def create_embeddings(
    text_list: list[str],
    api_key: str | None = None,
    batch_size: int = 100,
) -> np.ndarray:
    """Create float32 embeddings for a list of strings using OpenAI embeddings."""
    if not text_list:
        return np.empty((0, 0), dtype="float32")

    client = get_openai_client(api_key)
    vectors: list[list[float]] = []

    try:
        for i in range(0, len(text_list), batch_size):
            batch = text_list[i : i + batch_size]
            response = client.embeddings.create(model=EMBEDDING_MODEL, input=batch)
            vectors.extend(item.embedding for item in response.data)
    except MissingAPIKeyError:
        raise
    except Exception as exc:
        raise OpenAIRequestError(f"Failed to generate embeddings: {exc}") from exc

    return np.array(vectors, dtype="float32")


def build_faiss_index(embeddings: np.ndarray) -> Any:
    """Build a cosine-similarity FAISS index from embedding vectors."""
    if embeddings.size == 0:
        raise ValueError("Cannot build FAISS index from empty embeddings.")

    normalized = np.array(embeddings, dtype="float32", copy=True)
    faiss.normalize_L2(normalized)
    index = faiss.IndexFlatIP(normalized.shape[1])
    index.add(normalized)
    return index


def retrieve_chunks(index: Any, query_embedding: np.ndarray, k: int = TOP_K) -> list[tuple[int, float]]:
    """Return top-k (chunk_index, similarity_score) pairs from the FAISS index."""
    if index is None or index.ntotal == 0:
        return []

    effective_k = min(max(1, k), int(index.ntotal))
    query = np.array([query_embedding], dtype="float32", copy=True)
    faiss.normalize_L2(query)
    scores, indices = index.search(query, effective_k)

    results: list[tuple[int, float]] = []
    for idx, score in zip(indices[0], scores[0]):
        int_idx = int(idx)
        if int_idx >= 0:
            results.append((int_idx, round(float(score), 4)))
    return results


def ask_llm(
    context: str,
    question: str,
    history: list[dict[str, str]] | None = None,
    video_title: str | None = None,
    api_key: str | None = None,
) -> str:
    """Answer a user question grounded in retrieved transcript context."""
    if not context or not context.strip():
        return "I couldn't find any relevant information for that question in the video transcript."

    client = get_openai_client(api_key)
    trimmed_context = context[:8000]
    title_line = f'Video Title: "{video_title}"\n' if video_title else ""

    messages: list[dict[str, str]] = [
        {
            "role": "system",
            "content": (
                "You are a helpful AI assistant that answers questions about a YouTube video using only "
                "the provided transcript excerpts. Transcripts may be in any language—always reply clearly "
                "in English unless the user explicitly asks for another language. Cite timestamps like "
                "[MM:SS] when relevant. If the transcript context does not contain the answer, say so "
                "honestly instead of guessing."
            ),
        }
    ]

    if history:
        for turn in history[-6:]:
            role = turn.get("role")
            content = (turn.get("content") or "").strip()
            if role in {"user", "assistant"} and content:
                messages.append({"role": role, "content": content})

    user_prompt = (
        f"{title_line}"
        f"Transcript Context (with timestamps):\n{trimmed_context}\n\n"
        f"Question: {question.strip()}\n\n"
        "Answer:"
    )
    messages.append({"role": "user", "content": user_prompt})

    try:
        response = client.chat.completions.create(
            model=LLM_MODEL,
            messages=messages,
            temperature=0.2,
        )
        return response.choices[0].message.content or ""
    except MissingAPIKeyError:
        raise
    except Exception as exc:
        raise OpenAIRequestError(f"Failed to generate answer: {exc}") from exc

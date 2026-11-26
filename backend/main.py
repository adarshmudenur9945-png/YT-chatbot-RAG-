"""FastAPI backend for YouTube Chatbot RAG."""

from collections import OrderedDict
from dataclasses import dataclass
from typing import Annotated, Any, Literal

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

if __package__:
    from .config import EMBEDDING_MODEL, LLM_MODEL, MAX_CACHED_VIDEOS, OPENAI_API_KEY, TOP_K
    from .rag_utils import (
        MissingAPIKeyError,
        OpenAIRequestError,
        TranscriptUnavailableError,
        ask_llm,
        build_faiss_index,
        chunk_transcript,
        create_embeddings,
        extract_video_id,
        fetch_transcript,
        get_video_metadata,
        retrieve_chunks,
    )
else:
    from config import EMBEDDING_MODEL, LLM_MODEL, MAX_CACHED_VIDEOS, OPENAI_API_KEY, TOP_K
    from rag_utils import (
        MissingAPIKeyError,
        OpenAIRequestError,
        TranscriptUnavailableError,
        ask_llm,
        build_faiss_index,
        chunk_transcript,
        create_embeddings,
        extract_video_id,
        fetch_transcript,
        get_video_metadata,
        retrieve_chunks,
    )


@dataclass
class ProcessedVideo:
    video_id: str
    metadata: dict[str, Any]
    language: str
    language_code: str
    is_generated: bool
    duration_seconds: float
    word_count: int
    segments: list[dict[str, Any]]
    chunks: list[dict[str, Any]]
    index: Any


class ProcessVideoRequest(BaseModel):
    url: str = Field(..., min_length=1, description="YouTube video URL or 11-character video ID")
    api_key: str | None = Field(default=None, description="Optional OpenAI API key override")


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1)


class AskRequest(BaseModel):
    question: str = Field(..., min_length=1, description="Question about the processed video")
    video_id: str | None = Field(default=None, description="Target video ID (defaults to active video)")
    history: list[ChatTurn] = Field(default_factory=list)
    top_k: int = Field(default=TOP_K, ge=1, le=10)
    api_key: str | None = Field(default=None, description="Optional OpenAI API key override")


app = FastAPI(
    title="YouTube Chatbot RAG API",
    description="Extract YouTube transcripts, index embeddings with FAISS, and ask grounded questions.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

VIDEO_STORE: OrderedDict[str, ProcessedVideo] = OrderedDict()
ACTIVE_VIDEO_ID: str | None = None


def _resolve_api_key(body_key: str | None, header_key: str | None) -> str | None:
    return (body_key or "").strip() or (header_key or "").strip() or None


def _serialize_video_summary(video: ProcessedVideo) -> dict[str, Any]:
    return {
        **video.metadata,
        "language": video.language,
        "language_code": video.language_code,
        "is_generated": video.is_generated,
        "duration_seconds": video.duration_seconds,
        "word_count": video.word_count,
        "chunk_count": len(video.chunks),
        "segment_count": len(video.segments),
    }


@app.get("/")
def root():
    return {
        "message": "YouTube Chatbot API is running",
        "docs": "/docs",
        "endpoints": ["/health", "/videos", "/process_video", "/ask", "/videos/{video_id}/transcript"],
    }


@app.get("/health")
def health():
    return {
        "status": "ok",
        "api_key_configured": bool(OPENAI_API_KEY),
        "llm_model": LLM_MODEL,
        "embedding_model": EMBEDDING_MODEL,
        "cached_videos": len(VIDEO_STORE),
        "active_video_id": ACTIVE_VIDEO_ID,
    }


@app.get("/videos")
def list_videos():
    return {
        "active_video_id": ACTIVE_VIDEO_ID,
        "videos": [_serialize_video_summary(video) for video in reversed(VIDEO_STORE.values())],
    }


@app.post("/process_video")
def process_video(
    payload: ProcessVideoRequest | None = None,
    url: Annotated[str | None, Query(description="Optional YouTube URL query parameter")] = None,
    x_openai_api_key: Annotated[str | None, Header(alias="X-OpenAI-API-Key")] = None,
):
    global ACTIVE_VIDEO_ID

    raw_url = (payload.url if payload else None) or url
    if not raw_url or not raw_url.strip():
        raise HTTPException(status_code=400, detail="Please provide a YouTube video URL.")

    video_id = extract_video_id(raw_url)
    if not video_id:
        raise HTTPException(
            status_code=400,
            detail="Invalid YouTube URL. Paste a valid youtube.com, youtu.be, or Shorts link.",
        )

    if video_id in VIDEO_STORE:
        VIDEO_STORE.move_to_end(video_id)
        ACTIVE_VIDEO_ID = video_id
        cached = VIDEO_STORE[video_id]
        return {
            "message": "Video loaded from session cache.",
            "cached": True,
            **_serialize_video_summary(cached),
        }

    api_key = _resolve_api_key(payload.api_key if payload else None, x_openai_api_key)

    try:
        transcript_data = fetch_transcript(video_id)
        chunks = chunk_transcript(transcript_data["segments"])
        if not chunks:
            raise TranscriptUnavailableError("Transcript produced no indexable text chunks.")

        chunk_texts = [chunk["text"] for chunk in chunks]
        embeddings = create_embeddings(chunk_texts, api_key=api_key)
        index = build_faiss_index(embeddings)
        metadata = get_video_metadata(video_id)
    except MissingAPIKeyError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except TranscriptUnavailableError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except OpenAIRequestError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Unexpected error processing video: {exc}") from exc

    word_count = len(transcript_data["text"].split())
    processed = ProcessedVideo(
        video_id=video_id,
        metadata=metadata,
        language=transcript_data["language"],
        language_code=transcript_data["language_code"],
        is_generated=transcript_data["is_generated"],
        duration_seconds=transcript_data["duration_seconds"],
        word_count=word_count,
        segments=transcript_data["segments"],
        chunks=chunks,
        index=index,
    )

    VIDEO_STORE[video_id] = processed
    while len(VIDEO_STORE) > MAX_CACHED_VIDEOS:
        VIDEO_STORE.popitem(last=False)
    ACTIVE_VIDEO_ID = video_id

    return {
        "message": "Video processed successfully.",
        "cached": False,
        **_serialize_video_summary(processed),
    }


@app.post("/ask")
def ask(
    payload: AskRequest | None = None,
    question: Annotated[str | None, Query(description="Optional question query parameter")] = None,
    video_id: Annotated[str | None, Query(description="Optional video ID query parameter")] = None,
    x_openai_api_key: Annotated[str | None, Header(alias="X-OpenAI-API-Key")] = None,
):
    raw_question = (payload.question if payload else None) or question
    if not raw_question or not raw_question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    target_video_id = (payload.video_id if payload else None) or video_id or ACTIVE_VIDEO_ID
    if not target_video_id or target_video_id not in VIDEO_STORE:
        raise HTTPException(status_code=404, detail="Please process a YouTube video first.")

    video = VIDEO_STORE[target_video_id]
    top_k = payload.top_k if payload else TOP_K
    api_key = _resolve_api_key(payload.api_key if payload else None, x_openai_api_key)
    history = [turn.model_dump() for turn in payload.history] if payload else []

    try:
        query_embedding = create_embeddings([raw_question.strip()], api_key=api_key)[0]
        matches = retrieve_chunks(video.index, query_embedding, k=top_k)

        if not matches:
            return {
                "answer": "No relevant content found in the video transcript.",
                "video_id": target_video_id,
                "sources": [],
            }

        sources: list[dict[str, Any]] = []
        context_blocks: list[str] = []
        for idx, score in matches:
            if 0 <= idx < len(video.chunks):
                chunk = video.chunks[idx]
                sources.append({**chunk, "score": score})
                context_blocks.append(f"[{chunk['timestamp']}] {chunk['text']}")

        context = "\n\n".join(context_blocks)
        answer = ask_llm(
            context=context,
            question=raw_question,
            history=history,
            video_title=video.metadata.get("title"),
            api_key=api_key,
        )

        return {
            "answer": answer,
            "video_id": target_video_id,
            "sources": sources,
        }
    except MissingAPIKeyError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    except OpenAIRequestError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to answer question: {exc}") from exc


@app.get("/videos/{video_id}/transcript")
def get_video_transcript(video_id: str):
    if video_id not in VIDEO_STORE:
        raise HTTPException(status_code=404, detail="Video not found in current session.")

    video = VIDEO_STORE[video_id]
    return {
        **_serialize_video_summary(video),
        "segments": video.segments,
    }


@app.delete("/videos/{video_id}")
def delete_video(video_id: str):
    global ACTIVE_VIDEO_ID

    if video_id not in VIDEO_STORE:
        raise HTTPException(status_code=404, detail="Video not found in current session.")

    VIDEO_STORE.pop(video_id)
    if ACTIVE_VIDEO_ID == video_id:
        ACTIVE_VIDEO_ID = next(reversed(VIDEO_STORE), None)

    return {"message": "Video removed from session.", "active_video_id": ACTIVE_VIDEO_ID}

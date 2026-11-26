"""Configuration variables for the YouTube Chatbot RAG backend."""

import os
from importlib import import_module
from pathlib import Path

try:
    load_dotenv = import_module("dotenv").load_dotenv
except ModuleNotFoundError:
    def load_dotenv(dotenv_path=None):
        env_file = Path(dotenv_path) if dotenv_path else Path(__file__).with_name(".env")
        if not env_file.is_file():
            return

        for line in env_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            value = value.strip().strip("\"'")
            os.environ.setdefault(key.strip(), value)


# Load environment variables from backend/.env if present
load_dotenv(dotenv_path=Path(__file__).with_name(".env"))

# OpenAI configuration
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip() or None
EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "text-embedding-3-small").strip()
LLM_MODEL = os.getenv("LLM_MODEL", "gpt-4o-mini").strip()

# RAG chunking & retrieval parameters
CHUNK_WORDS = int(os.getenv("CHUNK_WORDS", "180"))
CHUNK_OVERLAP = int(os.getenv("CHUNK_OVERLAP", "35"))
TOP_K = int(os.getenv("TOP_K", "4"))
MAX_CACHED_VIDEOS = int(os.getenv("MAX_CACHED_VIDEOS", "20"))

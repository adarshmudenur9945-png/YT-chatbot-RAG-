"""Unit and API handler tests for the YouTube Chatbot RAG backend."""

import unittest
from unittest.mock import patch

from fastapi import HTTPException
import numpy as np
from pydantic import ValidationError

from backend import main as backend_main
from backend import rag_utils


class ExtractVideoIdTests(unittest.TestCase):
    def test_extracts_standard_and_variant_urls(self):
        expected = "dQw4w9WgXcQ"
        cases = [
            f"https://www.youtube.com/watch?v={expected}",
            f"https://www.youtube.com/watch?feature=share&v={expected}&t=42s",
            f"https://youtu.be/{expected}?si=abc123",
            f"https://www.youtube.com/shorts/{expected}",
            f"https://www.youtube.com/embed/{expected}",
            f"https://www.youtube.com/live/{expected}?feature=share",
            f"https://m.youtube.com/watch?v={expected}",
            f"youtube.com/watch?v={expected}",
            expected,
        ]
        for url in cases:
            with self.subTest(url=url):
                self.assertEqual(rag_utils.extract_video_id(url), expected)

    def test_rejects_invalid_urls(self):
        invalid = [
            "",
            "   ",
            "https://example.com/watch?v=dQw4w9WgXcQ",
            "https://www.youtube.com/channel/UC1234567890",
            "https://www.youtube.com/watch?v=short",
            "not a url",
        ]
        for url in invalid:
            with self.subTest(url=url):
                self.assertIsNone(rag_utils.extract_video_id(url))


class ChunkingAndFaissTests(unittest.TestCase):
    def test_format_timestamp(self):
        self.assertEqual(rag_utils.format_timestamp(0), "00:00")
        self.assertEqual(rag_utils.format_timestamp(65.9), "01:05")
        self.assertEqual(rag_utils.format_timestamp(3661), "1:01:01")

    def test_chunk_transcript_preserves_timestamps_and_overlap(self):
        segments = [
            {"text": " ".join(f"w{i}" for i in range(10)), "start": 0.0, "duration": 5.0},
            {"text": " ".join(f"w{i}" for i in range(10, 20)), "start": 5.0, "duration": 5.0},
        ]
        chunks = rag_utils.chunk_transcript(segments, chunk_words=12, overlap_words=4)
        self.assertEqual(len(chunks), 2)
        self.assertEqual(chunks[0]["timestamp"], "00:00")
        self.assertEqual(chunks[0]["chunk_index"], 0)
        self.assertIn("w8 w9 w10 w11", chunks[0]["text"])
        self.assertTrue(chunks[1]["text"].startswith("w8 w9 w10 w11"))
        self.assertEqual(chunks[1]["start_time"], 0.0)

    def test_retrieve_chunks_handles_fewer_chunks_than_k(self):
        embeddings = np.array(
            [
                [1.0, 0.0, 0.0, 0.0],
                [0.0, 1.0, 0.0, 0.0],
            ],
            dtype="float32",
        )
        index = rag_utils.build_faiss_index(embeddings)
        results = rag_utils.retrieve_chunks(index, np.array([1.0, 0.1, 0.0, 0.0], dtype="float32"), k=5)
        self.assertEqual(len(results), 2)
        self.assertEqual(results[0][0], 0)
        self.assertGreater(results[0][1], results[1][1])

    def test_missing_api_key_raises_clear_error(self):
        with patch.object(rag_utils, "OPENAI_API_KEY", None):
            with self.assertRaises(rag_utils.MissingAPIKeyError):
                rag_utils.get_openai_client(None)


class ApiEndpointTests(unittest.TestCase):
    def setUp(self):
        backend_main.VIDEO_STORE.clear()
        backend_main.ACTIVE_VIDEO_ID = None

    def test_health_and_root_endpoints(self):
        root_data = backend_main.root()
        self.assertIn("/process_video", root_data["endpoints"])
        health_data = backend_main.health()
        self.assertEqual(health_data["status"], "ok")
        self.assertIn("api_key_configured", health_data)

    def test_process_video_invalid_url_raises_400(self):
        req = backend_main.ProcessVideoRequest(url="https://example.com/not-youtube")
        with self.assertRaises(HTTPException) as ctx:
            backend_main.process_video(payload=req)
        self.assertEqual(ctx.exception.status_code, 400)

    def test_ask_before_processing_raises_404(self):
        req = backend_main.AskRequest(question="What is this video about?")
        with self.assertRaises(HTTPException) as ctx:
            backend_main.ask(payload=req)
        self.assertEqual(ctx.exception.status_code, 404)

    def test_request_validation(self):
        with self.assertRaises(ValidationError):
            backend_main.ProcessVideoRequest(url="")
        with self.assertRaises(ValidationError):
            backend_main.AskRequest(question="hi", top_k=50)

    def test_process_video_missing_key_raises_401(self):
        fake_transcript = {
            "segments": [
                {"text": "Hello world", "start": 0.0, "duration": 2.0, "timestamp": "00:00"}
            ],
            "text": "Hello world",
            "language": "English",
            "language_code": "en",
            "is_generated": False,
            "duration_seconds": 2.0,
        }
        with (
            patch("backend.main.fetch_transcript", return_value=fake_transcript),
            patch.object(rag_utils, "OPENAI_API_KEY", None),
        ):
            req = backend_main.ProcessVideoRequest(url="https://www.youtube.com/watch?v=dQw4w9WgXcQ")
            with self.assertRaises(HTTPException) as ctx:
                backend_main.process_video(payload=req, x_openai_api_key=None)
            self.assertEqual(ctx.exception.status_code, 401)

    def test_process_and_ask_flow_with_mocks(self):
        fake_transcript = {
            "segments": [
                {
                    "text": "Welcome to our tutorial on retrieval augmented generation.",
                    "start": 0.0,
                    "duration": 4.0,
                    "timestamp": "00:00",
                },
                {
                    "text": "FAISS indexes dense vectors for fast similarity search.",
                    "start": 65.0,
                    "duration": 5.0,
                    "timestamp": "01:05",
                },
            ],
            "text": "Welcome to our tutorial on retrieval augmented generation. FAISS indexes dense vectors for fast similarity search.",
            "language": "English",
            "language_code": "en",
            "is_generated": False,
            "duration_seconds": 70.0,
        }
        fake_metadata = {
            "video_id": "dQw4w9WgXcQ",
            "title": "RAG Tutorial",
            "author": "AI Channel",
            "thumbnail_url": "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
            "embed_url": "https://www.youtube.com/embed/dQw4w9WgXcQ",
            "watch_url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        }

        def fake_embeddings(texts, api_key=None):
            return np.array([[0.9, 0.1, 0.0, 0.0] for _ in texts], dtype="float32")

        with (
            patch("backend.main.fetch_transcript", return_value=fake_transcript),
            patch("backend.main.get_video_metadata", return_value=fake_metadata),
            patch("backend.main.create_embeddings", side_effect=fake_embeddings),
            patch("backend.main.ask_llm", return_value="FAISS indexes dense vectors for fast search [00:00]."),
        ):
            proc_data = backend_main.process_video(
                payload=backend_main.ProcessVideoRequest(
                    url="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
                )
            )
            self.assertEqual(proc_data["video_id"], "dQw4w9WgXcQ")
            self.assertEqual(proc_data["title"], "RAG Tutorial")
            self.assertFalse(proc_data["cached"])

            # Second request uses session cache
            cached_data = backend_main.process_video(
                payload=backend_main.ProcessVideoRequest(url="https://youtu.be/dQw4w9WgXcQ")
            )
            self.assertTrue(cached_data["cached"])

            # List videos & transcript endpoint
            listed = backend_main.list_videos()
            self.assertEqual(len(listed["videos"]), 1)
            transcript_data = backend_main.get_video_transcript("dQw4w9WgXcQ")
            self.assertEqual(len(transcript_data["segments"]), 2)

            # Ask endpoint
            ask_data = backend_main.ask(
                payload=backend_main.AskRequest(
                    question="How does FAISS help?",
                    video_id="dQw4w9WgXcQ",
                    history=[backend_main.ChatTurn(role="user", content="Hi")],
                )
            )
            self.assertIn("FAISS", ask_data["answer"])
            self.assertEqual(len(ask_data["sources"]), 1)
            self.assertEqual(ask_data["sources"][0]["timestamp"], "00:00")

            # Delete cached video
            del_data = backend_main.delete_video("dQw4w9WgXcQ")
            self.assertIsNone(del_data["active_video_id"])


if __name__ == "__main__":
    unittest.main()

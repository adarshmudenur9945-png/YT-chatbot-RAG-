# YouTube Chatbot RAG

Ask grounded questions about any YouTube video using transcript extraction, FAISS vector similarity search, and OpenAI embeddings & chat completion.

## Features

- **Any YouTube URL format**: Supports standard `youtube.com/watch?v=...`, `youtu.be/...`, Shorts, Live, Embed links, and raw 11-character video IDs.
- **Timestamped RAG citations**: Transcript segments are chunked with overlap and timestamp metadata (`[MM:SS]`). Click any timestamp in an answer, source excerpt, or the searchable transcript tab to jump the embedded player directly to that moment.
- **Multi-turn conversation**: Maintains conversation history per loaded video for follow-up questions.
- **Session video cache**: Switch between multiple processed videos in the current session without re-embedding.
- **Flexible API key setup**: Configure `OPENAI_API_KEY` in `backend/.env` or enter a session-only key in the web UI Settings dialog.

## Tech Stack

- **Backend**: Python 3.12, FastAPI, FAISS (`faiss-cpu`), `youtube-transcript-api`, OpenAI Python SDK
- **Frontend**: React 19, Vite, Tailwind CSS, Axios

## Project Structure

```text
YT-CHATBOT-RAG/
├── main.py                  # Root ASGI entrypoint (re-exports backend.main:app)
├── backend/
│   ├── config.py            # Environment & model configuration
│   ├── main.py              # FastAPI routes & session video store
│   ├── rag_utils.py         # URL parsing, transcript fetching, chunking, FAISS, LLM
│   ├── requirements.txt
│   ├── .env.example
│   └── tests/test_api.py    # Unit and API tests
└── frontend/
    ├── index.html
    ├── vite.config.js       # Dev proxy (/api -> http://127.0.0.1:8000)
    └── src/
        ├── App.jsx
        ├── api.js
        ├── index.css
        ├── utils/youtube.js
        └── components/
            ├── VideoLoaderForm.jsx
            ├── VideoSidebar.jsx
            ├── ChatPanel.jsx
            └── SettingsModal.jsx
```

## Quick Start

### 1. Backend Setup

```powershell
cd backend
.\venv\Scripts\activate
pip install -r requirements.txt
```

Copy `backend/.env.example` to `backend/.env` and add your OpenAI API key:

```env
OPENAI_API_KEY=sk-...
```

Start the FastAPI server from the repository root:

```powershell
.\backend\venv\Scripts\python.exe -m uvicorn backend.main:app --reload --port 8000
```

Interactive API docs will be available at `http://127.0.0.1:8000/docs`.

### 2. Frontend Setup

```powershell
cd frontend
npm install
npm run dev
```

Open the Vite dev URL (typically `http://localhost:5173`).

## Running Tests & Checks

Backend unit & API tests:

```powershell
.\backend\venv\Scripts\python.exe -m unittest discover -s backend/tests -v
```

Frontend lint & production build:

```powershell
cd frontend
npm run lint
npm run build
```

# 🧠 Backend

Python FastAPI server that runs the teaching pipeline. The desktop app talks to it over one WebSocket (see [protocol](../protocol)).

## Run

```bash
uv sync                    # or: pip install -e ".[dev]"
uv run beside-you-backend  # serves on http://127.0.0.1:8765
uv run pytest
```

## Run with Docker

From the repo root: `docker compose up --build` starts this backend with Ollama. See [Develop with Docker](../README.md#-develop-with-docker).

## Layout

```
src/beside_you/
├── main.py        # FastAPI app, /health and /ws
├── config.py      # Settings (env vars prefixed BESIDE_YOU_)
├── vision/        # 👁️ screenshot + question → grounded observations
├── reasoning/     # 💡 plans the explanation: speech, callouts, notes
├── voice/         # 🗣️ faster-whisper STT, Piper TTS (subprocess)
├── notebook/      # 📓 running notes, Markdown export
├── sessions/      # 🗂️ conversation context, SQLite
└── providers/     # 🔌 Ollama / Claude / OpenAI / Gemini adapters
```

Each module has its own README. Modules depend on `providers` interfaces, never on a concrete provider.

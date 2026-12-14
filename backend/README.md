# 🧠 Backend

Python FastAPI server that turns a screenshot and a question into an answer. The desktop app starts it and talks to it over one WebSocket (see [protocol](../protocol)).

## Run

```bash
python -m venv .venv
.venv/Scripts/pip install -e ".[dev]"   # macOS/Linux: .venv/bin/pip
.venv/Scripts/beside-you-backend        # serves on ws://127.0.0.1:8765/ws
.venv/Scripts/python -m pytest
```

Ask it something from a terminal, without the desktop app:

```bash
.venv/Scripts/python scripts/ask.py screenshot.png "What does this button do?"
```

## Run with Docker

From the repo root: `docker compose up --build` starts this backend with Ollama.

## Layout

```
src/beside_you/
├── main.py        # FastAPI app: /health and /ws
├── config.py      # Settings (env vars prefixed BESIDE_YOU_)
├── evaluation.py  # Scoring used by evals/grounding
├── reasoning/     # 💡 the answer format and the prompt
├── vision/        # 👁️ prepares the screenshot, marks the user's circle
├── voice/         # 🗣️ faster-whisper STT, Piper TTS (separate process)
└── providers/     # 🔌 Ollama / Claude / OpenAI / Gemini adapters
evals/grounding/   # how well a model picks the mode and points at the right thing
scripts/ask.py     # ask the running backend from a terminal
```

Nothing is written to disk: screenshots stay in memory for the length of an answer.

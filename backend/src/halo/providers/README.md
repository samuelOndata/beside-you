# 🔌 Providers

Adapters that hide *which* model is doing the work. Everything else in the backend depends only on the interfaces in [`base.py`](base.py).

| Interface | Default (local, free) | Optional (bring your own key) |
|---|---|---|
| `VisionProvider` | Ollama + Qwen3-VL 4B | Claude, OpenAI, Gemini |
| `SpeechToText` | faster-whisper | — |
| `TextToSpeech` | Piper (subprocess) | — |

API keys are read from the OS keychain by the desktop app and passed in at runtime. Never write them to disk.

To add a provider: implement the interface in a new file, register it in `__init__.py`, add a test.

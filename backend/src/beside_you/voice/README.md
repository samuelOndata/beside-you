# 🗣️ Voice

- **Speech-to-text:** faster-whisper, for push-to-talk questions.
- **Text-to-speech:** Piper, run as a **separate process** (Piper is GPL; keeping it out of process keeps Beside You Apache-2.0).
- Speech is synthesised sentence by sentence so the user hears the answer while it is still being written.

Install the extra: `uv sync --extra voice`. Piper and its voice files are downloaded separately.

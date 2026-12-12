# Architecture

## Principles

1. **Advisory only.** No component may click, type or drive another application.
2. **Local first.** Default providers run on the user's machine. Cloud providers are opt-in.
3. **Swappable parts.** Every model sits behind a provider interface.
4. **Streaming everywhere.** Text, audio and callouts stream to the UI as they're produced.

## Processes

| Process | Tech | Responsibility |
|---|---|---|
| Desktop app | Tauri 2 (Rust) + React/TypeScript | Global hotkey, region capture, overlay, notes panel, audio playback, keychain access |
| Backend | Python 3.11+, FastAPI | WebSocket gateway, teaching pipeline, SQLite storage |
| Ollama | external | Local vision-language model (default: Qwen3-VL 4B) |
| Piper | external process | Text-to-speech. Called as a subprocess because Piper is GPL and Beside You is Apache-2.0 |

The desktop app starts the backend as a sidecar on `127.0.0.1:8765`.

## The teaching loop

1. User presses the hotkey and selects a region (desktop).
2. User asks by text or push-to-talk; audio is transcribed by `voice.stt`.
3. Desktop sends `ask` with the image and question ([protocol](../protocol)).
4. `reasoning` builds a prompt with session context and calls the vision provider.
5. The model returns an explanation plus element boxes; `reasoning` turns them into:
   - `answer.delta` text chunks, sent to `voice.tts` sentence by sentence
   - `callout` events with numbered boxes for the overlay
   - `note` events for the notebook
6. `sessions` stores the turn in SQLite.

## Open questions (M0)

- Can a 4B local model return reliable element coordinates, or do we need OCR / UI-tree hints?
- Coordinate format: normalised 0–1 boxes relative to the captured region (current proposal).

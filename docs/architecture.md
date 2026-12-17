# Architecture

## Principles

1. **Advisory only.** No component may click, type or drive another application.
2. **Local first.** Default providers run on the user's machine. Cloud providers are opt-in.
3. **Swappable parts.** Every model sits behind a provider interface.
4. **Streaming everywhere.** Text, audio and callouts stream to the UI as they're produced.

## Processes

| Process | Tech | Responsibility |
|---|---|---|
| Desktop app | Tauri 2 (Rust) + React/TypeScript | Notch bar, hold-to-talk key, circling overlay, screenshot, audio playback, keychain access |
| Backend | Python 3.11+, FastAPI | WebSocket gateway, speech, model calls. Nothing is stored after an answer ends |
| Ollama | external | Local vision-language model (default: Qwen3-VL 4B) |
| Piper | external process | Text-to-speech. Called as a subprocess because Piper is GPL and Halo is Apache-2.0 |

The desktop app starts the backend as a sidecar on `127.0.0.1:8765`.

## How one question flows

1. The user holds the hotkey. The notch says what is happening; the overlay catches the mouse so
   they can circle something.
2. On release the desktop app takes one screenshot of that screen. The notch and overlay are
   excluded from the capture. The image stays in memory.
3. The user types (or, later, speaks) the question. The app sends `ask` with the image, the
   question and the circle's points ([protocol](../protocol)).
4. The backend draws the circle onto the screenshot in red, downscales it and asks the vision
   provider for one JSON answer: a mode (`explain` or `guide`) and its steps. An explanation
   names a kind of drawing and its items. `reasoning/choose.py` lets the question's own words
   settle the kind (a "what is" gets a web of parts, a sum gets worked out line by line),
   `reasoning/layout.py` places everything on the whiteboard, and `reasoning/graph.py` plots a
   function without running its text as code. A lesson may name a few search words for a
   picture, fetched from Wikimedia by `vision/web_images.py`. Boxes are fractions (0 to 1) of
   the screenshot, so they survive downscaling and high-DPI.
5. The app shows the answer. Esc, or holding the key again, cancels the question in flight.
6. Guiding shows one step at a time. The app waits for the user's click (it only reads whether
   the mouse button is down), takes a new screenshot and sends `ask` again with `done`, the
   steps already done. The backend then asks for the one next step, or for "finished".

How reliably a model picks the right mode and points at the right element is measured by
[`backend/evals/grounding`](../backend/evals/grounding).

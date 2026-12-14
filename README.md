<div align="center">

# 🧑‍🏫 Beside You

### Your patient tutor, always by your side.

**Hold one key, point at anything on your screen, ask, and learn how it works.**
Beside You looks at your screen only when you ask, answers out loud, and shows you: it highlights things in place, draws a short lesson on a whiteboard, or guides you through software one click at a time while you do the clicking.

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Status: pre-alpha](https://img.shields.io/badge/status-pre--alpha-orange.svg)](#-status)
[![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS-lightgrey.svg)](#-getting-started)
[![Built with Tauri](https://img.shields.io/badge/desktop-Tauri%20%2B%20React-24C8DB.svg)](https://tauri.app)
[![Backend: FastAPI](https://img.shields.io/badge/backend-FastAPI-009688.svg)](https://fastapi.tiangolo.com)
[![Local-first](https://img.shields.io/badge/AI-local--first-8A2BE2.svg)](#-privacy-first-by-design)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

[Features](#-features) · [How it works](#-how-it-works) · [Architecture](#-architecture) · [Status](#-status) · [Getting started](#-getting-started) · [Contributing](#-contributing)

</div>

---

## ✨ Why Beside You?

Most AI assistants answer with a wall of text. Learning doesn't work that way.
When a friend teaches you, they **look at your screen**, **point at things** and **talk you through it**, a step at a time.

Beside You does that, for any tool or any subject:

> *"What does this button do?"* · *"Why is this formula wrong?"* · *"How do I add a column here?"* · *"What is compound interest?"*

And it never takes over. **Beside You is strictly advisory: it never clicks, types or acts for you, not even in guide mode.** It helps you understand, so you can do it yourself.

---

## 🎯 Features

| | Feature | What it means for you |
|---|---|---|
| 🟣 | **A small notch at the top of the screen** | One bar that says what the app is doing in a few words: Listening, Looking, Thinking, step 1 of 3, Done. No windows to manage. |
| 🟢 | **Peek, your helper** | A small green character holding on to the top of the notch. His face shows what is happening, and his eyes follow your mouse. |
| ✍️ | **Explain what you select** | Select some text in any app and a small tile offers Explain or Ask… right under it. It reads the selection without touching your clipboard, and you can turn it off. |
| ⌨️ | **Hold to talk** | Hold Ctrl+Space (Option+Space on macOS, changeable), say your question, let go. Your voice is turned into text on your own computer, and you can always type instead. Esc stops everything at any time. |
| ⭕ | **Circle to point** | While holding the key, drag a loop around a button, a chart or a paragraph. The app sees exactly what you mean. |
| 📸 | **Looks only when you ask** | One screenshot when you let go of the key, plus one after each click in guide mode. Kept in memory only, never written to disk. |
| 📍 | **Explain in place** | Numbered highlights appear on your real screen, each one read aloud in turn with your computer's own voice. |
| 🧑‍🏫 | **Whiteboard** | To explain anything, circled or asked, it sketches one diagram by hand on a sheet of grid paper while the voice talks: coloured boxes, arrows, numbered stages, icons and formulas appear one by one, and the sentence being said shows in the notch. Pause, Replay or Simpler at any time. |
| 🧭 | **Guide mode** | For "how do I…" questions: it rings the next button, says one sentence, waits for *your* click, checks the new screen and moves on, or gently corrects a wrong turn. |
| 🏠 | **Free and local by default** | Runs on your own machine with no account and no key, and works offline. Bring your own Claude, OpenAI or Gemini key only if you want faster or better answers. |

You never pick a mode: the model chooses explain, whiteboard or guide from your question and your screen.

---

## 🔁 How it works

```mermaid
sequenceDiagram
    autonumber
    actor You
    participant D as 🖥️ Desktop app
    participant B as 🧠 Backend
    participant M as 🤖 Vision model
    You->>D: Hold the key, ask, optionally circle something
    You->>D: Let go
    D->>D: One screenshot (memory only)
    D->>B: Screenshot + question + circle (WebSocket)
    B->>M: Image with the circle marked + question
    M-->>B: Mode (explain · whiteboard · guide) + steps
    B-->>D: Steps: what to say, where to point, what to draw
    D-->>You: 🔊 Speaks · 📍 Highlights · 🧑‍🏫 Draws · 🧭 Guides
```

1. **Hold the key.** The notch slides down and listens.
2. **Point, if you want.** Drag a loop around anything; it stays on screen so you see what the app will look at.
3. **Let go.** The notch says *Looking*. This is the only moment the screen is seen.
4. **Thinking.** The model reads the screenshot and your question and picks how to answer.
5. **You act, the app follows.** In guide mode it waits for your click, takes a new screenshot and checks the result.
6. **Done.** Hold the key again for a follow-up. After a short idle time the notch tucks itself away and nothing is kept.

---

## 🏗️ Architecture

Two processes on your machine: a **Tauri desktop shell** that owns the notch, the hotkey, the transparent overlay and the whiteboard, and a **Python backend** started by the app that does speech and model calls. They talk over one WebSocket. Only the model router ever talks to a cloud provider, and only when you add a key.

```mermaid
flowchart LR
    subgraph Desktop["🖥️ Desktop app · Tauri 2 + React/TS"]
        NOTCH[🟣 Notch<br/>state, typed question, answer]
        KEY[⌨️ Hold-to-talk key<br/>Esc to stop]
        OVL[⭕ Overlay<br/>circling, highlights]
        CAP[📸 One screenshot<br/>memory only]
    end

    subgraph Backend["🧠 Backend · Python FastAPI"]
        WS{{WebSocket}}
        VIS[👁️ Vision<br/>marks the circle]
        RSN[💡 Reasoning<br/>one answer format]
        VOX[🗣️ Voice<br/>speech in and out]
    end

    subgraph Providers["🔌 Providers"]
        LOCAL[Ollama · Qwen3-VL<br/>faster-whisper]
        CLOUD[Claude · OpenAI · Gemini<br/>optional, your key]
    end

    KEY --> OVL --> CAP --> WS
    NOTCH <--> WS
    WS --> VIS --> RSN
    RSN -.-> LOCAL
    RSN -.-> CLOUD
    VOX -.-> LOCAL
```

**One answer format.** Every model adapter returns the same JSON: a `mode` and 1 to 6 `steps`. Each step has `say` (one or two spoken sentences) plus a `highlight` box, a `target` box (the next control to click) or `draw` shapes. Boxes are fractions (0 to 1) of the screenshot, so they survive downscaling and high-DPI screens.

| Module | Folder | Role |
|---|---|---|
| Desktop app | [`apps/desktop`](apps/desktop) | Notch, hotkey, overlay, screenshot, settings |
| Backend | [`backend`](backend) | FastAPI server and WebSocket |
| Reasoning | [`backend/src/beside_you/reasoning`](backend/src/beside_you/reasoning) | The answer format and the instructions sent to the model |
| Vision | [`backend/src/beside_you/vision`](backend/src/beside_you/vision) | Prepares the screenshot and marks the user's circle |
| Voice | [`backend/src/beside_you/voice`](backend/src/beside_you/voice) | Speech-to-text (answers are read aloud by the operating system's own voices) |
| Providers | [`backend/src/beside_you/providers`](backend/src/beside_you/providers) | Local and cloud model adapters |
| Grounding eval | [`backend/evals/grounding`](backend/evals/grounding) | Measures how well a model picks the mode and points at the right thing |
| Protocol | [`protocol`](protocol) | Message contract between desktop and backend |

Read more in [docs/architecture.md](docs/architecture.md).

### Built with

| Layer | Technology | Licence |
|---|---|---|
| Desktop shell | Tauri 2 (Rust), global-shortcut plugin, xcap for capture | MIT / Apache-2.0 |
| Interface | React + TypeScript (Vite), SVG for highlights, Rough.js and Patrick Hand for the hand-drawn whiteboard | MIT / OFL-1.1 |
| Backend | Python, FastAPI, WebSockets | MIT |
| Local vision model | Ollama running Qwen3-VL (2B, 4B or 8B) | MIT / Apache-2.0 |
| Speech | faster-whisper in, the system's built-in voices out | MIT |
| Cloud models (optional) | Claude, OpenAI or Gemini with your own key | Paid per use, to the provider |

---

## 🔒 Privacy first, by design

- 📸 **Looks only when you ask.** No continuous screen watching. Screenshots stay in memory and are dropped when the answer ends.
- 🏠 **Local models by default.** Your screen and voice never leave your computer unless you choose a cloud provider, and the notch shows clearly when one is active.
- 🗂️ **Nothing is saved** after an answer ends: no history, no session files. Follow-ups remember the last few turns until you're idle for a few minutes.
- 🔑 **API keys live in your OS keychain**, never in plain-text config files.
- 🙅 **No telemetry.**

---

## 🗺️ Status

- [x] Notch bar at the top of the screen
- [x] Hold-to-talk key (Ctrl+Space by default, changeable), Esc to stop
- [x] Movable notch that snaps to a corner, answers shown one step at a time with a green outline on the real screen
- [x] Peek, the helper on the notch, with a face for each moment
- [x] Circle anything on screen while holding the key
- [x] One screenshot on release, kept in memory only
- [x] Typed questions answered by a local model (Ollama + Qwen3-VL)
- [x] Explain / Ask tile on selected text (Windows)
- [x] Spoken questions (faster-whisper, on your computer) and answers read aloud
- [x] Numbered highlights on the screen, and the whiteboard
- [ ] Guide mode: ring the next button, wait for your click, check, go on
- [ ] Bring your own Claude, OpenAI or Gemini key, and a first-run setup
- [ ] Installers for Windows and macOS

---

## 🚀 Getting started

> ⚠️ Beside You is in **pre-alpha**: there is no installer yet. Once the first release ships, you'll be able to download it from [Releases](https://github.com/samuelOndata/beside-you/releases).

### Hardware for the free local model

| Your machine | Local model | Experience |
|---|---|---|
| 16 GB RAM, no usable GPU | Qwen3-VL 2B | Works, but answers can take 20 s or more |
| 6 to 8 GB GPU, or Apple Silicon with 16 GB | Qwen3-VL 4B | Good reading of screens and UI text |
| 12 to 16 GB GPU, or Apple Silicon with 24 GB+ | Qwen3-VL 8B | Best local quality |
| Any machine with internet | Your Claude, OpenAI or Gemini key | Fastest and best, you pay the provider |

### Prerequisites

- [Node.js](https://nodejs.org) 20+
- [Rust](https://www.rust-lang.org/tools/install) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS
- [Python](https://www.python.org) 3.11+
- [Ollama](https://ollama.com) for the free local model

### Run it from source

```bash
# 1. Clone
git clone https://github.com/samuelOndata/beside-you.git
cd beside-you

# 2. Pull the default local vision model (the instruct variant answers straight away)
ollama pull qwen3-vl:4b-instruct

# 3. Set up the backend once (the desktop app starts it for you)
cd backend
python -m venv .venv
.venv/Scripts/pip install -e ".[dev,voice]"     # macOS/Linux: .venv/bin/pip
cd ..

# 4. Start the desktop app
cd apps/desktop
npm install
npm run tauri dev
```

The notch appears at the top of your screen. Hold **Ctrl+Space**, drag a loop around something if you like, let go, type your question and press Enter. With no loop, your mouse pointer tells it what "this" means. Press **Esc** to stop at any time. Drag the notch by its grip to move it to another corner, and change the key from its settings (gear) button. If Ctrl+Space already switches your keyboard language, pick another key there.

### Run the tests

```bash
cd backend && .venv/Scripts/python -m pytest      # backend
cd apps/desktop && npm test                       # interface
cd apps/desktop/src-tauri && cargo test           # desktop shell
```

### 🐳 Backend and Ollama in Docker

Docker can run the **backend and Ollama** for development. The **desktop app always runs natively**, because it needs your screen, global hotkeys and microphone. If a backend is already running on port 8765, the desktop app uses it instead of starting its own.

```bash
docker compose up --build                 # pulls qwen3-vl:4b-instruct on first run
docker compose run --rm backend pytest    # backend tests in the container
```

| Your machine | Recommendation |
|---|---|
| **Windows + NVIDIA GPU** | Docker Desktop with the WSL2 backend, then `docker compose -f docker-compose.yml -f docker-compose.gpu.yml up --build` |
| **Linux + NVIDIA GPU** | Install the NVIDIA Container Toolkit, then use the same GPU command |
| **macOS** | Docker can't use the Apple GPU. Install [Ollama](https://ollama.com) natively, then run only the backend: `BESIDE_YOU_OLLAMA_URL=http://host.docker.internal:11434 docker compose up --build --no-deps backend` |
| **No GPU** | Works on CPU, but answers will be slow with a vision model |

---

## 🤝 Contributing

Beside You is open source and contributions are very welcome, from bug reports to new providers.

1. Read [CONTRIBUTING.md](CONTRIBUTING.md)
2. Pick an issue or open one to discuss your idea
3. Fork, branch, and open a pull request

Two golden rules for every contribution:

- **Advisory only.** Beside You explains and points. It never clicks, types or acts on the user's behalf.
- **Privacy first.** No data leaves the device without the user's explicit choice, and nothing is stored after an answer ends.

---

## 📄 License

Licensed under the [Apache License 2.0](LICENSE).

<div align="center">

---

**Beside You sees what you see, understands what you ask, and teaches you to do it yourself.**

*It's not an AI that takes over your computer. It's an AI that makes you more capable of using it.*

</div>

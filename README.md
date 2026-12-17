<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.png">
  <img src="docs/assets/banner-light.png" alt="Halo: your patient tutor, always by your side. A little green planet with a gold ring holds on to a bar that says Hold Ctrl Space to ask." width="100%">
</picture>

<br>

Halo looks at your screen only when you ask, answers out loud, and shows you: it sketches a short lesson on a whiteboard while it talks, or points at the right button while **you** do the clicking.

[![license: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-2F7D5B?style=flat-square&labelColor=16171A)](LICENSE)
[![status: pre-alpha](https://img.shields.io/badge/status-pre--alpha-C9983F?style=flat-square&labelColor=16171A)](#status)
[![platforms: Windows and macOS](https://img.shields.io/badge/platforms-Windows_and_macOS-2F7D5B?style=flat-square&labelColor=16171A)](#getting-started)
[![AI: local-first](https://img.shields.io/badge/AI-local--first-2F7D5B?style=flat-square&labelColor=16171A)](#privacy-first-by-design)
[![desktop: Tauri + React](https://img.shields.io/badge/desktop-Tauri_%2B_React-2F7D5B?style=flat-square&labelColor=16171A&logo=tauri&logoColor=7CC4A4)](https://tauri.app)
[![backend: FastAPI](https://img.shields.io/badge/backend-FastAPI-2F7D5B?style=flat-square&labelColor=16171A&logo=fastapi&logoColor=7CC4A4)](https://fastapi.tiangolo.com)
[![PRs: welcome](https://img.shields.io/badge/PRs-welcome-C9983F?style=flat-square&labelColor=16171A)](CONTRIBUTING.md)

**[Features](#features)** · **[How it works](#how-it-works)** · **[Architecture](#architecture)** · **[Status](#status)** · **[Getting started](#getting-started)** · **[Contributing](#contributing)**

</div>

## Why Halo?

Most AI assistants answer with a wall of text. Learning doesn't work that way.
When a friend teaches you, they **look at your screen**, **point at things** and **talk you through it**, a step at a time.

Halo does that, for any tool or any subject:

> [!TIP]
> *"What does this button do?"* · *"Why is this formula wrong?"* · *"How do I add a column here?"* · *"What is compound interest?"*

And it never takes over. **Halo is strictly advisory: it never clicks, types or acts for you, not even in guide mode.** It helps you understand, so you can do it yourself.

## Features

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/faces-dark.png">
  <img src="docs/assets/faces-light.png" alt="Halo's faces: listening, looking, thinking, explaining and done" width="100%">
</picture>

| Feature | What it means for you |
|---|---|
| **Hold to talk** | Hold Ctrl+Space (Option+Space on macOS, changeable), say your question, let go. Your voice is turned into text on your own computer, and you can always type instead. Esc stops everything at any time. |
| **Circle to point** | While holding the key, drag a loop around a button, a chart or a paragraph. Halo sees exactly what you mean. |
| **Whiteboard lessons** | Halo picks the drawing that fits the question and the subject: maths worked out line by line with its graph, a web of parts for "what is", problem and fix, a timeline, a cycle, a comparison, a chart or a formula. One pen sketches and writes it while the voice teaches. What you circled, or a picture from Wikimedia, can appear on the board too. Pause, Replay or Simpler at any time. |
| **Guided steps** | For "how do I…" questions, it rings the next button on your real screen and says what to do. You click it; Halo looks at the screen again and works out the next step from what it sees. |
| **Explain what you select** | Select text in any app and a small tile offers Explain or Ask… right under it. It reads the selection without touching your clipboard, and you can turn it off. Windows only for now. |
| **A small bar, not a window** | It sits at the top of the screen, or upright on the left or right edge, and says what is happening in a few words. Halo holds on to it: its face changes with each moment and its eyes follow your mouse. |
| **Looks only when you ask** | One screenshot when you let go of the key. Kept in memory only, never written to disk. |
| **Free and local by default** | Runs on your own machine with no account and no key, and works offline. |

<div align="center">
  <img src="docs/assets/whiteboard.png" alt="The whiteboard: a hand-drawn water cycle with the sea, a cloud and a river joined by numbered arrows" width="560">
  <br>
  <sub>The whiteboard, drawn piece by piece while Halo explains. (Example drawing.)</sub>
</div>

You never pick a mode: the model chooses between a whiteboard lesson and guided steps, from your question and your screen.

## How it works

```mermaid
%%{init: {'theme':'base','themeVariables':{'primaryColor':'#DDF1E6','primaryTextColor':'#16171A','primaryBorderColor':'#2F7D5B','lineColor':'#5FA184','secondaryColor':'#FBF3DF','tertiaryColor':'#F4FAF6','clusterBkg':'#F4FAF6','clusterBorder':'#7CC4A4','titleColor':'#2F7D5B','edgeLabelBackground':'#F4FAF6','actorBkg':'#DDF1E6','actorBorder':'#2F7D5B','actorTextColor':'#16171A','signalColor':'#5FA184','signalTextColor':'#5FA184','sequenceNumberColor':'#16171A'}}}%%
sequenceDiagram
    autonumber
    actor You
    participant D as Desktop app
    participant B as Backend
    participant M as Vision model
    You->>D: Hold the key, ask out loud, circle something if you like
    You->>D: Let go
    D->>D: One screenshot (memory only)
    D->>B: Screenshot + your voice or text + circle (WebSocket)
    B->>M: Image with the circle marked + question
    M-->>B: Mode (explain or guide) + steps
    B-->>D: Steps: what to say, where to point, what to draw
    D-->>You: Speaks, draws, guides
```

1. **Hold the key.** Halo listens.
2. **Point, if you want.** Drag a loop around anything; it stays on screen so you see what the app will look at.
3. **Let go.** The notch says *Looking*. This is the only moment the screen is seen.
4. **Thinking.** The model reads the screenshot and your question and picks how to answer.
5. **Listen and watch, or act.** A lesson plays by itself on the whiteboard. Guided steps wait for your click on the ringed control, then Halo takes a new screenshot and gives the next step.
6. **Done.** Replay the lesson, ask for a simpler one, or hold the key again for a new question.

## Architecture

Two processes on your machine: a **Tauri desktop shell** that owns the notch, the hotkey, the transparent overlay and the whiteboard, and a **Python backend** started by the app that does speech and model calls. They talk over one WebSocket. Everything runs locally unless you add your own Claude, OpenAI or Gemini key.

```mermaid
%%{init: {'theme':'base','themeVariables':{'primaryColor':'#DDF1E6','primaryTextColor':'#16171A','primaryBorderColor':'#2F7D5B','lineColor':'#5FA184','secondaryColor':'#FBF3DF','tertiaryColor':'#F4FAF6','clusterBkg':'#F4FAF6','clusterBorder':'#7CC4A4','titleColor':'#2F7D5B','edgeLabelBackground':'#F4FAF6','actorBkg':'#DDF1E6','actorBorder':'#2F7D5B','actorTextColor':'#16171A','signalColor':'#5FA184','signalTextColor':'#5FA184','sequenceNumberColor':'#16171A'}}}%%
flowchart LR
    subgraph Desktop["Desktop app · Tauri 2 + React/TS"]
        NOTCH[Notch<br/>state, questions, answer]
        KEY[Hold-to-talk key<br/>Esc to stop]
        OVL[Overlay<br/>circling, highlights]
        CAP[One screenshot<br/>memory only]
    end

    subgraph Backend["Backend · Python FastAPI"]
        WS{{WebSocket}}
        VIS[Vision<br/>marks the circle]
        RSN[Reasoning<br/>one answer format]
        VOX[Voice<br/>speech to text]
    end

    subgraph Providers["Providers"]
        LOCAL[Ollama · Qwen3-VL<br/>faster-whisper]
        CLOUD[Claude · OpenAI · Gemini<br/>your own key, optional]
    end

    KEY --> OVL --> CAP --> WS
    NOTCH <--> WS
    WS --> VIS --> RSN
    RSN -.-> LOCAL
    RSN -.-> CLOUD
    VOX -.-> LOCAL
```

**One answer format.** Every model adapter returns the same JSON: a `mode` and 1 to 6 `steps`. Each step has `say` (one or two spoken sentences) plus `draw` shapes for the whiteboard or a `target` box (the next control to click). Models never place shapes: they name a kind of drawing and its items, and the backend lays them out so nothing overlaps. Boxes are fractions (0 to 1) of the screenshot, so they survive downscaling and high-DPI screens.

| Module | Folder | Role |
|---|---|---|
| Desktop app | [`apps/desktop`](apps/desktop) | Notch, hotkey, overlay, screenshot, settings |
| Backend | [`backend`](backend) | FastAPI server and WebSocket |
| Reasoning | [`backend/src/halo/reasoning`](backend/src/halo/reasoning) | The answer format and the instructions sent to the model |
| Vision | [`backend/src/halo/vision`](backend/src/halo/vision) | Prepares the screenshot and marks the user's circle |
| Voice | [`backend/src/halo/voice`](backend/src/halo/voice) | Speech-to-text (answers are read aloud by the operating system's own voices) |
| Providers | [`backend/src/halo/providers`](backend/src/halo/providers) | Local and cloud model adapters |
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
| Cloud models (optional) | Claude, OpenAI or Gemini with your own key, kept in the OS keychain | Paid per use, to the provider |

## Privacy first, by design

- **Looks only when you ask.** No continuous screen watching. Screenshots stay in memory and are dropped when the answer ends.
- **Local models.** Your screen and voice never leave your computer. Cloud models stay off until you add your own key; then only your question and the one screenshot go to that provider, and your voice is still turned into text on your computer. Keys live in the OS keychain, never in a file.
- **Pictures from the web are optional.** For some lessons Halo looks up a photo or diagram on Wikimedia: only 2 to 4 search words (such as "plant cell diagram") are sent, never your screen or question. Set `HALO_WEB_PICTURES=false` to turn it off.
- **Nothing is saved** unless you ask: running notes of the answers stay in memory until Halo quits, and are written to a Markdown file only when you press Save.
- **No telemetry.**

## Status

- [x] Notch bar at the top of the screen
- [x] Hold-to-talk key (Ctrl+Space by default, changeable), Esc to stop
- [x] Movable notch that snaps to a corner or stands upright on the left or right edge
- [x] Halo, the helper on the notch, with a face for each moment
- [x] Circle anything on screen while holding the key
- [x] One screenshot on release, kept in memory only
- [x] Spoken or typed questions, answered by a local model (Ollama + Qwen3-VL) and read aloud
- [x] Explain / Ask tile on selected text (Windows)
- [x] Whiteboard lessons, drawn while the voice explains
- [x] Guided steps with a green ring on the real screen
- [x] Guide mode that waits for your click, checks the new screen and goes on
- [x] Bring your own Claude, OpenAI or Gemini key, and a first-run welcome
- [x] English or French: Halo's words, its answers, listening and its voice
- [x] Running notes of what each answer taught, to copy or save as Markdown
- [ ] Installers for Windows and macOS

## Getting started

> [!NOTE]
> Halo is in **pre-alpha**: there is no installer yet. Once the first release ships, you'll be able to download it from [Releases](https://github.com/samuelOndata/halo/releases).

### Hardware for the free local model

| Your machine | Local model | Experience |
|---|---|---|
| 16 GB RAM, no usable GPU | Qwen3-VL 2B | Works, but answers can take 20 s or more |
| 6 to 8 GB GPU, or Apple Silicon with 16 GB | Qwen3-VL 4B | Good reading of screens and UI text |
| 12 to 16 GB GPU, or Apple Silicon with 24 GB+ | Qwen3-VL 8B | Best local quality |

### Prerequisites

- [Node.js](https://nodejs.org) 20+
- [Rust](https://www.rust-lang.org/tools/install) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS
- [Python](https://www.python.org) 3.11+
- [Ollama](https://ollama.com) for the free local model

### Run it from source

```bash
# 1. Clone
git clone https://github.com/samuelOndata/halo.git
cd halo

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

The notch appears at the top of your screen. Hold **Ctrl+Space**, drag a loop around something if you like, ask your question out loud, then let go. If you say nothing, you can type instead. With no loop, your mouse pointer tells it what "this" means. Press **Esc** to stop at any time. Drag the notch by its grip to move it to another corner, and change the key from its settings (gear) button. If Ctrl+Space already switches your keyboard language, pick another key there.

### Run the tests

```bash
cd backend && .venv/Scripts/python -m pytest      # backend
cd apps/desktop && npm test                       # interface
cd apps/desktop/src-tauri && cargo test           # desktop shell
```

### Backend and Ollama in Docker

Docker can run the **backend and Ollama** for development. The **desktop app always runs natively**, because it needs your screen, global hotkeys and microphone. If a backend is already running on port 8765, the desktop app uses it instead of starting its own.

```bash
docker compose up --build                 # pulls qwen3-vl:4b-instruct on first run
docker compose run --rm backend pytest    # backend tests in the container
```

| Your machine | Recommendation |
|---|---|
| **Windows + NVIDIA GPU** | Docker Desktop with the WSL2 backend, then `docker compose -f docker-compose.yml -f docker-compose.gpu.yml up --build` |
| **Linux + NVIDIA GPU** | Install the NVIDIA Container Toolkit, then use the same GPU command |
| **macOS** | Docker can't use the Apple GPU. Install [Ollama](https://ollama.com) natively, then run only the backend: `HALO_OLLAMA_URL=http://host.docker.internal:11434 docker compose up --build --no-deps backend` |
| **No GPU** | Works on CPU, but answers will be slow with a vision model |

## Contributing

Halo is open source and contributions are very welcome, from bug reports to new providers.

1. Read [CONTRIBUTING.md](CONTRIBUTING.md)
2. Pick an issue or open one to discuss your idea
3. Fork, branch, and open a pull request

Two golden rules for every contribution:

- **Advisory only.** Halo explains and points. It never clicks, types or acts on the user's behalf.
- **Privacy first.** No data leaves the device without the user's explicit choice, and nothing is stored after an answer ends.

## License

Licensed under the [Apache License 2.0](LICENSE).

<div align="center">

---

**Halo sees what you see, understands what you ask, and teaches you to do it yourself.**

*It's not an AI that takes over your computer. It's an AI that makes you more capable of using it.*

</div>

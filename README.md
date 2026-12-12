<div align="center">

# 🧑‍🏫 Beside You

### Your patient tutor, always by your side.

**Point at anything on your screen, ask out loud, and learn how it works.**
Beside You sees what you see, explains it in plain words, draws on your screen, and writes the notes for you.

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Status: pre-alpha](https://img.shields.io/badge/status-pre--alpha-orange.svg)](#-roadmap)
[![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS-lightgrey.svg)](#-getting-started)
[![Built with Tauri](https://img.shields.io/badge/desktop-Tauri%20%2B%20React-24C8DB.svg)](https://tauri.app)
[![Backend: FastAPI](https://img.shields.io/badge/backend-FastAPI-009688.svg)](https://fastapi.tiangolo.com)
[![Local-first](https://img.shields.io/badge/AI-local--first-8A2BE2.svg)](#-privacy-first-by-design)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

[Features](#-features) · [How it works](#-how-it-works) · [Architecture](#-architecture) · [Roadmap](#-roadmap) · [Getting started](#-getting-started) · [Docker](#-develop-with-docker) · [Contributing](#-contributing)

</div>

---

## ✨ Why Beside You?

Most AI assistants answer with a wall of text. Learning doesn't work that way.
When a friend teaches you, they **look at your screen**, **point at things**, **talk you through it**, and maybe **jot down a few notes**.

Beside You does exactly that, for any tool or any subject:

> *"What does this button do?"* · *"Why is this formula wrong?"* · *"Explain this chart to me like I'm new to this."*

And it never takes over. **Beside You is strictly advisory: it never clicks, types or acts for you.** It helps you understand, so you can do it yourself.

---

## 🎯 Features

| | Feature | What it means for you |
|---|---|---|
| 📸 | **Hotkey region capture** | Press a shortcut, drag a box around what confuses you. Nothing is captured until you ask. |
| 🎙️ | **Ask by voice or text** | Push-to-talk or type. Follow-up questions keep the context. |
| 🔊 | **Streamed spoken answers** | Hear the explanation as it's generated, no waiting for a full paragraph. |
| 📍 | **Numbered on-screen callouts** | Clean SVG markers point at the exact buttons, cells or lines being explained. |
| 📝 | **Running notes** | Key ideas are written down as you go. Export them to Markdown anytime. |
| 🔒 | **Local by default** | Runs free on your own machine. Bring your own API key only if you want to. |

<details>
<summary><b>Coming after the MVP</b></summary>

- 🧭 Generated diagrams and concept maps
- ✋ Interrupt the voice mid-sentence ("barge-in")
- 📚 Session library to revisit what you learned
- ❓ Comprehension check questions
- 🐧 Linux support

</details>

---

## 🔁 How it works

```mermaid
sequenceDiagram
    autonumber
    actor You
    participant D as 🖥️ Desktop app
    participant B as 🧠 Backend
    participant M as 🤖 Vision model
    You->>D: Hotkey + select a region
    You->>D: "What does this do?" (voice or text)
    D->>B: Screenshot + question (WebSocket)
    B->>M: Image + question + context
    M-->>B: Explanation + element positions
    B-->>D: Streamed text, audio, callouts, notes
    D-->>You: 🔊 Speaks · 📍 Points · 📝 Writes notes
```

---

## 🏗️ Architecture

Beside You is a **Tauri desktop shell** talking to a **local Python backend** over WebSockets. Every AI piece sits behind a provider interface, so local and cloud models are interchangeable.

```mermaid
flowchart LR
    subgraph Desktop["🖥️ Desktop app · Tauri + React/TS"]
        CAP[📸 Capture<br/>hotkey + region]
        ASK[🎙️ Ask panel<br/>text / push-to-talk]
        OVL[📍 Overlay<br/>SVG callouts]
        NOTE[📝 Notes panel<br/>Markdown export]
        PLAY[🔊 Audio player]
    end

    subgraph Backend["🧠 Backend · Python FastAPI"]
        WS{{WebSocket gateway}}
        VIS[👁️ Vision<br/>screen understanding]
        RSN[💡 Reasoning<br/>teaching planner]
        VOX[🗣️ Voice<br/>STT + TTS]
        NBK[📓 Notebook]
        SES[🗂️ Sessions<br/>SQLite]
    end

    subgraph Providers["🔌 Providers"]
        LOCAL[Ollama · Qwen3-VL 4B<br/>faster-whisper · Piper]
        CLOUD[Claude · OpenAI · Gemini<br/>optional, your key]
    end

    CAP & ASK --> WS
    WS --> RSN
    RSN --> VIS
    RSN --> NBK
    RSN --> VOX
    RSN --> SES
    VIS & RSN & VOX -.-> LOCAL
    VIS & RSN -.-> CLOUD
    WS --> OVL & NOTE & PLAY
```

| Module | Folder | Role |
|---|---|---|
| Desktop app | [`apps/desktop`](apps/desktop) | Capture, ask, overlay, notes, playback |
| Backend | [`backend`](backend) | FastAPI server and WebSocket gateway |
| Vision | [`backend/src/beside_you/vision`](backend/src/beside_you/vision) | Turn a screenshot + question into grounded observations |
| Reasoning | [`backend/src/beside_you/reasoning`](backend/src/beside_you/reasoning) | Plan the explanation: words, callouts, notes |
| Voice | [`backend/src/beside_you/voice`](backend/src/beside_you/voice) | Speech-to-text and text-to-speech |
| Notebook | [`backend/src/beside_you/notebook`](backend/src/beside_you/notebook) | Running notes and Markdown export |
| Sessions | [`backend/src/beside_you/sessions`](backend/src/beside_you/sessions) | Conversation context and history in SQLite |
| Providers | [`backend/src/beside_you/providers`](backend/src/beside_you/providers) | Local and cloud model adapters |
| Protocol | [`protocol`](protocol) | Message contract between desktop and backend |
| Docs | [`docs`](docs) | Architecture notes and decisions |

Read more in [docs/architecture.md](docs/architecture.md).

---

## 🔒 Privacy first, by design

- 📸 **Nothing is captured** until you press the hotkey, and only the region you select.
- 🏠 **Local models by default.** Your screen and voice never leave your computer unless you choose a cloud provider.
- 🔑 **API keys live in your OS keychain**, never in plain-text config files.
- 🙅 **No telemetry.**

---

## 🗺️ Roadmap

| Milestone | Goal | Status |
|---|---|---|
| **M0** · Grounding spike | Prove a small local vision model can point at the right UI element | 🔜 Next |
| **M1** · Skeleton loop | Hotkey capture → text question → text answer, end to end | ⏳ Planned |
| **M2** · Voice | Push-to-talk with faster-whisper, streamed Piper speech | ⏳ Planned |
| **M3** · Callouts | Numbered SVG callouts drawn over the captured region | ⏳ Planned |
| **M4** · Notes | Running notes panel with Markdown export | ⏳ Planned |
| **M5** · Alpha | Installers for Windows and macOS on GitHub Releases | ⏳ Planned |

- [x] Project scaffold
- [ ] M0 grounding spike
- [ ] First alpha release

---

## 🚀 Getting started

> ⚠️ Beside You is in **pre-alpha**. The code below is a skeleton; there is no installer yet. Once M5 ships, you'll be able to download it from [Releases](https://github.com/samuelOndata/beside-you/releases).

### Prerequisites

- [Node.js](https://nodejs.org) 20+
- [Rust](https://www.rust-lang.org/tools/install) (for Tauri) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS
- [Python](https://www.python.org) 3.11+ and [uv](https://docs.astral.sh/uv/) (or pip)
- [Ollama](https://ollama.com) for free local models

### Run it from source

```bash
# 1. Clone
git clone https://github.com/samuelOndata/beside-you.git
cd beside-you

# 2. Pull the default local vision model
ollama pull qwen3-vl:4b

# 3. Start the backend
cd backend
uv sync            # or: pip install -e ".[dev]"
uv run beside-you-backend
# → http://127.0.0.1:8765/health

# 4. In another terminal, start the desktop app
cd apps/desktop
npm install
npm run tauri dev
```

### 🐳 Develop with Docker

Docker runs the **backend and Ollama** for development. The **desktop app always runs natively**, because it needs your screen, global hotkeys and microphone.

```bash
# Backend + Ollama (pulls qwen3-vl:4b on first run, live-reloads backend code)
docker compose up --build
# → http://127.0.0.1:8765/health

# Run backend tests in the container
docker compose run --rm backend pytest

# Then, natively, in another terminal
cd apps/desktop && npm install && npm run tauri dev
```

| Your machine | Recommendation |
|---|---|
| **Windows + NVIDIA GPU** | Docker Desktop with the WSL2 backend, then `docker compose -f docker-compose.yml -f docker-compose.gpu.yml up --build` |
| **Linux + NVIDIA GPU** | Install the NVIDIA Container Toolkit, then use the same GPU command |
| **macOS** | Docker can't use the Apple GPU, so Ollama in Docker is CPU-only and slow. Install [Ollama](https://ollama.com) natively, then run only the backend: `BESIDE_YOU_OLLAMA_URL=http://host.docker.internal:11434 docker compose up --build --no-deps backend` |
| **No GPU** | Works on CPU, but answers will be slow with a vision model |

> 💡 On Windows, keep the repo on a fast disk. Live reload across the Windows/WSL file boundary can be slow; if it is, clone the repo inside WSL instead.

### Optional: use a cloud model

Open **Settings → Provider**, choose Claude, OpenAI or Gemini, and paste your API key. It's stored in your OS keychain.

---

## 🤝 Contributing

Beside You is open source and contributions are very welcome, from bug reports to new providers.

1. Read [CONTRIBUTING.md](CONTRIBUTING.md)
2. Pick an issue or open one to discuss your idea
3. Fork, branch, and open a pull request

Two golden rules for every contribution:

- **Advisory only.** Beside You explains and points. It never clicks, types or acts on the user's behalf.
- **Privacy first.** No new data leaves the device without the user's explicit choice.

---

## 📄 License

Licensed under the [Apache License 2.0](LICENSE).
Piper (GPL) is used as a separate process and is not linked into Beside You.

<div align="center">

---

**Beside You sees what you see, understands what you ask, and teaches you to do it yourself.**

*It's not an AI that takes over your computer. It's an AI that makes you more capable of using it.*

</div>

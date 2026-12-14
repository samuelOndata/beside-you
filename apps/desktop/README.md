# 🖥️ Desktop app

The part you see: a Tauri 2 shell with a React + TypeScript interface.

## Run

```bash
npm install
npm run tauri dev
```

The app starts the [backend](../../backend) by itself: a packaged `beside-you-backend` next to the app, or `backend/.venv` in this repository during development. If a backend already runs on port 8765 it uses that one. Set `BESIDE_YOU_BACKEND_CMD` to start a different command.

## Test

```bash
npm test                  # interface logic (Vitest)
cd src-tauri && cargo test
```

## Layout

```
src/
├── main.tsx            # one bundle, two windows: ?w=notch and ?w=overlay
├── notch/              # the small box: states, typed question, one step at a time, settings card
├── overlay/Overlay.tsx # full-screen transparent layer for circling
└── lib/                # protocol types, WebSocket client, notch state, loop maths, talk key
src-tauri/src/
├── main.rs             # windows, hold-to-talk key, Esc, commands
├── capture.rs          # the one screenshot, downscaled, memory only
├── settings.rs         # the small settings file (talk key, notch spot, preferences)
├── layout.rs           # where the notch sits and which spot it snaps to
└── sidecar.rs          # starts and stops the backend
```

The notch and overlay are excluded from screenshots. The overlay lets clicks through except while the key is held or a question is typed under a circle. The app **never** sends input events to other applications.

# 🖥️ Desktop app

The part you see: a Tauri 2 shell with a React + TypeScript UI.

## Run

```bash
npm install
npx tauri icon path/to/logo.png   # once, generates src-tauri/icons
npm run tauri dev
```

Start the [backend](../../backend) first, or let Tauri start it as a sidecar once that's wired up.

## Layout

```
src/                 # React UI
├── App.tsx          # Main window: ask panel + notes
├── components/      # AskPanel, CalloutOverlay, NotesPanel ...
└── lib/backend.ts   # WebSocket client for the protocol
src-tauri/           # Rust side: global hotkey, region capture, overlay window, keychain
```

## Responsibilities

| Feature | Where |
|---|---|
| Global hotkey + region capture | `src-tauri` |
| Transparent overlay with numbered SVG callouts | `src/components` (overlay window) |
| Push-to-talk recording | `src` (Web Audio) |
| Audio playback | `src` |
| API keys in the OS keychain | `src-tauri` |

The app **never** sends input events to other applications.

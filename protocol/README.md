# 🔌 Protocol

The contract between the desktop app and the backend. One WebSocket at `ws://127.0.0.1:8765/ws`, JSON messages, each with a `type` field.

The source of truth is [`messages.schema.json`](messages.schema.json). TypeScript and Python types should mirror it.

## Desktop → backend

| `type` | Payload |
|---|---|
| `ask` | `session_id`, `question`, `image` (base64 PNG), `region` (`{x, y, width, height}` in screen pixels) |
| `cancel` | `session_id` |

## Backend → desktop

| `type` | Payload |
|---|---|
| `answer.delta` | `text` chunk |
| `audio.chunk` | base64 audio, `format` |
| `callout` | `n` (number), `box` (`{x, y, w, h}`, normalised 0–1 to the region), `label` |
| `note` | `markdown` |
| `answer.done` | — |
| `error` | `message` |

Bump `version` in the schema on any breaking change.

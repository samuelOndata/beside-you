# 🔌 Protocol

The contract between the desktop app and the backend. One WebSocket at `ws://127.0.0.1:8765/ws`, JSON messages, each with a `type` field.

The source of truth is [`messages.schema.json`](messages.schema.json) (version 0.7.0). The backend tests check every message they see against it. TypeScript types live in `apps/desktop/src/lib/protocol.ts`.

All boxes are fractions (0 to 1) of the screenshot: `{x, y, w, h}`.

## Desktop → backend

| `type` | Payload |
|---|---|
| `ask` | `id`, `question`, `image` (base64 PNG), `loop` (optional: the user's circle as `[x, y]` points), `pointer` (optional: the mouse pointer `[x, y]`), `audio` (optional: base64 WAV of a spoken question; `question` may then be empty), `done` (optional, while guiding: the steps already done; the reply is the next step only, from the new screenshot), `language` (optional, `en` or `fr`: speech is listened for in it, and the answer and any error are written in it) |
| `cancel` | `id`: stop that question (Esc) |
| `speak` | `id`, `text` (a sentence to read aloud), `language` (optional) |
| `provider` | `name` (`ollama`, `claude`, `openai` or `gemini`), `key` (the user's API key, from the OS keychain; kept in memory only), `model` (optional), `check` (optional: try the key once), `language` (optional, for the message if it fails). Sent when the connection opens and when the user changes it |
| `ping` | — |

## Backend → desktop

| `type` | Payload |
|---|---|
| `heard` | `id`, `text` (the spoken question as understood, empty if nothing was said), `language` |
| `state` | `id`, `state`: `thinking` |
| `answer` | `id`, `mode` (`explain`, `whiteboard` or `guide`), `steps`: each has `say` plus `highlight`, `target` (boxes) or `draw` (shapes on a 140 x 100 board: box, circle, arrow, line, label, formula, icon, step, picture, each with an optional `color`, `fill`, `small`, `center` and `motion`; a picture carries its `image`); explanations also carry a `title` |
| `cancelled` | `id` |
| `error` | `id`, `message` in plain words |
| `pong` | — |
| `speech` | `id`, `audio` (base64 WAV in the natural voice, or `null`: then the app uses the system voice) |
| `provider` | `name`, `ok`, `model`, `message` (why not, when `ok` is false; the previous provider then stays in use) |

A new `ask` stops the one in flight. Bump `version` in the schema on any breaking change.

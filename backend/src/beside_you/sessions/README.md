# 🗂️ Sessions

Conversation context and history, stored locally in SQLite.

| Table | Holds |
|---|---|
| `sessions` | id, title, created_at |
| `turns` | question, answer, callouts (JSON), created_at |
| `notes` | markdown, created_at |

Screenshots are **not** stored by default.

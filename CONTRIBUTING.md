# Contributing to Beside You

Thanks for wanting to help people learn! 💜 Every contribution counts: bug reports, docs, translations, new providers, code.

## Ground rules

1. **Advisory only.** Beside You explains and points. Never add code that clicks, types, or controls another app.
2. **Privacy first.** Nothing leaves the user's machine unless they chose a cloud provider. No telemetry.
3. **Accessible.** UI must work with keyboard only and screen readers; spoken output must have a text equivalent.
4. **Swappable models.** Call models through `backend/src/beside_you/providers`, never directly.

## Getting set up

See [Getting started](README.md#-getting-started). In short:

```bash
cd backend && uv sync --extra dev && uv run pytest
cd apps/desktop && npm install && npm run tauri dev
```

## Workflow

1. Open or pick an issue, and say you're on it.
2. Branch from `main`: `feat/short-name`, `fix/short-name` or `docs/short-name`.
3. Keep pull requests small and focused. Add or update tests.
4. Use [Conventional Commits](https://www.conventionalcommits.org): `feat(voice): stream Piper audio`.
5. Before pushing:
   - Backend: `uv run ruff check . && uv run pytest`
   - Desktop: `npm run build`
6. Open the PR and describe **what** changed and **why**.

## Changing the protocol

The desktop and backend share the contract in [`protocol/`](protocol). Update the JSON schema, the TypeScript types in `apps/desktop/src/lib/backend.ts`, and the Python side together, in one PR.

## Licence

By contributing, you agree your work is licensed under the [Apache License 2.0](LICENSE).

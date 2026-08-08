# Repo Guidelines

This repository is a fork of [`cheating-daddy`](https://github.com/sohzm/cheating-daddy),
renamed to OnlyFAANG.
It provides an Electron-based on-demand AI assistant: a transparent always-on-top
overlay that answers questions you send it, optionally about a screenshot you
request. The code is JavaScript and uses Electron Forge for packaging.

## Getting started

Install dependencies and run the development app:

```
1. npm install
2. npm start
```

## Architecture

Single provider, single code path.

- **`src/index.js`** — Electron main. Boots the window and wires storage IPC.
- **`src/utils/window.js`** — window creation, stealth flags (content protection,
  click-through, always-on-top), global shortcuts.
- **`src/utils/gemini.js`** — the whole AI layer. Stateless HTTP
  `generateContentStream` calls; conversation state lives here in `modelContents`
  and is resent on every request, trimmed by `trimModelContents`. Also owns the
  on-demand `capture-screenshot` handler.
- **`src/utils/renderer.js`** — renderer-side IPC wrappers and the storage API.
- **`src/utils/prompts.js`** — the profile personas.
- **`src/storage.js`** — plain-JSON persistence under a per-OS config directory.
- **`src/components/`** — Lit web components (vendored `lit-all-2.7.4.min.js`).

## Non-negotiable behaviors

These define the product; do not reintroduce what was deliberately removed.

- **No ambient capture.** No microphone, no system audio, no persistent screen
  stream. A session must capture nothing until the user acts.
- **On-demand screenshots only.** Frames come from `desktopCapturer` at the
  moment of the request, via the `capture-screenshot` IPC handler. Never hold a
  `getDisplayMedia` stream open.
- **Gemini only.** No Groq, no local models, no cloud relay.
- **Do not bump `CONFIG_VERSION`** in `src/storage.js` casually. A mismatch
  triggers `resetConfigDir()`, which `rm -rf`s the config directory — destroying
  the user's API key and all session history.

## Style

Run `npx prettier --write .` before committing. Prettier uses the settings in
`.prettierrc` (four-space indentation, print width 150, semicolons and single
quotes). `src/assets` and `node_modules` are ignored via `.prettierignore`.
The project does not provide linting; `npm run lint` simply prints
"No linting configured".

## Code standards

- **Secure IPC** — validate and sanitize all parameters crossing the
  renderer/main boundary.
- **Context isolation** — `contextIsolation` is currently `false` in
  `src/utils/window.js`; there is a standing `TODO` to flip it to `true`.
- **Match surrounding code** — this is plain JS with Lit components. Keep it that
  way unless a migration is agreed on first.

## Tests

No automated tests yet. When a suite is added, run `npm test` before each
commit. Until then, at minimum ensure `npm install` and `npm start` work after
merging upstream changes, and verify manually that:

1. A session starts and produces **zero** responses while idle.
2. A typed message gets one streamed response.
3. A follow-up question uses prior context (multi-turn history is resent).
4. `Ctrl/Cmd+Enter` captures a screenshot and answers it.
5. The overlay itself does not appear in the captured frame.

## Merging upstream PRs

Pull requests from <https://github.com/sohzm/cheating-daddy> are commonly
cherry-picked here. Upstream still carries the live-audio architecture this fork
removed, so most audio, Groq, local-AI, and cloud changes are **not** applicable.
When merging:

1. Inspect the diff and drop anything reintroducing ambient capture or a second
   provider.
2. Keep commit messages short (`feat:` / `fix:` etc.).
3. After merging, run the application locally to verify it still builds and
   functions.

## Privacy by design

- **Minimal capture** — nothing is recorded unless the user explicitly asks.
- **User control** — provide clear options for data retention and deletion.
- **Transparency** — document what is stored and where (see README).
- **Minimal data** — only persist what is required for functionality. Screenshots
  are sent to the API and discarded, never written to disk.

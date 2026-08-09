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

Single provider (Gemini), two request paths: typed messages go through one
stateless call, screenshots go through the question pipeline.

- **`src/index.js`** — Electron main. Boots the window and wires storage, general
  and models IPC.
- **`src/utils/window.js`** — window creation, stealth flags (content protection,
  click-through, always-on-top), global shortcuts.
- **`src/utils/gemini.js`** — session state and the typed-message path. Stateless
  HTTP `generateContentStream` calls; conversation state lives here in
  `modelContents`, resent on every request and trimmed by `trimModelContents`.
  Owns the on-demand `capture-screenshot` handler. Exposes `isSessionActive` and
  `recordScreenTurn` so the pipeline lands its results in the same history.
- **`src/utils/pipeline.js`** — two LangGraph graphs. The analysis graph:
  `classify` → either `answer_mcq`, or `web_search` ∥ `reverse_engineer` →
  `await_parallel` → `merge_and_finalize` or `emit_draft`. The debug graph:
  `classify_error` → `debug`. Owns the per-stage `THINKING` levels and both
  terminal traces (`[pipeline]` and `[debug]`).
- **`src/utils/models.js`** — ListModels fetch, model categorisation, and the
  `MODEL_LIFECYCLE` map of retired/restricted models.
- **`src/utils/renderer.js`** — renderer-side IPC wrappers and the storage API.
- **`src/utils/prompts.js`** — the `oa` profile plus the per-stage pipeline prompts.
- **`src/storage.js`** — plain-JSON persistence under a per-OS config directory,
  plus `migratePreferences` for updating existing installs.
- **`src/components/`** — Lit web components (vendored `lit-core-2.7.4.min.js`).

### Question phases

A session is a list of questions, each with its own `contents` **and** a `phase`
that decides which pipeline a send reaches. `send-question-input` in `gemini.js`
is the only router; the renderer never chooses.

| Phase       | Input    | Goes to               |
| ----------- | -------- | --------------------- |
| `fresh`     | ≥1 image | `runQuestionPipeline` |
| `fresh`     | text     | `sendMessageToGemini` |
| `debugging` | anything | `runDebugPipeline`    |
| `answered`  | anything | `sendMessageToGemini` |

The analysis pipeline runs **exactly once** per question. `recordScreenTurn`
setting `phase` is what closes that door — do not add another caller that resets
it to `fresh`.

### Pipeline gotchas

- **Parallel nodes must write to distinct state keys.** LangGraph's default
  `LastValue` channel throws `InvalidUpdateError` if two concurrent nodes update
  the same key. `web_search` writes only `webSearchResult`; `reverse_engineer`
  writes only `draftSolution`.
- **`googleSearch` grounding cannot be combined with `responseSchema`** in one
  Gemini call, which is why the search node parses a plain-text
  `USEFUL/SOURCES/SUMMARY` block instead of structured JSON.
- **`reverse_engineer` must emit final user-facing output**, because `emit_draft`
  can be the terminal node when the search finds nothing.
- **Streaming contract**: `new-response` on the first chunk, `update-response`
  after, each carrying the **full accumulated text, not a delta**.
  `AssistantView` clears its `isAnalyzing` flag by watching `responses.length`
  increase, so every run must produce at least one response entry.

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
  the user's API key and all session history. To change a stored preference,
  bump `PREFERENCES_VERSION` and add a case to `migratePreferences` instead;
  that rewrites the one field without touching anything else.
- **Changing a value in `DEFAULT_PREFERENCES` does not reach existing installs.**
  `getPreferences()` merges `{...DEFAULT_PREFERENCES, ...saved}`, so the saved
  value always wins. This has already caused one silent outage — flipping
  `googleSearchEnabled` to `true` left every existing install with the stored
  `false`, disabling the pipeline's entire web-search branch. Pair any default
  change with a migration.
- **Never trim a debug thread with `trimModelContents`.** It keeps the newest
  turns and drops the oldest, which in a debug thread means the original problem
  screenshot — the one thing the debugger cannot work without. Use
  `trimDebugContents`, which pins the first user turn and strips images from
  everything between it and the current turn. Without it the model silently
  ends up repairing code whose requirements it can no longer see.
- **Only offer models verified to support image input and `googleSearch`.**
  The API lists models it will not serve; `ListModels` alone is not proof a model
  is callable. Probe before adding one to the picker, and record retirements in
  `MODEL_LIFECYCLE` (`src/utils/models.js`).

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

No automated test suite; `npm run lint` is a no-op. Verify manually.

Static checks after any change:

```
npx prettier --write .
node --check src/utils/pipeline.js          # and any other touched CJS file
node -e "require('./src/utils/pipeline.js')" # catches circular-require breakage
npx electron-forge start                     # must boot with no console errors
```

`pipeline.js` exports `parseWebSearchResult`, `routeAfterClassify`,
`routeAfterParallel` and `lastModelText`; `gemini.js` exports
`trimDebugContents`, `validateImages` and `getActiveQuestionPhase`. All of these
exist so the routing, trimming and parsing logic can be exercised without an API
key. Stubbing `electron` and `@google/genai` via `Module.prototype.require` lets
both graphs run offline end to end — useful for asserting which model, thinking
level and system prompt each node receives, and for proving the debug thread
never loses its problem statement.

End-to-end, with a real key:

1. A session starts and produces **zero** responses while idle.
2. A typed message gets one streamed response.
3. A follow-up question uses prior context (multi-turn history is resent).
4. `Ctrl/Cmd+Enter` on a **coding** question logs `classify -> coding`, then both
   `web_search` and `reverse_eng`, then either a `merge` verdict or
   `merge -> SKIPPED`.
5. `Ctrl/Cmd+Enter` on an **MCQ** logs `classify -> mcq` and is noticeably faster.
6. Turning Google Search off in Settings logs `web_search -> SKIPPED` and still
   produces an answer.
7. A **second** send on the same coding question logs `[debug]`, not
   `[pipeline]` — this is what proves "analysis runs once per question".
8. `Ctrl/Cmd+Shift+A` twice shows two thumbnails before anything is sent; the
   sent turn then shows the same two.
9. Text-only `Enter` in debugger mode still reaches the debugger, with no image
   in the trace.
10. The overlay itself does not appear in the captured frame.
11. `HistoryView` shows the new screen-analysis entries.

The terminal trace is the primary diagnostic: it reports the route taken, the
model and thinking level per stage, whether the search result was useful, and
whether merging actually changed the code or only agreed with the draft.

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

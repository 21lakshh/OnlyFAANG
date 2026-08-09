> [!NOTE]  
> Use latest MacOS and Windows version, older versions have limited support

An on-demand AI assistant that sits in a transparent overlay on your screen. You ask, it answers — nothing is captured until you do.

## Credits

OnlyFAANG is a fork of [`cheating-daddy`](https://github.com/sohzm/cheating-daddy) by [sohzm](https://github.com/sohzm). The original project's live-listening, always-on architecture (screen/audio capture, Gemini Live, Groq, local models) has been replaced with an on-demand, single-provider design — see [How it works](#how-it-works) below — but the UI shell, window/overlay behavior, and general structure descend directly from that project.

Licensed under [GPL-3.0](LICENSE), same as upstream.

## How it works

A session captures **nothing** on its own. There is no microphone access, no system audio capture, and no screen recording. Responses happen only when you act:

- **Type a message** → answered by Gemini in a single call
- **Press the screenshot shortcut** → a frame is captured on demand and run through the question pipeline below

### The question pipeline

Screenshots don't go straight to one prompt. A [LangGraph](https://langchain-ai.github.io/langgraphjs/) graph classifies the question first, then routes it:

```
                    ┌─ MCQ ──────→ answer ────────────────────────────→ done
screenshot → classify
                    └─ coding ─┬→ web search (LeetCode/Codeforces/…) ─┐
                               └→ solve from scratch + edge cases ────┴→ merge → done
                                                                        (skipped if
                                                                         search found
                                                                         nothing)
```

- **Classification** uses a cheap model — it only decides coding vs multiple-choice.
- **Coding questions** run two calls in parallel: one searches for the problem online, one derives a solution independently from the screenshot's constraints, signature and edge cases.
- **Merge only runs when the search found something genuinely relevant.** In the common case where it doesn't, the independently derived solution is the answer, which roughly halves latency.
- **MCQs** skip all of that and take the fast path.

Run `npm start` and the terminal traces each stage — including whether the web reference actually changed the code or merely agreed with it.

### Debugger mode

That pipeline runs **once per question**. After it answers a coding question, the question switches to debugger mode.

This exists because asking again is worse than useless. With no new information the model just resamples, and the implicit "you were wrong" pressure makes it trade a nearly-correct solution for a differently-wrong one — 8/10 tests passing can become 3/10. So instead of re-rolling, you show it what actually happened: attach the judge output, the compiler error, or the failing test.

The failure is classified first, because these need genuinely different fixes:

| Class           | What it does                                                |
| --------------- | ----------------------------------------------------------- |
| `syntax_error`  | Mechanical fix only — the algorithm is not touched          |
| `runtime_error` | Guards the operation that threw, keeps the approach         |
| `wrong_answer`  | Minimal change against the failing case, keeps the approach |
| `all_wrong`     | Re-reads the problem and the I/O contract first             |
| `time_limit`    | The one class where the algorithm _must_ change             |
| `wrong_format`  | Output contract only — the algorithm is not touched         |
| `clarification` | Answers a question, changes no code                         |

The original problem screenshot stays pinned in context however many rounds it takes, so every fix is checked against the real constraints and signature.

### Screenshots: who decides what gets sent

Nothing is captured in the background. A frame is grabbed only when you send, and you can always make that choice yourself:

- `Ctrl/Cmd + Shift + A` — **attach** the current screen, up to 3. Nothing is sent yet, and you see each thumbnail first.
- `Ctrl/Cmd + Enter` — **send with a screenshot.** Sends what you attached, or captures one for you if you attached nothing.
- `Enter` — **send.** Sends attachments plus your text and never captures on its own, so text-only works.

Both keys reach the debugger once a question is in debugger mode. The only difference is whether a frame gets captured for you — not where the message goes.

## Features

- **On-demand only**: no ambient recording of any kind
- **Manual screenshots**: one frame grabbed at the moment you ask, never before
- **Question pipeline**: coding questions get web-search corroboration plus independent edge-case reasoning; MCQs take a fast path
- **Debugger mode**: after the one analysis, show it the judge output and get a targeted repair instead of a re-roll
- **Isolated questions**: each question is its own context, so question 3 never sees question 1
- **Model pickers**: choose the answer model and the classifier model separately
- **Models tab**: see exactly what your API key can access, with retired models flagged
- **Online Assessment focused**: prompts tuned for OA-style question answering
- **Custom context**: paste your résumé, job description, or notes to steer answers
- **Transparent overlay**: always-on-top, excluded from screen capture, positionable via keyboard
- **Click-through mode**: pass mouse events to the app underneath
- **Session history**: conversations and screen analyses saved locally
- **Cross-platform**: macOS, Windows, and Linux (kinda, dont use, just for testing rn)

## Setup

1. **Get a Gemini API Key**: Visit [Google AI Studio](https://aistudio.google.com/apikey)
2. **Install Dependencies**: `npm install`
3. **Run the App**: `npm start`

## Usage

1. Enter your Gemini API key in the main window
2. Pick the **Answer & search** model and the **Classifier** model
3. Add your context in Settings (résumé, job description, notes)
4. Click "Start Session"
5. Type a question, or press the screenshot shortcut to ask about what's on screen

## Models

Two models are configured on the home screen:

| Setting             | Default                 | What it does                                                                     |
| ------------------- | ----------------------- | -------------------------------------------------------------------------------- |
| **Answer & search** | `gemini-3.6-flash`      | Writes the answer, runs the web search, and replies to typed messages            |
| **Classifier**      | `gemini-3.5-flash-lite` | Only decides coding vs multiple-choice — an easy job, so a cheap model is enough |

The dropdowns list only models **verified by direct probing** to accept image input _and_ the `googleSearch` tool, since the pipeline needs both. That matters because the API advertises models it will not actually serve: as of August 2026 the entire `gemini-2.0` line and `gemini-3-pro-preview` are retired and return 404, while `gemini-2.5-pro` and `gemini-2.5-flash-lite` are closed to keys that didn't already have access.

Open the **Models** tab to see everything your own key can reach, with retirement dates and recommended replacements.

### Reasoning effort

Each stage sets an explicit `thinkingLevel` rather than inheriting the model's default (`gemini-3.6-flash` defaults to roughly `HIGH`, which cost ~30s per coding question). Classification runs at `MINIMAL`; every other stage runs at `LOW`.

Benchmarking on `gemini-3.6-flash` — grading by executing generated code against brute-force references over 200 random inputs per problem — found **no accuracy difference between any level**, while `HIGH` was 15× slower than `MINIMAL` and burned ~14,700 thought tokens per question. `LOW` is used rather than `MINIMAL` because the level is a ceiling, not a fixed spend: the model still scaled from 289 to 1,532 thought tokens as problems got harder, so `LOW` keeps headroom for problems harder than the benchmark set. See the comment above `THINKING` in `src/utils/pipeline.js`.

## Keyboard Shortcuts

- **Show all shortcuts**: `Ctrl/Cmd + /` - Toggle the shortcuts overlay (`Esc` also closes it)
- **Attach screenshot**: `Ctrl/Cmd + Shift + A` - Attach the current screen without sending (max 3)
- **New question**: `Ctrl/Cmd + N` - Fresh, isolated context
- **Previous / next question**: `Ctrl/Cmd + [` and `Ctrl/Cmd + ]`
- **Window Movement**: `Ctrl/Cmd + Arrow Keys` - Move window
- **Ask about screen**: `Ctrl/Cmd + Enter` - Capture a screenshot and ask
- **Click-through**: `Ctrl/Cmd + M` - Toggle mouse events
- **Close/Back**: `Ctrl/Cmd + \` - Close window or go back
- **Send Message**: `Enter` - Send text to AI

## Data storage

Everything is written as plain JSON under a single directory:

- macOS: `~/Library/Application Support/onlyfaang-config/`
- Windows: `%APPDATA%/onlyfaang-config/`
- Linux: `~/.config/onlyfaang-config/`

That holds your API key (`credentials.json`, unencrypted), preferences, keybinds, and one file per session under `history/`. Screenshots are never written to disk — they are sent to the API and discarded. Clear everything from Settings.

`preferences.json` carries a `preferencesVersion`. Because preferences are merged as `{...defaults, ...saved}`, a saved value always beats a changed default, so updates that need to reach existing installs run as a one-time migration at startup (see `migratePreferences` in `src/storage.js`) and stamp the version. Anything you change afterwards sticks.

## Dependencies

Runtime dependencies are `@google/genai`, `@langchain/langgraph`, `@langchain/core`, and `electron-squirrel-startup`. Everything else is build tooling and never ships inside the packaged app.

LangGraph is used purely for graph orchestration — state, routing, and the parallel fan-out/fan-in on the coding path. Model calls go directly through `@google/genai`, so tool config, structured output and streaming behave exactly as they do elsewhere in the app. There is no `@langchain/google-genai` dependency.

`package.json` carries an `overrides` block that forces patched versions of transitive build-time packages that Electron Forge 7.x still pins to vulnerable releases. Two of them are pinned deliberately rather than to the newest release:

- `brace-expansion` is held at the `1.x` line — `3.x`+ dropped the default CommonJS export that `minimatch@3` calls
- `@electron/asar` and `glob` keep `minimatch@3` for the same reason

`npm audit` reports 4 remaining high-severity findings, all from `image-size` reached through `appdmg` → `@electron-forge/maker-dmg`. There is no upstream fix; the affected code only parses the app icon at DMG-build time and is not present in the shipped app.

## Requirements

- Electron-compatible OS (macOS, Windows, Linux)
- Gemini API key
- Screen recording permission (only used at the moment you request a screenshot)

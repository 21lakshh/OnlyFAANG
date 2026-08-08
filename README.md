> [!NOTE]  
> Use latest MacOS and Windows version, older versions have limited support

An on-demand AI assistant that sits in a transparent overlay on your screen. You ask, it answers — nothing is captured until you do.

## Credits

OnlyFAANG is a fork of [`cheating-daddy`](https://github.com/sohzm/cheating-daddy) by [sohzm](https://github.com/sohzm). The original project's live-listening, always-on architecture (screen/audio capture, Gemini Live, Groq, local models) has been replaced with an on-demand, single-provider design — see [How it works](#how-it-works) below — but the UI shell, window/overlay behavior, and general structure descend directly from that project.

Licensed under [GPL-3.0](LICENSE), same as upstream.

## How it works

A session captures **nothing** on its own. There is no microphone access, no system audio capture, and no screen recording. Responses happen only when you act:

- **Type a message** → answered by Gemini
- **Press the screenshot shortcut** → a single frame is captured on demand and answered

## Features

- **On-demand only**: no ambient recording of any kind
- **Manual screenshots**: one frame grabbed at the moment you ask, never before
- **Model picker**: choose your Gemini model before the session starts
- **Multiple profiles**: Interview, Sales Call, Business Meeting, Presentation, Negotiation, Exam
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
2. Pick a model and a profile
3. Add your context in Settings (résumé, job description, notes)
4. Click "Start Session"
5. Type a question, or press the screenshot shortcut to ask about what's on screen

## Models

Selectable before each session:

| Model                    | Notes                                     |
| ------------------------ | ----------------------------------------- |
| `gemini-3.6-flash`       | Default. Balanced, cheaper than 3.5 Flash |
| `gemini-3.5-flash`       | Stable alternative                        |
| `gemini-3.5-flash-lite`  | Fastest, cheapest                         |
| `gemini-3.1-pro-preview` | Most capable (preview)                    |

All accept image input, so one choice covers both text and screenshots.

## Keyboard Shortcuts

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

## Requirements

- Electron-compatible OS (macOS, Windows, Linux)
- Gemini API key
- Screen recording permission (only used at the moment you request a screenshot)

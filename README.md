<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/banner-light.png">
    <img src="docs/assets/banner-light.png" alt="Qumo — Ask any page. Locally." width="100%">
  </picture>
</div>

<p align="center">
  <img alt="Brave MV3" src="https://img.shields.io/badge/Brave-MV3-475467?style=flat-square&logo=brave&logoColor=white">
  <img alt="WebGPU, on-device" src="https://img.shields.io/badge/WebGPU-on--device-475467?style=flat-square">
  <img alt="Local-first, no telemetry" src="https://img.shields.io/badge/local--first-no_telemetry-15803d?style=flat-square">
  <img alt="73 unit tests passing" src="https://img.shields.io/badge/tests-73_passing-15803d?style=flat-square">
</p>

**Qumo is a minimal Brave extension that reads the page you're on and answers
questions about it with a small language model running entirely on your Mac via
WebGPU.** Click the pinned toolbar icon, ask in a compact popup, and close it
when you're done. No account, no API key, no backend, no telemetry.

> **Status:** early `v0.1`, tested on Apple Silicon macOS with Brave and WebGPU.
> Benchmarks below are sample results from fixed test pages, not a guarantee of
> accuracy on unseen questions. See [Limits](#limits).

<p align="center">
  <img src="docs/assets/screenshot-light.png" width="224" alt="Qumo answering a question about the current page in light mode">
  &nbsp;&nbsp;
  <img src="docs/assets/screenshot-dark.png" width="224" alt="Qumo answering multiple-choice questions in dark mode">
  &nbsp;&nbsp;
  <img src="docs/assets/screenshot-models.png" width="224" alt="Qumo model and source panel">
</p>
<p align="center"><sub>Ask about the page · Solve MCQs in dark mode · Switch models and source</sub></p>

## Highlights

- **Native toolbar popup** — compact 360 px popup with a calm monochrome
  light/dark interface, collapsible model panel, and streaming replies.
- **Reads the page automatically** — uses selected text if present, otherwise
  the visible page text (Google Docs go through their text export). A context
  line shows exactly what was read.
- **Ask** — get a short, grounded answer about the page. Missing page facts
  return `Not in the page.` Clear general questions are answered briefly from
  the model's own knowledge.
- **MCQ** — one click answers multiple-choice questions as
  `number. option — short reason`, or `Unsure` when the page doesn't support an
  answer. Works with numbered question blocks and Google Forms-style ARIA
  radio/checkbox groups.
- **Auto** — answers every question found on the page (multiple-choice,
  fill-in-the-blank, short-answer) in page order.
- **Three local models** — **Qwen3.5 4B** (default, best accuracy), **Qwen3 4B**
  (faster), and **Qwen3 1.7B** (lightweight). Click the model name in the
  header to switch; the choice is remembered.
- **Bundled or download-once weights** — bundled builds copy model files into
  Brave's cache on first load with no network access; download-once builds fetch
  from Hugging Face once and cache locally.
- **Stays warm** — the model lives in an extension offscreen document, so it
  stays loaded when the popup closes and answers finish in the background.
- **Per-page history** — conversations are saved locally per page. **Clear**
  removes the current page's thread; **Stop** keeps the partial reply.

## Models

| Model | Best for | Weights | Speed\* | Fixed-quiz snapshot\* |
| --- | --- | --- | --- | --- |
| **Qwen3.5 4B** (default) | Best accuracy | ~2.27 GB | ~6.5–7.4 tok/s | 30/30 science quiz · 30/30 mixed benchmark |
| **Qwen3 4B** | Faster answers | ~2.17 GB | ~13–16 tok/s | 30/30 science quiz · 27/30 mixed benchmark |
| **Qwen3 1.7B** | Lightweight | ~934 MB | ~29 tok/s | 24/30 science quiz |

\* 30-question tests on fixed pages with recall-first quiz answering, measured on
an 8 GB Apple Silicon Mac. These are sample results, not an accuracy guarantee.
Check important answers.

## Requirements

- Brave on macOS with WebGPU enabled (tested on Apple Silicon; other GPUs vary).
- Node.js 20+ (tested with Node 24) to build from source.
- Disk: ~11 GB free for a fully bundled build with all three models (~5.4 GB
  in `dist/` plus ~5.4 GB when Brave copies them into cache), or ~33 MB for a
  download-once build plus the weights of the models you load.
- GPU memory: roughly 4 GB for a 4B model, roughly 1.4 GB for Qwen3 1.7B.

## Install

Qumo is loaded as an unpacked Manifest V3 extension built locally:

```sh
git clone https://github.com/wert-coder/qumo.git
cd qumo
npm install
npm run model:download -- all   # fetch all three models (~5.3 GB)
npm run build
```

Then load it in Brave:

1. Open `brave://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select the `dist/` folder.
4. Pin **Qumo** to the toolbar.

After changing code, run `npm run build` and click **Reload** for Qumo on
`brave://extensions`.

<details>
<summary>Smaller and single-model builds</summary>

```sh
# Bundle only the default model (Qwen3.5 4B, ~2.27 GB)
npm run model:download
npm run build

# Bundle one specific model by ID
npm run model:download -- Qwen3-4B-q4f16_1-MLC
npm run build

# Download-once build: no bundled weights (~33 MB)
QUMO_BUNDLE_MODEL=0 npm run build
```

The first build downloads the pinned WebAssembly runtimes for all three models
(~7.7 MB, ~6.9 MB, ~6.6 MB) into the gitignored `vendor/` folder and verifies
their SHA-256. With a bundled build, a model's files are copied into Brave's
cache the first time it loads with no network access. With a download-once
build, weights are downloaded from Hugging Face on first load and cached
locally. `QUMO_BUNDLE_MODEL=1` requires every model folder to be complete.

</details>

## Usage

1. Open a page. Optionally select text first to ask about the selection instead
   of the whole page.
2. Click the pinned **Qumo** icon. The popup reads the page and loads the model.
   The first load shows progress; later opens are fast.
3. **Ask:** type a question and press **Enter** or **Ask** (`Shift+Enter` for a
   new line). The reply streams in with token, speed, and time stats.
4. **MCQ / Auto:** click the mode pill. Answers appear automatically in the
   same page thread. Use **Answer** to rerun the current mode after the page
   changes.
5. **Switch models:** click the current model in the header to open the model
   panel. In a bundled build, the **Source** row switches between **Bundled**
   and **Download once** for the selected model. Switching reloads the model;
   your chat thread stays intact.
6. Press **Stop** during a long answer to keep the partial reply. Use **Read
   again** after changing the page or selection, and **Clear** to remove the
   page's history.
7. Close the popup with `Esc` or by clicking elsewhere. The model stays loaded,
   and any answer in progress finishes in the background.

## Privacy and permissions

- **On-device inference.** Models run in a Web Worker with WebGPU; there is no
  backend, API key, analytics, telemetry, or remote JavaScript.
- **Network only for weights when needed.** Bundled builds copy local files
  into Brave's cache without contacting Hugging Face. Download-once builds
  fetch weights from Hugging Face on first use.
- **Reading only on demand.** Page text is read when you open the popup or
  press **Read again**. Qumo does not inject UI into pages, highlight, add
  buttons, monitor browsing, or listen in the background.
- **Local data.** Page text, questions, answers, settings, and chat history
  stay on your machine. History is kept in extension local storage (at most 15
  pages, 24 messages each). Opening a Google Doc fetches its text export from
  Google inside the tab's own session.

| Permission | Why it's needed |
| --- | --- |
| `activeTab` | Read the current tab only after you click the toolbar icon. |
| `scripting` | Run the self-contained page-reading function in that tab. |
| `offscreen` | Keep the local model loaded and finish answers after the popup closes. |
| `storage` | Mirror the selected model and source settings. |

No host permissions (`<all_urls>` or similar) are requested.

## How it works

```mermaid
flowchart LR
    tab[Active tab] -->|"activeTab + scripting"| popup[Popup UI<br/>capture and render]
    popup -->|"runtime port"| offscreen[Offscreen document<br/>engine state and threads]
    offscreen --> worker[Web Worker<br/>WebLLM 0.2.89]
    worker --> gpu[WebGPU<br/>Qwen model]
    offscreen --> cache[(Brave local cache)]
```

The popup handles page capture and rendering over a named `chrome.runtime`
port. A hidden offscreen document owns the WebLLM worker, model lifecycle,
generation, and per-page threads so the model stays warm and in-flight answers
finish after the popup closes. Plain JavaScript, HTML, and CSS are bundled by
esbuild into `dist/`; there is no background service worker.

## Limits

- **Page size:** captured text is capped at **8,000 characters** for the
  4,096-token context. Longer pages are not chunked yet; the popup shows
  `Part of page · 8,000 of N chars`.
- **Accuracy:** local models can be wrong. Quiz-only pages are answered from
  the model's own knowledge (recall-first: options are hidden while the model
  answers, then matched back). Even a perfect fixed-benchmark score is not a
  guarantee on unseen questions.
- **Question extraction:** MCQ/Auto pick up numbered question blocks with
  lettered options or clear short-answer markers, plus ARIA radio/checkbox
  groups (Google Forms-style). Unnumbered custom layouts, native HTML radio
  inputs without ARIA roles, and questions inside iframes may be missed. Up to
  40 questions and 6 options each per run.
- **Routing:** Ask decides page vs. general with deterministic rules, not a
  second model call. Very short or ambiguous questions can go the wrong way.
- **Restricted pages:** browser-internal pages (`chrome://`, `brave://`,
  extension pages) and PDF viewers cannot be read and show
  `Can't read this page.` Ask still answers general questions there; MCQ and
  Auto are disabled.
- **Google Docs:** read through the tab's text export (`/u/N/` segments are
  preserved). Export failures and sign-in pages are reported as errors. The
  signed-in success path and a real Google sign-in redirect have not been
  browser-tested yet.
- **Bundle size:** bundled builds carry all three models (~5.4 GB in `dist/`).
  A download-once build is ~33 MB and needs network access for the first load
  of each model.
- **History:** capped at 15 pages, 24 messages per page, and 4,000 characters
  per stored message. Ask prompts include up to the last 3 complete Ask pairs
  with the same route.
- **Test coverage:** browser checks used Brave DevTools protocol on isolated
  profiles and accessibility automation in normal Brave, not a physical
  toolbar click. WebGPU speed varies by machine.

## Troubleshooting

- **WebGPU is not available:** use a recent Brave build and check `brave://gpu`.
- **First load is slow:** in a download-once build the first weight download
  runs once (~2.27 GB / ~2.17 GB / ~934 MB). In a bundled build the first load
  copies files from `dist/models/<modelId>/` into Brave's local cache. Progress
  shows in the popup; later opens use the cache. If a cached entry is missing,
  choose **Bundled** and press **Retry**.
- **The popup looks old or blank after rebuilding:** run `npm run build`, click
  **Reload** for Qumo on `brave://extensions`, and reopen the popup.
- **`Can't read this page.`:** the active tab is a browser-internal or viewer
  page. Switch to a normal web page; general questions still work.
- **`Not in the page.` for something visible:** check the context line. If it
  says `Part of page`, the text is past the 8,000-character cap.
- **A page thread looks stale:** click **Read again** to re-read the page;
  **Clear** deletes the thread for that page.

## Development

```sh
npm install
npm run model:download                          # Qwen3.5 4B (~2.27 GB)
npm run model:download -- all                   # all three models (~5.3 GB)
npm run build                                   # bundle extension into dist/
npm test                                        # Node unit tests (73)
```

`npm run build` validates each complete model folder against its
`tensor-cache.json`, copies it to `dist/models/<modelId>/`, and writes
`bundle.json`. `models/`, `dist/`, and `vendor/` are gitignored; do not commit
model weights or build output.

```
src/popup.*           Native popup: capture, history UI, modes, model panel
src/offscreen.*       Offscreen document: WebLLM worker, state, Stop, settings
src/worker.js         WebLLM worker handler with the local wasm model library
src/threads.js        Per-page chat-history helpers
src/page-capture.js   Selection/body/Google Docs capture, ARIA groups, truncation
src/prompt.js         Page, general, quiz, and recall prompts
src/router.js         Deterministic page-vs-general Ask routing
src/questions.js      Question/option extraction for MCQ/Auto
src/answer.js         Thinking-block stripping, option/recall mapping, formatting
src/models.js         Model metadata, bundle manifests, model/source choices
scripts/build.mjs     esbuild bundle, static assets, wasm, optional model bundle
scripts/fetch-model.mjs  Developer helper to populate models/
```

More detail:

- [`docs/PROGRESS.md`](docs/PROGRESS.md) — what was tested, how, and what wasn't
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — design decisions and tradeoffs
- [`docs/PLAN.md`](docs/PLAN.md) — phased roadmap
- [`CHANGELOG.md`](CHANGELOG.md) — user-visible changes

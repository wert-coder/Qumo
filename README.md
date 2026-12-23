# Page Notes

**Ask the page you're on — locally, from the Brave toolbar.**

Page Notes is a minimal Brave extension that reads the current page and answers
questions about it with a small language model running entirely on your Mac via
WebGPU. Click the pinned toolbar icon, ask in a compact popup, and close it when
you're done. No account, no API key, no backend, no telemetry.

> **Status:** early `v0.1`. Tested on Apple Silicon macOS with Brave and WebGPU.
> See [Limits](#limits) for what is and isn't covered yet.

## Features

- **Native toolbar popup** — a compact 360 px popup with a clean monochrome
  light/dark interface.
- **Automatic page reading** — captures selected text if present, otherwise the
  visible page text (Google Docs use their text export). A context line shows
  what was read.
- **Ask** — ask a question about the page and get a short, grounded answer. If
  the answer isn't there, it says `Not in the page.` General questions (math,
  general knowledge) are answered briefly from the model's own knowledge.
- **MCQ** — answers multiple-choice questions found on the page as
  `number. option — short reason`, or `Unsure` when the page doesn't support an
  answer. Reads numbered question blocks and Google Forms-style radio/checkbox
  groups. Quiz-only pages use a recall-first strategy: the model answers with
  the options hidden, then the answer is matched back to an option.
- **Auto** — answers all questions found on the page (multiple-choice,
  fill-in-the-blank, short-answer) in page order.
- **Three local models** — **Qwen3.5 4B** (default, best accuracy),
  **Qwen3 4B** (faster), and **Qwen3 1.7B** (lightweight). Click the current
  model in the header to open the model panel and switch; the choice is
  remembered.
- **Bundled or download-once weights** — bundled builds copy model files into
  Brave's cache on first load with no network access; download-once builds fetch
  from Hugging Face once and cache locally.
- **Stays warm** — the model lives in an extension offscreen document, so it
  stays loaded when the popup closes and answers finish in the background.
- **Per-page history** — conversations are saved locally per page. **Clear**
  removes the current page's thread.
- **Stop any time** — interrupt a long answer and keep the partial reply.

## Models

| Model | Best for | Download size | Speed | Test snapshot |
| --- | --- | --- | --- | --- |
| **Qwen3.5 4B** (default) | Best accuracy | ~2.27 GB | ~6.5–7.4 tok/s | 30/30 science quiz, 30/30 mixed benchmark |
| **Qwen3 4B** | Faster | ~2.17 GB | ~13–16 tok/s | 30/30 science quiz, 27/30 mixed benchmark |
| **Qwen3 1.7B** | Lightweight | ~934 MB | ~29 tok/s | 24/30 science quiz |

Benchmarks are 30-question tests on fixed pages (Google Forms science quiz and a
mixed-knowledge quiz) with recall-first answering. They are sample results, not
a guarantee of accuracy on unseen questions. Check important answers.

## Requirements

- Brave on macOS with WebGPU enabled (tested on Apple Silicon).
- Node.js 20+ (tested with Node 24) to build from source.
- Disk space: ~11 GB free for a full bundled build with all three models
  (~5.4 GB in `dist/` plus ~5.4 GB when Brave copies models into cache), or
  ~33 MB for a download-once build plus the model weights you load.
- GPU memory: roughly 4 GB for the 4B-class models, roughly 1.4 GB for
  Qwen3 1.7B.

## Install

```sh
git clone https://github.com/wert-coder/page-notes.git
cd page-notes
npm install
npm run model:download -- all   # downloads all three models (~5.3 GB)
npm run build
```

To bundle only the default model, run `npm run model:download` (Qwen3.5 4B,
~2.27 GB) instead of `-- all`, then `npm run build`. You can also download a
single model by ID:

```sh
npm run model:download -- Qwen3-4B-q4f16_1-MLC
```

For a small download-once build (no bundled weights, ~33 MB):

```sh
PAGE_NOTES_BUNDLE_MODEL=0 npm run build
```

Then load it in Brave:

1. Open `brave://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select the `dist/` folder.
4. Pin **Page Notes** to the toolbar.

After changing the code, run `npm run build` and click **Reload** for Page Notes
on `brave://extensions`.

The first build downloads three pinned WebAssembly runtimes into the gitignored
`vendor/` folder and verifies their SHA-256. With a bundled build, a model's
files are copied into Brave's local cache the first time it loads, with no
network needed. With a download-once build, weights are fetched from Hugging
Face on first load and cached locally.

## Usage

1. Open a normal web page. Optionally select some text first to ask about the
   selection instead of the whole page.
2. Click the pinned **Page Notes** icon. The popup reads the page and loads the
   model. The first load shows progress; later opens are fast.
3. **Ask:** type a question and press **Enter** or **Ask** (`Shift+Enter` for a
   new line). The reply streams in with token, speed, and time stats.
4. **MCQ / Auto:** click the **MCQ** or **Auto** pill. It answers automatically
   and stays in the same page thread. Click **Answer** to rerun the current mode
   after the page changes.
5. **Switch models:** click the current model name in the header to open the
   model panel. In a bundled build, the **Source** row switches between
   **Bundled** and **Download once** for the selected model. Switching reloads
   the model; your chat thread stays intact.
6. Press **Stop** during a long answer to keep the partial reply. Use **Read
   again** after changing the page or selection, and **Clear** to remove the
   page's history.
7. Close the popup with `Esc` or by clicking elsewhere. The model stays loaded,
   and any answer in progress finishes in the background.

## Privacy and permissions

- Model inference runs **locally** in a Web Worker with WebGPU.
- No backend, API key, analytics, telemetry, or remote JavaScript. The
  executable WebAssembly runtime is bundled in `dist/`.
- The only possible network requests are model weight downloads from Hugging
  Face when a **Download once** source has no cached copy. Bundled builds copy
  local files into Brave's cache without contacting Hugging Face.
- Page text is read only when you open the popup or press **Read again**. Page
  Notes does not inject UI into pages, highlight, add buttons, monitor
  browsing, or listen in the background.
- Page text, questions, answers, settings, and chat history stay on your
  machine. History is kept in the extension's local offscreen storage (at most
  15 pages, 24 messages each). Opening a Google Doc fetches its text export from
  Google inside the tab's own session.

| Permission | Why it's needed |
| --- | --- |
| `activeTab` | Read the current tab only after you click the toolbar icon. |
| `scripting` | Run the self-contained page-reading function in that tab. |
| `offscreen` | Keep the local model loaded and finish answers after the popup closes. |
| `storage` | Mirror the selected model and source settings. |

No host permissions (`<all_urls>` or similar) are requested.

## Limits

- **Page size:** captured text is capped at **8,000 characters** to fit the
  model's 4,096-token context. Longer pages are not chunked yet; the popup shows
  `Part of page · 8,000 of N chars`.
- **Accuracy:** local models can be wrong. On quiz-only pages, MCQ/Auto answer
  from the model's own knowledge and can still choose a wrong option or give a
  shaky reason. Recall-first scoring was 30/30 on the two test quizzes for
  Qwen3.5 4B, but that is not a guarantee for other questions.
- **Question extraction is conservative:** MCQ/Auto pick up numbered question
  blocks with lettered options or clear short-answer markers, plus ARIA
  radio/checkbox groups (Google Forms-style). Unnumbered custom layouts, native
  HTML radio inputs without ARIA roles, and questions inside iframes may be
  missed. Up to 40 questions and 6 options each are answered per run.
- **Routing is heuristic:** Ask decides page vs. general with deterministic
  rules, not a second model call. Very short or ambiguous questions can go the
  wrong way; rephrase if needed.
- **Restricted pages:** browser-internal pages (`chrome://`, `brave://`,
  extension pages) and PDF viewers cannot be read and show
  `Can't read this page.` Ask still answers general questions there; MCQ and
  Auto are disabled.
- **Google Docs:** read through the tab's text export (`/u/N/` segments are
  preserved). Export failures and sign-in pages are reported as errors. The
  signed-in success path and a real Google sign-in redirect have not been
  browser-tested yet.
- **Bundle and cache size:** a fully bundled build carries all three models
  (~5.4 GB in `dist/`) and copies each model into Brave's cache on first load
  (~2.27 GB / ~2.17 GB / ~934 MB). Switching **Model** or **Source** reloads
  the current model and is disabled while an answer is generating. In a
  download-once build the **Source** row is hidden and the first load of each
  model needs network access; the model panel remains available.
- **History:** capped at 15 pages, 24 messages per page, and 4,000 characters
  per stored message. Ask prompts include up to the last 3 complete Ask pairs
  with the same page/general route. **Clear** removes only the current page's
  thread.
- **No chunked summaries yet:** prompts ask for short bullets and the 8,000
  character cap applies.
- **Popup behavior:** as with any native popup, clicking outside or pressing
  `Esc` closes it. The model and history stay warm.
- **Test coverage:** browser checks used Brave's DevTools protocol on isolated
  profiles and accessibility automation in normal Brave, not a physical toolbar
  click. WebGPU support and speed vary by machine.

## Troubleshooting

- **WebGPU is not available:** use a recent Brave build and check
  `brave://gpu`; Page Notes needs WebGPU in a worker.
- **First load is slow:** in a download-once build the first weight download
  runs once (~2.27 GB / ~2.17 GB / ~934 MB). In a bundled build the first load
  of a model copies its files from `dist/models/<modelId>/` into Brave's local
  cache (no network). Progress shows in the popup; later opens use the browser
  cache. If a cached entry is missing, choose **Bundled** and press **Retry**.
- **The popup is blank or old after rebuilding:** run `npm run build`, click
  **Reload** for Page Notes on `brave://extensions`, and reopen the popup.
- **`Can't read this page.`:** the active tab is a browser-internal or viewer
  page that doesn't allow scripts. Switch to a normal web page; general
  questions still work.
- **`Not in the page.` for something visible:** check the context line. If it
  says `Part of page`, the text is past the 8,000-character cap.
- **A page thread looks stale:** click **Read again** to re-read the page;
  **Clear** deletes the thread for that page.
- **Start over after a model error:** click **Retry** in the popup. The offscreen
  engine reloads from the local cache and history is kept.

## Development

```sh
npm install
npm run model:download                          # Qwen3.5 4B (~2.27 GB)
npm run model:download -- all                   # all three models (~5.4 GB)
npm run model:download -- Qwen3-1.7B-q4f16_1-MLC  # one model (~934 MB)
npm run build                                   # bundle extension into dist/
npm test                                        # Node unit tests (73)
```

`npm run build` copies each complete model folder from `models/<modelId>/` into
`dist/models/<modelId>/` and writes a `bundle.json` manifest. Use
`PAGE_NOTES_BUNDLE_MODEL=0 npm run build` for the download-once variant (~33 MB)
or `=1` to require every model folder. `models/`, `dist/`, and `vendor/` are
gitignored; do not commit model weights or build output.

The extension is plain JavaScript, HTML, and CSS bundled with esbuild into
`dist/`. `@mlc-ai/web-llm` is pinned to `0.2.89`.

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

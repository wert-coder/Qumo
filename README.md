# Page Notes

**Ask the page you're on — locally, from the Brave toolbar.**

Page Notes is a minimal Brave extension that reads the current page and answers
questions about it with a small language model running entirely on your computer
via WebGPU. Click the pinned toolbar icon, get a compact popup, and ask right
there. No account, no API key, no backend, and no telemetry.

> **Status:** early `v0.1` build. Tested in isolated headless Brave profiles on
> Apple Silicon macOS; see [Limits](#limits) and
> [`docs/PROGRESS.md`](docs/PROGRESS.md) for exactly what was and wasn't tested.

## What it does

- **Opens right under the toolbar icon.** A native, toolbar-anchored popup
  (360 px wide, flat monochrome light/dark UI) — never a separate window.
- **Reads the page for you.** On open it takes your selected text if there is
  one, otherwise the page's visible text (Google Docs go through their text
  export). A context line shows what was read: `Page · N chars`,
  `Selection · N chars`, `Part of page · 8,000 of N chars`, or an error. Use
  **Read again** after changing the page or selection.
- **Ask.** Type a short question and get a short answer from the page. If the
  answer isn't there, it says `Not in the page.` Clearly general questions
  (arithmetic, general knowledge) are routed to the model's own knowledge and
  answered briefly, without losing page grounding for page questions.
- **MCQ.** One click answers the multiple-choice questions on the page: question
  number, option, and a one-line reason from the page — or "Unsure" when the
  page doesn't support an answer. If there are no MCQs, it says
  `No MCQs found on this page.`
- **Auto.** One click answers all questions on the page (multiple-choice,
  fill-in-the-blank, short-answer) in page order. If there are no questions, it
  says `No questions found on this page.`
- **Stays warm.** The model lives in a local extension context and is **not
  unloaded when the popup closes**. Reopening the popup on the same page is
  quick and shows `model warm`.
- **Keeps your place.** Chat history is stored locally per page, so reopening
  the popup restores the conversation. An answer that is still generating when
  you close the popup finishes in the background and is saved. **Clear** removes
  the current page's history.
- **Stop when you want.** Interrupt a long answer at any time; the partial text
  stays.

### Modes

| Mode | What it does | Needs page text? |
| --- | --- | --- |
| **Ask** | Answers your typed question in a short reply. Page and general questions are routed deterministically; follow-ups use recent same-topic Ask history. | Optional — general questions work on restricted pages too |
| **MCQ** | Finds multiple-choice questions, then answers each one from page facts as `number. option — one-line reason` (or `Unsure`). | Yes |
| **Auto** | Answers every question found on the page, in page order, briefly from page facts. | Yes |

Clicking **MCQ** or **Auto** switches mode and starts answering right away. If
the model is still loading, the request waits and runs as soon as it is ready.
Questions are extracted from numbered blocks on the page; MCQ/Auto do not call
the model when none are found. A single **Answer** button reruns the current
mode after a page change.

## Requirements

- Brave on macOS (tested on Apple Silicon) with WebGPU enabled.
- Node.js 20+ (tested with Node 24) for building from source.
- About 1 GB of free disk space for the model cache, plus room for `dist/` and
  the build-time wasm cache.
- Roughly 2 GB of GPU memory for the default 1.7B model.

## Install

```sh
cd ~/Projects/page-notes
npm install
npm run build
```

Then load it in Brave:

1. Open `brave://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select the `dist/` folder in the project.
4. Pin **Page Notes** to the toolbar.

After changing the code, run `npm run build` and click the reload button for
Page Notes on `brave://extensions`.

The first build downloads a pinned 6.3 MB WebAssembly runtime into the
gitignored `vendor/` folder and verifies its SHA-256. The first time the model
loads, its weights (~1 GB) are downloaded from Hugging Face and cached by
Brave. After that the model loads from the local cache.

## Use

1. Open any normal web page. Optionally select a paragraph first — Page Notes
   answers about the selection instead of the whole page.
2. Click the pinned **Page Notes** icon. The popup opens, reads the page, and
   starts the local model.
3. On the first run, watch the progress bar while the model weights download
   and load. Later opens show `model warm` almost immediately.
4. **Ask:** type a question and press **Enter** or **Ask**
   (`Shift+Enter` for a new line). The reply streams in with compact token,
   speed, and time stats.
5. **MCQ / Auto:** click the **MCQ** or **Auto** pill. It answers automatically,
   and the conversation stays in the same page thread.
6. Press **Stop** during a long answer to keep the partial reply.
7. Close the popup by clicking elsewhere or pressing `Esc`. The model stays
   loaded, and any answer in progress finishes in the background.
8. Reopen the popup on the same page: your chat history is restored and the
   model is still warm. Use **Clear** to delete that page's history.

## Performance on the test machine

Measured in an isolated headless Brave profile on Apple Silicon with the model
already cached:

- Model ready on the first popup after Brave launch: **~1.9 s** (popup ready
  in 2.3 s including capture).
- Reopening a closed popup with restored history: **~0.35 s** (`model warm`).
- Short answers: **~26–31 tok/s** decode, roughly **1–3 s** end to end.
- A 3-question MCQ took **~5.3 s**; a 2-question mixed Auto page **~2.5 s**.
- An answer started before closing the popup finished in the background and was
  saved.

Your numbers will vary with the Mac, Brave version, page length, and answer
length. The first-ever model download is roughly 900 MB and depends on your
network; later launches use the local cache.

## Privacy and permissions

- Model inference happens **locally** in a Web Worker with WebGPU.
- There is no backend, no API key, no analytics, no telemetry, and no remote
  JavaScript. The executable WebAssembly runtime is bundled in `dist/`.
- The only network requests are first-use model weight downloads from Hugging
  Face, controlled by the extension CSP.
- Page text is read only when you open the popup or press **Read again**.
  Page Notes does not inject UI into pages, highlight, add buttons, monitor
  browsing, or listen in the background.
- Captured page text, questions, and answers stay on your machine. Chat history
  is kept in the extension's local offscreen storage (at most 15 pages, 24
  messages each) and is never uploaded. Opening a Google Doc fetches its text
  export from Google inside the tab's own session.

| Permission | Why it's needed |
| --- | --- |
| `activeTab` | Read the current tab only after you click the toolbar icon. |
| `scripting` | Run the self-contained page-reading function in that tab. |
| `offscreen` | Keep the local model loaded and finish answers after the popup closes. |
| `storage` | Reserved for extension settings; chat history itself uses offscreen `localStorage`. |

No host permissions (`<all_urls>` or similar) are requested.

## Limits

- **Page size:** captured text is capped at **8,000 characters** to fit the
  model's 4,096-token context. Longer pages are not chunked yet; the popup says
  `Part of page · 8,000 of N chars`.
- **One model:** only `Qwen3-1.7B-q4f16_1-MLC` is available in this build. The
  4B option is planned for a later phase. A 1.7B model can be wrong, especially
  on obscure general knowledge; check important answers.
- **Routing is heuristic:** Ask decides page vs general with deterministic
  lexical rules, not a second model call. Very short or ambiguous questions can
  be treated as page questions (and reply `Not in the page.`) or general
  questions; rephrase if the route is clearly wrong.
- **Question extraction is conservative:** MCQ/Auto only pick up numbered
  question blocks (`1.`, `1)`, `Q1`) with lettered options or clear
  short-answer markers. Unnumbered or unusual layouts may be missed.
- **Summaries:** prompts ask for 2–4 short bullets, but the small model may
  answer with a short sentence or put the bullets on one line instead.
- **Restricted pages:** browser-internal pages (`chrome://`, `brave://`,
  extension pages) and PDF viewers cannot be read and show
  `Can't read this page.` Ask still answers general questions there; MCQ and
  Auto are disabled.
- **Google Docs:** read through the tab's text export (`/u/N/` segments are
  preserved). Export failures and sign-in pages are reported as errors. The
  signed-in success path and a real Google sign-in redirect have not been
  browser-tested yet; export URL handling and error classification are unit
  tested, and a missing-document HTTP 404 was observed in Brave.
- **History:** capped at 15 pages, 24 messages per page, and 4,000 characters
  per stored message. Ask prompts include up to the last 3 complete Ask pairs
  with the same page/general route. History lives in the offscreen document's
  local storage; if the browser discards the offscreen document, the next popup
  recreates it and restores history from storage. **Clear** removes only the
  current page's thread.
- **No chunked summaries yet:** prompts ask for short bullets and the 8,000
  character cap applies.
- **Popup closes normally:** as with any native popup, clicking outside or
  pressing `Esc` closes it. The difference is that the model and history stay
  warm.
- WebGPU support and speed vary by machine. Browser checks used Brave's DevTools
  protocol on isolated profiles, not a physical toolbar click; see
  [`docs/PROGRESS.md`](docs/PROGRESS.md).

## Development

```sh
npm install
npm run build   # bundle popup, offscreen engine, worker; copy static files + wasm
npm test        # Node unit tests
```

The extension is plain JavaScript, HTML, and CSS bundled with esbuild into
`dist/`. `@mlc-ai/web-llm` is pinned to `0.2.89`.

```
src/popup.*        Native popup: capture, history UI, Ask/MCQ/Auto controls
src/offscreen.*    Hidden document that owns the WebLLM worker, state, Stop
src/worker.js      WebLLM worker handler with the local wasm model library
src/threads.js     Pure per-page chat-history helpers
src/page-capture.js  Selection/body/Google Docs capture and classification
src/prompt.js      Page, general, and single-question prompts + history selection
src/router.js      Deterministic page-vs-general Ask routing
src/questions.js   Deterministic question/option extraction for MCQ/Auto
src/answer.js      Hides WebLLM's empty thinking block; formats answer lines
src/models.js      Pinned model metadata
```

More detail:

- [`AGENTS.md`](AGENTS.md) — project rules and architecture
- [`docs/PROGRESS.md`](docs/PROGRESS.md) — what was tested, how, and what wasn't
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — design decisions and tradeoffs
- [`docs/PLAN.md`](docs/PLAN.md) — phased roadmap
- [`CHANGELOG.md`](CHANGELOG.md) — user-visible changes

## Troubleshooting

- **WebGPU is not available:** use a recent Brave build and check
  `brave://gpu`; Page Notes needs WebGPU in a worker.
- **First load is slow:** the ~1 GB weight download runs once. Progress shows
  in the popup; later opens come from the browser cache.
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

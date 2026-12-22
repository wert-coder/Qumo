# Page Notes

**Ask the page you're on — locally, from the Brave toolbar.**

Page Notes is a minimal Brave extension that reads the current page and answers
questions about it with a small language model running entirely on your computer
via WebGPU. Click the pinned toolbar icon, get a compact popup, and ask right
there. No account, no API key, no backend, and no telemetry.

> **Status:** early `v0.1` build. Tested in isolated headless Brave profiles and
> reloaded in normal Brave on Apple Silicon macOS; see [Limits](#limits) and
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
- **MCQ.** One click answers the multiple-choice questions on the page:
  question number, option, and a short reason — or "Unsure" when the page
  doesn't support an answer. It reads numbered quiz blocks and Google
  Forms-style radio/checkbox groups. When a quiz page has no facts outside its
  questions, answers come from the model's own knowledge and never claim the
  page supplied them. If there are no MCQs, it says
  `No MCQs found on this page.`
- **Auto.** One click answers all questions on the page (multiple-choice,
  fill-in-the-blank, short-answer) in page order, using the same quiz fallback
  when the page has no reference facts. If there are no questions, it says
  `No questions found on this page.`
- **Stays warm.** The model lives in a local extension context and is **not
  unloaded when the popup closes**. Reopening the popup on the same page is
  quick and shows `model warm`.
- **Two local models.** **Qwen3 4B** is the default for better accuracy;
  **Qwen3 1.7B** is available as a lighter, faster fallback. Switch between
  them at any time in the compact **Model** row; the choice is remembered.
- **Loads locally, with a choice of source.** A build can include model files
  for each model in `dist/models/<modelId>/` (**Bundled**) or fetch them from
  Hugging Face on first use and cache them (**Download once**). When the
  selected model is bundled, a compact **Source** row lets you switch between
  **Bundled** and **Download once**; bundled files are copied into Brave's
  local cache once, so later launches load offline.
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
| **MCQ** | Finds multiple-choice questions, then answers each one as `number. option — short reason` (or `Unsure`), from page facts or the model's own knowledge on quiz-only pages. | Yes |
| **Auto** | Answers every question found on the page, in page order, briefly, with the same quiz fallback. | Yes |

Clicking **MCQ** or **Auto** switches mode and starts answering right away. If
the model is still loading, the request waits and runs as soon as it is ready.
Questions are extracted from numbered blocks and from ARIA radio/checkbox
groups such as Google Forms; MCQ/Auto do not call the model when none are
found. A single **Answer** button reruns the current mode after a page change.

## Requirements

- Brave on macOS (tested on Apple Silicon) with WebGPU enabled.
- Node.js 20+ (tested with Node 24) for building from source.
- Disk space: about 6 GB free for a fully bundled build with both models
  (~3.1 GB in `dist/` plus ~3.0 GB when Brave copies them into local cache),
  or about 26 MB for a download-once build plus ~2.17 GB (4B) or ~934 MB (1.7B)
  of cache once loaded.
- GPU memory: roughly 3.5 GB for the default 4B model, or roughly 1.4 GB for
  the lighter 1.7B model. Bundled 4B was tested on an 8 GB Apple Silicon Mac.

## Install

```sh
cd ~/Projects/page-notes
npm install
npm run build
```

`npm run build` bundles every complete model folder under `models/<modelId>/`
(`Qwen3-4B-q4f16_1-MLC`: 77 files, ~2.17 GB; `Qwen3-1.7B-q4f16_1-MLC`: 33
files, ~934 MB). To populate `models/` on another machine, run
`npm run model:download` (defaults to 4B), or `npm run model:download -- all`
for both. Use `PAGE_NOTES_BUNDLE_MODEL=0 npm run build` to force the smaller
(~26 MB) download-once build; `PAGE_NOTES_BUNDLE_MODEL=1` requires every model
folder to be complete. A present model folder with a missing shard fails the
build.

Then load it in Brave:

1. Open `brave://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select the `dist/` folder in the project.
4. Pin **Page Notes** to the toolbar.

After changing the code, run `npm run build` and click the reload button for
Page Notes on `brave://extensions`.

The first build downloads the pinned WebAssembly runtimes for both models
(~6.3 MB and ~6.6 MB) into the gitignored `vendor/` folder and verifies their
SHA-256. With a bundled build, the selected model's files in
`dist/models/<modelId>/` are copied into Brave's local cache the first time
that model loads (no network needed). With a download-once build, the weights
(~2.17 GB for 4B, ~934 MB for 1.7B) are downloaded from Hugging Face on first
load and cached by Brave. After that the model loads from the local cache in
either build.

## Use

1. Open any normal web page. Optionally select a paragraph first — Page Notes
   answers about the selection instead of the whole page.
2. Click the pinned **Page Notes** icon. The popup opens, reads the page, and
   starts the local model.
3. On the first run, watch the progress bar while the model loads (and, in a
   download-once build, downloads). Later opens show `model warm` almost
   immediately. Use the **Model** row to switch between **Qwen3 4B** (default,
   more accurate) and **Qwen3 1.7B** (lighter, faster). In a bundled build, the
   **Source** row switches **Bundled** / **Download once** for the selected
   model. Switching reloads the model and is remembered; after the bundled
   files are in Brave's cache, both sources load from the local cache.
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

Measured in an isolated headless Brave profile on Apple Silicon (the 4B
default and the 1.7B fallback):

- Bundled build with both models, first 4B load (1.7B already cached): popup
  **Ready in 10.4 s** including copying all 77 bundled 4B files (~2.17 GB) into
  Brave's cache; engine `loaded in 5.6 s`; **no Hugging Face requests**
  observed. The cache then held both models (110 Hugging Face entries; storage
  estimate ~3.25 GB).
- Later 4B loads from cache: engine **3.0–3.7 s**; warm popup reopen **~0.58 s**
  (`model warm`). Cached 1.7B loads took **~1.7–1.9 s**.
- Switching **Model** from 4B to 1.7B and back reloaded in **1.9 s** and
  **3.0 s**; switching **Source** from Bundled to Download once and back
  reloaded in **3.1 s** and **3.2 s**. Choices persisted after reopening the
  popup, with the thread intact.
- Short answers: 4B decodes at about **15 tok/s**; 1.7B at about **27–31 tok/s**,
  roughly 1–3 s end to end.
- A 30-question Google Forms science quiz: 4B answered all 30 in **~90–107 s**
  (about 3–3.6 s per question; 545–623 tokens) with clean numbered output and
  **26/30 correct**. The lighter 1.7B answered the same quiz in **~37–41 s** with
  **19/30 correct**. The four 4B misses were knowledge errors, so treat quiz
  answers as a first pass, not an answer key.
- Earlier 1.7B checks: a 3-question MCQ took **~5.3 s**; a 2-question mixed
  Auto page **~2.5 s**. An answer started before closing the popup finished in
  the background and was saved.

Your numbers will vary with the Mac, Brave version, page length, and answer
length. A download-once build's first-ever 4B download is roughly 2.17 GB
(1.7B: ~934 MB) and depends on your network; later launches use the local
cache.

## Privacy and permissions

- Model inference happens **locally** in a Web Worker with WebGPU.
- There is no backend, no API key, no analytics, no telemetry, and no remote
  JavaScript. The executable WebAssembly runtime is bundled in `dist/`.
- The only possible network requests are model weight downloads from Hugging
  Face when the **Download once** source has no cache yet. A bundled build
  copies its local files into Brave's cache without contacting Hugging Face.
  The extension CSP allows only `'self'` and Hugging Face hosts.
- Page text is read only when you open the popup or press **Read again**.
  Page Notes does not inject UI into pages, highlight, add buttons, monitor
  browsing, or listen in the background.
- Captured page text, questions, answers, the selected model, and the
  model-source setting stay on your machine. Chat history is kept in the
  extension's local offscreen storage (at most 15 pages, 24 messages each) and
  is never uploaded. Opening a Google Doc fetches its text export from Google
  inside the tab's own session.

| Permission | Why it's needed |
| --- | --- |
| `activeTab` | Read the current tab only after you click the toolbar icon. |
| `scripting` | Run the self-contained page-reading function in that tab. |
| `offscreen` | Keep the local model loaded and finish answers after the popup closes. |
| `storage` | Save the selected model and source (`modelId`, `modelSource`); chat history uses offscreen `localStorage`. |

No host permissions (`<all_urls>` or similar) are requested.

## Limits

- **Page size:** captured text is capped at **8,000 characters** to fit the
  model's 4,096-token context. Longer pages are not chunked yet; the popup says
  `Part of page · 8,000 of N chars`.
- **Two models:** **Qwen3 4B** (default) is more accurate but slower and needs
  about 3.5 GB of GPU memory; **Qwen3 1.7B** is lighter (~1.4 GB) and faster but
  less accurate. Even 4B can be wrong: on the 30-question science quiz it
  scored 26/30 (1.7B scored 19/30), missing four facts. Check important
  answers. On quiz-only pages (for example a Google Form with no facts),
  MCQ/Auto answer from the model's own knowledge and can still choose a wrong
  option or give a shaky reason.
- **Bundle and cache size:** a fully bundled build carries both models (~3.1 GB
  in `dist/`) and copies each model into Brave's cache the first time it loads
  (~2.17 GB for 4B, ~934 MB for 1.7B, once per model). Switching **Model** or
  **Source** reloads the current model and is disabled while an answer is
  generating. In a download-once build the **Source** row is hidden and the
  first load of each model needs network access to Hugging Face; the **Model**
  row remains available.
- **Routing is heuristic:** Ask decides page vs general with deterministic
  lexical rules, not a second model call. Very short or ambiguous questions can
  be treated as page questions (and reply `Not in the page.`) or general
  questions; rephrase if the route is clearly wrong.
- **Question extraction is conservative:** MCQ/Auto pick up numbered question
  blocks (`1.`, `1)`, `Q1`) with lettered options or clear short-answer
  markers, plus ARIA radio/checkbox groups (Google Forms-style). Unnumbered
  custom layouts, native HTML radio inputs without ARIA roles, and questions
  inside iframes may be missed. Up to 40 questions and 6 options each are
  answered per run.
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
npm run model:download                          # populate models/Qwen3-4B... (~2.17 GB)
npm run model:download -- all                   # populate both models (~3.1 GB)
npm run model:download -- Qwen3-1.7B-q4f16_1-MLC  # populate only 1.7B (~934 MB)
npm run build           # bundle popup, offscreen engine, worker, wasm; include present models
npm test                # Node unit tests
```

`npm run build` copies each complete model folder from `models/<modelId>/`
into `dist/models/<modelId>/` and writes `dist/models/<modelId>/bundle.json`.
Use `PAGE_NOTES_BUNDLE_MODEL=0 npm run build` to build the download-once variant
(~26 MB; both wasm libraries included) or `=1` to require every model folder.
The build fails clearly if a present `models/<modelId>/` folder is incomplete.
`models/`, `dist/`, and `vendor/` are gitignored; do not commit model weights or
build output.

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
src/models.js      Pinned model metadata, per-model bundle manifest, model/source choices
scripts/build.mjs   esbuild bundle, static assets, wasm and optional model bundle
scripts/fetch-model.mjs  Optional developer helper to populate models/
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
- **First load is slow:** in a download-once build the first weight download
  runs once (~2.17 GB for 4B, ~934 MB for 1.7B). In a bundled build the first
  load of a model copies its files from `dist/models/<modelId>/` into Brave's
  local cache (no network): ~2.17 GB for 4B or ~934 MB for 1.7B. Progress shows
  in the popup; later opens come from the browser cache. If a cached entry is
  missing, choose **Bundled** and press **Retry** to copy it from `dist/`
  again.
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

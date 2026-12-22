# Page Notes

Page Notes is a small Brave extension that runs a language model locally. Click
its toolbar icon and a compact popup opens anchored to the toolbar. It
automatically reads the current page, lets you ask a short question, and shows
a short answer right in the popup. The model runs on your machine with WebGPU;
there is no server, API key, or analytics.

**Current status: Phase 1 rework.** The native toolbar popup, automatic page
capture (selected text or page text, plus Google Docs text export), partial-read
notice, **Read again**, concise page-grounded answers, general questions when a
page cannot be read, model progress, and Stop are implemented and tested on
`phase-1-model`. It is waiting for user confirmation before merge to `main` and
tag `v0.1`. Long-page chunking, structured summary/MCQ modes, settings, and the
final logo arrive in later phases; the prompt already asks for short bullets
and MCQ option/one-line reason when asked.

In isolated Brave profiles on Apple Silicon (headless and visible), cached
model loads took about **2.2–4.0 s** per popup open and short answers ran at
roughly **12–22 tok/s** decode. The first load including the ~900 MB Hugging
Face weight download took 323 s, measured before the popup rework with the same
model and worker code. The toolbar action was triggered through Brave's DevTools
protocol rather than a physical mouse click.

## Requirements

- Brave on Apple Silicon macOS with WebGPU available.
- Node.js 20 or newer (tested with Node 24).
- About 1 GB of free space for the model cache, plus room for `dist/` and the
  build-time wasm cache.
- Enough unified memory for a 1.7B model (roughly 2 GB of GPU memory for the
  model itself).

## Install

```sh
cd ~/Projects/page-notes
npm install
npm run build
```

Then:

1. Open `brave://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose the `dist/` folder inside the project.
4. Pin Page Notes to the toolbar for quick access.

After changing the code, run `npm run build` again and click the reload button
for Page Notes on `brave://extensions`.

The first build downloads a pinned 6.3 MB WebAssembly runtime library into
`vendor/` and verifies its SHA-256. The first model load downloads model weights
from Hugging Face. Both are one-time steps; later runs use local caches.

## Use

1. Open a normal web page in Brave. If you select text first, Page Notes asks
   about that selection instead of the whole page.
2. Click the pinned Page Notes toolbar icon. The native extension popup opens
   anchored to the toolbar.
3. Page Notes reads the page as soon as the popup opens. The context line shows
   `Page · N chars`, `Selection · N chars`, `Part of page · 8,000 of N chars`, or
   an error. Use **Read again** after changing the selection or page content.
4. Wait for **Ready**. The first run shows download progress; later opens show
   loading progress and the measured load time.
5. Type a question and press **Ask** or Enter (Shift+Enter adds a newline). The
   answer streams in the popup with token, decode-speed, and total-time stats.
   For page questions it answers briefly from the captured page, or says
   `Not in the page.`
6. Press **Stop** to interrupt generation. The partial answer stays and you can
   ask another question.
7. Click elsewhere or press Esc to close the popup, as with any browser popup.
   Closing unloads the model from memory; opening it again re-reads the page and
   loads the model from the local browser cache, without re-downloading weights.

## Limits

- The captured page text is capped at **8,000 characters** in this build to fit
  the model's 4,096-token context. When the page is longer, the context line
  says `Part of page · 8,000 of N chars`; long pages are not chunked yet.
- Only the latest answer is shown; there is no conversation history yet.
- Page capture uses `activeTab` and `scripting`. Browser-internal pages
  (`chrome://`, `brave://`, extension pages) and PDF viewer pages cannot be read
  and show `Can't read this page.` Google Docs are read through the tab's text
  export; PDFs, images, and screenshots are out of scope.
- Google Docs: export URL construction (including `/u/N/` segments) and
  sign-in/HTML error classification are unit-tested, and a browser test observed
  the HTTP 404 export error for a missing document. A real signed-in document
  and a real Google sign-in redirect have not been tested in the browser yet.
- General questions are answered when no page text is available; questions
  about the page say the page cannot be read. A fresh first-run weight download
  was not repeated after the popup rework (the 323 s measurement was with the
  earlier window UI and the same worker/model code); cached loads were verified
  on the popup build.
- The model can be wrong. Only `Qwen3-1.7B-q4f16_1-MLC` is available now; the
  4B option is planned for Phase 5.
- Summaries ask for short bullets and MCQs for option plus one-line reason in
  the prompt, but chunked long-page summaries and structured MCQ formatting are
  not implemented or browser-tested yet.
- WebGPU support and performance vary by browser and machine. This build has
  been checked in isolated headless and visible Brave profiles on the target
  Apple Silicon Mac; a physical toolbar click and human confirmation are still
  pending.
- No automated browser harness is committed. Browser behavior is checked
  manually or via DevTools protocol in isolated profiles and recorded in
  `docs/PROGRESS.md`.

## Privacy

- Model inference happens locally in a Web Worker with WebGPU.
- There is no backend, no API key, no analytics, no telemetry, and no remote
  JavaScript.
- Page text is read only when you open the popup or press **Read again**, using
  Brave's `activeTab` access. Page Notes does not inject UI into pages,
  highlight, add buttons, monitor browsing, or run in the background.
- On first use, model weights are downloaded from Hugging Face and cached by
  the browser. The executable WebAssembly runtime is bundled in `dist/`; it is
  not fetched at runtime.
- Captured page text and your questions are processed on-device by the local
  model and are not sent to any server by Page Notes. Opening a Google Doc
  fetches its text export from Google inside the tab's session.

## Development

```sh
npm run build   # recreate dist/
npm test        # Node unit tests
```

See `AGENTS.md` for project rules and layout, `docs/PLAN.md` for phases and
acceptance checks, `docs/PROGRESS.md` for what has actually been tested, and
`docs/DECISIONS.md` for design decisions.

## Troubleshooting

- **WebGPU is not available:** use a recent Brave build and check
  `brave://gpu`. Page Notes needs WebGPU in a worker.
- **First load is slow:** the 1.7B model weights are large. Watch the progress
  text; later loads come from the browser cache.
- **The toolbar icon opens nothing or the popup is blank:** rebuild with
  `npm run build`, click the reload button for Page Notes on
  `brave://extensions`, and click the icon again. Rebuilt bundles may keep
  serving from an old isolated test profile's HTTP/code cache until the
  extension is reloaded or that cache is cleared.
- **`Can't read this page.`:** the active tab is a browser-internal or viewer
  page that does not allow scripts. Switch to a normal web page.
- **`Not in the page.` for something you can see:** check the context line. If
  it says `Part of page`, the text may be after the 8,000-character cap.
- **Reopening the popup loads the model again:** native popups unload when they
  close, so reopening reloads from the local cache after a few seconds.

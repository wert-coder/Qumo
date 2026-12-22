# Page Notes

Page Notes is a small Brave extension that runs a language model locally. Click
the toolbar icon to open a compact window, ask a question, and read the answer.
The model runs on your machine with WebGPU; there is no server, API key, or
analytics.

**Current status: Phase 1.** Only typed questions are supported. The Phase 1
implementation is complete and tested on `phase-1-model`; it is waiting for
user confirmation before merge and tag `v0.1`. Page reading, summaries, and
MCQs arrive in later phases.

In an isolated Brave profile on Apple Silicon (headless and visible), the first
load including the Hugging Face weight download took 323 s, cached loads took
about 2.3–5.9 s, and short answers ran at roughly 13.6–25.8 tok/s decode. The
340×440 popup, Stop, Esc, toolbar action reuse, and no-reload behavior were
exercised in the visible profile; the toolbar action was triggered through
Brave's DevTools protocol rather than a physical mouse click.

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
4. Pin Page Notes if you want quick access to the toolbar icon.

After changing the code, run `npm run build` again and click the reload button
for Page Notes on `brave://extensions`.

The first build downloads a pinned 6.3 MB WebAssembly runtime library into
`vendor/` and verifies its SHA-256. The first model load downloads model weights
from Hugging Face. Both are one-time steps; later runs use local caches.

## Use

1. Open a normal web page in Brave.
2. Click the Page Notes toolbar icon. A separate window opens.
3. Wait for **Model ready**. The status shows download/loading progress and the
   measured load time.
4. Type a question and press **Ask** (or Enter; Shift+Enter adds a newline).
5. Press **Stop** to interrupt generation. Press Esc to minimize the window.
6. Click the toolbar icon again to focus the same window. The model is not
   reloaded while the window stays open.

Closing the window unloads the model. Reopening it loads the model again from
the local browser cache, without re-downloading the weights.

## Limits

- Phase 1 does not read the page. It only answers typed questions.
- Only `Qwen3-1.7B-q4f16_1-MLC` is available in Phase 1. The 4B option is
  planned for Phase 5.
- PDFs, images, screenshots, and clicking or filling answers on the page are out
  of scope.
- The model can be wrong. It has a 4K-token context window in this build; long
  pages will need chunking in later phases.
- WebGPU support and performance vary by browser and machine. This build has
  been tested in isolated headless and visible Brave profiles on the target
  Apple Silicon Mac; final human confirmation is still pending.
- No automated browser test harness is committed yet. Browser behavior is
  tested manually and recorded in `docs/PROGRESS.md`.

## Privacy

- Model inference happens locally in a Web Worker with WebGPU.
- There is no backend, no API key, no analytics, no telemetry, and no remote
  JavaScript.
- The extension reads page text only in later phases, when you invoke it. It
  does not inject UI into pages and does not monitor browsing.
- On first use, model weights are downloaded from Hugging Face. The browser
  caches them locally. The executable WebAssembly runtime is bundled in
  `dist/`; it is not fetched at runtime.
- Page content and prompts are not sent anywhere by this extension. The model
  runs on-device.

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
- **The toolbar icon opens nothing:** check the extension's service worker for
  errors on `brave://extensions`, then reload the extension.
- **The window is blank or stuck:** close it, rebuild if the source changed,
  reload the extension, and open it again.

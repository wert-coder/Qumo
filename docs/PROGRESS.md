# Progress

Updated: 2026-12-22

## Status

**Phase 1 — Local model: implemented and tested on `phase-1-model`, awaiting
user confirmation.** The extension builds, all 17 unit tests pass, and the
unpacked extension was tested in isolated headless and visible Brave profiles
with WebGPU. The 1.7B model downloaded, loaded, answered typed questions,
stopped on request, and recovered. The toolbar action path and window reuse
were exercised on a real tab target in visible Brave via Brave's DevTools
protocol, and the popup was checked at 340×440. The branch has not been merged
to `main` or tagged `v0.1` yet. Page reading is not implemented.

## Done

- Initialized Git on `main`; no remote configured.
- Added `.gitignore` for dependencies, build output, model files, build-time
  wasm cache, temporary test artifacts, and `.env`.
- Added the project skeleton and documentation set.
- Pinned `@mlc-ai/web-llm@0.2.89` and installed `esbuild`.
- Verified the default model ID, model URL, and wasm URL against the installed
  package's `prebuiltAppConfig`.
- Added the MV3 manifest with only `activeTab`, `scripting`, and `storage`;
  CSP allows `'wasm-unsafe-eval'` and restricts network access to Hugging Face.
- Added the esbuild build that bundles the background script, window script,
  and worker; copies the manifest/HTML/CSS/icons; downloads and SHA-256-checks
  the pinned wasm runtime; and copies it into `dist/wasm/`.
- Added a compact light/dark window UI with status, progress, answer, typed
  question input, Stop, and stats.
- Added toolbar window opening/reuse logic with target tab ID stored in
  `chrome.storage.session`.
- Added the worker that loads the local wasm model library and runs
  `Qwen3-1.7B-q4f16_1-MLC` with `extra_body.enable_thinking = false`.
- Added `src/answer.js` to hide WebLLM's empty thinking block from the displayed
  answer. The block is assembled from character codes so markup tags are not
  stored as raw literals in source; partial prefixes are hidden while streaming.
- Added 17 Node unit tests covering manifest invariants, CSP, icon files, model
  IDs, local wasm override, `textContent` output, empty-block stripping, and
  background window reuse/state.

## In progress / awaiting

- Awaiting the user's confirmation after checking the visible Brave test
  instance.
- After confirmation: merge `phase-1-model` into `main`, tag `v0.1`, and start
  Phase 2.

## What was actually tested

- `npm run build` — passed; produced `dist/` with background, window, worker,
  HTML, CSS, manifest, icons, and local wasm.
- `npm test` — 17 tests passed, 0 failed.
- Unpacked extension loaded in an isolated headless Brave profile (WebGPU via
  Metal on the target Apple Silicon Mac) with remote debugging. Model weights
  downloaded from Hugging Face on first run and were cached.
- First full load including about 900 MB of weights: **323.05 s**.
- Cached loads after restarting or reloading: **2.28–5.89 s** across runs;
  final clean run **4.15 s** after clearing the browser's HTTP/JS cache while
  keeping model Cache Storage.
- Typed questions (thinking disabled; token counts include the hidden empty
  block tokens, so counts are slightly higher than the visible answer):
  - "What is the capital of France? Answer in one short sentence." ->
    "The capital of France is Paris." — 8 tokens, 25.8 tok/s decode, 1.4 s
    total.
  - "What is 17 times 24? Answer with just the number." -> "408" — 4 tokens,
    15.9 tok/s decode, 0.7 s total.
  - "What is 12 plus 30? Answer with just the number." -> "42" — 3 tokens,
    15.4 tok/s decode, 0.6 s total.
- Confirmed the rendered answer contains no empty thinking block after the
  char-code fix.
- Stop: clicked during a long answer; UI reached "Stopped" in about 105 ms;
  partial answer remained; the next question succeeded.
- Esc: window state went `normal` -> `minimized` in isolated headless Brave
  using a CDP key event.
- Visible (non-headless) isolated Brave profile, extension loaded unpacked:
  - Popup window opened at **340×440** (window geometry and CDP viewport
    checked; a CDP screenshot of the ready and answer states was reviewed but
    not committed).
  - Cached model load: **2.64 s** (UI showed "loaded in 2.6 s").
  - Typed questions were entered with CDP input events and submitted with the
    Enter key:
    - "What is the capital of France? Answer in one short sentence." ->
      "The capital of France is Paris." — 8 tokens, 13.6 tok/s decode, 1.7 s
      total.
    - "What is 12 plus 30? Answer with just the number." -> "42" — 3 tokens,
      15.9 tok/s decode, 0.7 s total.
  - Stop: a long answer was interrupted by a CDP mouse click on the Stop
    button; UI reached "Stopped" in **182 ms**, the partial answer
    ("Photosynthesis is a fundamental biological process") remained, and the
    next question succeeded.
  - Esc: CDP key event changed the window state from `normal` to `minimized`;
    the popup was restored to `normal`, focused, 340×440.
  - Toolbar action path: `Extensions.triggerAction` was sent to the
    `example.com` tab target through Brave's browser-level DevTools protocol.
    The existing popup was focused, `chrome.storage.session` recorded the
    clicked tab ID with the existing popup window ID, no new window was
    created, and a page marker plus the unchanged "loaded in 2.6 s" status
    showed the model was not reloaded. After Esc minimized the popup, a second
    trigger restored the same popup to normal/focused at 340×440 without a
    reload.
- Local runtime: build output and a unit test confirm the worker's model record
  points at the bundled local wasm; the first run downloaded model weights from
  Hugging Face. CSP allows only self plus Hugging Face hosts for connections.

## Not yet tested / limitations

- The toolbar action path was triggered programmatically via CDP
  `Extensions.triggerAction`, not by a physical mouse click on the toolbar
  icon; a human visual pass and confirmation are still pending.
- Error states are implemented, but a real WebGPU init/load/generation failure
  has not been forced in a browser test.
- Stop is disabled during model download/load because WebLLM 0.2.89 does not
  expose an abort for `reload()` through its worker client.
- Token stats include hidden empty-block tokens, so displayed token counts are
  slightly higher than the visible answer length.
- The model client and worker bundles are large (~6.3 MB and ~6.7 MB) because
  WebLLM has one entry point. This is acceptable for Phase 1 and can be
  revisited in Phase 5.
- A rebuilt bundle needed the isolated profile's HTTP/Code Cache cleared (or an
  extension reload) before the browser would run the new `window.js`. Reloading
  the extension on `brave://extensions` after `npm run build` should pick up
  source changes.
- Page reading, partial-page indicators, summaries, MCQs, settings, and the
  final logo are not implemented yet.

## How to test Phase 1 manually

1. Run `npm install`, `npm run build`, and `npm test`.
2. Open `brave://extensions`, enable Developer mode, and load `dist/` unpacked.
3. Open a normal page and click the Page Notes toolbar icon. Confirm a compact
   separate window opens and shows download/loading progress.
4. Wait for **Model ready**, ask a typed question, and check the streamed answer,
   token count, decode speed, and load time.
5. Ask for a long answer and press **Stop**; confirm the partial answer stays
   and the next question works.
6. Press Esc and confirm the window minimizes.
7. Click the toolbar icon again and confirm the same window is reused without
   reloading the model.

No raw browser profiles, logs, screenshots, or performance captures are
committed.

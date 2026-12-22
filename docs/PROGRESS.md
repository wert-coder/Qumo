# Progress

Updated: 2026-12-22

## Status

**Phase 1 — Local model: implemented on `phase-1-model`, awaiting user
confirmation.** The extension builds, all 17 unit tests pass, and the unpacked
extension was tested in an isolated headless Brave profile with WebGPU. The
1.7B model downloaded, loaded, answered typed questions, stopped on request,
and recovered. The branch has not been merged to `main` or tagged `v0.1` yet.
Page reading is not implemented.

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

- Awaiting the user's check of Phase 1 in a visible Brave window.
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
- Local runtime: build output and a unit test confirm the worker's model record
  points at the bundled local wasm; the first run downloaded model weights from
  Hugging Face. CSP allows only self plus Hugging Face hosts for connections.

## Not yet tested / limitations

- Toolbar icon click, window reuse, target-tab update, and no model reload on
  re-click are covered by unit tests with a mocked `chrome` API only; they have
  not been exercised with a real toolbar click in Brave.
- Visible (non-headless) Brave window flow and the visual 340×440 popup sizing
  have not been checked by a human yet.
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

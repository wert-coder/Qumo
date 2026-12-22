# Progress

Updated: 2026-12-22

## Status

**Phase 1 — Local model: in progress.** The extension builds, unit tests pass,
and the unpacked extension loads in an isolated Brave profile. The first model
load and typed-question test are still running; no Phase 1 performance numbers
have been recorded yet. Page reading is not implemented.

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
- Added 15 Node unit tests covering manifest invariants, model IDs, local wasm
  override, `textContent` output, and background window reuse/state.

## In progress

- Waiting for the first 1.7B model download/load to finish in the isolated
  Brave profile.
- Need to ask a typed question, record load time and decode speed, test Stop,
  and test Esc minimization.
- Need to commit Phase 1 on `phase-1-model` and leave it unmerged until the
  user confirms.

## Next

1. Finish the Brave model load and typed-question test.
2. Record actual load time, decode speed, and any errors in this file.
3. Rebuild after the background refactor, rerun tests, and commit Phase 1.
4. Tell the user how to test Phase 1 and wait for confirmation before merging
   to `main` and tagging `v0.1`.

## Known bugs and limitations

- Toolbar click and window reuse are covered by unit tests with a mocked
  `chrome` API, but have not been exercised by an actual toolbar click in
  Brave yet.
- Esc minimization is implemented but untested in Brave.
- The browser check so far uses headless Brave with an isolated profile. The
  visible Brave window flow is untested.
- Stop is disabled during model download/load because WebLLM 0.2.89 does not
  expose an abort for `reload()` through its worker client.
- The model client and worker bundles are large because WebLLM is a single
  package entry point. This is acceptable for Phase 1 and can be revisited in
  Phase 5.
- Page reading, partial-page indicators, summaries, MCQs, settings, and the
  final logo are not implemented yet.

## What was actually tested

- `npm run build` — passed; produced `dist/` with background, window, worker,
  HTML, CSS, manifest, icons, and local wasm.
- `npm test` — 15 tests passed, 0 failed.
- Loaded `dist/` with `--load-extension` in an isolated headless Brave profile
  and confirmed the extension service worker appeared.
- Opened `chrome-extension://<id>/window.html` directly and observed the model
  download progress UI advancing (0% → 60% at the time this note was written).
- Not yet tested: completed model load, typed answer, Stop, Esc, toolbar click,
  window reuse in a real browser UI, and visible (non-headless) Brave.

No raw browser profiles, logs, screenshots, or performance captures are
committed.

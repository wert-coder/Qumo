# Progress

Updated: 2026-12-22

## Status

**Phase 1 — Local model + toolbar popup (reworked per user feedback):
implemented and tested on `phase-1-model`, awaiting user confirmation.** All 28
unit tests pass and the build succeeds. On 2026-12-22 the separate 340×440
window and background service worker were replaced with the extension's native
toolbar-anchored popup (`action.default_popup`), a minimal 360 px light/dark
interface, automatic page capture on open (plus **Read again**), and short
page-grounded answers with separate page and general system prompts. Tested in
isolated headless and visible Brave profiles with WebGPU. The branch has not
been merged to `main` or tagged `v0.1` yet.

## Done

- Initialized Git on `main`; phase work is on `phase-1-model`.
- Added `.gitignore` for dependencies, build output, model files, build-time
  wasm cache, temporary test artifacts, and `.env`.
- Added the project skeleton and documentation set.
- Pinned `@mlc-ai/web-llm@0.2.89` and installed `esbuild`.
- Verified the default model ID, model URL, and wasm URL against the installed
  package's `prebuiltAppConfig`; confirmed the 4,096-token context window.
- Added the MV3 manifest with only `activeTab`, `scripting`, and `storage`;
  CSP allows `'wasm-unsafe-eval'` and restricts connections to `'self'` plus
  Hugging Face hosts. The action uses `default_popup: "popup.html"`; there is no
  background service worker and no `chrome.storage.session` state.
- Updated the esbuild build to bundle `popup.js` and `worker.js`, copy the
  manifest, `popup.html`, `styles.css`, and icons; download and SHA-256-check
  the pinned wasm runtime once into `vendor/`; and copy it into `dist/wasm/`.
- Added `src/page-capture.js`:
  - `extractPageFromTab` returns selected text if non-empty, otherwise
    `document.body.innerText`, sliced at 60,000 raw characters for transport.
  - `fetchGoogleDocFromTab` fetches
    `https://docs.google.com/document[/u/N]/d/ID/export?format=txt` inside the
    tab with credentials and returns status, final URL, content type, and text.
  - `buildPageContext` normalizes whitespace and caps text at 8,000 characters,
    recording total characters and a partial-read flag.
  - `classifyGoogleDocsResult` reports sign-in redirects/401/403, HTML error or
    sign-in pages, non-OK HTTP status, network errors, and empty results.
- Added `src/prompt.js` with `PAGE_SYSTEM_PROMPT` (short, page-only answers,
  exact `Not in the page.` fallback, partial-read caveat, short bullets for
  summaries, MCQ option + one-line reason or "Unsure") and
  `GENERAL_SYSTEM_PROMPT` (brief general answers, admits it cannot read the
  page when asked about it). `buildUserContent` wraps page text in data
  delimiters as untrusted data; `buildChatMessages` selects the prompt.
- Added `src/popup.html`, `src/popup.js`, and a rewritten minimal
  `src/styles.css`: flat single-column 360 px popup, light/dark, header with
  status dot and label, progress bar and detail line, context line with
  **Read again**, answer area (placeholder until first question), textarea,
  footer stats, Ask, and Stop. Output is rendered only with `textContent`.
  Popup opening queries the active tab, auto-captures the page, and loads
  `Qwen3-1.7B-q4f16_1-MLC` in a Web Worker; **Read again** repeats capture.
  Temperature is 0.1, `max_tokens` is 384, and
  `extra_body: { enable_thinking: false }` is sent on every request.
- Kept `src/worker.js` (local wasm override), `src/models.js`,
  `src/answer.js` (hides WebLLM's empty thinking block), and placeholder icons.
- Removed `src/background.js`, `src/window.js`, `src/window.html`,
  `src/shared.js`, and `test/background.test.mjs`.
- Added/updated 28 Node unit tests covering manifest (popup action, no
  background, permissions, CSP, icons, dist outputs), model IDs and local wasm
  override, page capture (Google Docs URL and `/u/N/` preservation, normalize,
  truncation/partial flag, selection/body extraction order, fetch failure,
  error/sign-in classification), page/general prompts and delimiters, thinking
  block stripping, `textContent`-only output, and popup capture/prompt wiring.

## In progress / awaiting

- Awaiting the user's confirmation after checking the pinned toolbar icon,
  popup, and page-grounded answers in Brave.
- After confirmation: merge `phase-1-model` into `main`, tag `v0.1`, and
  continue with the remaining Phase 2+ work (Google Docs real-page browser
  checks and long-page chunking first).

## What was actually tested

Unit and build:

- `npm test` — 28 tests passed, 0 failed.
- `npm run build` — passed; `dist/` contains `popup.js` (~6.4 MB), `worker.js`
  (~6.7 MB), `popup.html`, `styles.css`, `manifest.json`, icons, and the local
  wasm runtime.

Headless isolated Brave profile (WebGPU via Metal on the target Apple Silicon
Mac; cloned from the earlier test profile so the ~900 MB model cache in Cache
Storage was reused; HTTP/JS code caches cleared before launching the final
build):

- Toolbar action path: `Extensions.triggerAction` sent through the browser-level
  DevTools protocol on the real `https://example.com/` tab target opened the
  extension's native `popup.html` target. Popup viewport was **360 × 211 px**
  (outer window 374 × 225 px), matching a toolbar popup rather than a separate
  window. Each popup open creates a fresh popup document and reloads the model
  from cache.
- Cached model loads on the popup build: **2.2–4.0 s** across headless opens
  (2.4–4.0 s on the final prompt-split build); stats line showed
  `loaded in 2.4 s` to `loaded in 4.0 s`.
- Auto-capture on popup open:
  - `example.com` (body text 917 chars, no selection): context
    `Page · 917 chars`.
  - Selecting one paragraph before opening: `Selection · 156 chars`.
  - Setting the page body to 14,016 chars: context
    `Part of page · 8,000 of 14,016 chars` with title
    `Only part of the page was read.`
  - `chrome://version`: context `Can't read this page.` shown as an error.
  - `https://docs.google.com/document/d/<missing-id>/edit`: context
    `Google Docs export failed (HTTP 404).` (Confirms the export request runs
    inside the tab; URL building and sign-in/HTML classification are unit
    tested. A real document and real sign-in redirect were not browser-tested.)
- **Read again** (CDP mouse clicks on the button): after selecting paragraph 1
  before open (`Selection · 156 chars`), selecting paragraph 2 and clicking
  Read again changed the context to `Selection · 131 chars`; clearing the
  selection and clicking again changed it to `Page · 917 chars`.
- Page-grounded answers (example.com, CDP-typed input, Enter to submit):
  - `What is this domain for? Answer in one short sentence.` ->
    `This domain is for use in documentation examples without needing permission.`
    — 13 tokens, 14.1 tok/s decode, 4.4 s total.
  - `Who founded this website? Answer briefly.` -> `Not in the page.` —
    6 tokens, 16.3 tok/s decode, 3.8 s total.
- Unreadable page + general question (`chrome://version`, context
  `Can't read this page.`): `What is 2 + 2? Answer with just the number.` ->
  `4` — 2 tokens, 20.3–21.6 tok/s decode, 1.5–1.8 s total across two runs.
- Stop and recovery (`chrome://version` active, general prompt): asked
  `Write a detailed 300-word essay about the ocean.`; once the partial answer
  `The ocean covers more than ` appeared, a CDP mouse click on Stop reached
  `Stopped` in **116 ms**, the partial answer stayed visible, and the stats line
  showed 6 tokens, 15.8 tok/s decode, 1.5 s total. Next question
  `What is 12 plus 30? Answer with just the number.` -> `12 plus 30 is 42.` —
  12 tokens, 15.1 tok/s decode, 1.9 s total.
- Light-mode check: emulated `prefers-color-scheme: light` via CDP and reviewed
  a screenshot of the ready popup (readable, minimal; not committed).

Visible (non-headless) isolated Brave profile on the final build:

- Opened `example.com` in the isolated profile, then triggered the toolbar
  action via CDP `Extensions.triggerAction` on the `example.com` tab target.
  The native popup opened anchored to the browser window with
  `visibility: visible`; viewport 360 × 211 px (outer window 374 × 225 px). A
  screenshot of the answered popup was reviewed (dark mode, minimal layout; not
  committed).
- Cached model load: **3.2 s** (`loaded in 3.2 s`).
- Auto-capture context: `Page · 917 chars`.
- CDP-typed questions:
  - `What is this domain for? Answer in one short sentence.` ->
    `This domain is for use in documentation examples, without needing permission.`
    — 14 tokens, 16.1 tok/s decode, 5.0 s total.
  - `Who founded this website? Answer briefly.` -> `Not in the page.` —
    6 tokens, 12.2 tok/s decode, 4.4 s total.

Historical evidence from before the popup rework (same model and worker loader,
old separate-window UI; no longer current behavior):

- First load including the ~900 MB Hugging Face weight download: **323.05 s**.
- Cached loads in the old flow: 2.28–5.89 s; typed Q&A at 13.6–25.8 tok/s
  decode; Stop 105 ms (headless) and 182 ms (visible mouse click); Esc
  minimized the window; toolbar action reused the separate window without
  reloading.
- Local runtime: build output and unit tests confirm the worker's model record
  points at the bundled local wasm, and the first run downloaded model weights
  from Hugging Face. CSP allows only `'self'` plus Hugging Face hosts for
  connections.

## Not yet tested / limitations

- The toolbar action was triggered programmatically via CDP
  `Extensions.triggerAction` on a real tab target, not by a physical mouse
  click on the pinned toolbar icon; a human click and visual pass are still
  pending.
- A fresh first-run model download was not repeated with the popup build; the
  323 s first-load measurement is from before the rework (same worker and
  model loader). Cached popup opens were verified repeatedly.
- Real Google Docs success (signed in) and real sign-in/error page in the
  browser are untested; only the 404 export error path was observed in-browser.
  Export URL construction and classification have unit tests.
- WebGPU unavailable, model load failure, and generation failure states are
  implemented but no real failure was forced in a browser test.
- Prompt-injection resistance, summary bullets, and MCQ output formatting have
  prompt instructions and unit tests only; not yet browser-tested with
  adversarial pages or real summary/MCQ questions.
- Stop tested after rework only in headless Brave with a general prompt on an
  unreadable page; Stop in the visible popup and during an 8,000-char page
  prompt was not repeated. Stop remains disabled during download/load because
  WebLLM 0.2.89 exposes no abort for `reload()`.
- Light mode was checked with CDP media emulation only; the visible run was in
  dark mode.
- Native popup behavior tradeoff: closing the popup unloads the worker and
  model. Reopening automatically re-captures the page and reloads the model from
  the browser cache (**2.2–4.0 s** on the test machine), without re-downloading
  weights. There is no persistent model across focus changes, no window reuse,
  and no custom Esc-minimize behavior (the browser closes the popup on Esc/blur).
- Page text is capped at 8,000 characters for the 4,096-token context; pages
  are not chunked yet and the partial-read line is shown. Only the latest answer
  is kept; there is no conversation history or full extracted-text view in the
  minimal UI.
- Token stats include hidden empty-block tokens, so token counts are slightly
  higher than the visible answer length.
- The client and worker bundles are large (~6.4 MB and ~6.7 MB) because WebLLM
  has one entry point; acceptable for now.
- A rebuilt bundle needed the isolated profile's HTTP/JS code caches cleared
  (or an extension reload) before Brave would run the new files. Reloading the
  extension on `brave://extensions` after `npm run build` should pick up source
  changes.
- Settings/model picker, final logo, chunked summaries, and structured MCQ
  formatting are not implemented yet.

## How to test Phase 1 manually

1. Run `npm install`, `npm run build`, and `npm test`.
2. Open `brave://extensions`, enable Developer mode, load `dist/` unpacked
   (or click Reload if already loaded), and pin Page Notes to the toolbar.
3. Open a normal page (for example `https://example.com/`) and optionally
   select a paragraph. Click the pinned Page Notes icon and confirm the
   toolbar-anchored popup opens (not a separate window) with the minimal
   light/dark layout, small enough to sit under the icon.
4. Confirm the context line shows `Selection · N chars` (if text was selected)
   or `Page · N chars`, and the header shows download progress on first run or
   loading progress on later opens, then **Ready** with a load time.
5. Ask a short question about the page; confirm the answer streams directly in
   the popup, is short, and stats show tokens, decode speed, and total time.
   Ask something not on the page and confirm it replies `Not in the page.`
6. Change or clear the selection on the page and click **Read again**; confirm
   the context line updates (`Selection` vs `Page` counts).
7. Open a page longer than 8,000 characters and confirm the context line says
   `Part of page · 8,000 of N chars` with a part-read tooltip.
8. Open a Google Doc while signed in and confirm it exports the document text
   (not yet verified in a browser); if signed out or the export fails, confirm
   the popup reports a Google Docs sign-in or export error. Open a `chrome://`
   page and confirm it shows `Can't read this page.`, then ask a general
   question such as `What is 2 + 2?` and confirm it still answers.
9. Ask for a long answer, press **Stop**, and confirm **Stopped** appears, the
   partial answer remains, and the next question works.
10. Click elsewhere (or press Esc) to close the popup, then click the toolbar
    icon again; confirm the popup reopens, re-reads the page, and loads the
    model from cache in a few seconds without re-downloading.

No raw browser profiles, logs, screenshots, or performance captures are
committed.

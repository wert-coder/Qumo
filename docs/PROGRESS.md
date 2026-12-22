# Progress

Updated: 2026-12-22

## Status

**Phase 1 — local model + native toolbar popup with persistent offscreen
engine: complete on `phase-1-model`, verified in isolated headless Brave on
2026-12-22, and merged to `main` per the user's authorization.** The popup is a
360 px native toolbar popup with automatic page capture, Ask/MCQ/Auto modes, a
persistent local model, and per-page chat history. 58 unit tests pass and the
build succeeds. Tag `v0.1` awaits user confirmation.

## Done

- Initialized Git on `main`; phase work is on `phase-1-model`.
- Added `.gitignore` for dependencies, build output, model files, build-time
  wasm cache, temporary test artifacts, and `.env`.
- Pinned `@mlc-ai/web-llm@0.2.89` and installed `esbuild`.
- Verified the default model ID, model URL, and wasm URL against the installed
  package's `prebuiltAppConfig`; the model uses the 4,096-token context.
- Added the MV3 manifest with `activeTab`, `offscreen`, `scripting`, and
  `storage`; CSP allows `'wasm-unsafe-eval'` and restricts connections to
  `'self'` plus Hugging Face hosts. The action uses `default_popup`; there is no
  background service worker.
- Added `src/page-capture.js`:
  - `extractPageFromTab` returns selected text if non-empty, otherwise
    `document.body.innerText`, sliced at 60,000 raw characters for transport.
  - `fetchGoogleDocFromTab` fetches
    `https://docs.google.com/document[/u/N]/d/ID/export?format=txt` inside the
    tab with credentials.
  - `buildPageContext` normalizes whitespace and caps text at 8,000 characters,
    recording total characters and a partial-read flag.
  - `classifyGoogleDocsResult` reports sign-in redirects/401/403, HTML error or
    sign-in pages, non-OK HTTP status, network errors, and empty results.
- Added the offscreen architecture (`src/offscreen.html`, `src/offscreen.js`):
  the Web Worker and WebLLM engine live in an extension offscreen document and
  stay loaded when the popup closes. The popup is a UI/capture client over the
  named `chrome.runtime` port `page-notes`.
- Added per-page thread persistence (`src/threads.js`): normalized URL keys,
  Google Docs canonicalization, 15 threads, 24 messages per thread, 4,000
  characters per stored message, compact usage stats, clear, oldest-thread
  eviction on quota errors, and sanitized reads.
- Added Ask/MCQ/Auto modes:
  - Ask sends typed questions; page/general routing is deterministic
    (`src/router.js`) using page cues, arithmetic, content-word overlap, and
    the previous Ask route for follow-ups. General questions omit page text.
  - Ask prompt history includes only complete Ask-mode pairs with the same
    route, up to 3 pairs, each message capped at 320 characters.
  - MCQ/Auto extract numbered question blocks and options deterministically
    (`src/questions.js`), remove those blocks from reference text, and answer
    each extracted question in its own short model call. Answers are
    renumbered in page order.
  - Pages with no MCQs/questions short-circuit with `No MCQs found on this
    page.` / `No questions found on this page.` without a model call.
  - Unsupported MCQ/open answers return `Unsure` (trailing period and case are
    normalized).
- Added compact single-question prompts (`MCQ_SYSTEM_PROMPT`,
  `OPEN_SYSTEM_PROMPT`) plus page/general Ask prompts. The general prompt only
  tells the model to decline when the user explicitly asks it to read, quote, or
  summarize the current page, so pronoun follow-ups are still answered. All
  requests use temperature 0, thinking off, and `max_tokens` 384 (Ask), 96
  (open question), or 160 (MCQ).
- Added `src/answer.js` helpers: hide WebLLM's empty thinking block, clean a
  single answer line, normalize `Unsure`, and format/renumber per-question
  output.
- Rebuilt the popup UI: compact mode pills, chat transcript with per-answer
  stats, status/progress area, Read again, Answer, Stop, Clear, and a textarea
  only in Ask mode. Output is rendered only with `textContent`.
- Kept the local wasm runtime bundled and SHA-256-verified at build time.
- Updated README, AGENTS, CHANGELOG, DECISIONS, PLAN, and this file to match the
  final behavior.

## Tested

Unit and build:

- `npm test` — **58 tests passed, 0 failed**.
- `npm run build` — passed; `dist/` contains `popup.js`, `offscreen.js`,
  `worker.js`, `popup.html`, `offscreen.html`, `styles.css`, `manifest.json`,
  icons, and the local wasm runtime.

Isolated headless Brave (Apple Silicon, WebGPU, warm model cache, final build):

- **Popup and lifecycle** (`e2e-core`):
  - Toolbar action path via CDP `Extensions.triggerAction` opened the native
    `popup.html` popup (viewport 360 px wide; height 238–484 px depending on
    content). Light and dark screenshots reviewed.
  - First popup after Brave launch: ready in **2,346 ms**, status
    `loaded in 1.8 s`, `Page · 917 chars`.
  - Warm reopen after closing the popup: **346 ms**, `model warm`, 6 messages
    restored. Modes reopen: **318 ms**, 4 messages restored.
  - Offscreen document observed; closing the popup mid-generation finished the
    answer in the background and saved it (5 Moon bullet points, 3.4 s).
- **Ask**:
  - Page question `What is this domain for?…` → grounded short answer in
    **2.7 s**; absent fact `Who founded this website?…` → `Not in the page.` in
    **2.1 s**; general `What is 2 + 2?…` → `4.` in **0.8 s**.
  - General probes on example.com: `4.`, `Tokyo.`, `William Shakespeare.`,
    `Paris.`, `100.` (boiling point).
  - Follow-up after a general answer stayed on the general route and answered
    (the 1.7B model gave `Yodo River` / `Thames` for `What river runs through
    it?` after Tokyo — answered, but factually wrong; see limitations).
  - Page route probe: `What gas do plants release?` → `Oxygen.`; `Summarize
    this page.` → three `- ` bullets (on one line).
- **MCQ and Auto** (`e2e-core`, `e2e-modes`, `e2e-pending`, probes):
  - 3-question cell-biology quiz: **5,344 ms**, `60 tokens · 26.8 tok/s ·
    5.2 s`, all options and page reasons correct (`1. B. Chloroplasts`,
    `2. A. Ribosomes`, `3. C. Mitochondria`).
  - 2-question photosynthesis quiz queued during model load: **6,115 ms** from
    popup open (model loaded in 1.9 s), correct options with reasons,
    `40 tokens · 29.8 tok/s · 3.7 s`. 3-question queued run including load:
    **7,940 ms**.
  - 2-question solar-system quiz: **3.1 s**, correct (`1. B. Mars`,
    `2. A. Jupiter`) with page reasons.
  - 2-question mixed Auto page (photosynthesis: short answer + MCQ): **2.2 s**,
    `1. A. Oxygen — …` and `2. Chemical`, aligned with page order.
  - 2-question mixed Auto page (water cycle: open + MCQ): **~2.5 s**,
    `1. Condensation` and `2. C. Evaporation — …`, aligned with page order.
  - Page with no MCQs: `No MCQs found on this page.` with no stats (no model
    call). Off-topic MCQ on a water-cycle page: `1. Unsure`.
- **Stop and Clear**: Stop reached `Stopped` in **110 ms**, kept the partial
  text `The ocean is the` (`Stopped · 4 tokens · 27.3 tok/s · 1.5 s`), and the
  next question answered `42.`. Clear removed the page thread and stayed clear
  after reopen.
- **Capture**: partial page `Part of page · 8,000 of 22,031 chars`; selection
  `Selection · 37 chars`; page after clearing selection `Page · 88 chars`.
- **Unreadable page** (`chrome://version`): `Can't read this page.`, MCQ/Auto
  disabled, general `What is 2 + 2?` still answered `4.`.

Fresh model download:

- Fresh isolated profile, popup build: Qwen3-1.7B-q4f16_1-MLC is **938 MB**
  (30 param shards plus tokenizer/config). The first attempt reached 9% and hit
  `NetworkError: Failed to execute 'add' on 'Cache'` on a failing WARP exit
  (`502 Bad Gateway`). After rotating the exit, Retry resumed from the
  persistent cache; the popup then reported `loaded in 30 m 26 s` (total active
  downloading ~41 minutes at roughly 200–450 KB/s on a slow link). No raw logs
  or profiles are committed.

## Not yet tested / limitations

- The toolbar action was triggered via CDP, not by a physical mouse click on
  the pinned toolbar icon; a human visual pass is still pending.
- Real signed-in Google Docs success and a real Google sign-in redirect are
  untested; URL construction and error classification are unit tested, and a
  missing-document HTTP 404 was observed in Brave.
- WebGPU-unavailable, forced model-load failure, and forced generation failure
  states are implemented but were not forced in a browser test. (A real
  download failure was observed and Retry recovered from it.)
- Prompt-injection resistance has prompt instructions and unit tests but no
  adversarial browser test.
- Stop was verified during Ask generation, not during an MCQ/Auto run.
- The 1.7B model can be wrong on general knowledge (for example, it named the
  Yodo River or Thames for a river through Tokyo) and may not follow every
  formatting instruction (summaries can come back as one line of bullets or a
  short sentence).
- Ask routing is heuristic; ambiguous questions can be routed to the wrong
  side. The popup does not expose a manual route override.
- Long pages are capped at 8,000 characters, not chunked.
- Only `Qwen3-1.7B-q4f16_1-MLC` is selectable; the 4B model remains a later
  phase.
- `storage` remains in the permission list although thread history uses the
  offscreen document's `localStorage`.

## How to test Phase 1 manually

1. Run `npm install`, `npm run build`, and `npm test`.
2. Open `brave://extensions`, enable Developer mode, load `dist/` unpacked (or
   click Reload if already loaded), and pin Page Notes.
3. Open a normal page (for example `https://example.com/`) and optionally
   select a paragraph. Click the pinned icon and confirm the toolbar-anchored
   popup opens, reads the selection or page, and shows `Selection · N chars`,
   `Page · N chars`, or `Part of page · 8,000 of N chars`.
4. Ask a page question and a general question. Confirm page answers are short
   and grounded, missing page facts return `Not in the page.`, and general
   questions such as `What is 2 + 2?` are still answered.
5. Open a quiz page with numbered MCQs and click **MCQ**. Confirm
   `number. option — reason` lines appear, or `Unsure` when the page does not
   support an option. Open a page with no MCQs and confirm
   `No MCQs found on this page.`
6. Open a mixed short-answer/MCQ page and click **Auto**. Confirm answers are
   numbered in page order. Open a page with no questions and confirm
   `No questions found on this page.`
7. Close the popup while an answer is generating; reopen it and confirm the
   answer finished and history is restored with `model warm`.
8. Press **Stop** during a long answer, confirm the partial answer remains and
   the next question works. Click **Clear** and confirm the current page thread
   is removed.
9. Open a `chrome://` page and confirm `Can't read this page.`, MCQ/Auto are
   disabled, and general questions still work.
10. Check light and dark mode and the 360 px popup layout.

No raw browser profiles, logs, screenshots, or performance captures are
committed.

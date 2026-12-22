# Progress

Updated: 2026-12-22

## Status

**Phase 1 — local model + native toolbar popup with persistent offscreen
engine: complete on `phase-1-model`, verified in isolated headless Brave on
2026-12-22, and merged to `main` per the user's authorization.** Follow-up work
on `phase-1-4b` adds **Qwen3 4B** as the default model, an in-popup **Model**
selector, per-model bundles, and both wasm runtimes; it is merged to `main`.
The popup is a 360 px native toolbar popup with automatic page
capture, Ask/MCQ/Auto modes, a persistent local model, and per-page chat
history. An optional bundled-model mode adds a **Source** selector
(**Bundled / Download once**). MCQ/Auto also read ARIA radio/checkbox groups
(Google Forms) and answer quiz-only pages from model knowledge. 71 unit tests
pass and the build succeeds in both modes. Tag `v0.1` awaits user confirmation.

## Done

- Initialized Git on `main`; phase work is on `phase-1-model`; the Qwen3 4B
  follow-up is on `phase-1-4b`.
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
- Added optional bundled-model builds (extended to per-model manifests and a
  **Model** selector below):
  - `scripts/build.mjs` validates each `models/<modelId>/` folder against its
    `tensor-cache.json`, copies the files into `dist/models/<modelId>/`, and
    writes `dist/models/<modelId>/bundle.json`; builds without `models/` stay
    download-once. `PAGE_NOTES_BUNDLE_MODEL=0` forces download-once and `=1`
    requires every model folder.
  - `scripts/fetch-model.mjs` (`npm run model:download`) populates
    `models/<modelId>/` for developers, with size checks against
    `tensor-cache.json`.
  - `src/models.js` adds bundle manifest validation, model source constants,
    and `resolveModelSource` (bundled by default when available).
  - `src/offscreen.js` loads the manifest, seeds the Cache API under WebLLM's
    normal Hugging Face URLs (`webllm/config`, `webllm/model`) from local files
    when **Bundled** is selected, reports `bundling` progress, and handles
    `set-model-source` by saving to `chrome.storage.local` and reloading the
    model. No WebLLM or Cache API monkey-patching is used.
  - `src/popup.html`, `src/popup.js`, and `src/styles.css` add a compact
    **Source** row (`Bundled` / `Download once`) shown when the selected model
    is bundled; it is disabled while an answer is generating.
  - Verified the Cache API rejects `chrome-extension:` request URLs
    (`Request scheme 'chrome-extension' is unsupported`) in Brave, confirming
    why local files are seeded under the normal Hugging Face cache keys.
- Added multi-model support on `phase-1-4b`:
  - `src/models.js` defines `Qwen3-4B-q4f16_1-MLC` (default) and
    `Qwen3-1.7B-q4f16_1-MLC`, `MODEL_ID_KEY` (`modelId`), `resolveModelId`,
    `modelBundleManifestPath`, and per-model `normalizeBundleManifest`.
  - `scripts/build.mjs` pins both wasm runtimes (4B SHA-256 verified), bundles
    every complete `models/<modelId>/` folder into `dist/models/<modelId>/` with
    its own `bundle.json`, and skips missing model folders in auto mode.
  - `scripts/fetch-model.mjs` accepts a model ID or `all` (defaults to 4B);
    `models/` now holds 4B (77 files, 2,169.2 MB) and 1.7B (33 files, 934.2 MB),
    and `vendor/` holds both wasm runtimes.
  - `src/offscreen.js` loads per-model manifests and bundled lists, handles
    `set-model`, seeds/loads the selected model and wasm, and persists
    `modelId` and `modelSource`.
  - `src/popup.html`/`src/popup.js` add the **Model** row (Qwen3 4B / Qwen3
    1.7B) and relabel the existing source row **Source** (Bundled / Download
    once); both reload on change, are disabled while generating, and persist.
  - Tests updated (`test/models.test.mjs`, `test/manifest.test.mjs`) for both
    models and per-model dist manifests.
- Updated README, AGENTS, CHANGELOG, DECISIONS, PLAN, and this file to match
  the final behavior, including the 4B default, sizes, and quiz results.

## Tested

Unit and build:

- `npm test` — **71 tests passed, 0 failed** (includes both models,
  `resolveModelId`, per-model manifest paths/validation, and dist manifests).
- `npm run build` — passed; bundled `Qwen3-4B-q4f16_1-MLC` (77 files,
  2,169.2 MB) and `Qwen3-1.7B-q4f16_1-MLC` (33 files, 934.2 MB), both wasm
  runtimes, and `dist/models/<modelId>/bundle.json` for each model (4B:
  2,274,525,373 bytes; 1.7B: 979,560,600 bytes). `dist/` is 3.1 GB.
- `PAGE_NOTES_BUNDLE_MODEL=0 npm run build` — passed; no `dist/models/`, both
  wasm files still present, `dist/` is 26 MB.
- `node scripts/fetch-model.mjs Qwen3-4B-q4f16_1-MLC` — downloaded 77 files
  (2,169.2 MB: 74 parameter shards plus `tensor-cache.json`,
  `mlc-chat-config.json`, and `tokenizer.json`); every shard size matched
  `tensor-cache.json`.
- `node scripts/fetch-model.mjs Qwen3-1.7B-q4f16_1-MLC` — recognized and
  skipped all 30 shards by size and completed the 1.7B folder, confirming the
  model-ID argument.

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

Bundled model source (isolated headless Brave, fresh profile, bundled `dist/`):

- First popup on `example.com`: **Ready in 4,571 ms** from toolbar trigger,
  including seeding all 33 bundled files (979,594,496 bytes total in Cache
  Storage) into `webllm/config` (1 entry) and `webllm/model` (32 entries);
  engine reported `loaded in 2.1 s`.
- No Hugging Face resource URLs appeared in the offscreen document's resource
  timings during seeding/loading; a general question (`What is 2 + 2?`) answered
  `4.` with stats `3 tokens · 17.4 tok/s · 1.4 s`.
- **Model** row was visible at 360 px width with **Bundled** checked; switching
  to **Download once** reloaded from the same cache in **1.7 s**; switching
  back to **Bundled** reloaded in **1.9 s**.
- Reopening the popup kept the offscreen model warm (`model warm`, source
  persisted); the test harness's cross-reopen chat assertion was skipped
  because active-tab capture in this headless run stored the earlier thread
  under the fallback page key, though the offscreen `localStorage` still held
  the two messages.
- Dark-mode screenshot of the 360 × 254 popup reviewed; the **Model** row fits
  on one line.
- Not browser-tested: download-once-only `dist/` in a fresh profile (the
  download path was already verified before bundling, and the source-switch
  path was verified in the bundled build); switching model source during an
  error/Retry state; forcing a seeding failure (quota/missing file).

Google Forms quiz (isolated headless Brave, fresh profile, bundled `dist/`):

- A public Google Forms science quiz with 30 ARIA radio questions was read as
  `Page · 2,293 chars`. Before this fix, MCQ replied
  `No MCQs found on this page.` because the form text has no `1.` numbering.
- After the fix, MCQ captured all 30 radio groups (question heading plus option
  labels), answered all 30 in **36.5 s** (`425 tokens · 29.7 tok/s`), and
  renumbered them `1.`–`30.` with clean `letter. option` lines. Earlier runs
  with the same extraction took 37.5–40.5 s.
- The page had no reference facts outside the questions, so the quiz fallback
  used the model's own knowledge. The final run emitted no "the text says" or
  "the text states" framing after the reason cleanup.
  Answers were mixed: many science facts were correct (bamboo, arachnophobia,
  tiger, cheetah, deer, pride, elephant, gorilla, mare, kid, giraffe), while
  others were wrong (rabbit blindness, bats, owls, spider legs, crocodile
  age). This is a 1.7B model-quality limit, recorded rather than hidden.
- `npm test` — **71 tests passed, 0 failed**, including structured-question
  normalization/merging, form-chrome detection, quiz prompts, option-text
  to letter mapping, and stripping false page-reference reasons.

Qwen3 4B default and model choice (isolated headless Brave, `phase-1-4b`,
bundled `dist/` with both models):

- First 4B load in the `page-notes-forms5` profile (1.7B already cached):
  popup Ready in **10,413 ms**, including seeding all 77 bundled 4B files
  (~2.17 GB) into Cache Storage; engine reported `loaded in 5.6 s`, 4B and
  Bundled were checked, and no Hugging Face resource URLs appeared. After
  seeding, the cache held 110 Hugging Face entries (`webllm/config`: 2,
  `webllm/model`: 108; 33 + 77 files); `navigator.storage.estimate` reported
  ~3.25 GB usage.
- 30-question Google Forms science quiz on the same profile, 4B selected:
  - First run: 545 tokens at 15.7 tok/s in **90.5 s**; second run: 623 tokens
    at 15.4 tok/s in **106.7 s**. Both emitted clean `number. letter. option`
    lines for all 30 questions (`1.`–`30.`).
  - Corrected against the established answer key: **26/30 correct** on both
    runs. The four misses were Q1 (rabbits are born blind — answered False),
    Q6 (crocodiles use their mouths to release heat — answered False), Q24
    (owls are far-sighted — answered False), and Q30 (crocodiles have been
    around 200 million years — answered 300 million years). These are model
    knowledge errors, not extraction or formatting errors.
  - A stricter prompt variant ("check every statement carefully… always
    include the reason") did not change the score or the four misses and was
    reverted.
- Model switching while idle: 4B → 1.7B reloaded in **1.9 s** (`loaded in
  1.7 s`); Ask `What is 2 + 2?` returned `4.` (3 tokens, 0.9 s). 1.7B → 4B
  reloaded in **3.0 s**; Ask `What is 3 + 4?` returned `7.` (3 tokens, 2.2 s).
  Both model radios reflected the selected model.
- Source switching with 4B selected: **Download once** reloaded in **3.1 s**
  and **Bundled** reloaded in **3.2 s**, both from the existing cache with no
  error; selections persisted.
- Reopening the popup after closing it: **579 ms**, `model warm`, Qwen3 4B
  checked, Bundled checked, all 6 messages of the page thread intact.
- Light 360 px screenshot reviewed: Model row (Qwen3 4B / Qwen3 1.7B) and
  Source row (Bundled / Download once) each fit on one line; popup height
  ~479 px. Dark mode of the two-row layout was not separately re-reviewed.

Normal-profile Brave install/reload (2026-12-22):

- Page Notes was installed unpacked from `dist/`, enabled, and pinned in the
  user's normal Brave. Reloading the extension produced the toolbar popup with
  **Bundled** selected, `Ready`, `Page · 917 chars`, and engine `loaded in
  1.8 s`; the WebLLM cache held the 33 seeded files (~934 MiB) and the
  extension details page reported 953 MB. The extension was reloaded again
  after the final code changes. A human visual pass and physical toolbar click
  are still pending.
- After the `phase-1-4b` build (extension details page showed 3,129 MB), the
  extension was reloaded through `brave://extensions` and the toolbar popup was
  opened on the Science Quiz tab via macOS accessibility automation. The popup
  showed `Ready`, `Page · 2,445 chars`, **Qwen3 4B** checked, **Bundled**
  checked, and `loaded in 3.7 s`. Ask `What is 2 + 2? Answer with just the
  number.` returned `4` (`2 tokens · 2.8 tok/s · 3.0 s`); **Clear** then
  restored the empty thread. The normal profile's CacheStorage grew to ~3.0 GB
  (both models cached). The extensions tab opened for the reload was closed
  afterward.

## Not yet tested / limitations

- The toolbar action was triggered via CDP (isolated Brave) or macOS
  accessibility `AXPress` (normal Brave), not by a physical mouse click on the
  pinned toolbar icon; a human visual pass is still pending.
- Model switching and Source switching were tested in isolated headless Brave,
  not in normal Brave. A download-once-only `dist/` (no bundled files) was
  build-tested but not loaded in a browser; fetching 4B from Hugging Face on a
  fresh profile was not browser-tested. Dark mode of the two-row popup was not
  separately re-reviewed.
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
  Yodo River or Thames for a river through Tokyo), got 19/30 on the science
  quiz, and may not follow every formatting instruction (summaries can come
  back as one line of bullets or a short sentence). The default 4B model is
  more accurate (26/30 on the same quiz) but still made four knowledge errors
  there (Q1, Q6, Q24, Q30), runs slower (~15 tok/s), and needs ~3.5 GB of GPU
  memory.
- Ask routing is heuristic; ambiguous questions can be routed to the wrong
  side. The popup does not expose a manual route override.
- Long pages are capped at 8,000 characters, not chunked.
- Two models are selectable: `Qwen3-4B-q4f16_1-MLC` (default) and
  `Qwen3-1.7B-q4f16_1-MLC` (lighter fallback).
- `storage` is used for the `modelId` and `modelSource` settings; thread
  history still uses the offscreen document's `localStorage`.
- A bundled build carries both models (~3.1 GB in `dist/`, 4B: 77 files /
  2,169.2 MB, 1.7B: 33 files / 934.2 MB) and copies each model into Brave's
  cache the first time it loads (~2.17 GB for 4B, ~934 MB for 1.7B). A
  download-once build is ~26 MB (both wasm runtimes) but needs network access
  for the first load of each model.

## How to test Phase 1 manually

1. Run `npm install` and `npm test`. For a bundled build, populate `models/`
   with `npm run model:download -- all` (both models: 4B ~2.17 GB, 1.7B
   ~934 MB) or a single model ID; then run `npm run build`. For a smaller
   download-once build use `PAGE_NOTES_BUNDLE_MODEL=0 npm run build`.
2. Open `brave://extensions`, enable Developer mode, load `dist/` unpacked (or
   click Reload if already loaded), and pin Page Notes. After a rebuild, click
   Reload and reopen the popup.
3. Open a normal page (for example `https://example.com/`) and optionally
   select a paragraph. Click the pinned icon and confirm the toolbar-anchored
   popup opens, reads the selection or page, and shows `Selection · N chars`,
   `Page · N chars`, or `Part of page · 8,000 of N chars`. Confirm the **Model**
   row shows **Qwen3 4B** selected by default and, when bundled, the **Source**
   row shows **Bundled** selected.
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
10. Switch **Model** between **Qwen3 1.7B** and **Qwen3 4B**, and **Source**
    between **Bundled** and **Download once** while the model is idle; confirm
    the model reloads, the choice is remembered after reopening the popup, and
    the page thread stays intact. In a download-once build the Source row is
    hidden and the Model row remains.
11. Check light and dark mode and the 360 px popup layout (including both
    model/source rows).

No raw browser profiles, logs, screenshots, or performance captures are
committed.

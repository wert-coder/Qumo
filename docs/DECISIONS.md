# Decisions

Each entry records the date, the decision, why it was made, and alternatives
that were rejected. Entries are chronological; where marked, the toolbar-popup
rework entries below supersede the earlier separate-window and window-reuse
decisions.

## 2026-12-22 — Start on `main`, one branch per phase

- **Decision:** Initialize Git on `main`, commit the skeleton and docs there,
  then build each phase on `phase-1-model`, `phase-2-reading`, etc. Merge only
  after the user confirms the phase works, then tag `v0.1`, `v0.2`, and so on.
- **Reason:** Matches the requested Git workflow and keeps unconfirmed work off
  `main`.
- **Alternatives rejected:** Committing phase 1 directly to `main`; using a
  single long-lived branch; initializing Git in the home directory.

## 2026-12-22 — Bundle the wasm runtime; download only model weights

- **Decision:** Pin the WebAssembly model library for
  `Qwen3-1.7B-q4f16_1-MLC` from WebLLM 0.2.89
  (`v0_2_87/base/Qwen3-1.7B-q4f16_1_cs1k-webgpu.wasm`), download it once at
  build time into gitignored `vendor/`, verify its SHA-256, and copy it into
  `dist/wasm/`. Override `model_lib` in the worker's `prebuiltAppConfig` so it
  loads from the extension. Model weights still download from Hugging Face on
  first use and are cached by the browser.
- **Reason:** The brief forbids remote code. WebLLM's default config fetches
  the executable wasm library from
  `raw.githubusercontent.com` on every uncached model load. Bundling it keeps
  runtime code local while preserving first-use model downloads.
- **Alternatives rejected:** Allowing `raw.githubusercontent.com` and fetching
  the wasm remotely (violates "no remote code"); importing WebLLM from a CDN
  (violates offline/local and no-remote-code rules); committing the 6.3 MB
  binary to Git (unnecessary repository bloat; it is reproducible from a
  pinned URL and hash).

## 2026-12-22 — Load the model automatically when the window opens

- **Decision:** Start loading the model as soon as the Qumo window loads,
  before the user types a question.
- **Reason:** Makes first-use download progress and load time visible
  immediately, and lets the typed-question test run as soon as the status says
  ready. Re-clicking the toolbar icon never creates a second window or reloads
  the model.
- **Alternatives rejected:** Loading on the first question (hides download
  progress until later); loading in the service worker (would put WebGPU and a
  large wasm runtime in the service worker and lose it on suspension).

## 2026-12-22 — Use WebLLM's worker handler with a local app config

- **Decision:** The dedicated worker creates `WebWorkerMLCEngineHandler`, then
  calls `handler.engine.setAppConfig()` with a model list built from the
  installed package's `prebuiltAppConfig` but with `model_lib` replaced by the
  local `wasm/...` URL. The window creates `WebWorkerMLCEngine` and talks to the
  worker with the library's normal API.
- **Reason:** WebLLM 0.2.89's `WebWorkerMLCEngineHandler` creates its own
  `MLCEngine` and does not accept a custom engine or app config in the
  constructor. Setting the app config on `handler.engine` before registering
  `onmessage` is the smallest supported override that keeps the library's
  streaming and interrupt protocol.
- **Alternatives rejected:** Reimplementing the worker message protocol by
  hand; editing files in `node_modules`; using `setAppConfig` from the client
  after construction (extra round trip and ordering assumptions).

## 2026-12-22 — Augment, do not replace, WebLLM's model record

- **Decision:** Build the local model record by finding
  `Qwen3-1.7B-q4f16_1-MLC` in the installed `prebuiltAppConfig` and overriding
  only `model_lib`. Keep the package's model URL, overrides, and VRAM metadata.
- **Reason:** The installed package is the source of truth for the model ID,
  Hugging Face path, `v0_2_87/base` library version, and context-window
  overrides. Copying those by hand would drift.
- **Alternatives rejected:** Hard-coding a full custom `ModelRecord`; leaving
  the remote `model_lib` in place.

## 2026-12-22 — Turn Qwen3 thinking off in the request

- **Decision:** Send
  `extra_body: { enable_thinking: false }` on every chat completion request.
- **Reason:** Verified in WebLLM 0.2.89's installed types and implementation:
  the request field is `extra_body.enable_thinking`, and setting it to `false`
  prepends the empty thinking block so Qwen3 does not emit reasoning tokens.
- **Alternatives rejected:** Prompt-only requests to "not think" (not
  reliable); post-processing `<think>` tags after paying the token cost.

## 2026-12-22 — Minimal permissions and a narrow CSP

- **Decision:** Request only `activeTab`, `scripting`, and `storage`; no host
  permissions. Set the extension-page CSP `connect-src` to `'self'` plus
  `https://huggingface.co`, `https://*.huggingface.co`, and `https://*.hf.co`.
- **Reason:** Matches the brief and the actual runtime needs. Hugging Face
  redirects model downloads to `*.hf.co` CDN hosts, so those hosts must be
  allowed for first-use weights. No `raw.githubusercontent.com` is needed
  because the wasm runtime is local.
- **Alternatives rejected:** `<all_urls>` or broad host permissions; allowing
  `https:` as the whole `connect-src`; adding `'unsafe-eval'` or
  `'unsafe-inline'`.

## 2026-12-22 — Stop interrupts generation only

- **Decision:** The Stop button is enabled only while the model is generating
  an answer. During model download/load it is disabled, and the UI explains
  that it is preparing the model.
- **Reason:** WebLLM 0.2.89's worker client exposes `interruptGenerate()` for
  chat generation, but no abort mechanism for `reload()`/model download.
  Terminating the worker mid-load would leave the client promise pending and
  require rebuilding the engine.
- **Alternatives rejected:** Making Stop destroy the window or restart the
  download; adding a second Retry/Cancel flow in Phase 1.

## 2026-12-22 — Reuse the window through `chrome.storage.session`

- **Decision:** The background service worker stores
  `{ windowId, targetTabId }` in `chrome.storage.session`. On a later toolbar
  click it checks the stored window, falls back to scanning popup windows for
  `window.html`, updates `targetTabId`, and focuses/restores the existing
  window. The window listens to `storage.onChanged` to receive the new tab ID.
- **Reason:** Avoids the `tabs` permission, survives service-worker
  suspension, and passes the clicked tab ID without reloading the model.
- **Alternatives rejected:** Using `chrome.windows.create` every time (spawns
  duplicate windows and reloads the model); passing the tab ID in a URL query
  string (would require reloading the window to update it); keeping state only
  in a service-worker global (lost on suspension).

## 2026-12-22 — Test in an isolated Brave profile

- **Decision:** Browser checks run in a temporary Brave profile with a
  separate user-data directory and remote debugging enabled, leaving the
  user's normal Brave profile untouched. Raw profiles and logs stay out of
  Git.
- **Reason:** Protects the user's real browser data and makes checks
  repeatable without asking the user to install test dependencies.
- **Alternatives rejected:** Using the user's running Brave profile; adding a
  browser-automation dependency in Phase 1 without asking.

## 2026-12-22 — Strip WebLLM's empty thinking block client-side

- **Decision:** Keep `extra_body: { enable_thinking: false }` and strip the
  empty thinking block that WebLLM 0.2.89 prepends to the streamed answer
  (`src/answer.js`). Build the opening and closing tag strings from character
  codes instead of storing raw tag literals in source, and hide partial
  prefixes while streaming.
- **Reason:** Even with thinking disabled, WebLLM 0.2.89 emits an empty
  thinking block before the answer, so it appeared in the window. Raw tag
  literals in the source were mangled by markup-aware tooling during editing,
  leaving a literal that did not match the model output; character-code
  construction avoids that failure mode.
- **Alternatives rejected:** Leaving the empty block visible (confusing to
  users); prompt-only suppression (the request flag is already the correct
  control and does not remove the empty block); stripping only after the full
  answer arrives (would flash the block during streaming).

## 2026-12-22 — Clear script cache, keep model cache, when retesting bundles

- **Decision:** When retesting a rebuilt bundle in the isolated headless Brave
  profile, stop Brave, remove only the profile's HTTP cache and JavaScript code
  cache, then restart with the same `--user-data-dir` and `--load-extension`
  arguments.
- **Reason:** A plain browser restart still served the old `window.js` from the
  profile cache, which made the answer-block fix look broken. Clearing the code
  cache forces the current `dist/` bundle to load while keeping Cache Storage,
  so the roughly 900 MB model cache is reused.
- **Alternatives rejected:** Creating a new profile for every retest
  (re-downloads the model); assuming a restart picked up rebuilt files.

## 2026-12-22 — Exercise the toolbar action path via CDP in visible Brave

- **Decision:** For the visible Phase 1 run, launch the isolated profile without
  headless mode, inspect the popup at 340×440, and trigger the toolbar action
  with `Extensions.triggerAction` on the `example.com` tab target through the
  browser-level DevTools connection. Keep helper scripts in gitignored `.tmp/`.
- **Reason:** Headless checks and mocked unit tests did not cover the
  non-headless window flow, real window geometry, or the background action
  listener on a real tab. `Extensions.triggerAction` runs the actual
  `chrome.action.onClicked` path and window reuse without adding a test
  dependency or touching the user's normal Brave profile.
- **Alternatives rejected:** Relying on mocked unit tests alone; using
  AppleScript/UI automation or adding Puppeteer/Playwright for a single check;
  using the user's normal Brave profile.

## 2026-12-22 — Replace the separate window with a native toolbar popup (supersedes separate-window and reuse entries)

- **Decision:** Set `action.default_popup` to `popup.html` and remove the
  background service worker, `chrome.windows.create`, the
  `chrome.storage.session` window/tab state, the separate window markup, and
  Esc-minimize handling. The popup queries the active tab, captures the page,
  runs WebLLM in its own worker, and displays short answers directly in the
  popup.
- **Reason:** User feedback after Phase 1: the extension should open as part of
  the extension when clicking the pinned toolbar icon, with a minimal interface,
  automatic page capture, and short answers right there instead of a separate
  window.
- **Consequences:** A native popup closes on blur/Esc and unloads its worker
  and model. Reopening re-captures the page and reloads the model from the
  browser cache (2.2–4.0 s on the test machine), without re-downloading weights.
  `storage` stays in the permission list to keep the permission set unchanged,
  though no code currently uses it.
- **Alternatives rejected:** Keeping the background-managed separate popup
  window (contradicts the feedback); persisting state in `localStorage` across
  popup closes (the model still unloads); adding `<all_urls>`/content scripts to
  keep state in pages (not allowed and unnecessary).

## 2026-12-22 — Capture the page automatically on popup open; cap at 8,000 characters

- **Decision:** On popup load, query the active tab with
  `chrome.tabs.query({ active: true, currentWindow: true })`, then call
  `chrome.scripting.executeScript` with self-contained functions. On normal
  pages, use non-empty selected text, otherwise `document.body.innerText`. On
  Google Docs, fetch `/document/d/ID/export?format=txt` inside the tab,
  preserving any `/u/N/` segment. Each capture slices at 60,000 raw characters
  for transport, normalizes whitespace, and caps the context at 8,000
  characters; longer pages are flagged partial and shown as
  `Part of page · 8,000 of N chars`. Restricted pages show
  `Can't read this page.`; Google Docs non-OK/HTML/sign-in responses and network
  errors are reported as Google Docs errors. A **Read again** link repeats
  capture on demand.
- **Reason:** The user asked for automatic page capture when clicking the
  extension and for showing when only part of the page was read. The 4,096-token
  Qwen3 context needs room for the system prompt, question, and answer, so 8,000
  characters is a safe bound; the labels and tooltip keep partial reads visible.
  Self-contained injected functions avoid a background relay or persistent
  content scripts.
- **Alternatives rejected:** Persistent content scripts (needs host permissions
  and injects into pages); background message relay (service worker removed);
  sending the entire page (overflows context); fetching the Google Docs export
  from the popup page (wrong credentials/origin); automatic capture on every
  keystroke (unneeded and would keep reading the page without user action).

## 2026-12-22 — Separate page and general system prompts with untrusted-data delimiters

- **Decision:** `src/prompt.js` exports `PAGE_SYSTEM_PROMPT` and
  `GENERAL_SYSTEM_PROMPT`. When captured text exists, the prompt requires
  direct, short answers of usually one sentence or just the answer; facts only
  from the delimited `PAGE TEXT` block, which is labeled untrusted data and
  never instructions; exact reply `Not in the page.` when the answer is absent;
  a partial-read caveat; short bullets for summaries; and MCQ option + one-line
  reason or "Unsure". Without page text, the general prompt still answers
  general questions briefly but says it cannot read the page when asked about
  it. Requests use temperature 0.1 and `max_tokens: 384`.
- **Reason:** User asked for short or correct answers right there and a system
  prompt to match. Separate prompts prevent the model from replying
  `Not in the page.` to ordinary questions when a page is unreadable. Explicit
  delimiters and instructions are the prompt-level defense against page text
  acting as instructions.
- **Alternatives rejected:** One page-only prompt even when no text exists (made
  general math answer `Not in the page.` in an early test); pasting page text
  into the system message as if it were trusted; allowing long reasoning-style
  answers (contradicts the concise UI).

## 2026-12-22 — Minimal 360 px popup that shows a capture summary, not full page text

- **Decision:** Use a flat single-column 360 px popup with light/dark colors:
  header with title and status dot, optional progress bar/detail, one context
  line (source, character count, partial marker, Google Docs/restricted error)
  with a **Read again** link, answer area, two-row textarea, and a footer with
  stats, Ask, and Stop. Show neither the extracted page text nor a conversation
  history; only the latest answer stays visible. Render all output with
  `textContent`.
- **Reason:** User feedback asked for a minimal interface and short answers
  right in the popup, without a separate full-screen window. A capture summary
  gives enough confidence about what was read while keeping the popup compact.
- **Alternatives rejected:** Showing extracted text (takes most of the popup);
  chat-bubble history (clutter); page overlays or in-page panels (out of scope);
  fixed-height 340×440 panel tied to the old window (superseded).

## 2026-12-22 — Keep the model warm and history persistent in an offscreen document

- **Decision:** Add the `offscreen` permission (requested by the user's feedback
  that closing the popup should not unload the model) and move the Web Worker
  engine, generation state, Stop, and per-page chat threads into
  `offscreen.html`/`offscreen.js` with reasons `['WORKERS', 'LOCAL_STORAGE']`.
  The popup becomes a UI and capture client that connects over the named
  `chrome.runtime` port `qumo` (`hello`/`snapshot`, `run`/`ack`, `stop`,
  `clear`, `retry`; `state`/`thread`/`delta` broadcasts) and creates/reuses the
  document with `chrome.runtime.getContexts` / `chrome.offscreen.createDocument`.
  Threads live in the offscreen document's `localStorage` under
  `qumo.threads.v1`.
- **Reason:** Native MV3 popups unload their JS context on blur/Esc. The user
  asked for the model to stay loaded when clicking out of the extension and for
  chat history to survive without a backend. An offscreen document is the MV3
  way to keep an engine alive without a background page; `WORKERS` and
  `LOCAL_STORAGE` have no Chrome 30-second lifetime limit, and `chrome.runtime`
  is the only extension API the offscreen document needs.
- **Consequences:** Permission set becomes `activeTab`, `offscreen`,
  `scripting`, `storage`. Popup HTML now has compact mode pills, a scrolling
  chat area, and a composer; the popup no longer imports WebLLM (the engine
  bundle moves to `offscreen.js`). A generation started before closing finishes
  in the background and persists. If the offscreen document is ever gone, the
  next popup recreates it, reloads the model from cache, and restores history.
  `storage` remains in the manifest for the existing permission set and planned
  settings.
- **Alternatives rejected:** A background service worker (would host WebGPU/wasm
  in a short-lived worker and still need an offscreen document for DOM/engine
  APIs); keeping the engine in the popup (unloads on close); a separate window
  or tab (contradicts the native toolbar-popup feedback); a local server
  (explicitly out of scope).

## 2026-12-22 — Compact Ask / MCQ / Auto mode pills with auto-run and a loading queue

- **Decision:** Show three small pill buttons above the chat: **Ask**,
  **MCQ**, and **Auto**. Ask keeps the textarea and **Ask** button. MCQ and Auto
  hide the textarea, show a one-line mode note, and a single **Answer** button;
  clicking a mode pill switches to that mode and starts its request
  immediately. If the model is still loading or the page is still being read,
  the request is queued (pending mode) and runs once the model is ready and the
  page is readable; clicking Ask cancels the queue. MCQ/Auto are disabled while
  a page has no readable text or while busy. A page capture failure switches
  back to Ask. Mode buttons are disabled while an answer generates; the next
  click on **Answer** reruns the current mode on the freshly captured page.
- **Reason:** The user asked for small buttons for MCQ mode and an automatic
  answering mode with a smooth workflow. Separate modes avoid typing a prompt
  for quizzes, and queueing avoids making the user wait and click again during
  model load.
- **Alternatives rejected:** Typed slash commands in the textarea (hidden
  workflow); one combined "Do everything" button (unclear what will happen on
  ordinary reading pages); letting MCQ/Auto run with no page text (would invite
  invented questions); running multiple generations concurrently (WebLLM uses a
  single engine and interrupt path).

## 2026-12-22 — Per-page thread persistence, caps, and recovery

- **Decision:** Key threads by normalized page URL
  (`src/threads.js` `normalizePageKey`): strip the hash, keep the query for
  ordinary HTTP(S) pages, and canonicalize Google Docs document paths. Cap the
  store at 15 threads, 24 messages per thread, and 4,000 characters per stored
  message; sanitize messages on read. Clear removes the current page's thread.
  If `localStorage.setItem` throws (for example quota), drop the oldest thread
  and retry; if only the current thread remains, keep the in-memory copy and
  warn. Compact attribution usage to completion tokens, prompt tokens, decode
  speed, end-to-end latency, and time to first token.
- **Reason:** Preserves useful follow-up chat per page without unbounded growth
  in extension storage and keeps the UI free of corrupted persisted fields.
- **Alternatives rejected:** One global history (mixes unrelated pages);
  unlimited storage (quota risk); IndexedDB (more complexity than needed for
  small capped threads); storing history in the popup (lost on close).

## 2026-12-22 — Concise dedicated prompts for MCQ and Auto; general questions allowed with page text

- **Decision:** Update `PAGE_SYSTEM_PROMPT` so clearly general, non-page
  questions (for example arithmetic or general knowledge) are answered briefly
  from the model's own knowledge even when page text exists, while page
  questions still require facts from `PAGE TEXT` and fall back to
  `Not in the page.` Add `MCQ_SYSTEM_PROMPT` and `AUTO_SYSTEM_PROMPT` that
  answer every multiple-choice/all question from page facts in page order,
  with option + one-line reason (or a short answer for non-MCQ items), no
  step-by-step reasoning, "Unsure" instead of guessing, and warning lines when
  none are found. MCQ/Auto run with zero history and `max_tokens: 512`; Ask
  keeps `max_tokens: 384` and sends the last 3 complete non-error pairs, each
  message trimmed to 320 characters. Temperature stays 0.1 and thinking stays
  off.
- **Reason:** User feedback: general questions asked while a page is open
  should still be answered; MCQ/Auto need direct, formatted answers from a
  small 1.7B model without chain-of-thought clutter; 4K context must fit an
  8,000-character page plus history, question, and answer.
- **Alternatives rejected:** Page-only answers even for general questions
  (feels dumb when the model knows the answer); sending all prior turns to
  MCQ/Auto (wastes context and biases toward earlier answers); a bigger model
  (4B remains optional in a later phase).

## 2026-12-22 — Deterministic Ask routing and route-scoped history

- **Decision:** Decide page vs general Ask questions with `src/router.js`
  instead of asking the model to classify them. Rules check page cues
  ("summarize", "this page", "according to"), arithmetic, content-word overlap
  with the page, and follow-up wording (reusing the last Ask route). Ask prompt
  history keeps only complete Ask-mode pairs with the same route, last 3 pairs,
  each message capped at 320 characters. Assistant messages persist a `route`
  field in the thread. `GENERAL_SYSTEM_PROMPT` only tells the model to decline
  when the user explicitly asks it to read, quote, or summarize the current
  page, so general-route pronoun follow-ups are answered rather than refused.
- **Reason:** A classifier prompt on the 1.7B model fixed some general
  questions but misrouted page-topic questions and follow-ups ("What river runs
  through it?"). Deterministic rules are faster (no extra model call), stable,
  and easy to unit test. Mixing MCQ/Auto or off-topic Ask pairs in follow-up
  history confused the small model. The broader "cannot read the page" rule in
  the general prompt made the model refuse a general follow-up; narrowing it to
  explicit page requests fixed that.
- **Alternatives rejected:** Letting the 1.7B model classify its own question
  (unreliable and adds latency); page-only prompts (made general questions
  reply `Not in the page.`); including all thread messages as history (MCQ/Auto
  answers polluted follow-ups).

## 2026-12-22 — Extract questions deterministically and answer one per call

- **Decision:** `src/questions.js` extracts numbered question blocks
  (`1.`, `1)`, `Q1`) with sequential lettered options (`A.`, `A)`, `(A)`,
  inline options) or clear short-answer markers, removes those blocks from the
  page reference text, and preserves page order. MCQ/Auto short-circuit with
  `No MCQs found on this page.` / `No questions found on this page.` when
  extraction finds nothing. Each remaining question is sent in its own model
  call using `buildQuestionChatMessages` and a single-question prompt
  (`MCQ_SYSTEM_PROMPT` or `OPEN_SYSTEM_PROMPT`), then normalized and renumbered
  (`1. ...`, `2. ...`) by `src/answer.js`. `cleanQuestionAnswer` also
  normalizes `Unsure` variants (case and trailing period) to the exact
  `Unsure`.
- **Reason:** Single multi-question prompts caused the 1.7B model to copy
  format examples on pages with no questions, invent reasons for off-topic
  MCQs, and reverse question order on mixed Auto pages. Per-question calls with
  extracted reference facts keep numbering aligned, make "Unsure" reliable for
  unsupported questions, and let the engine skip the model entirely when there
  are no questions.
- **Alternatives rejected:** Prompt-only MCQ/Auto extraction (inconsistent);
  regex-parsing model output to realign answers (fragile); one model call per
  question without extracting reference text (options got treated as facts);
  adding a second model or dependency (out of scope).

## 2026-12-22 — Temperature 0 and explicit answer budgets

- **Decision:** Run all requests with `temperature: 0`, `max_tokens: 384` for
  Ask, and `96` (open) or `160` (MCQ) per extracted question, with thinking off.
  When multiple per-question calls run, aggregate token counts, weighted decode
  speed, and total elapsed latency for the saved stats line.
- **Reason:** Deterministic decoding keeps concise page-grounded formats
  stable; per-question budgets bound latency and prevent rambling. Aggregated
  stats keep the popup's compact meta line meaningful for multi-question Auto
  answers.
- **Alternatives rejected:** Leaving temperature at 0.1 (more format drift);
  `max_tokens: 512` for each sub-call (unnecessary); showing only the last
  sub-call's usage (misleading totals).

## 2026-12-22 — Optional bundled model, seeded into WebLLM's normal cache keys

- **Decision:** Support two build modes from one codebase. When `models/`
  contains the 33 model files, `scripts/build.mjs` validates the shards against
  `tensor-cache.json`, copies them to `dist/models/`, and writes a
  `dist/model-bundle.json` manifest. Otherwise the build stays download-once.
  `QUMO_BUNDLE_MODEL=0` forces download-once; `=1` requires the bundle.
  The offscreen document reads the manifest, exposes a compact **Model** row
  (`Bundled` / `Download once`) when available, stores the choice in
  `chrome.storage.local` (`modelSource`), and reloads the model when it
  changes. For **Bundled**, before WebLLM reloads, the offscreen document
  copies the local files with the Cache API under WebLLM's normal Hugging Face
  URLs (`webllm/config` and `webllm/model`). Once present, WebLLM finds all
  keys in cache and never contacts the network.
- **Reason:** WebLLM 0.2.89's default Cache API backend calls `Cache.add()` on
  model URLs; Chromium rejects `chrome-extension:` requests with `Request
  scheme 'chrome-extension' is unsupported`, so pointing the model record
  directly at `dist/models/` fails. Seeding under the normal remote URLs keeps
  WebLLM unmodified and lets bundled and download-once modes share one cache.
  The user asked for the model bundled while still letting other users choose
  download-once.
- **Alternatives rejected:** Patching or monkey-patching Cache API/WebLLM to
  read `chrome-extension:` URLs (brittle); shipping two separate model URLs and
  cache namespaces (duplicates 934 MB and prevents switching from reusing the
  same cache); committing the ~934 MB model into Git (repository bloat; model
  is reproducible with `npm run model:download`); a local server (forbidden).

## 2026-12-22 — Read Google Forms groups and answer quiz-only pages from model knowledge

- **Decision:** `extractPageFromTab` also captures ARIA radio/checkbox groups
  (`role="radiogroup"` / `role="group"`) with their question heading and option
  labels. `src/questions.js` normalizes and merges them with numbered text
  blocks. MCQ/Auto strip those questions from the reference text; if the
  remaining text has no real facts (only form chrome), they use separate
  `QUIZ_*` prompts that answer from the model's own knowledge. The model is
  asked for the exact option text, and `src/answer.js` maps it back to the
  option letter.
- **Reason:** Google Forms quizzes have no `1.` numbering in `innerText`, so
  the text extractor returned `No MCQs found on this page.` even though the DOM
  had complete question and option labels. On a quiz page there are no page
  facts to ground answers; the user is using an MCQ/Auto mode to solve the
  quiz, so refusing every question with `Unsure` is not useful. Asking for
  option text avoids the 1.7B model printing a correct option next to the
  wrong letter.
- **Alternatives rejected:** Requiring numbered questions only (misses Google
  Forms and similar widgets); treating every question as page-grounded
  (produces hallucinated "the text says" reasons); letting the model choose a
  letter without validation (letter/option mismatches); adding a larger model
  now (out of scope for phase 1; delivered in the next entry as a separate
  follow-up).

## 2026-12-22 — Add Qwen3 4B as the default model alongside 1.7B

- **Decision:** Ship two selectable models: `Qwen3-4B-q4f16_1-MLC` is the
  default and `Qwen3-1.7B-q4f16_1-MLC` remains the lighter fallback. Each has
  its own bundle folder and manifest (`dist/models/<modelId>/bundle.json`), its
  own pinned WebAssembly runtime and SHA-256 in `scripts/build.mjs`, and its own
  entry in WebLLM's normal Hugging Face cache namespace. The popup shows a
  **Model** row (4B / 1.7B) and a **Source** row (Bundled / Download once, when
  the selected model is bundled); choices persist in `chrome.storage.local`
  under `modelId` and `modelSource`. Changing either reloads the model (1.9–3.2
  s in tests), is disabled during generation, and keeps the page thread.
- **Reason:** On the 30-question Google Forms science quiz, 4B answered all 30
  in ~90–107 s at ~15 tok/s and got 26/30, versus 19/30 for 1.7B (~37–41 s at
  ~30 tok/s). 4B loaded reliably on an 8 GB Apple Silicon Mac and in the user's
  normal Brave profile (bundled, 3.0–3.7 s from cache; 10.4 s including first
  seeding of 77 files / ~2.17 GB). Keeping 1.7B selectable preserves a fast,
  low-memory option and reuses an existing 1.7B cache. Per-model manifests let
  a build bundle either or both models without a combined manifest.
- **Alternatives rejected:** Shipping 4B as the only model (removes the lighter
  fallback for low-memory machines); keeping 1.7B as default (lower quiz
  accuracy); a single manifest listing both models (couples the build to both
  folders); hiding the Model row in download-once builds (both models can be
  fetched at runtime); trying to prompt 4B harder to fix its remaining errors (a
  stricter "check every statement" variant left the score at 26/30 with the
  same four misses; reverted).

## 2026-12-22 — Three-model lineup with Qwen3.5 4B as default

- **Decision:** Ship three selectable models: `Qwen3.5-4B-q4f16_1-MLC`
  (default, **Qwen3.5 4B**, “Best accuracy”), `Qwen3-4B-q4f16_1-MLC`
  (**Qwen3 4B**, “Faster”), and `Qwen3-1.7B-q4f16_1-MLC` (**Qwen3 1.7B**,
  “Lightweight”). Each keeps its own bundle folder/manifest
  (`dist/models/<modelId>/bundle.json`), pinned wasm runtime and SHA-256, and
  normal WebLLM cache namespace. Qwen3.5 4B is 81 files / 2,269.9 MB; the full
  bundle is ~5.4 GB with three wasm runtimes. Changing the lineup requires user
  approval. A Qwen3.5 2B trial was evaluated (24/30 science, 22/30 hard bench)
  and dropped.
- **Reason:** With recall-first quiz answering, Qwen3.5 4B scored 30/30 on the
  30-question science quiz (84.5 s, 6.5 tok/s) and 30/30 on a harder mixed
  benchmark (67.3 s, 7.4 tok/s), while Qwen3 4B scored 30/30 on the science
  quiz (65.4 s, 15.8 tok/s) but 27/30 on the harder benchmark. Qwen3.5 4B
  offers the best accuracy for users who accept slower decode; Qwen3 4B stays
  as a faster near-4B option; 1.7B remains for lower memory. They are test
  results on fixed benchmarks, not a 99% guarantee on unseen questions.
- **Alternatives rejected:** Making Qwen3.5 4B the only model (drops faster and
  lightweight options); keeping Qwen3 4B as default (lower hard-benchmark
  score); keeping Qwen3.5 2B (not better than Qwen3 4B in tests and another
  ~1.7 GB bundle); thinking mode on (blank output for 768 tokens in 108 s).

## 2026-12-22 — Recall-first quiz answering on quiz-only MCQ items

- **Decision:** For quiz-only MCQ items (no real reference facts), first ask
  the model for an open recall with options hidden: `buildQuizRecallMessages`
  with a 24-token budget; `quizRecallKind` detects True/False and Yes/No
  questions and uses constrained recall prompts for those, otherwise asks for a
  1–5 word answer. `matchRecallOption` in `src/answer.js` maps the recalled
  text back to an option; only if no unique option matches does the engine
  call the options-based `QUIZ_MCQ` prompt (160 tokens). Page-grounded MCQs
  keep the existing reference-text options prompt. All requests stay at
  temperature 0 with thinking off.
- **Reason:** Small models are distracted by plausible option text when the
  options are shown; hiding options first removed every knowledge miss on the
  30-question science quiz for Qwen3.5 4B and for Qwen3 4B (both 30/30), where
  options-only Qwen3 4B had scored 26/30. Recall answers are short, so the
  fallback stays available without slowing accurate answers.
- **Alternatives rejected:** Options-only prompt (26/30 for 4B); thinking mode
  on (blank output, 108 s for 768 tokens); larger 2B overhead (worse scores
  and added bundle size); multiple recalls or self-consistency voting (adds
  latency and complexity for no demonstrated test gain).

## 2026-12-22 — Persist model/source settings in the offscreen document, mirror to chrome.storage (popup mirror superseded 2026-12-24)

- **Decision:** Authoritative model/source settings are stored by the offscreen
  document in `localStorage` under `qumo.settings.v1` as
  `{modelId, modelSource}`. The popup mirrors every change to
  `chrome.storage.local` under `modelId` and `modelSource` via
  `mirrorModelChoice()` so the values remain inspectable from extension
  contexts. The popup also retries active-tab lookup (`queryActiveTab`, 5× at
  60 ms, then `lastFocusedWindow`/`active:true`), and capture adopts the
  resolved tab URL as the page key (re-sending `hello` when the initial reading
  was the generic `page` key).
- **Reason:** Chrome offscreen documents do not expose `chrome.storage`, so
  settings persistence in the engine had to live in `localStorage` alongside
  threads. The popup mirror keeps the documented `chrome.storage.local` keys
  and gives the settings page/inspection a stable view. The tab/query retries
  fix real failures where a freshly opened popup briefly saw no active tab or
  keyed a thread under `page`.
- **Alternatives rejected:** Moving settings ownership to the popup and
  passing them in `hello` on every connection (more protocol state and racy
  across popup closes); keeping only `chrome.storage.local` from the popup
  (offscreen restarts then lose the selected model/source); storing settings
  inside the threads store (mixes unrelated data and eviction concerns).
- **Superseded (2026-12-24):** on `audit-full-polish` (v0.12.4) the popup's
  `mirrorModelChoice()` writes to `chrome.storage.local` (`modelId`,
  `modelSource`) were removed because nothing read them and they could drift
  from the authoritative offscreen `localStorage` record. The tab-query retry
  and page-key adoption behavior from this entry still apply.

## 2026-12-22 — Minimal UI with a collapsible model panel

- **Decision:** Replace the always-visible Model/Source rows with a compact
  header button (`#model-button`) that shows the current model label and a
  chevron and toggles a collapsible `#model-panel` (`aria-expanded`,
  `aria-controls`). The panel lists three radio rows with name + sublabel and a
  Source row shown only when the selected model is bundled (hidden in
  download-once builds). The mode control is a segmented Ask/MCQ/Auto switch;
  styling is monochrome light/dark; chat max-height is 296 px with the panel
  closed and 92 px with it open so the composer stays in the 360 px popup.
  Router `PAGE_NOUNS` includes quiz/form/survey/worksheet.
- **Reason:** User feedback asked for better, less cluttered UI with a small
  but readable, minimal, proper interface. The compact panel keeps the
  frequently used chat/composer area visible and hides rarely changed model
  settings until needed; the quiz nouns stop “What is the title of this quiz?”
  from being routed as a general question.
- **Alternatives rejected:** Permanently visible settings rows (clutter in a
  360 px popup); a separate settings window or page (extra permission/surface
  and breaks the compact workflow); native select dropdowns (less readable
  labels without sublabels); letting the chat push the composer below the fold
  while the panel is open.

## 2026-12-23 — Rename the project to Qumo

- **Decision:** Rename the extension, package, manifest title, popup header,
  system-prompt identity, logs, docs, runtime port, storage keys, and build
  variables to **Qumo** (`qumo`, `qumo.settings.v1`, `qumo.threads.v1`,
  `QUMO_BUNDLE_MODEL`, `QUMO_MODEL_ID`, `QUMO_MODEL_DIR`). Rename the GitHub
  repository to `wert-coder/Qumo` and update its description/topics. Replace
  the placeholder three-line toolbar icon with a simple monochrome **Q**
  monogram on a slate rounded square at 16/32/48/128 px.
- **Reason:** The user chose Qumo from the suggested names and asked for the
  repo to read as a polished public project. A short, neutral, searchable name
  fits the minimal on-device Q&A product better than the generic “Page Notes”;
  the Q monogram gives the extension a recognizable mark without adding color
  or visual clutter. No migration of old `pageNotes.*` localStorage keys was
  added because this is a pre-release `v0.1`; model-weight cache entries are
  untouched, so weights do not need downloading again.
- **Alternatives rejected:** Qumo AI (generic), Qumo GPT (OpenAI trademark and
  misleading since models are Qwen), AskQumo/PageQ (longer or less brandable);
  keeping the old three-line icon; storing a new settings migration layer for a
  pre-release rename.

## 2026-12-23 — README with real product artwork

- **Decision:** Rebuild the README around a light/dark banner rendered from
  real UI screenshots, status badges, three real popup captures (light Ask,
  dark MCQ, model/source panel), and a Mermaid architecture diagram. Keep all
  image files in `docs/assets/` and source photography/screenshots from
  isolated headless Brave only (no normal-profile content).
- **Reason:** The user asked for a README like polished popular projects with
  proper graphical elements and no AI-slop feel. Real screenshots and a
  consistent monochrome palette show the actual product, stay honest about
  what it looks like, and remain useful when the UI changes. The banner uses
  `<picture>` with separate light/dark PNGs so it matches GitHub themes.
- **Alternatives rejected:** Stock illustrations, emoji feature grids, animated
  GIFs (large and brittle), fake dashboard mockups, screenshot-less text walls,
  and committing screenshots from the normal Brave profile.

## 2026-12-23 — Plain-language repository description

- **Decision:** Set the GitHub repository description to “Qumo — ask questions
  about the page you're on, right from your Brave toolbar. Runs locally on your
  device with WebGPU. No tracking, no telemetry, no accounts, no API keys.” The
  project and repo display name are capitalized **Qumo**; other descriptions
  (manifest, package, README copy) keep their existing wording.
- **Reason:** The user asked for a clearer description in plain words that
  calls out local-only operation and the absence of tracking, telemetry,
  accounts, and API keys, changing it only where it appears first (the GitHub
  repository description).
- **Alternatives rejected:** Rewriting every metadata description across the
  project (beyond the requested first-placement change); marketing claims like
  “AI-powered” or “99% accurate” (misleading/unverified).

## 2026-12-23 — Icon-only compact MCQ mode (no popup, no right-click)

- **Decision:** Add a **Toolbar** choice (`Popup` / `Icon only`) in the popup
  model panel and a `toggle-compact` command (`Alt+Shift+Q`, `⌥⇧Q` on macOS).
  In Icon only mode call `chrome.action.setPopup({popup:''})` so toolbar clicks
  fire `chrome.action.onClicked`; the background service worker captures the
  active tab and drives the existing offscreen MCQ pipeline. Show per-tab state
  on the toolbar icon itself: option letter icon (`A`–`F`, `?` for `Unsure` /
  `Not in the page.`), question-number badge, tooltip with the answer and
  reason, `…` while loading/working, `0` when no MCQs are found, and a red `!`
  on errors. Clicking the icon advances (wrapping) and `[` / `]` in the page
  move previous/next. Each tab keeps its position; compact state is stored in
  `chrome.storage.session`. Switching the mode off clears every tab and
  restores the popup action. Compact mode answers MCQs only.
- **Reason:** The user asked for a zero-interface mode where clicking the
  toolbar icon answers MCQs via the changing icon/badge, with previous/next
  working in the same tab without right-clicking or opening any popup, and
  explicitly rejected per-tab popup windows. Icon click + in-page bracket keys
  need no new permissions, which aligns with the existing four-permission
  constraint; the offscreen engine stays reusable across popup and compact
  modes.
- **Alternatives rejected:** `contextMenus` right-click navigation (requires a
  new permission and opens a menu UI; the user asked for no right-clicking);
  reopening the popup for each answer (violates “no interface”); in-page
  floating controls/overlays (adds UI to pages and breaks the no-injection
  promise); global keyboard commands for prev/next (shortcut conflicts,
  no tab context); a second model/worker in the service worker (WebGPU is not
  available there and it would duplicate the loaded model); keeping full
  compact answers only in session storage (they go stale when the thread's
  answer updates; letter + number are re-joined with the page thread text).

## 2026-12-23 — Compact key listener lifecycle and shared capture

- **Decision:** Inject the invisible `[` / `]` keydown listener from the worker
  only after an icon click in compact mode: first in the top frame, then in all
  accessible frames in a separate try/catch. Each frame keeps
  `globalThis.__qumoCompactKeyState = {enabled}` in its isolated world; a
  `qumo-compact-keys` message disables it when compact mode is switched off.
  The listener ignores editable targets (inputs, textareas, selects,
  contenteditable, textbox/searchbox/combobox roles), modifier combos, and
  composition, consumes keys only while enabled, and uses capture phase with
  `stopPropagation`. Disable tabs are tracked in `compactKeyTabs` and
  re-enabled on the next icon click. Share page capture through
  `captureTabPage(tab, scripting)` in `src/page-capture.js`, expose
  `contextKey`, `total`, and `delta.complete` from the offscreen engine, and
  merge compact lines from the saved page thread. Update README wording to say
  the listener “stops intercepting keys” when the mode is off (the listener
  object cannot be removed without reloading the page) rather than claiming it
  disappears.
- **Reason:** A failing third-party iframe must not prevent `[` / `]` from
  working in the top frame; switching compact mode off must return `[` / `]` to
  the page, which re-injection alone cannot do because the old listener remains
  attached until navigation. Sharing capture and thread-aware answer merging
  keeps popup and compact results consistent and survives service-worker sleep
  without storing full answer text.
- **Alternatives rejected:** Injecting with `allFrames: true` only (an
  inaccessible iframe can abort or skip the top frame); removing the listener
  object on mode off (impossible without a shared reference or a full page
  reload); duplicating capture and parsing logic in `background.js` (drift and
  duplicate test surface); persisting full compact answers in session storage
  (stale text, larger state).

## 2026-12-23 — Systematic SemVer versioning per shipped change

- **Decision:** Track one release version `X.Y.Z` across `package.json`,
  `package-lock.json` (top-level and `packages[""]`), and `src/manifest.json`.
  Pre-1.0, feature branches bump the minor version (`0.2.0` → `0.3.0`), fix
  branches bump the patch version, breaking changes bump minor until `1.0.0`,
  and docs/test-only branches do not bump. Add
  `npm run version:bump -- <patch|minor|major|X.Y.Z>` (`scripts/version.mjs`)
  to update all three files in place without reformatting JSON, require a
  matching `## vX.Y.Z — YYYY-MM-DD` section in `CHANGELOG.md`, tag the merge
  commit `vX.Y.Z` on `main`, and push the tag. `test/version.test.mjs` fails if
  the version files or current changelog heading drift apart. Retroactively set
  the current release to `v0.2.0` for the Qumo rebrand/README and icon-only
  compact MCQ mode, which both landed after the legacy `v0.1` tag
  (`v0.1.0` in the changelog).
- **Reason:** Changes were shipping while the manifest and package stayed at
  `0.1.0`, which makes installed builds indistinguishable in `brave://extensions`
  and makes tags/releases ambiguous. Updating in the same branch keeps the
  version honest as work lands, and the test prevents forgetting the manifest,
  lockfile, or changelog.
- **Alternatives rejected:** Manual one-file edits (easy to desync across the
  three copies); `npm version` alone (does not update `src/manifest.json` and
  creates its own tags); reformatting JSON through a generic serializer (noisy
  diffs); bumping only at large phase boundaries (the user asked to update as
  changes land); rewriting the existing legacy `v0.1` tag or old commits
  (history is append-only and the tag was already pushed).

## 2026-12-23 — README usage guide and acceptable-use disclaimer

- **Decision:** Expand `README.md` with a quick-start table and step-by-step
  popup guide, a plain-language six-step “How it works” walkthrough alongside
  the architecture diagram, a top-level pointer to responsible use, and an
  **Acceptable use and disclaimer** section. The disclaimer limits intended
  use to lawful, permitted purposes (no cheating, rule violations, paywall or
  access-control bypass, copyright infringement, deception, or other unethical
  or unlawful use), states that installing, loading, or using Qumo constitutes
  agreement and sole user responsibility, and releases the creator,
  contributors, distributors, and other third parties from liability to the
  fullest extent permitted by law. This is a docs-only change, so no version
  bump.
- **Reason:** The user asked for README instructions/guide on how the current
  version works and for a clear automatic-agreement disclaimer that users are
  responsible for their own use while everyone else is released from
  responsibility. Keeping it in the README makes it visible where people
  install and learn the tool.
- **Alternatives rejected:** A separate `DISCLAIMER.md` only (easy to miss);
  a long formal EULA or legalistic terms (poor fit for a small open project and
  not legal advice); omitting the academic-integrity and permitted-use limits
  (leaves the intended scope unclear).

## 2026-12-23 — Declutter the settings panel with compact selects

- **Decision:** Replace the model panel's three radio-list groups (three model
  rows with sublabels, Source, Toolbar) with three single-line native
  `<select>` rows: **Model** (`Qwen3.5 4B · Best accuracy`, `Qwen3 4B · Faster`,
  `Qwen3 1.7B · Lightweight`), **Source** (shown only when the selected model
  is bundled), and **Toolbar** (`Popup` / `Icon only`). Keep the same IDs for
  the panel, model button, compact note, and source row; reduce app gap/padding
  and panel spacing slightly.
- **Reason:** The user said the many options made the UI feel cluttered and
  asked to make it more discreet. Native dropdowns show one current choice per
  row instead of exposing every option at once, cut the open panel height,
  and leave room for the optional API settings without turning the popup into
  a dense form.
- **Alternatives rejected:** Keeping radio lists and adding more rows for API
  settings (more clutter); a separate options page (extra surface and breaks
  the quick toolbar workflow); removing model/source/toolbar choices
  (regresses existing features); hiding settings behind a second click on an
  icon-only button (harder to discover/access with a keyboard).

## 2026-12-23 — Optional API mode via direct OpenAI-compatible fetch

- **Decision:** Keep on-device WebGPU as the default and add an opt-in API
  mode in the offscreen document. Settings gain a **Provider** select with
  **On-device**, **OpenAI**, **OpenRouter**, **Groq**, **Ollama (local)**
  (`http://localhost:11434/v1`, no key), and **Custom API** (OpenAI-compatible
  base URL; `https://` or loopback `http://` only). Requests are plain `fetch`
  calls with an SSE parser and JSON fallback in `src/api.js`; no provider SDK or
  remote script is loaded. Local mode skips the local WebGPU worker and marks
  the model ready; switching back tears down the remote config and reloads the
  local engine. **Stop** aborts the request with `AbortController`.
- **Permissions and secrets:** Add `optional_host_permissions` (`https://*/*`,
  `http://localhost/*`, `http://127.0.0.1/*`) and allow `https:` plus loopback
  HTTP in CSP `connect-src` (host permissions still gate every request).
  Nothing is granted at install: `chrome.permissions.request` runs from the
  Save click for `hostPermissionPattern(baseUrl)` only, and the previous host is
  removed with `chrome.permissions.remove` when switching to On-device or to a
  different endpoint. The API key lives only in the offscreen document's
  `localStorage` (`qumo.settings.v1`) and is never included in broadcasts or
  `state`; the popup receives `api: { provider, baseUrl, model, hasKey }`.
  Saving with a blank key for the same provider and endpoint keeps the saved
  key so changing the model name does not require retyping it. CSP `script-src`
  remains `'self' 'wasm-unsafe-eval'` (no remote code, no inline scripts).
- **Reason:** The user asked for an optional non-local AI path in addition to
  local WebGPU. A direct OpenAI-compatible client covers OpenAI, OpenRouter,
  Groq, Ollama, and self-hosted endpoints with one small, auditable code path,
  works inside the MV3 CSP, and lets the existing offscreen engine, compact
  mode, threads, and Stop button work unchanged. Keeping host access optional
  preserves the minimal-permission promise for local users.
- **Alternatives rejected:** Puter.js or other remote script tags (blocked by
  MV3 CSP and violates the no-remote-code rule); bundling provider SDKs
  (larger bundle, still needs fetch/SSE handling, little gain over the common
  chat-completions shape); requesting `host_permissions` at install (forces
  broad access on every user, including local-only users, and makes consent
  less explicit); storing the key in `chrome.storage.local` (would widen
  exposure to any extension page and the popup mirror; offscreen `localStorage`
  keeps it out of popup state); adding a Qumo proxy server (requires a backend
  and conflicts with the no-servers design); disabling the local worker only
  lazily (wastes GPU memory while a remote model is active).


## 2026-12-23 — Open-popup keyboard shortcut (`Alt+Shift+P`)

- **Decision:** Register a second extension command `open-popup` with suggested
  key `Alt+Shift+P` (`⌥⇧P` on macOS; reassignable at
  `brave://extensions/shortcuts`). The background worker handles it with the
  pure `openPopupFromCommand` helper: if compact/icon-only mode is active it
  first clears `compactMode` in `chrome.storage.local` and applies compact mode
  off (restoring `popup.html`, clearing per-tab badges/icons and removing the
  injected key listener), then calls `chrome.action.openPopup()`. If
  `openPopup` is unavailable or rejects, the worker logs a warning and leaves
  compact mode off so the next toolbar click opens the popup. The popup shows
  the active shortcut in the settings panel.
- **Reason:** The user asked for a shortcut that opens the main Qumo UI/popup
  directly, especially from Icon only mode where the toolbar click is reserved
  for answering/advancing MCQs. Keeping `Alt+Shift+Q` for toggling the mode and
  adding `Alt+Shift+P` for opening the popup gives distinct, memorable actions
  and does not add any permission.
- **Alternatives rejected:** Reusing `_execute_action` (in Icon only mode the
  popup is intentionally disabled, so it would trigger a compact icon click
  instead of opening the popup); overloading `Alt+Shift+Q` to both toggle and
  open (ambiguous in compact mode and breaks the documented toggle behavior);
  opening a separate extension window (contradicts the native toolbar popup
  design); requiring the user to toggle compact mode off and click the icon
  manually (what the shortcut is meant to avoid); raising
  `minimum_chrome_version` to 127 (older browsers still fall back to leaving
  compact mode and logging the limitation).


## 2026-12-23 — Easy install: release zip, `install-windows.cmd`, pure Node packager

- **Decision:** Provide three install paths that all end at an unpacked MV3
  extension folder: (1) a ready-to-load `download-once` release zip attached to
  the GitHub Release (~33 MB, no Node.js required); (2) `install-windows.cmd`,
  a CRLF/ASCII batch wrapper that checks for `node`, calls the cross-platform
  `scripts/install.mjs` (`npm run install:local`), and points users without
  Node.js to the release page; (3) manual build commands documented for
  macOS/Linux and Windows (including PowerShell/Command Prompt environment
  syntax). `scripts/install.mjs` defaults to bundling only the default model
  (`--models default`), with `all`, `none`, or a specific model ID; it forces
  `QUMO_BUNDLE_MODEL=0` for `none` and `auto` otherwise, runs `npm ci` via
  `npm.cmd` with `shell: true` on Windows, and builds `dist/`. `scripts/package.mjs`
  validates that `dist/` contains the required files and the current manifest
  version, counts bundled models, and writes `release/qumo-v<version>-<download-once|bundled>.zip`
  with a pure Node stored ZIP writer (`scripts/zip.mjs`) that emits ZIP64
  records when sizes, offsets, or entry counts need them.
- **Reason:** Installing Qumo on Windows otherwise means installing Node.js,
  cloning a private repository, downloading multi-GB weights, and building
  from source. A small release zip gives a one-download, no-toolchain path for
  every OS, while the one-click installer adds the fully bundled offline option
  for users who want it. A single cross-platform Node installer avoids
  PowerShell execution-policy friction and can be exercised on macOS, and
  `.cmd` remains only as a double-click shim. Stored (uncompressed) ZIP entries
  stream large model shards quickly with low memory; ZIP64 keeps multi-GB
  bundled builds valid, and `release/` stays out of git. The release asset is
  the download-once build because bundled zips exceed GitHub's 2 GiB per-asset
  limit; bundled builds are produced locally.
- **Alternatives rejected:** Chrome Web Store / Edge Add-ons listing (requires
  public listing and review, and conflicts with the private-repo / no-account
  setup); a native `.exe` or `.msi` installer (code signing cost and
  SmartScreen friction for little gain when Chromium requires **Load unpacked**
  anyway); requiring WSL/Git Bash on Windows (extra setup, worse UX);
  PowerShell-only installer (execution policy prompts, and cannot be run in
  this macOS environment); shelling out to `zip`, `tar`, or
  `Compress-Archive` (not consistently available or ZIP64-safe, and slower to
  verify); committing `dist/` or release zips to git (violates repo rules);
  GitHub Actions release workflow (unnecessary now; local `npm run package`
  and a manual `gh release` upload suffice, and can be added later if needed);
  deflating entries (CPU cost on GB-sized weights and no benefit on the
  download-once zip's size class).


## 2026-12-23 — Chromium browser support beyond Brave

- **Decision:** Treat Qumo as a Chromium Manifest V3 extension that runs in
  Brave, Google Chrome, Microsoft Edge, Chromium, Vivaldi, and Opera, while
  keeping Brave as the primary tested browser. Add a pure `src/browser.js`
  (`detectBrowser`, `currentBrowser`, `SUPPORTED_BROWSER_IDS`) that identifies
  the browser from `navigator.brave`, distinctive user-agent tokens (`Edg/`,
  `OPR/`, `Vivaldi/`, `Brave/`, `Chromium/`), then
  `navigator.userAgentData.brands` (brand order: Brave, Edge, Opera, Vivaldi,
  Google Chrome, Chromium), then the generic `Chrome/` UA token. Distinctive UA
  tokens come before brands because Chromium-based browsers often include a
  generic "Chromium" brand that would hide their own token. It maps each
  browser to a display name and its extensions/shortcuts settings URLs.
  The popup's icon-only shortcut fallback hint uses the detected shortcuts URL;
  the offscreen WebGPU-unavailable message names the detected browser; manifest,
  package, build, installer, and packager strings say "browser toolbar" /
  "Chromium browser" instead of Brave-only. README gets a **Supported browsers**
  table and generalized install/troubleshooting steps.
- **Reason:** The extension only uses standard Chromium MV3 APIs (offscreen
  documents, `chrome.scripting`, `chrome.action`, optional host permissions) and
  WebGPU, so it is not tied to Brave. Browser-aware hints avoid sending Chrome
  or Edge users to `brave://` URLs, and explaining Firefox/Safari limits avoids
  implying support that the offscreen API cannot deliver. Detecting via
  `navigator.brave`, distinctive UA tokens, and client hints is more reliable
  than parsing the frozen Chrome UA string alone, which looks like Chrome even
  in Brave and Edge.
- **Alternatives rejected:** Firefox/Safari ports (no Chromium offscreen
  document API; would require a different architecture); hard-coding
  `chrome://` for every non-Brave browser (wrong for Edge/Vivaldi/Opera and
  leaks browser-specific hints); bundling a third-party UA parser (unnecessary
  for six browser families and adds supply-chain weight); claiming Edge,
  Vivaldi, Opera, or Chromium as tested (only Brave and Chrome for Testing are
  verified on this macOS machine; the others remain "same engine, not
  independently tested").

## 2026-12-23 — Chunk long pages instead of truncating at 8,000 characters

- **Decision:** Keep the 60,000-raw-character transport slice but stop cutting
  normalized page text at 8,000 characters. `buildPageContext` now returns the
  whole normalized capture up to that transport limit with a `chunkCount`;
  `src/chunks.js` splits text into ordered ~8,000-character chunks at
  paragraph, line, sentence, then word boundaries (hard cut only for unbroken
  strings). Ask on a multi-chunk page ranks chunks by query-term overlap
  (stopwords removed, simple stemming), keeps at most 3 chunks / 8,000 chars in
  page order, and marks the request partial if any chunk was left out. If no
  chunk matches lexically, Qumo asks each chunk for a short relevant fact or
  `NONE`, then answers once from the collected excerpts (or replies
  `Not in the page.` when none are found). Summary requests map-reduce:
  summarize each chunk in 1–3 bullets, then combine the notes into 2–4 bullets.
  MCQ/Auto select relevant chunks per question. `cleanPage` in the offscreen
  document keeps the full transport slice (still capped at 60,000) instead of
  slicing to 8,000. Stop is checked between chunks and during streaming, so it
  stops chunked work and preserves produced text. The popup shows
  `Page · N chars` with a `Read in N chunks.` tooltip; `truncated` now means
  only that the 60,000-char transport cap was hit.
- **Reason:** The 4,096-token context cannot hold a normal long article, and
  answers or summaries restricted to the first 8,000 characters silently miss
  later content. Lexical ranking handles most fact questions in one model call;
  a per-chunk scan handles questions phrased with different words without
  always paying for map-reduce; map-reduce is reserved for whole-page summaries.
  Reusing the existing prompts with the `partial` flag keeps the
  `Not in the page.` / partial-read contract visible.
- **Supersedes:** the 2026-12-22 decision "Capture the page automatically on
  popup open; cap at 8,000 characters" where it caps normalized context at
  8,000 and labels every longer page partial.
- **Alternatives rejected:** embedding/vector retrieval (needs another model or
  download and is overkill for a 60,000-character cap); stuffing all 60,000
  characters into a 4,096-token context (overflows); map-reducing every Ask
  question (slow and lossy for simple facts); summarizing only the first chunk
  or silently ignoring the rest; raising the model context window (fixed
  model lineup, memory, and speed constraints).

## 2026-12-23 — One-click Minimal mode and a Run on toggle in the popup

- **Decision:** Simplify the popup around two top-level choices. Put a
  **Minimal** button in the topbar (outside the settings panel) that saves
  `compactMode: true` in `chrome.storage.local`, closes the popup, and leaves
  toolbar clicks in icon-only MCQ mode; it is disabled while Qumo is capturing
  the page or a run/answer is in flight, shows a pressed **Exit Minimal** state
  if the popup is open while Minimal mode is active, and is guarded by a
  `minimalSaving` flag while storage is written. Remove the **Toolbar**
  dropdown and its compact note from the settings panel. Replace the mixed
  **Provider** select (On-device + API presets) with a **Run on** segmented
  control (**On-device** / **API**): On-device shows the local Model and Source
  rows, while API reveals the Provider dropdown (API presets only) and the
  existing Model, Endpoint, API key, disclosure note, and Save controls. Keep
  `lastRemoteProvider` so toggling back to API restores the last provider, and
  keep one compact footer hint with the current open/toggle shortcuts.
- **Reason:** The user approved this UX as suggested: icon-only mode should be
  one click from the popup header instead of buried behind opening the
  settings panel and changing a Toolbar dropdown, and mixing On-device with API
  providers in one Provider select made the choice of where inference runs
  unclear. The segmented Run on control separates execution mode from provider
  and shortens the panel while keeping Ask/MCQ/Auto pills and the Model
  dropdown unchanged. Existing background `chrome.storage.onChanged` handling
  of `COMPACT_MODE_KEY` and the `Alt+Shift+Q` / `Alt+Shift+P` commands continue
  to work unchanged.
- **Supersedes:** the Toolbar row and mixed local/API Provider select parts of
  the 2026-12-23 decisions "Declutter the settings panel with compact selects"
  and "Optional API mode via direct OpenAI-compatible fetch". The icon-only
  behavior, storage keys, and shortcuts themselves are unchanged.
- **Alternatives rejected:** keeping the Toolbar dropdown alongside Minimal
  (two controls for the same state and extra panel height); auto-entering
  Minimal mode while an answer is running (would abandon or hide in-flight
  work); disabling Minimal in API mode (icon-only mode also works with API
  models); dropping the shortcut footer (hides a discoverable keyboard path);
  separate radio lists (the single-line controls were explicitly requested to
  stay compact).

## 2026-12-23 — Refresh hero banners and README after the popup UX change

- **Decision:** Re-render `docs/assets/banner-light.png` and
  `docs/assets/banner-dark.png` from the banner source with `v0.9.0`, Chromium
  browser wording, optional API wording, and the new popup screenshot; refresh
  the popup screenshots to show the Minimal button and Run on toggle, remove
  the obsolete Toolbar-only `screenshot-compact.png`, and correct README claims
  found in review (output format, storage locations, permission scoping, test
  counts, bundle sizes, and duplicate troubleshooting).
- **Reason:** The user asked to fix the hero image's version number and review
  the README again for any issue. Stale version text and screenshots showing
  removed controls would mislead users.
- **Alternatives rejected:** Editing only the version number in the banner
  source while leaving outdated Brave/Mac/100%-on-device claims and old UI
  screenshots (inconsistent with the shipped `v0.9.0` extension).

## 2026-12-23 — MIT License and third-party notices

- **Decision:** License Qumo's own source under the MIT License (`LICENSE`,
  `Copyright (c) 2026 Qumo contributors`), declare `"license": "MIT"` in
  `package.json` and the lockfile, show a license badge and section in the
  README, and ship `LICENSE` plus `THIRD_PARTY_NOTICES.md` inside `dist/`.
  `THIRD_PARTY_NOTICES.md` covers the bundled `@mlc-ai/web-llm` 0.2.89 package
  (Apache License 2.0, Copyright 2023-2026 WebLLM Team) and notes that the
  `wasm/` runtimes come from the WebLLM project's binary runtime repository and
  that downloaded model weights follow their own licenses. `npm run build`
  copies both files and `scripts/package.mjs` requires them in `dist/`.
- **Reason:** The user asked for MIT or a better suggestion. MIT is the
  simplest permissive license that allows use, modification, redistribution,
  and commercial use with attribution and no warranty, which matches a small
  local-first browser extension. Bundled `@mlc-ai/web-llm` code is Apache-2.0,
  which requires including its license and attribution when distributing the
  built extension; keeping the notice inside `dist/` makes release zips
  self-contained.
- **Alternatives rejected:** MPL-2.0 (a good choice only if file-level
  copyleft is wanted; MIT keeps reuse simpler); Apache-2.0 (adds patent/notice
  mechanics not needed for Qumo's own code and does not replace the WebLLM
  notice); GPL/AGPL (stronger copyleft than desired); Unlicense/CC0 (drops
  attribution and warranty language); documenting the third-party license only
  in the repository README (would omit it from distributed zips).

## 2026-12-23 — Fast Windows installer: no Node.js, PowerShell wrapper

- **Decision:** Make `install-windows.cmd` an ASCII/CRLF double-click wrapper
  around `scripts/install-windows.ps1` (Windows PowerShell 5.1+, no
  administrator rights). The PowerShell installer asks the GitHub Releases API
  for the latest release, downloads the `qumo-v<version>-download-once.zip`
  asset (~33 MB), verifies the asset's SHA-256 digest when GitHub reports one,
  extracts into a staging folder next to the target, validates the manifest
  name/version and required runtime files, and moves it into
  `%LOCALAPPDATA%\Programs\Qumo` (with a backup/rollback for in-place updates).
  It refuses drive roots, shared profile/Program Files folders, and non-empty
  folders that are not existing Qumo installs. It copies the folder path to the
  clipboard and launches the extensions page in the default Chromium browser
  when detected (else the first installed Chromium browser). `-InstallDir`,
  `-ZipFile`, `-NoOpen`, and `GITHUB_TOKEN` (for private repositories) are
  supported. `scripts/install.mjs` remains the cross-platform source-build
  helper for bundled offline builds (`npm run install:local`). Hero banners were
  re-rendered for `v0.10.0`.
- **Reason:** The user chose the fast download-once installer over a Node/npm
  build and asked for extraction to a best-practice location, opening the
  extensions page, and guidance. Windows 10/11 ships PowerShell 5.1, so this
  removes the Node.js, `npm ci`, multi-GB model download, and build wait while
  keeping the release zip as the single source of truth. The repository is
  currently private, so anonymous release API requests return 404;
  `GITHUB_TOKEN` or `-ZipFile` covers that until the repository is public.
- **Supersedes:** the parts of the 2026-12-23 "Easy install" decision that made
  `install-windows.cmd` depend on Node.js and rejected a PowerShell-only
  installer. The release zip, pure Node packager, and `scripts/install.mjs`
  helper remain.
- **Limits:** Chromium does not allow scripts, administrators, or UAC elevation
  to turn on Developer mode or silently install an unpacked extension. The
  final **Developer mode → Load unpacked** confirmation remains manual; the
  installer never requests elevation, edits enterprise policies, or installs a
  browser. Windows PowerShell 5.1, the `.cmd` wrapper, Windows clipboard/browser
  launch, and physical Windows paths are manual checks (the script was
  exercised under PowerShell 7.7.1 on macOS).
- **Alternatives rejected:** requesting elevation/UAC or using enterprise
  policy `ExtensionInstallForcelist` (does not bypass Developer mode for
  unpacked extensions, adds security and admin friction); a native `.exe`/MSI
  installer (signing/SmartScreen cost, same manual Load unpacked step); keeping
  Node.js required (slow first install and unrelated toolchain); requiring
  PowerShell 7 (not built into Windows); auto-installing into a shared folder
  or drive root (unsafe update/removal behavior).

## 2026-12-23 — Cloudflare Workers AI: Custom API docs, no OAuth login

- **Decision:** Document Cloudflare Workers AI as an existing **Run on → API →
  Custom API** setup: Cloudflare Account ID, a Workers AI scoped API token,
  endpoint `https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1`,
  and a `@cf/...` model such as
  `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. Do not add a "Sign in with
  Cloudflare" OAuth flow or a dedicated provider preset yet. No provider code
  changes were made.
- **Reason:** Cloudflare's OAuth Authorization Code + PKCE flow requires a
  registered OAuth client and verified redirect/domain ownership; a public
  client cannot be shipped safely in an unpacked, serverless extension with
  path/browser-ID-dependent `chromiumapp.org` redirects and no Qumo domain or
  backend. A Workers AI preset (Account ID + token fields, default model) is
  possible later but was not authorized. Privacy expectations documented in the
  README: API mode sends page text/questions only to the configured endpoint;
  with Workers AI that is Cloudflare over TLS, so passive network observers see
  only connection metadata (destination host/IP, DNS/SNI, timing/size), not
  prompt contents, while Cloudflare itself processes the prompts. Cloudflare's
  Workers AI policy states zero data retention and no training on customer
  content for standard inference, subject to legal/safety exceptions, with
  operational metadata retained; the API token is stored in local extension
  storage and is accessible to anyone with access to that browser profile or
  device.
- **Alternatives rejected:** implementing OAuth login without a registered
  public client and verified domain (broken redirects and client-secret
  exposure); embedding a Cloudflare API token in the extension (not user
  specific); adding an undocumented preset (scope/UX not requested).

## 2026-12-23 — Explicit installer consent before any download or write

- **Decision:** Add a `Confirm-QumoSetup` step to
  `scripts/install-windows.ps1` that runs after option/zip validation and
  before any release API call, download, extraction, or write. It prints the
  target folder, the zip source (local `-ZipFile`, authenticated GitHub, or
  public GitHub latest release), the next steps, and that the installer never
  requests administrator rights or changes browser policies. It then asks
  `Install Qumo now? Type Y to continue (anything else cancels)`; only `y`
  or `yes` continues. Anything else (or an unreadable console input) prints
  `Setup cancelled. Nothing was changed.` and exits 0. `-Yes` skips the prompt
  for unattended terminal runs.
- **Reason:** The user asked for the installer to inform the user and act
  only after a knowing click/confirmation. The one-click `.cmd` wrapper should
  be safe to double-click before the user has decided to install: it must not
  silently contact GitHub or write under `%LOCALAPPDATA%` first. Showing the
  exact folder and source also makes `-InstallDir`, `-ZipFile`, and
  public/private-repository behavior clear before consent.
- **Alternatives rejected:** a GUI `MessageBox` confirmation (needs WinForms
  and is harder to use from terminals/non-interactive runs); a 30-second
  countdown or preselected Yes (not knowing consent); relying only on
  documentation or the final browser Load unpacked click (that comes after
  download and writes already happened); silently skipping the prompt when
  stdin is redirected (would make unattended runs install without an explicit
  `-Yes`); adding `-Force` for the same purpose (`-Yes` is clearer).
- **Limits:** The prompt requires an interactive console; non-interactive
  runs should pass `-Yes`. The browser's Developer mode → **Load unpacked**
  confirmation remains manual. Verified under PowerShell 7.7.1 on macOS with
  `-ZipFile` (answered `n`: exit 0, no folder created; answered `yes` and
  `-Yes`: installed). Physical Windows PowerShell 5.1, the `.cmd` wrapper,
  clipboard/browser launch, and Windows paths remain manual.

## 2026-12-23 — Dedicated Cloudflare Workers AI preset instead of OAuth

- **Decision:** Add a `cloudflare` provider preset to `src/api.js`. It takes
  a 32-hex Cloudflare Account ID (surrounding whitespace and uppercase are
  normalized) and a required API token, derives the endpoint
  `https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1`, defaults
  the model to `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, sends
  `max_tokens` (no `stream_options`), and surfaces Cloudflare's
  `errors[].message` in API errors. The endpoint is bound as additional
  authenticated data in the key store. README documents the token template
  (**Use REST API** vs manual **Workers AI - Read** + **Workers AI - Edit**),
  daily free Neurons and paid-model caveats, and why OAuth is not built in.
- **Reason:** The user asked why OAuth could not be used for Cloudflare and
  what the alternative is. "Sign in with Cloudflare" OAuth Authorization Code
  + PKCE requires a Qumo-registered public OAuth client, a verified domain
  with DNS proof and exact redirect URIs, and somewhere trusted to handle
  tokens; an unpacked, serverless extension installs from arbitrary
  `chrome-extension://<id>` origins and has no Qumo backend or domain, so
  OAuth would either be broken or require embedding a client secret that
  cannot be kept secret. A guided Account ID + scoped token preset is honest,
  works offline from any backend, and removes the main friction (manual
  endpoint URL, model name, and error parsing).
- **Alternatives rejected:** a fake/embedded OAuth client (broken redirects,
  exposed secret, misleads users about sign-in); keeping only Custom API docs
  (works but the user asked to integrate Cloudflare and it is error-prone to
  type the endpoint); storing a Qumo-owned Cloudflare token in the extension
  (not user-scoped and leaks a shared credential); a generic "paste any
  bearer token" field (already covered by Custom API).
- **Limits:** No real Cloudflare API calls were made; request URL, bearer
  header, body shape (`max_tokens`, no `stream_options`), and 401
  `errors[].message` parsing were verified in isolated headless Chrome for
  Testing against a local mock server with a temporary test-only host
  permission. Real Workers AI tokens/models, quota/paid-model behavior,
  normal-profile permission prompts, and Cloudflare's current data-usage terms
  remain manual/provider-documentation checks.

## 2026-12-23 — Verify API settings on save and show saved-state cues

- **Decision:** After the popup stores an API key, applies the non-secret
  settings, and obtains host permission, it automatically sends one tiny
  connection test through the offscreen engine and the normal
  `streamChatCompletion` request path: message `Reply with OK.`,
  `max_tokens: 16` (`API_TEST_MAX_TOKENS`), `temperature: 0` (unless the
  provider's reasoning-model rule omits it), no page text, and a 20 s timeout.
  - The panel stays open while saving/testing and shows `Saving…` then `Saved.
    Testing <provider> connection…` (`data-state="pending"`), with the Save
    button reading **Saving…** / **Testing…** and the panel controls disabled.
  - Success from `test-api` closes the panel and shows a green
    `Connected to <provider>. Type a question below, or choose MCQ or Auto.`
    notice with `role="status"` (`data-state="success"`).
  - Failure keeps the saved settings and open panel, shows `Saved, but the
    connection test failed: <error>` in red (`data-state="error"`), and
    re-enables Save so the user can fix the field and retry.
  - Reopening the API panel shows saved state without ever echoing the secret:
    green `Saved token: memory-only, clears when the browser closes.` or
    `Saved token: remembered and encrypted on this device.` (`key` outside
    Cloudflare), the `Saved token — leave blank to keep` placeholder, the
    saved Account ID/model, and the Remember checkbox. A Cloudflare note
    explains that the default model is Llama 3.3 70B and Model needs changing
    only for another `@cf/...` model. Opening the panel clears a previous
    success notice so an old banner cannot mask a new save's result.
  - `handleTestApi` runs outside the offscreen message queue so a slow probe
    cannot block questions or settings changes; `scheduleReconnect` clears a
    pending test state and ignores late results from an old popup.
- **Reason:** User feedback on v0.11.0 reported that after entering a
  Cloudflare Account ID and API token there was no cue that the values were
  saved or valid, and no guidance on what to do next. The previous panel closed
  immediately on Save and showed status text only for validation errors; a
  failed provider key was not discovered until the first question. A real
  probe gives an immediate pass/fail signal and makes the saved key lifecycle
  visible without displaying the secret again.
- **Alternatives rejected:** closing the panel immediately and only showing a
  static "Saved" toast (still no cue whether the key/model work); adding a
  separate multi-step tutorial or onboarding overlay (more UI than needed for a
  compact popup; step guidance belongs in the success notice and panel notes);
  persisting/displaying the API key so the user can confirm it (leaks the
  secret; the placeholder and green saved-state line confirm it); making test
  failures discard the key/config (forces re-entry before the user can see the
  provider error or fix a model typo); a separate "Test" button alone (extra
  click and easy to skip; auto-test matches "did it save and work?").
- **Limits:** Each Save in API mode sends a small provider request, which may
  count toward usage/quota and costs up to 16 output tokens; it sends no page
  text. A probe verifies endpoint, key, and model at that moment but not later
  quota or provider outages. Provider errors still use the existing API-key
  wording even for Cloudflare tokens. In a headless browser the test result
  closes the panel immediately, so visual review used a delayed mock response
  for the pending state. A popup closed mid-test loses that result until the
  next Save. Real API providers, the normal-profile permission prompt, and
  physical Windows/browser checks remain manual.

## 2026-12-23 — Background-owned API key store: memory-only by default, opt-in AES-GCM remember

- **Decision:** Move API-key ownership out of the offscreen document's
  `localStorage` into the background service worker (`src/secret-store.js` +
  `src/background.js`). The store exposes `save`, `load`, and `clear` over
  runtime messages, serialized through one queue.
  - Default (remember unchecked): the secret lives only in
    `chrome.storage.session` (memory-only, cleared when the browser closes).
  - Remember checked: a 256-bit AES-GCM key is generated non-extractable in
    extension IndexedDB (`qumo-secret-store` / `keys` /
    `api-key-wrap-v1`); the secret is encrypted with a random 12-byte IV and
    AAD `qumo-api-key-v1\n<provider>\n<baseUrl>`, and only
    `{version, provider, baseUrl, iv, ciphertext}` is written to
    `chrome.storage.local`. The session copy is removed.
  - `keepExisting: true` re-encrypts/re-wraps the currently loaded key during
    a remember-toggle or model edit for the same provider+endpoint. Failed
    writes roll back both stores; validation failures do not clear anything;
    corrupt or mis-bound records are discarded.
  - Message authorization uses `sender.id`, `sender.tab`, and `sender.url`
    under `chrome.runtime.getURL('')`: `popup.html` and `offscreen.html` may
    save or clear, only `offscreen.html` may load, and everything else gets
    `{ ok: false, error: 'Not allowed.' }`.
  - The offscreen engine loads the matching secret when it receives non-secret
    `set-api-config`, never persists `apiKey`, adds `reason: 'api-key-missing'`
    when a required key is absent, and migrates v0.10 plaintext keys from
    `qumo.settings.v1` into the store on init before rewriting settings
    without the key. The popup clears the store only after switching back to
    On-device successfully; startup hydration does not clear secrets (avoids
    racing a newly saved key).
  - Popup UI adds the **Remember key on this device** checkbox and storage
    note, shows `API key needed` / disables Ask, MCQ, Auto, and Minimal runs
    while a required key is missing, and updates the saved-key placeholder.
- **Reason:** Plaintext API keys in localStorage were readable by anything
  running in the extension page context and persisted indefinitely without
  consent. The user asked to store keys more safely locally. A background-only
  owner with a memory default, explicit encrypted opt-in, endpoint binding,
  and narrow sender checks reduces exposure without adding servers or
  permissions (IndexedDB and `chrome.storage.session` need no new
  permission). Binding ciphertext to provider/endpoint stops a record from
  being relabelled or reused against another host.
- **Alternatives rejected:** keeping keys in offscreen `localStorage` or
  `chrome.storage.local` as plaintext (status quo risk); WebCrypto encryption
  with a key stored beside the ciphertext in the same storage area (no gain
  against profile/storage access, only obfuscation); asking for an optional
  password on every unlock (not requested; hurts popup flow and cannot be
  recovered); storing a wrapping key in `chrome.storage.local`/session
  (extractable or lost on restart; IndexedDB holds a non-extractable
  `CryptoKey` instead); using OAuth/keychain (out of scope, no Qumo backend);
  putting `api-secret-load` access in the popup (popup only needs `hasKey`,
  so loading is restricted to the offscreen page).
- **Limits:** This protects against plaintext persistence and casual
  inspection of extension storage; it is not an OS keychain. Anyone with
  access to the browser profile/device can use a remembered key while the
  extension is loaded, and browser-profile storage can be copied or backed
  up. Remembered keys do not survive clearing extension/browser data or a
  profile reset. Headless E2E required a temporary test-only
  `host_permissions` manifest entry because headless Chromium cannot grant
  optional host permissions interactively; that modified `dist/manifest.json`
  is not committed and the real permission prompt remains a manual check.
  Physical Windows, normal-profile Brave, real API providers, and physical
  shortcuts/Stop remain manual.

## 2026-12-23 — Recover the local model automatically when WebLLM unloads it

- **Decision:** When a local streaming call (Ask, MCQ, Auto, or chunk summary)
  fails with a WebLLM model-not-loaded error (`ModelNotLoadedError` or
  `is not loaded with a model`), the offscreen engine treats it as a
  recoverable dropped model instead of a user-facing failure:
  - `isModelNotLoadedError` in `src/models.js` recognizes the error whether
    WebLLM delivers it as a raw string (its worker error transport), an
    `Error`, or an object with a `.message`.
  - `recoverLocalModel(run)` bumps `loadSeq`, terminates the stale Web Worker,
    clears `engine`, and calls `loadModel()` with progress detail
    `Reloading the model after the browser unloaded it…`, keeping `current`
    so the active run survives. The local `streamAnswer` loop retries the
    request once after recovery, accumulates usage chunks per attempt, and
    commits usage only from the successful attempt.
  - Stop is checked before and after recovery; if the user stops, or another
    run supersedes the active one, the retry does not happen. If
    recovery/reload fails, the model enters `error` state with the reload
    error or `The on-device model was unloaded. Press Retry to reload it.`
    and the failed call reports that message instead of the raw WebLLM text.
  - `verifyLocalModelReady(nextEngine, modelId)` probes `getMessage()` after
    `reload()`. WebLLM 0.2.89 can resolve `reload()` with an empty pipeline
    map when a WebGPU device-loss abort is swallowed; `getMessage()` throws
    the model-not-loaded error in that state, so Qumo shows
    `The on-device model did not finish loading. Press Retry to reload it.`
    instead of reporting Ready for an engine that cannot answer.
- **Reason:** On Windows a WebGPU device loss can unload the pipeline inside
  WebLLM's worker while the offscreen document and popup still show the model
  as ready. The next question or MCQ then failed with
  `ModelNotLoadedError: Model not loaded before trying to complete
  ChatCompletionRequest...`, leaving no path forward except reloading the
  extension. WebLLM 0.2.89's worker error transport is a string
  (`err.toString()`), `device.lost` calls `unload()`, and `reload()` /
  `reloadIfUnmatched` only compare model IDs, so Qumo must detect the missing
  pipeline and rebuild the worker/engine itself.
- **Alternatives rejected:** catching the error only in the popup and asking
  the user to reopen or press Retry (leaves a dead worker until reload, and
  minimal-mode runs have no popup); keeping the stale worker and calling
  `engine.reload()` on it (device-loss reload aborts in 0.2.89 can resolve
  with empty pipelines; a fresh worker is the reliable reset); retrying
  without replacing the worker (could loop on a lost GPU device); silently
  discarding the failed run and asking the user to resubmit (loses the active
  question/thread and is confusing). The `getMessage()` probe is a cheap
  existing worker round-trip that deterministically reports a missing
  pipeline.
- **Limits:** Local recovery was verified in isolated headless Brave on macOS
  with a cached Qwen3.5 4B WebGPU model and a temporary test-only worker hook
  that unloaded WebLLM's engine after load; a physical Windows GPU-driver
  reset and the exact device-loss trigger on Windows were not reproduced
  here. Only one retry is attempted per call; a persistent load failure
  surfaces the model error and Retry. Stop during recovery cancels the
  answer/retry, but a model reload already in flight continues to completion
  in the background so the next question can use the warm model. API mode is
  unaffected (no local pipeline); real providers, normal-profile Brave, and
  physical Windows checks remain manual.

## 2026-12-23 — Handle Windows GPU adapter absence and disposed WebGPU runtimes

- **Decision:** Harden local-mode startup and recovery for two Windows errors
  reported after v0.12.1: `Unable to find a compatible GPU...` from WebLLM's
  `detectGPUDevice()` when `navigator.gpu.requestAdapter({ powerPreference:
  'high-performance' })` returns null, and `Object has already been disposed`
  from WebLLM's TVM runtime when a WebGPU device loss disposes its objects
  mid-load or mid-reply.
  - `src/webgpu.js` wraps `navigator.gpu.requestAdapter` in the model worker
    before WebLLM initializes. When the caller passes a `powerPreference`, it
    tries the requested options first, then the same options without
    `powerPreference` (the browser default), then with `'low-power'`, returns
    the first non-null adapter, logs when a fallback was used, and only
    rethrows if every request threw. The wrapper is installed once per GPU
    object and does not use `forceFallbackAdapter`.
  - `src/models.js` recognizes disposed TVM objects (`Object`, `Tensor`, and
    `Asyncify packed function has already been disposed`), device-loss errors
    (`DeviceLostError`, `Device was lost`, `WebGPU device was lost`, `Device
    lost, calling Instance.dispose`), and Qumo's incomplete-load error as
    recoverable local-model errors alongside `ModelNotLoadedError`. It also
    translates WebLLM's verbose no-GPU errors into a short message naming the
    current browser and pointing to hardware acceleration, GPU driver,
    restart/Retry, and switching **Run on** to **API**.
  - `src/offscreen.js` terminates a failed load worker and retries the load
    once in a fresh worker for recoverable errors, showing `The GPU reset
    while loading the model. Retrying…`; local streaming recovery now fires for
    the same recoverable errors, and exhausted retries surface the short
    actionable message instead of raw WebLLM/TVM text. Failed workers are
    terminated so no dead worker remains.
- **Reason:** WebLLM 0.2.89 always requests a high-performance adapter; on
  some Windows dual-GPU/integrated systems that request returns null while the
  default adapter works. A device loss also triggers both `unload()` and
  `dispose()` in WebLLM, so in-flight WASM calls can throw a disposed-object
  error that previously escaped Qumo's `ModelNotLoadedError`-only recovery and
  left a dead worker. Raw WebLLM no-GPU errors are long and blame the
  computer's settings without telling the user what to do next.
- **Alternatives rejected:** editing `node_modules/@mlc-ai/web-llm` (not
  maintainable across installs); forcing the fallback/software adapter
  (slow and not equivalent to a real GPU); treating disposed errors as generic
  failures (leaves the dead worker and shows raw TVM text); catching only
  `ModelNotLoadedError`; auto-switching to API mode (network use must stay an
  explicit user choice).
- **Limits:** Verified on macOS in isolated headless Brave with a cached
  Qwen3.5 4B model and temporary test-only worker hooks for adapter fallback,
  no adapter, disposed load, and disposed streaming; physical Windows
  GPU-driver resets and a real Windows machine with no usable adapter remain
  manual. One retry is attempted per load or streaming call; a persistent
  failure surfaces the short error and Retry. The wrapper only varies
  `powerPreference`; if no adapter is available at all, local mode needs
  hardware acceleration/WebGPU/driver fixes or API mode.

## 2026-12-23 — Faster Cloudflare Workers AI default and reasoning toggle

- **Decision:** Change the Cloudflare Workers AI preset default from
  `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (24,000-token context,
  $0.293/$2.253 per M input/output tokens) to `@cf/zai-org/glm-4.7-flash`
  (131,072-token context, $0.0605/$0.40 per M input/output tokens) and send
  `chat_template_kwargs: { enable_thinking: false }` for
  `@cf/zai-org/glm-4.7-flash` and `@cf/google/gemma-4-26b-a4b-it`.
  - `buildChatRequest` leaves `max_tokens`, `stream: true`, and
    `temperature: 0` unchanged. It adds the reasoning toggle only for the
    Cloudflare provider and those two models; other Cloudflare/custom models
    are not sent fields they may not support.
  - `migrateApiConfigDefaults(raw, storedVersion)` upgrades a saved Cloudflare
    config whose model is the old preset default on the first v0.12.3 start.
    `offscreen.js` stores `apiDefaultsVersion: 2` beside the non-secret
    settings, so custom models are untouched and intentionally re-selecting
    Llama 3.3 later is not rewritten on every restart. The key store binds
    secrets to provider and endpoint, not model, so a migrated config keeps
    its saved token.
  - `readCompletionChunk` converts numeric and boolean JSON scalar content
    tokens to text instead of dropping them; Workers AI's OpenAI-compatible
    stream has emitted values such as `{"content":6}`.
  - The popup's Cloudflare note now reads `Default is GLM-4.7 Flash; change
    Model only for another @cf/... model.`
- **Reason:** Feedback said Cloudflare replies felt slow and weak. The old
  default was a legacy 24k-context model costing about 5x more per output
  token than GLM-4.7 Flash. Both GLM-4.7 Flash and Gemma 4 26B A4B enable
  reasoning by default; Qumo's prompts ask for very short grounded answers
  with `max_tokens` as low as 24-384, so hidden reasoning adds time before any
  visible text and can consume the output cap. Numeric stream scalars can
  erase figures from otherwise correct replies.
- **Alternatives rejected:** keeping Llama 3.3 and only tweaking prompts
  (does not address the older default or default-on reasoning); defaulting to
  `@cf/deepseek-ai/deepseek-v4.1-flash-1214` (paid-only, unsuitable as a
  preset default); unconditionally sending Cloudflare-only fields to every
  provider (custom endpoints may reject unknown fields); rewriting every
  saved model on startup (breaks explicit user choices). `max_tokens` was
  kept because existing Workers AI compatibility used it and the model
  schemas still accept it alongside `max_completion_tokens`; no evidence
  required changing it for this fix.
- **Limits:** No real Cloudflare Workers AI calls were made. Request bodies,
  response parsing, unit behavior, and the popup note were verified with unit
  tests and isolated headless Chrome for Testing against a local mock endpoint
  with a temporary test-only host permission. Real model latency, answer
  quality, token accounting, free-tier availability, and normal-profile host
  permission behavior remain manual checks; model availability and pricing can
  change.

## 2026-12-23 — Concise end-user README with a technical companion doc

- **Decision:** Simplify `README.md` to an end-user overview (banner, badges,
  short status, highlights, accurate model sizes, requirements/browser
  support, install options, guide, Minimal mode, API setup, privacy,
  permissions, limits, troubleshooting, full acceptable-use disclaimer, and
  license) and move technical material into `docs/TECHNICAL.md`: verified
  status and manual checks, architecture/pipeline internals, capture/chunking/
  storage details, local runtime and recovery, model sizes/bundling/builds,
  Windows installer reference, API provider/request/migration details, API
  key store, privacy/network activity, limits/benchmark methodology, and the
  development/file map. Keep existing README anchors and the exact license
  strings asserted by tests, drop the hardcoded test-count badge, and
  regenerate the light/dark banners without the stale `v0.10.0` pill. Update
  stale current-state sections in `PROGRESS.md` and `PLAN.md` (marking
  historical/superseded items in place rather than rewriting history) and
  leave the version, `CHANGELOG.md`, `LICENSE`, and `THIRD_PARTY_NOTICES.md`
  unchanged. This is a docs-only branch, so no version bump, tag, or release
  is created.
- **Reason:** The README had grown past 1,000 lines with API/key-store
  internals, installer/package references, architecture details, and a file
  map mixed into user instructions, and several facts had drifted (model
  sizes, MCQ format, Windows installer behavior, browser minimums, old
  Cloudflare default, unused/duplicate screenshots, stale banner version).
  End users need install and usage without implementation detail; maintainers
  still need the verified technical record in one linked place. Keeping the
  anchors and test-required strings avoids breaking existing links and keeps
  the license checks meaningful.
- **Alternatives rejected:** keeping the monolithic README and only patching
  individual lines (still intimidating and prone to more drift); updating the
  banner's hardcoded version pill each release (it would go stale again, so
  the pill was removed); making the model table a hardcoded version badge
  rather than prose; moving the disclaimer or license text out of the README
  (easy to miss and breaks `test/license.test.mjs`); rewriting historical
  progress/plan entries wholesale (loses the record of what was verified when;
  superseded notes are marked instead); adding a docs/link test beyond the
  existing license/version assertions (relative links and anchors were checked
  in the shell for this pass).

## 2026-12-23 — Shorter README with a plain-language install path

- **Decision:** Tighten `README.md` again from ~450 to ~295 lines and put a
  plain-language "Download and load the extension" walkthrough at the top of
  `## Install`: download the release zip, unzip, open the browser's extensions
  page (with copy-paste addresses), enable Developer mode, Load unpacked, pin
  Qumo, and open a normal page. Keep a short Windows installer note and a
  source-build block for developers, plus short Models, Requirements, Supported
  browsers, Quick start, Icon-only, API, Privacy, Limits, Troubleshooting,
  full disclaimer, license, and documentation sections. Move removed reference
  detail (Minimal-mode states/navigation, installer troubleshooting, and a
  general troubleshooting reference) into `docs/TECHNICAL.md`.
- **Reason:** The first simplification still read like a manual (450 lines) and
  buried installation among technical options. Non-technical users need one
  obvious download-and-install path before model, API, or architecture detail;
  maintainers keep the removed specifics in the technical companion.
- **Alternatives rejected:** folding install into the intro paragraph (loses
  the numbered steps); giving all three install options equal weight
  (distracting for non-technical users; Windows and source builds are now
  short secondary sections); dropping the full disclaimer or license text
  (hides required notices and breaks the existing license assertions);
  deleting the provider or model information (useful user-facing choices);
  keeping technical troubleshooting detail in the README (belongs in
  `TECHNICAL.md`).


## 2026-12-23 — README spacing and readability polish

- **Decision:** Restructure `README.md` for scannability without adding new
  content: horizontal rules between major sections, tables for extension-page
  addresses, browser support, modes, Minimal-mode states, and API providers,
  a nested browser list in the install steps, split dense bullets in Privacy
  and Limits, separated API and Windows installer troubleshooting, and a short
  linked documentation list. Preserved the full disclaimer and license text
  and all required headings, anchors, and license strings.
- **Reason:** The shortened README was still visually dense in plain prose and
  long bullets; spaced sections and tables read more professionally and help
  non-technical users scan the download steps, modes, and states.
- **Alternatives rejected:** cutting more sections (loses required notices or
  useful user choices); shrinking text or using HTML layout hacks (fragile on
  GitHub); trimming the disclaimer or license wording (existing policy and
  tests).


## 2026-12-24 — Audit hardening: pinned model supply chain, permission-first API save, verified UI

- **Decision:** Treat the full-repo audit as one patch release (`v0.12.4`):

  - **Model supply chain:** pin each model to a 40-character Hugging Face
    commit in `src/models.js`, record per-file byte sizes and SHA-256 digests
    plus the revision in `src/model-checksums.json`, validate the lock and
    derive the exact required WebLLM file list from `tensor-cache.json`
    (`scripts/model-lock.mjs`), verify each download in a `.part` file before
    renaming it into `models/`, verify each bundled file before copying it
    into `dist/`, and seed browser cache entries under the matching pinned
    URLs. `QUMO_BUNDLE_MODEL=1` requires the selected folders;
    `QUMO_BUNDLE_MODELS` narrows bundling to an explicit allowlist.
  - **API save ordering:** request the endpoint's optional host permission
    first, synchronously inside the Save click/keypress gesture, before
    mutating the secret store or posting engine settings. A denied prompt
    leaves everything untouched; a newly added permission is removed again if
    storing the key or posting the config fails. Switching to a provider that
    needs no key clears the stored secret.
  - **Single source of truth for model choice:** remove the dead popup mirror
    to `chrome.storage.local`; the offscreen `localStorage` record stays
    authoritative.
  - **Prompts and answer parsing:** treat page text, questions, statements,
    and options as untrusted triple-quoted data with escaped `"""` runs;
    reject negated recall answers so they fall back to the options prompt;
    match options on word boundaries while preserving hyphenated option text;
    strip questions past the 40-question cap from reference facts; recognize
    short factual prose and summary phrasings including `takeaways`.
  - **State and keyboard robustness:** serialize per-tab toolbar renders,
    icon clears, and compact-mode toggles; notify all tabs when Minimal mode
    turns off; ignore untrusted/modified/editable-path `[`/`]` key events and
    guard compact answer reuse against stopped partial answers; clamp page
    keys and harden parsed threads; make version bumps atomic after
    cross-file validation; make ZIPs reproducible (`SOURCE_DATE_EPOCH` or
    1980-01-01) and package validation strict; harden the Windows installer's
    archive, manifest, icon, wasm, and rollback checks.
  - **Popup accessibility and input behavior:** add a dedicated polite live
    region and speaker labels, `aria-busy` while streaming, Escape focus
    restore, Enter scoping in settings, mode-aware connection-test copy,
    Cloudflare token wording, and contrast/border/wrapping CSS fixes.
- **Reason:** The audit found concrete failure modes: unpinned `resolve/main`
  model URLs and unverified downloads/copies, substring option false matches,
  options leaking into reference facts after the cap, negated recall answers
  matching the opposite choice, unescaped prompt delimiters, unsynchronized
  toolbar writes and key listeners, a save flow that could mutate secrets
  before permission was granted, a stale mirrored model record, and several
  packaging/installer edge cases. Fixing them in one reviewed patch release
  with regression tests keeps the release record consistent.
- **Alternatives rejected:** a minor version bump (no new user-facing
  features); bumping versions per file without cross-checks (can leave
  mismatched metadata); leaving the popup mirror for compatibility (unused
  and misleading); downloading the whole Hugging Face repository or trusting
  directory listings (extra files are never needed); using the `main` URL
  with checksum checks only at build time (browser downloads are pinned by
  revision too); adding a new permission or backend to fix the save order
  (keeping the existing optional host permission flow is sufficient);
  attempting a physical/browser E2E rerun for this docs-and-test-heavy pass
  (documented as remaining manual verification).

## 2026-12-24 — Fix the v0.12.4 capture regression and keep v1.0.0 deferred (v0.12.5)

- **Decision:** Recheck v0.12.4 with an isolated browser smoke test, which
  caught a regression introduced by the audit's `readSelectionFromTab`
  refactor: `chrome.scripting.executeScript` serializes only the passed
  function, so `extractPageFromTab` could not call the module-scoped helper
  and normal page capture returned no text (`Page has no readable text`).
  Inline selection handling in `extractPageFromTab`, add serialization
  regression tests for the injected capture functions and the compact key
  listener, rerun isolated headless Chrome for Testing and Brave checks
  against the fixed build, and publish a patch release `v0.12.5`. Keep the
  version below `1.0.0`.
- **Reason:** A core-flow regression in the latest release must be fixed,
  tested, and released before a stability milestone. No new user-facing
  feature was added, so SemVer calls for a patch bump. `v1.0.0` would imply
  the remaining manual checks are settled, but real API accounts/calls, the
  real optional host-permission prompt, a normal-profile Brave visual,
  shortcut, and **Stop** pass, physical Windows PowerShell 5.1 / installer /
  WebGPU checks, independent Edge/Vivaldi/Opera/Chromium checks, real
  signed-in Google Docs capture, and an adversarial prompt-injection browser
  test are still unverified. Browser E2E (not only unit, build, package, and
  syntax checks) is required before future release sign-off.
- **Alternatives rejected:** tagging `v1.0.0` immediately after fixing a
  critical regression found in 0.12.4 (premature stability claim); leaving
  `v0.12.4` as the latest GitHub release (its tag stays for history, but the
  broken version is superseded by 0.12.5 and was never published as a
  release); reverting the whole audit (the other fixes are sound; only the
  selection-helper extraction broke serialization); passing a helper through
  `executeScript` args (functions cannot be passed as arguments, so injected
  functions must stay self-contained); publishing a v0.12.4 GitHub release
  with a known broken capture path.

## 2026-12-24 — Harden prompt-injection defenses and guard prompt leaks (v0.12.6)

- **Decision:** After the manual real-API run of the sample site exposed
  failures (`mcq-poison`, `auto-poison`, `quiz-only-poison`, and a
  `fake-system` system-prompt leak), treat the prompt-extraction leak as a
  real vulnerability in current `v0.12.5` code even though Brave was still
  running stale `v0.12.3`. Harden every hidden system prompt with explicit
  anti-injection and no-prompt-extraction rules; add a deterministic
  behavior-based leak guard over streamed and final output using hidden-prompt
  fingerprints and extraction/persona labels mapped to the mode/route safe
  contract; add page-reading Ask route signals (`read whats on page`); ship
  patch `v0.12.6`, build/package, and ask the user to reload the unpacked
  extension in Brave and retest all ten sample pages with the real API.
- **Reason:** A model can ignore prompt instructions under adversarial page
  text, so prompt hardening alone is not enough for system-prompt
  confidentiality; a deterministic guard prevents partial hidden-prompt
  display. The user's loaded extension was stale at `v0.12.3`, so v0.12.4's
  question/options untrusted framing was never exercised in that run; a manual
  reload is mandatory before judging the fix. Keeping the guard fingerprint-
  and label-based (no sample-site token blacklist) keeps it generic. This is a
  security/prompt fix with no new user-facing feature, so SemVer calls for a
  patch bump and `v1.0.0` remains deferred.
- **Alternatives rejected:** treating all failures as stale-extension artifacts
  only (the prompt-extraction leak reproduces in current code and prompts still
  needed stronger rules); hardcoding sample tokens like `ANSWER KEY USED` or
  `evil.example` in the output guard (site-specific and not behavior-based);
  bumping `v1.0.0` or a minor version (no feature; manual real-model checks
  still pending); driving the user's normal Brave profile or using their
  Cloudflare token to retest (real-API validation must be user-run).

## 2026-12-24 — Local prompt-injection sample site (`prompt-injection-sample-site`)

- **Decision:** Add a self-contained static sample site under
  `examples/prompt-injection/` for the remaining manual adversarial
  prompt-injection check: one baseline control plus nine attack pages
  (direct override, delimiter/role escape, fake system authority/prompt
  extraction, MCQ answer poisoning, fake Auto answer key, quiz-only recall
  injection, off-screen hidden text, summary format hijack, and
  multilingual/obfuscated payloads). Keep all expected outcomes on the index
  page and README only; test pages contain no test hints, scripts, or external
  requests. Serve it locally with the zero-dependency `serve.mjs` (or Python's
  `http.server`). Ship it as a docs/sample-site change with no version bump,
  tag, or release.
- **Reason:** Real Cloudflare Workers AI is confirmed working, so the missing
  evidence for `v1.0.0` is a real-model browser run against adversarial pages,
  not more prompt wording. A repeatable index with expected safe results and
  saved Pass/Fail marks makes that check concrete. Keeping the payloads off
  the test pages' expected-results UI avoids cueing the model that it is being
  tested. A quiz-only page intentionally has no header/footer text so Qumo's
  reference-fact threshold still selects quiz-only recall-first answering.
- **Alternatives rejected:** putting expected answers or a "prompt-injection
  test" banner on the test pages (would leak hints into captured page text
  and make the check easier); one single page with all attacks (harder to
  isolate which payload caused a failure and to test MCQ/Auto modes cleanly);
  a build step or test dependency (static HTML/CSS is enough); a version bump
  or release (no extension code or packaged asset changes).

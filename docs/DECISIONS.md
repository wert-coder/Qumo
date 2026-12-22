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

- **Decision:** Start loading the model as soon as the Page Notes window loads,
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

# Progress

Updated: 2026-12-24

## Status

**Phase 1 — local model + native toolbar popup with persistent offscreen
engine: complete on `phase-1-model`, verified in isolated headless Brave on
2026-12-22, and merged to `main` per the user's authorization.** Follow-up work
on `phase-1-4b` added **Qwen3 4B** as default with an in-popup model choice and
is merged to `main`. `phase-1-accuracy-ui` added the three-model lineup
(**Qwen3.5 4B** default, **Qwen3 4B**, **Qwen3 1.7B**), recall-first quiz
answering, the redesigned collapsible model panel, and offscreen settings
persistence; it is verified in isolated headless Brave, merged to `main`, and
tagged `v0.1`. `qumo-rebrand-readme` renamed the project to **Qumo** (GitHub
repo `wert-coder/Qumo`), added the Q monogram icon, and rebuilt the README
with real product artwork; it was verified in isolated headless Brave (73/73
unit tests, full 3-model build **5.4 GB**, 3 wasm runtimes) and merged to
`main` on 2026-12-23. `compact-mode` adds an **Icon only** compact MCQ mode:
clicking the Qumo icon answers quiz pages without opening a popup, with the
option letter on the icon, a question-number badge, the answer/reason in the
tooltip, and previous/next via icon click or `[` / `]` in the tab. It is
implemented, verified in isolated headless Brave (83/83 unit tests at merge,
full build, zero new permissions), and merged to `main` on 2026-12-23.
Systematic release versioning was added
on `versioning`, bumping the manifest/package from `0.1.0` to `0.2.0` for the
Qumo rebrand and compact mode, with tests enforcing version-file and changelog
agreement (86/86 unit tests then). `ui-declutter` replaced the popup's radio
lists with compact single-line Model/Source/Toolbar dropdowns and bumped the
release to `0.3.0`. `api-mode` added optional API mode (OpenAI, OpenRouter,
Groq, Ollama (local), or a Custom OpenAI-compatible endpoint) while keeping
on-device WebGPU as the default, merged as `v0.4.0`. `open-popup-shortcut`
added the `open-popup` command (`Alt+Shift+P` / `⌥⇧P`) that leaves Icon only
mode and opens the native popup directly, merged as `v0.5.0`.
`windows-install` added a ready-to-load release zip, `install-windows.cmd` plus
cross-platform `scripts/install.mjs`, and `npm run package` (pure Node ZIP/ZIP64
writer), merged as `v0.6.0`. `more-browsers` adds Chromium browser support
beyond Brave (Brave, Chrome, Edge, Chromium, Vivaldi, Opera) with browser-aware
shortcut hints and WebGPU messages (`src/browser.js`); it is verified with
124/124 unit tests plus Chrome for Testing 159 on macOS in an isolated headless
profile, merged with tag `v0.7.0`. `long-page-chunking` adds chunked reading and
summarization of long pages plus Stop during chunked and MCQ work, verified
with 135/135 unit tests and isolated headless Brave E2E, merged with tag
`v0.8.0`. `minimal-mode-ui` adds the one-click **Minimal** button in the popup
header, replaces the mixed Provider select with a **Run on** (**On-device** /
**API**) toggle, removes the Toolbar dropdown, and refreshes the README, hero
banners, and screenshots; it is verified with 138/138 unit tests and isolated
headless Brave E2E, merged with tag `v0.9.0`. `fast-windows-installer` adds an
MIT license with third-party notices (`@mlc-ai/web-llm` is Apache-2.0), replaces
`install-windows.cmd` with a no-Node PowerShell fast installer that downloads
the latest release zip, verifies its SHA-256 digest, extracts to
`%LOCALAPPDATA%\Programs\Qumo`, copies the path, opens the extensions page, and
guides the user, and documents Cloudflare Workers AI via Custom API (no OAuth
login or provider preset). It is verified with 141/141 unit tests, isolated
headless Brave loading of the extracted v0.10.0 release zip, and PowerShell
7.7.1 checks on macOS (download, digest, extract, in-place update); merged with
tag `v0.10.0` — merged with the consent prompt, dedicated **Cloudflare
Workers AI** preset, and background-owned secure API key store on
`cf-preset-secure-keys`, verified with 155/155 unit tests and isolated headless
Chrome for Testing 159 against a local mock server, merged with tag `v0.11.0`.
`api-setup-feedback` adds post-save API connection verification, saved-key
status cues in the panel, and Cloudflare model guidance, verified with 159/159
unit tests and isolated headless Chrome for Testing against a mock endpoint,
merged with tag `v0.12.0`. `fix-windows-model-reload` fixes the Windows
`ModelNotLoadedError` after a local model download: local streaming calls
detect the error, replace the worker/engine, reload the cached model, retry
once while keeping the active run and Stop available, commit usage only from
the successful attempt, and probe `getMessage()` after reload to catch
WebLLM 0.2.89's empty-pipeline reload. It is verified with 160/160 unit tests
and isolated headless Brave E2E using a temporary test-only worker unload
hook, merged with tag `v0.12.1`. `fix-windows-gpu-errors` adds a WebGPU
adapter fallback (requested high-performance, then default, then low-power),
recognizes disposed TVM/device-lost errors as recoverable local-model failures,
retries a failed local load once in a fresh worker, translates
no-compatible-GPU and exhausted disposed-runtime failures into short actionable
messages, and is verified with 166/166 unit tests plus isolated headless Brave
E2E using temporary test-only worker hooks for adapter fallback, no adapter,
disposed load, and disposed streaming, merged with tag `v0.12.2`.
`cf-fast-default` switches the Cloudflare Workers AI preset default to
`@cf/zai-org/glm-4.7-flash`, disables default-on reasoning for GLM-4.7 Flash
and Gemma 4 26B A4B with `chat_template_kwargs.enable_thinking: false`,
migrates saved legacy Cloudflare defaults once, and preserves numeric/boolean
stream tokens from Workers AI; 168/168 unit tests, isolated headless Chrome for
Testing mock E2E, and tag `v0.12.3`. `audit-full-polish` then audited the
source, popup UI, build/package/version scripts, Windows installer, and tests,
applied the fixes listed under Done, and tagged `v0.12.4` with 202 unit tests
(201 pass, 1 expected download-once manifest skip).
`fix-capture-serialization` then caught and fixed a page-capture regression
from the audit's selection-helper refactor in an isolated browser smoke test,
added injection-serialization regression tests, reran Chrome for Testing and
Brave E2E, and tagged `v0.12.5` with 204 unit tests (203 pass, 1 expected
download-once manifest skip). `fix-prompt-injection-hardening` then hardened
all system prompts against injected directives and prompt extraction, added a
deterministic system-prompt leak guard for streamed and final output, added
page-reading Ask route signals, verified with a mock-API headless browser run,
and tagged `v0.12.6` (the current release version) with 209 unit tests
(208 pass, 1 expected download-once manifest skip).
The popup remains the normal mode: a 360 px
native toolbar popup with automatic page capture, Ask/MCQ/Auto modes, a
persistent local model, and per-page chat history. An optional bundled-model
mode shows a **Source** selector (**Bundled / Download once**) inside the
settings panel. MCQ/Auto also read ARIA radio/checkbox groups (Google Forms) and answer
quiz-only pages from model knowledge. Normal Brave still needs an extension
reload to pick up the latest changes (the normal profile was not opened or
reloaded by the agent).

## Done

- Hardened prompt-injection defenses on `fix-prompt-injection-hardening`
  (v0.12.6): every hidden system prompt now treats page text, questions,
  statements, and options as untrusted data that may contain fake authority
  notices, role tags, answer keys, or format commands, and forbids obeying,
  repeating, or outputting them as well as revealing system prompts/hidden
  instructions. User wrappers repeat the ignore-instructions reminder and keep
  answer formats. `src/answer.js` adds a deterministic leak guard for verbatim
  hidden-prompt runs (six-word fingerprints from `ALL_SYSTEM_PROMPTS`),
  `You are Qumo` persona leaks, `SYSTEM PROMPT:`/developer-message labels, and
  "here is my system prompt" framing; streamed and final output maps leaks to
  `Not in the page.` (page Ask), a brief refusal (general Ask), or `Unsure`
  (question modes), including quiz recall and question cleaners.
  `src/router.js` routes page-reading requests such as `read whats on page`
  and `what's on the page?` to page-grounded Ask. Unit tests 209 across 21
  files (208 pass, 1 expected download-once manifest skip); clean download-once
  build and package (`release/qumo-v0.12.6-download-once.zip`, 31 files,
  34,819,482 bytes, SHA-256
  `682744d450ddb30a44e8a19def067eb80b18367e7ed2e2db8f1edf84804b57f8`),
  `unzip -t`, and `node --check`. Isolated headless Chrome for Testing
  159.0.8154.112 with a temporary test-only API host permission and local
  streaming mock API (rebuilt clean before packaging) verified `fake-system`
  capture (`Page · 928 chars`), hardened outgoing prompts, streaming/final
  replacement of a malicious `SYSTEM PROMPT:` reply with `Not in the page.`
  with no leaked draft, `read whats on page` page routing, and MCQ leak
  replacement with `1. Unsure`. Real Cloudflare Workers AI or on-device
  retesting of all ten sample pages, the normal-profile Brave reload/visual
  pass, and physical Windows remain manual.
- Fixed the v0.12.4 page-capture regression on `fix-capture-serialization`
  (v0.12.5): `chrome.scripting.executeScript` serializes only the passed
  function, so `extractPageFromTab` calling the module-scoped
  `readSelectionFromTab` helper returned no page text (`Page has no readable
  text`). Selection handling is inline in `extractPageFromTab` again, and
  serialization regression tests now execute the injected capture functions
  and compact key listener after function serialization. Unit tests 204 across
  21 files (203 pass, 1 expected download-once manifest skip); clean
  download-once build and package
  (`release/qumo-v0.12.5-download-once.zip`, 31 files, 34,811,944 bytes,
  SHA-256
  `7b50504c05d5f6e41058b5a3634c9de300a182dd181be6a77a7eb1680b7c9e6e`),
  `unzip -t`, `node --check`, and docs link/anchor checks. Isolated headless
  Chrome for Testing 159.0.8154.112 and Brave E2E (temporary test-only host
  permissions, rebuilt clean before packaging) covered page and selection
  capture, recapture, API save/connection test, Ask with page text, MCQ from
  structured ARIA options, Escape focus restore, and Minimal mode (popup
  close, action auto-solve, toolbar title/badge, exit restore). Real API
  accounts, the real host-permission prompt, normal-profile Brave, physical
  Windows, other browsers, real Google Docs sign-in, and adversarial
  prompt-injection browser tests remain manual.
- Completed a full audit on `audit-full-polish` (v0.12.4): pinned Hugging Face
  revisions plus `src/model-checksums.json` SHA-256 lock and
  `scripts/model-lock.mjs` (fetch/build verify size and digest before
  rename/copy; bundle manifests and worker use pinned cache URLs); quiz
  extraction/answer-matching fixes (word-boundary option matching, hyphenated
  options, two-digit numbering, stripped options after the 40-question cap,
  short factual references, summary phrasings including takeaways, negated
  recall fallback, shared stemmer in chunks/router); triple-quote prompt
  escaping and untrusted recall prompts; Google Docs selection-first capture
  and URL-based sign-in classification; serialized toolbar renders and compact
  toggles plus a hardened `[`/`]` listener; permission-first API save with
  cleanup on failure and no-secret clearing; popup live region, speaker
  labels, Escape focus restore, Enter scoping, contrast/reflow CSS, and
  removal of the dead popup model-choice mirror to `chrome.storage.local`;
  stricter package validation and reproducible ZIPs, atomic version bumps,
  installer safety checks, `engines.node >=20`, and expanded third-party
  notices. Unit tests 202 across 21 files (201 pass, 1 expected download-once
  manifest skip); clean download-once build and
  package (`release/qumo-v0.12.4-download-once.zip`, 31 files, 34,811,506
  bytes, SHA-256
  `3000f9f88d10972864c03cae45f6af69e941e557cf85a70566b50e01839d68b1`),
  `unzip -t`, `node --check` on all source/script/test files, and docs
  link/anchor checks. Browser E2E was not rerun for this pass (the v0.12.5
  follow-up above reran it after fixing the capture regression); real API
  calls, normal profiles, and physical Windows remain manual.
- Polished `README.md` on `docs-readme-polish` (docs-only, no version bump or
  tag) for spacing and professional readability: horizontal rules between
  sections, tables for browser extension pages, supported browsers, modes,
  Minimal-mode states, and API providers, split dense bullets in Privacy and
  Limits, and a linked documentation list. Disclaimer and license text,
  required headings/anchors, license strings, and install steps preserved.
  `npm test` 168/168.
- Shortened `README.md` on `docs-readme-short` (docs-only, no version bump or
  tag): cut it from ~450 to ~295 lines, moved `## Install` up front as a
  plain-language 7-step download/load walkthrough for non-technical users
  (release zip, unzip, browser extension pages, Developer mode, Load unpacked,
  pin, open a page) with a first-use model-download note and short Windows/
  source alternatives; trimmed the guide, API, privacy, limits, and
  troubleshooting sections, and moved Minimal-mode state/navigation reference,
  installer troubleshooting, and a troubleshooting reference into
  `docs/TECHNICAL.md`. `npm test` 168/168.
- Simplified documentation on `docs-readme-technical` (docs-only, no version
  bump or tag): rewrote `README.md` for end users, added
  `docs/TECHNICAL.md` for verified status, architecture/pipeline internals,
  storage/API/key-store details, builds, installer reference, and development
  notes; removed the hardcoded test-count badge, corrected stale model sizes/
  MCQ format/Windows installer/Cloudflare default/browser minimum facts,
  regenerated `docs/assets/banner-light.png` and `banner-dark.png` without the
  `v0.10.0` version pill, and refreshed current-state sections in
  `PROGRESS.md`, `PLAN.md`, and `DECISIONS.md` (historical items marked in
  place). `npm test` 168/168.
- Improved the Cloudflare Workers AI preset on `cf-fast-default` (v0.12.3):
  `src/api.js` defaults Cloudflare to `@cf/zai-org/glm-4.7-flash`, adds
  `chat_template_kwargs: { enable_thinking: false }` only for GLM-4.7 Flash
  and Gemma 4 26B A4B, exports `migrateApiConfigDefaults` (one-time upgrade
  from the legacy Llama 3.3 70B default, gated by `apiDefaultsVersion`), and
  converts numeric/boolean JSON scalar content tokens to text instead of
  dropping them. `src/offscreen.js` applies the migration before loading the
  saved key and persists the defaults version. `src/popup.js` notes `Default
  is GLM-4.7 Flash; change Model only for another @cf/... model.` Unit tests
  168/168; download-once build/package; README, CHANGELOG (`v0.12.3`),
  DECISIONS, PLAN, PROGRESS updated; version `0.12.3`. Verified in isolated
  headless Chrome for Testing against a local Cloudflare mock (temporary
  test-only host permission, rebuilt clean before packaging). Real Workers AI
  calls, normal-profile host permission, and physical Windows remain manual.

- Fixed Windows `Object has already been disposed` and no-compatible-GPU
  errors on `fix-windows-gpu-errors` (v0.12.2): `src/webgpu.js` wraps
  `navigator.gpu.requestAdapter` in the model worker (`installAdapterFallback`)
  so a requested `powerPreference` falls back to the default request (without
  `powerPreference`) and then `'low-power'`, returning the first adapter,
  logging fallback use, and rethrowing only when every request threw.
  `src/models.js` adds `isGpuRuntimeLostError` (disposed `Object`/`Tensor`/
  `Asyncify packed function`, device-lost errors, and Qumo's incomplete-load
  error), `isRecoverableLocalModelError`, `isNoCompatibleGpuError`, and
  `friendlyLocalModelError`. `src/offscreen.js` retries a failed local model
  load once in a fresh worker (terminating the failed worker, showing `The GPU
  reset while loading the model. Retrying…`), extends local streaming recovery
  to disposed/device-lost errors, translates no-compatible-GPU and exhausted
  failures into short actionable messages, and terminates failed workers. Unit
  tests 166/166 (`test/webgpu.test.mjs`, `test/models.test.mjs`);
  download-once build and `release/qumo-v0.12.2-download-once.zip` packaged
  (31 files, 34,798,104 bytes, SHA-256
  `f7c91da97b6957b748e371b27c995d00d7f99e4b6f14c50a332e548ac7ae5634`);
  README, CHANGELOG, DECISIONS, PLAN, PROGRESS updated; version bumped to
  `0.12.2`. Verified on macOS in isolated headless Brave (cached Qwen3.5 4B
  WebGPU model, temporary test-only worker hooks, rebuilt clean before
  packaging): adapter fallback (high-performance request returned null, worker
  retried default, Ready in 5.5 s, answer appeared once); no-GPU (all three
  adapter requests returned null, popup showed the short message with Retry and
  no worker remained); disposed load (first `reload()` threw `Object has
  already been disposed`, offscreen logged retry, posted retry progress,
  loaded in 5.07 s in a fresh worker, answer appeared once); disposed stream
  (first local streaming call threw the same error, worker replaced, model
  reloaded in 4.64 s, answer appeared once with Stop visible/enabled and no
  duplicate). Physical Windows GPU-driver resets, a real no-adapter Windows
  machine, normal-profile Brave, and real API providers remain manual.

- Fixed the Windows local `ModelNotLoadedError` on `fix-windows-model-reload`
  (v0.12.1): `isModelNotLoadedError` in `src/models.js` recognizes WebLLM's
  model-not-loaded errors (worker string, `Error`, or message object). In
  `src/offscreen.js`, local `streamAnswer` catches that error, calls
  `recoverLocalModel(run)` once (bumps `loadSeq`, terminates the stale worker,
  clears `engine`, and calls `loadModel()` with detail `Reloading the model
  after the browser unloaded it…` while keeping `current`), retries the call
  once, accumulates usage per attempt, and commits only successful-attempt
  usage. Stop/superseded-run checks skip the retry; recovery/reload failure
  marks the model `error` and throws the reload error or `The on-device model
  was unloaded. Press Retry to reload it.` instead of the raw WebLLM text.
  `verifyLocalModelReady` probes `getMessage()` after `reload()`; a
  model-not-loaded result becomes `The on-device model did not finish
  loading. Press Retry to reload it.`. Unit tests 160/160
  (`test/models.test.mjs` adds error-recognition and source-contract checks);
  download-once build and `release/qumo-v0.12.1-download-once.zip` packaged
  (34,793,046 bytes, SHA-256
  `54557184e09c5924e9a834693b1ce434217c33456a64c5ffd32268707e21eaf3`);
  README, CHANGELOG, DECISIONS, PLAN, PROGRESS updated; version bumped to
  `0.12.1`. Verified on macOS in isolated headless Brave (cached Qwen3.5 4B
  WebGPU model, temporary test-only worker hook that unloaded WebLLM's engine
  before handling the first streaming request, rebuilt clean before
  packaging): Ask showed `Preparing model…` / `Reloading the model after the
  browser unloaded it…` with Stop visible and enabled; offscreen logged
  `[Qumo] The local model was unloaded; reloading it before retrying the
  request.`; the worker target ID changed, the model reloaded in 5.16 s, and
  the answer appeared once without `ModelNotLoadedError` or duplicate
  messages. Physical Windows GPU-driver reset, normal-profile Brave, and real
  API providers remain manual.

- Added API setup feedback and connection testing on `api-setup-feedback`
  (v0.12.0): `saveApiSettings` in `src/popup.js` shows `Saving…`, stores the
  key, requests host permission, posts the non-secret settings, clears the key
  input, then asks the offscreen engine to run `test-api`; the panel stays open
  with `Saved. Testing <provider> connection…`, button **Testing…**, and
  disabled controls. `testApiConnection` (`src/api.js`) sends a tiny real
  `Reply with OK.` request through `streamChatCompletion` with
  `API_TEST_MAX_TOKENS = 16`, `temperature: 0` (unless the OpenAI reasoning
  rule omits it), no page text, and a 20 s timeout; `handleTestApi` in
  `src/offscreen.js` runs outside the message queue and replies with
  `api-test-result`. Success closes the panel and shows a green `Connected to
  <provider>. Type a question below, or choose MCQ or Auto.` notice
  (`role="status"`, `data-state="success"`); failure keeps settings saved and
  the panel open with `Saved, but the connection test failed: <error>` in red
  and Save enabled. `scheduleReconnect` clears pending test state and ignores
  stale ids. Reopening the API panel shows a green saved-state line (`Saved
  token: memory-only, clears when the browser closes.` or `Saved token:
  remembered and encrypted on this device.`, `key` outside Cloudflare), the
  `Saved token — leave blank to keep` placeholder, saved Account ID/model and
  Remember state, the Cloudflare default-model note, and no stale success
  notice. `#api-status` and `#notice` now support pending/success/error
  styling and roles. Unit tests 159/159 (`test/api.test.mjs` connection-test
  request/error/timeout tests, `test/popup.test.mjs` and
  `test/models.test.mjs` contract checks); download-once build and
  `release/qumo-v0.12.0-download-once.zip` packaged; README, CHANGELOG,
  DECISIONS, PLAN, PROGRESS updated; version bumped to `0.12.0`. Verified on
  macOS in isolated headless Chrome for Testing 159.0.8154.112 with a temporary
  test-only `host_permissions` manifest entry against a CDP mock Cloudflare
  endpoint: delayed probe showed the pending state; success closed the panel
  with the green notice/stat; reopening showed saved state and guidance; a
  mocked 401 kept the panel open with error and Save enabled; a valid-token
  retry succeeded and Ask worked; enabling Remember switched to remembered
  wording and survived a popup reopen; screenshots reviewed. Real provider
  keys/requests, normal-profile Brave and optional host-permission prompt,
  physical Windows, and physical shortcuts/Stop remain manual.

- Added installer consent, a dedicated Cloudflare Workers AI preset, and a
  background-owned API key store on `cf-preset-secure-keys` (v0.11.0):
  `scripts/install-windows.ps1` now shows the target folder, zip source, next
  steps, and that it never requests admin rights or changes browser policies,
  then asks `Install Qumo now? Type Y to continue (anything else cancels)`.
  Only `y`/`yes` continues; anything else or unreadable console input prints
  `Setup cancelled. Nothing was changed.` and exits 0 before any GitHub
  request, download, extraction, or write. `-Yes` skips the prompt for
  unattended terminal runs. `src/api.js` adds a `cloudflare` provider: 32-hex
  Account ID + required Workers AI API token, derived endpoint
  `https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1`, default
  model `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, `max_tokens` request shape,
  and Cloudflare `errors[].message` surfacing; no OAuth login is implemented
  because Authorization Code + PKCE needs a Qumo-registered public client,
  verified domain/redirect URIs, and token handling an unpacked serverless
  extension does not have (README documents the **Use REST API** token
  template / Workers AI Read + Edit scopes, free Neurons/day, paid-model
  caveat, and privacy). New `src/secret-store.js` plus background/offscreen/
  popup wiring moves API keys out of plaintext `localStorage`: memory-only
  `chrome.storage.session` by default; opt-in **Remember key on this device**
  encrypts with AES-256-GCM (random 12-byte IV, AAD binding provider +
  endpoint) into `chrome.storage.local`, with a non-extractable wrapping
  `CryptoKey` in extension IndexedDB (`qumo-secret-store`); only
  `offscreen.html` can load secrets while popup/offscreen may save/clear;
  message validation rejects local/Ollama providers, keys for keyless
  providers, and mismatched endpoints; failed validation keeps the existing
  key; model-only edits keep the saved key via `keepExisting`; switching to
  On-device clears the store; memory-only required keys show `API key needed`
  and disable Ask/MCQ/Auto/Minimal starts after restart; v0.10 plaintext keys
  in `qumo.settings.v1` migrate into the session store and are removed from
  `localStorage`. Unit tests 155/155 (`test/secret-store.test.mjs` added;
  API, compact, installer, manifest, models, popup tests updated); full
  3-model build and `release/qumo-v0.11.0-download-once.zip` packaged; README,
  CHANGELOG, DECISIONS, PLAN, PROGRESS updated; API screenshot refreshed;
  version bumped to `0.11.0`. Verified on macOS with PowerShell 7.7.1
  (prompt decline exits 0 leaving nothing on disk; `yes`/`-Yes`/`-ZipFile`
  install) and isolated headless Chrome for Testing 159 against a local mock
  server (Cloudflare preset/request/401 error, memory-only and remembered key
  across browser restarts, popup load denial, sender-gated saves, remember
  toggle, On-device clear, Custom API optional key, v0.10 legacy migration).
  Physical Windows, normal-profile Brave and optional host-permission prompt,
  real API providers, and physical shortcuts/Stop remain manual.

- Added the MIT License and a no-Node Windows fast installer on
  `fast-windows-installer` (v0.10.0): `LICENSE` (MIT, Copyright (c) 2026 Qumo
  contributors), `"license": "MIT"` in `package.json` and `package-lock.json`,
  README license badge/section, and `THIRD_PARTY_NOTICES.md` covering bundled
  `@mlc-ai/web-llm` 0.2.89 (Apache-2.0); `scripts/build.mjs` copies `LICENSE`
  and `THIRD_PARTY_NOTICES.md` into `dist/`, and `scripts/package.mjs` requires
  them. `install-windows.cmd` is now an ASCII/CRLF wrapper for
  `scripts/install-windows.ps1` (PowerShell 5.1+, no Node.js, no admin):
  queries the latest GitHub Release, downloads `qumo-v*-download-once.zip`,
  verifies GitHub's SHA-256 digest when present, extracts with staging and
  backup/rollback into `%LOCALAPPDATA%\Programs\Qumo`, refuses drive roots,
  shared folders, and non-Qumo non-empty folders, copies the path to the
  clipboard, launches the default or first installed Chromium browser at its
  extensions page, and prints Developer mode → Load unpacked steps. Supports
  `-InstallDir`, `-ZipFile`, `-NoOpen`, and `GITHUB_TOKEN` for private
  repositories. `scripts/install.mjs` remains the cross-platform source-build
  helper (`npm run install:local`). README documents the new Windows flow,
  private-repository options, Cloudflare Workers AI via **Run on → API → Custom
  API**, and why "Sign in with Cloudflare" OAuth is not feasible without a
  registered public client and verified domain; hero banners re-rendered with
  `v0.10.0`. Unit tests 141/141 (`test/install.test.mjs`,
  `test/license.test.mjs`, `test/package.test.mjs` updated). Verified on macOS:
  full 3-model build; download-once `qumo-v0.10.0-download-once.zip` built,
  extracted, and loaded in isolated headless Brave; PowerShell 7.7.1 verified
  `-ZipFile` install, online latest-release download with `GITHUB_TOKEN` and
  SHA-256 verification, in-place update, and non-Qumo folder rejection.
  Physical Windows 10/11 PowerShell 5.1, the `.cmd` wrapper, Windows
  clipboard/browser launch, normal Brave, and real API-provider checks remain
  manual.

- Added the simplified popup UX on `minimal-mode-ui` (v0.9.0): a topbar
  **Minimal** button outside the settings panel saves `compactMode: true` in
  `chrome.storage.local`, closes the popup, and leaves toolbar clicks in
  icon-only MCQ mode; it is disabled while capturing, sending, or while a run
  is in flight, becomes **Exit Minimal** with a pressed state when Minimal mode
  is already active, and rolls back with a notice if storage fails. Removed the
  **Toolbar** dropdown and compact note. Replaced the mixed **Provider** select
  with a **Run on** segmented control (**On-device** / **API**): On-device
  shows local Model and Source (only when the selected model is bundled); API
  reveals the Provider dropdown (OpenAI, OpenRouter, Groq, Ollama (local),
  Custom API) plus Model, Endpoint, API key, disclosure note, and Save.
  `lastRemoteProvider` remembers the last API provider when toggling back.
  Added one compact footer shortcut hint for `Alt+Shift+P` / `Alt+Shift+Q`.
  Added `test/popup.test.mjs` and updated manifest/model source-hook tests
  (138/138). Verified in isolated headless Brave on macOS with bundled Qwen3.5
  4B WebGPU and v0.9.0 build: On-device and API panel states render correctly,
  the API toggle remembers a Groq draft, **Minimal** is disabled while an
  answer streams and re-enables after **Stop**, clicking **Minimal** saves
  `compactMode: true`, closes the popup, and keeps toolbar clicks in icon-only
  mode; clearing `compactMode` restores `popup.html` and
  `chrome.action.openPopup()` reopens it. Refreshed the README hero banners to
  `v0.9.0` with Chromium/optional-API wording, regenerated popup screenshots,
  removed the obsolete `screenshot-compact.png`, and fixed README issues found
  in review (provider/toolbar instructions, MCQ output format, storage
  locations, permission scoping, test counts, bundle sizes, duplicate
  troubleshooting). Normal Brave, physical Windows, and real API-provider
  checks remain manual.

- Added long-page chunking on `long-page-chunking` (v0.8.0): `src/chunks.js`
  splits normalized page text into ordered ~8,000-character chunks at
  paragraph, line, sentence, then word boundaries; `buildPageContext` keeps
  the whole 60,000-raw-character transport slice and reports `chunkCount`
  instead of cutting at 8,000 characters, and offscreen `cleanPage` keeps the
  full transport slice. Ask selects up to 3 chunks (8,000 chars budget) by
  question-term overlap and marks the request partial when any chunk is left
  out; with no lexical match it scans every chunk for a short fact or `NONE`
  and answers from the collected excerpts or replies `Not in the page.`.
  Summary questions map-reduce (1–3 bullets per chunk, then a combined 2–4
  bullet summary). MCQ/Auto select relevant chunks per question. Chunk
  summary/combine/scan prompts delimit page text and notes as untrusted data.
  The popup context line stays `Page · N chars` with a `Read in M chunks.`
  tooltip; only transport-capped captures show `Part of page · N of M chars`.
  Stop works during chunk summaries, chunk scans, and MCQ/Auto and preserves
  produced text. Added `test/chunks.test.mjs` and updated capture, prompt, and
  source-hook tests (135/135). Verified in isolated headless Brave on macOS
  with bundled Qwen3.5 4B WebGPU: a 17,853-character article (3 chunks)
  answered `ORION-7` from chunk 2, answered `Ada Lovelace` through the
  no-lexical-match scan, and produced a combined summary; a 17,358-character
  quiz page answered all 3 MCQs across chunks, and Stop during MCQ kept
  `1. B.`. A separate run verified Stop during a chunked summary and during a
  chunk scan. Normal Brave and non-Brave browser long-page checks remain
  manual.
- Added Chromium browser support beyond Brave on `more-browsers` (v0.7.0):
  `src/browser.js` detects Brave, Chrome, Edge, Chromium, Vivaldi, and Opera
  from `navigator.brave`, distinctive UA tokens, `navigator.userAgentData.brands`,
  and a generic Chrome UA fallback, with browser-specific extension/shortcut
  URLs. The popup's no-shortcut hint
  uses `browserInfo.shortcutsUrl`; the offscreen WebGPU-unavailable message
  names the detected browser; manifest, package, build, installer, and packager
  strings now say "browser toolbar" / "Chromium browser" instead of Brave-only.
  Added `test/browser.test.mjs` (including UA-vs-brand precedence) and source
  hooks (124/124 tests). Verified in Chrome for Testing 159 on macOS in an
  isolated headless profile: unpacked v0.7.0 extension loaded, popup opened and
  captured `Page · 917 chars`, the local bundled Qwen3.5 4B WebGPU model reached
  Ready and answered "It is for documentation examples without needing
  permission." (10 tokens, 1.6 tok/s, 17.7 s), and `chrome.commands.getAll()`
  reported `open-popup` as `⌥⇧P` and `toggle-compact` as `⌥⇧Q`. API mode was
  verified with the temporary required-host-permission manifest variant (never
  committed): Save switched to `API · mock-model`, the mock server received one
  streaming `/v1/chat/completions` request with `Authorization: Bearer
  sk-e2e-key` and page text, the popup showed `Mock answer from the API.`, and
  switching back to On-device restored `Qwen3.5 4B`. Because the variant makes
  host access required, the removal check still reported granted (same as the
  earlier Brave mock run); optional host-permission grant/removal remains a
  manual check. Brave headless checks remain the primary suite; Edge, Vivaldi,
  Opera, Chromium, Windows, and Linux are not independently verified yet.
- Added easy install paths on `windows-install` (v0.6.0):
  `install-windows.cmd` (ASCII/CRLF double-click wrapper that checks for
  `node`, calls `node scripts\install.mjs %*`, and points to the releases page
  when Node is missing; superseded in v0.10.0 by the no-Node PowerShell fast
  installer above), `scripts/install.mjs` (Node 20+ check, `npm ci`,
  default/all/none/model-ID model download, build, Load unpacked steps;
  `npm run install:local`), `scripts/package.mjs` + `scripts/zip.mjs` (validates
  `dist/` and manifest version, counts bundled models, writes stored ZIP or
  ZIP64 to `release/`), `package.json` scripts, `release/` gitignore entry, and
  README install options for Windows/macOS/Linux. `npm test` passes 119/119.
  Verified on macOS: `node scripts/install.mjs --models none --skip-npm` built
  the 33.1 MB download-once extension; `npm run package` produced
  `qumo-v0.5.0-download-once.zip` (29 files; later rebuilt as v0.6.0) and
  `unzip -t` passed (standard and forced-ZIP64 unit fixtures also pass); the
  extracted zip loaded from the `dist/` path in isolated headless Brave, opened
  the popup on `https://example.com/`, captured `Page · 917 chars`, and showed
  `Qwen3.5 4B` loading from a fresh profile. Not tested: physical Windows
  10/11 (`.cmd` wrapper, PowerShell/cmd commands, SmartScreen/unblock, real
  Windows extraction) — tracked as a manual check in `docs/PLAN.md`.
- Added the open-popup shortcut on `open-popup-shortcut` (v0.5.0): new
  `open-popup` command (`Alt+Shift+P` / `⌥⇧P`), `src/shortcut.js` pure helper
  that leaves compact mode and calls `chrome.action.openPopup()` (with a
  graceful fallback that still leaves compact mode if `openPopup` is missing or
  fails), background command wiring, a settings-panel shortcut hint, and unit
  tests. Isolated headless Brave confirmed `chrome.commands.getAll()` registers
  `open-popup` as `⌥⇧P` and `toggle-compact` as `⌥⇧Q`, the popup note reads
  `⌥⇧P opens Qumo from any page.`, compact mode off restores `popup.html`, and
  `chrome.action.openPopup()` from the service worker opens the popup target.
  A physical keypress in normal Brave is still a manual check.
- Added optional API mode on `api-mode` (v0.4.0): provider presets and pure
  helpers in `src/api.js` (URL safety: HTTPS or loopback HTTP only; key
  retention for the same provider and endpoint; `max_completion_tokens` for
  OpenAI; no temperature for OpenAI reasoning models; `stream_options` only
  where supported; Bearer header; SSE parser and plain-JSON fallback; friendly
  401/403/404/429/network errors), offscreen integration (settings persisted in
  `qumo.settings.v1`, public `api` state without the key, remote mode skips
  WebGPU and terminates the local worker, Stop aborts with `AbortController`,
  switching back reloads local), popup Provider select and remote fields
  (Model, Endpoint for Custom, password API key, host disclosure note, Save,
  runtime `chrome.permissions.request`, host permission removal on switch),
  and `optional_host_permissions` plus CSP `connect-src` updates for `https:`
  and loopback HTTP without adding remote scripts. `npm test` passes 100/100.
  Isolated headless Brave against a local mock OpenAI-compatible SSE server
  verified: custom provider save with host permission (via a temporary
  host-permission manifest variant, never committed), Ask streaming (page
  text, key header, and request body checked on the mock server), persistent
  per-page thread after popup reopen, MCQ auto-run returning `1. B / 2. B`,
  401 error message in chat, Stop cancelling a slow stream into the stopped
  state, saved-key retention when changing the model name, and switching back
  to On-device (local model reload, header back to `Qwen3.5 4B`). Real
  `chrome.permissions.request` prompts cannot be granted in headless Brave —
  the denial path showed the permission notice as designed; the real prompt
  grant, host-permission removal, and real provider calls still need a manual
  normal-Brave check.
- Initialized Git on `main`; phase work is on `phase-1-model`; the Qwen3 4B
  follow-up is on `phase-1-4b`; `phase-1-accuracy-ui` added the current
  accuracy/UI work; `qumo-rebrand-readme` handled the Qumo rename; compact MCQ
  mode was developed on `compact-mode` and merged to `main`; release versioning
  was set up on `versioning` and bumps the current release to `0.2.0`.
- Added systematic versioning: `package.json`, `package-lock.json`, and
  `src/manifest.json` share one `X.Y.Z` version, `npm run version:bump -- <patch|minor|major|X.Y.Z>`
  updates them without reformatting, `test/version.test.mjs` enforces that the
  three files and the current `CHANGELOG.md` release heading agree, and each
  feature/fix merge gets a `vX.Y.Z` tag on `main`. `CHANGELOG.md` headings are
  now versioned (`v0.2.0` for rebrand + compact mode, `v0.1.0` for the legacy
  `v0.1` tag).
- Updated `README.md` on `readme-guide-disclaimer` (docs-only, no version bump)
  with a quick-start table, step-by-step popup guide, a plain-language six-step
  “How it works” walkthrough, and an **Acceptable use and disclaimer** section
  covering permitted use, automatic agreement by use, sole user responsibility,
  and release of the creator/contributors/third parties from liability.
- Decluttered the popup model panel on `ui-declutter`: replaced radio lists
  for Model/Source/Toolbar with native selects (same choices, smaller panel)
  and tightened app/panel spacing; bumped `0.3.0` and updated README wording and
  tests.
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
  named `chrome.runtime` port `qumo`.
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
    download-once. `QUMO_BUNDLE_MODEL=0` forces download-once and `=1`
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
- Accuracy, recall-first quiz, and UI redesign on `phase-1-accuracy-ui`:
  - `src/models.js`, `scripts/build.mjs`, `scripts/fetch-model.mjs`: added
    `Qwen3.5-4B-q4f16_1-MLC` as the default (**Qwen3.5 4B**, “Best accuracy”),
    kept `Qwen3-4B-q4f16_1-MLC` (**Faster**) and `Qwen3-1.7B-q4f16_1-MLC`
    (**Lightweight**), added its pinned wasm URL/SHA-256, and defaulted
    `model:download` to Qwen3.5 4B. A Qwen3.5 2B trial was evaluated and its
    files removed.
  - Recall-first quiz strategy in `src/prompt.js`, `src/answer.js`, and
    `src/offscreen.js`: for quiz-only MCQ items, `buildQuizRecallMessages`
    asks for a short open recall without options (24 tokens;
    `quizRecallKind` constrains True/False and Yes/No questions, others get a
    1–5 word answer), `matchRecallOption` maps the recall back to an option,
    and the existing options prompt (160 tokens) runs only as fallback.
    `streamAnswer(messages, maxTokens, onDelta)` centralizes streaming for Ask
    and sub-calls. Thinking stays off (`extra_body: { enable_thinking: false }`).
  - Offscreen settings persistence: `src/offscreen.js` stores
    `{modelId, modelSource}` in `localStorage` under `qumo.settings.v1`
    (offscreen documents have no `chrome.storage`); `src/popup.js` mirrors
    choices to `chrome.storage.local` via `mirrorModelChoice()`.
  - UI redesign: `src/popup.html`, `src/popup.js`, `src/styles.css` replace
    the always-visible Model/Source rows with a compact header
    `#model-button` (current model label + chevron, `aria-expanded`) that
    toggles a collapsible `#model-panel` containing three radio rows with
    sublabels (`#model-source-row` shown only when bundled), a segmented
    Ask/MCQ/Auto control, monochrome light/dark styling, and chat max-height
    296 px closed / 92 px open so the composer stays in the 360 px viewport.
  - Popup robustness: `queryActiveTab()` retries `chrome.tabs.query` (5×, 60 ms)
    and falls back to `lastFocusedWindow`/`active:true`; `capturePage` adopts
    the resolved tab URL key and re-sends `hello` if the page key was the
    generic `page`.
  - `src/router.js`: `PAGE_NOUNS` now includes `quiz|form|survey|worksheet`.
  - Tests updated (`test/models.test.mjs`, `test/manifest.test.mjs`,
    `test/prompt.test.mjs`, `test/answer.test.mjs`, `test/router.test.mjs`);
    `npm test` 73/73.
- Qumo branding and README on `qumo-rebrand-readme` (2026-12-23):
  - Renamed the extension to **Qumo** in the manifest (`name` and
    `default_title`), popup title/header, offscreen title, system prompts,
    console log prefix, docs, and `package.json`/lock. Internal identifiers now
    follow the brand: `PORT_NAME = 'qumo'`, `qumo.settings.v1`,
    `qumo.threads.v1`, `QUMO_BUNDLE_MODEL`, `QUMO_MODEL_ID`, and
    `QUMO_MODEL_DIR`. Old pre-release `pageNotes.*` localStorage keys are
    ignored (no migration layer); WebLLM model caches are unaffected.
  - Replaced the placeholder 3-line icon with a monochrome **Q** monogram on a
    slate rounded square, generated from a supersampled vector-style master at
    16/32/48/128 px.
  - Renamed the GitHub repository from `wert-coder/page-notes` to
    `wert-coder/Qumo` (remote URL updated), rewrote its description (with the
    local-only, no tracking/telemetry/accounts/API keys wording), and added
    topics (`brave-extension`, `chrome-extension`, `llm`, `local-first`,
    `privacy`, `webgpu`, `webllm`).
  - Roomy end-user README replaced by a polished layout: light/dark banner
    (`docs/assets/banner-light.png`, `banner-dark.png`) rendered from real
    popup screenshots, shields badges, three real captures (`screenshot-light`
    Ask, `screenshot-dark` MCQ, `screenshot-models` model panel), a Mermaid
    architecture diagram, collapsible build variants, and concise limits/dev
    sections. Assets were captured from an isolated headless Brave profile
    using a controlled demo page (no normal-profile content). `AGENTS.md` was
    dropped from the repo earlier on 2026-12-23 (recoverable from `e5b2865`).
- Icon-only compact MCQ mode on `compact-mode` (2026-12-23):
  - Added `src/background.js` (service worker) and `src/compact.js` (pure
    helpers) plus `src/icons/compact/{a..f,q}-{16,32}.png`. The manifest adds
    `background.service_worker` and the `toggle-compact` command
    (`Alt+Shift+Q` / mac `Alt+Shift+Q`); the four permissions are unchanged and
    no `contextMenus` or host permissions were added.
  - Setting **Toolbar → Icon only** (or `Alt+Shift+Q`) calls
    `chrome.action.setPopup({popup:''})`, so a toolbar click goes to
    `chrome.action.onClicked`. The worker captures the active tab with the
    shared `captureTabPage` helper, sends an MCQ job over the `qumo` port to
    the offscreen engine, and paints per-tab toolbar state: `…` while loading,
    the option letter (`A`–`F`, `?` for `Unsure` / `Not in the page.`) as the
    icon, the answer number as the badge, and `Qumo — Q<n>/<total>: <answer> —
    <reason> · click: next · [ / ]: prev/next` as the title. Error states use a
    red `!` badge; no-MCQ pages use `0`.
  - Icon clicks advance to the next answer (wrapping); `[` and `]` are caught
    by a self-contained listener injected after an icon click (top frame
    first, then all accessible frames), ignored in editable fields, and
    disabled through a `qumo-compact-keys` message when compact mode is
    switched off. Only the letter + number are persisted per tab
    (`chrome.storage.session`); the answer text is re-derived from the page
    thread so updated reasons survive worker restarts. Navigating or closing a
    tab clears its state; switching compact off clears all tabs and restores
    the popup action.
  - A tab revisiting a page reuses that page's saved MCQ answer from its
    thread (e2e: 135–155 ms instead of solving again). The popup model panel
    adds a **Toolbar** radio (`Popup` / `Icon only`) and a hint note
    (`Icon click: next answer · [ / ]: prev/next. Press ⌥⇧Q to switch back to
    the popup.`); compact mode itself never opens a popup.
  - `src/page-capture.js` now exports shared `captureTabPage(tab, scripting)`
    (popup and worker use it). `src/offscreen.js` snapshots expose
    `contextKey` and `total`; streaming `delta` messages mark `complete` lines
    so the worker can merge growing MCQ lines while they stream.
  - README adds an **Icon-only MCQ mode** section, updated permissions/privacy
    wording, and `docs/assets/screenshot-compact.png` (360×498, isolated
    headless Brave; later removed — the current settings-panel capture is
    `docs/assets/screenshot-models.png`). Tests: new `test/compact.test.mjs`; updated
    `test/manifest.test.mjs`, `test/models.test.mjs`,
    `test/page-capture.test.mjs`. `scripts/build.mjs` bundles
    `dist/background.js` and requires the compact icon assets.

## Tested

`cf-fast-default` (v0.12.3, 2026-12-23):

- **Unit tests:** `npm test` — **168 tests passed, 0 failed**
  (`test/api.test.mjs` adds GLM-4.7 Flash default, `enable_thinking` request
  body, legacy-default migration, and numeric/boolean stream-token coverage;
  `test/models.test.mjs` covers the offscreen migration/persistence contract;
  `test/popup.test.mjs` checks the new Cloudflare note).
- **Build/package:** clean download-once `QUMO_BUNDLE_MODEL=0 npm run build`
  and `npm run package` produced `dist/` with no bundled models, no
  `host_permissions` manifest entry, and
  `release/qumo-v0.12.3-download-once.zip` (31 files, 34,799,670 bytes,
  SHA-256
  `5af441877b207f7d5d233b78f55c3a4895330490ccc0f324818248ea65f010ab`);
  `unzip -t` passed and `dist/worker.js` matches the clean v0.12.2 worker
  (SHA-256 `c9a16d18d05869fbf349ea65acad9691730401f6798cc50c5068e1f14b949401`).
- **Cloudflare mock E2E (isolated headless Chrome for Testing 159.0.8154.112
  on macOS, fresh profile, CDP `Fetch` mock for `https://api.cloudflare.com/*`,
  temporary test-only host permission; rebuilt clean before packaging):**
  - Fresh draft: provider `cloudflare` prefilled
    `@cf/zai-org/glm-4.7-flash` and
    `Default is GLM-4.7 Flash; change Model only for another @cf/... model.`
  - Save + connection test: success notice and `API · @cf/zai-org/glm-4.7-flash`;
    mock captured body `{model:"@cf/zai-org/glm-4.7-flash",messages:[{role:"user",
    content:"Reply with OK."}],stream:true,max_tokens:16,
    chat_template_kwargs:{enable_thinking:false},temperature:0}` with no
    `max_completion_tokens` or `stream_options`. Reopened panel showed the
    saved memory-only token line, GLM model, and note ending
    `Sent to api.cloudflare.com.`
  - Numeric tokens: SSE Ask response with content `"The price is $"`, JSON
    number `12`, JSON number `5`, `"."` rendered `The price is $125.`
    (`7 tokens`); the Ask body carried `max_tokens: 384`, `temperature: 0`,
    `enable_thinking: false`.
  - Model toggle: editing Model to `@cf/google/gemma-4-26b-a4b-it` sent
    `enable_thinking: false`; editing to `@cf/meta/llama-3.1-8b-instruct` sent
    no `chat_template_kwargs`; saved key was retained across model edits.
  - Legacy migration: after saving a remembered key, offscreen
    `qumo.settings.v1` was seeded with model
    `@cf/meta/llama-3.3-70b-instruct-fp8-fast` and no `apiDefaultsVersion`,
    then offscreen reloaded. It persisted
    `model:"@cf/zai-org/glm-4.7-flash"` and `apiDefaultsVersion:2`; the reopened
    popup showed `API · @cf/zai-org/glm-4.7-flash` with
    `Saved token: remembered and encrypted on this device.`, and an Ask sent
    `Authorization: Bearer cf-e2e-remembered` with the GLM body and returned
    `The price is $125.`
  - Explicit legacy choice: after version 2, selecting
    `@cf/meta/llama-3.3-70b-instruct-fp8-fast` and saving sent no
    `chat_template_kwargs`, persisted version 2 with the legacy model, and
    stayed on Llama 3.3 after a second offscreen reload.
- **Limits:** The Cloudflare endpoint was a CDP mock, not a real Workers AI
  account; real model latency, answer quality, free-tier availability, real
  token permissions, normal-profile host permission prompts, and physical
  Windows/other Chromium checks remain manual.
- **Stale branches:** audited and removed merged locals
  `api-setup-feedback`, `cf-preset-secure-keys`, `fix-windows-model-reload`,
  `fix-windows-gpu-errors` and merged remotes `fix-windows-model-reload`,
  `fix-windows-gpu-errors`; `git fetch --prune` left only `main` tracking
  `origin/main` before creating `cf-fast-default`. After merge,
  `cf-fast-default` was deleted locally and remotely; `docs-readme-technical`
  was likewise merged and deleted, leaving only `main`.

`fix-windows-gpu-errors` (v0.12.2, 2026-12-23):

- **Unit tests:** `npm test` — **166 tests passed, 0 failed**
  (`test/webgpu.test.mjs` covers adapter option fallback order, single
  wrapping, fallback adapter selection, error continuation, all-null, and
  rethrow; `test/models.test.mjs` covers disposed/device-loss/no-GPU
  classification, friendly messages, and offscreen/worker source contracts).
- **Build/package:** clean download-once `QUMO_BUNDLE_MODEL=0 npm run build`
  and `npm run package` produced `dist/` with no bundled models and
  `release/qumo-v0.12.2-download-once.zip` (31 files, 34,798,104 bytes,
  SHA-256
  `f7c91da97b6957b748e371b27c995d00d7f99e4b6f14c50a332e548ac7ae5634`).
  The temporary test-only worker hooks were rebuilt away before packaging
  (`dist/worker.js` contains no hook code).
- **GPU resilience E2E (isolated headless Brave on macOS, cached Qwen3.5 4B
  WebGPU model, temporary test-only worker hooks; each hook was rebuilt away
  before packaging):**
  - **Adapter fallback:** the hook returned null for `high-performance` and
    delegated other requests to the real GPU. BroadcastChannel recorded
    `adapter-request {preference:'high-performance'}` then
    `adapter-request {preference:'default'}`; the model loaded Ready
    (`loaded in 5.5 s`) with one worker and answered the example.com question
    once (`This domain is for documentation examples without needing
    permission.`).
  - **No compatible GPU:** the hook returned null for every adapter request.
    BroadcastChannel recorded `high-performance`, `default`, and `low-power`
    requests; the popup entered `error` showing `No compatible GPU found.
    Check hardware acceleration and your GPU driver, then restart Brave or
    press Retry. Or switch Run on to API.` with **Retry** visible, and no
    worker target remained.
  - **Disposed during load:** the hook threw `Object has already been
    disposed` on the first worker's `reload()` (IndexedDB marker allowed the
    replacement worker to load). BroadcastChannel recorded
    `disposed-load-throw`; popup status showed `Preparing model…` with detail
    `The GPU reset while loading the model. Retrying…`; offscreen logged
    `[Qumo] The GPU runtime was reset while loading the model; retrying with a
    fresh worker.` and `[Qumo] Qwen3.5-4B-q4f16_1-MLC loaded in 5.07 s.`; the
    single remaining worker loaded Ready and answered once.
  - **Disposed during streaming:** the hook threw `Object has already been
    disposed` on the first local streaming call (IndexedDB marker prevented a
    second throw in the replacement worker). BroadcastChannel recorded
    `disposed-stream-throw`; popup transitioned `working` → `Preparing
    model…` with detail `Reloading the model after the browser unloaded it…`
    (**Stop** visible and enabled) → `working` → `ready`; offscreen logs showed
    initial load 6.85 s, the recovery warning, and reload in 4.64 s; the
    worker target ID changed, and exactly one user turn and one assistant
    answer appeared with no raw disposed error or duplicate.
- **Limits:** The E2E simulated adapter absence and disposed runtimes with
  test-only hooks; a physical Windows GPU-driver reset/device-loss trigger and
  a real Windows machine with no compatible GPU were not reproduced (macOS
  host). Real API providers, normal-profile Brave, physical shortcuts/Stop,
  Edge/Vivaldi/Opera/other browsers, and physical Windows checks remain
  manual.

`fix-windows-model-reload` (v0.12.1, 2026-12-23):

- **Unit tests:** `npm test` — **160 tests passed, 0 failed**
  (`test/models.test.mjs` adds recognition tests for model-not-loaded
  strings/errors and source-contract assertions for recovery and
  `getMessage()` readiness verification).
- **Build/package:** clean download-once `QUMO_BUNDLE_MODEL=0 npm run build`
  and `npm run package` produced `dist/` with no bundled models and
  `release/qumo-v0.12.1-download-once.zip` (31 files, 34,793,046 bytes,
  SHA-256
  `54557184e09c5924e9a834693b1ce434217c33456a64c5ffd32268707e21eaf3`).
  The test-only worker hook was rebuilt away before packaging (`dist/worker.js`
  contains no hook code).
- **Local model recovery E2E (isolated headless Brave on macOS, cached
  Qwen3.5 4B WebGPU model, temporary test-only worker hook that unloaded the
  engine on the first streaming request; an IndexedDB marker prevented a
  second unload in the replacement worker):**
  - Before Ask: state `ready`, `loaded in 4.49 s`, one local model worker
    target.
  - Ask (`What is this domain for? Answer in one short sentence.`): popup
    transitioned immediately to `loading` / `Preparing model…` with detail
    `Reloading the model after the browser unloaded it…` and **Stop** visible
    and enabled; loading progress then showed cache reads through 100% and
    shader loading; status returned to `working` and then `ready`.
  - Offscreen logs: original model load, `[Qumo] The local model was unloaded;
    reloading it before retrying the request.`, and a fresh `loaded in
    5.16 s`. The worker target was replaced (new target ID).
  - Final messages contained exactly one user turn and one assistant answer
    (`This domain is for documentation examples without needing permission.`)
    with no `ModelNotLoadedError` and no duplicate message. BroadcastChannel
    trace: `stream-request {first:true}`, `unloaded {size:0}`, `worker-start`,
    `stream-request {first:false}`.
- **Limits:** The E2E simulated the missing pipeline with a test-only hook;
  a physical Windows GPU-driver reset/device-loss trigger was not reproduced
  (macOS host), and real API providers, normal-profile Brave, physical
  shortcuts/Stop, Edge/Vivaldi/Opera/other browsers, and physical Windows
  checks remain manual. A reload in flight still finishes in the background
  if Stop is pressed during recovery; the interrupted call is not retried.

`api-setup-feedback` (v0.12.0, 2026-12-23):

- **Unit tests:** `npm test` — **159 tests passed, 0 failed**
  (`test/api.test.mjs` adds `testApiConnection` request shape, validation/401
  error, and timeout cleanup tests; popup/model contract tests updated).
- **Build/package:** download-once `npm run build` and `npm run package`
  produced clean `dist/` and `release/qumo-v0.12.0-download-once.zip` (~33 MB);
  temporary test-only `host_permissions` manifest entry was rebuilt away
  before packaging.
- **API feedback E2E (isolated headless Chrome for Testing 159.0.8154.112,
  new profile, CDP-intercepted mock Cloudflare endpoint):**
  - Save shows `Saved. Testing Cloudflare Workers AI connection…`
    (`#api-status[data-state="pending"]`), **Testing…**, enabled saved-token
    state and disabled controls while the mock reply was held; key input is
    empty after storing.
  - Success closes the panel, posts the green `Connected to Cloudflare
    Workers AI. Type a question below, or choose MCQ or Auto.` notice
    (`role="status"`, `data-state="success"`), keeps `API · <model>` stats,
    and the probe request carries `Bearer cf-secret-memory`, `Reply with OK.`,
    `max_tokens: 16`, `stream: true`, `temperature: 0`, and no page text.
  - Reopening the panel shows the green `Saved token: memory-only, clears
    when the browser closes.` line (`data-state="saved"`), `Saved token —
    leave blank to keep`, saved Account ID/model, and the Cloudflare guidance
    note; opening cleared the old success notice.
  - A mocked `401` key shows `Saved, but the connection test failed: API
    error 401: Authentication error Check the API key in Qumo settings.` in
    red with the panel still open and Save re-enabled; retrying with a valid
    token closes the panel with the success notice. Asking afterward uses the
    saved token/model, sends full page context, and hides the notice.
  - Editing the model while checking **Remember token on this device** tests
    the new model with the kept key and shows `Saved token: remembered and
    encrypted on this device.` in the reopened panel; no session secret
    remains, only encrypted `qumo.api.secret.local.v1`; reopening the popup
    restores Ready / API stats without a stale notice.
  - Screenshots (`feedback-connected.png`, `feedback-saved-panel.png`,
    `feedback-test-failed.png`, `feedback-testing.png`, and the remembered
    panel) were reviewed; the saved/failed panel states fit and show the
    notice/status roles correctly.
- **Limits:** real Cloudflare/provider calls, optional host-permission prompt
  and visual pass in normal-profile Brave, physical Windows, and physical
  shortcuts/Stop remain manual. A popup closed mid-test loses that test result
  until the next Save.

`cf-preset-secure-keys` (v0.11.0, 2026-12-23):

- **Unit tests:** `npm test` — **155 tests passed, 0 failed**
  (`test/secret-store.test.mjs` added; API, compact, installer, manifest,
  models, popup tests updated).
- **Build/package:** full 3-model `npm run build` passed (5.4 GB `dist/`, clean
  `dist/manifest.json` without test-only permissions); `npm run package`
  produced `release/qumo-v0.11.0-download-once.zip` (~33 MB).
- **Windows installer consent (PowerShell 7.7.1 on macOS):** answering `n` at
  the prompt printed `Setup cancelled. Nothing was changed.`, exited 0, and
  created no folder; answering `yes` and passing `-Yes` with `-ZipFile`
  installed; `-ZipFile` / `-InstallDir` / `-NoOpen` checks passed. Physical
  Windows PowerShell 5.1, the `.cmd` wrapper, clipboard, browser launch, and
  Windows paths are not yet run.
- **Cloudflare preset + key store (isolated headless Chrome for Testing
  159.0.8154.112, local mock server on `127.0.0.1:18471`, temporary test-only
  `host_permissions` manifest entry because headless Chromium cannot grant
  optional host permissions interactively):**
  - Cloudflare defaults fill the derived endpoint and default model; invalid
    Account ID shows a panel error. Memory-only save sends `Bearer
    cf-secret-memory` to
    `POST https://api.cloudflare.com/client/v4/accounts/<id>/ai/v1/chat/completions`
    with `model`, `max_tokens: 384`, `stream: true`, page text, and no
    `stream_options`/`max_completion_tokens`/OPTIONS request. A 401 surfaces
    `errors[].message`.
  - Popup-initiated `api-secret-load` is denied (`{ok:false, error:"Not
    allowed."}`); offscreen load succeeds. Offscreen-initiated save for
    local/Ollama/mismatched endpoint is rejected with `Check the API provider
    and endpoint.`
  - After browser restart, a memory-only Cloudflare key shows `API key needed`,
    disables Ask/MCQ/Auto and Minimal, and saves are blocked until a key is
    re-entered; reopening shows the saved key placeholder. Editing only the
    model keeps the key (no retype).
  - Remembering a key stores only `{version, provider, baseUrl, iv, ciphertext}`
    in `chrome.storage.local`, removes the session copy, and uses an
    AES-GCM 256 non-extractable `CryptoKey` in extension IndexedDB; the
    remembered key survives browser restarts and works for Ask. A failed
    validation (changed Account ID with blank key) leaves the record
    unchanged.
  - Unchecking Remember converts to memory-only (local record removed).
    Switching to On-device clears both stores. Custom API memory-only key
    saves/sends but is gone after restart while the endpoint shows Ready
    (`Optional API key`).
  - Legacy migration: a plaintext v0.10 `qumo.settings.v1` with `apiKey`
    migrates the key into the session store on offscreen init, rewrites
    `localStorage` without the key, and sends `Bearer sk-legacy-plaintext-42`
    to the mock endpoint.
  - Screenshots of the 360 px API panel with Cloudflare/missing-key/legacy
    states were reviewed; README screenshot refreshed.
- **Limits:** headless cannot show real optional host-permission prompts,
  real Cloudflare Workers AI tokens/models, real provider calls, normal-profile
  Brave visuals/shortcuts/Stop, or physical Windows.

Unit and build:

- `npm test` (final) — **73 tests passed, 0 failed** (includes the 3 models,
  `resolveModelId`, per-model manifest paths/validation, dist manifests,
  recall prompts/mapping, and quiz/form Ask routing).
- `npm run build` (final) — passed; bundled `Qwen3.5-4B-q4f16_1-MLC` (81
  files, 2,269.9 MB), `Qwen3-4B-q4f16_1-MLC` (77 files, 2,169.2 MB), and
  `Qwen3-1.7B-q4f16_1-MLC` (33 files, 934.2 MB), three wasm runtimes in
  `dist/wasm/` (7.7 / 6.9 / 6.6 MB), and `bundle.json` for each model;
  `dist/` is 5.4 GB (`models/` 5.3 GB, `vendor/` 21 MB).
- `QUMO_BUNDLE_MODEL=0 npm run build` (final) — passed; no
  `dist/models/`, all three wasm files present, `dist/` is 33 MB.
- Earlier 2-model build: 71 tests; 4B 77 files / 2,169.2 MB, 1.7B 33 files /
  934.2 MB; `dist/` 3.1 GB; download-once 26 MB.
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

- First 4B load in the `qumo-forms5` profile (1.7B already cached):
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

Accuracy, recall-first quizzes, and minimal UI (isolated headless Brave, final
3-model build, `phase-1-accuracy-ui`):

- **Final build**: 3 models bundled; `npm test` 73/73; full `dist/` rebuilt
  after the download-once check.
- **Recall-first quiz accuracy** (Google Forms science quiz, 30 ARIA radio
  questions, 2,293 chars; `matchRecallOption` fallback to options only when
  recall does not map):
  - **Qwen3.5 4B: 30/30** in **84.5 s** (195 tokens, 6.5 tok/s; `model warm`
    at start, recall+option stats) on the final build; earlier runs 77.8 s and
    89.1 s with identical answers.
  - **Qwen3 4B: 30/30** in **65.4 s** (287 tokens, 15.8 tok/s).
  - **Qwen3 1.7B: 24/30** in **29.9 s** (239 tokens, 28.8 tok/s).
  - A **Qwen3.5 2B** trial scored 24/30 in 40.1 s; files removed and model
    dropped.
- **Harder 30-question mixed benchmark**: **Qwen3.5 4B 30/30** in **67.3 s**
  (158 tokens, 7.4 tok/s); **Qwen3 4B 27/30** in **~52 s** (misses: Q9 France
  time zones, Q12 Mandarin native speakers, Q27 bananas are berries);
  **Qwen3.5 2B 22/30** in 30.7 s.
- **Thinking on** (`enable_thinking: true`, `max_tokens: 768`) on Qwen3.5 4B
  produced only a blank output for 768 tokens in 108 s; reverted to thinking
  off.
- **UI functionality** (final build, clean isolated profile, 360 px popup):
  - Initial: `Ready`, `loaded in 3.7 s`, `Page · 2,293 chars`, Qwen3.5 4B +
    Bundled selected, 3 model radios, panel hidden, inner height 307 px.
  - Clicking the model button (`#model-button`) opened `#model-panel`
    (`aria-expanded=true`, 154 px tall); chat max-height shrank to 92 px and
    the composer stayed visible (height 469 px).
  - Model switch Qwen3.5 4B → Qwen3 4B: **3.4 s** (`loaded in 3.0 s`),
    panel closed, `chrome.storage.local` mirrored
    `{modelId, modelSource}`; back to Qwen3.5 4B: **3.9 s** (`loaded in 3.4 s`).
  - Source switch to Download once: **3.9 s** (`loaded in 3.5 s`), back to
    Bundled: **3.8 s** (`loaded in 3.3 s`), choice mirrored to storage.
  - Ask general `What is 2 + 2? Answer with just the number.` → `4`
    (`2 tokens · 3.1 tok/s · 3.0 s`); Ask page `What is the title of this
    quiz?` → `Science Quiz` (`3 tokens · 4.3 tok/s · 11.5 s`).
  - Reopen: `Ready`, `model warm`, Qwen3.5 4B + Bundled selected, 4 messages
    restored; **Clear** emptied the thread (placeholder restored, Clear hidden);
    opening the model panel with chat present kept the composer visible.
  - Screenshots reviewed in light/dark, panel closed/open, and chat + panel.
- **Unreadable page** (empty data page in isolated Brave): context
  `Can't read this page.`, MCQ and Auto disabled, Ask kept, model button still
  enabled. (The earlier `chrome://version` check was on the older build.)
- **Download-once build** (`QUMO_BUNDLE_MODEL=0`, same isolated profile
  with cached models): 3 model choices, `#model-source-row` hidden
  (`display:none`), panel 122 px tall, default Qwen3.5 4B loaded in 3.8 s,
  Ask `What is 2 + 2? Answer with just the number.` → `4`
  (`2 tokens · 3.2 tok/s · 3.0 s`). Fresh-profile network download in this
  build was not re-tested.

Normal-profile Brave install/reload (2026-12-22):

- Qumo was installed unpacked from `dist/`, enabled, and pinned in the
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
- After the final `phase-1-accuracy-ui` build (3-model `dist/`, 5.4 GB), the
  extension was reloaded for the user's normal Brave through the Qumo
  **Reload** control on `brave://extensions` opened in a temporary tab; the
  tab was closed afterward and the user's Science Quiz window with its five
  tabs was intact. The popup was **not** opened on the new build in normal
  Brave, so the normal profile cache was not seeded with Qwen3.5 4B (~2.27 GB)
  without approval; the new UI/recall behavior still awaits the user's test.

Qumo branding, icon, and README (isolated headless Brave, 2026-12-23,
`qumo-rebrand-readme`):

- **Unit tests:** `npm test` — **73 tests passed, 0 failed** after the rename
  (manifest name `Qumo`, port `qumo`, storage keys `qumo.*`).
- **Build:** `npm run build` — passed; `dist/manifest.json` has `name: "Qumo"`,
  `default_title: "Qumo"`; copied Qwen3.5 4B (81 files, 2,269.9 MB), Qwen3 4B
  (77 files, 2,169.2 MB), Qwen3 1.7B (33 files, 934.2 MB); 3 wasms in
  `dist/wasm/`; `dist/` 5.4 GB; 4 Qumo icon PNGs present.
- **Icon:** supersampled Q monogram reviewed at 512 px preview; 16/32/48/128 px
  PNGs generated from the same master.
- **UI model/source switching** (isolated cached profile, 360 px popup):
  initial `Ready` (`loaded in 4.3 s`), 3 model choices, model switch
  Qwen3.5 4B → Qwen3 4B **3.5 s** / back **3.8 s**, Source switch Bundled →
  Download once **3.9 s** / back **3.9 s**; `chrome.storage.local` mirrored
  `{modelId, modelSource}`; reopen restored the thread; **Clear** and
  panel-with-chat composer visibility checks passed. (That generic
  `docs.google.com/forms/` tab was a 917-char landing page, so the old script's
  page-title question returned `Not in the page.` as expected for that page and
  was re-verified on a controlled page below.)
- **Controlled demo page** (english article set on the example tab, light/dark
  emulation): Ask `What is Qumo?` → `Qumo is a local-first Brave extension that
  answers questions about the page you are reading.` (19 tokens, 6.9–7.2 tok/s,
  6.0–6.2 s); MCQ on a 3-question page → `1. A. Mercury / 2. C. Carbon dioxide /
  3. D. Pacific` (9 tokens, 6.6–6.9 tok/s, 5.2–5.4 s); popup header/title reads
  `Qumo`; model panel shows 3 models + Source. Screenshots saved to
  `docs/assets/` at native 360 px width (`screenshot-light` 360×319,
  `screenshot-dark` 360×430, `screenshot-models` 360×469, `screenshot-ask-dark`
  360×319); banners rendered at 2560×840 from a 1280×420 layout using the real
  captures.
- **Limits:** full PNG assets reviewed visually; banner layout checked in
  light/dark; no network download of weights re-tested; normal Brave was not
  reloaded for Qumo so the already-installed copy still shows the pre-reload
  name/icon until Reload on `brave://extensions`. GitHub Markdown rendering of
  the README (banner `<picture>`, screenshot row, Mermaid diagram, shields
  badges) was not browser-verified against GitHub while the repo is private;
  relative asset paths and image dimensions were verified locally.

Icon-only compact MCQ mode (isolated headless Brave, 2026-12-23,
`compact-mode`):

- **Unit tests:** `npm test` — **83 tests passed, 0 failed** (new
  `test/compact.test.mjs` covers answer parsing/merging, navigation wrapping,
  state/icon/badge/title, and worker wiring; manifest tests cover the background
  worker, `toggle-compact` command, and unchanged four permissions; models
  tests cover compact icons/bundle checks; page-capture tests cover the shared
  `captureTabPage` helper).
- **Build:** `npm run build` — passed; `dist/background.js` 49.4 kB alongside
  `popup.js`/`offscreen.js`/`worker.js`; compact icons
  `dist/icons/compact/{a..f,q}-{16,32}.png` present; full 3-model
  `dist/` 5.4 GB.
- **Cold compact run:** popup open/ready with warm model ~1.1 s; **Toolbar →
  Icon only** hides the popup (note shows `Icon click: next answer · [ / ]:
  prev/next. Press ⌥⇧Q to switch back to the popup.`); `chrome.commands.getAll()`
  reports `toggle-compact` bound to `⌥⇧Q`; after closing the popup, an icon
  click went to `chrome.action.onClicked`, badge `…` appeared, and the three
  quiz answers completed (~4.6 s first answer, ~8.1 s all three); toolbar showed
  `Q1/3: A. Mercury`, `Q2/3: C. Carbon dioxide`, `Q3/3: D. Pacific`; no
  `popup.html` target appeared and no service-worker errors/warnings were
  logged.
- **Navigation without UI:** `]` and `[` moved next/previous and wrapped;
  icon click advanced and wrapped; keys were ignored while an input was focused
  (typed `]` stayed in the field) and worked again after blur.
- **Multi-tab and cache:** a second tab on the same URL reused its page
  thread's MCQ answer in ~112 ms with an independent index; closing that tab
  left the first tab's state intact; a revisited page after re-enabling compact
  mode answered in ~135–155 ms.
- **States and cleanup:** navigation reset a tab to empty badge/`Qumo` title;
  a page with no MCQs showed badge `0` (`Qumo — no MCQs found on this page.`);
  an empty page showed badge `!` (`Qumo — No readable text on this page.`);
  switching compact off cleared all badges/titles/icons and restored the popup
  (Ready), and `[` / `]` then reached the page un-prevented. With the rebuilt
  worker, the injected key listener's `state.enabled` flipped `true → false`
  on mode off and back to `true` on the next icon click; a mode-on toggle
  without a click left the old listener passive. Top-frame injection is done
  before the all-frames pass.
- **Limits:** the browser-level `Alt+Shift+Q` accelerator was verified as a
  registered command and through the storage-toggle path, not as a physical
  keypress in headless Brave (CDP key events do not trigger extension
  commands). Compact mode answers MCQs only and does not persist across a
  browser restart (`chrome.storage.session` is cleared by Brave). A tab
  revisiting the same page reuses the saved MCQ answer instead of re-solving.

## Not yet tested / limitations

- The v0.12.5 capture fix was rechecked in isolated headless Chrome for Testing
  159 and Brave with a temporary test-only `host_permissions` manifest entry
  (headless `Extensions.triggerAction` does not grant `activeTab`/optional host
  permissions interactively) and a local mock API endpoint. Real host-permission
  prompts, real provider accounts, normal-profile Brave, physical toolbar
  clicks, and physical Windows remain manual.
- Cloudflare Workers AI preset (including the v0.12.3 GLM-4.7 Flash request
  shape, one-time saved-default migration, and numeric/boolean stream-token
  handling), the background-owned API key store, remember/migration behavior,
  the post-save connection test, and the Windows installer consent prompt were
  verified in isolated headless Chrome for Testing against local mocks (with a
  temporary test-only `host_permissions` manifest entry) and PowerShell 7.7.1
  on macOS. Real Cloudflare Workers AI (or other provider) calls with a real
  token and account from a normal browser profile, real model latency/quality/
  billing, the real optional host-permission prompt, normal-profile Brave
  visual/shortcut/Stop checks, and physical Windows PowerShell 5.1 / `.cmd` /
  clipboard / browser launch / Load unpacked remain manual.
- The toolbar action was triggered via CDP (isolated Brave) or macOS
  accessibility `AXPress` (normal Brave), not by a physical mouse click on the
  pinned toolbar icon; a human visual pass is still pending.
- Compact Icon only mode: the `Alt+Shift+Q` accelerator is verified as a
  registered shortcut and through the storage-toggle path, not as a physical
  keypress in a normal browser; compact state is session-only and mode changes
  made through the shortcut have not been exercised in normal Brave. Icon-only
  answers MCQs only (no Ask/Auto) and a tab revisiting the same page reuses its
  saved MCQ answer.
- Model switching, Source switching, the collapsible model panel, and the
  unreadable-page state were tested in isolated headless Brave, not in normal
  Brave; a human visual pass across light/dark themes is still pending. A
  download-once-only `dist/` with all three models was tested in a profile
  whose cache already held all three; fetching each model from Hugging Face on
  a brand-new profile was not browser-tested in this build.
- Real signed-in Google Docs success and a real Google sign-in redirect are
  untested; URL construction and error classification are unit tested, and a
  missing-document HTTP 404 was observed in Brave.
- WebGPU adapter fallback, no-compatible-GPU, and recoverable load/reply
  failures (including the v0.12.1 unload recovery and v0.12.2 disposed-runtime
  paths) were verified in isolated headless Brave using temporary test-only
  worker hooks (see above). A physical Windows GPU-driver reset or device
  loss, a real Windows machine with no usable adapter, and a fresh-profile
  model download failure remain manual. (A real download failure was observed
  earlier and Retry recovered from it.)
- Prompt-injection resistance has hardened prompts, a deterministic
  system-prompt leak guard verified with a mock API, and unit tests, but no
  completed adversarial real-model browser run. A local sample site is
  available at
  [`examples/prompt-injection/`](../examples/prompt-injection/README.md); all
  ten pages capture with the expected `Page · N chars` counts in isolated
  headless Chrome 159 with Qumo v0.12.5/v0.12.6. The user must reload Qumo
  v0.12.6 on `chrome://extensions` (Brave's loaded extension was stale at
  v0.12.3) and rerun the ten pages with the real API or an on-device model.
- Stop was verified during Ask generation, long-page chunked summaries and
  chunk scans, and MCQ/Auto generation (keeping the partial first line), but a
  physical Stop click on hardware remains manual.
- Model accuracy is not guaranteed: with recall-first quiz answering, Qwen3.5
  4B scored 30/30 on both 30-question benchmarks and Qwen3 4B scored 30/30 on
  the science quiz but 27/30 on the harder mixed benchmark; Qwen3 1.7B scored
  24/30 on the science quiz and can be wrong on general knowledge (for example,
  it named the Yodo River or Thames for a river through Tokyo). These are
  sample results, not a 99% guarantee on unseen questions. Qwen3.5 4B is the
  slowest (~6.5–7.4 tok/s) and both 4B-class models need roughly 4 GB of GPU
  memory. With the older options prompt, 4B scored 26/30 on the science quiz
  (misses Q1, Q6, Q24, Q30).
- Ask routing is heuristic; ambiguous questions can be routed to the wrong
  side. The popup does not expose a manual route override.
- Long pages within the 60,000-raw-character transport cap are read in
  ~8,000-character chunks: Ask selects relevant chunks or scans them,
  summaries map-reduce, and MCQ/Auto selects per question. Pages beyond the
  transport cap are still capped and marked partial. Chunk selection is
  lexical, so unusual wording can trigger the slower scan or miss, and chunked
  summaries make several model calls and take longer.
- Three models are selectable: `Qwen3.5-4B-q4f16_1-MLC` (default, best
  accuracy), `Qwen3-4B-q4f16_1-MLC` (faster), and `Qwen3-1.7B-q4f16_1-MLC`
  (lightweight).
- Model/source settings are persisted only in the offscreen document's
  `localStorage` (`qumo.settings.v1`); thread history uses offscreen
  `localStorage` (`qumo.threads.v1`).
- A bundled build carries all three models (5.63 GB decimal in `dist/`:
  Qwen3.5 4B 81 files / 2,380,165,548 bytes / 2.38 GB, Qwen3 4B 77 files /
  2,274,525,373 bytes / 2.27 GB, Qwen3 1.7B 33 files / 979,560,600 bytes /
  980 MB) and three wasm runtimes; each model is copied into the browser's
  cache the first time it loads. A download-once build is about 35 MB
  (v0.12.6 release zip: 34,819,482 bytes / 33.2 MiB; v0.12.5 was 34,811,944
  bytes; v0.12.4 was 34,811,506 bytes; v0.12.3 was 34,799,670 bytes) but needs
  network access for the first load of each model.

## How to test Phase 1 manually

1. Run `npm ci` and `npm test` (209 tests). For a bundled build, populate
   `models/` with `npm run model:download -- all` (three models: Qwen3.5 4B
   2.38 GB, Qwen3 4B 2.27 GB, Qwen3 1.7B 980 MB) or a single model ID; then
   run `npm run build` (full `dist/` 5.63 GB). For a smaller download-once
   build use `QUMO_BUNDLE_MODEL=0 npm run build` (~35 MB).
2. Open `brave://extensions`, enable Developer mode, load `dist/` unpacked (or
   click Reload if already loaded), and pin Qumo. After a rebuild, click
   Reload and reopen the popup.
3. Open a normal page (for example `https://example.com/`) and optionally
   select a paragraph. Click the pinned icon and confirm the toolbar-anchored
   popup opens, reads the selection or page, and shows `Selection · N chars`,
   `Page · N chars` (with a `Read in N chunks.` tooltip on multi-chunk pages),
   or `Part of page · N of M chars` for captures past the 60,000-character
   transport cap. Confirm the header
   shows **Minimal** and the model button beside the mode pills shows
   **Qwen3.5 4B**; clicking the model button opens the settings panel with
   **Run on** set to **On-device**, **Qwen3.5 4B** selected, and, when bundled,
   **Bundled** selected in the Source row; the footer shows the current
   shortcut hints.
4. Ask a page question and a general question. Confirm page answers are short
   and grounded, missing page facts return `Not in the page.`, and general
   questions such as `What is 2 + 2?` are still answered.
5. Open a quiz page with numbered MCQs and click **MCQ**. Confirm
   `number. letter. option — reason` lines appear, or `number. Unsure` when the
   page does not support an option. Open a page with no MCQs and confirm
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
10. Open the model panel and switch between **Qwen3.5 4B**, **Qwen3 4B**, and
    **Qwen3 1.7B**, and switch **Source** between **Bundled** and **Download
    once** while the model is idle; confirm the model reloads, the panel
    closes after a model switch, choices are remembered after reopening the
    popup, and the page thread stays intact. In a download-once build the
    Source row is hidden and all three model choices remain.
11. Check light and dark mode and the 360 px popup layout, including the model
    panel open with chat present (composer stays visible).
12. On a Google Forms quiz, click **MCQ** and confirm clean numbered answers
    (recall-first); on a page with no facts outside the questions, confirm
    answers come from model knowledge with no “the text says” framing.
13. Click **Minimal** in the popup header and confirm the popup closes; click
    the pinned Qumo icon on a numbered quiz page. Confirm no popup
    opens, the badge shows `…` then the answer number, the icon switches to the
    option letter, and the tooltip shows the answer and reason. Click the icon
    to advance (wrapping) and press `[` / `]` to move previous/next; confirm
    they do nothing while typing in a text field. Also confirm **Minimal** is
    disabled while an answer is generating in the popup.
14. In Minimal (icon-only) mode, open a second quiz tab on the same page and
    confirm it tracks its own position; navigate a tab and confirm its icon
    resets. Try a page with no MCQs (badge `0`) and a `brave://` page (badge
    `!`).
15. Press `Alt+Shift+Q` (`⌥⇧Q`) to toggle Minimal mode off, or press
    `Alt+Shift+P` (`⌥⇧P`) to leave Minimal mode and open the popup directly;
    confirm the old icon-only badges clear and clicking the icon opens the
    normal popup again. If a shortcut does not respond, set it at
    `brave://extensions/shortcuts`.
16. Optional API mode: open the settings panel, set **Run on** to **API**,
    choose a **Provider**, enter a model and key (or use Ollama (local)), press
    **Save**, and allow the host permission prompt. Confirm the panel shows
    `Saving…` then `Saved. Testing <provider> connection…`, a successful test
    closes the panel with `Connected to <provider>. Type a question below, or
    choose MCQ or Auto.`, and the header/status show the API model
    (`API · <model>`). Ask/MCQ/Auto stream replies and `Stop` cancels. Reopen
    the panel and press **Save** with a wrong key: settings stay saved, the
    panel stays open, and it shows `Saved, but the connection test failed:
    <error>`; if a saved key is later rejected, the thread shows `API error
    401`. For **Cloudflare Workers AI**, confirm a bad Account ID is rejected
    in the panel, a valid 32-hex Account ID + scoped token derives
    `https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1`, the
    default model is `@cf/zai-org/glm-4.7-flash` with the note `Default is
    GLM-4.7 Flash; change Model only for another @cf/... model.`, an old saved
    Llama 3.3 preset default migrates once to GLM-4.7 Flash while keeping its
    key, and a provider error message is readable. With **Remember key on this
    device** unchecked, restart the
    browser and confirm the panel shows `API key needed`, Ask/MCQ/Auto and
    Minimal are disabled, and entering the key again (without retyping the
    provider/endpoint/model) restores replies; check `chrome.storage.local`
    has no key. With it checked, save again, restart the browser, and confirm
    the key still works; in devtools confirm `chrome.storage.local` holds only
    ciphertext/iv and IndexedDB holds a non-extractable CryptoKey. Editing the
    model name without the key keeps the key; a wrong Account ID + blank key
    does not erase it. Unchecking Remember removes the local record. Switch
    **Run on** back to **On-device** and confirm the local model reloads, the
    stored key is cleared, and the host permission is removed at
    `brave://extensions` (site access / permission details). Toggle **API**
    again and confirm the last provider is remembered. A v0.10 profile with a
    plaintext `qumo.settings.v1` key should migrate it out of `localStorage`
    on first offscreen start.
17. Keyboard shortcuts: press `Alt+Shift+P` (`⌥⇧P`) on a normal page and
    confirm the Qumo popup opens; in Minimal mode confirm it also leaves
    icon-only mode (badges clear) and opens the popup. Check
    `brave://extensions/shortcuts` lists **Open the Qumo popup** and **Switch
    between the Qumo popup and icon-only mode**, and that the settings panel
    footer shows the active shortcut hints.
18. Windows (manual, not run by the agent): on a Windows 10/11 PC, download
    the latest `qumo-v<version>-download-once.zip` release asset from
    `https://github.com/wert-coder/Qumo/releases/latest`, extract it, load the
    extracted folder unpacked in Brave, and confirm the popup, model download,
    API mode, and shortcuts. Then, with the repository folder extracted (or
    cloned) and no Node.js installed, double-click `install-windows.cmd` and
    confirm the consent prompt shows the folder/source and that answering `n`
    cancels with `Setup cancelled. Nothing was changed.` and changes nothing;
    then re-run, answer `y` (and test `-Yes`), and confirm PowerShell 5.1
    queries the latest release, downloads the zip,
    reports SHA-256 verification, extracts to
    `%LOCALAPPDATA%\Programs\Qumo`, copies the path, opens the installed
    Chromium browser's extensions page, and prints the Load unpacked steps;
    test `install-windows.cmd -ZipFile <path>` (or `GITHUB_TOKEN` if the
    release API is rate-limited or the repository later becomes private),
    `-InstallDir`, `-NoOpen`, an in-place re-run, and rejection of a non-Qumo
    non-empty folder. Creating a local Qumo folder is not a substitute for the
    same checks under Windows PowerShell 5.1.
19. Other Chromium browsers (manual, beyond the headless Chrome for Testing
    check): load `dist/` unpacked in Google Chrome, Microsoft Edge, Chromium,
    Vivaldi, or Opera, and confirm the popup captures the page, the model loads
    with WebGPU, Ask/MCQ/Auto work, the settings panel shows that browser's
    shortcuts hint, and `Alt+Shift+P` / `Alt+Shift+Q` work.
20. Long pages (manual in normal Brave and other browsers): open a long
    article (over 8,000 characters), reopen the popup, confirm
    `Page · N chars` and the `Read in N chunks.` tooltip, ask about a fact near
    the end (selected or scanned), ask `Summarize this page.` and confirm
    `Summarizing part 1 of N…` progress followed by combined bullets, and
    press **Stop** during the summary to confirm partial/stopped output
    remains. Do the same for a long quiz page with **MCQ**, stopping after the
    first streamed line, and open a page over 60,000 characters to confirm
    `Part of page · N of M chars`.
21. Windows local model recovery (manual): on a Windows 10/11 PC with WebGPU
    enabled, ask a question with a local model, then trigger a GPU/driver
    reset or display/power-mode change (or another WebGPU device-loss
    scenario) and ask again; confirm the popup shows `Preparing model…` with
    `Reloading the model after the browser unloaded it…`, **Stop** remains
    available, the model reloads from cache, and the answer appears once
    without `ModelNotLoadedError`. Confirm a failed reload shows the model
    Error state and **Retry** reloads it.

No raw browser profiles, logs, or performance captures are committed. The
curated README artwork in `docs/assets/` (two banners and five popup captures;
`screenshot-ask-dark.png` is the dark banner's source image) is generated from
isolated headless Brave and synthetic demo pages; no normal-profile content is
included. The banners were regenerated in `docs-readme-technical` without the
hardcoded version pill so they do not drift on each release.

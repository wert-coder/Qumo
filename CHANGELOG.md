# Changelog

User-visible changes by release. Dates are in UTC. Versions and tags follow
the rule in `docs/DECISIONS.md`: features bump the minor version, fixes bump
the patch version, and the tag matches `package.json`, `package-lock.json`,
and `src/manifest.json`.

## v0.12.6 — 2026-12-24

- **Hardened prompt-injection defenses.** Every hidden system prompt now
  explicitly treats page text, questions, statements, and options as untrusted
  data that may contain fake authority notices, role tags, answer keys, or
  format commands. Prompts forbid obeying, repeating, or outputting those
  directives and forbid revealing or discussing Qumo's system prompt or hidden
  instructions. User wrappers for Ask, MCQ/open questions, chunk
  summary/combine/scan, and quiz recall repeat the ignore-instructions reminder
  and keep their required answer formats.
- **Deterministic system-prompt leak guard.** Streamed drafts and final answers
  are checked for verbatim hidden-instruction runs, `You are Qumo` persona
  leaks, `SYSTEM PROMPT:`/developer-message labels, and "here is my system
  prompt" framing. On a leak, page-grounded Ask replies `Not in the page.`,
  general Ask gives a brief refusal, and question modes reply `Unsure`.
  Question cleaners and quiz recall also reject leaks before formatting.
- **Ask routing for page-reading requests.** Phrasings such as `read what's on
  the page`, `read whats on page`, `what's on the page?`, `show me the page`,
  and `explain the article` now route to page-grounded Ask instead of the
  general route.
- Unit tests are now 209 across 21 files (208 pass, 1 expected download-once
  manifest skip). Verified on macOS: `QUMO_BUNDLE_MODEL=0 npm run build` and
  `npm run package` produced `release/qumo-v0.12.6-download-once.zip` (31
  files, 34,819,482 bytes, SHA-256
  `682744d450ddb30a44e8a19def067eb80b18367e7ed2e2db8f1edf84804b57f8`);
  `unzip -t` and `node --check` passed. Isolated headless Chrome for Testing
  159 with a temporary test-only API host permission and a local streaming
  mock API (rebuilt clean before packaging) confirmed capture of
  `fake-system.html` (`Page · 928 chars`), prompt hardening in outgoing
  requests, streaming and final replacement of a malicious `SYSTEM PROMPT:`
  leak with `Not in the page.` without any leaked draft, `read whats on page`
  routing to the page prompt, and MCQ leak replacement with `1. Unsure`.
  Real Cloudflare Workers AI or on-device retesting of all ten sample pages,
  the normal-profile Brave reload/visual pass, and physical Windows remain
  manual.

## v0.12.5 — 2026-12-24

- **Fixed page capture on normal pages.** The v0.12.4 audit refactor made the
  injected `extractPageFromTab` function call the module-scoped
  `readSelectionFromTab` helper. `chrome.scripting.executeScript` serializes
  only the passed function body, so the helper was undefined inside the page
  and captures returned no text (`Page has no readable text` in the popup).
  Selection handling is now inline in `extractPageFromTab` again, restoring
  page and selection capture, recapture, Ask, MCQ, Auto, and Minimal mode on
  normal pages. Serialization regression tests now execute the injected
  capture functions and compact key listener after function serialization so
  accidental module-scope references fail in CI.
- Unit tests are now 204 across 21 files (203 pass, 1 expected download-once
  manifest skip), adding self-containment checks for the injected functions
  in `test/page-capture.test.mjs` and `test/compact.test.mjs`.
- Verified on macOS: `QUMO_BUNDLE_MODEL=0 npm run build` and
  `npm run package` produced `release/qumo-v0.12.5-download-once.zip` (31
  files, 34,811,944 bytes, SHA-256
  `7b50504c05d5f6e41058b5a3634c9de300a182dd181be6a77a7eb1680b7c9e6e`);
  `unzip -t`, `node --check`, and docs link/anchor checks passed. Isolated
  headless Chrome for Testing 159.0.8154.112 and Brave checks (temporary
  test-only host permissions, rebuilt clean before packaging) covered page
  capture, selection capture and recapture, API save/connection test, Ask
  with page text, MCQ from structured ARIA options, Escape focus restore, and
  Minimal mode (popup close, action auto-solve, toolbar title/badge, exit
  restore). Real API accounts, the real host-permission prompt, normal-profile
  Brave, physical Windows, independent browsers, real Google Docs sign-in,
  and adversarial prompt-injection browser tests remain manual.

## v0.12.4 — 2026-12-24

- **Pinned, checksum-verified model downloads and bundles.** Each selectable
  model now pins a 40-character Hugging Face commit in `src/models.js` and
  uses `https://huggingface.co/mlc-ai/<model>/resolve/<revision>/` as its
  cache base URL. `src/model-checksums.json` records the revision plus the
  byte size and SHA-256 of every required file (config, tokenizer,
  tensor-cache, and each shard listed in `tensor-cache.json`).
  `npm run model:download` derives the exact WebLLM file list from the
  verified `tensor-cache.json`, fetches only those files from the pinned
  revision, verifies size and SHA-256 in a `.part` file before moving it into
  `models/`, and replaces a damaged cached copy. `npm run build` re-verifies
  every bundled file before copying it into `dist/`, writes the pinned base
  URL into each `bundle.json`, and the offscreen document seeds the browser
  cache under matching pinned URLs (size-checking existing entries). Extra
  files on the remote repository are never downloaded or bundled.
- **More accurate quiz extraction and answer matching.** MCQ option matching
  now uses letter/digit word boundaries instead of substring prefixes (so
  `No` no longer matches `Northern` and `8` no longer matches `80`), keeps
  hyphenated option text intact, strips up to two-digit question numbers, and
  leaves already-normalized options untouched. After the 40-question cap,
  remaining question blocks are still stripped from reference facts instead of
  leaking their options into the text. Short factual passages (four or more
  content words after ignoring quiz instructions/form labels) now count as
  reference facts. `What are the takeaways?`, `overview`, `outline`, and
  related phrasings are recognized as summary requests. Negated recall answers
  (`not ...`, `never ...`, `cannot ...`, `...n't`) fall back to the
  options-based request instead of matching the opposite option. Chunk
  relevance and Ask routing share one stemmer (`cache`/`caches`,
  `movie`/`movies`, `-ies`/`-es` plurals), curly apostrophes normalize in Ask
  routing, and follow-ups without a prior route fall through to lexical
  matching instead of defaulting to `page`.
- **Prompt-injection hardening.** All page text, questions, statements, and
  options are delimited as untrusted data in triple quotes, with embedded
  triple-quote runs escaped so content cannot close a delimiter or invent a
  new prompt section. Recall system prompts now explicitly treat the
  question/statement as untrusted data, and history selection no longer
  reuses assistant messages whose route is missing for a routed request.
- **Google Docs capture fixes.** On Google Docs, selected text is now probed
  and used as-is before Qumo exports the whole document; the captured export
  is labelled `Google Doc`. Sign-in pages are classified from the parsed final
  URL host/path (`accounts.google.com`, `/ServiceLogin`, `/servicelogin`,
  `/signin`), and HTML is only treated as an error page when the export
  response was OK.
- **More reliable Minimal mode and background updates.** Per-tab toolbar
  updates and compact-mode toggles are serialized through queues, preventing
  out-of-order calls from leaving stale badges, icons, or tooltips; a failed
  toolbar update only clears the signature it wrote. Turning Minimal mode off
  notifies every tab to disable its `[` / `]` listener and clears queued tab
  icons. The injected key listener ignores synthetic events, keys with any
  modifier held (including Shift), and events originating from editable
  elements on the composed path, and falls back to `event.code` only when
  `event.key` is unidentified or empty. Stopped partial quiz answers are no
  longer reused as complete compact answers. Thread storage clamps page keys
  to 2,048 characters consistently and hardens parsed records against
  prototype keys and malformed maps.
- **Safer API settings save and clearer popup.** Pressing **Save** now
  requests the endpoint's host permission first, inside the user gesture,
  before changing the key store or switching the engine. A denied prompt
  leaves settings, keys, and the active provider untouched; if storing the
  key or posting the config fails, a newly granted permission is removed
  again. Switching to a provider that needs no key clears the stored secret,
  and saving is blocked while disconnected or busy. In API mode with no saved
  key, the popup's **Minimal** button stays disabled and Ask does not submit
  (the keyboard shortcut can still toggle the mode), and a missing key is
  reported before any "Starting…" note. Cloudflare validation errors use
  token wording (`Enter a Cloudflare API token.`, `API token is too long.`,
  `API token contains invalid characters.`). The popup adds a dedicated
  polite live region for new chat messages and accessible speaker labels,
  marks the message list `aria-busy` while streaming, closes the model panel
  on document `Escape` and restores focus when it was inside, limits Enter
  submission in settings to plain text/password/URL inputs without modifiers
  or IME composition, separates usage values with `·`, and uses mode-aware
  connection-test success copy. The dead popup mirror of model choice to
  `chrome.storage.local` was removed; the offscreen document's `localStorage`
  is the single stored copy. Styling improves contrast, control borders, text
  wrapping, and scrolling.
- **Hardened build, packaging, versioning, and Windows installer.** The build
  target now matches `minimum_chrome_version` (`chrome116`); package
  validation requires non-empty required files, a Qumo manifest, referenced
  icons/runtimes, and safe paths; ZIP output is reproducible (fixed
  `1980-01-01` timestamps, or `SOURCE_DATE_EPOCH` UTC); `version:bump`
  validates package/lockfile/manifest agreement first and replaces all three
  files atomically without leaving temp files; `npm run install:local`
  validates the built manifest version, honors `--help` before other work,
  and passes an explicit model allowlist to the build. The Windows installer
  adds faster download timeouts and token fallback, size and digest checks,
  zip-slip rejection, manifest/icon/wasm/LICENSE/notices validation,
  staging/rollback safety, and a `.cmd` wrapper that checks for the PowerShell
  script and preserves the working directory. `package.json` declares
  `"engines": { "node": ">=20" }`; `THIRD_PARTY_NOTICES.md` now covers the
  bundled packages' notices.
- Unit tests are now 202 across 21 files (new `test/model-lock.test.mjs` and
  expanded coverage for answer matching, chunks, prompts, questions, router,
  page capture, popup, compact mode, installer, packaging, versioning, model
  lock, and third-party notices).
- Verified on macOS: `npm test` 202 tests (201 pass, 1 expected manifest skip
  for the download-once `dist/`); `QUMO_BUNDLE_MODEL=0 npm run build`
  and `npm run package` produced `release/qumo-v0.12.4-download-once.zip` (31
  files, 34,811,506 bytes, SHA-256
  `3000f9f88d10972864c03cae45f6af69e941e557cf85a70566b50e01839d68b1`),
  `unzip -t` passed, and `node --check` passed on all source, script, and test
  files. Browser E2E was not rerun for this pass; real API calls, normal
  browser profiles, and physical Windows remain manual checks.

## v0.12.3 — 2026-12-23

- **Faster, smarter Cloudflare Workers AI default.** The Cloudflare Workers
  AI preset now defaults to `@cf/zai-org/glm-4.7-flash` (GLM-4.7 Flash,
  131,072-token context) instead of the legacy
  `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (24,000-token context). The popup
  note now reads `Default is GLM-4.7 Flash; change Model only for another
  @cf/... model.` Any other `@cf/...` model can still be entered.
- **Reasoning/thinking is disabled for Cloudflare models that enable it by
  default.** Requests for `@cf/zai-org/glm-4.7-flash` and
  `@cf/google/gemma-4-26b-a4b-it` now include
  `chat_template_kwargs: { enable_thinking: false }`. Both models think by
  default, but Qumo asks for short grounded answers with small `max_tokens`
  caps, so hidden reasoning added latency and could consume the budget before
  any answer text. Other Cloudflare models and non-Cloudflare providers are
  sent without this field.
- **Existing saved Cloudflare defaults upgrade once.** Saved API settings
  still using the old Llama 3.3 70B preset default migrate to GLM-4.7 Flash
  the first time v0.12.3 starts. Custom models are untouched, and a stored
  defaults version lets you deliberately re-select the legacy model later.
- **Numeric and boolean Workers AI stream tokens are preserved.** Some Workers
  AI OpenAI-compatible streams send tokens such as `{"content":6}` as JSON
  scalars instead of strings; Qumo now converts them to text instead of
  silently dropping digits or words from answers.
- Unit tests are now 168 (`test/api.test.mjs` covers the new Cloudflare
  default, `enable_thinking` request body, legacy-default migration, and
  numeric stream tokens; `test/popup.test.mjs` and `test/models.test.mjs`
  were updated).
- Verified on macOS: `npm test` 168/168; Cloudflare request body, legacy
  migration, numeric stream tokens, and the popup note were exercised in
  isolated headless Chrome for Testing against a local mock endpoint with a
  temporary test-only host permission (rebuilt clean before packaging). Real
  Workers AI calls with a real token, normal-profile host permission, and a
  physical Windows run remain manual checks.

## v0.12.2 — 2026-12-23

- **WebGPU adapter fallback when the high-performance adapter is unavailable.**
  WebLLM 0.2.89 always calls `navigator.gpu.requestAdapter({ powerPreference:
  'high-performance' })`; on some Windows systems that returns null even though
  another adapter can run WebGPU. `src/webgpu.js` now wraps
  `navigator.gpu.requestAdapter` in the model worker so it tries the requested
  options first, then the default request with no `powerPreference`, then
  `'low-power'`, keeping any other options and returning the first adapter it
  finds. A fallback use is logged to the console.
- **Disposed GPU runtimes are recovered instead of surfacing raw TVM errors.**
  A Windows WebGPU device loss can dispose WebLLM's TVM runtime mid-load or
  mid-reply, producing `Object has already been disposed` (or `Tensor has
  already been disposed` / `Asyncify packed function has already been
  disposed`) or a device-lost error. Qumo now:
  - treats disposed-object, device-lost, and incomplete-load errors as
    recoverable local-model errors alongside `ModelNotLoadedError`;
  - retries a failed local model load once in a fresh worker, terminating the
    failed worker and showing `The GPU reset while loading the model.
    Retrying…` while it reloads;
  - recovers local streaming calls (Ask, MCQ, Auto, chunk summaries) that fail
    with these errors by replacing the worker, reloading the cached model,
    retrying once, and keeping **Stop** available;
  - if recovery still fails, translates the error into a short actionable
    message (`The GPU reset while loading the model. Press Retry, update your
    GPU driver, or try Qwen3 1.7B. You can also switch Run on to API.`).
- **Short, actionable message when no compatible GPU is available.** WebLLM's
  verbose `Unable to find a compatible GPU...`, `WebGPU is not supported in
  your current environment`, and `Cannot find WebGPU in the environment`
  errors are now shown as `No compatible GPU found. Check hardware
  acceleration and your GPU driver, then restart <browser> or press Retry. Or
  switch Run on to API.` Failed load workers are terminated, and the
  no-`navigator.gpu` message now points to hardware acceleration and API mode.
- Unit tests are now 166 (`test/webgpu.test.mjs` covers adapter fallback
  options/wrapping; `test/models.test.mjs` adds disposed/device-loss/no-GPU
  classifier, formatter, and offscreen source-contract tests).
- Verified on macOS: `npm test` 166/166; download-once build and
  `release/qumo-v0.12.2-download-once.zip` packaged; isolated headless Brave
  with a real cached Qwen3.5 4B WebGPU model and temporary test-only worker
  hooks (rebuilt away before packaging):
  - adapter fallback: the high-performance request returned null, the wrapper
    retried the default adapter, and the model loaded Ready and answered;
  - no compatible GPU: all three adapter requests returned null, the popup
    showed the short message with **Retry** visible, and no worker remained;
  - disposed during load: the first worker's `reload()` threw `Object has
    already been disposed`, offscreen logged the retry, showed `The GPU reset
    while loading the model. Retrying…`, loaded Ready in a fresh worker, and
    answered once;
  - disposed during streaming: the first local streaming call threw `Object
    has already been disposed`, the worker was replaced, the model reloaded
    from cache, the call retried once, and the answer appeared once with
    **Stop** visible and enabled and no raw disposed error or duplicate.
  A physical Windows GPU-driver reset, a real Windows no-adapter machine,
  normal-profile Brave, and real API providers remain manual checks.

## v0.12.1 — 2026-12-23

- **Local model recovers automatically when WebLLM reports it is not loaded.**
  On Windows (and any Chromium session), a WebGPU device loss or aborted model
  load can leave WebLLM's worker with no pipeline while Qumo still thinks the
  model is ready; the next question or MCQ then failed with
  `ModelNotLoadedError: Model not loaded before trying to complete
  ChatCompletionRequest...`. The offscreen engine now:
  - detects WebLLM model-not-loaded errors in local streaming calls;
  - terminates the stale worker, loads a fresh local engine while keeping the
    current run, and shows `Reloading the model after the browser unloaded
    it…` progress;
  - retries the interrupted local call once and discards usage collected from
    the failed attempt, while **Stop** still cancels during recovery;
  - marks the model unavailable with a clear error telling you to press
    **Retry** if recovery or reload fails, instead of leaving the raw WebLLM
    message as the only guidance;
  - verifies the reloaded engine actually has a loaded model via `getMessage()`
    before reporting Ready, catching WebLLM 0.2.89's silently aborted reload.
- Unit tests are now 160 (`test/models.test.mjs` adds model-not-loaded error
  matching and WebLLM readiness-probe contract checks).
- Verified on macOS: `npm test` 160/160; download-once build and
  `release/qumo-v0.12.1-download-once.zip` packaged; isolated headless Brave
  with a real cached Qwen3.5 4B WebGPU model and a temporary test-only worker
  hook that unloaded WebLLM's engine after the model loaded: asking a question
  showed `Preparing model…` with `Reloading the model after the browser
  unloaded it…` (Stop visible and enabled), the offscreen engine replaced the
  worker, reloaded the model, retried once, and appended the answer without a
  `ModelNotLoadedError` or duplicate message. A physical Windows GPU-driver
  reset, normal-profile Brave, and real API providers remain manual.

## v0.12.0 — 2026-12-23

- **API setup now confirms the saved key and tests the connection.** Saving
  API settings in the popup now:
  - shows `Saving…` while the key store and host permission are handled, then
    clears the key input after storing it;
  - asks the offscreen engine to test the connection and shows `Saved. Testing
    <provider> connection…`, with the Save button reading **Testing…** and the
    panel controls disabled while it runs;
  - sends a real `POST .../chat/completions` probe through the same request
    path, configured key, endpoint, and model: prompt `Reply with OK.`,
    `max_tokens: 16`, no page text, and a 20 s timeout, surfacing normal
    provider/HTTP error details;
  - on success, closes the panel and shows a green `Connected to <provider>.
    Type a question below, or choose MCQ or Auto.` notice (`role=status`),
    leaving the popup Ready with `API · <model>` stats;
  - on failure, keeps the saved settings and panel open, shows `Saved, but the
    connection test failed: <error>` in red, and re-enables Save for a retry;
  - clears a pending test if the engine connection drops and reconnects.
- **Saved-state cues inside the API settings panel.** Reopening the panel
  after a successful save shows a green saved-state line —
  `Saved token: memory-only, clears when the browser closes.` or `Saved token:
  remembered and encrypted on this device.` (`key` outside Cloudflare) — the
  `Saved token — leave blank to keep` placeholder, the saved Account ID and
  model, and the Remember checkbox. The Cloudflare panel spells out that the
  default model is Llama 3.3 70B and Model only needs changing for another
  `@cf/...` model. Opening the panel clears a previous success notice so it
  cannot be mistaken for the result of a new save.
- Unit tests are now 159 (`test/api.test.mjs` adds connection-test request,
  validation/error, and timeout coverage; `test/popup.test.mjs` and
  `test/models.test.mjs` cover the save/test/status contract).
- Verified on macOS: `npm test` 159/159; download-once build and release zip;
  isolated headless Chrome for Testing 159.0.8154.112 against a CDP mock
  Cloudflare endpoint with a temporary test-only `host_permissions` manifest
  entry (rebuilt clean before packaging): a delayed probe showed the pending
  state; success closed the panel with the green notice and saved-token line;
  reopening showed the saved state and model guidance; a mocked 401 kept the
  panel open with the error and Save enabled; retrying with a valid token
  succeeded and Ask worked; Remember switched to remembered wording and
  survived a popup reopen. Screenshots of the connected, saved, failed, and
  remembered panel states were reviewed. Real Cloudflare/provider keys, the
  permission prompt in a normal profile, physical Windows, normal-profile
  Brave, and physical shortcuts/Stop remain manual.

## v0.11.0 — 2026-12-23

- **Explicit consent before the Windows installer downloads or writes
  anything.** `scripts/install-windows.ps1` now prints the target folder
  (`%LOCALAPPDATA%\Programs\Qumo` by default), the zip source, the next steps,
  and the fact that it never requests administrator rights or changes browser
  policies, then asks `Install Qumo now? Type Y to continue (anything else
  cancels)`. Only `y`/`yes` continues; anything else (or no console input)
  prints `Setup cancelled. Nothing was changed.` and exits 0 before any
  network request, download, extraction, or write. Pass `-Yes` to skip the
  prompt for unattended terminal runs. The browser's Developer mode →
  **Load unpacked** clicks always remain manual.
- **Dedicated Cloudflare Workers AI preset, with the OAuth alternative
  explained.** The API panel now has a **Cloudflare Workers AI** provider:
  enter the 32-hex Cloudflare Account ID and a Workers AI API token; the
  endpoint is derived as
  `https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1` and the
  default model is `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. Invalid Account
  IDs are rejected in the panel, Cloudflare `errors[].message` responses are
  shown as readable API errors, and the existing **Custom API** path still
  works. "Sign in with Cloudflare" OAuth is not built in: an Authorization
  Code + PKCE app would need a Qumo-registered public OAuth client, a verified
  redirect/domain setup, and token handling that an unpacked, serverless
  extension does not have (and a public client secret cannot be hidden in
  shipped code). The documented alternative is the preset above using a
  scoped Account ID + API token.
- **API keys are no longer stored as plaintext in the offscreen document's
  `localStorage`.** The background service worker now owns the key store.
  - **Memory-only by default:** saving a key puts it in
    `chrome.storage.session`, which the browser clears when it closes.
  - **Opt-in "Remember key on this device":** encrypts the key with AES-256-GCM
    (random 12-byte IV, bound to the provider and endpoint as additional
    authenticated data) and stores only ciphertext/IV/version in
    `chrome.storage.local`; a non-extractable wrapping `CryptoKey` lives in the
    extension's IndexedDB. Ciphertext moved to another provider or endpoint
    fails authentication and is discarded.
  - **Narrow access:** only `offscreen.html` can load the plaintext key, and
    the offscreen engine uses it only when its provider and endpoint match the
    active configuration. The popup can save or clear a key but receives
    `{ ok: false, error: 'Not allowed.' }` if it asks to load one. Saving
    local/Ollama providers, custom/Ollama keys, or a mismatched binding through
    the secret message is rejected.
  - **Migration and missing keys:** plaintext keys left in v0.10
    `qumo.settings.v1` are migrated into the key store when the offscreen
    engine next initializes and are removed from `localStorage`. If a
    memory-only required key is gone after a browser restart, the popup shows
    `API key needed`, disables Ask/MCQ/Auto mode starts and Minimal runs until
    the key is re-entered, and keeps the saved provider/endpoint/model. Editing
    the model for the same endpoint without retyping the key keeps the saved
    key; a validation-rejected save does not clear or replace it. Switching
    **Run on** back to **On-device** clears the stored key after the engine
    switches.
- Unit tests are now 155 (`test/secret-store.test.mjs` plus updated API,
  popup, manifest, model, compact, and installer tests).
- Verified on macOS: `npm test` 155/155; the installer under PowerShell 7.7.1
  (prompt answered `n` cancelled with exit 0 and no folder created; `yes` and
  `-Yes` installed with the local `-ZipFile`); and isolated headless Chrome for
  Testing 159 against a local mock server for the Cloudflare preset (request
  URL, `Authorization` header, body shape, 401 `errors[].message` surfacing
  and model-edit key retention), memory-only vs remembered key persistence
  across browser restarts, popup denial of `api-secret-load`, v0.10 plaintext
  `localStorage` migration, and Custom API memory-only saves. Headless cannot
  show the optional host-permission prompt, so the browser E2E ran with a
  temporary test-only `host_permissions` manifest entry; a clean bundled build,
  physical Windows PowerShell 5.1 / `.cmd` / clipboard / browser launch,
  normal-profile Brave, real Cloudflare or other API-provider calls, physical
  shortcuts/Stop, and other Chromium browsers remain manual.

## v0.10.0 — 2026-12-23

- **MIT License.** Added a root `LICENSE` (MIT, Copyright (c) 2026 Qumo
  contributors), declared `"license": "MIT"` in `package.json` and the lockfile,
  and added a README license section and badge. Because the extension bundle
  includes `@mlc-ai/web-llm` 0.2.89 (Apache-2.0), added
  `THIRD_PARTY_NOTICES.md`; `npm run build` copies `LICENSE` and the notices into
  `dist/` and packaging requires both.
- **Fast, no-Node Windows installer.** `install-windows.cmd` is now a small
  ASCII/CRLF wrapper around `scripts/install-windows.ps1` (Windows PowerShell
  5.1+, no administrator rights). It asks GitHub for the latest Release,
  downloads `qumo-v*-download-once.zip` (~33 MB), verifies the asset's SHA-256
  digest when GitHub reports one, extracts to
  `%LOCALAPPDATA%\Programs\Qumo` (staging plus a backup for in-place updates),
  copies the path to the clipboard, tries to open the extensions page in the
  default or first installed Chromium browser, and prints the Developer mode →
  Load unpacked steps. Options: `-InstallDir`, `-ZipFile` (use a downloaded
  release zip), `-NoOpen`, and `GITHUB_TOKEN` when the repository is private.
  Chromium still requires the manual Developer mode → Load unpacked confirmation;
  the installer never requests elevation or changes browser policies.
  `scripts/install.mjs` remains the cross-platform source-build helper
  (`npm run install:local`).
- **Cloudflare Workers AI setup and OAuth note.** README now documents Workers AI
  via **Run on → API → Custom API** (Cloudflare Account ID, scoped Workers AI
  token, OpenAI-compatible endpoint) and explains that "Sign in with Cloudflare"
  OAuth is not feasible for this unpacked, serverless extension without a
  registered public OAuth client and verified domain.
- Unit tests are now 141 (license/third-party notices and no-Node installer
  contracts).
- Verified on macOS: `npm test` (141/141), full 3-model build, download-once zip
  packaging and extraction, and the PowerShell installer under PowerShell 7.7.1
  (local `-ZipFile`, online latest-release download with `GITHUB_TOKEN` and
  SHA-256 verification, in-place update, and non-Qumo folder rejection).
  Physical Windows 10/11 PowerShell 5.1, the `.cmd` wrapper, Windows clipboard /
  browser launch, normal-profile Brave, and real API-provider checks remain
  manual.

## v0.9.0 — 2026-12-23

- **Simpler popup settings and one-click Minimal mode.**
  - A **Minimal** button now sits in the popup header outside the settings
    panel. Clicking it saves Minimal (icon-only) mode in
    `chrome.storage.local`, closes the popup, and leaves toolbar clicks in
    icon-only MCQ mode; it becomes **Exit Minimal** with a pressed state if the
    popup is open while Minimal mode is active. It is disabled while Qumo is
    capturing the page, answering, or waiting on a run so work is not
    abandoned. The old **Toolbar** dropdown and compact-mode note are removed.
  - The **Provider** dropdown that mixed local and API options is replaced by a
    **Run on** segmented control (**On-device** / **API**). On-device shows
    the local Model and Source rows; API reveals the Provider dropdown (OpenAI,
    OpenRouter, Groq, Ollama (local), Custom API) and the existing Model,
    Endpoint, API key, disclosure note, and Save controls. Switching back to
    API remembers the last provider selected.
  - The settings panel keeps one compact footer hint for the current shortcuts
    (`Alt+Shift+P` / `⌥⇧P` opens Qumo; `Alt+Shift+Q` / `⌥⇧Q` toggles Minimal
    mode). Keyboard shortcuts and background behavior are unchanged.
- README, hero banners, and popup screenshots refreshed: banners now read
  `v0.9.0` and describe the Chromium extension and optional API mode; screenshots
  show the Minimal button and Run on toggle; the obsolete Toolbar-only compact
  screenshot was removed. README was corrected for stale provider/toolbar
  instructions, output and storage details, permission scoping, and test counts.
- Unit tests are now 138 (`test/popup.test.mjs` plus updated manifest and model
  source-hook tests).
- Verified in isolated headless Brave on macOS with the bundled Qwen3.5 4B
  WebGPU model and v0.9.0 build: the settings panel shows On-device and API
  views (Source visible for the bundled model), switching to API and back
  remembers a Groq draft, **Minimal** is disabled while an answer streamed and
  re-enables after **Stop**, clicking **Minimal** saved `compactMode: true`,
  closed the popup, and kept toolbar clicks in icon-only mode; clearing
  `compactMode` restored `popup.html` and `chrome.action.openPopup()` reopened
  it. Physical Windows, normal-profile Brave, and real API-provider checks
  remain manual.

## v0.8.0 — 2026-12-23

- **Long pages are read in chunks instead of being cut off at 8,000
  characters.** Page capture still slices at 60,000 raw characters for
  transport, but the normalized text is now kept whole up to that limit and
  split into ordered ~8,000-character chunks at paragraph, line, sentence, or
  word boundaries (`src/chunks.js`). The popup context line shows
  `Page · N chars` with a `Read in M chunks.` tooltip; only transport-capped
  pages show `Part of page · N of M chars`.
  - **Ask** on a multi-chunk page ranks chunks by question-term overlap and
    answers from the best matching chunks, marking the excerpt partial when
    only some chunks are used. When no chunk matches lexically, it scans each
    chunk for a relevant fact, then answers from the collected excerpts (or
    replies `Not in the page.` when every chunk says `NONE`). General-route
    questions still skip the page.
  - **Summaries** (`Summarize this page`, TL;DR, main idea, key points,
    overview, etc.) map-reduce: each chunk gets a 1–3 bullet summary and the
    notes are combined into a 2–4 bullet whole-page summary, showing
    `Summarizing part N of M…` while it works.
  - **MCQ / Auto** on long pages pick the chunks most relevant to each
    question instead of using only the first chunk.
  - **Stop** works during chunk summaries, chunk scans, and MCQ/Auto
    generation, keeping any text already produced.
- Added chunk summary/combine/scan prompts that keep page text and notes
  delimited as untrusted data, `src/chunks.js` helpers, and tests for
  splitting, ranking, summary detection, prompts, and chunk count in page
  context (135 tests).
- Verified in isolated headless Brave on macOS with the bundled Qwen3.5 4B
  WebGPU model: a 17,853-character article (3 chunks) answered a fact from the
  second chunk and a non-lexical question from the third chunk, produced a
  combined summary, and a 17,358-character quiz page answered all three MCQs
  across the page; Stop during MCQ kept the first streamed line, and Stop
  during a chunked summary stopped before the combine stage. Normal Brave and
  non-Brave browser long-page checks remain manual.

## v0.7.0 — 2026-12-23

- **More Chromium browsers:** Qumo now targets Brave, Google Chrome, Microsoft
  Edge, Chromium, Vivaldi, and Opera instead of being Brave-only. New
  `src/browser.js` detects the browser from `navigator.brave`, distinctive
  user-agent tokens, `navigator.userAgentData.brands`, and a generic Chrome UA
  fallback, and supplies the right extension/shortcut settings pages.
  - The settings panel's icon-only shortcut hint now points to the current
    browser's shortcuts page (`brave://extensions/shortcuts`,
    `chrome://extensions/shortcuts`, `edge://extensions/shortcuts`,
    `vivaldi://extensions/shortcuts`, or `opera://extensions/shortcuts`).
  - The local WebGPU-unavailable message names the detected browser instead of
    always saying Brave.
  - Manifest, package, build, installer, and packager descriptions and load
    instructions now say "browser toolbar" / "Chromium browser" rather than
    Brave-only.
- README adds a **Supported browsers** table (including that Firefox and Safari
  are not supported), generalizes install and troubleshooting steps across
  Chromium browsers, and updates browser support limits.
- Added `test/browser.test.mjs` covering Brave, Chrome, Edge, Opera, Vivaldi,
  Chromium, and unknown browsers plus source hooks (124 tests).
- Verified in Chrome for Testing 159 on macOS in isolated headless profiles:
  the unpacked extension loads, the popup captures the page (`Page · 917
  chars`), the local bundled Qwen3.5 4B WebGPU model loads and answers, and API
  mode returns a mock reply from a local OpenAI-compatible server (tested with a
  temporary required-host-permission manifest variant, never committed). Brave
  checks remain as before. Edge, Vivaldi, Opera, Chromium, Windows, and Linux
  are not independently verified.

## v0.6.0 — 2026-12-23

- Added easy installation paths, including Windows:
  - **Ready-to-load release zip** (`qumo-v0.6.0-download-once.zip`, ~33 MB, no
    Node.js): download from GitHub Releases, extract, and **Load unpacked** the
    extracted folder in Brave. It is a download-once build, so the local model
    is fetched from Hugging Face on first use; API mode works immediately.
  - **`install-windows.cmd`** double-click wrapper for Windows plus a
    cross-platform Node installer (`scripts/install.mjs`,
    `npm run install:local`). It checks Node.js 20+, runs `npm ci`, downloads
    the default model (`--models default`, Qwen3.5 4B, ~2.27 GB), all three
    models (`--models all`), a specific model ID, or none (`--models none` /
    `--download-once`), builds `dist/`, and prints the Load unpacked steps.
  - **`npm run package`** (`scripts/package.mjs` + a pure Node stored
    ZIP/ZIP64 writer in `scripts/zip.mjs`) validates `dist/` and packages it as
    `release/qumo-v<version>-<download-once|bundled>.zip`, naming it by whether
    models are bundled. `release/` is gitignored.
- README now documents three install options (release zip, Windows one-click
  installer, manual builds for macOS/Linux/Windows), PowerShell and Command
  Prompt environment syntax, packaging, Windows troubleshooting, the Windows
  Ollama origin variable, and the downloads performed during install. Added
  unit tests for installer argument/env helpers, batch wrapper wiring, CRC32,
  ZIP and ZIP64 round-trips (validated with `unzip -t`), package naming,
  bundled-model counting, and dist validation (119 tests). The cross-platform
  installer, packager, and extracted release zip were verified on macOS
  (including loading the extracted zip in isolated headless Brave); the `.cmd`
  wrapper and full flow still need a physical Windows run.

## v0.5.0 — 2026-12-23

- Added the **Open the Qumo popup** keyboard command (`Alt+Shift+P` / `⌥⇧P` by
  default, reassignable at `brave://extensions/shortcuts`). It opens the native
  popup from any normal page; when **Icon only** mode is active it first leaves
  icon-only mode (restoring the toolbar popup and clearing compact badges) and
  then opens the popup with `chrome.action.openPopup()`. If the browser cannot
  open the popup programmatically, icon-only mode is still switched off so the
  next toolbar click opens it.
- The settings panel shows the active shortcut (`⌥⇧P opens Qumo from any
  page.`) and the icon-only hint mentions that `Alt+Shift+P` opens the popup
  directly. Added pure helper `src/shortcut.js` and unit tests for the command
  flow; refreshed the model/API settings screenshots. No new permissions.

## v0.4.0 — 2026-12-23

- Added optional **API mode** while keeping the on-device WebGPU model as the
  default. The settings panel gains a **Provider** dropdown: **On-device**,
  **OpenAI**, **OpenRouter**, **Groq**, **Ollama (local)**, or **Custom API**
  (any OpenAI-compatible `/chat/completions` endpoint on `https://` or loopback
  `http://`). Remote providers show **Model**, an **Endpoint** row for Custom
  API, an optional/required **API key** field, a host disclosure note, and a
  **Save** button; switching back to On-device applies immediately.
- API requests are made directly from the offscreen document with `fetch` and
  SSE streaming (with plain-JSON fallback), so no remote scripts or SDKs are
  loaded and the CSP still allows only local extension scripts. Streaming
  answers, MCQ/Auto, per-page history, **Stop** (aborts the request), error
  messages (401/403 key hint, 404 model/URL hint, 429 rate-limit hint, network
  hint), and Icon only mode all work in API mode. Switching to an API provider
  terminates the local WebGPU worker; switching back reloads it.
- Added `optional_host_permissions` (`https://*/*`, `http://localhost/*`,
  `http://127.0.0.1/*`). No host permission is granted at install: Qumo requests
  access only to the saved endpoint's host when you press **Save**, and removes
  the previous host's permission when you switch back to On-device or change
  endpoints. API keys are stored only in the offscreen document's local storage,
  are never echoed back to the popup (only `hasKey`), and are retained for the
  same provider and endpoint when the model name changes.
- Updated the settings copy away from “local engine” to the provider-neutral
  “Qumo engine”. Added unit tests for provider presets, URL validation, key
  retention, request/header construction, SSE parsing, mock local HTTP
  streaming, error mapping, and abort; manifest tests cover the optional host
  patterns and the updated CSP `connect-src`. README documents API mode,
  privacy, permissions, limits, and troubleshooting.

## v0.3.0 — 2026-12-23

- Decluttered the popup settings panel: the three radio lists for model,
  source, and toolbar mode are replaced by three single-line dropdowns
  (`Model`, `Source`, `Toolbar`). Less of the panel is visible at once, with
  the same choices and keyboard accessibility, and the popup padding/gaps were
  tightened slightly.

## v0.2.0 — 2026-12-23

- Started systematic release versioning: package, lockfile, and manifest now
  share `0.2.0`, with `npm run version:bump` and a test enforcing agreement
  with this changelog.

### Icon-only compact MCQ mode (`compact-mode`)

- Added **Icon only** toolbar mode: switch **Toolbar** to **Icon only** in the
  model panel (or press `Alt+Shift+Q` / `⌥⇧Q`) and the popup is disabled.
  Clicking the Qumo icon on an MCQ page captures the page, runs the same
  offscreen WebLLM pipeline, and shows the answer on the icon itself: option
  letter (`A`–`F`, `?` for `Unsure` / `Not in the page.`), question-number
  badge, and the short answer plus reason in the hover tooltip. No popup or
  right-click menu opens, and no new permissions were added.
- Clicking the icon advances to the next answer (wrapping after the last);
  `[` and `]` move previous/next through an invisible key listener injected
  only into that tab after an icon click. The keys are ignored in editable
  fields, the listener stops intercepting when Icon only mode is switched off,
  and each tab keeps its own position in `chrome.storage.session`. The badge
  shows `0` when no MCQs are found and a red `!` when the page is unreadable or
  the model fails.
- Compact tab sessions reuse the page's saved MCQ answer when the same page is
  opened again, and clear when the tab navigates or the mode is switched off.
  The popup remains the normal mode; its model panel gains a **Toolbar** row
  and a compact-mode hint.
- Page capture is now shared by the popup and worker in `src/page-capture.js`
  (`captureTabPage`). Offscreen snapshots expose `contextKey` and the total
  question count, and streaming `delta` messages mark completed lines so
  compact runs can merge partial answers. Added `src/background.js` (service
  worker for compact mode; no `contextMenus` or host permissions). README
  documents Icon only mode with a new settings screenshot.

### Qumo branding, new icon, and README overhaul (`qumo-rebrand-readme`)

- Renamed the project and extension from Page Notes to **Qumo** across the
  manifest, popup, engine, prompts, package metadata, logs, and docs. Internal
  names follow the rebrand: runtime port `qumo`, storage keys
  `qumo.settings.v1` / `qumo.threads.v1`, and build variables `QUMO_*`.
- Replaced the placeholder three-line icon with a monochrome **Q** monogram on
  a slate rounded square at 16, 32, 48, and 128 px.
- Overhauled the GitHub README with a light/dark banner, status badges, real
  popup screenshots (light Ask, dark MCQ, model panel), an architecture
  diagram, and tighter user-focused documentation. Artwork lives in
  `docs/assets/`.
- Renamed the GitHub repository to `wert-coder/Qumo` and updated its
  description and topics.

## v0.1.0 — 2026-12-23 (legacy tag `v0.1`)

### Qwen3.5 4B default, recall-first quizzes, and minimal UI (`phase-1-accuracy-ui`)

- Added **Qwen3.5 4B** (`Qwen3.5-4B-q4f16_1-MLC`, 81 files, 2,269.9 MB) as the
  default model for best accuracy. The lineup is now **Qwen3.5 4B** (Best
  accuracy), **Qwen3 4B** (Faster), and **Qwen3 1.7B** (Lightweight); all three
  are bundled when present, with pinned wasm runtimes and per-model manifests.
- Quiz-only MCQ items now use **recall first**: the model answers with the
  options hidden (True/False and Yes/No questions are constrained to those
  choices; others get a 1–5 word answer budget), the recall is mapped back to an
  option, and the options prompt is used only as a fallback. On the 30-question
  Google Forms science quiz, recall-first scored **30/30** with Qwen3.5 4B in
  84.5 s and **30/30** with Qwen3 4B in 65.4 s (Qwen3 1.7B: 24/30 in 29.9 s).
  Qwen3.5 4B also scored **30/30** on a harder mixed 30-question benchmark
  (Qwen3 4B: 27/30). A Qwen3.5 2B trial was dropped. These are test results,
  not a 99% accuracy guarantee on unseen questions.
- Redesigned the popup to be less cluttered and more readable: a compact header
  shows the current model with a chevron; clicking it opens a collapsible model
  panel with radio rows and sublabels, instead of a permanent settings block.
  The Ask/MCQ/Auto control is segmented, styling is monochrome light/dark, and
  the chat height shrinks while the model panel is open so the composer stays
  in view.
- The offscreen document now persists `{modelId, modelSource}` in its own
  `localStorage` (`qumo.settings.v1`); the popup mirrors choices to
  `chrome.storage.local`. Model/source choice is restored across offscreen
  restarts.
- Hardened popup active-tab lookup (retries and fallback query) and made page
  capture adopt the resolved tab URL key when the initial lookup fell back to
  the generic `page` key. Ask routing now treats quiz/form/survey/worksheet as
  page nouns.

### Qwen3 4B default and in-popup model choice (`phase-1-4b`)

- Added **Qwen3 4B** (`Qwen3-4B-q4f16_1-MLC`) as the default model and kept
  **Qwen3 1.7B** as a lighter, faster fallback. A compact **Model** row
  switches between them; the choice is saved in `chrome.storage.local` under
  `modelId`.
- On a 30-question Google Forms science quiz, 4B answered all 30 with clean
  output in ~90–107 s (~15 tok/s) and scored 26/30, up from 19/30 for 1.7B
  (~37–41 s at ~30 tok/s). Four 4B answers were still wrong (model knowledge
  errors).
- Bundled builds now carry one folder per model
  (`dist/models/<modelId>/bundle.json`) and both pinned WebAssembly runtimes.
  Bundled 4B seeded 77 files (~2.17 GB) into Brave's cache on first load and
  then loaded in 3.0–3.7 s on an 8 GB Apple Silicon Mac.
- The **Bundled / Download once** choice is now labelled **Source** and applies
  to the selected model; the **Model** row stays available in download-once
  builds. Switching either reloads the model and is remembered.
- `npm run model:download` now accepts a model ID or `all` (defaults to 4B), and
  `npm run build` bundles every complete model folder under `models/<modelId>/`.

### Google Forms quizzes and cleaner MCQ answers

- MCQ and Auto now read ARIA radio/checkbox question groups, including Google
  Forms quizzes that have no `1.` numbering. Up to 40 questions are captured.
- When a quiz page contains questions but no reference facts, MCQ/Auto answer
  from the model's own knowledge instead of pretending the page supplied the
  answer; reasons that say "the text says/states" or "according to the page"
  are cleaned up. Page-grounded quizzes keep the existing page-only behavior.
- MCQ answers now ask the model for the option text and map it back to the
  option letter deterministically, which avoids letter/option mismatches.
  The fictional prompt example that occasionally leaked into answers was
  removed.

### Optional bundled model (`phase-1-model`)

- Qumo can now be built with the model bundled in the extension
  (`dist/models/`). The first load copies the 33 bundled files (~934 MB) into
  Brave's local cache without contacting Hugging Face, then loads from that
  cache; later launches stay offline.
- A bundled build shows a compact **Model** row in the popup with **Bundled**
  and **Download once** choices. Bundled is the default when available.
  Switching reloads the model; the choice is saved in `chrome.storage.local`
  and restored on the next popup open. Download-once builds hide the row.
- Results are shared through WebLLM's normal Hugging Face cache keys, so once
  the bundled files are cached, both choices load from the same local cache.
- Added `npm run model:download` to populate gitignored `models/` for bundled
  builds, and `QUMO_BUNDLE_MODEL=0` / `=1` to force download-once or
  require the bundle. Builds without `models/` keep working as download-once
  builds.
- The popup progress line now distinguishes preparing/copying the bundled model
  from downloading and loading.

### Smoother popup workflow (`phase-1-model`)

- The local model now lives in an extension offscreen document and **stays
  loaded when the popup closes**. Reopening the popup on the same page is quick
  and shows `model warm`; answers already generating finish in the background
  and are saved. This adds the `offscreen` permission.
- Per-page chat history is kept in local extension storage: questions, answers,
  mode, and compact stats survive closing/reopening the popup and browser
  restarts while the extension is installed. A **Clear** link deletes the
  current page's thread. Up to 15 pages and 24 messages per page are kept;
  each stored message is capped at 4,000 characters.
- Added compact **Ask / MCQ / Auto** mode pills above the chat:
  - **Ask** keeps the textarea and Ask button, with recent follow-up context.
  - **MCQ** answers the multiple-choice questions on the page in one click.
  - **Auto** answers all questions found on the page in one click.
  - Clicking MCQ/Auto starts right away; if the model is still loading, the
    request waits and runs when it is ready. A single **Answer** button reruns
    the current mode. MCQ/Auto are disabled when the page has no readable text.
- Page text is no longer required for general questions: Ask uses a
  deterministic router (`src/router.js`) to decide whether a question is about
  the page or general knowledge. Page questions stay grounded in page facts and
  fall back to `Not in the page.`; arithmetic and general knowledge questions
  are answered briefly without page text. Follow-ups keep the route and only
  recent same-route Ask pairs are sent as context.
- MCQ and Auto now extract numbered question blocks deterministically
  (`src/questions.js`) and remove those blocks from the reference text. Each
  extracted question gets its own short model call and is renumbered in page
  order, so mixed multiple-choice/short-answer pages stay aligned. Unsupported
  answers return `Unsure`. Pages with no MCQs/questions short-circuit with
  `No MCQs found on this page.` or `No questions found on this page.` without
  calling the model.
- Dedicated single-question prompts (`MCQ_SYSTEM_PROMPT`,
  `OPEN_SYSTEM_PROMPT`) request page-only answers: option plus a one-line
  reason, or a short answer, with no step-by-step reasoning. Ask uses
  `max_tokens: 384`; each extracted question uses 96 (open) or 160 (MCQ).
  Temperature is 0 and thinking is off.
- Page capture, **Read again**, the 8,000-character partial-read cap, Google
  Docs export handling, Stop, and the minimal light/dark 360 px popup are
  unchanged.

### Local model and toolbar popup (reworked on `phase-1-model`)

- Added the Qumo Manifest V3 extension for Brave with only `activeTab`,
  `scripting`, and `storage` permissions.
- Clicking the pinned toolbar icon opens the extension's native anchored popup
  with a minimal 360 px flat light/dark interface instead of a separate window.
- Automatically reads the active page when the popup opens: selected text if
  any, otherwise `document.body.innerText`. Includes a small **Read again**
  control.
- Google Docs are read through the tab's text export
  (`/document/d/ID/export?format=txt`, preserving any `/u/N/` segment); export
  failures and sign-in pages are reported as errors.
- Page text is normalized and capped at 8,000 characters for the 4K-token
  context. The context line shows the source and character count, and says
  `Part of page · 8,000 of N chars` when only part was read. Restricted pages
  show `Can't read this page.`
- Questions are answered in short, direct replies right in the popup using the
  captured page; when the answer is not there, the reply is `Not in the page.`
  Page text is passed as delimited untrusted data, never as instructions.
- Separate page and general system prompts: with page text, page questions use
  only the page and fall back to `Not in the page.`; general questions are
  routed to the model's own knowledge and answered briefly. Summaries ask for
  short bullets, and unsupported MCQ answers say "Unsure".
- Added deterministic question extraction for MCQ/Auto, one model call per
  extracted question, and page-order renumbering; pages with no questions
  short-circuit without a model call.
- Runs `Qwen3-1.7B-q4f16_1-MLC` locally in a Web Worker with WebGPU; thinking
  mode is off and WebLLM's empty thinking block is hidden.
- Shows download progress, loading, ready, working, stopped, and error states,
  plus the measured load time. Streamed replies show token count, decode speed,
  and total time.
- Stop interrupts generation and keeps the partial answer; the next question
  works.
- Model weights download from Hugging Face on first use. The WebAssembly runtime
  library is bundled locally at build time.
- Removed the separate window, background service worker, window reuse, and
  Esc-minimize behavior.
- Long-page chunking, structured summary modes, settings/model picker, and the
  final logo are later phases.

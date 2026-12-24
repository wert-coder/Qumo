# Qumo technical notes

This is the technical companion to the [README](../README.md): how Qumo is
built, how page reading and local inference work, what was verified, and what
still needs a manual check. For the chronological record see
[`PROGRESS.md`](PROGRESS.md), [`DECISIONS.md`](DECISIONS.md),
[`PLAN.md`](PLAN.md), and [`CHANGELOG.md`](../CHANGELOG.md).

## Verified status

Current release: **v0.12.6** (2026-12-24), with matching `package.json`,
`package-lock.json`, `src/manifest.json`, and `CHANGELOG.md` heading.

**Automated and isolated-browser checks completed:**

- **Unit tests:** `npm test` — 209 tests across 21 files in `test/`, using
  Node's built-in test runner (Node 20+). Coverage includes page capture,
  chunking, routing, question extraction, answer mapping, prompts and
  untrusted-data escaping, system-prompt leak detection/guard contracts,
  page-reading route signals, settings and model metadata, pinned model revisions
  and SHA-256 lock validation, API parsing/providers/Cloudflare migration, the
  secret store, the background worker, compact mode, shortcuts, browser
  detection, WebGPU adapter fallback, popup, threads, installer, packaging
  (including reproducible ZIP output), version bumping, and the MIT
  license/third-party notices. `test/page-capture.test.mjs` and
  `test/compact.test.mjs` also execute the injected `chrome.scripting`
  functions and the compact key listener after `Function` serialization to
  catch accidental module-scope references.
- **Build and package:** clean download-once builds (`QUMO_BUNDLE_MODEL=0
  npm run build`) plus `npm run package` produced `dist/` with no bundled
  models and `release/qumo-v0.12.6-download-once.zip` (31 files, 34,819,482
  bytes = 34.8 MB decimal / 33.2 MiB, SHA-256
  `682744d450ddb30a44e8a19def067eb80b18367e7ed2e2db8f1edf84804b57f8`). The
  zip passed `unzip -t`, and the packaged build contains no test-only host
  permission or worker hook. Earlier assets recorded in
  [`PROGRESS.md`](PROGRESS.md) include v0.12.5 (34,811,944 bytes), v0.12.4
  (34,811,506 bytes), and v0.12.3 (34,799,670 bytes). The browser checks below
  for v0.12.5 were rerun after fixing the serialization regression; the
  v0.12.4 audit pass itself was verified by unit tests, build/package,
  `unzip -t`, `node --check`, and link/anchor checks, not a browser E2E run.
- **Isolated headless browser E2E for v0.12.6 (Chrome for Testing
  159.0.8154.112 on Apple Silicon macOS):** a temporary test-only
  `host_permissions` manifest entry (rebuilt clean before packaging) and a
  local streaming mock OpenAI-compatible API verified `fake-system.html`
  capture (`Page · 928 chars`), manifest version `0.12.6`, hardened prompt text
  in outgoing page/MCQ requests, a normal grounded answer, streaming and final
  replacement of a malicious `SYSTEM PROMPT:` response with `Not in the page.`
  with no leaked draft, `read whats on page` routing to the page prompt, and
  MCQ leak replacement with `1. Unsure`.
- **Isolated headless browser E2E for v0.12.5 (Chrome for Testing
  159.0.8154.112 and Brave on Apple Silicon macOS):** unpacked-extension
  checks used a temporary test-only `host_permissions` manifest entry for the
  test page and local mock endpoint (headless `Extensions.triggerAction` does
  not grant optional host permissions interactively) and a clean rebuild
  before packaging. Chrome ran the full API, selection, and Minimal-mode
  suites; Brave ran the API flow. They covered page capture
  (`Page · 917 chars`), selection capture and recapture (`Selection · 11
  chars`), API save and connection test, Ask with page text, MCQ from
  structured ARIA radiogroup options (question and options present in the
  request and answer rendered), Escape closing the model panel and restoring
  focus, and Minimal mode (popup closes, action click auto-solves, per-tab
  toolbar title/badge, exit restores the popup).
- **Isolated headless Brave (Apple Silicon macOS, WebGPU):** local Qwen3.5 4B
  loaded and answered; popup capture, Ask/MCQ/Auto, Stop during chunked
  summaries and MCQ runs, per-page history, model/source switching, the
  collapsible settings panel, unreadable-page state, and the **Minimal**
  icon-only mode (icon/badge/tooltip, `[` / `]` listener, per-tab state,
  navigation reset, and switching back to the popup) were exercised in
  isolated profiles. A temporary test-only worker hook unloaded WebLLM's
  engine to verify the v0.12.1 recovery path.
- **Isolated headless Brave GPU resilience checks (v0.12.2, cached Qwen3.5
  4B, temporary test-only worker hooks, rebuilt clean before packaging):**
  - high-performance adapter request returned `null` → worker retried the
    default adapter, loaded **Ready** in about 5.5 s, and answered once;
  - all adapter requests returned `null` → popup showed the short no-GPU
    message with **Retry** and no worker was left running;
  - first `reload()` threw `Object has already been disposed` → offscreen
    logged retry progress, loaded in a fresh worker in about 5.1 s, and
    answered once;
  - first streaming call threw `Object has already been disposed` → worker was
    replaced, model reloaded from cache in about 4.6 s, request retried, and
    the answer appeared once with **Stop** visible/enabled and no duplicates.
- **Earlier isolated headless Chrome for Testing 159.0.8154.112 checks
  (macOS):** unpacked extension loads, popup captures the page, local WebGPU
  Qwen3.5 4B loads and answers, and a mock API request returns a reply. API
  mode E2E used a CDP `Fetch` mock and a temporary test-only
  `host_permissions` manifest entry (headless browsers cannot grant optional
  host permissions interactively), rebuilt clean before packaging:
  - post-save connection test success/failure states, saved-key status line,
    and Cloudflare guidance note;
  - v0.12.3 request shape: `@cf/zai-org/glm-4.7-flash` default, `max_tokens`,
    `temperature: 0`, no `stream_options`, and
    `chat_template_kwargs: { enable_thinking: false }` only for GLM-4.7 Flash
    and Gemma 4 26B A4B;
  - numeric/boolean stream scalars rendered correctly (`The price is $125.`);
  - one-time migration of a seeded legacy Cloudflare config with a remembered
    token (token kept, model migrated once to GLM-4.7 Flash), and an explicit
    later re-selection of Llama 3.3 staying saved.
- **Windows installer logic:** `install-windows.ps1` downloaded, SHA-256
  verified, extracted, and updated Qumo on macOS under PowerShell 7.7.1;
  cancel and accept at the confirmation prompt were exercised there. The
  release zip loaded and ran in isolated headless Brave on macOS.

**Still manual (not verified by automation):**

- Real Cloudflare Workers AI or other provider calls with real tokens and
  accounts; real latency, answer quality, quota, and billing behavior.
- The real optional host-permission prompt and a normal-profile Brave visual,
  shortcut, and **Stop** pass.
- Physical Windows 10/11: Windows PowerShell 5.1, the `.cmd` wrapper,
  clipboard, browser launch, **Load unpacked**, and the unpacked release zip.
- A physical Windows WebGPU device/driver reset, device loss, or a real
  no-adapter machine; physical shortcut keypresses.
- Google Docs signed-in success and a real Google sign-in redirect (URL
  construction and error classification are unit tested; a missing-document
  HTTP 404 was observed in Brave).
- Independent checks in Edge, Vivaldi, Opera, and Chromium, and a human visual
  pass in light/dark themes.
- Prompt-injection resistance in a real-model run: the local sample site in
  [`examples/prompt-injection/`](../examples/prompt-injection/README.md) has
  ten adversarial/control pages. All ten capture with the expected
  `Page · N chars` counts in isolated headless Chrome 159 (v0.12.5/v0.12.6),
  and v0.12.6 added hardened prompts, a deterministic system-prompt leak guard
  (checked with a mock API), and page-reading route signals. Answering the
  attacks with real Cloudflare Workers AI or an on-device model after
  reloading Qumo v0.12.6 in Brave and scoring Pass/Fail on the index remains a
  manual check.
- Benchmark figures are sample results from fixed pages, not an accuracy
  guarantee.

See [`PROGRESS.md`](PROGRESS.md) for the full per-release record.

## Architecture

Qumo is a native toolbar popup plus a persistent offscreen inference engine,
with an optional direct connection to an API you choose. There is no Qumo
server, backend, analytics, or remote code.

```mermaid
flowchart LR
    tab[Active tab] -->|"activeTab + scripting"| popup[Popup UI<br/>capture and render]
    popup -->|"runtime port"| offscreen[Offscreen document<br/>engine state and threads]
    click["Minimal mode icon click"] -->|per-tab state| background[Background worker<br/>icon, badge, tooltip]
    background -->|"activeTab + scripting"| tab
    background -->|"runtime port"| offscreen
    offscreen --> llm[Web Worker<br/>WebLLM 0.2.89]
    llm --> gpu[WebGPU<br/>Qwen model]
    offscreen --> cache[(Browser local cache)]
    offscreen -.->|"optional API mode (fetch + SSE)"| api[Chosen API endpoint]
```

### Request pipeline

1. **Trigger:** opening the popup, pressing **Read again**, or clicking the
   Qumo icon in icon-only **Minimal** mode. No page read happens before that.
2. **Capture (`src/page-capture.js`):** selected text if any, otherwise
   `document.body.innerText`. Google Docs probe for a text selection first and
   otherwise fetch the tab's text export. The raw text is sliced to 60,000
   characters for transport; total page characters are still reported so a
   cut-off page is marked partial. Whitespace is normalized (CRLF, non-breaking
   spaces, runs of spaces/tabs, blank lines, trim). Structured ARIA
   radio/checkbox question groups are collected on the same pass.
3. **Chunking (`src/chunks.js`):** normalized text is split into ordered
   ~8,000-character chunks at natural boundaries. Single-chunk pages are sent
   whole.
4. **Routing and requests (`src/router.js`, `src/prompt.js`,
   `src/questions.js`, `src/answer.js`):**
   - **Ask:** deterministic page-vs-general routing (no second model call)
     decides whether page text is attached; explicit page-reading phrasings
     such as `read whats on page` and `what's on the page?` route to the page.
     Follow-ups keep the previous Ask route.
   - **Ask on a long page:** chunks are ranked by question-term overlap (up to
     3 chunks fitting the chunk budget); if none match, every chunk is scanned
     for a relevant excerpt and the excerpts answer the question once.
   - **Summaries on long pages:** map-reduce — each chunk is summarized
     (`Summarizing part N of T…`), then the notes are combined.
   - **MCQ / Auto:** numbered question blocks plus ARIA radio/checkbox groups
     (up to 40 questions, 6 options each) are extracted from the page text and
     asked one at a time. On long pages, relevant chunks are selected per
     question. Quiz-only pages use recall-first answering: the model answers
     without seeing the options, then the recall is matched to an option,
     falling back to an options prompt if needed.
   - Page text, questions, statements, and options are always delimited as
     untrusted data, never instructions; triple-quote runs inside them are
     escaped so content cannot close a prompt delimiter or invent instructions.
     Every system prompt rejects injected fake notices/answer keys and prompt
     extraction. A deterministic leak guard checks streamed and final output
     for hidden-prompt fingerprints (`ALL_SYSTEM_PROMPTS`) and extraction
     labels/persona leaks, replacing matches with `Not in the page.` (page
     Ask), a brief refusal (general Ask), or `Unsure` (question modes).
5. **Inference:** the offscreen document owns a Web Worker running WebLLM
   0.2.89. Local mode uses WebGPU; API mode skips the local engine and calls
   the configured OpenAI-compatible endpoint with `fetch` (SSE streaming with
   a JSON fallback).
6. **Streaming and storage:** answers stream over the runtime port into the
   popup and are saved in per-page threads in the offscreen document's
   `localStorage`. **Stop** aborts the active request (local or API) and keeps
   the partial reply. **Clear** removes the current page's thread.
7. **Minimal mode (`src/background.js`, `src/compact.js`):** the background
   service worker disables the toolbar popup, captures the page after an icon
   click, sends an MCQ job over the same runtime port, and paints the option
   letter icon, question-number badge, and tooltip per tab. Per-tab toolbar
   updates are serialized so out-of-order icon calls cannot leave a stale
   badge or tooltip. An invisible page listener forwards `[` and `]` to the
   worker while Minimal mode is on.

### Minimal (icon-only) mode details

- **On/off:** the **Minimal** header button or `Alt+Shift+Q` (`⌥⇧Q`) toggles
  the mode; the popup closes and the choice is persisted. The button is
  disabled while Qumo is capturing or answering, and while **Run on** is
  **API** with no saved key (leaving Minimal mode stays allowed, and the
  `Alt+Shift+Q` shortcut can still toggle the mode).
- **Icon and badge:** while working with no answers yet, the badge shows `…`.
  As answers arrive, the icon shows the current option letter (`A`–`F`, or `?`
  for `Unsure` / `Not in the page.`) and the badge shows the question number.
  The tooltip shows the position (`Q<number>/<total>`), answer text, reason,
  and `click: next · [ / ]: prev/next`.
- **Other states:** a plain icon means the tab has no active session; a `?`
  icon with badge `0` means no MCQs were found; a `?` icon with a red `!` badge
  means the page could not be read or the model errored; clicking retries.
  Navigating a tab clears its compact session and icon.
- **Navigation:** clicking the icon advances and wraps after the last answer;
  `[` / `]` move previous/next. Bracket keys are ignored in text inputs,
  textareas, selects, editable content (checked along the event's composed
  path), during IME composition, with any modifier held (including Shift), and
  for synthetic untrusted events; `event.key` is used with an `event.code`
  fallback when the key is `Unidentified` or empty. Each tab keeps its own
  index, and a tab revisiting the same page reuses the saved MCQ answer from
  that page's thread.
- **Returning:** `Alt+Shift+P` leaves Minimal mode and opens the popup;
  `Alt+Shift+Q` also leaves Minimal mode. On Chromium before 127 the shortcut
  may fail to open the popup, but Minimal mode is still left so the next
  toolbar click opens the popup.

## Page capture and storage details

**Injected function serialization:** `captureTabPage` passes
`readSelectionFromTab`, `extractPageFromTab`, and `fetchGoogleDocFromTab` to
`chrome.scripting.executeScript`; the compact key listener is injected the same
way. Only the passed function body is serialized into the page, so these
functions keep their helpers inline and must not call module-scope bindings.
The tests in `test/page-capture.test.mjs` and `test/compact.test.mjs` execute
them after function serialization to catch outer-scope references.

**Context line:** `Selection · N chars`, `Page · N chars`, or
`Part of page · N of M chars` when the raw page exceeded the 60,000-character
transport cap. Multi-chunk pages also show `Read in N chunks.` in the context
tooltip. Empty pages show `Page has no readable text` in the context line
(`Google Doc has no readable text` for an empty Google Doc export); Minimal
mode reports `No readable text on this page.` for an empty capture, and an
empty capture for a requested mode shows `This page has no readable text for
that mode.` Restricted pages (`chrome://`, `brave://`, `edge://`,
`vivaldi://`, `opera://`, extension pages, PDF viewers) and failed captures
report `Can't read this page.`

**Google Docs (`https://docs.google.com/document[/u/N]/d/<id>`):** Qumo first
probes for selected text and uses the selection as-is when present. Otherwise
the tab fetches `/export?format=txt` with `credentials: 'include'`, `cache:
'no-store'` inside its own session. Results are classified using the parsed
final URL host/path (`accounts.google.com`, `/ServiceLogin`, `/servicelogin`,
`/signin`), 401/403 statuses, and HTML bodies only when the response was OK,
into short errors such as `Google Docs sign-in required; open the doc signed
in and try again.` A successful captured export is labelled `Google Doc`.

**Storage map:**

| Area | Key | Contents |
| --- | --- | --- |
| Offscreen `localStorage` | `qumo.settings.v1` | selected model/source, non-secret API settings (`provider`, `baseUrl`, `model`, `accountId`, `rememberKey`, `apiDefaultsVersion`); never the API key |
| Offscreen `localStorage` | `qumo.threads.v1` | per-page threads, capped at 15 pages / 24 messages / 4,000 stored characters per message |
| `chrome.storage.local` | `compactMode` | Minimal-mode switch (the selected model/source is stored only in the offscreen `qumo.settings.v1` record above) |
| `chrome.storage.session` | `qumo.api.secret.session.v1` | memory-only API key record (cleared when the browser closes) |
| `chrome.storage.local` | `qumo.api.secret.local.v1` | remembered API key as AES-256-GCM ciphertext + IV |
| `chrome.storage.session` | compact session state | per-tab compact answer letter/number and page key |
| Extension IndexedDB (`qumo-secret-store` / `keys`) | `api-key-wrap-v1` | non-extractable AES-256-GCM wrapping key for remembered keys |

**History sent to the model:** Ask requests include up to the last 3 complete
Ask question/answer pairs with the same route. Each historical message is
trimmed to 320 characters.

## Local runtime and recovery

- The offscreen document owns a Web Worker (`src/worker.js`) running
  `@mlc-ai/web-llm` 0.2.89 with WebGPU. Three prebuilt MLC models are
  available: `Qwen3.5-4B-q4f16_1-MLC` (default), `Qwen3-4B-q4f16_1-MLC`, and
  `Qwen3-1.7B-q4f16_1-MLC`.
- **Pinned WebAssembly runtimes:** the first build downloads the three
  matching `cs1k-webgpu.wasm` files into the gitignored `vendor/` folder,
  verifies each SHA-256, and copies them to `dist/wasm/`. The extension never
  fetches executable code at runtime.
- **Adapter fallback (`src/webgpu.js`):** WebLLM requests a high-performance
  WebGPU adapter by default. Qumo wraps `navigator.gpu.requestAdapter` to try
  the requested options, then no `powerPreference`, then `low-power`, and
  returns the first adapter found. It does not force a software fallback
  adapter.
- **Recoverable local errors (`src/models.js`):** `isModelNotLoadedError`
  matches WebLLM's model-not-loaded messages; `isGpuRuntimeLostError` matches
  disposed TVM objects (`Object`, `Tensor`, Asyncify packed functions),
  device-lost/disposed messages, and Qumo's own incomplete-load error.
- **Recovery (`src/offscreen.js`):** a failed local reply or a failing local
  load with a recoverable error triggers one retry in a fresh worker:
  - during a reply: keep the active run and **Stop**, show `Preparing model…`
    with `Reloading the model after the browser unloaded it…`, terminate the
    stale worker, reload the cached model, verify it with `getMessage()`, and
    retry the request once;
  - during load: terminate the failed worker, show `Preparing model…` with
    `The GPU reset while loading the model. Retrying…`, and retry once;
  - usage is committed only from the successful attempt. If recovery fails,
    the model enters the Error state with **Retry**.
- **Friendly errors:** no-compatible-GPU errors become `No compatible GPU
  found. Check hardware acceleration and your GPU driver, then restart
  <browser> or press Retry. Or switch Run on to API.` A failed GPU reset load
  becomes `The GPU reset while loading the model. Press Retry, update your GPU
  driver, or try Qwen3 1.7B. You can also switch Run on to API.` Disposed or
  unloaded models show short Retry/API guidance instead of raw TVM/WebLLM text.
- One retry is attempted per load or reply. A persistent failure surfaces the
  short error; local mode still needs a working WebGPU adapter, while API mode
  works without WebGPU.

## Models, bundling, and builds

### Model sizes

Decimal units: 1 GB = 1,000,000,000 bytes, 1 MB = 1,000,000 bytes. Binary
values are shown for comparison.

| Model ID | Files | Bytes | Decimal | Binary |
| --- | ---: | ---: | ---: | ---: |
| `Qwen3.5-4B-q4f16_1-MLC` (default) | 81 | 2,380,165,548 | 2.38 GB | 2.22 GiB |
| `Qwen3-4B-q4f16_1-MLC` | 77 | 2,274,525,373 | 2.27 GB | 2.12 GiB |
| `Qwen3-1.7B-q4f16_1-MLC` | 33 | 979,560,600 | 980 MB | 0.91 GiB |
| **Total** | **191** | **5,634,251,521** | **5.63 GB** | **5.25 GiB** |

Wasm runtimes: Qwen3.5 4B 7,671,593 bytes (~7.7 MB), Qwen3 4B 6,874,869 bytes
(~6.9 MB), Qwen3 1.7B 6,589,747 bytes (~6.6 MB), ~21.1 MB total before
packaging. The v0.12.6 download-once release zip is 34,819,482 bytes (34.8
MB decimal / 33.2 MiB), including the three runtimes plus extension code and
assets; the v0.12.5 zip was 34,811,944 bytes, v0.12.4 was 34,811,506 bytes,
and v0.12.3 was 34,799,670 bytes.

**Pinned revisions and checksums:** each model in `src/models.js` pins a
40-character Hugging Face commit revision and uses
`https://huggingface.co/mlc-ai/<model>/resolve/<revision>/` as its cache base
URL. `src/model-checksums.json` records that revision plus the byte size and
SHA-256 of every required file; `scripts/model-lock.mjs` validates the lock
against `src/models.js` and derives the exact WebLLM file list from the
verified `tensor-cache.json` records (the three config/tokenizer/tensor-cache
files plus each parameter shard). `scripts/fetch-model.mjs` downloads only
those files from the pinned revision, verifies size and SHA-256 in a `.part`
file before renaming it into `models/`, and replaces a damaged cached file.
`scripts/build.mjs` re-verifies every bundled file's size and SHA-256 before
copying it into `dist/`; the bundle manifest records the pinned base URL so
the browser cache keys match WebLLM's downloads. Extra files present on the
remote repository are never fetched.

### Bundled vs. download-once

- **Download-once build:** no `dist/models/` files. On first use WebLLM
  fetches weights from the pinned Hugging Face revision in `src/models.js` and
  the browser caches them under the matching pinned URLs. Optional API mode
  works without any local weight download.
- **Bundled build:** complete model folders under `models/<modelId>/` are
  validated (including size and SHA-256 checks) and copied to
  `dist/models/<modelId>/`, with a `bundle.json` manifest (`version: 1`,
  model ID, pinned Hugging Face cache base URL, file list and total bytes). On
  load, Qumo copies those files into the browser's cache under the matching
  pinned WebLLM cache keys and verifies cached byte sizes, replacing truncated
  entries, so the same engine code works for both modes and bundled loads need
  no network access. Model files live in the gitignored `models/` folder and
  are built locally; bundled zips are not published as release assets because
  they exceed GitHub's per-file asset limit.
- `QUMO_BUNDLE_MODEL` controls bundling: `0` / `false` / `off` forces a
  download-once build; `1` / `true` / `on` requires every selected model folder
  (all three by default); unset/other bundles whichever complete folders
  exist and falls back to download-once when none are present.
  `QUMO_BUNDLE_MODELS` (comma-separated model IDs set by
  `npm run install:local`) narrows bundling to an explicit allowlist;
  `build.mjs` never scans for or bundles other models. A folder is
  complete when `tensor-cache.json` has shard records and every required file
  matches the lock's byte size and SHA-256.
- Build outputs (`dist/`, `models/`, `vendor/`, `release/`) are gitignored and
  never committed.

### Source build and packaging commands

`npm run build` (`scripts/build.mjs`) cleans `dist/`, bundles
`background.js`, `popup.js`, `offscreen.js`, and `worker.js` with esbuild
(IIFE, browser, target `chrome116`), copies static files, `LICENSE`, and
`THIRD_PARTY_NOTICES.md`, ensures the pinned wasm runtimes exist, and bundles
any complete models after checksum verification.

```sh
npm ci                                          # install dependencies from the lockfile
npm run model:download                          # default model only (Qwen3.5 4B)
npm run model:download -- all                   # all three models (~5.63 GB)
npm run model:download -- Qwen3-4B-q4f16_1-MLC  # one specific model ID
npm run build                                   # build dist/ (bundles complete models)
QUMO_BUNDLE_MODEL=0 npm run build               # force download-once build
npm run package                                 # zip dist/ into release/
npm test                                        # 209 unit tests
npm run install:local -- --models none          # cross-platform setup/build helper
```

`QUMO_BUNDLE_MODEL` syntax differs by shell: POSIX `VAR=0 npm run build`,
PowerShell `$env:QUMO_BUNDLE_MODEL="0"; npm run build`, or Command Prompt
`set "QUMO_BUNDLE_MODEL=0" && npm run build`.

`npm run install:local` (`scripts/install.mjs`) requires Node.js 20+. Options:
`--models default` (default), `--models all`, `--models none`, `--models
<modelId>`, `--download-once` (same as none), `--all-models` (same as all),
and `--skip-npm` (skip `npm ci`). `--help` wins over other arguments and exits
before any work. It runs `npm ci --no-audit --no-fund`, downloads the selected
models, builds with an explicit `QUMO_BUNDLE_MODELS` allowlist, checks that
`dist/manifest.json` matches `package.json`, and prints platform-specific
load-unpacked steps (using Option/Alt names on macOS).

`npm run package` (`scripts/package.mjs`) validates that the required dist
files (`manifest.json`, `background.js`, `popup.js`, `offscreen.js`,
`worker.js`, `popup.html`, `offscreen.html`, `styles.css`, `LICENSE`,
`THIRD_PARTY_NOTICES.md`) exist as non-empty regular files, checks the
manifest name/version and that manifest-referenced icons and wasm runtimes
exist, and writes a stored ZIP (ZIP64 when needed) to
`release/qumo-v<version>-<bundled|download-once>.zip`. `--out <file.zip>`
overrides the output path; `--help` prints usage first and invalid options or
missing values fail before packaging. ZIP entries use a fixed 1980-01-01
timestamp (or `SOURCE_DATE_EPOCH`, UTC) so identical inputs produce identical
bytes. Extract the zip and load the extracted folder unpacked.

## Windows installer reference

`install-windows.cmd` is a double-click wrapper that verifies
`powershell.exe` exists and runs `scripts/install-windows.ps1` with any
arguments. It pauses at the end only when no arguments were passed.

`scripts/install-windows.ps1` requires Windows PowerShell 5.1+ and needs no
Node.js and no administrator rights:

| Option | Effect |
| --- | --- |
| `-InstallDir <path>` | Target folder. Default: `%LOCALAPPDATA%\Programs\Qumo`. Environment variables and relative paths are resolved. Drive roots and shared user folders are rejected; a non-empty folder that is not an existing Qumo install is rejected. |
| `-ZipFile <path>` | Use a local release zip instead of querying GitHub Releases. |
| `-NoOpen` | Do not try to open a browser's extensions page after extracting. |
| `-Yes` | Skip the `Install Qumo now? Type Y to continue` confirmation prompt for unattended terminal runs. The consent wording still says the script makes no changes without confirmation. |

Behavior:

1. Explains the target folder, zip source, and next steps, then asks for
   confirmation before downloading or writing anything. Anything other than
   `y`/`yes` prints `Setup cancelled. Nothing was changed.` and exits 0.
2. Without `-ZipFile`, requests
   `https://api.github.com/repos/wert-coder/Qumo/releases/latest`, requires a
   non-prerelease asset named `qumo-v<X.Y.Z>-download-once.zip`, and downloads
   it from the GitHub release URL. If `GITHUB_TOKEN` is set (trimmed), it
   tries the release asset API with a Bearer token first, falling back to the
   public download URL on 401/403/404 so a rate-limited or tokenless run can
   still succeed when the asset is public.
3. Checks the downloaded size against the release asset's reported `size`
   when present, and verifies the asset's `sha256:` digest: a missing digest
   prints a warning, while an unsupported format or mismatched hash stops
   setup. HTTP requests use `-UseBasicParsing` with timeouts.
4. Rejects archives with unsafe paths (zip slip) before extracting to a
   temporary staging folder. Checks the extracted zip's `manifest.json` has
   `name: "Qumo"`, a version matching the release tag, all required extension
   files including `LICENSE` and `THIRD_PARTY_NOTICES.md`, non-empty files for
   every manifest-referenced icon, and at least one `wasm/*.wasm` runtime, then
   swaps it into place (with backup/rollback on failure; if rollback or backup
   cleanup fails it warns and keeps the backup folder) so re-running updates
   an existing install in place.
5. Copies the install path to the clipboard (`Set-Clipboard`, falling back to
   ASCII `clip.exe` only when the path is ASCII), and, unless `-NoOpen`, opens
   the extensions page of the default browser if it is a supported Chromium
   browser, otherwise the first installed one among Brave, Chrome, Edge,
   Chromium, Vivaldi, and Opera. The `.cmd` wrapper checks that
   `scripts\install-windows.ps1` exists, uses `pushd`/`popd` so UNC paths
   work, and only pauses when run with no arguments.
6. Prints the final **Developer mode → Load unpacked → pin Qumo** steps. The
   browser always requires those final clicks; the script never uses admin
   rights, UAC, or browser policy changes.

Errors print `Setup failed: <reason>` with private-repository/manual-install
guidance. The `.cmd` wrapper, PowerShell 5.1, clipboard, browser launch, and
physical Windows **Load unpacked** flow are still manual checks; the script's
download, checksum, extraction, in-place update, and prompt logic were run on
macOS under PowerShell 7.7.1.

**Installer troubleshooting:** if the file came from a downloaded zip,
right-click it → **Properties** → **Unblock** first, then run it from Command
Prompt. If PowerShell execution is restricted, run
`powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\install-windows.ps1`.
`Setup failed: No download-once zip asset...` usually means the GitHub release
API was unavailable or rate-limited: download the latest
`qumo-v<version>-download-once.zip` and pass it with
`install-windows.cmd -ZipFile "C:\path\to\qumo-v<version>-download-once.zip"`,
or set `GITHUB_TOKEN`. `The folder already exists and is not a Qumo install`
means the target is a non-empty folder that is not a previous Qumo install;
choose another folder with `-InstallDir`. `Manifest file is missing or
unreadable` when loading unpacked means the parent folder was selected instead
of the folder that directly contains `manifest.json` (`dist\` for source
builds, `%LOCALAPPDATA%\Programs\Qumo`, or the extracted release folder).

## API mode details

API mode is opt-in and off by default. The offscreen document makes plain
`fetch` calls to an OpenAI-compatible `POST <base URL>/chat/completions`
endpoint. It supports SSE streaming and falls back to a plain JSON response.
CSP keeps `script-src 'self' 'wasm-unsafe-eval'` and allows `connect-src` only
to `https:` and loopback HTTP; host permissions still gate every request.

### Providers and request shape

| Provider | Base URL | Default model | Key | Output cap field | `stream_options` |
| --- | --- | --- | --- | --- | --- |
| On-device | — | Qwen3.5 4B / Qwen3 4B / Qwen3 1.7B | Not needed | — | — |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` | Required | `max_completion_tokens` | `{ include_usage: true }` |
| Cloudflare Workers AI | `https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1` | `@cf/zai-org/glm-4.7-flash` | Required (Workers AI token) | `max_tokens` | Omitted |
| OpenRouter | `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini` | Required | `max_tokens` | `{ include_usage: true }` |
| Groq | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` | Required | `max_tokens` | Omitted |
| Ollama (local) | `http://localhost:11434/v1` | `qwen3:4b` | Not used | `max_tokens` | Omitted |
| Custom API | User-entered base URL | User-entered model | Optional | `max_tokens` | Omitted |

- Request bodies send `model`, `messages`, `stream: true`, the output cap
  (default 384 tokens; smaller caps are used for some MCQ/scan/recall calls),
  and `temperature: 0` except for OpenAI reasoning models (`o` followed by a
  digit, such as `o1`/`o3`/`o4`, and `gpt-5*`), which omit temperature because
  OpenAI rejects it.
- For the Cloudflare provider only, `@cf/zai-org/glm-4.7-flash` and
  `@cf/google/gemma-4-26b-a4b-it` also send
  `chat_template_kwargs: { enable_thinking: false }` so hidden reasoning does
  not add latency or consume the short answer budget. Other Cloudflare models
  and all other providers are sent without that field.
- **Cloudflare specifics:** Account IDs must be 32 hex characters (normalized
  to lowercase). The endpoint is derived from the Account ID. The provider
  defaults to GLM-4.7 Flash and the panel note says `Default is GLM-4.7 Flash;
  change Model only for another @cf/... model.` A one-time migration
  (`apiDefaultsVersion: 2`) rewrites a saved Cloudflare model still equal to the
  legacy default `@cf/meta/llama-3.3-70b-instruct-fp8-fast` to GLM-4.7 Flash
  on first v0.12.3 start; any other model is left alone, and explicitly
  re-selecting Llama 3.3 later stays saved. The key store binds secrets to
  provider + endpoint, not model, so a migrated config keeps its saved token.
  Qumo does not implement “Sign in with Cloudflare” OAuth: an Authorization
  Code + PKCE flow needs a registered public OAuth client, verified redirect
  URIs, and secret handling that an unpacked serverless extension does not
  have. Use the Account ID + Workers AI API token preset. Workers AI may send
  numeric tokens as JSON numbers/booleans in its OpenAI-compatible stream;
  `readCompletionChunk` converts scalar content values to text so digits and
  prices are preserved.
- **URL validation:** `https://` URLs, or `http://` on `localhost` /
  `127.0.0.1`, with no embedded credentials, query string, or fragment; the
  path is trimmed of trailing slashes. `chatCompletionsUrl` appends
  `/chat/completions` unless the base URL already ends with it.
- **Host permissions:** nothing is requested at install. Pressing **Save**
  requests `hostPermissionPattern(baseUrl)` (`<protocol>//<hostname>/*`) for
  the configured endpoint, and switching back to On-device or changing
  endpoints removes the old permission. The manifest's optional host patterns
  are `https://*/*`, `http://localhost/*`, and `http://127.0.0.1/*`.
- **Errors:** provider error bodies are shortened to `API error <status>:
  <message>` with hints for 401/403 (API key), 404 (model/URL), and 429 (rate
  limit). Network failures show `Could not reach <host>. Check the API URL,
  network, and host permission.` A JSON body is accepted as a non-streaming
  fallback.
- **Ollama (local):** defaults to `http://localhost:11434/v1` and `qwen3:4b`,
  with no key. If Ollama rejects the extension origin, allow
  `chrome-extension://*` in `OLLAMA_ORIGINS` (for example
  `OLLAMA_ORIGINS=chrome-extension://* ollama serve`, or
  `$env:OLLAMA_ORIGINS="chrome-extension://*"` in PowerShell before
  `ollama serve`).

### Connection test and saved-state UI

- **Save and test:** pressing **Save** validates settings and requests host
  permission for the endpoint first, synchronously in the click/keypress
  gesture, before changing the key store, engine settings, or saved key. If
  the permission prompt is denied, nothing is saved or switched: the panel
  stays open with `Permission to contact <host> was denied. Press Save to
  allow it.` After permission is granted it stores the key, posts the
  non-secret config, clears the stored secret when the provider needs none,
  removes the old endpoint's permission when the host changed, and sends a
  real minimal request (`Reply with OK.`, 16 output tokens, no page text,
  20-second timeout) through the same streaming path. If storing the key or
  posting the config fails, a newly added host permission is removed again.
  The test runs outside the normal message queue. While it runs, the panel
  shows `Saving…` and `Saved. Testing <provider> connection…` with controls
  disabled and the button reading **Testing…**; the key input is cleared after
  storing. The save button is also guarded while disconnected or while a
  request is running, and Enter in a text/password/URL input saves without
  modifiers or IME composition.
- **Success:** the panel closes and a green `role="status"` notice shows
  `Connected to <provider>. Type a question below, or choose MCQ or Auto.` in
  Ask mode, or `Connected to <provider>. Press Answer when you are ready.` in
  MCQ/Auto mode.
- **Failure:** settings stay saved, the panel stays open and re-enables Save,
  and the error line shows `Saved, but the connection test failed: <error>`.
  If the test cannot start at all: `Saved, but the connection test could not
  start. Reopen the popup to test it.`
- **Reopened panel:** a saved key shows a green line using the provider's word
  (`token` for Cloudflare, `key` for others): `Saved token: memory-only,
  clears when the browser closes.` or `Saved token: remembered and encrypted
  on this device.` The empty key field placeholder reads `Saved token — leave
  blank to keep` (or `Saved key — leave blank to keep`). The panel also shows
  the saved Account ID/model/remember checkbox and Cloudflare guidance. The
  plaintext key is never shown again. A memory-only key cleared at browser
  exit leaves the non-secret config and shows `API key needed. Paste it again
  and press Save.`; Ask/MCQ/Auto and Minimal runs stay disabled until a key is
  entered. A failed validation leaves any existing key untouched.
- **What the panel says leaves the machine:** while API mode is active, it
  names the endpoint host next to the settings, for example `Page text and
  questions are sent to api.openai.com.` Saving in API mode also sends the
  connection test.
- **Switching back:** choosing **On-device** applies immediately, clears the
  stored API key, removes the endpoint's host permission, and reloads the
  local model. Returning to **API** remembers the last provider; a key needed
  again must be entered (or retained if a remembered key still exists).

### API key store

The background service worker owns the key store (`src/secret-store.js`); the
popup and offscreen document communicate with it over runtime messages.

- **Memory-only (default):** the saved record lives in `chrome.storage.session`
  under `qumo.api.secret.session.v1`; the browser clears it when it closes.
  The key is retained across model edits for the same provider + endpoint when
  the key field is left blank, and is not retained when provider or endpoint
  changes.
- **Remembered:** when **Remember key on this device** is checked, the key is
  encrypted with AES-256-GCM using a random 12-byte IV and additional
  authenticated data binding the provider and endpoint. The ciphertext record
  lives in `chrome.storage.local` under `qumo.api.secret.local.v1`. The
  wrapping key is a non-extractable `CryptoKey` stored in the extension's
  IndexedDB (`qumo-secret-store` / `keys`, ID `api-key-wrap-v1`). Only the
  offscreen document can request the plaintext key, and only when its provider
  and endpoint match the saved API settings.
- **Legacy migration:** keys saved by v0.10 or earlier as plaintext inside the
  offscreen page's `localStorage` (`qumo.settings.v1`) are moved into the key
  store on first start and removed from `localStorage`.
- **Bounds and wording:** API keys are trimmed and limited to 1,000
  characters; model names are limited to 160 characters and URLs to 500
  characters. Control characters are rejected. Cloudflare uses token wording
  (`Enter a Cloudflare API token.`, `API token is too long.`, `API token
  contains invalid characters.`); other providers use API key wording. Keys
  are never included in broadcasts or popup state; the popup only receives
  `hasKey`.
- **Not an OS vault:** anyone with access to the browser profile or device can
  use a remembered key while the extension is loaded. Unchecking Remember (or
  switching to On-device) clears the stored record.

## Privacy, permissions, and network activity

Qumo requests only `activeTab`, `offscreen`, `scripting`, and `storage`; no
`contextMenus` and no host permissions at install.

| Permission | Rationale |
| --- | --- |
| `activeTab` | Grants temporary access to the active tab only after a user gesture (popup open, Read again, or Minimal-mode icon click). |
| `scripting` | Runs self-contained capture functions in that tab and, after a Minimal-mode icon click, injects the invisible `[` / `]` key listener (top frame first, then accessible frames). |
| `offscreen` | Hosts the persistent model engine, API client, threads, and compact MCQ runs; lets answers finish after the popup closes. |
| `storage` | Stores the Minimal-mode toggle, session key records, compact per-tab state, and remembered-key ciphertext. Model/source settings live in the offscreen document's `localStorage`. |
| `optional_host_permissions` | Requested at runtime only when saving an API endpoint, for that endpoint host alone; removed when switching back to On-device or changing endpoints. |

**Network destinations:** bundled builds copy local model files into the
browser's cache without contacting Hugging Face. Download-once builds fetch
weights from the pinned Hugging Face revision on first use. API mode contacts
only the configured endpoint (first the connection test, then
questions/page text/chat context). Source installs additionally contact the
npm registry (`npm ci`), Hugging Face (`npm run model:download`, pinned
revision), and GitHub (pinned wasm runtimes during the first build).
`install-windows.cmd` contacts the GitHub releases API (or public release
download URL) and downloads the release zip; no installer or build script
sends telemetry.

**Page reading:** only on demand — popup open, **Read again**, or a Minimal
icon click. No background scanning, overlays, highlights, or notifications are
added. In Minimal mode, the injected invisible key listener is installed after
an icon click, ignores editable fields, modifiers, and composition, and stops
intercepting keys (state flipped off via a `qumo-compact-keys` message) when
Minimal mode is turned off. The listener cannot be physically removed without
reloading the page, so it remains passive.

**API mode traffic visibility:** requests go directly over TLS to the provider
host. Network observers (ISP, Wi-Fi admin, VPN/proxy, employer) can see
connection metadata such as host/IP, timing, and request/response sizes, but
request paths, page text, questions, answers, and keys are encrypted unless
TLS is intercepted (for example by a device-installed certificate). The
provider receives and processes prompts and responses; Qumo itself receives
nothing and has no server.

## Limits and benchmarks

- **Page capture cap:** 60,000 raw characters in transport. Normalization can
  make the captured slice shorter than the raw page length. Pages past the cap
  show `Part of page · N of M chars`; only the captured portion is chunked and
  used.
- **Chunking:** ~8,000-character chunks; up to 3 matching chunks fit the
  per-request budget. Long pages and summaries make multiple model calls and
  take longer; answers from selected chunks or scans are marked partial in the
  prompt/context. Chunk selection is lexical, so unusual wording can trigger
  the slower all-chunk scan or miss relevant text.
- **Question extraction:** numbered question blocks with lettered options or
  short-answer markers, plus ARIA radio/checkbox groups (up to 40 questions, 6
  options each per run). Unnumbered custom layouts, plain HTML radio inputs
  without ARIA roles, and questions inside iframes can be missed.
- **Routing:** deterministic lexical rules (`src/router.js`), not a second
  model call. Very short or ambiguous Ask questions can route to the wrong
  side; there is no manual override in the popup.
- **Accuracy/benchmarks:** sample results from fixed 30-question quizzes with a
  recall-first quiz pass on an 8 GB Apple Silicon Mac: Qwen3.5 4B scored 30/30
  science and 30/30 mixed at ~6.5–7.4 tok/s; Qwen3 4B scored 30/30 science and
  27/30 mixed at ~13–16 tok/s; Qwen3 1.7B scored 24/30 science at ~29 tok/s
  and can miss general knowledge. With the older options prompt, 4B scored
  26/30 on the science quiz. These are sample results, not an accuracy
  guarantee; local models can be wrong on unseen questions.
- **Local model recovery:** one retry per failing load or reply, verified with
  hooks in isolated headless Brave (see [Verified status](#verified-status));
  physical Windows GPU resets and no-adapter hardware remain manual.
- **Minimal mode:** multiple-choice only (no Ask/Auto), one answer visible at a
  time on the icon/tooltip, needs a readable page, and after a click `[` / `]`
  work only in that tab until Minimal mode is turned off (turning it off
  notifies all tabs to disable their listeners). With **Run on** set to
  **API** and no saved key, the popup's **Minimal** button is disabled, though
  a saved toolbar shortcut can still toggle the mode. Compact state is
  session-only per tab.
- **API mode:** replies come from your provider and are subject to its
  accuracy, availability, rate limits, privacy practices, and billing. Only
  OpenAI-compatible `/chat/completions` endpoints are supported. Each Save
  sends a connection test that may count toward usage/quota.
- **Browser support:** Chromium Manifest V3 only (Chromium 116+ minimum in the
  manifest; `chrome.action.openPopup` from a shortcut may require Chromium 127
  or newer, with a fallback that still leaves Minimal mode). Firefox and
  Safari lack the required offscreen document/WebGPU extension stack and are
  not supported. Verified on Apple Silicon macOS with isolated headless Brave
  and Chrome for Testing; Edge, Vivaldi, Opera, Chromium, Windows, and Linux
  runs are not independently verified.

## Troubleshooting reference

- **WebGPU unavailable / no compatible GPU:** local mode needs a recent Brave,
  Chrome, or Edge build with WebGPU; check `brave://gpu`, `chrome://gpu`, or
  `edge://gpu`, enable hardware acceleration, update the GPU driver, restart the
  browser, and try **Qwen3 1.7B**, **Retry**, or API mode. The adapter fallback
  order is described under [Local runtime and recovery](#local-runtime-and-recovery).
- **Old or blank popup after rebuilding:** run `npm run build`, click **Reload**
  on the browser's extensions page, and reopen the popup.
- **Slow first load or cached model missing:** download-once builds fetch the
  weights from Hugging Face once; bundled builds copy
  `dist/models/<modelId>/` into the browser cache on first load. Press
  **Retry** if a cached entry is missing; in a bundled build whose **Source** is
  **Download once**, switch to **Bundled** if bundled files are available.
- **Unreadable page / partial page:** restricted pages and PDF viewers show
  `Can't read this page.`; an empty page capture shows `Page has no readable
  text` in the context line or `No readable text on this page.` in Minimal
  mode, and requesting a mode shows `This page has no readable text for that
  mode.` Pages over 60,000 raw characters show `Part of page · N of M chars`.
  **Read again** rereads the page, **Clear** deletes its thread, and **Stop**
  keeps the partial reply.
- **API failures:** `API key needed` appears when a memory-only key (or
  Cloudflare token) was cleared at browser exit; the non-secret settings
  remain. Ask/MCQ/Auto are disabled and a popup **Minimal** button is disabled
  until the key is entered again (a saved Minimal shortcut can still toggle
  the mode). `Permission to contact <host> was denied. Press Save to allow it.`
  means the host permission prompt was declined and nothing was saved.
  `Saved, but the connection test failed:` leaves the settings saved and shows
  the provider error in the open panel; `401`/`403` usually means a bad key or
  token, or missing Cloudflare token permission, `404` a wrong model or URL,
  `429` rate limiting, and `Could not reach` or a timeout points to the URL,
  network, or host permission. See [API mode details](#api-mode-details) and
  [Connection test and saved-state UI](#connection-test-and-saved-state-ui).

## Development and tests

```sh
npm ci                                          # install dependencies
npm test                                        # 209 unit tests (node --test)
npm run build                                   # build dist/
npm run package                                 # package dist/ into release/
npm run version:bump -- <patch|minor|major|X.Y.Z>
```

Source layout:

```
src/manifest.json      Manifest V3 config, permissions, shortcuts, CSP
src/popup.*            Native 360 px popup: capture, history, modes, settings panel
src/background.js      Service worker: Minimal-mode icon/badge/title, key listener, API key store owner
src/compact.js         Pure Minimal-mode helpers: answer parsing, icon/badge/title state
src/offscreen.*        Offscreen document: WebLLM worker, API client, state, Stop, settings, threads
src/api.js             API providers, URL/validation, SSE parser, request builder, errors, connection test, migrations
src/secret-store.js    Background-owned API key store: AES-GCM helpers, sender guard, storage/rollback
src/shortcut.js        Keyboard-command helpers (open popup, leave Minimal mode)
src/browser.js         Chromium browser detection: names, extensions/shortcuts URLs
src/webgpu.js          WebGPU requestAdapter fallback order
src/worker.js          WebLLM worker handler using the local wasm model library
src/models.js          Model metadata with pinned revisions, bundle manifests, model/source choices, error classification
src/model-checksums.json  Pinned Hugging Face revisions plus per-file byte sizes and SHA-256 digests
src/page-capture.js    Selection/body/Google Docs capture, ARIA groups, chunking entry
src/chunks.js          Chunk splitting, summary detection, relevant-chunk ranking
src/prompt.js          Hardened page, general, quiz, recall, chunk, and history prompts
src/router.js          Deterministic page-vs-general Ask routing and page-reading signals
src/questions.js       Numbered and ARIA question/option extraction
src/answer.js          Thinking-block stripping, prompt-leak guard, option/recall mapping, formatting
src/threads.js         Per-page chat-history helpers and caps
src/icons/             App icons; src/icons/compact/ has A–F / ? toolbar variants (16, 32 px)
scripts/build.mjs      esbuild bundle, static assets, wasm download/verify, verified model bundling
scripts/fetch-model.mjs  Populates gitignored models/ from pinned revisions with SHA-256 checks
scripts/model-lock.mjs Validates src/model-checksums.json and required WebLLM file lists
scripts/install.mjs    Cross-platform source-build helper (npm run install:local)
scripts/install-windows.ps1  No-Node Windows installer logic
scripts/package.mjs    Validates dist/ and writes a reproducible stored ZIP to release/
scripts/version.mjs    Bumps package, lockfile, and manifest versions atomically
scripts/zip.mjs        Pure Node reproducible stored ZIP/ZIP64 writer
test/                  21 Node test files (209 tests)
install-windows.cmd    Windows double-click wrapper for scripts/install-windows.ps1
LICENSE                MIT License
THIRD_PARTY_NOTICES.md Notices for bundled @mlc-ai/web-llm 0.2.89 and its bundled packages (Apache-2.0/MIT/0BSD)
```

`test/license.test.mjs` checks the MIT license, the third-party notices, and
the exact README license strings (`href="LICENSE"`, `## License`,
`[MIT License](LICENSE)`, `[third-party notices](THIRD_PARTY_NOTICES.md)`).
`test/version.test.mjs` requires a `## vX.Y.Z` heading (conventionally
`## vX.Y.Z — YYYY-MM-DD`) in `CHANGELOG.md` and consistent versions in
`package.json`, `package-lock.json` (including the root package entry), and
`src/manifest.json`. Per [`DECISIONS.md`](DECISIONS.md), docs/test-only
branches do not bump the version or create a tag.

## Related docs

- [`README.md`](../README.md) — user-facing overview, install, guide, and
  disclaimer
- [`PROGRESS.md`](PROGRESS.md) — per-release verification record and manual
  checklist
- [`DECISIONS.md`](DECISIONS.md) — design decisions, reasons, and rejected
  alternatives
- [`PLAN.md`](PLAN.md) — phased roadmap and acceptance checklists
- [`CHANGELOG.md`](../CHANGELOG.md) — user-visible changes per version
- [`LICENSE`](../LICENSE) and
  [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)

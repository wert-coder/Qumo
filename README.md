<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/banner-light.png">
    <img src="docs/assets/banner-light.png" alt="Qumo — Ask any page. Locally." width="100%">
  </picture>
</div>

<p align="center">
  <img alt="Chromium MV3" src="https://img.shields.io/badge/Chromium-MV3-475467?style=flat-square&logo=googlechrome&logoColor=white">
  <img alt="WebGPU, on-device" src="https://img.shields.io/badge/WebGPU-on--device-475467?style=flat-square">
  <img alt="Local-first, no telemetry" src="https://img.shields.io/badge/local--first-no_telemetry-15803d?style=flat-square">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-475467?style=flat-square"></a>
</p>

**Qumo is a minimal extension for Brave, Chrome, Edge, and other Chromium
browsers that reads the page you're on and answers questions about it with a
small language model running locally via WebGPU — or, optionally, with an API
model you configure.** Click the pinned toolbar icon to ask in a compact popup,
or switch to **Minimal** icon-only mode for MCQ answers on the toolbar icon.
Local mode needs no account, API key, backend, or telemetry.

> **Status:** early `v0.12.3`, verified on Apple Silicon macOS in isolated
> headless Brave and Chrome for Testing (168 unit tests; local WebGPU, page
> reading, modes, Minimal mode, mock API flow, and installer logic checked).
> Real provider calls, the permission prompt, normal-profile visuals, other
> Chromium browsers, and physical Windows remain manual checks; see
> [Verified status](docs/TECHNICAL.md#verified-status) and [Limits](#limits).
>
> **Use responsibly:** for lawful, permitted use only — see
> [Acceptable use and disclaimer](#acceptable-use-and-disclaimer).

<p align="center">
  <img src="docs/assets/screenshot-light.png" width="224" alt="Qumo answering a question about the current page in light mode">
  &nbsp;&nbsp;
  <img src="docs/assets/screenshot-dark.png" width="224" alt="Qumo answering multiple-choice questions in dark mode">
  &nbsp;&nbsp;
  <img src="docs/assets/screenshot-models.png" width="224" alt="Qumo settings panel with Run on set to On-device and the Minimal button in the header">
</p>
<p align="center"><sub>Ask about the page · Solve MCQs in dark mode · Switch models, source, and run mode</sub></p>

## Highlights

- **Ask, MCQ, Auto** — grounded answers; MCQ replies as
  `number. letter. option — short reason` (or `number. Unsure`); Auto answers
  every question found in page order.
- **Local or API** — three remembered local models (Qwen3.5 4B by default,
  Qwen3 4B, Qwen3 1.7B) or an optional OpenAI-compatible API whose **Save**
  tests the connection and whose keys are memory-only or AES-256-GCM encrypted.
- **Minimal and local-first** — MCQ answers right on the toolbar icon
  (`Alt+Shift+Q` toggles; `Alt+Shift+P` opens the popup from a normal page). No
  account, backend, telemetry, or remote code; the offscreen model stays warm,
  keeps per-page history, and retries once after a GPU failure.

## Models

| Model | Best for | Download size | Speed\* | Fixed-quiz snapshot\* |
| --- | --- | --- | --- | --- |
| **Qwen3.5 4B** (default) | Best accuracy | 2.38 GB | ~6.5–7.4 tok/s | 30/30 science quiz · 30/30 mixed benchmark |
| **Qwen3 4B** | Faster answers | 2.27 GB | ~13–16 tok/s | 30/30 science quiz · 27/30 mixed benchmark |
| **Qwen3 1.7B** | Lightweight | 980 MB | ~29 tok/s | 24/30 science quiz |

Sizes are decimal (1 GB = 1,000,000,000 bytes; all three total 5.63 GB).
\* 30-question tests on fixed pages with recall-first quiz answering, measured on
an 8 GB Apple Silicon Mac. Sample results only — not an accuracy guarantee.

## Requirements

- Chromium 116+ with WebGPU for local models (Brave, Chrome, Edge, Chromium,
  Vivaldi, or Opera); API mode needs no WebGPU. See
  [Supported browsers](#supported-browsers) for what was tested.
- Node.js 20+ only for source builds and `npm run install:local`; the release
  zip and `install-windows.cmd` need no Node.js.
- Disk: ~12 GB free fully bundled (~5.63 GB `dist/` + ~5.63 GB browser cache),
  or ~35 MB download-once plus the weights you load. GPU memory: ~4 GB for a 4B
  model, ~1.4 GB for Qwen3 1.7B.

## Supported browsers

Qumo is Chromium Manifest V3, using the offscreen document API to keep WebGPU
models loaded; **Firefox and Safari are not supported**. Chromium 116+ is
required; opening the popup from a shortcut uses `chrome.action.openPopup()`,
which before Chromium 127 may fail (Qumo still leaves Minimal mode so the next
toolbar click opens the popup).

| Browser | Status |
| --- | --- |
| **Brave** | Primary target; tested on Apple Silicon macOS with WebGPU (isolated headless and normal-profile checks). |
| **Google Chrome** | Chrome for Testing 159 on macOS (isolated headless): unpacked load, popup capture, local WebGPU Qwen3.5 4B answer, and mock API reply. |
| **Microsoft Edge** | Same Chromium engine; not independently tested. Hints use `edge://extensions` and `edge://extensions/shortcuts`. |
| **Chromium, Vivaldi, Opera** | Same Chromium engine; not independently tested. Hints use each browser's extensions and shortcuts pages. |
| **Firefox, Safari** | Not supported (no Chromium offscreen document API). |

## Install

Qumo is an unpacked Manifest V3 extension; every path ends with it loaded from
a folder in your Chromium browser.

### Option A — Ready-to-load zip (easiest; no Node.js)

1. Download `qumo-v<version>-download-once.zip` (~35 MB) from
   [GitHub Releases](https://github.com/wert-coder/Qumo/releases/latest).
2. Extract it, open your browser's extensions page (`brave://extensions`,
   `chrome://extensions`, `edge://extensions`, `vivaldi://extensions`, or
   `opera://extensions`), turn on **Developer mode**, click **Load unpacked**,
   and select the extracted folder directly containing `manifest.json`.
3. Pin **Qumo** to the toolbar.

This **download-once** build bundles no weights: the browser fetches Qwen3.5 4B
(2.38 GB) from Hugging Face on first use and caches it. Optional API mode works
right away without downloading a local model.

### Option B — Windows one-click installer (no Node.js)

Needs Windows 10/11 (PowerShell 5.1 built in), no admin rights, no Node.js.

1. Download this repository (`Code` → `Download ZIP`) and extract it, or clone it.
2. Double-click **`install-windows.cmd`**. It explains the target
   (`%LOCALAPPDATA%\Programs\Qumo` by default) and waits for `y`/`yes`;
   anything else prints `Setup cancelled. Nothing was changed.` and exits.
3. After you confirm, it downloads `qumo-v<version>-download-once.zip` (~35 MB)
   (or uses `-ZipFile`), verifies the SHA-256 digest when GitHub publishes one,
   extracts to `%LOCALAPPDATA%\Programs\Qumo`, copies that path, and tries to
   open an installed Chromium browser's extensions page. Enable **Developer
   mode**, click **Load unpacked**, select that folder, and pin **Qumo**.

Chromium cannot silently install unpacked extensions or enable Developer mode,
so that last step is yours; re-run `install-windows.cmd` to update in place.
Options: `-InstallDir <path>`, `-ZipFile <path>`, `-NoOpen`, `-Yes` (skip the
prompt). If the release API is rate-limited, or the repository is ever made
private, use `-ZipFile` or set `GITHUB_TOKEN`; see the
[Windows installer reference](docs/TECHNICAL.md#windows-installer-reference).

### Option C — Source build (macOS, Linux, or Windows)

```sh
git clone https://github.com/wert-coder/Qumo.git
cd Qumo
npm ci
npm run model:download -- all   # all three models (~5.63 GB); omit for default only
npm run build
```

The same commands work in PowerShell or Command Prompt. Load `dist/` as in
Option A (**Developer mode** → **Load unpacked** → select `dist/` → pin
**Qumo**). After code changes, run `npm run build` and click **Reload**. For
single-model/download-once builds, packaging, `install:local`, and
`QUMO_BUNDLE_MODEL` syntax, see
[Models, bundling, and builds](docs/TECHNICAL.md#models-bundling-and-builds).

## Guide: how to use Qumo

### Quick start

1. Install Qumo (see [Install](#install)) and pin **Qumo** to the toolbar.
2. Open a normal web page — not a `brave://`, `chrome://`, extension, or PDF
   page — and optionally select text to ask about the selection.
3. Click the pinned **Qumo** icon. The popup reads the page, shows what it
   captured, and loads the selected model (first local-model load shows
   progress; later opens are fast). Then pick a mode:

| I want to… | Mode | What to do |
| --- | --- | --- |
| Ask about the page or a general question | **Ask** | Type a question and press **Enter** or **Ask** (`Shift+Enter` for a new line). |
| Solve the page's multiple-choice questions | **MCQ** | Click **MCQ**. Answers arrive as `number. letter. option — short reason`, or `number. Unsure` if unsupported. |
| Solve every question found | **Auto** | Click **Auto**. Multiple-choice, fill-in-the-blank, and short-answer questions are answered in page order. |
| Get MCQ answers with no popup | **Minimal** | Click **Minimal** in the header or press `Alt+Shift+Q` (`⌥⇧Q`); see [Icon-only MCQ mode](#icon-only-mcq-mode). |
| Change model or source | Settings | Click the model button beside the mode pills; pick a model (and **Source**: **Bundled / Download once** in bundled builds). |
| Use an API model | Settings | Click the model button, set **Run on** to **API**, pick a provider, enter model/key, press **Save**. See [Optional API mode](#optional-api-mode). |
| Use the keyboard | Shortcut | `Alt+Shift+P` (`⌥⇧P`) opens the popup from a normal page and leaves Minimal mode; `Alt+Shift+Q` (`⌥⇧Q`) toggles Minimal mode. |

**Stop** keeps the partial reply, **Read again** rereads the page, **Answer**
reruns the current mode, and **Clear** removes that page's history. Closing the
popup keeps the model loaded and answers finish in the background.

### Icon-only MCQ mode

Click **Minimal** in the popup header (or press `Alt+Shift+Q` / `⌥⇧Q`); the
popup closes and the choice is remembered. The button is disabled while Qumo
is capturing or answering, and the settings footer shows your shortcut keys.

- **Click the Qumo icon on a quiz page.** No popup opens. The badge shows `…`
  while working, then the question number; the icon shows the option letter
  (`A`–`F`, or `?` for `Unsure` / `Not in the page.`). Hover for position,
  answer, and reason.
- **Navigate:** click the icon to advance (wrapping after the last answer), or
  press `[` / `]` for previous/next (ignored while typing). Each tab keeps its
  position; revisiting a page reuses its saved MCQ answer.
- **States:** plain icon = idle; `?` icon with badge `0` = no MCQs found; `?`
  icon with red `!` = page unreadable or model error; `…` badge = progress.
  Navigating clears the tab.
- **Return:** `Alt+Shift+P` (`⌥⇧P`) leaves Minimal mode and opens the popup;
  `Alt+Shift+Q` again also leaves Minimal mode. Assign missing shortcuts at
  `brave://extensions/shortcuts`, `chrome://extensions/shortcuts`,
  `edge://extensions/shortcuts`, or the equivalent.

Icon-only mode answers MCQs only; use the popup for Ask, Auto, or chat history.

### Optional API mode

If you prefer a hosted or self-hosted model — for example without WebGPU —
connect an OpenAI-compatible API. Qumo has no server and loads no remote code;
it talks directly to the endpoint you configure.

<p align="center">
  <img src="docs/assets/screenshot-api.png" width="240" alt="Qumo API settings with Run on set to API and Provider set to OpenAI">
</p>

| Run on → Provider | Endpoint used | Default model | API key |
| --- | --- | --- | --- |
| **On-device** (default) | None — local WebGPU | Qwen3.5 4B / Qwen3 4B / Qwen3 1.7B | Not needed |
| **API → OpenAI** | `https://api.openai.com/v1` | `gpt-4o-mini` | Required |
| **API → Cloudflare Workers AI** | `https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1` | `@cf/zai-org/glm-4.7-flash` | Required (Workers AI token) |
| **API → OpenRouter** | `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini` | Required |
| **API → Groq** | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` | Required |
| **API → Ollama (local)** | `http://localhost:11434/v1` | `qwen3:4b` | Not used |
| **API → Custom API** | Any `https://` URL, or loopback `http://` | Any model name | Optional |

1. Open the settings panel, choose **API** under **Run on**, and enter the
   **Provider**, **Model** (plus **Endpoint** for Custom API or the 32-character
   **Account ID** for Cloudflare), and **API key**. Leave **Remember key on this
   device** unchecked for a memory-only key that clears when the browser closes,
   or check it to keep the key encrypted across restarts.
2. Press **Save**. Qumo stores the key, requests host permission for that
   endpoint only, and tests the connection with `Reply with OK.` (16 output
   tokens, no page text), showing `Saving…` then `Saved. Testing <provider>
   connection…`.
   - **Success:** the panel closes with `Connected to <provider>. Type a
     question below, or choose MCQ or Auto.`
   - **Failure:** settings stay saved and the open panel shows `Saved, but the
     connection test failed: <error>`; fix the field and press **Save** again.
3. Ask, MCQ, Auto, and **Minimal** mode now use `API · <model>`; **Stop**
   cancels a streaming reply. Reopening the panel shows memory-only/remembered,
   never the key. **On-device** applies immediately, clears the key, drops the
   host permission, and reloads the local model.

Things to know:

- **Key storage:** memory-only keys live in `chrome.storage.session` (cleared
  when the browser closes). With **Remember key on this device**, the key is
  AES-256-GCM ciphertext bound to provider + endpoint in `chrome.storage.local`
  with a non-extractable IndexedDB wrapping key; plaintext never goes to
  `localStorage` or `chrome.storage.local`, and only the offscreen engine can
  load it for that provider + endpoint. Leaving the key blank keeps it for the
  same endpoint. Anyone with profile/device access can use it while Qumo is
  loaded; not an OS vault. See [API key store](docs/TECHNICAL.md#api-key-store).
- **Cloudflare Workers AI:** the panel prefills `@cf/zai-org/glm-4.7-flash` and
  notes `Default is GLM-4.7 Flash; change Model only for another @cf/... model.`
  Use your 32-character Account ID and a Workers AI token (REST API template or
  Workers AI Read/Edit; shown once). Free daily Neurons allowance, rate limits/
  billing beyond it, some paid-only models. No “Sign in with Cloudflare” OAuth.
  Old Llama 3.3 default configs migrate once to GLM-4.7 Flash; see
  [API mode details](docs/TECHNICAL.md#api-mode-details).
- **Ollama (local):** pull the model you name (`ollama pull qwen3:4b`). If
  Ollama rejects the browser origin, start it with
  `OLLAMA_ORIGINS=chrome-extension://* ollama serve` (PowerShell:
  `$env:OLLAMA_ORIGINS="chrome-extension://*"`).
- **Custom API:** OpenAI-style `POST <base URL>/chat/completions` (SSE or plain
  JSON); only `https://` or loopback `http://` works. API mode, the Cloudflare
  preset, key store, connection test, and v0.10 key migration were verified
  against local mocks in isolated headless Chrome for Testing; real provider
  calls with real tokens and the normal-profile permission prompt stay manual.

## Privacy and permissions

- **On-device by default.** Local models run in a Web Worker with WebGPU; there
  is no Qumo backend, API key, analytics, telemetry, or remote JavaScript.
  Bundled builds copy local files into the browser cache without contacting
  Hugging Face; download-once builds fetch weights from Hugging Face once.
- **API mode is opt-in.** After **Save** (plus the tiny `Reply with OK.` test,
  no page text), page text, questions, and recent chat context for that page go
  only to your endpoint; the key is sent only in the `Authorization` header.
  Switching to **On-device** stops API use, clears the key, and drops host
  permission. Observers can see connection metadata (host, timing, sizes), but
  TLS encrypts paths, page text, questions, answers, and keys unless intercepted.
- **Reading only on demand.** Page text is read when you open the popup, press
  **Read again**, or, in Minimal mode, click the Qumo icon; there are no
  buttons, overlays, or monitoring. Only in Minimal mode after an icon click
  does Qumo inject an invisible `[` / `]` listener in that tab; it ignores
  editable fields, stops intercepting when Minimal mode is off, and is not
  carried to other tabs or pages.
- **Local data.** History is capped at 15 pages, 24 messages per page, and 4,000
  characters per message. API keys never live in `localStorage`; the background
  worker owns the key store. Minimal mode and a model/source mirror live in
  `chrome.storage.local`; per-tab state lives in `chrome.storage.session`;
  Google Docs are read via the tab's text export. Full storage map:
  [Privacy, permissions, and network activity](docs/TECHNICAL.md#privacy-permissions-and-network-activity).
  Source builds and `install-windows.cmd` download from npm, Hugging Face,
  GitHub, or the GitHub Releases API as described in [Install](#install); no
  script sends telemetry.

| Permission | Why it's needed |
| --- | --- |
| `activeTab` | Read the current tab only after you open the popup, press Read again, or use a Minimal icon action. |
| `scripting` | Run page-reading functions and, in Minimal mode after a click, the invisible `[` / `]` listener. |
| `offscreen` | Keep the local model loaded, finish answers after the popup closes, and solve MCQs for Minimal mode. |
| `storage` | Remember Minimal mode/model/source; keep per-tab state and memory-only keys in session storage; store remembered keys only as ciphertext. |
| `optional_host_permissions` | Not granted at install. Requested only when you save an API endpoint, for that endpoint's host (`https://<hostname>/*`, or `http://localhost/*` / `http://127.0.0.1/*`); removed when you leave it. |

No host permissions are granted at install and no `contextMenus` permission is
requested; the only host access comes from optional API mode.

## Limits

- **Page size:** captured text is capped at **60,000 raw characters**
  (`Part of page · N of M chars` beyond that). Within the cap, pages are read as
  ordered **~8,000-character chunks**: Ask selects relevant chunks or scans
  them, summaries map-reduce, and MCQ/Auto selects per question. Long pages take
  longer and excerpt answers are marked partial.
- **Accuracy and routing:** local models can be wrong. Quiz-only pages use model
  knowledge (recall-first: options hidden, then matched back). Ask picks page
  vs. general with deterministic rules, not a second model call, so short or
  ambiguous questions can go the wrong way. Benchmarks are samples only.
- **Modes and extraction:** Minimal mode is MCQ-only, one icon answer at a time,
  needs a readable page, and shows only short answers; `[` / `]` work after an
  icon click in that tab. Extraction covers numbered question blocks with
  lettered options or short-answer markers plus ARIA radio/checkbox groups
  (Google Forms-style), up to 40 questions and 6 options each; unnumbered
  layouts, native radios without ARIA roles, and iframes may be missed.
- **Restricted pages and Google Docs:** browser-internal pages (`chrome://`,
  `brave://`, `edge://`, `vivaldi://`, `opera://`, extension pages) and PDF
  viewers show `Can't read this page.` Ask still answers general questions;
  MCQ/Auto are disabled. Google Docs use the tab's text export (`/u/N/`
  preserved); the signed-in success path and real sign-in redirect are not yet
  browser-tested.
- **Storage and size:** history allows 15 pages, 24 messages per page, 4,000
  characters per message; Ask includes up to the last 3 complete Ask pairs with
  the same route. Bundled builds carry all three models (5.63 GB in `dist/`);
  download-once builds are ~35 MB plus the weights you load.
- **API mode:** replies come from your provider and are subject to its accuracy,
  availability, rate limits, privacy practices, and billing. Only
  OpenAI-compatible `/chat/completions` endpoints work (`https://` or loopback
  `http://` for custom URLs). Each successful **Save** sends a small test that
  may count toward quota. Remembered keys are not an OS vault.
- **Manual checks remaining:** Chromium browsers other than Brave and Chrome for
  Testing; Windows, Linux, Edge, Vivaldi, Opera, and Chromium; local recovery
  paths (verified only in isolated headless Brave with temporary test-only
  hooks, not a physical GPU reset or no-adapter machine); and the Windows
  installer `.cmd`, PowerShell 5.1, clipboard/browser launch, and **Load
  unpacked** on a physical PC. Full evidence:
  [docs/TECHNICAL.md](docs/TECHNICAL.md#verified-status).

## Troubleshooting

- **WebGPU unavailable / `No compatible GPU found`:** local models need WebGPU
  — use a recent Brave, Chrome, or Edge build and check `brave://gpu`,
  `chrome://gpu`, or `edge://gpu`. Qumo already retries default and low-power
  adapters; enable hardware acceleration, update your GPU driver, restart the
  browser, and try **Qwen3 1.7B**, **Retry**, or **Run on → API** (API mode
  needs no WebGPU).
- **First load is slow:** download-once builds download weights once (2.38 GB /
  2.27 GB / 980 MB); bundled builds copy `dist/models/<modelId>/` into the
  browser cache on first load. Later opens use the cache. If a cached entry is
  missing, press **Retry** (in a bundled build with **Source** set to **Download
  once**, switch to **Bundled** first).
- **`ModelNotLoadedError`, `Object has already been disposed`, or unloaded
  model:** Qumo detects these and device-lost errors, reloads the cached model
  in a fresh worker, and retries once while **Stop** stays available. If
  recovery fails, click **Retry**, update your GPU driver, or try **Qwen3 1.7B**
  / **Run on → API**.
- **Popup looks old or blank after rebuilding:** run `npm run build`, click
  **Reload** on the extensions page, and reopen the popup.
- **`Can't read this page.` / `Not in the page.`:** switch to a normal web page
  (internal pages and PDF viewers cannot be read). If the context line says
  `Part of page`, the page exceeded 60,000 characters; try including a few words
  from the page and check the context tooltip's chunk count. **Read again**
  rereads the page; **Clear** deletes its thread.
- **Minimal mode or shortcuts misbehave:** press `Alt+Shift+Q` (`⌥⇧Q`) to toggle
  Minimal mode and `Alt+Shift+P` (`⌥⇧P`) to open the popup from a normal page;
  assign shortcuts at `brave://extensions/shortcuts`,
  `chrome://extensions/shortcuts`, or `edge://extensions/shortcuts`. On Chromium
  before 127 shortcuts may not open the popup; Qumo still leaves Minimal mode so
  the next toolbar click opens it.
- **Icon-only mode shows `!` or `0`:** a red `!` badge with a `?` icon means
  the page could not be read or the model errored; `0` means no MCQs were
  found. Click the icon again to retry; the tooltip explains the state.
- **API key and connection issues:** `API key needed` means the memory-only key
  was cleared when the browser closed — set **Run on** to **API**, paste the key
  (check **Remember key on this device** to keep it), and press **Save**.
  `Saved, but the connection test failed: …` means the tiny `Reply with OK.`
  test failed: `401`/`403` usually means a wrong key/token or missing permission,
  `404` a wrong model/URL, `429` rate limiting, and `Could not reach` or a
  timeout points to the URL, network, or host permission. Fix the field and
  press **Save** again. For `API error 401`/`403`/`404`/`429`, re-check the key
  (for Cloudflare, token permissions and Account ID), model name (and base URL
  for Custom API), or wait if rate-limited. For Ollama origin errors, see the
  note under [Optional API mode](#optional-api-mode).
- **Windows installer:** `'node' is not recognized` means you ran a source
  build; use the release zip or `install-windows.cmd`. The installer's
  `y`/`yes` prompt is intentional (`-Yes` skips it); anything else cancels with
  no changes. If the file came from a zip, right-click → Properties →
  **Unblock** first; if PowerShell is restricted, run `powershell.exe
  -NoProfile -ExecutionPolicy Bypass -File scripts\install-windows.ps1`.
  `No download-once zip asset...` means the release API was unavailable or
  rate-limited: download the latest zip from
  https://github.com/wert-coder/Qumo/releases/latest and pass it with
  `install-windows.cmd -ZipFile`, or set `GITHUB_TOKEN`. `The folder already
  exists and is not a Qumo install` means choose a new folder with
  `-InstallDir "D:\Apps\Qumo"`. Details:
  [Windows installer reference](docs/TECHNICAL.md#windows-installer-reference).
- **`Manifest file is missing or unreadable`:** select the folder that directly
  contains `manifest.json` (`dist\` for source builds, or
  `%LOCALAPPDATA%\Programs\Qumo` / the extracted release folder), not its parent.

## Acceptable use and disclaimer

**Use Qumo only for lawful, permitted purposes.** It is meant for reading pages
you are allowed to read and asking questions you are allowed to ask. Do not use
Qumo to cheat on exams, graded assessments, or competitions; violate a school's,
employer's, competition's, or website's rules; bypass paywalls, access controls,
or copyright; deceive anyone; or for any other unethical or unlawful purpose.
If a page, course, or service does not allow automated reading or AI
assistance, do not use Qumo on it. You are responsible for checking every
answer — local models can be wrong.

**By installing, loading, or using Qumo, you agree to this disclaimer and use
Qumo entirely at your own risk.** If you connect an API provider, you are also
responsible for complying with that provider's terms and for any fees it
charges. You — not the creator, maintainers, or any
other person — are solely responsible for how you use Qumo, the questions you
ask, the answers you receive, and any decision, consequence, loss, or damage
that follows. To the fullest extent permitted by law, the creator and every
other contributor, distributor, or third party are released from all
responsibility and liability arising from Qumo or its use, and provide Qumo
“as is” without warranties of any kind. If you do not agree, do not install,
load, or use Qumo.

Qumo is an independent project and is not affiliated with or endorsed by Brave,
Google, Microsoft, Hugging Face, Alibaba, Qwen, or WebLLM. This plain-language
notice is not legal advice.

## License

Qumo's own code is released under the [MIT License](LICENSE). You may use,
modify, and share it, including commercially, with attribution and without
warranty.

Built extension packages also include the bundled `@mlc-ai/web-llm` library
under its Apache License 2.0; see
[third-party notices](THIRD_PARTY_NOTICES.md). Model weights downloaded from
Hugging Face are governed by each model's own license.

## Documentation

[`docs/TECHNICAL.md`](docs/TECHNICAL.md) — architecture, verified status, API
and key-store details, builds, and installer reference ·
[`docs/PROGRESS.md`](docs/PROGRESS.md) — test evidence and manual checks ·
[`docs/DECISIONS.md`](docs/DECISIONS.md) — design choices ·
[`docs/PLAN.md`](docs/PLAN.md) — roadmap ·
[`CHANGELOG.md`](CHANGELOG.md) — user-visible changes.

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
  <img alt="168 unit tests passing" src="https://img.shields.io/badge/tests-168_passing-15803d?style=flat-square">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-475467?style=flat-square"></a>
</p>

**Qumo is a minimal extension for Brave, Chrome, Edge, and other Chromium
browsers that reads the page you're on and answers questions about it with a
small language model running locally via WebGPU — or, optionally, with an API
model you configure.** Click the pinned toolbar icon to ask in a compact popup,
or click **Minimal** in the header (or press `Alt+Shift+Q` / `⌥⇧Q`) to switch
to icon-only mode and get multiple-choice answers right on the icon — no window
to open. Local mode needs no account, API key, backend, or telemetry; optional
API mode sends page text and questions only to the endpoint you choose.

> **Status:** early `v0.12.3`, tested on Apple Silicon macOS with WebGPU in
> Brave and Chrome for Testing (isolated headless profiles). Edge, Vivaldi,
> Opera, Chromium, Windows, and Linux use the same Chromium engine but are
> not independently verified. The v0.12.2 GPU resilience paths were verified
> in isolated headless Brave on macOS with a real cached Qwen3.5 4B WebGPU
> model and temporary test-only worker hooks: when WebLLM's high-performance
> adapter request returned null, the worker fell back to the default adapter
> and loaded Ready; when every adapter request returned null, the popup showed
> the short no-compatible-GPU message with Retry and no worker was left
> running; when the first worker load threw `Object has already been
> disposed`, Qumo retried in a fresh worker and loaded Ready; and when the
> first local streaming call threw `Object has already been disposed`, Qumo
> replaced the worker, reloaded the cached model, retried once, and appended
> the answer once with **Stop** available. The v0.12.1 unload path is covered
> by the same recovery flow. A physical Windows GPU-driver reset or a real
> Windows machine with no usable adapter is still a manual check. API mode —
> including the Cloudflare Workers AI preset, the background-owned key store,
> v0.10 key migration, the v0.12.3 GLM-4.7 Flash request shape and saved-default
> migration, and the post-save connection test — was verified in isolated
> headless Chrome for Testing against a local mock server with a temporary
> test-only host permission; connecting a real provider and allowing the
> optional host permission from a normal browser profile are still manual
> checks. The `Alt+Shift+P` shortcut is registered in the manifest and opens
> the popup through `chrome.action.openPopup` in isolated headless browsers; a
> physical keypress is still a manual check. The Windows release zip, no-Node
> `install-windows.cmd` (PowerShell, with an explicit consent prompt before
> any download or write), source-build helper, and zip packager are implemented
> and their testable parts were exercised on macOS; a run on a physical
> Windows PC is still pending. Benchmarks below are sample results from fixed
> test pages, not a guarantee of accuracy on unseen questions. See
> [Limits](#limits).
>
> **Use responsibly:** Qumo is for lawful, permitted use only. See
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

- **Native toolbar popup** — compact 360 px popup with a calm monochrome
  light/dark interface, a collapsible settings panel with a **Run on**
  (**On-device** / **API**) toggle and single-line Model (plus Source when the
  selected model is bundled, and Provider only in API mode) rows, and streaming
  replies. A **Minimal** button in the header switches to
  icon-only mode in one click and closes the popup. Press `Alt+Shift+P`
  (`⌥⇧P` on macOS) to open Qumo from any page; in Minimal mode it leaves
  icon-only mode and opens the popup directly.
- **Reads the page automatically** — uses selected text if present, otherwise
  the visible page text (Google Docs go through their text export). A context
  line shows exactly what was read.
- **Ask** — get a short, grounded answer about the page. Missing page facts
  return `Not in the page.` Clear general questions are answered briefly from
  the model's own knowledge.
- **MCQ** — one click answers multiple-choice questions as
  `number. letter. option — short reason` (for example `1. B. Mars — …`), or
  `number. Unsure` when the page doesn't support an answer. Works with numbered
  question blocks and Google Forms-style ARIA radio/checkbox groups.
- **Minimal icon-only MCQ mode** — click **Minimal** in the popup header (or
  press `Alt+Shift+Q` / `⌥⇧Q`) and the Qumo icon itself becomes the answer
  sheet: the icon shows the option letter, the badge shows the question number,
  and the tooltip shows the full short answer. Click the icon for the next
  answer or press `[` / `]` in the page for previous/next — no popup or
  right-click menu opens. Each tab keeps its own position, and `Alt+Shift+P`
  (`⌥⇧P`) leaves Minimal mode and opens the popup.
- **Auto** — answers every question found on the page (multiple-choice,
  fill-in-the-blank, short-answer) in page order.
- **Three local models** — **Qwen3.5 4B** (default, best accuracy), **Qwen3 4B**
  (faster), and **Qwen3 1.7B** (lightweight). Click the model button beside the
  mode pills to switch; the choice is remembered.
- **Optional API mode** — open the settings panel, set **Run on** to **API**, and
  choose **OpenAI**, **Cloudflare Workers AI**, **OpenRouter**, **Groq**,
  **Ollama (local)**, or a **Custom API** OpenAI-compatible endpoint. Page text
  and questions are sent only to that host, and host access is requested at
  runtime for that endpoint alone. API keys are memory-only by default
  (`chrome.storage.session`, cleared when the browser closes) or optionally
  remembered as AES-GCM ciphertext on this device; the plaintext key is never
  written to extension `localStorage` or `chrome.storage.local`. Pressing
  **Save** sends a tiny test prompt to confirm the endpoint, key, and model;
  success posts a green notice telling you what to do next, while a failure
  keeps the settings saved and shows the error in the open panel. On-device
  stays the default. See [Optional API mode](#optional-api-mode).
- **Bundled or download-once weights** — bundled builds copy model files into
  the browser's cache on first load with no network access; download-once
  builds fetch from Hugging Face once and cache locally.
- **Stays warm** — the model lives in an extension offscreen document, so it
  stays loaded when the popup closes and answers finish in the background.
- **Recovers from a dropped local model** — if WebLLM reports the model is not
  loaded or its GPU runtime was disposed after a Windows WebGPU device loss,
  Qumo replaces its worker, reloads the cached model, and retries the
  interrupted question once, showing reload progress instead of failing with
  `ModelNotLoadedError` or `Object has already been disposed`. A model load
  that fails with a recoverable GPU error also retries once in a fresh worker.
  When the high-performance WebGPU adapter is unavailable, the worker falls
  back to the default and then low-power adapter, and if no adapter works the
  popup shows a short actionable error with **Retry** and API mode guidance.
- **Per-page history** — conversations are saved locally per page. **Clear**
  removes the current page's thread; **Stop** keeps the partial reply.
- **Easy install (including Windows)** — download the ready-to-load
  `qumo-v<version>-download-once.zip` from GitHub Releases, or on Windows
  double-click `install-windows.cmd` (no Node.js). It explains where it will
  install and where it will download from, and changes nothing until you type
  `y` at the confirmation prompt (pass `-Yes` for unattended terminal runs);
  then it unpacks into `%LOCALAPPDATA%\Programs\Qumo`, copies the path, and
  opens the extensions page. See [Install](#install).
- **Chromium browsers** — works in Brave, Google Chrome, Microsoft Edge,
  Chromium, Vivaldi, and Opera. Shortcut hints and engine messages adapt to the
  browser you are using. See [Supported browsers](#supported-browsers).

## Models

| Model | Best for | Weights | Speed\* | Fixed-quiz snapshot\* |
| --- | --- | --- | --- | --- |
| **Qwen3.5 4B** (default) | Best accuracy | ~2.27 GB | ~6.5–7.4 tok/s | 30/30 science quiz · 30/30 mixed benchmark |
| **Qwen3 4B** | Faster answers | ~2.17 GB | ~13–16 tok/s | 30/30 science quiz · 27/30 mixed benchmark |
| **Qwen3 1.7B** | Lightweight | ~934 MB | ~29 tok/s | 24/30 science quiz |

\* 30-question tests on fixed pages with recall-first quiz answering, measured on
an 8 GB Apple Silicon Mac. These are sample results, not an accuracy guarantee.
Check important answers.

## Requirements

- A Chromium browser with WebGPU enabled: Brave, Google Chrome, Microsoft Edge,
  Chromium, Vivaldi, or Opera. Tested in Brave and Chrome for Testing on Apple
  Silicon macOS; Windows 10/11, Linux, Edge, Vivaldi, and Opera are not yet
  independently verified. API mode does not need WebGPU.
- Firefox and Safari are not supported (see
  [Supported browsers](#supported-browsers)).
- Optional for API mode: an OpenAI-compatible API such as OpenAI, Cloudflare
  Workers AI, OpenRouter, Groq, a local Ollama server, or a custom endpoint.
- Node.js 20+ (tested with Node 24) only for source builds and
  `npm run install:local`; the release zip and Windows `install-windows.cmd`
  need no Node.js.
- Disk: ~11 GB free for a fully bundled build with all three models (~5.4 GB
  in `dist/` plus ~5.4 GB when the browser copies them into its cache), or
  ~33 MB for a download-once build plus the weights of the models you load.
- GPU memory: roughly 4 GB for a 4B model, roughly 1.4 GB for Qwen3 1.7B.

## Supported browsers

Qumo is a Chromium Manifest V3 extension. It relies on Chromium's offscreen
document API (to keep WebGPU models loaded) and standard `chrome.*` extension
APIs, so **Firefox and Safari are not supported**.

| Browser | Status |
| --- | --- |
| **Brave** | Primary target; tested on Apple Silicon macOS with WebGPU (isolated headless and normal-profile checks). |
| **Google Chrome** | Tested with Chrome for Testing 159 on macOS in isolated headless profiles: loads unpacked, popup captures the page, local WebGPU Qwen3.5 4B loads and answers, and API mode returns a mock reply. |
| **Microsoft Edge** | Same Chromium engine; not independently tested. Browser-aware hints use `edge://extensions` and `edge://extensions/shortcuts`. |
| **Chromium, Vivaldi, Opera** | Same Chromium engine; not independently tested. Browser-aware hints use each browser's own extensions and shortcuts pages (`chrome://`, `vivaldi://`, or `opera://`). |
| **Firefox, Safari** | Not supported (no Chromium offscreen document API). |

## Install

Qumo is an unpacked Manifest V3 extension. Pick whichever install path is
easiest; all end with the extension loaded from a folder in your Chromium
browser.

### Option A — Ready-to-load zip (easiest; no Node.js)

1. Open [GitHub Releases](../../releases/latest) and download
   `qumo-v<version>-download-once.zip` (~33 MB).
2. Extract the zip (on Windows: right-click → **Extract All**).
3. Open your browser's extensions page: `brave://extensions` in Brave,
   `chrome://extensions` in Chrome, `edge://extensions` in Edge,
   `vivaldi://extensions` in Vivaldi, or `opera://extensions` in Opera.
4. Turn on **Developer mode**.
5. Click **Load unpacked** and select the extracted folder that directly
   contains `manifest.json`.
6. Pin **Qumo** to the toolbar.

The release zip is a **download-once** build: no model weights are bundled, so
the browser fetches the local model from Hugging Face the first time you use it
(Qwen3.5 4B by default, ~2.27 GB) and caches it. Optional API mode works right
away without downloading a local model.

### Option B — Windows one-click installer (no Node.js)

Needs Windows 10 or 11 (Windows PowerShell 5.1 is built in). No administrator
rights and no Node.js are needed.

1. Download this repository (`Code` → `Download ZIP`) and extract it, or clone
   it if you already use Git.
2. Double-click **`install-windows.cmd`** in the repository folder. If you
   prefer a terminal, open Command Prompt in that folder and run
   `install-windows.cmd` instead.
3. The installer first explains what it will do: the target folder
   (`%LOCALAPPDATA%\Programs\Qumo` by default), where the zip will come from
   (GitHub Releases, a local `-ZipFile`, or an authenticated request), and the
   next steps. It changes nothing and makes no download until you type `y`
   (`yes`) at the confirmation prompt. Anything else cancels with
   `Setup cancelled. Nothing was changed.` and exit code 0.
4. After you confirm, it asks GitHub for the latest release, downloads
   `qumo-v<version>-download-once.zip` (~33 MB) (or uses a `-ZipFile` you
   passed), verifies its SHA-256 digest when GitHub publishes one, and
   extracts it to `%LOCALAPPDATA%\Programs\Qumo`.
5. It copies that folder path to your clipboard and tries to open an installed
   Chromium browser (your default browser if it is Brave, Chrome, Edge,
   Chromium, Vivaldi, or Opera; otherwise the first one it finds) at that
   browser's extensions page.
6. On the extensions page, turn on **Developer mode**, click **Load unpacked**,
   paste the path (or choose `%LOCALAPPDATA%\Programs\Qumo`), and pin
   **Qumo**.

This installs the **download-once** build: no model weights are included, and
the browser downloads Qwen3.5 4B (~2.27 GB) on first use and caches it.

Chromium does not let extensions, scripts, or administrators silently install
an unpacked extension or turn on Developer mode — that final **Load unpacked**
confirmation is always yours. The installer therefore avoids UAC/admin prompts
and automates everything it safely can.

Options (from Command Prompt in the repository folder):

```bat
install-windows.cmd -InstallDir "D:\Apps\Qumo"   # choose another unpacked folder
install-windows.cmd -ZipFile "%USERPROFILE%\Downloads\qumo-v<version>-download-once.zip"
install-windows.cmd -Yes                         # skip the y/yes confirmation prompt (unattended terminal runs)
install-windows.cmd -NoOpen                      # skip opening the extensions page
```

The confirmation prompt is shown on every interactive run regardless of the
options; `-Yes` is the explicit opt-out for scripted or unattended terminal
runs. Cancelling at the prompt leaves the machine untouched (no download, no
folder created or changed).

If the repository is private, GitHub's anonymous release API returns 404. Either
make the repository public, or download the release zip through a signed-in
browser and pass it with `-ZipFile`, or set `GITHUB_TOKEN` to a token that can
read releases (`set GITHUB_TOKEN=...` in Command Prompt) before running the
installer.

Re-run `install-windows.cmd` to update an existing Qumo folder in place. For
an offline bundled build (model weights on disk, Node.js 20+), use
`npm run install:local -- --models default` (or `all` / `none`) or the manual
build in Option C. `scripts/install.mjs` remains the cross-platform
source-build helper.

### Option C — Manual build (macOS, Linux, or Windows)

macOS / Linux:

```sh
git clone https://github.com/wert-coder/Qumo.git
cd Qumo
npm install
npm run model:download -- all   # fetch all three models (~5.4 GB)
npm run build
```

Windows (PowerShell or Command Prompt — the same commands work):

```powershell
git clone https://github.com/wert-coder/Qumo.git
cd Qumo
npm install
npm run model:download -- all
npm run build
```

Then load `dist/`:

1. Open your browser's extensions page (`brave://extensions`,
   `chrome://extensions`, `edge://extensions`, or the equivalent in another
   Chromium browser).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select the `dist/` folder.
4. Pin **Qumo** to the toolbar.

After changing code, run `npm run build` and click **Reload** for Qumo on the
extensions page.

<details>
<summary>Smaller and single-model builds, packaging, and Windows shell syntax</summary>

```sh
# Bundle only the default model (Qwen3.5 4B, ~2.27 GB)
npm run model:download
npm run build

# Bundle one specific model by ID
npm run model:download -- Qwen3-4B-q4f16_1-MLC
npm run build

# Download-once build: no bundled weights (~33 MB)
QUMO_BUNDLE_MODEL=0 npm run build

# Package dist/ into release/qumo-v<version>-<download-once|bundled>.zip
npm run package
```

`QUMO_BUNDLE_MODEL=0 npm run build` is POSIX shell syntax. On Windows use
`$env:QUMO_BUNDLE_MODEL="0"; npm run build` in PowerShell or
`set "QUMO_BUNDLE_MODEL=0" && npm run build` in Command Prompt.

The first build downloads the pinned WebAssembly runtimes for all three models
(~7.7 MB, ~6.9 MB, ~6.6 MB) into the gitignored `vendor/` folder and verifies
their SHA-256. With a bundled build, a model's files are copied into the
browser's cache the first time it loads with no network access. With a
download-once build, weights are downloaded from Hugging Face on first load and
cached locally. `QUMO_BUNDLE_MODEL=1` requires every model folder to be complete.

`npm run package` validates `dist/` and writes a stored ZIP (using ZIP64 when
sizes need it) to the gitignored `release/` folder. Extract it and load the
extracted folder as unpacked. GitHub release assets use the download-once zip
because bundled zips exceed GitHub's per-file asset limit; create bundled
builds locally with the installer or manual commands.

</details>

## Guide: how to use Qumo

### Quick start

1. Install Qumo (see [Install](#install)) and pin **Qumo** to the toolbar.
2. Open a normal web page — not a `brave://`, `chrome://`, extension, or PDF
   page.
3. Click the pinned **Qumo** icon. The popup reads the page, shows what it
   captured in the context line, and loads the local model. The first load
   shows progress; later opens are fast.
4. Pick what you want to do:

| I want to… | Mode | What to do |
| --- | --- | --- |
| Ask about this page or a general question | **Ask** | Type a question and press **Enter** or **Ask**. Use `Shift+Enter` for a new line. |
| Solve the multiple-choice questions on the page | **MCQ** | Click **MCQ**. Answers arrive automatically as `number. option — short reason`, or `Unsure` if the page does not support an answer. |
| Solve every question found on the page | **Auto** | Click **Auto**. Multiple-choice, fill-in-the-blank, and short-answer questions are answered in page order. |
| Get MCQ answers with no popup | **Minimal** | Click **Minimal** in the popup header (or press `Alt+Shift+Q` / `⌥⇧Q`). The popup closes and MCQ answers appear on the toolbar icon; see [Icon-only MCQ mode](#icon-only-mcq-mode). |
| Change model or source | Settings panel | Click the model button beside the mode pills, then pick **Qwen3.5 4B**, **Qwen3 4B**, or **Qwen3 1.7B**. In bundled builds, **Source** switches **Bundled / Download once** when the selected model is bundled. |
| Use a hosted or self-hosted API model | Settings panel | Click the model button, set **Run on** to **API**, choose OpenAI, Cloudflare Workers AI, OpenRouter, Groq, Ollama (local), or Custom API, then enter the model and key and press **Save**. See [Optional API mode](#optional-api-mode). |
| Open Qumo with the keyboard | Shortcut | Press `Alt+Shift+P` (`⌥⇧P` on macOS) from any normal page. In **Minimal** mode this leaves icon-only mode and opens the popup. `Alt+Shift+Q` (`⌥⇧Q`) toggles Minimal mode. Change or reassign shortcuts at your browser's shortcut page (`brave://extensions/shortcuts`, `chrome://extensions/shortcuts`, `edge://extensions/shortcuts`). |

### Step-by-step in the popup

1. Open a page. Optionally select text first to ask about the selection instead
   of the whole page.
2. Click the pinned **Qumo** icon, or press `Alt+Shift+P` (`⌥⇧P` on macOS) to
   open Qumo from the keyboard. The popup reads the page and loads the model.
   The first load shows progress; later opens are fast.
3. **Ask:** type a question and press **Enter** or **Ask** (`Shift+Enter` for a
   new line). The reply streams in with token, speed, and time stats.
4. **MCQ / Auto:** click the mode pill. Answers appear automatically in the
   same page thread. Use **Answer** to rerun the current mode after the page
   changes.
5. **Switch models:** click the model button beside the mode pills to open the
   settings panel. Keep **Run on** on **On-device** to use the local models; in
   a bundled build, the **Source** row switches **Bundled** / **Download once**
   for the selected model when it is bundled. Switching reloads the model; your
   chat thread stays intact. To use an API model instead, set **Run on** to
   **API** and configure a provider.
6. Press **Stop** during a long answer to keep the partial reply. Use **Read
   again** after changing the page or selection, and **Clear** to remove the
   page's history.
7. Close the popup with `Esc` or by clicking elsewhere. The model stays loaded,
   and any answer in progress finishes in the background.

### Icon-only MCQ mode

<p align="center">
  <img src="docs/assets/screenshot-models.png" width="240" alt="Qumo settings panel with the Minimal button in the header and the shortcut hint at the bottom">
</p>

Prefer no popup at all? Click **Minimal** in the popup header to switch to
icon-only mode; the popup closes, and the choice is remembered. You can also
press `Alt+Shift+Q` (`⌥⇧Q` on macOS) to toggle Minimal mode from anywhere. The
Minimal button is disabled while Qumo is still capturing the page or answering,
and the shortcut hint at the bottom of the settings panel shows your current
keys.

- **Click the Qumo icon on a quiz page.** No popup opens. While the model loads
  or solves, the badge shows `…`; as answers arrive the icon changes to the
  option letter (`A`–`F`, or `?` for `Unsure` / `Not in the page.`) and the
  badge shows the question number. Hover the icon for the question position,
  answer text, and reason.
- **Move between answers without any UI.** Click the icon to advance (it wraps
  after the last answer), or press `[` for previous and `]` for next in the
  page. The bracket keys are ignored while you are typing in a text field,
  dropdown, or textarea. Each tab keeps its own position; a tab on the same page
  reuses the saved MCQ answer from that page's thread instead of solving again.
- **States at a glance.** A plain Qumo icon means the tab has no active
  session; badge `0` means no MCQs were found; a red `!` with a `?` icon means
  the page could not be read or the model failed; a `…` badge shows progress.
  Navigating a tab clears its compact session and icon.
- **Return to the popup.** Press `Alt+Shift+P` (`⌥⇧P`) to leave Minimal mode
  and open the popup directly, or press `Alt+Shift+Q` again to leave Minimal
  mode; the next click on the Qumo icon then opens the normal popup. If either
  shortcut is not assigned in your browser, set it at the browser's extension
  shortcuts page (`brave://extensions/shortcuts`,
  `chrome://extensions/shortcuts`, `edge://extensions/shortcuts`, or the
  equivalent).

Icon-only mode answers multiple-choice questions only. For Ask, Auto, or chat
history, leave Minimal mode and use the popup.

### Optional API mode

Qumo is local by default. If you prefer a hosted or self-hosted model — for
example on a machine without WebGPU, or when you want a larger model — you can
connect an OpenAI-compatible API. Qumo still has no server of its own and loads
no remote code; the extension talks directly to the endpoint you configure.

<p align="center">
  <img src="docs/assets/screenshot-api.png" width="240" alt="Qumo API settings with Run on set to API and Provider set to OpenAI">
</p>

| Run on → Provider | Endpoint used | Default model | API key |
| --- | --- | --- | --- |
| **On-device** (default) | None — runs locally via WebGPU | Qwen3.5 4B / Qwen3 4B / Qwen3 1.7B | Not needed |
| **API → OpenAI** | `https://api.openai.com/v1` | `gpt-4o-mini` | Required |
| **API → Cloudflare Workers AI** | `https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1` | `@cf/zai-org/glm-4.7-flash` | Required (Workers AI token) |
| **API → OpenRouter** | `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini` | Required |
| **API → Groq** | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` | Required |
| **API → Ollama (local)** | `http://localhost:11434/v1` | `qwen3:4b` | Not used |
| **API → Custom API** | Any base URL you enter (must be `https://`, or `http://` on `localhost` / `127.0.0.1`) | Any model name | Optional |

To set it up:

1. Click the model button beside the mode pills to open the settings panel.
2. Under **Run on**, choose **API**. The panel reveals **Provider**, **Model**,
   **API key** (and **Endpoint** for Custom API, **Account ID** for Cloudflare
   Workers AI), the **Remember key on this device** checkbox, and **Save**.
3. Pick a **Provider** and enter the **Model** name. For **Cloudflare Workers
   AI**, paste your 32-character Account ID and a Workers AI API token; Qumo
   derives the endpoint and prefills the default
   `@cf/zai-org/glm-4.7-flash` model (which you can replace with another
   `@cf/...` model). For **Custom API**, enter the **Endpoint**
   base URL, for example `https://my-host/v1`. Enter your **API key** when the
   provider needs one; **Ollama (local)** does not use a key. Leave **Remember
   key on this device** unchecked for a memory-only key that is cleared when
   the browser closes, or check it to keep the key encrypted on this device
   across restarts.
4. Press **Save**. Qumo stores the key, asks for permission to access that
   host, and then tests the connection with a tiny real request
   (`Reply with OK.`, capped at 16 output tokens, with no page text). Your
   browser may ask for host permission — Qumo requests it only for the
   endpoint you entered (`https://<hostname>/*`, or `http://localhost/*` /
   `http://127.0.0.1/*`) and only at this point. While saving and testing,
   the panel stays open and shows `Saving…`, then `Saved. Testing <provider>
   connection…`, with the button reading **Testing…**.
   - **If it works:** the panel closes and a green notice appears:
     `Connected to <provider>. Type a question below, or choose MCQ or Auto.`
   - **If it fails:** your settings are still saved, the panel stays open,
     and it shows `Saved, but the connection test failed: <error>`. Fix the
     key, model, or host permission and press **Save** again. If you deny the
     browser's permission prompt, Qumo shows a notice and you can press
     **Save** again to allow it.
5. Ask, MCQ, Auto, and **Minimal** icon-only mode now use the API model. The
   model button shows the model name and the popup shows `API · <model>`.
   **Stop** cancels a streaming reply. Reopen the settings panel any time to
   see whether the saved key is memory-only or remembered: a green line reads
   `Saved token: memory-only, clears when the browser closes.` or `Saved
   token: remembered and encrypted on this device.` (or `key` for non-Cloudflare
   providers), and the key field placeholder reads
   `Saved token — leave blank to keep` (`Saved key — leave blank to keep`
   outside Cloudflare). The key itself is never shown again.
6. To go back, choose **On-device** under **Run on**. It applies immediately,
   clears the stored API key, removes the old endpoint's host permission, and
   reloads the local model. Switching back to **API** remembers the last
   provider you selected.

Things to know:

- **What leaves your machine:** when you press **Save** in API mode, Qumo sends
  a tiny connection-test prompt (`Reply with OK.`, capped at 16 output tokens,
  with no page text) so it can confirm the endpoint, key, and model actually
  work; this counts as a normal provider request. After that, while API mode is
  active, the page text (or selection) Qumo captures, your question, and recent
  chat context for that page are sent to the endpoint shown in the panel. The
  panel spells this out, for example
  `Page text and questions are sent to api.openai.com.` Qumo itself receives
  nothing.
- **API key storage:** Qumo's background service worker owns the key store;
  the plaintext key is never written to extension `localStorage` or
  `chrome.storage.local`, and after saving it is never shown back in the popup
  (the popup only reports whether a saved key exists). By default a key is
  memory-only: it lives in `chrome.storage.session` and the browser clears it
  when it closes. With **Remember key on this device** checked, the key is
  encrypted with AES-256-GCM bound to the provider and endpoint and stored as
  ciphertext in `chrome.storage.local`; the non-extractable wrapping key lives
  in the extension's IndexedDB. Only the offscreen engine page can load the
  plaintext key, and only when its provider and endpoint match the saved API
  settings. Leaving the key blank when changing the model name for the same
  endpoint keeps the saved key; changing providers or the custom endpoint
  requires a key again when the provider needs one. If a memory-only key is
  gone after the browser restarts, the popup shows `API key needed` and
  disables Ask/MCQ/Auto mode starts and Minimal runs until you enter the key
  again; a save that fails validation leaves the existing key untouched.
  Keys saved by v0.10 or earlier in the offscreen page's `localStorage` are
  moved into the key store on first start and removed from `localStorage`.
  Remember that anyone with access to your browser profile or device can use
  a remembered key while the extension is loaded; this is not an OS-level
  password vault.
- **Ollama (local):** start Ollama yourself and pull the model you name
  (`ollama pull qwen3:4b`). It listens on `http://localhost:11434/v1` by default.
  If Ollama rejects the browser origin, allow extensions before starting it,
  for example `OLLAMA_ORIGINS=chrome-extension://* ollama serve`. On Windows
  PowerShell set `$env:OLLAMA_ORIGINS="chrome-extension://*"` before
  `ollama serve`.
- **Cloudflare Workers AI:** choose the **Cloudflare Workers AI** provider
  under **Run on → API**, paste your 32-character Account ID from the
  Cloudflare dashboard, and use a Workers AI API token as the API key. The
  panel derives the OpenAI-compatible endpoint
  `https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1`; the
  default model is `@cf/zai-org/glm-4.7-flash` (GLM-4.7 Flash, 131,072-token
  context), replaceable with any other `@cf/...` model. The panel prefills the
  default model and notes
  `Default is GLM-4.7 Flash; change Model only for another @cf/... model.`
  Pressing **Save** tests the Account ID, token, and model together; a wrong
  Account ID is rejected before saving, and a wrong token or model name is
  reported by the connection test. In the Cloudflare dashboard, the **Use REST API**
  token template creates a suitable token, or create an API token manually
  with **Workers AI - Read** and **Workers AI - Edit** (or the permissions the
  chosen model requires). Tokens are shown once, so paste it into Qumo before
  leaving that page. Workers AI includes a daily free Neurons allowance and
  may rate-limit or bill usage beyond it; some models are paid-only, so check
  Cloudflare's current pricing and your account limits. Page text and
  questions go directly to Cloudflare over TLS; Cloudflare's Workers AI
  data-usage policy says standard inference has zero data retention and is not
  used for training, while limited operational metadata (such as request size,
  token counts, and timestamps) may be retained. Qumo does not implement
  "Sign in with Cloudflare" OAuth: an Authorization Code + PKCE flow needs a
  Qumo-registered public OAuth client, a verified domain and exact redirect
  URIs, and token handling that an unpacked, serverless extension does not
  have (and a client secret cannot be hidden in shipped code). The Account ID
  + API token preset is the practical alternative. Qumo's Cloudflare request
  shape and error handling were checked against a local mock server; real
  Workers AI calls from a normal browser profile remain a manual check.
- **Cloudflare speed and model notes:** `@cf/zai-org/glm-4.7-flash` and
  `@cf/google/gemma-4-26b-a4b-it` are reasoning-capable models that think by
  default. Because Qumo asks for short, grounded answers with small output
  limits, it sends `chat_template_kwargs: { enable_thinking: false }` for those
  two models so hidden reasoning does not add latency or use up the answer
  budget; other models are sent without that field. Existing saved Cloudflare
  settings still on the old preset default
  (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`) migrate once to GLM-4.7 Flash
  when v0.12.3 starts; any other saved model is kept, and re-selecting Llama
  3.3 later also stays saved. Workers AI occasionally sends numeric tokens as
  JSON numbers in its OpenAI-compatible stream; Qumo keeps those as text so
  digits and prices do not disappear from answers. Cloudflare's model catalog,
  free allowance, and pricing change over time, so check the current model page
  and dashboard before relying on a model.
- **Custom API:** the endpoint must implement OpenAI-style
  `POST <base URL>/chat/completions` (streaming SSE or a plain JSON response).
  Only `https://` URLs, or `http://` on `localhost` / `127.0.0.1`, are accepted.

## Privacy and permissions

- **On-device by default.** In local mode, models run in a Web Worker with
  WebGPU; there is no Qumo backend, API key, analytics, telemetry, or remote
  JavaScript.
- **Optional API mode is opt-in.** Only after you choose a provider and press
  **Save** does Qumo contact that endpoint: first a tiny connection test
  (`Reply with OK.`, at most 16 output tokens, no page text), then, when you
  ask, the captured page text, your question, and recent chat context. The API
  key stays in the extension's background-owned key store (memory-only in
  `chrome.storage.session` by default, or AES-GCM ciphertext in
  `chrome.storage.local` when remembered) and is sent only in the
  `Authorization` header to that endpoint. Switching back to **On-device**
  stops API use, clears the stored key, and drops the host permission.
- **Network only for weights or your API.** Bundled builds copy local files
  into the browser's cache without contacting Hugging Face. Download-once builds
  fetch weights from Hugging Face on first use. In API mode, requests go only
  to the endpoint you configured.
- **What network observers can see in API mode.** API requests go over HTTPS
  directly to your configured host (for example `api.cloudflare.com`). Someone
  observing your network path — an ISP, Wi-Fi administrator, VPN/proxy, or
  employer — can see connection metadata such as the server name/IP, timing,
  and request/response sizes, and can tell which provider you connect to; they
  may infer an interactive AI workload from traffic patterns, but request paths,
  page text, questions, answers, and API keys are encrypted. They cannot read
  the content unless they can intercept TLS (for example a device-installed
  certificate or malware). The provider itself receives and processes the
  prompts and responses; Qumo has no server and receives nothing.
- **Installing from source.** `npm ci` downloads packages from the npm
  registry, `npm run model:download` fetches weights from Hugging Face, and the
  first build fetches the pinned WebAssembly runtimes from GitHub into the
  local `vendor/` folder. `install-windows.cmd` runs Windows PowerShell, asks
  for explicit confirmation before doing anything, then calls GitHub's release
  API and downloads the release zip from GitHub; it sends no telemetry.
  `scripts/install.mjs` and `npm run package` are local Node scripts with no
  telemetry; Qumo sends nothing else during install except those downloads.
- **Reading only on demand.** Page text is read when you open the popup, press
  **Read again**, or, in **Minimal** (icon-only) mode, click the Qumo icon on a
  page. Qumo does not add buttons or overlays, highlight content, or monitor
  browsing. Only in Minimal mode, after an icon click, Qumo installs a tiny
  invisible key listener in that tab so `[` and `]` can move between answers;
  it ignores editable fields, stops intercepting keys as soon as Minimal mode is
  switched off, and is not carried to other tabs or pages.
- **Local data.** Page text, questions, answers, settings, and chat history
  stay on your machine unless you enable API mode. History (at most 15 pages,
  24 messages each), compact usage stats, and the non-secret model, source,
  and API settings live in the offscreen document's `localStorage`; API keys
  never do. The background worker holds API keys in its key store:
  memory-only in `chrome.storage.session` (cleared when the browser closes),
  or, if you check **Remember key on this device**, AES-256-GCM ciphertext in
  `chrome.storage.local` with a non-extractable wrapping key in the
  extension's IndexedDB. The Minimal-mode setting is saved in
  `chrome.storage.local` (the selected model and source are mirrored there
  too), and per-tab answer positions live in `chrome.storage.session`. Opening
  a Google Doc fetches its text export from Google inside the tab's own
  session.

| Permission | Why it's needed |
| --- | --- |
| `activeTab` | Read the current tab only after you open the popup or use a Minimal-mode Qumo icon action. |
| `scripting` | Run the self-contained page-reading functions in that tab and, in Minimal (icon-only) mode after a click, the invisible `[` / `]` key listener. |
| `offscreen` | Keep the local model loaded, finish answers after the popup closes, and solve MCQs for Minimal mode. |
| `storage` | Remember the Minimal-mode setting and the selected model/source mirror; keep per-tab icon state and memory-only API keys in session storage; store remembered API keys only as encrypted ciphertext in local storage. |
| `optional_host_permissions` | Not granted at install. Requested at runtime only when you save an API endpoint, for that endpoint's host (`https://<hostname>/*`, or `http://localhost/*` / `http://127.0.0.1/*`). Removed when you switch back to On-device or change endpoints. |

No host permissions are granted at install and no `contextMenus` permission is
requested; Minimal mode uses an ordinary icon click plus `[` / `]` keys instead
of a right-click menu. The only host access comes from the optional API mode
above.

## How it works

Qumo is a native toolbar front end plus a local inference engine that stays
warm between clicks, with an optional direct connection to an API you choose.
Nothing is sent to a Qumo server — there isn't one.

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

1. **You trigger a read.** Opening the popup, pressing **Read again**, or — in
   **Minimal** (icon-only) mode — clicking the Qumo icon asks the extension for
   the active tab. No background scanning or page injection happens before
   that.
2. **Qumo captures the page.** It uses selected text if there is any, otherwise
   the visible page text; Google Docs go through their text export. Text is
   sliced to 60,000 raw characters for transport, normalized, kept whole up to
   that limit, then split into ordered ~8,000-character chunks at natural
   boundaries when longer, and the popup shows exactly what was captured. Page
   text is passed to the model as delimited untrusted data, never as
   instructions.
3. **It prepares the request.** **Ask** uses deterministic routing to decide
   whether a question is about the page or general knowledge, and only attaches
   the page text for page questions. On a multi-chunk page it ranks chunks by
   question-term overlap and answers from the best matching text; if nothing
   matches, it scans each chunk for a relevant fact and answers from the
   collected excerpts. Summary questions map-reduce: each chunk is summarized
   and the notes are combined into a whole-page summary. **MCQ / Auto** extract
   numbered question blocks and ARIA radio/checkbox groups (for Google
   Forms-style pages), pick the chunks relevant to each question on long pages,
   and ask the model one short question at a time. Quiz-only pages use a
   recall-first pass before matching the answer back to an option.
4. **The model answers locally — or through your API.** By default a hidden
   offscreen document owns a Web Worker running WebLLM 0.2.89 with WebGPU and a
   Qwen model. The WebAssembly runtime is bundled at build time; weights come
   from the bundled copy or are fetched from Hugging Face once and cached by
   the browser. The worker tries WebLLM's requested WebGPU adapter first, then
   the default and low-power adapters if it is unavailable. If WebLLM reports
   that the local model is no longer loaded, its GPU runtime was disposed, or
   its device was lost (for example after a Windows WebGPU device reset), Qumo
   terminates the stale worker, loads a fresh local engine, verifies it has a
   loaded model, and retries the interrupted request once; a failed load with a
   recoverable GPU error also retries once in a fresh worker. If you configure
   API mode, the
   offscreen document instead skips the local engine and sends an
   OpenAI-compatible `fetch` request (streaming SSE when the endpoint supports
   it) directly to the endpoint you saved. Either way the setup stays loaded
   after the popup closes.
5. **The answer streams back and is saved.** Replies stream into the popup
   with token, speed, and time stats. Per-page chat threads and compact usage
   stats are saved in the offscreen document's `localStorage`. **Stop** keeps
   the partial reply (and aborts an API request); **Clear** removes the current
   page's thread.
6. **Icon-only mode reuses the same engine.** Clicking **Minimal** in the popup
   header (or pressing `Alt+Shift+Q` / `⌥⇧Q`) saves the Minimal-mode setting in
   `chrome.storage.local`. The background service worker then switches the
   toolbar popup off, captures the page after an icon click, sends an MCQ run
   over the same runtime port, and paints the option letter, question-number
   badge, and tooltip per tab. A tiny invisible page listener forwards `[` and
   `]` to that worker. Plain JavaScript, HTML, and CSS are bundled by esbuild
   into `dist/`.

## Limits

- **Page size:** captured text is capped at **60,000 raw characters** for
  transport (whitespace normalization can make the captured slice shorter), so
  pages past that show `Part of page · N of M chars`. Pages within the cap are
  read as ordered **~8,000-character chunks**: Ask selects the chunks that best
  match the question or scans all chunks for a relevant fact, summaries are
  built chunk by chunk and combined, and MCQ/Auto picks the chunks relevant to
  each question. Only the chunks used for a request are sent to the model, so
  long pages and chunked summaries take longer, and answers from an excerpt
  are marked partial. The popup's context tooltip shows `Read in N chunks.`
  for multi-chunk pages.
- **Accuracy:** local models can be wrong. Quiz-only pages are answered from
  the model's own knowledge (recall-first: options are hidden while the model
  answers, then matched back). Even a perfect fixed-benchmark score is not a
  guarantee on unseen questions.
- **Minimal (icon-only) mode:** started from the **Minimal** button in the
  popup header or `Alt+Shift+Q` / `⌥⇧Q`; it shows one MCQ answer at a time on
  the toolbar icon — option letter, question-number badge, and the answer in
  the hover tooltip. It answers multiple-choice questions only (no Ask or
  Auto), needs a readable page, and cannot show long answers. `[` and `]` only
  work after an icon click in that tab and are ignored while typing in a field.
  If `Alt+Shift+Q` is not assigned by the browser, set it at your browser's
  extension shortcuts page (`brave://extensions/shortcuts`,
  `chrome://extensions/shortcuts`, or `edge://extensions/shortcuts`).
- **Question extraction:** MCQ/Auto pick up numbered question blocks with
  lettered options or clear short-answer markers, plus ARIA radio/checkbox
  groups (Google Forms-style). Unnumbered custom layouts, native HTML radio
  inputs without ARIA roles, and questions inside iframes may be missed. Up to
  40 questions and 6 options each per run.
- **Routing:** Ask decides page vs. general with deterministic rules, not a
  second model call. Very short or ambiguous questions can go the wrong way.
- **Restricted pages:** browser-internal pages (`chrome://`, `brave://`,
  `edge://`, `vivaldi://`, `opera://`, extension pages) and PDF viewers cannot
  be read and show `Can't read this page.` Ask still answers general questions
  there; MCQ and Auto are disabled.
- **Google Docs:** read through the tab's text export (`/u/N/` segments are
  preserved). Export failures and sign-in pages are reported as errors. The
  signed-in success path and a real Google sign-in redirect have not been
  browser-tested yet.
- **Bundle size:** bundled builds carry all three models (~5.4 GB in `dist/`).
  A download-once build is ~33 MB and needs network access for the first load
  of each model.
- **History:** capped at 15 pages, 24 messages per page, and 4,000 characters
  per stored message. Ask prompts include up to the last 3 complete Ask pairs
  with the same route.
- **API mode:** replies come from the provider you configured and are subject
  to its accuracy, availability, rate limits, privacy practices, and billing;
  Qumo does not verify or endorse them. Only OpenAI-compatible
  `/chat/completions` endpoints are supported, and custom endpoints must be
  `https://` or loopback `http://`. Each successful **Save** sends a small
  connection-test request (up to 16 output tokens), so it may count toward
  your provider's usage or quota. API keys are memory-only unless you opt
  in to encrypted-at-rest storage in the browser profile; anyone with access
  to that profile or device can use a remembered key while the extension is
  loaded, so it is not an OS-level password vault. Real-provider checks in
  normal Brave are still manual.
- **Browser support:** Chromium browsers only (Brave, Chrome, Edge, Chromium,
  Vivaldi, Opera); Firefox and Safari are not supported. Verified on Apple
  Silicon macOS in Brave and Chrome for Testing (isolated headless profiles);
  Edge, Vivaldi, Opera, Windows, and Linux checks are still pending.
- **Local model recovery:** if WebLLM unloads its pipeline or reports a
  disposed runtime object (for example after a Windows WebGPU device reset),
  Qumo replaces the worker, reloads the cached model, verifies it with
  `getMessage()`, and retries once; a load that fails with a recoverable GPU
  error also retries once in a fresh worker. When the high-performance WebGPU
  adapter request returns null, the worker tries the default adapter and then
  low-power before reporting that no compatible GPU was found. These paths
  were verified in isolated headless Brave on macOS with temporary test-only
  hooks for adapter fallback, no adapter, and disposed-object failures during
  load and streaming, not on a physical Windows GPU-driver reset or a real
  Windows no-adapter machine. If recovery or reload fails, the model shows a
  short error and **Retry** starts a fresh load; API mode remains available
  without WebGPU.
- **Windows install:** the release zip, no-Node `install-windows.cmd`
  (PowerShell), cross-platform source-build helper, and zip packager are
  implemented. Node unit tests cover the packager, ZIP logic, and installer
  source contracts. The extracted release zip ran in isolated headless Brave on
  macOS, and the PowerShell installer downloaded, SHA-256 verified, extracted,
  and updated Qumo on macOS with PowerShell 7.7.1; the confirmation prompt was
  exercised there under PowerShell 7.7.1 (cancel and accept). The `.cmd`
  wrapper, Windows PowerShell 5.1, clipboard/browser launch, and physical
  Windows paths have not been run on a Windows PC yet.
- **Test coverage:** browser checks used Chromium DevTools protocol on isolated
  profiles (headless Brave and Chrome for Testing) and accessibility automation
  in normal Brave, not a physical toolbar click. WebGPU speed varies by
  machine. API mode, the Cloudflare Workers AI preset, the key store, the
  post-save connection test, and v0.10 key migration were tested against a
  local mock server with a temporary
  test-only `host_permissions` manifest entry, because headless browsers cannot
  grant optional host permissions interactively; the real permission prompt in
  a normal profile remains manual. The Minimal button and **Run on** toggle
  were verified in isolated headless Brave on macOS: clicking Minimal saved
  `compactMode`, closed the popup, and kept toolbar clicks in icon-only mode;
  the On-device/API toggle remembered the chosen API provider. The v0.12.2
  GPU resilience paths were verified in isolated headless Brave on macOS with
  a cached Qwen3.5 4B model and temporary test-only worker hooks: with the
  high-performance adapter request returning null, the worker retried the
  default adapter and loaded Ready and answered; with every adapter request
  returning null, the popup showed the short no-compatible-GPU message with
  **Retry** visible and no worker left behind; with the first load throwing
  `Object has already been disposed`, the engine showed the retry progress and
  loaded Ready in a fresh worker and answered once; and with the first
  streaming call throwing it, the worker was replaced, the model reloaded from
  cache, and the answer appeared once with no raw disposed error or duplicate.
  The v0.12.3 Cloudflare changes were verified in isolated headless Chrome for
  Testing on macOS against a local Cloudflare mock with a temporary test-only
  host permission (rebuilt clean before packaging): a fresh preset showed
  `@cf/zai-org/glm-4.7-flash` and the new note; the connection-test and Ask
  requests carried `chat_template_kwargs: { enable_thinking: false }` for GLM
  and Gemma but not another `@cf/...` model; numeric stream tokens produced
  `The price is $125.` in the popup; a seeded legacy saved config with a
  remembered key migrated once to GLM-4.7 Flash, kept working with the same
  key, and a deliberate re-selection of Llama 3.3 stayed after an offscreen
  reload. Real Workers AI calls, normal-profile host permission prompts, and a
  physical Windows run remain manual.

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

## Troubleshooting

- **WebGPU is not available:** local models need WebGPU — use a recent Brave,
  Chrome, or Edge build and check `brave://gpu`, `chrome://gpu`, or
  `edge://gpu`. API mode does not need WebGPU: open the settings panel, set
  **Run on** to **API**, and configure a provider.
- **`No compatible GPU found` (WebLLM's `Unable to find a compatible GPU...`):**
  Qumo's worker already retries the default and low-power WebGPU adapter
  requests when the high-performance adapter request fails. If no adapter is
  available, check that hardware acceleration is enabled and update your GPU
  driver, then fully restart Brave, Chrome, or Edge and reopen Qumo (check
  `brave://gpu`, `chrome://gpu`, or `edge://gpu`). Try **Qwen3 1.7B**, press
  **Retry**, or switch **Run on** to **API**.
- **First load is slow:** in a download-once build the first weight download
  runs once (~2.27 GB / ~2.17 GB / ~934 MB). In a bundled build the first load
  copies files from `dist/models/<modelId>/` into the browser's local cache.
  Progress shows in the popup; later opens use the cache. If a cached entry is
  missing, press **Retry** (if **Source** is set to **Download once** and the
  bundled files are available, switch it to **Bundled** first).
- **`ModelNotLoadedError`, `Object has already been disposed`, or the local
  model was unloaded:** WebLLM can drop its loaded pipeline or dispose its GPU
  runtime (for example after a Windows WebGPU device reset) while the popup
  still looks ready. Qumo detects model-not-loaded, disposed-object, and
  device-lost errors during load or replies. A failed load retries once in a
  fresh worker with `Preparing model…` / `The GPU reset while loading the
  model. Retrying…`; an interrupted reply shows `Preparing model…` with
  `Reloading the model after the browser unloaded it…`, replaces the worker,
  reloads the cached model, and retries your question once while **Stop** stays
  available. If recovery fails, Qumo shows a short error and the model changes
  to Error — click **Retry**, update your GPU driver, or try **Qwen3 1.7B** to
  use less GPU memory; you can also switch **Run on** to **API**.
- **The popup looks old or blank after rebuilding:** run `npm run build`, click
  **Reload** for Qumo on your browser's extensions page, and reopen the popup.
- **`Can't read this page.`:** the active tab is a browser-internal or viewer
  page. Switch to a normal web page; general questions still work.
- **`Not in the page.` for something visible:** check the context line. If it
  says `Part of page`, the text is past the 60,000-character transport cap.
  On long pages Qumo only uses the chunks relevant to your question, so try
  including a few words from the page; the context tooltip shows how many
  chunks were read.
- **A page thread looks stale:** click **Read again** to re-read the page;
  **Clear** deletes the thread for that page.
- **Minimal-mode click opens the popup (or nothing happens):** press
  `Alt+Shift+Q` (`⌥⇧Q` on macOS) to toggle Minimal mode, or press `Alt+Shift+P`
  (`⌥⇧P`) to open the popup directly; click **Minimal** in the popup header to
  turn icon-only mode back on. Check your browser's extension shortcuts page
  (`brave://extensions/shortcuts`, `chrome://extensions/shortcuts`, or
  `edge://extensions/shortcuts`) if a shortcut did nothing. After rebuilding,
  click **Reload** on the extensions page and revisit the tab.
- **`Alt+Shift+P` does not open the popup:** make sure a normal web page (not a
  `brave://`, `chrome://`, or `edge://` page, or a PDF viewer) is focused, then
  check your browser's shortcut page (`brave://extensions/shortcuts`,
  `chrome://extensions/shortcuts`, or `edge://extensions/shortcuts`) and assign
  **Open the Qumo popup** if the suggested key conflicts with another shortcut.
  On Chromium versions before 127 the browser may not allow extensions to open
  the popup from a shortcut; Qumo still leaves Minimal mode so the next
  toolbar click opens it.
- **Icon-only mode shows `!` or `0`:** `!` means the page could not be read
  (restricted page, empty page, or model error); `0` means no MCQ questions
  were found. Click the icon again to retry; the tooltip explains the state.
- **`API key needed` / Ask, MCQ, Auto, and Minimal are disabled:** the last
  saved key was memory-only and the browser cleared it when it closed. Open the
  settings panel, set **Run on** to **API**, paste the key again (check
  **Remember key on this device** if you want it kept encrypted across
  restarts), and press **Save**. Your provider, endpoint, and model are still
  saved.
- **`Saved, but the connection test failed: …`:** Qumo saved your provider,
  endpoint, model, and key, but its tiny test request (`Reply with OK.`) to
  the provider failed, so Ask/MCQ/Auto would fail too. Read the provider error
  shown in the open panel: `401`/`403` usually means the key or Cloudflare
  token is wrong or lacks permission; `404` means the model or URL is wrong;
  `429` is rate limiting; `Could not reach` or a timeout points to the URL,
  network, or a missing host permission. Fix the field in the open panel and
  press **Save** again; settings stay saved while you retry, and a successful
  retry closes the panel with the green `Connected to …` notice.
- **`API error 401` / `403`:** the provider rejected the API key. Open the
  settings panel, set **Run on** to **API**, enter the key again, and press
  **Save**. For Cloudflare Workers AI, check that the token has the Workers AI
  permissions your model needs and that the Account ID matches the token's
  account.
- **`API error 404`:** check the model name (and, for Custom API, the base
  URL; for Cloudflare Workers AI, check the Account ID and `@cf/...` model
  name). Some providers require a prefixed model name.
- **`API error 429`:** the provider rate-limited or ran out of quota; wait and
  try again or check your provider account.
- **`Could not reach <host>` or a permission notice:** press **Save** in the
  settings panel and allow access to that host, check the URL and network, and
  make sure a local server is running. For Ollama, see the origin note under
  [Optional API mode](#optional-api-mode).
- **Windows: `'node' is not recognized`:** you ran a source-build command
  (`npm ...` or `node scripts\install.mjs`). Install Node.js 20+ LTS from
  https://nodejs.org/ if you want a bundled build, or use the release zip /
  `install-windows.cmd` instead — they need no Node.js.
- **Windows: the installer asks `Install Qumo now? Type Y to continue` and
  anything else cancels:** this is intentional; Qumo changes nothing until you
  type `y` or `yes`. The message `Setup cancelled. Nothing was changed.`
  confirms it made no download and wrote no files. To skip the prompt in a
  scripted or unattended terminal run, pass `-Yes`.
- **Windows: `install-windows.cmd` does nothing, closes immediately, or is
  blocked:** if the file came from a downloaded zip, right-click it →
  Properties → **Unblock** first. Then open Command Prompt in the repository
  folder and run `install-windows.cmd`; if PowerShell is restricted, run
  `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\install-windows.ps1`.
  No administrator rights are needed.
- **Windows: `Setup failed: No download-once zip asset...` or a network/API
  error:** GitHub's release API may be unavailable or rate-limited, or the
  repository may be private (anonymous requests get 404). Download the latest
  `qumo-v<version>-download-once.zip` from
  https://github.com/wert-coder/Qumo/releases/latest, then pass it with
  `install-windows.cmd -ZipFile "%USERPROFILE%\Downloads\qumo-v<version>-download-once.zip"`,
  or set `GITHUB_TOKEN` before running the installer. You can also extract the
  zip manually and load the extracted folder unpacked.
- **Windows: `The folder already exists and is not a Qumo install`:** pass a
  new or empty folder, for example
  `install-windows.cmd -InstallDir "D:\Apps\Qumo"`.
- **`Manifest file is missing or unreadable`:** when loading unpacked, select
  the folder that directly contains `manifest.json` (`dist\` for source
  builds, or `%LOCALAPPDATA%\Programs\Qumo` / the extracted release folder),
  not its parent folder. If the browser did not open the extensions page,
  copy `%LOCALAPPDATA%\Programs\Qumo` into the folder picker's address bar.
- **PowerShell says `QUMO_BUNDLE_MODEL` is not recognized:** that syntax is for
  macOS/Linux shells. Use `$env:QUMO_BUNDLE_MODEL="0"; npm run build` in
  PowerShell or `set "QUMO_BUNDLE_MODEL=0" && npm run build` in Command Prompt.

## License

Qumo's own code is released under the [MIT License](LICENSE). You may use,
modify, and share it, including commercially, with attribution and without
warranty.

Built extension packages also include the bundled `@mlc-ai/web-llm` library
under its Apache License 2.0; see
[third-party notices](THIRD_PARTY_NOTICES.md). Model weights downloaded from
Hugging Face are governed by each model's own license.

## Development

```sh
npm install
npm run model:download                          # Qwen3.5 4B (~2.27 GB)
npm run model:download -- all                   # all three models (~5.4 GB)
npm run build                                   # bundle extension into dist/
npm run package                                 # zip dist/ into release/
npm run install:local -- --models none          # cross-platform setup/build
npm test                                        # Node unit tests (168)
```

`npm run build` validates each complete model folder against its
`tensor-cache.json`, copies it to `dist/models/<modelId>/`, and writes
`bundle.json`. `models/`, `dist/`, `release/`, and `vendor/` are gitignored; do not commit
model weights or build output.

```
src/popup.*           Native popup: capture, history UI, modes, model panel
src/background.js     Service worker: compact-mode icon/badge/title, [ ] keys, API key store owner
src/compact.js        Pure compact helpers: answer parsing, icon/badge/title state
src/offscreen.*       Offscreen document: WebLLM worker, API client, state, Stop, settings
src/api.js            Pure API helpers: provider presets, Cloudflare preset, validation, SSE streaming, connection test
src/secret-store.js   Background-owned API key store: AES-GCM helpers, sender guard, storage/rollback
src/shortcut.js       Keyboard-command helpers (open popup, leave icon-only mode)
src/browser.js        Chromium browser detection: names, extensions/shortcut URLs
src/webgpu.js         WebGPU requestAdapter fallback (default, then low-power)
src/worker.js         WebLLM worker handler with the local wasm model library
src/icons/compact/    A–F and ? toolbar icon variants at 16 and 32 px
src/threads.js        Per-page chat-history helpers
src/page-capture.js   Selection/body/Google Docs capture, ARIA groups, chunking
src/chunks.js         Chunk splitting, summary detection, relevant-chunk ranking
src/prompt.js         Page, general, quiz, recall, and chunk prompts
src/router.js         Deterministic page-vs-general Ask routing
src/questions.js      Question/option extraction for MCQ/Auto
src/answer.js         Thinking-block stripping, option/recall mapping, formatting
src/models.js         Model metadata, bundle manifests, model/source choices, error classification
scripts/build.mjs     esbuild bundle, static assets, wasm, optional model bundle
scripts/fetch-model.mjs  Developer helper to populate models/
scripts/install.mjs   Cross-platform source-build helper (npm run install:local)
scripts/install-windows.ps1  No-Node Windows installer: download once, extract, guide
scripts/package.mjs   Packages dist/ into release/ with version checks
scripts/version.mjs   Bumps package, lockfile, and manifest versions together
scripts/zip.mjs       Pure Node stored ZIP/ZIP64 writer
test/                 Node test suites (20 files, incl. popup, secret store, installer, license)
install-windows.cmd   Windows double-click wrapper for scripts/install-windows.ps1
LICENSE               MIT License
THIRD_PARTY_NOTICES.md  License notice for bundled third-party software
```

More detail:

- [`docs/PROGRESS.md`](docs/PROGRESS.md) — what was tested, how, and what wasn't
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — design decisions and tradeoffs
- [`docs/PLAN.md`](docs/PLAN.md) — phased roadmap
- [`CHANGELOG.md`](CHANGELOG.md) — user-visible changes

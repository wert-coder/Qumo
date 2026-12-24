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

**Qumo is a small extension for Brave, Chrome, Edge, and other Chromium browsers
that reads the page you're on and answers questions about it.** It runs a small
AI model locally on your computer, or uses an API you configure. No account,
backend, or telemetry.

**New here? [Download the latest zip](https://github.com/wert-coder/Qumo/releases/latest),
unzip it, and follow the [install steps](#install).** No Node.js or coding
needed.

> **Status (early `v0.12.6`):** tested on Apple Silicon macOS in isolated
> headless Brave and Chrome for Testing, including the v0.12.5 page-capture
> fix and v0.12.6 prompt-leak guard mock checks. Real API accounts, a normal
> Brave visual pass, other browsers, and physical Windows remain manual
> checks — see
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
<p align="center"><sub>Ask about the page · Solve MCQs in dark mode · Switch models and source</sub></p>

---

## Install

Qumo is an unpacked browser extension: you load it once from a folder. The
download is small and includes everything except the AI model.

### Download and load the extension (recommended)

1. **Download the zip.** Open
   [GitHub Releases](https://github.com/wert-coder/Qumo/releases/latest) and,
   under **Assets**, click the file ending in `-download-once.zip` (about
   35 MB).
2. **Unzip the download** into a folder you can find again.
3. **Open your browser's extensions page.** Paste the matching address into
   your address bar and press Enter:
   - **Brave:** `brave://extensions`
   - **Chrome:** `chrome://extensions`
   - **Edge:** `edge://extensions`
   - **Vivaldi:** `vivaldi://extensions`
   - **Opera:** `opera://extensions`
4. **Turn on Developer mode.** The switch is in the top-right corner of the
   extensions page.
5. **Click Load unpacked** and select the unzipped folder — the folder that
   directly contains `manifest.json`.
6. **Pin Qumo to your toolbar.** Click the puzzle-piece icon in the browser
   toolbar, then the pin next to **Qumo**.
7. **Open a normal web page** (not a `brave://`, `chrome://`, or PDF page),
   click the **Qumo** icon, and ask a question.

> **First use:** the zip does not contain the AI model. Qumo downloads Qwen3.5 4B
> (2.38 GB) from Hugging Face once and caches it, so the first answer takes a
> little longer; later opens are fast. To skip the download, set **Run on** to
> **API** in settings — API mode needs no local model download.

### Windows: one-click installer (no Node.js)

On Windows 10/11, a script can download and unpack the same release zip.
Download this repository (**Code** → **Download ZIP**), extract it, and
double-click **`install-windows.cmd`**. It asks before changing anything,
installs to `%LOCALAPPDATA%\Programs\Qumo`, and opens your browser's extensions
page. Then turn on **Developer mode**, click **Load unpacked**, and choose that
folder. See the
[Windows installer reference](docs/TECHNICAL.md#windows-installer-reference) for
options and error details.

### Developers: build from source

Needs Node.js 20+ (macOS, Linux, or Windows):

```sh
git clone https://github.com/wert-coder/Qumo.git
cd Qumo
npm ci
npm run model:download -- all   # or omit for the default model only
npm run build
```

Load `dist/` as in step 5 above. For single-model or download-once builds and
packaging, see
[Models, bundling, and builds](docs/TECHNICAL.md#models-bundling-and-builds).

---

## Models

| Model | Best for | Download size | Speed\* | Fixed-quiz sample\* |
| --- | --- | --- | --- | --- |
| **Qwen3.5 4B** (default) | Best accuracy | 2.38 GB | ~6.5–7.4 tok/s | 30/30 science quiz · 30/30 mixed benchmark |
| **Qwen3 4B** | Faster answers | 2.27 GB | ~13–16 tok/s | 30/30 science quiz · 27/30 mixed benchmark |
| **Qwen3 1.7B** | Lightweight | 980 MB | ~29 tok/s | 24/30 science quiz |

Sizes are decimal (1 GB = 1,000,000,000 bytes; all three total 5.63 GB).
\* 30-question tests on fixed pages with recall-first quiz answering, measured on
an 8 GB Apple Silicon Mac. Sample results only — not an accuracy guarantee.
Your model choice is remembered.

---

## Requirements

- **Browser:** Chromium 116+ with WebGPU for local models (Brave, Chrome, Edge,
  Chromium, Vivaldi, or Opera). API mode needs no WebGPU.
- **Node.js:** 20+ for source builds only; the release zip and Windows
  installer need no Node.js.
- **Disk:** ~12 GB free for all three local models plus browser cache (the zip
  is ~35 MB).
- **GPU memory:** ~4 GB for a 4B model, ~1.4 GB for Qwen3 1.7B.

---

## Supported browsers

Qumo is a Chromium Manifest V3 extension. **Firefox and Safari are not
supported.**

| Browser | Status |
| --- | --- |
| Brave | Tested on Apple Silicon macOS (primary) |
| Chrome for Testing | Tested on Apple Silicon macOS |
| Edge, Chromium, Vivaldi, Opera | Same Chromium engine; not yet independently verified |
| Firefox, Safari | Not supported |

Chromium 116+ is required. Opening the popup from a shortcut uses
`chrome.action.openPopup()`, which may fail before Chromium 127; older versions
still leave Minimal mode, so click the toolbar icon next.

---

## Guide: how to use Qumo

### Quick start

Open a normal web page (not a `brave://`, `chrome://`, or PDF page) and click
the pinned **Qumo** icon. Select text first to ask about just that selection.

| Mode | What it does |
| --- | --- |
| **Ask** | Type a question and press **Enter** to send (`Shift+Enter` for a new line). |
| **MCQ** | Answers multiple-choice questions as `number. letter. option — short reason`, or `number. Unsure`. |
| **Auto** | Answers multiple-choice, fill-in-the-blank, and short-answer questions in page order. |
| **Minimal** | Icon-only MCQ mode; see [Icon-only MCQ mode](#icon-only-mcq-mode). |

**Stop** keeps the partial reply, **Read again** rereads the page, **Answer**
reruns the current mode, and **Clear** removes that page's history. Closing the
popup leaves the model loaded, and answers finish in the background.

**Shortcuts:** `Alt+Shift+P` (`⌥⇧P` on macOS) opens the popup and leaves Minimal
mode; `Alt+Shift+Q` (`⌥⇧Q`) toggles Minimal mode. Change them at
`brave://extensions/shortcuts` or the matching page in your browser.

### Icon-only MCQ mode

Click **Minimal** in the popup header (or press `Alt+Shift+Q` / `⌥⇧Q`). The
popup closes and the toolbar icon becomes the answer sheet.

- **Answer a quiz:** on a quiz page, click the **Qumo** icon. Hover the icon to
  see the answer and reason.
- **Move between answers:** click the icon to advance, or press `[` / `]` for
  previous/next. Each tab keeps its own position; revisiting a page reuses its
  saved answer.
- **Return to the popup:** `Alt+Shift+P` leaves Minimal mode and opens the popup;
  `Alt+Shift+Q` also leaves Minimal mode.

| Icon or badge | Meaning |
| --- | --- |
| Plain icon | Idle |
| `…` badge | Working |
| Option letter (`A`–`F`) + question number | Answer ready |
| `?` icon + `0` badge | No MCQs found |
| `?` icon + red `!` badge | Page unreadable or model error |

Minimal mode answers multiple-choice questions only. When **Run on** is
**API** and no key is saved, the **Minimal** button in the popup stays disabled
until you enter a key, though the `Alt+Shift+Q` shortcut can still toggle the
mode.

### Optional API mode

Prefer a hosted or self-hosted model, or have no WebGPU? Connect an
OpenAI-compatible API. Qumo has no server and loads no remote code; it talks
directly to the endpoint you configure.

| Provider | Default model | Notes |
| --- | --- | --- |
| **OpenAI** | `gpt-4o-mini` | API key required |
| **Cloudflare Workers AI** | `@cf/zai-org/glm-4.7-flash` | API token and 32-character hex Account ID required |
| **OpenRouter** | `openai/gpt-4o-mini` | API key required |
| **Groq** | `llama-3.3-70b-versatile` | API key required |
| **Ollama (local)** | `qwen3:4b` | No key; `http://localhost:11434/v1` |
| **Custom API** | Any compatible model | `https://` or loopback `http://` URL; key optional |

1. Open settings, set **Run on** to **API**, and fill in **Provider**, **Model**,
   the endpoint or Account ID if asked, and **API key** (Cloudflare calls it an
   **API token**). Leave **Remember key on this device** unchecked for a
   memory-only key that clears when the browser closes, or check it to keep an
   encrypted key across restarts.
2. Press **Save**. Qumo asks for permission for that endpoint only, then saves
   the settings and sends a tiny test (`Reply with OK.`, no page text). If you
   deny the permission prompt, nothing is saved. On test success the panel
   closes; on failure the settings stay saved and the error is shown so you can
   fix it and press **Save** again.
3. Ask, MCQ, Auto, and Minimal mode now use the API model. Choosing **On-device**
   switches back immediately, clears the stored key, and removes host permission.

Page text, questions, and recent chat context go only to the provider you chose.
Keys are memory-only by default, or AES-256-GCM encrypted when remembered
([API key store](docs/TECHNICAL.md#api-key-store)). For Cloudflare migration,
Ollama setup, and request details, see
[API mode details](docs/TECHNICAL.md#api-mode-details).

---

## Privacy and permissions

- **Local by default.** Local models run in a Web Worker with WebGPU. There is
  no backend, account, analytics, telemetry, or remote JavaScript.
- **API mode is opt-in.** Only after you press **Save** does Qumo contact the
  endpoint you chose: first the tiny `Reply with OK.` test (no page text), then
  page text, questions, and recent chat context when you ask. The key is sent
  only in the `Authorization` header. Switching to **On-device** stops API use,
  clears the key, and removes host permission.
- **Reading on demand.** Page text is read only when you open the popup, press
  **Read again**, or click the Qumo icon in Minimal mode. Qumo adds no overlays
  or background monitoring.
- **Local data.** History stays on your machine (up to 15 pages, 24 messages per
  page, and 4,000 characters per message). API keys never live in
  `localStorage`; see the [API key store](docs/TECHNICAL.md#api-key-store).

Qumo requests only `activeTab`, `scripting`, `offscreen`, and `storage`. Host
access is optional and requested only for the API endpoint you save. See
[Privacy, permissions, and network activity](docs/TECHNICAL.md#privacy-permissions-and-network-activity)
for the full storage map and network details.

---

## Limits

- **Page size:** captured text is capped at 60,000 characters (`Part of page ·
  N of M chars` after that). Long pages are read in ~8,000-character chunks, so
  answers take longer and excerpts may be partial.
- **Accuracy:** local models can be wrong. Quiz-only pages use model knowledge;
  Ask chooses page vs. general with simple rules. Benchmarks are samples only.
- **Questions:** extraction supports up to 40 numbered or ARIA-structured
  questions with 6 options each; unnumbered layouts without ARIA roles, plain
  HTML radio buttons, and iframes may be missed.
- **Pages:** browser-internal pages and PDF viewers show `Can't read this page.`;
  in Google Docs, a text selection is used as-is, otherwise Qumo reads the
  tab's text export.
- **Modes:** Minimal mode is multiple-choice only, one answer at a time. API
  replies come from your provider and follow its accuracy, limits, privacy, and
  billing; each **Save** sends a small test. Remembered API keys are not an OS
  vault.

More detail: [Limits and benchmarks](docs/TECHNICAL.md#limits-and-benchmarks).

---

## Troubleshooting

- **WebGPU or GPU errors:** use a recent Brave, Chrome, or Edge; check
  `brave://gpu` / `chrome://gpu` / `edge://gpu`; enable hardware acceleration;
  update your GPU driver; restart the browser. Then try **Qwen3 1.7B**,
  **Retry**, or **Run on → API** (API mode needs no WebGPU).
- **Slow first load or model errors:** the model downloads once on first use
  (2.38 GB for Qwen3.5 4B) or copies from bundled files; later opens are fast.
  `ModelNotLoadedError` or a disposed model reloads automatically and retries
  once. If it still fails, press **Retry** or use **Qwen3 1.7B** / **Run on →
  API**.
- **`Can't read this page.` / `Not in the page.`:** switch to a normal web page
  (internal pages and PDFs cannot be read). If the context line says `Part of
  page`, the page exceeded 60,000 characters; include a few words from the page
  in your question. **Read again** rereads the page; **Clear** deletes its
  history.
- **Minimal mode or shortcuts:** press `Alt+Shift+Q` to toggle Minimal mode and
  `Alt+Shift+P` to open the popup; assign missing shortcuts at your browser's
  shortcut page. A red `!` badge means the page could not be read or the model
  errored; `0` means no MCQs were found.
- **API errors:** `API key needed` means a memory-only key (or Cloudflare API
  token) was cleared when the browser closed; paste it again and press
  **Save**. `Saved, but the connection test failed:` usually means a wrong key
  or token, model, or URL, or rate limiting. Fix the field and press **Save**
  again; if the permission prompt was denied, nothing was saved, so press
  **Save** and allow it.
- **Windows installer:** download the latest `qumo-v<version>-download-once.zip`
  from [GitHub Releases](https://github.com/wert-coder/Qumo/releases/latest) and
  pass it with `install-windows.cmd -ZipFile "C:\path\to\qumo-v0.12.6-download-once.zip"`,
  or see the
  [Windows installer reference](docs/TECHNICAL.md#windows-installer-reference).

---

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

---

## Documentation

Technical details live in [`docs/TECHNICAL.md`](docs/TECHNICAL.md).

- [`docs/PROGRESS.md`](docs/PROGRESS.md) — test evidence and manual checks
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — design choices
- [`docs/PLAN.md`](docs/PLAN.md) — roadmap
- [`examples/prompt-injection/`](examples/prompt-injection/README.md) — local sample site for manual prompt-injection testing
- [`CHANGELOG.md`](CHANGELOG.md) — user-visible changes

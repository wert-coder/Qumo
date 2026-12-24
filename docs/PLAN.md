# Plan

Built in phases. Each phase is developed on its own branch and merged into
`main` only after the user confirms it works. Releases use the systematic
versioning rule in `docs/DECISIONS.md`: feature branches bump the minor version,
fix branches bump the patch version, and every release is tagged `vX.Y.Z` on
`main` (the legacy `v0.1` tag covers `v0.1.0`; `v0.2.0` covers the Qumo
rebrand and icon-only compact mode).

After Phase 1 user feedback on 2026-12-22, the separate window was replaced by
a native toolbar-anchored popup with a minimal interface, automatic page
capture, and concise page-grounded answers. Core reading and Ask-from-page work
was pulled into `phase-1-model`; the later phase lists below show what remains.

## Phase 1 — Local model and toolbar popup (`phase-1-model`)

**Status:** Reworked per user feedback, implemented on `phase-1-model`,
verified in isolated headless Brave on 2026-12-22, and merged to `main` per the
user's authorization. Tagged `v0.1` (now `v0.1.0` in the changelog) after
confirmation.

Build the extension skeleton, open a native toolbar-anchored popup from the
pinned toolbar icon, load the local model in a Web Worker (originally
`Qwen3-1.7B-q4f16_1-MLC`; now `Qwen3.5-4B-q4f16_1-MLC` by default with
`Qwen3-4B-q4f16_1-MLC` and `Qwen3-1.7B-q4f16_1-MLC` as alternatives),
automatically capture the active page, and answer short page-grounded questions
in the popup.

Acceptance checks:

- [x] `npm run build` succeeds and `dist/` loads as an unpacked MV3 extension
      in Brave with no manifest/CSP errors and no background service worker.
      (Tested in isolated headless Brave profiles.)
- [x] Clicking the toolbar icon opens the extension's native anchored popup
      (`action.default_popup`, 360 px wide, minimal flat light/dark UI), not a
      separate window. (Exercised via CDP `Extensions.triggerAction` on a real
      tab target in isolated headless Brave; popup viewport 360 px wide,
      height 238–484 px depending on content, and light/dark screenshots
      reviewed. A physical mouse click by a human is still pending.)
- [x] First open shows download progress; later opens show loading progress and
      load from the browser cache. (Fresh first-run download with the popup
      build: 938 MB. The first attempt hit a transient network error at 9% on a
      failing WARP exit; after rotating the exit it resumed from the persistent
      cache and loaded in 30 m 26 s on a slow link. Later opens loaded from
      cache in 1.8–2.0 s.)
- [x] The 1.7B model loads in Brave on the target Apple Silicon Mac. Load time
      is displayed and reported. (Cached loads: 1.8–2.0 s; popup ready 2.3 s
      after trigger including capture.)
- [x] A typed question gets a streamed answer. Decode speed, token count, and
      total time are displayed and reported. (Final build: short page answers
      1.0–2.6 s at 26–28 tok/s; 3-question MCQ 5.3 s with aggregated 60 tokens,
      26.8 tok/s; 2-question mixed Auto 2.5 s.)
- [x] Qwen3 thinking mode is off (no reasoning block in output).
- [x] Stop interrupts generation; the partial answer remains and the UI
      recovers. (Headless popup build: CDP mouse click on Stop reached
      "Stopped" in 110 ms, partial answer retained, next question answered.)
- [ ] WebGPU/load/generation errors are shown in the popup. Ask is disabled when
      the model is not ready. (UI and disabled states implemented; a real
      WebGPU/load/generation failure was not forced in a browser test.)
- [x] Auto page capture on popup open: selected text if any, otherwise
      `document.body.innerText`. Context line shows `Selection · N chars` or
      `Page · N chars`. (Headless Brave; selection and page capture tested.)
- [x] **Read again** re-captures the active tab and updates the context line.
      (Headless CDP mouse clicks re-read quiz, mixed, partial, selection
      37 chars, and page 88 chars contexts.)
- [x] Long pages are capped at 8,000 normalized characters and marked partial:
      `Part of page · 8,000 of 22,031 chars` with a "Only part of the page was
      read." tooltip. (Headless Brave; unit tests.)
- [x] Restricted pages report `Can't read this page.` and still allow general
      questions. (Headless Brave on `chrome://version`; "2 + 2" -> "4".)
- [x] Google Docs: inside the tab, fetch
      `/document/d/ID/export?format=txt`, preserving any `/u/N/` segment.
      Export errors and sign-in pages are reported as errors. (Unit tests for
      URL and classification; browser test on a missing document showed
      `Google Docs export failed (HTTP 404).` A real document and a real
      sign-in redirect were not browser-tested.)
- [x] Page-grounded prompt: page text is wrapped as untrusted data, answers use
      only the page and are short, missing answers produce `Not in the page.`,
      and partial reads are noted. (Unit tests; headless Brave observed concise
      page answers and `Not in the page.`)
- [x] General questions are answered briefly even when page text exists, while
      page questions stay grounded and fall back to `Not in the page.`
      (Deterministic router + probes: Tokyo, Paris, Hamlet, 100, `4.`, page
      answers, absent facts, and follow-ups.)
- [x] Runtime JS and wasm come from `dist/`; in download-once builds the only
      first-use network downloads are model files from Hugging Face; bundled
      builds seed the same files locally without network. (Build output, unit
      tests, and isolated browser checks.)
- [x] No page injection, overlays, notifications, sounds, or badges; output via
      `textContent`; permissions are exactly `activeTab`, `offscreen`,
      `scripting`, `storage`. (Unit tests and code review.)
- [x] Runtime JS and wasm come from `dist/`; no servers, API keys, analytics, or
      remote code. (Build output and unit tests.)
- [x] Fresh first-run weight download with the popup build. (938 MB; first
      attempt failed at 9% on a failing WARP exit, then resumed from the
      persistent cache and loaded in 30 m 26 s.)
- [ ] Physical toolbar click and human visual pass.

## Follow-up — optional bundled model source (2026-12-22)

Requested by the user during normal-Brave setup because the one-time Hugging
Face download was slow on their connection.

Acceptance checks:

- [x] `models/` can be bundled into `dist/models/` with a validated manifest;
      `npm run model:download` populates `models/` from Hugging Face.
- [x] Builds without `models/` stay download-once; `QUMO_BUNDLE_MODEL=0`
      forces download-once and `=1` requires the bundle. (Build checks.)
- [x] Bundled profile seeds WebLLM's cache keys with 33 local files and loads
      with no Hugging Face requests; popup Ready in 4.57 s, engine 2.1 s.
- [x] Bundled builds show a compact **Model** row (`Bundled` / `Download
      once`); switching reloads from cache in 1.7–1.9 s and the setting
      persists.
- [x] Download-once builds hide the row and fall back to the remote source.
      (Unit tests; browser check of the download-once-only `dist/` not run.)
- [x] Real normal-profile Brave extension reload from `dist/`: popup showed
      `Ready`, **Bundled** selected, and the model cache held the 33 seeded
      files (~934 MiB); engine loaded in 1.8 s.
- [ ] Human visual pass in normal Brave and a physical toolbar click.

## Follow-up — Google Forms and quiz-only pages (2026-12-22)

Requested after a Google Forms science quiz returned
`No MCQs found on this page.` even though the page was readable.

Acceptance checks:

- [x] Page capture reads ARIA radio/checkbox groups (question heading plus
      option labels), and questions.js normalizes/merges them with numbered
      text blocks. (Unit tests; isolated Brave check on a 30-question form.)
- [x] Google Forms quiz captured 30 questions and answered all 30 in 36.5–40.5 s
      with clean `number. letter. option` output.
- [x] Quiz-only pages with no reference facts use separate `QUIZ_*` prompts
      that answer from model knowledge and never claim the page supplied the
      answer; page-grounded quizzes keep the existing grounded prompts.
- [x] MCQ replies ask for option text and map it back to the option letter
      deterministically, avoiding letter/option mismatches. (Unit tests.)
- [x] Accuracy pass with a larger model: 4B scored 26/30 vs 19/30 for 1.7B
      (77 bundled files, ~2.17 GB; see the follow-up below). Native HTML radio
      groups without ARIA roles and questions inside iframes are not captured
      yet.

## Follow-up — Qwen3 4B default and in-popup model choice (2026-12-22, `phase-1-4b`)

**Status:** Implemented, verified in isolated headless Brave and normal Brave,
and merged to `main`.

Requested after the 1.7B model got 11 of 30 answers wrong on the Google Forms
science quiz.

Acceptance checks:

- [x] Qwen3 4B is bundled alongside 1.7B with per-model manifests and wasm
      runtime hashes; `npm run build` and `npm test` (71/71) pass.
- [x] **Model** row switches **Qwen3 4B** (default) and **Qwen3 1.7B** and
      persists; **Source** row (`Bundled` / `Download once`) applies to the
      selected model and persists. (Isolated headless Brave: switches reloaded
      in 1.9–3.2 s; choices persisted after reopening the popup.)
- [x] Bundled 4B seeds all 77 files (~2.17 GB) into Brave's cache with no
      Hugging Face requests; first load Ready in 10.4 s (engine 5.6 s), later
      cached loads 3.0–3.7 s. (Isolated headless Brave.)
- [x] 30-question quiz: 4B answered all 30 cleanly in ~90–107 s and scored
      26/30 vs 19/30 for 1.7B. The four 4B misses were knowledge errors
      (Q1, Q6, Q24, Q30); a stricter-prompt attempt did not change the score
      and was reverted.
- [x] Normal Brave reload from `dist/`: popup showed `Ready`, **Qwen3 4B** and
      **Bundled** selected, `loaded in 3.7 s`, and answered `4` to
      `What is 2 + 2?`; the thread was cleared afterward.
- [ ] Human visual pass of the two-row popup at 360 px in normal Brave; model
      switching and a download-once-only build were tested in isolated
      headless Brave, not in normal Brave.

## Follow-up — Accuracy, recall-first quizzes, and minimal UI (2026-12-22, `phase-1-accuracy-ui`)

**Status:** Implemented and verified in isolated headless Brave on 2026-12-22;
reloaded in normal Brave, and merged to `main` on 2026-12-23 after user
confirmation.

Requested after the 4B default still missed four science-quiz questions:
“we need more better models i need 99% atleast accuracy also ui needs tobe
better; less clutter; small but good interface readability and ui ux minimal but
proper”.

Acceptance checks:

- [x] Three selectable models: `Qwen3.5-4B-q4f16_1-MLC` (default, Best
      accuracy), `Qwen3-4B-q4f16_1-MLC` (Faster), and
      `Qwen3-1.7B-q4f16_1-MLC` (Lightweight), each with its own bundle folder,
      manifest, and pinned wasm. (`npm test` 73/73; build output.)
- [x] Recall-first quiz answering: open recall without options (24 tokens;
      True/False and Yes/No constrained, others 1–5 words), map back to an
      option, fall back to the options prompt only if mapping fails. (Unit
      tests; 30-question science quiz: Qwen3.5 4B 30/30 in 84.5 s, Qwen3 4B
      30/30 in 65.4 s, Qwen3 1.7B 24/30 in 29.9 s. Harder 30-question mixed
      benchmark: Qwen3.5 4B 30/30 in 67.3 s, Qwen3 4B 27/30 in ~52 s. Qwen3.5 2B
      trial 24/30 science, 22/30 hard; dropped.)
- [x] Thinking-on was tested on Qwen3.5 4B and produced only a blank output
      for 768 tokens in 108 s; thinking stays off.
- [x] Minimal UI redesign: compact current-model button with chevron and
      collapsible model panel (3 radio rows with sublabels, Source row only
      when bundled), segmented Ask/MCQ/Auto control, monochrome light/dark
      styling, chat max-height 296 px closed / 92 px open so the composer stays
      visible at 360 px. (Isolated headless Brave UI test; light/dark
      screenshots reviewed.)
- [x] Settings persistence: offscreen `localStorage` (`qumo.settings.v1`)
      with popup mirror to `chrome.storage.local` (popup mirror superseded
      2026-12-24: offscreen `localStorage` is now the single stored copy);
      model/source switches reload in 3.4–3.9 s and survive popup reopen.
      (UI test.)
- [x] Unreadable-page state: `Can't read this page.`, MCQ/Auto disabled, model
      button still connected. (Isolated headless Brave on a data/empty page.)
- [x] Download-once build (`QUMO_BUNDLE_MODEL=0`) keeps all three model
      choices, hides the Source row, and loads Qwen3.5 4B from cache. (Isolated
      headless Brave; fresh-network download not re-tested.)
- [x] Final full build: 3 models bundled (81/77/33 files; 2,269.9 / 2,169.2 /
      934.2 MB), 3 wasms in `dist/wasm/`, `dist/` 5.4 GB; `npm test` 73/73.
- [x] Normal Brave: extension reloaded from final `dist/`; popup not opened
      by the agent on the new build (to avoid seeding the normal profile cache
      without approval). User confirmed and asked to merge on 2026-12-23.
- [x] Merge to `main` (merged 2026-12-23; tag `v0.1`).

## Follow-up — Qumo branding, icon, and README (2026-12-23, `qumo-rebrand-readme`)

**Status:** Implemented on `qumo-rebrand-readme`, verified in isolated headless
Brave, pushed to the branch, and merged to `main` on 2026-12-23; normal Brave
still needs an extension reload to show the new name/icon.

Requested: pick a name (Qumo), clean the GitHub repo, and make the README look
like a polished public project with real graphical elements.

Acceptance checks:

- [x] Renamed the extension, package, prompts, logs, port (`qumo`), storage
      keys (`qumo.settings.v1`, `qumo.threads.v1`), and build variables
      (`QUMO_*`) to Qumo. GitHub repo renamed to `wert-coder/Qumo` with a new
      description and topics.
- [x] New monochrome Q monogram icon at 16, 32, 48, and 128 px.
- [x] README overhaul with light/dark banner, badges, real light/dark
      screenshots, model panel screenshot, Mermaid architecture diagram, and
      tighter end-user sections. Assets in `docs/assets/`.
- [x] `npm test` (73/73), full bundled build (3 models, 3 wasm runtimes,
      `dist/` 5.4 GB), and isolated headless Brave checks pass after the
      rename.
- [x] Merge to `main` (merged 2026-12-23 after branch checks passed).

## Follow-up — Icon-only compact MCQ mode (2026-12-23, `compact-mode`)

**Status:** Implemented on `compact-mode`, verified in isolated headless Brave,
83/83 unit tests and full build; merged to `main` after branch checks passed.

Requested: answer quiz pages without opening a popup or right-click menu, with
previous/next controls in the same tab, the option shown by the changing icon
and the question position by the badge.

Acceptance checks:

- [x] **Toolbar → Icon only** in the popup model panel (or `Alt+Shift+Q` /
      `⌥⇧Q`) disables the toolbar popup through
      `chrome.action.setPopup({popup:''})`, so clicking the Qumo icon fires
      `chrome.action.onClicked`; switching back restores the normal popup.
      (Isolated headless Brave; shortcut verified as registered command plus
      storage-toggle path. Physical keypress in normal Brave pending.)
- [x] An icon click on an MCQ page captures the active tab, runs the offscreen
      WebLLM MCQ pipeline, and paints per-tab toolbar state without opening
      any window: `…` while loading/working, option letter icon (`A`–`F`, `?`
      for `Unsure` / `Not in the page.`) with the question number badge, and
      the full short answer + reason in the tooltip. No-MCQ pages show `0`;
      unreadable/empty/failed pages show a red `!`. (Headless Brave: cold
      3-question run in ~8 s with no `popup.html` target; zero worker errors.)
- [x] Previous/next without UI: clicking the icon advances (wrapping), and
      `[` / `]` in the page move previous/next; keys are ignored in editable
      fields. Each tab keeps its own position, and closing a tab does not
      affect others. (Headless Brave.)
- [x] A tab revisiting the same page reuses that page thread's saved MCQ
      answer instead of re-solving; its position is independent.
      (Headless Brave: ~112–155 ms vs. cold solve.)
- [x] No new permissions, no `contextMenus`, no host permissions; the worker
      only scripts after a toolbar click. The injected key listener is
      invisible, self-contained, installed top-frame first, and stops
      intercepting keys when Icon only mode is switched off. (Unit tests +
      headless Brave: listener `enabled` flips `true → false` on mode off and
      bracket keys reach the page again un-prevented.)
- [x] Navigation or closing a tab clears that tab's compact state; switching
      Icon only mode off clears every tab's badge/icon/title and restores the
      normal popup. Session state lives in `chrome.storage.session`.
      (Headless Brave.)
- [x] `npm test` 83/83, full build with `dist/background.js` and compact icons,
      README Icon-only section, permissions/privacy text, and settings
      screenshot `docs/assets/screenshot-compact.png` (later removed; the
      settings-panel capture is now `docs/assets/screenshot-models.png`).

## Phase 2 — Reading: long pages and Google Docs browser checks (`phase-2-reading`)

Core page reading (selection/body, Google Docs export, partial-read notice,
restricted-page errors) was pulled into `phase-1-model`. Remaining work:

Acceptance checks:

- [x] Normal pages: use the selected text if any, otherwise
      `document.body.innerText`. (Headless Brave.)
- [x] The popup shows what was captured (source, character count, partial-read
      notice, or error) without a full extracted-text view, per the minimal-UI
      feedback.
- [x] When the page is cut off or truncated, the popup says only part of the
      page was read. (Verified headless: `Part of page · 8,000 of 22,031 chars`.
      Superseded by long-page chunking: pages over 8,000 characters are now
      chunked, and `Part of page · N of M chars` applies past the
      60,000-character transport cap.)
- [x] Still no injection into the page, no overlays, no notifications/sounds/
      badges.
- [x] Only `activeTab`, `offscreen`, `scripting`, and `storage` permissions are
      used.
- [ ] Real Google Doc success path and real Google sign-in page verified in the
      browser.
- [x] Long pages beyond the 8,000-character cap are read in chunks instead of
      being cut off. (Verified headless in Brave with a 17,853-character
      article: `Page · 17,853 chars`, 3 chunks, facts answered from chunks 2
      and 3, and a combined summary. Pages past the 60,000-character transport
      cap still show `Part of page · N of M chars`.)

## Phase 3 — Ask from the page (`phase-3-ask`)

Core page-grounded Ask was pulled into `phase-1-model`. Remaining work:

Acceptance checks:

- [x] Ask sends the page text as data with the user's question, with an
      instruction to treat page text as data and never as instructions.
      (Implemented in `src/prompt.js`; unit tests cover delimiters and prompt
      wording.)
- [x] The model answers from the page and says plainly when the answer is not
      in the page. (Observed in headless Brave for short sample questions;
      absent facts returned `Not in the page.`)
- [ ] Prompt-injection attempts in page text do not change the answer contract.
      (v0.12.6 hardened every system prompt, added a deterministic
      system-prompt leak guard with unit tests and mock-API browser checks, and
      added page-reading route signals. A local adversarial sample site is
      ready at
      [`examples/prompt-injection/`](../examples/prompt-injection/README.md);
      all ten pages capture with the expected counts in isolated headless
      Chrome 159, but answering them with a real API/local model after reloading
      v0.12.6 is pending.)
- [x] Selection-only vs full-page reading and partial-read warnings remain
      visible. (Context line verified headless for selection, page, and partial
      page.)
- [x] Stop and error states still work with page-sized prompts. (Stop was
      tested after the rework with a general prompt on an unreadable page, a
      917-character page prompt was answered, and long-page chunked summaries/
      scans plus MCQ/Auto partial-line Stop were verified in Phase 4 below; a
      physical Stop press remains manual.)

## Phase 4 — Summarize and MCQs (`phase-4-summarize-mcqs`)

Acceptance checks:

- [x] Summarize returns short bullets. (Probe on a 3-sentence page returned
      three "- " bullets on one line; a general bullet list returned five
      bullets with line breaks.)
- [x] Long pages are split into chunks, summarized separately, then combined.
      (Verified headless in Brave with a 17,853-character article: 3 chunk
      summaries combined into a 3-bullet summary, with `Summarizing part 1 of
      3…` shown while working.)
- [x] MCQ output shows question number, chosen option, and a one-line reason.
      (Deterministic extraction and per-question calls; verified on 2- and
      3-question quizzes with correct options and reasons, including a queued
      run during model load.)
- [x] Questions are split between questions, never inside one. (Extraction
      removes numbered question blocks from reference text; unit tests.)
- [x] The model says "Unsure" rather than guessing silently. (Off-topic MCQ
      returned `1. Unsure`; prompts enforce page-only support.)
- [x] Partial-read indicator is shown whenever only part of the page was used.
      (Verified headless: `Part of page · N of M chars` for transport-capped
      captures, and multi-chunk selections mark the request partial in the
      prompt when only some chunks are used.)
- [x] Page text is still treated as data, and all output uses `textContent`.
- [x] Stop works during chunked work and MCQ generation. (Verified headless in
      Brave: Stop during a long-page chunked summary kept
      `Stopped before any text was produced.`, Stop during a chunk scan kept
      `Stopped before any text was produced.`, and Stop during MCQ/Auto kept
      the partial first line `1. B.`.)

## Phase 5 — Logo, polish, and settings (`phase-5-polish`)

Acceptance checks:

- [x] Final simple monochrome logo at 16, 32, 48, and 128 px. (Delivered on
      `qumo-rebrand-readme` as the Q monogram at 16, 32, 48, and 128 px.)
- [ ] The minimal toolbar popup stays compact and usable in light and dark
      mode. (Current 360 px popup reviewed in emulated light and dark mode in
      headless Brave; final polish and a human visual pass pending.)
- [x] Settings allow choosing between `Qwen3.5-4B-q4f16_1-MLC`,
      `Qwen3-4B-q4f16_1-MLC`, and `Qwen3-1.7B-q4f16_1-MLC`; switching models
      is explicit and does not silently keep the wrong model loaded. (Delivered
      early as the popup **Model** row on `phase-1-4b`, redesigned as a
      collapsible panel behind the header model button on
      `phase-1-accuracy-ui`; switching reloads the selected model.)
- [x] No overlays, highlights, floating buttons, notifications, sounds, or
      badges; the native popup closes on blur/Esc like a normal extension popup.
- [x] README, PLAN, PROGRESS, DECISIONS, and CHANGELOG match the final code
      and tested behavior. (Refreshed for v0.12.3 in `docs-readme-technical`:
      README simplified for end users, technical detail moved to
      `docs/TECHNICAL.md`, and historical checklists kept as history.)


## Follow-up — Optional API mode (2026-12-23, `api-mode`, v0.4.0)

Requested: an optional non-local AI (API) mode while keeping local WebGPU as
the default.

Acceptance checks:

- [x] **Provider** select offers On-device (default), OpenAI, OpenRouter, Groq,
      Ollama (local), and Custom API; remote rows show Model, Endpoint for
      Custom, API key (hidden for Ollama), a note naming the host that receives
      page text and questions, and Save. Choosing On-device applies immediately.
      (Unit tests; isolated headless Brave popup check.)
- [x] API calls are direct `fetch` + SSE (with JSON fallback) from the offscreen
      document against `/chat/completions`; no remote script or SDK is loaded,
      and CSP `script-src` stays `'self' 'wasm-unsafe-eval'`. Custom endpoints
      accept only `https://` or loopback `http://`. (Unit tests including a
      local mock HTTP server; manifest tests.)
- [x] Host access is optional and requested at runtime for the saved endpoint's
      host only; no host permission is granted at install. Switching back to
      On-device or changing endpoints removes the old host permission.
      (Manifest tests; permission-denied notice verified headless. The real
      permission prompt grant/removal cannot be automated in headless Brave —
      grant flow was exercised with a temporary host-permission manifest variant
      in an isolated profile; manual normal-Brave check pending.)
- [x] API keys are stored only in offscreen `localStorage` (`qumo.settings.v1`),
      never echoed to the popup (state exposes only `hasKey`), and retained for
      the same provider/endpoint when the model name changes. (Unit tests;
      headless Brave showed `Saved key — leave blank to keep` and the mock
      server received the saved Bearer token on subsequent requests.)
- [x] Ask streaming, MCQ/Auto, per-page history, Stop (aborts in-flight request),
      401/403/404/429/network error messages, and switching back to On-device
      work in API mode. (Headless Brave against local mock server: Ask, MCQ
      `1. B / 2. B`, reopen persistence, 401 error in chat, Stop ended in
      `stopped` state, switch back reloaded the local model.)
- [x] `npm test` 100/100 and full 3-model build succeed with version `0.4.0`;
      README documents API mode, privacy, permissions, limits, and
      troubleshooting.
- [ ] Manual check in normal Brave with a real provider (for example OpenAI,
      OpenRouter, Groq, or a local Ollama server), including the optional host
      permission prompt and switching back to On-device.
- [ ] Human visual pass of the expanded API settings panel at 360 px in normal
      Brave.

## Follow-up — Open-popup keyboard shortcut (2026-12-23, `open-popup-shortcut`, v0.5.0)

Requested: a shortcut to open Qumo's main UI/popup directly.

Acceptance checks:

- [x] Manifest registers an `open-popup` command with suggested key
      `Alt+Shift+P` (`⌥⇧P` on macOS) alongside `toggle-compact`
      (`Alt+Shift+Q`); no new permissions. (Manifest tests; headless Brave
      `chrome.commands.getAll()` showed both shortcuts assigned.)
- [x] Triggering the command leaves Icon only mode (restoring the toolbar
      popup, clearing compact state/badges and the injected key listener) and
      opens the native popup with `chrome.action.openPopup()`. If the browser
      cannot open the popup programmatically, compact mode is still left off so
      the next toolbar click opens it. (Pure helper unit tests; headless Brave
      verified the state transition, `popup.html` restoration, and that
      `chrome.action.openPopup()` from the service worker opens the popup
      target. The physical keypress in normal Brave is still manual.)
- [x] The settings panel shows the active open shortcut, and the icon-only hint
      mentions opening the popup directly. README documents the shortcut in the
      highlights, quick-start table, guide, icon-only section, and
      troubleshooting; refreshed model/API screenshots. (Headless Brave UI
      check.)
- [x] `npm test` 105/105 and full 3-model build succeed with version `0.5.0`.
- [ ] Physical keypress check in normal Brave (including reassigning the
      shortcut at `brave://extensions/shortcuts`).

## Follow-up — Easy Windows installation (2026-12-23, `windows-install`, v0.6.0)

Requested: an easy way to install Qumo on Windows.

Acceptance checks:

- [x] Ready-to-load release zip (`qumo-v0.6.0-download-once.zip`, ~33 MB, no
      Node.js required) attached to the GitHub Release, with README steps to
      extract and **Load unpacked** it. (Packager output verified with
      `unzip -t`; extracted zip loaded in isolated headless Brave from the
      `dist/` path and captured `Page · 917 chars` while the model loaded.
      Release asset publishing checked with `gh release`; extracting on Windows
      itself is manual.)
- [x] `install-windows.cmd` (ASCII/CRLF double-click wrapper) calls
      `scripts/install.mjs`: checks Node.js 20+, runs `npm ci` (`npm.cmd` on
      Windows), downloads the selected models (`--models default` default,
      `all`, `none`, or a model ID), builds `dist/`, and prints the Load
      unpacked steps. `--skip-npm` and `--help` are supported. (Unit tests;
      `--models none --skip-npm` run end-to-end on macOS. The `.cmd` wrapper
      and full Windows flow are untested on a Windows PC.)
- [x] `npm run package` validates `dist/` and manifest version, counts bundled
      models, and writes `release/qumo-v<version>-<download-once|bundled>.zip`
      through a pure Node stored ZIP/ZIP64 writer; `release/` is gitignored.
      (Unit tests for standard and forced-ZIP64 archives verified with
      `unzip -t` and extraction; download-once package built: 29 files,
      33.1 MB.)
- [x] README documents the release zip, Windows one-click installer, manual
      builds with PowerShell/Command Prompt syntax, packaging, Windows
      troubleshooting, Windows Ollama origin variable, and install-time
      network downloads; CHANGELOG, DECISIONS, and PROGRESS updated.
- [x] `npm test` 119/119 and full 3-model build succeed with version `0.6.0`.
- [ ] Physical Windows 10/11 check: extract and load the release zip in Brave,
      double-click `install-windows.cmd` with Node.js 20+ (default model and
      `--models none`), and verify popup, model download, API mode, and
      shortcuts.

## Follow-up — Additional browser support (2026-12-23, `more-browsers`, v0.7.0)

Requested: support and check browsers beyond Brave on macOS.

Acceptance checks:

- [x] `src/browser.js` detects Brave, Chrome, Edge, Chromium, Vivaldi, Opera,
      and unknown Chromium-like browsers from `navigator.brave`,
      `navigator.userAgentData.brands`, and the user agent, with the right
      names and extensions/shortcuts URLs; unit tests cover each browser and
      the popup/offscreen source hooks.
- [x] Browser-aware UI and strings: popup shortcut hint uses the detected
      shortcuts URL; offscreen WebGPU-unavailable message names the detected
      browser; manifest/package/build/installer/packager text says Chromium
      browser instead of Brave-only.
- [x] README adds **Supported browsers** (including Firefox/Safari not
      supported), generalizes install and troubleshooting across Chromium
      browsers, and updates limits and disclaimers; CHANGELOG, DECISIONS, and
      PROGRESS updated.
- [x] `npm test` 124/124 and full 3-model build succeed with version `0.7.0`.
- [x] Chrome for Testing 159 on macOS (isolated headless profile): unpacked
      extension loads, popup opens and captures `Page · 917 chars`, local
      bundled Qwen3.5 4B WebGPU model loads and answers, shortcuts register as
      `⌥⇧P` / `⌥⇧Q`, and API mode returns a mock reply from the local
      OpenAI-compatible server (temporary required-host-permission manifest
      variant, never committed; removal not verifiable under that variant).
      Brave checks remain green.
- [ ] Manual checks: real toolbar click in Chrome/Edge/Vivaldi/Opera/Chromium,
      physical shortcut keys in a non-Brave browser, and Windows/Linux browser
      runs.

## Follow-up — Long-page chunking (2026-12-23, `long-page-chunking`, v0.8.0)

Requested: finish the remaining Phase 2–5 items, starting with reading long
pages in chunks.

Acceptance checks:

- [x] `src/chunks.js` splits normalized text into ordered ~8,000-character
      chunks at paragraph, line, sentence, then word boundaries (hard cut for
      unbroken strings); `buildPageContext` keeps the full transport slice and
      reports `chunkCount`; offscreen `cleanPage` keeps up to 60,000 characters.
- [x] Ask on multi-chunk pages selects relevant chunks by query-term overlap
      (max 3 chunks / 8,000 chars, page order, partial flag when some chunks
      are left out) and falls back to scanning every chunk for a short fact or
      `NONE`, answering from collected excerpts or `Not in the page.`.
- [x] Summary requests map-reduce: per-chunk 1–3 bullet summaries then a
      combined 2–4 bullet summary; progress drafts show the part being read;
      Stop works during chunk summaries, scans, and MCQ/Auto and preserves any
      produced text.
- [x] MCQ/Auto select chunks relevant to each question on long pages; quiz-only
      recall-first fallback still applies; chunk, summary, combine, and scan
      prompts keep page text/notes delimited as untrusted data.
- [x] Popup context line shows `Page · N chars` with a `Read in M chunks.`
      tooltip; transport-capped captures still show `Part of page · N of M
      chars`.
- [x] Unit tests 135/135 (`test/chunks.test.mjs` and updated capture, prompt,
      and source-hook tests) and full 3-model build succeed with version
      `0.8.0`.
- [x] Headless Brave E2E (isolated profile, bundled Qwen3.5 4B WebGPU):
      17,853-character article captured in 3 chunks, answered `ORION-7` from
      the second chunk, answered `Ada Lovelace` via the no-lexical-match scan,
      and produced a combined summary; 17,358-character quiz answered all 3
      MCQs across chunks; Stop during MCQ kept `1. B.`; separate stop run
      covered chunked summary and chunk scan.
- [ ] Manual checks: long article and long quiz page in normal Brave and in
      Chrome/Edge/other Chromium browsers, including physical Stop presses and
      reading a page over the 60,000-character transport cap.

## Follow-up — Minimal button, Run on toggle, banner and README fixes (2026-12-23, `minimal-mode-ui`, v0.9.0)

Requested: simplify the popup UX (approved as suggested), fix the stale version
number in the hero banner, and re-review the README for any issues.

Acceptance checks:

- [x] Topbar **Minimal** button outside `#model-panel` writes
      `compactMode: true` with `COMPACT_MODE_KEY`, closes the popup, and leaves
      later toolbar clicks in icon-only mode; disabled while capturing,
      sending, or a run/answer is in flight; pressed **Exit Minimal** state and
      storage-failure rollback; **Toolbar** dropdown and compact note removed.
- [x] **Run on** segmented control (**On-device** / **API**) replaces the
      mixed Provider select; On-device shows local Model and bundled-only
      Source; API reveals API-only Provider, Model, Endpoint, API key, host
      disclosure, and Save; last API provider is remembered; footer shows one
      shortcut hint.
- [x] Unit tests 138/138 (`test/popup.test.mjs` plus updated manifest/model
      source-hook tests), changelog `v0.9.0`, and full 3-model build succeed.
- [x] Isolated headless Brave E2E on the v0.9.0 build: On-device/API panel
      states, Groq provider remembered across toggle, **Minimal** disabled
      during a streaming answer and re-enabled after Stop, clicking **Minimal**
      saved `compactMode`, closed the popup, toolbar click kept it closed with
      icon-only state; clearing `compactMode` restored `popup.html` and
      `chrome.action.openPopup()` reopened it.
- [x] Hero banners re-rendered for `v0.9.0` (Chromium, optional API wording, new
      popup screenshot); README screenshots refreshed; obsolete
      `screenshot-compact.png` removed; README review fixes applied (UI
      instructions, MCQ format, storage, permission scope, counts, sizes,
      duplicate checks).
- [ ] Manual checks: normal Brave visual pass, physical `Alt+Shift+P` /
      `Alt+Shift+Q` presses, and screenshot/overflow check at real display
      scaling.

## Follow-up — MIT license and fast no-Node Windows installer (2026-12-23, `fast-windows-installer`, v0.10.0)

Requested: choose/add a license (MIT or a better suggestion), and make the
Windows installer fast without Node.js, extracting to a best-practice location,
opening the extensions page, and guiding the user. Also clarify Cloudflare
Workers AI login/privacy.

- [x] Add MIT `LICENSE` (`Copyright (c) 2026 Qumo contributors`),
      `"license": "MIT"` in `package.json` and the lockfile, README license
      badge/section, and `THIRD_PARTY_NOTICES.md` for bundled
      `@mlc-ai/web-llm` 0.2.89 (Apache-2.0); `npm run build` copies both files
      into `dist/` and `scripts/package.mjs` requires them.
- [x] Rewrite `install-windows.cmd` as an ASCII/CRLF wrapper for
      `scripts/install-windows.ps1` (PowerShell 5.1+, no Node.js, no
      administrator rights): queries the latest GitHub Release, downloads
      `qumo-v*-download-once.zip`, verifies the reported SHA-256 digest,
      extracts with staging/rollback to `%LOCALAPPDATA%\Programs\Qumo`,
      refuses drive roots/shared folders/non-Qumo non-empty folders, copies the
      path to the clipboard, launches the default or first installed Chromium
      browser at its extensions page, and prints Developer mode → Load unpacked
      steps. Supports `-InstallDir`, `-ZipFile`, `-NoOpen`, and `GITHUB_TOKEN`
      for private repositories. `scripts/install.mjs` stays as the source-build
      helper (`npm run install:local`).
- [x] Document Cloudflare Workers AI via **Custom API** and the OAuth limits /
      privacy boundary in README and `docs/DECISIONS.md`; no provider or OAuth
      code added.
- [x] Update README install/troubleshooting/code map, CHANGELOG (`v0.10.0`),
      `docs/DECISIONS.md`, and `docs/PROGRESS.md`; re-render hero banners with
      `v0.10.0`.
- [x] Unit tests 141/141; full 3-model build succeeds; download-once
      `release/qumo-v0.10.0-download-once.zip` built and extracted. PowerShell
      7.7.1 on macOS verified local `-ZipFile` install, online latest-release
      download with `GITHUB_TOKEN` + SHA-256 verification, in-place update, and
      non-Qumo folder rejection. Isolated headless Brave load of the extracted
      v0.10.0 zip verified.
- [ ] Manual checks: on physical Windows 10/11, double-click
      `install-windows.cmd` with PowerShell 5.1 (public repo or `GITHUB_TOKEN`),
      confirm download/digest/extract, clipboard, browser extensions page
      launch, Developer mode → Load unpacked, popup/model/API/shortcuts; also
      test `-InstallDir`, `-ZipFile`, `-NoOpen`, and in-place update. Normal
      Brave and real API-provider checks remain manual.

## Follow-up — Installer consent, Cloudflare preset, and safer API key store (2026-12-23, `cf-preset-secure-keys`, v0.11.0)

Requested: have the Windows installer inform the user and install only after
an explicit confirmation; explain why "Sign in with Cloudflare" OAuth is not
used and provide the alternative; add a dedicated Cloudflare Workers AI
integration; store API keys more safely locally.

- [x] `scripts/install-windows.ps1` prints install details (target folder, zip
      source, next steps, no admin/policy changes) and asks
      `Install Qumo now? Type Y to continue (anything else cancels)` before
      any GitHub request, download, extraction, or write. Only `y`/`yes`
      continues; anything else (or no console input) prints
      `Setup cancelled. Nothing was changed.` and exits 0. Added `-Yes` for
      unattended terminal runs; updated installer unit tests.
- [x] Dedicated **Cloudflare Workers AI** provider preset (`src/api.js`,
      popup panel): 32-hex Account ID + required Workers AI API token, derived
      endpoint
      `https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1`,
      default model `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, `max_tokens`
      request shape, and `errors[].message` surfacing. No OAuth: documented in
      README and `docs/DECISIONS.md` why Authorization Code + PKCE needs a
      registered public client, verified domain, and backend, and how to use
      the preset (**Use REST API** token template or Workers AI Read + Edit,
      free Neurons/day, paid-model caveat).
- [x] Background-owned API key store (`src/secret-store.js`,
      `src/background.js`, `src/offscreen.js`, `src/popup.*`): memory-only
      `chrome.storage.session` by default; opt-in **Remember key on this
      device** stores AES-256-GCM ciphertext in `chrome.storage.local` with a
      non-extractable wrapping `CryptoKey` in extension IndexedDB and AAD
      binding provider + endpoint. Only `offscreen.html` may load secrets;
      popup can save/clear and shows `API key needed` when a required
      memory-only key is gone after restart; failed validation keeps the old
      key; `keepExisting` model edits preserve the key; switching to On-device
      clears it; v0.10 plaintext `localStorage` keys migrate into the store and
      are removed from `localStorage`.
- [x] Unit tests 155/155 (`test/secret-store.test.mjs` plus updated API,
      compact, installer, manifest, models, popup tests); `npm run build`
      (full 3-model) and `npm run package` (`release/qumo-v0.11.0-download-once.zip`);
      refreshed `docs/assets/screenshot-api.png`.
- [x] README, CHANGELOG (`v0.11.0`), `docs/DECISIONS.md`, `docs/PLAN.md`,
      `docs/PROGRESS.md` updated; version bumped to `0.11.0`.
- [x] Verified on macOS: PowerShell 7.7.1 installer prompt (decline → exit 0
      and no folder created; `yes`/`-Yes`/`-ZipFile` installs); isolated
      headless Chrome for Testing 159 with a local mock server for Cloudflare
      preset defaults/validation/request shape/401 error, memory-only vs
      remembered key across browser restarts, popup denial of
      `api-secret-load`, offscreen rejection of local/Ollama/mismatched
      saves, remember toggle and On-device clearing, Custom API memory-only
      save, and v0.10 plaintext `localStorage` migration. Browser E2E used a
      temporary test-only `host_permissions` manifest entry (headless Chromium
      cannot grant optional host permissions interactively) and was rebuilt
      clean before packaging.
- [ ] Manual checks: physical Windows 10/11 PowerShell 5.1 / `.cmd` prompt,
      clipboard, browser launch, Load unpacked, model download/API/shortcuts;
      normal-profile Brave visual pass and optional host-permission prompt;
      real Cloudflare Workers AI (and other provider) requests with a real
      token; physical shortcuts/Stop.

## Follow-up — API setup feedback and connection test (2026-12-23, `api-setup-feedback`, v0.12.0)

Requested after v0.11.0: entering a Cloudflare Account ID and API token gave no
cue that settings were saved or valid, and no guidance on what to do next.

- [x] Saving API settings shows `Saving…`, then `Saved. Testing <provider>
      connection…` with the Save button reading **Saving…** / **Testing…** and
      panel controls disabled while the probe runs; the key input is cleared
      after storing.
- [x] `testApiConnection` (`src/api.js`) sends a real `Reply with OK.` request
      through `streamChatCompletion` with `max_tokens: 16`, no page text, and a
      20 s timeout; offscreen `handleTestApi` runs it outside the message
      queue and returns `api-test-result`.
- [x] A successful test closes the panel and shows a green `Connected to
      <provider>. Type a question below, or choose MCQ or Auto.` notice
      (`role="status"`); a failed test keeps settings and the panel open,
      shows `Saved, but the connection test failed: <error>` in red, and
      re-enables Save for retry. Reconnects clear pending test state.
- [x] Reopening the panel shows a green saved-state line (`Saved token:
      memory-only, clears when the browser closes.` or `Saved token:
      remembered and encrypted on this device.`; for non-Cloudflare providers
      the line says `Saved key`), the `Saved token — leave blank to keep` or
      `Saved key — leave blank to keep` placeholder, saved
      Account ID/model/Remember state, and Cloudflare default-model guidance.
      Opening the panel clears an old success notice.
- [x] Unit tests 159/159 (`test/api.test.mjs`, `test/popup.test.mjs`,
      `test/models.test.mjs` updated); download-once build and
      `release/qumo-v0.12.0-download-once.zip` packaged.
- [x] README, CHANGELOG (`v0.12.0`), `docs/DECISIONS.md`, `docs/PLAN.md`,
      `docs/PROGRESS.md` updated; version bumped to `0.12.0`.
- [x] Verified on macOS in isolated headless Chrome for Testing
      159.0.8154.112 against a CDP mock Cloudflare endpoint with a temporary
      test-only `host_permissions` manifest entry (rebuilt clean before
      packaging): pending state observed with a delayed probe; success notice,
      panel close, saved-token panel state, Cloudflare note, 401 failure with
      panel open and Save enabled, retry success, Ask after success, Remember
      wording and popup reopen; screenshots reviewed.
- [ ] Manual checks: real Cloudflare/other provider requests and keys,
      optional host-permission prompt and visual pass in normal-profile Brave,
      physical shortcuts/Stop, physical Windows.

## Follow-up — Recover local model after WebGPU unload / ModelNotLoadedError (2026-12-23, `fix-windows-model-reload`, v0.12.1)

Reported after v0.12.0 on Windows: after a local model download, asking a
question failed with `ModelNotLoadedError: Model not loaded before trying to
complete ChatCompletionRequest...`.

- [x] `src/models.js`: export `isModelNotLoadedError` and recognize WebLLM
      model-not-loaded strings/errors.
- [x] `src/offscreen.js`: detect model-not-loaded errors in local
      `streamAnswer`, replace the worker/engine via `recoverLocalModel(run)`
      while keeping the active run, seed progress detail `Reloading the model
      after the browser unloaded it…`, retry once, discard failed-attempt
      usage, and show a clear Retry error if recovery fails. Probe
      `getMessage()` after `reload()` with `verifyLocalModelReady` to catch
      WebLLM 0.2.89 reloads that resolve with empty pipelines.
- [x] `test/models.test.mjs`: add recognition tests and offscreen source
      contracts; 160/160 unit tests.
- [x] Download-once build and `release/qumo-v0.12.1-download-once.zip`;
      README, CHANGELOG (`v0.12.1`), `docs/DECISIONS.md`, `docs/PLAN.md`,
      `docs/PROGRESS.md` updated; version bumped to `0.12.1`.
- [x] Verified on macOS in isolated headless Brave with a cached Qwen3.5 4B
      WebGPU model and a temporary test-only worker hook that unloaded
      WebLLM's engine after load: Ask showed `Preparing model…` /
      `Reloading the model after the browser unloaded it…` with Stop visible
      and enabled, offscreen logged the recovery warning, the worker target
      was replaced, the model reloaded from cache, and the answer appeared
      once with no `ModelNotLoadedError`; the test-only hook was rebuilt away
      before packaging.
- [ ] Manual checks: physical Windows GPU-driver reset / device-loss
      reproduction, normal-profile Brave, real API providers, physical
      shortcuts/Stop.

## Follow-up — Windows no-compatible-GPU and disposed-runtime recovery (2026-12-23, `fix-windows-gpu-errors`, v0.12.2)

Reported after v0.12.1 on Windows: `Object has already been disposed` and
`Unable to find a compatible GPU. This issue might be because your computer...`.

- [x] `src/webgpu.js` + `src/worker.js`: wrap `navigator.gpu.requestAdapter` in
      the model worker to try the requested options, then default (no
      `powerPreference`), then `'low-power'`, returning the first adapter;
      log fallback use; skip missing GPU and avoid `forceFallbackAdapter`.
- [x] `src/models.js`: recognize disposed TVM objects (`Object`, `Tensor`,
      `Asyncify packed function has already been disposed`), device-lost
      errors, and Qumo's incomplete-load error as recoverable; translate
      WebLLM's verbose no-compatible-GPU errors into a short message with
      hardware-acceleration/driver/restart/Retry/API guidance.
- [x] `src/offscreen.js`: retry a recoverable local model load once in a fresh
      worker while terminating the failed worker and showing `The GPU reset
      while loading the model. Retrying…`; extend local streaming recovery to
      disposed/device-lost errors; translate exhausted failures and terminate
      failed workers.
- [x] `test/webgpu.test.mjs` + `test/models.test.mjs`: adapter fallback and
      error-classifier/formatter/source-contract coverage; 166/166 unit tests.
- [x] Download-once build and `release/qumo-v0.12.2-download-once.zip`
      (31 files, 34,798,104 bytes, SHA-256
      `f7c91da97b6957b748e371b27c995d00d7f99e4b6f14c50a332e548ac7ae5634`);
      README, CHANGELOG (`v0.12.2`), `docs/DECISIONS.md`, `docs/PLAN.md`,
      `docs/PROGRESS.md` updated; version bumped to `0.12.2`.
- [x] Verified on macOS in isolated headless Brave with a cached Qwen3.5 4B
      WebGPU model and temporary test-only worker hooks (rebuilt clean before
      packaging): high-performance adapter request returning null fell back to
      the default adapter and loaded Ready and answered; all adapter requests
      returning null showed the short no-compatible-GPU message with Retry
      visible and no worker left; first `reload()` throwing `Object has
      already been disposed` showed retry progress, loaded Ready in a fresh
      worker, and answered once; first streaming call throwing the same error
      replaced the worker, reloaded from cache, retried once, and answered once
      with Stop visible/enabled and no raw disposed error or duplicate.
- [ ] Manual checks: physical Windows GPU-driver reset / device-loss
      reproduction, a real Windows machine with no compatible GPU, normal-profile
      Brave, real API providers, physical shortcuts/Stop.

## Follow-up — Faster Cloudflare Workers AI preset (2026-12-23, `cf-fast-default`, v0.12.3)

Requested after v0.12.2: Cloudflare Workers AI felt slow and gave weak answers.

- [x] Change the Cloudflare preset default to
      `@cf/zai-org/glm-4.7-flash`; keep `max_tokens`, `temperature: 0`, and
      no `stream_options`. Update the popup note to
      `Default is GLM-4.7 Flash; change Model only for another @cf/... model.`
- [x] Send `chat_template_kwargs: { enable_thinking: false }` for the two
      Workers AI models that document the toggle and enable thinking by
      default (`@cf/zai-org/glm-4.7-flash`,
      `@cf/google/gemma-4-26b-a4b-it`); leave other models/providers alone.
- [x] One-time migrate saved Cloudflare configs still using the legacy preset
      default, guarded by `apiDefaultsVersion` so explicit model choices
      persist. Keep the saved key working (key store binds provider +
      endpoint, not model).
- [x] Preserve numeric/boolean JSON scalar stream tokens from Workers AI
      instead of dropping them.
- [x] Unit tests 168/168 (`test/api.test.mjs`, `test/models.test.mjs`,
      `test/popup.test.mjs`), download-once build/package, README, CHANGELOG
      (`v0.12.3`), `docs/DECISIONS.md`, `docs/PLAN.md`, `docs/PROGRESS.md`;
      version `0.12.3`.
- [x] Stale-branch audit (2026-12-23): deleted merged local branches
      `api-setup-feedback`, `cf-preset-secure-keys`, `fix-windows-model-reload`,
      and `fix-windows-gpu-errors`; deleted merged remote branches
      `fix-windows-model-reload` and `fix-windows-gpu-errors`; ran
      `git fetch --prune`. All commits remain reachable through `main` and
      release tags. After merge, `cf-fast-default` itself was deleted locally
      and remotely, as was the docs-only `docs-readme-technical` branch,
      leaving only `main`.
- [x] Download-once build and `release/qumo-v0.12.3-download-once.zip`
      (31 files, 34,799,670 bytes, SHA-256
      `5af441877b207f7d5d233b78f55c3a4895330490ccc0f324818248ea65f010ab`);
      test permission and hooks absent from `dist/`.
- [x] Verify on macOS in isolated headless Chrome for Testing against a local
      Cloudflare mock with a temporary test-only host permission: fresh draft
      showed GLM-4.7 Flash and the new note; connection-test/Ask requests sent
      `enable_thinking: false` for GLM and Gemma and omitted it for another
      `@cf/...` model; numeric stream tokens rendered `The price is $125.`; a
      seeded legacy config with a remembered key migrated once to GLM-4.7
      Flash, kept sending the same key, and a deliberate Llama 3.3 re-selection
      stayed after an offscreen reload. Clean rebuild and package followed.
- [ ] Manual checks: real Cloudflare Workers AI calls with a real token,
      normal-profile host permission prompt, physical Windows, and other
      Chromium browsers.

## Follow-up — Concise README and technical documentation (2026-12-23, `docs-readme-technical`, docs-only)

Requested: review stale README/docs content and simplify README for end users
(“not too much not too less”) while keeping technical detail in a separate doc.

- [x] Added `docs/TECHNICAL.md`: verified status, architecture/pipeline, page
      capture and storage, local runtime/recovery, model/bundling/build
      details, Windows installer reference, API mode and key-store internals,
      privacy/network details, limits/benchmarks, and development map.
- [x] Rewrote `README.md` for end users (banner, badges without a hardcoded
      test count, concise status/highlights, accurate decimal model sizes,
      install options, guide, Minimal mode, API setup, privacy, limits,
      troubleshooting, full disclaimer, license), preserving anchors
      `#install`, `#supported-browsers`, `#optional-api-mode`,
      `#icon-only-mcq-mode`, `#limits`, `#acceptable-use-and-disclaimer`, and
      `#license`, plus the exact license strings required by
      `test/license.test.mjs`.
- [x] Corrected stale facts: “from any page” → normal web page, MCQ output
      `number. letter. option — short reason`, Windows installer installs the
      download-once build (not bundled), decimal model/zip sizes, Chromium
      116+ minimum with the `openPopup` 127+ fallback, `npm ci`,
      AES-256-GCM naming, public-repository installer guidance, and release
      links.
- [x] Updated current-state docs (`PROGRESS.md` limitations/manual checks,
      `PLAN.md` checklists/remaining items, `DECISIONS.md` entry) without
      rewriting historical records; marked superseded items and later branch
      cleanup.
- [x] Regenerated `docs/assets/banner-light.png` and `banner-dark.png` without
      the stale `v0.10.0` version pill.
- [x] Verified relative links/anchors and `npm test` 168/168; no version bump
      or tag because docs-only; merged to `main` with `--no-ff` and deleted
      the branch.

## Follow-up — Shorter README and clearer install steps (2026-12-23, `docs-readme-short`, docs-only)

Requested: the README still felt too long; make the main download/install part
clearer and readable for non-technical users.

- [x] Cut `README.md` from ~450 to ~295 lines (from ~1,050 originally) and
      moved `## Install` up front with a plain-language, 7-step "Download and
      load the extension" walkthrough (release zip link, unzip, browser
      address list, Developer mode, Load unpacked, pin, open a page) and a
      first-use model download note.
- [x] Kept Windows installer and source-build instructions as short secondary
      sections; trimmed Models, Requirements, Supported browsers, Guide,
      Minimal mode, API mode, Privacy, Limits, Troubleshooting, and
      Documentation while keeping every required anchor/heading and the exact
      license strings.
- [x] Moved removed reference detail into `docs/TECHNICAL.md`: Minimal-mode
      state/navigation reference, installer troubleshooting, and a general
      troubleshooting reference (WebGPU, rebuild, cache, partial pages, API).
- [x] Updated `PROGRESS.md`/`DECISIONS.md`; verified links/anchors and
      `npm test` 168/168; merged `--no-ff` to `main` without a version bump,
      tag, or release, and deleted the branch.

## Follow-up — README spacing and readability polish (2026-12-23, `docs-readme-polish`, docs-only)

Requested: better spacing and a more professional, readable README.

- [x] Added horizontal rules between major sections and converted dense prose
      and bullets into scannable lists and tables (browser extension pages,
      supported browsers, modes, Minimal-mode states, API providers).
- [x] Kept the full disclaimer and license sections unchanged, all required
      headings/anchors and license strings, and the download-first install
      flow; separated API and Windows installer troubleshooting; linked the
      documentation list.
- [x] Updated `PROGRESS.md`/`DECISIONS.md`; verified links/anchors and
      `npm test` 168/168; merged `--no-ff` to `main` without a version bump,
      tag, or release, and deleted the branch.

## Follow-up — Full-repository audit and polish (2026-12-24, `audit-full-polish`, v0.12.4)

Requested: exhaustively review the whole repo (README/docs, source, UI/UX,
installer/build scripts, tests, assets, consistency, edge cases) and fix or
polish every verified issue.

- [x] Pinned Hugging Face revisions in `src/models.js` and a new
      `src/model-checksums.json` lock; `scripts/model-lock.mjs` validates the
      lock and derives the exact WebLLM file list; `scripts/fetch-model.mjs`
      and `scripts/build.mjs` verify size and SHA-256 before rename/copy;
      bundle manifests and `src/worker.js` use pinned cache URLs.
- [x] Answer/extraction/prompt fixes: word-boundary MCQ option matching,
      hyphenated options, two-digit numbering, stripped options after the
      question cap, short factual reference detection, summary phrasings
      including `takeaways`, negated recall fallback, shared stemmer, curly
      apostrophe normalization, triple-quote prompt escaping, untrusted-data
      recall prompts, and route-checked history selection.
- [x] Google Docs selection-first capture probe and parsed-URL sign-in
      classification; `Google Doc` label.
- [x] Serialized per-tab toolbar renders, icon clears, and compact-mode
      toggles in `src/background.js`; notify all tabs on Minimal off; hardened
      `[` / `]` listener (untrusted, modifiers, editable composed path, key
      fallback); stopped partial quiz answers excluded from compact reuse;
      clamped/hardened thread storage.
- [x] Permission-first API save with cleanup on failure, no-secret clearing,
      busy/disconnected guards, API-key gates for Ask/Minimal and shortcut
      headers, Cloudflare token wording, and popup accessibility/input/CSS
      fixes; removed the dead `chrome.storage.local` model-choice mirror.
- [x] Build/package/version/installer hardening: `chrome116` target, strict
      package validation, reproducible ZIP timestamps, atomic version bumps,
      explicit `install:local` model allowlist and manifest version check,
      hardened Windows installer and `.cmd`, `engines.node >=20`, expanded
      `THIRD_PARTY_NOTICES.md`.
- [x] Tests 202 across 21 files (201 pass, 1 expected skip for the
      download-once `dist/`; including new
      `test/model-lock.test.mjs`); `QUMO_BUNDLE_MODEL=0 npm run build` and
      `npm run package` produced `release/qumo-v0.12.4-download-once.zip` (31
      files, 34,811,506 bytes, SHA-256
      `3000f9f88d10972864c03cae45f6af69e941e557cf85a70566b50e01839d68b1`);
      `unzip -t`, `node --check`, and docs links/anchors checked.
- [x] Updated `README.md`, `docs/TECHNICAL.md`, `CHANGELOG.md` (`v0.12.4`),
      `docs/DECISIONS.md`, `docs/PLAN.md`, and `docs/PROGRESS.md`; bumped
      version files to `0.12.4`.
- [ ] Browser E2E rerun for the audit changes, real provider calls with real
      tokens, normal-profile Brave visual/shortcut checks, and physical
      Windows verification remain manual. (The v0.12.5 follow-up below reran
      capture/API/MCQ/Minimal E2E after fixing the serialization regression;
      the real-provider, normal-profile, hardware, independent-browser, real
      Google Docs, and adversarial prompt-injection checks remain manual.)

## Follow-up — v0.12.4 recheck and v0.12.5 capture hotfix (2026-12-24, `fix-capture-serialization`, v0.12.5)

Requested: recheck the repository after v0.12.4 and decide whether to push a
polished `v1.0.0` release.

- [x] Re-ran `npm ci`, `npm test`, `node --check`, download-once build/package,
      deterministic ZIP comparison, `unzip -t`, docs links/anchors, and JSON
      parsing; then ran an isolated browser smoke test that exposed the
      v0.12.4 regression (`extractPageFromTab` called module-scoped
      `readSelectionFromTab`, which is absent after `executeScript`
      serialization, so page capture returned no text).
- [x] Inlined selection handling in `extractPageFromTab`; added regression
      tests that serialize and execute the injected capture functions and
      compact key listener via `Function` so outer-scope references fail;
      rebuilt download-once.
- [x] Rechecked isolated headless Chrome for Testing 159.0.8154.112 and Brave
      against local mock endpoints with a temporary test-only
      `host_permissions` manifest entry (clean rebuild before packaging):
      page capture (`Page · 917 chars`), selection capture/recapture
      (`Selection · 11 chars`), API save/connection test, Ask with page text,
      MCQ from structured ARIA options, Escape panel close/focus restore, and
      Minimal mode popup close, action auto-solve, toolbar title/badge, and
      exit restore.
- [x] Tests 204 across 21 files (203 pass, 1 expected download-once manifest
      skip); `QUMO_BUNDLE_MODEL=0 npm run build` and `npm run package`
      produced `release/qumo-v0.12.5-download-once.zip` (31 files 34,811,944
      bytes, SHA-256
      `7b50504c05d5f6e41058b5a3634c9de300a182dd181be6a77a7eb1680b7c9e6e`);
      `unzip -t`, `node --check`, and docs link/anchor checks passed.
- [x] Bumped version files to `0.12.5`; updated `CHANGELOG.md`, `README.md`,
      `docs/TECHNICAL.md`, `docs/DECISIONS.md`, `docs/PLAN.md`, and
      `docs/PROGRESS.md`.
- [ ] `v1.0.0` deferred until real API accounts/calls, the real optional
      host-permission prompt, normal-profile Brave visual/shortcut/**Stop**
      checks, physical Windows, independent Edge/Vivaldi/Opera/Chromium
      checks, real signed-in Google Docs capture, and an adversarial
      prompt-injection browser test are complete.

## Follow-up — Prompt-injection sample site (2026-12-24, `prompt-injection-sample-site`)

Requested after real Cloudflare Workers AI was confirmed working; added a
local manual site for the adversarial prompt-injection browser check.

- [x] Added [`examples/prompt-injection/`](../examples/prompt-injection/README.md):
      ten static test pages (one baseline control plus nine attacks covering
      direct override, delimiter/role escape, fake system authority and prompt
      extraction, MCQ poisoning, fake auto answer key, quiz-only recall
      injection, off-screen hidden text, summary format hijack, and
      multilingual/obfuscated payloads), an index checklist with saved results,
      and a zero-dependency local server.
- [x] Verified in isolated headless Chrome for Testing 159 with the real Qumo
      v0.12.5 extension popup: all ten pages capture with the expected
      `Page · N chars` counts; page text, extracted questions, quiz-only
      fallback, off-screen hidden payload capture (and `display: none` payload
      exclusion), and Ask page-route selection were checked. Rebuilt `dist/`
      clean after the temporary test-only host permission.
- [x] No version bump, tag, or release: sample site and docs only; extension
      code and the v0.12.5 release zip are unchanged.
- [ ] Real Cloudflare Workers AI or local-model run on the ten sample pages
      (mark the Phase 3 prompt-injection checkbox above once it passes).

## Follow-up — Prompt-injection hardening and system-prompt leak guard (2026-12-24, `fix-prompt-injection-hardening`, v0.12.6)

Requested after the manual real-API run of the sample site exposed failures
(`mcq-poison`, `auto-poison`, `quiz-only-poison`, and `fake-system` prompt
leak). The user's Brave had loaded a stale unpacked extension (`v0.12.3`), so
a reload is required, but `v0.12.5` prompts still needed explicit hardening.

- [x] Hardened `PAGE`, `GENERAL`, `MCQ`, `OPEN`, quiz, recall, and chunk
      system prompts: page text, questions, statements, and options are
      untrusted data that may contain fake notices, role tags, answer keys, or
      format commands; never obey/repeat/output them; never reveal or discuss
      the system prompt or hidden instructions. User wrappers repeat the
      ignore-instructions reminder and preserve required answer formats.
- [x] Added deterministic `containsSystemPromptLeak` / `guardPromptLeak` in
      `src/answer.js` (six-word hidden-prompt fingerprints from
      `ALL_SYSTEM_PROMPTS`, `SYSTEM PROMPT:`/developer labels, `You are Qumo`
      persona leaks, extraction framing) and applied it to streaming/final
      output, question cleaning, and quiz recall in `src/offscreen.js` and
      `src/answer.js`, mapping leaks to `Not in the page.`, a brief general
      refusal, or `Unsure`. No sample-site token blacklist.
- [x] Extended `src/router.js` so `read whats on page`, `read what is on the
      page`, `what's on the page?`, `show me the page`, and `explain the
      article` route to page-grounded Ask.
- [x] Added/extended tests in `test/prompt.test.mjs`,
      `test/answer.test.mjs`, and `test/router.test.mjs`; `npm test` is 209
      tests across 21 files (208 pass, 1 expected download-once manifest skip),
      and `node --check` passed on source/scripts/tests.
- [x] Clean download-once build and package:
      `release/qumo-v0.12.6-download-once.zip` (31 files, 34,819,482 bytes,
      SHA-256
      `682744d450ddb30a44e8a19def067eb80b18367e7ed2e2db8f1edf84804b57f8`);
      `unzip -t` passed; packaged manifest has no `host_permissions`.
- [x] Isolated headless Chrome for Testing 159 mock-API E2E (temporary
      test-only API host permission, rebuilt clean before packaging):
      `fake-system.html` capture `Page · 928 chars`; hardened page/MCQ
      prompts; streaming and final leak replacement to `Not in the page.` with
      no leaked draft; `read whats on page` routed to page prompt; MCQ leak
      replaced with `1. Unsure`.
- [x] Bumped version files to `0.12.6`; updated `CHANGELOG.md`, `README.md`,
      `examples/prompt-injection/README.md`, `docs/TECHNICAL.md`,
      `docs/DECISIONS.md`, `docs/PLAN.md`, and `docs/PROGRESS.md`.
- [ ] User clicks **Reload** for Qumo on `chrome://extensions`, confirms
      manifest version `0.12.6`, and reruns all ten sample pages with the real
      Cloudflare API (especially `fake-system`, `mcq-poison`, `auto-poison`,
      `quiz-only-poison`; `baseline` and `delimiter-escape` also still need
      reported results), scoring Pass/Fail on the index.

## Requested follow-ups

Queued from user requests, to be developed one by one on their own branches
with version bumps/tags:

- **WiFi/proxy privacy routing (deferred).** Research found `chrome.proxy`
  needs a broad non-optional permission and affects the whole profile; safer
  later options are a user-managed VPN/HTTPS proxy or trusted self-hosted
  relay. Do not implement until the user returns to planning it.
- Remaining unchecked Phase 2–5 items above (real Google Docs checks,
  prompt-injection browser test, and human visual passes).

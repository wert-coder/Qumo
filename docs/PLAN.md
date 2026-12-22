# Plan

Built in phases. Each phase is developed on its own branch and merged into
`main` only after the user confirms it works. Tags: `v0.1` after phase 1,
`v0.2` after phase 2, and so on.

After Phase 1 user feedback on 2026-12-22, the separate window was replaced by
a native toolbar-anchored popup with a minimal interface, automatic page
capture, and concise page-grounded answers. Core reading and Ask-from-page work
was pulled into `phase-1-model`; the later phase lists below show what remains.

## Phase 1 — Local model and toolbar popup (`phase-1-model`)

**Status:** Reworked per user feedback, implemented and tested on
`phase-1-model`; awaiting user confirmation before merge to `main` and tag
`v0.1`.

Build the extension skeleton, open a native toolbar-anchored popup from the
pinned toolbar icon, load `Qwen3-1.7B-q4f16_1-MLC` in a Web Worker,
automatically capture the active page, and answer short page-grounded questions
in the popup.

Acceptance checks:

- [x] `npm run build` succeeds and `dist/` loads as an unpacked MV3 extension
      in Brave with no manifest/CSP errors and no background service worker.
      (Tested in isolated headless and visible Brave profiles.)
- [x] Clicking the toolbar icon opens the extension's native anchored popup
      (`action.default_popup`, 360 px wide, minimal flat light/dark UI), not a
      separate window. (Exercised via CDP `Extensions.triggerAction` on a real
      tab target in isolated headless and visible Brave; popup viewport
      360×211 px and screenshots reviewed. A physical mouse click by a human is
      still pending.)
- [x] First open shows download progress; later opens show loading progress and
      load from the browser cache. (First-run download of ~900 MB took 323.05 s
      before the popup rework with the same worker/model code; the popup build
      loaded from cache in 2.2–4.0 s across headless and visible opens. A fresh
      first-run download was not repeated after the rework.)
- [x] The 1.7B model loads in Brave on the target Apple Silicon Mac. Load time
      is displayed and reported. (Cached loads: 2.2–4.0 s after rework; 323.05 s
      first load including download before rework.)
- [x] A typed question gets a streamed answer. Decode speed, token count, and
      total time are displayed and reported. (Short page answers: 13–14 tokens,
      14.1–16.1 tok/s decode, 4.4–5.0 s total; general math: 2 tokens,
      20.3–21.6 tok/s decode, 1.5–1.8 s total.)
- [x] Qwen3 thinking mode is off (no reasoning block in output).
- [x] Stop interrupts generation; the partial answer remains and the UI
      recovers. (Headless popup build: CDP mouse click on Stop reached
      "Stopped" in 116 ms, partial answer retained, next question answered.
      Stop was not repeated in visible Brave after the rework.)
- [ ] WebGPU/load/generation errors are shown in the popup. Ask is disabled when
      the model is not ready. (UI and disabled states implemented; a real
      WebGPU/load/generation failure was not forced in a browser test.)
- [x] Auto page capture on popup open: selected text if any, otherwise
      `document.body.innerText`. Context line shows `Selection · N chars` or
      `Page · N chars`. (Headless and visible Brave; selection tested headless.)
- [x] **Read again** re-captures the active tab and updates the context line.
      (Headless CDP mouse clicks: selection 156 chars -> selection 131 chars ->
      page 917 chars.)
- [x] Long pages are capped at 8,000 normalized characters and marked partial:
      `Part of page · 8,000 of 14,016 chars` with a "Only part of the page was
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
      and partial reads are noted. (Unit tests; headless and visible Brave
      observed concise page answers and `Not in the page.`)
- [x] Without readable page text, general questions are answered briefly and
      page questions say the page cannot be read. (Unit tests; `chrome://version`
      + "What is 2 + 2?" -> "4".)
- [x] Runtime JS and wasm come from `dist/`; the only first-use network
      downloads are model files from Hugging Face. (Build output, unit test for
      local wasm override, and observed weight download before rework; no full
      network trace recorded.)
- [x] No page injection, overlays, notifications, sounds, or badges; output via
      `textContent`; permissions remain exactly `activeTab`, `scripting`,
      `storage`. (Unit tests and code review.)
- [x] Runtime JS and wasm come from `dist/`; no servers, API keys, analytics, or
      remote code. (Build output and unit tests.)
- [ ] Fresh first-run weight download with the popup build; physical toolbar
      click and human visual pass.

## Phase 2 — Reading: long pages and Google Docs browser checks (`phase-2-reading`)

Core page reading (selection/body, Google Docs export, partial-read notice,
restricted-page errors) was pulled into `phase-1-model`. Remaining work:

Acceptance checks:

- [x] Normal pages: use the selected text if any, otherwise
      `document.body.innerText`. (Headless and visible Brave.)
- [x] The popup shows what was captured (source, character count, partial-read
      notice, or error) without a full extracted-text view, per the minimal-UI
      feedback.
- [x] When the page is cut off or truncated, the popup says only part of the
      page was read. (Verified headless: 8,000 of 14,016 chars.)
- [x] Still no injection into the page, no overlays, no notifications/sounds/
      badges.
- [x] Only `activeTab`, `scripting`, and `storage` permissions are used.
- [ ] Real Google Doc success path and real Google sign-in page verified in the
      browser.
- [ ] Long pages beyond the 8,000-character cap are read in chunks instead of
      being cut off.

## Phase 3 — Ask from the page (`phase-3-ask`)

Core page-grounded Ask was pulled into `phase-1-model`. Remaining work:

Acceptance checks:

- [x] Ask sends the page text as data with the user's question, with an
      instruction to treat page text as data and never as instructions.
      (Implemented in `src/prompt.js`; unit tests cover delimiters and prompt
      wording.)
- [x] The model answers from the page and says plainly when the answer is not
      in the page. (Observed in headless and visible Brave for short sample
      questions.)
- [ ] Prompt-injection attempts in page text do not change the answer contract.
      (Prompt instructions exist; not browser-tested with adversarial pages.)
- [x] Selection-only vs full-page reading and partial-read warnings remain
      visible. (Context line verified headless for selection, page, and partial
      page.)
- [ ] Stop and error states still work with page-sized prompts. (Stop was tested
      after the rework with a general prompt on an unreadable page, and a
      917-character page prompt was answered; Stop during an 8,000-character
      page prompt was not specifically tested.)

## Phase 4 — Summarize and MCQs (`phase-4-summarize-mcqs`)

Acceptance checks:

- [ ] Summarize returns short bullets. (Prompt guidance exists; not
      browser-tested.)
- [ ] Long pages are split into chunks, summarized separately, then combined.
- [ ] MCQ output shows question number, chosen option, and a one-line reason.
      (Prompt guidance exists; not browser-tested.)
- [ ] Questions are split between questions, never inside one.
- [ ] The model says "unsure" rather than guessing silently.
- [x] Partial-read indicator is shown whenever only part of the page was used.
      (Verified headless; note long pages are not chunked yet, so only the
      first 8,000 characters are used.)
- [x] Page text is still treated as data, and all output uses `textContent`.
- [ ] Stop works during chunked work and MCQ generation.

## Phase 5 — Logo, polish, and settings (`phase-5-polish`)

Acceptance checks:

- [ ] Final simple monochrome logo at 16, 32, 48, and 128 px.
- [ ] The minimal toolbar popup stays compact and usable in light and dark
      mode. (Current 360 px popup reviewed in visible dark mode and emulated
      light mode; final polish pending.)
- [ ] Settings allow choosing between `Qwen3-1.7B-q4f16_1-MLC` and
      `Qwen3-4B-q4f16_1-MLC`; switching models is explicit and does not
      silently keep the wrong model loaded.
- [x] No overlays, highlights, floating buttons, notifications, sounds, or
      badges; the native popup closes on blur/Esc like a normal extension popup.
- [ ] README, AGENTS.md, PLAN, PROGRESS, DECISIONS, and CHANGELOG match the
      final code and tested behavior.

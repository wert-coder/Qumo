# Plan

Built in phases. Each phase is developed on its own branch and merged into
`main` only after the user confirms it works. Tags: `v0.1` after phase 1,
`v0.2` after phase 2, and so on.

## Phase 1 — Local model (`phase-1-model`)

Build the extension skeleton, open a separate window from the toolbar icon,
load `Qwen3-1.7B-q4f16_1-MLC` in a Web Worker, and answer a typed question.

Acceptance checks:

- [ ] `npm run build` succeeds and `dist/` loads as an unpacked MV3 extension
      in Brave with no manifest/CSP errors.
- [ ] Clicking the toolbar icon opens a compact separate window. Clicking it
      again focuses the same window, updates the target tab ID, and does not
      reload the model.
- [ ] First open shows download progress; later opens show loading progress
      and reuse the browser cache.
- [ ] The 1.7B model loads in Brave on the target Apple Silicon Mac. Load time
      is displayed and reported.
- [ ] A typed question gets a streamed answer. Decode speed and token count
      are displayed and reported.
- [ ] Qwen3 thinking mode is off (no reasoning block in output).
- [ ] Stop interrupts generation; the partial answer remains and the UI
      recovers.
- [ ] WebGPU/load/generation errors are shown in the window. Ask is disabled
      when the model is not ready.
- [ ] Esc minimizes the window.
- [ ] Runtime JS and wasm come from `dist/`; the only first-use network
      downloads are model files from Hugging Face.
- [ ] No page reading yet. If the model is unusable in Brave, stop and discuss
      Ollama with the user.

## Phase 2 — Reading pages (`phase-2-reading`)

Read a Google Doc and a normal page, and show the extracted text before
connecting it to model prompts.

Acceptance checks:

- [ ] Google Docs: from inside the tab, fetch
      `/document/d/ID/export?format=txt`, preserving any `/u/N/` segment.
- [ ] A Google Docs error or sign-in page is detected and reported as such,
      not treated as document text.
- [ ] Normal pages: use the selected text if any, otherwise
      `document.body.innerText`.
- [ ] Extracted text is shown in the window.
- [ ] When the page is cut off or truncated, the window says only part of the
      page was read.
- [ ] Still no injection into the page, no overlays, no notifications/sounds/
      badges.
- [ ] Only `activeTab`, `scripting`, and `storage` permissions are used.

## Phase 3 — Ask from the page (`phase-3-ask`)

Connect page reading to **Ask**. Answers come from the page.

Acceptance checks:

- [ ] Ask sends the page text as data with the user's question, with an
      instruction to treat page text as data and never as instructions.
- [ ] The model answers from the page and says plainly when the answer is not
      in the page.
- [ ] Prompt-injection attempts in page text do not change the answer
      contract.
- [ ] Selection-only vs full-page reading and partial-read warnings remain
      visible.
- [ ] Stop and error states still work with page-sized prompts.

## Phase 4 — Summarize and MCQs (`phase-4-summarize-mcqs`)

Acceptance checks:

- [ ] Summarize returns short bullets.
- [ ] Long pages are split into chunks, summarized separately, then combined.
- [ ] MCQ output shows question number, chosen option, and a one-line reason.
- [ ] Questions are split between questions, never inside one.
- [ ] The model says "unsure" rather than guessing silently.
- [ ] Partial-read indicator is shown whenever only part of the page was used.
- [ ] Page text is still treated as data, and all output uses `textContent`.
- [ ] Stop works during chunked work and MCQ generation.

## Phase 5 — Logo, polish, and settings (`phase-5-polish`)

Acceptance checks:

- [ ] Final simple monochrome logo at 16, 32, 48, and 128 px.
- [ ] Compact window about 340 × 440, usable in light and dark mode.
- [ ] Settings allow choosing between `Qwen3-1.7B-q4f16_1-MLC` and
      `Qwen3-4B-q4f16_1-MLC`; switching models is explicit and does not
      silently keep the wrong model loaded.
- [ ] Esc minimizes; no overlays, highlights, floating buttons, notifications,
      sounds, or badges.
- [ ] README, AGENTS.md, PLAN, PROGRESS, DECISIONS, and CHANGELOG match the
      final code and tested behavior.

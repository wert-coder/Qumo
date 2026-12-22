# Changelog

User-visible changes by phase. Dates are in UTC.

## Phase 1 — Local model and toolbar popup (reworked on `phase-1-model`, awaiting confirmation)

- Added the Page Notes Manifest V3 extension for Brave with only `activeTab`,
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
- Separate page and general system prompts: with page text, answers use only
  the page; without readable page text, general questions are still answered
  briefly and page questions say the page cannot be read. Summaries ask for
  short bullets and MCQs for option plus one-line reason or "Unsure".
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
- Long-page chunking, structured summary/MCQ modes, settings/model picker, and
  the final logo are later phases.

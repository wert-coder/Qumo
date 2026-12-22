# Changelog

User-visible changes by phase. Dates are in UTC.

## Phase 1 — Local model (implemented on `phase-1-model`, awaiting confirmation)

- Added the Page Notes Manifest V3 extension skeleton for Brave.
- Clicking the toolbar icon opens or reuses a compact separate window and
  records the clicked tab ID.
- Runs `Qwen3-1.7B-q4f16_1-MLC` locally in a Web Worker with WebGPU; thinking
  mode is off.
- Hides WebLLM's empty thinking block so answers show only the actual reply.
- Shows model download progress, loading, ready, working, stopped, and error
  states, plus the measured model load time.
- Typed questions stream answers; token count and decode speed are shown.
- Stop interrupts generation. Esc minimizes the window.
- Model weights download from Hugging Face on first use. The WebAssembly runtime
  library is bundled locally at build time.
- Page reading, summaries, MCQs, settings, and the final logo are not in this
  phase.

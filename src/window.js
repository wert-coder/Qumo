import { WebWorkerMLCEngine } from '@mlc-ai/web-llm';
import { stripEmptyThinkingBlock } from './answer.js';
import { DEFAULT_MODEL, DEFAULT_MODEL_ID } from './models.js';
import { WINDOW_STATE_KEY } from './shared.js';

const SYSTEM_PROMPT =
  'You are Page Notes, a concise assistant. Answer the user directly and accurately. ' +
  'If you do not know or the information is not present, say so plainly. Do not invent facts.';

const modelBadge = document.querySelector('#model-badge');
const statusEl = document.querySelector('#status');
const statusText = document.querySelector('#status-text');
const statusDetail = document.querySelector('#status-detail');
const progress = document.querySelector('#progress');
const outputPanel = document.querySelector('#output-panel');
const placeholder = document.querySelector('#placeholder');
const answerEl = document.querySelector('#answer');
const statsEl = document.querySelector('#stats');
const form = document.querySelector('#ask-form');
const questionInput = document.querySelector('#question');
const askButton = document.querySelector('#ask-button');
const stopButton = document.querySelector('#stop-button');

let worker = null;
let engine = null;
let ready = false;
let busy = false;
let stopRequested = false;
let loadedInSeconds = null;
let targetTabId = null;

modelBadge.textContent = DEFAULT_MODEL.label;

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.round(seconds % 60);
  return `${minutes} m ${remainder} s`;
}

function normalizeError(error) {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function updateControls() {
  askButton.disabled = !(ready && !busy);
  stopButton.disabled = !(ready && busy && !stopRequested);
  questionInput.disabled = !ready;
}

function setStatus(state, text, detail = '') {
  statusEl.dataset.state = state;
  statusText.textContent = text;
  if (detail) {
    statusDetail.textContent = detail;
    statusDetail.hidden = false;
  } else {
    statusDetail.textContent = '';
    statusDetail.hidden = true;
  }
  if (state !== 'loading') {
    progress.hidden = true;
  }
}

function showFailure(message) {
  ready = false;
  busy = false;
  engine = null;
  progress.hidden = true;
  placeholder.hidden = true;
  answerEl.textContent = message;
  answerEl.classList.add('error-text');
  setStatus('error', 'Cannot run the model', message);
  updateControls();
}

function formatUsage(usage, stopped) {
  if (!usage) return stopped ? 'Stopped' : '';
  const extra = usage.extra ?? {};
  const parts = [];
  if (Number.isFinite(usage.completion_tokens)) {
    parts.push(`${usage.completion_tokens} tokens`);
  }
  if (Number.isFinite(extra.decode_tokens_per_s)) {
    parts.push(`${extra.decode_tokens_per_s.toFixed(1)} tok/s decode`);
  }
  if (Number.isFinite(extra.e2e_latency_s)) {
    parts.push(`${extra.e2e_latency_s.toFixed(1)} s total`);
  }
  return parts.join(' · ');
}

function handleWorkerError(event) {
  console.error('[Page Notes] Model worker error.', event);
  if (busy) {
    busy = false;
    stopRequested = false;
  }
  showFailure(
    `The model worker stopped: ${event.message || 'unknown worker error'}. ` +
      'Close this window and open it again to retry.',
  );
}

async function loadModel() {
  if (!navigator.gpu) {
    showFailure(
      'WebGPU is not available in this Brave window. Page Notes needs WebGPU to run the model locally.',
    );
    return;
  }

  setStatus(
    'loading',
    'Preparing model…',
    'The first run downloads model weights. Later runs load from the local browser cache.',
  );
  progress.hidden = false;
  progress.value = 0;
  updateControls();

  const started = performance.now();

  try {
    worker = new Worker(chrome.runtime.getURL('worker.js'));
    worker.addEventListener('error', handleWorkerError);

    engine = new WebWorkerMLCEngine(worker, {
      initProgressCallback: (report) => {
        if (ready) return;
        const fraction = Number.isFinite(report.progress) ? report.progress : 0;
        progress.hidden = false;
        progress.value = Math.max(0, Math.min(100, Math.round(fraction * 100)));
        const text = report.text || 'Preparing model…';
        const loading = /loading/i.test(text) && !/fetch/i.test(text);
        setStatus('loading', loading ? 'Loading model…' : 'Downloading model…', text);
      },
    });

    await engine.reload(DEFAULT_MODEL_ID);

    loadedInSeconds = (performance.now() - started) / 1000;
    ready = true;
    busy = false;
    stopRequested = false;
    progress.hidden = true;
    setStatus(
      'ready',
      'Model ready',
      `${DEFAULT_MODEL.label} · loaded in ${formatDuration(loadedInSeconds)}`,
    );
    console.info(
      `[Page Notes] ${DEFAULT_MODEL_ID} loaded in ${loadedInSeconds.toFixed(2)} s.`,
    );
    updateControls();
    questionInput.focus();
  } catch (error) {
    const message = normalizeError(error);
    console.error('[Page Notes] Model load failed.', error);
    showFailure(message);
  }
}

async function ask(question) {
  if (!engine || !ready || busy) return;

  busy = true;
  stopRequested = false;
  answerEl.classList.remove('error-text');
  answerEl.textContent = '';
  placeholder.hidden = true;
  statsEl.textContent = '';
  setStatus('working', 'Working…', 'Typed question only; page reading is not connected yet.');
  progress.hidden = true;
  updateControls();

  let answer = '';
  let usage = null;

  try {
    const stream = await engine.chat.completions.create({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: question },
      ],
      stream: true,
      stream_options: { include_usage: true },
      temperature: 0.2,
      max_tokens: 512,
      extra_body: { enable_thinking: false },
    });

    for await (const chunk of stream) {
      const delta = chunk.choices?.[0]?.delta?.content;
      if (delta) {
        answer += delta;
        answerEl.textContent = stripEmptyThinkingBlock(answer);
        outputPanel.scrollTop = outputPanel.scrollHeight;
      }
      if (chunk.usage) usage = chunk.usage;
    }

    statsEl.textContent = formatUsage(usage, stopRequested);
    if (stopRequested) {
      setStatus('stopped', 'Stopped', 'Generation was interrupted.');
    } else {
      setStatus(
        'ready',
        'Done',
        loadedInSeconds == null
          ? ''
          : `${DEFAULT_MODEL.label} · loaded in ${formatDuration(loadedInSeconds)}`,
      );
    }

    if (!stripEmptyThinkingBlock(answer).trim()) {
      answerEl.textContent = stopRequested ? 'Stopped before any text was produced.' : 'No text was returned.';
    }

    if (usage) {
      console.info('[Page Notes] Generation stats.', usage);
    }
  } catch (error) {
    const message = normalizeError(error);
    console.error('[Page Notes] Generation failed.', error);
    answerEl.classList.add('error-text');
    answerEl.textContent = message;
    setStatus('error', 'Generation failed', message);
  } finally {
    busy = false;
    stopRequested = false;
    updateControls();
    questionInput.focus();
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const question = questionInput.value.trim();
  if (!question) return;
  ask(question);
});

questionInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    form.requestSubmit();
  }
});

stopButton.addEventListener('click', () => {
  if (!engine || !busy || stopRequested) return;
  stopRequested = true;
  setStatus('working', 'Stopping…', 'Waiting for the current step to stop.');
  updateControls();
  try {
    engine.interruptGenerate();
  } catch (error) {
    console.error('[Page Notes] Could not interrupt generation.', error);
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  event.preventDefault();
  chrome.windows
    .getCurrent()
    .then((win) => chrome.windows.update(win.id, { state: 'minimized' }))
    .catch((error) => {
      console.warn('[Page Notes] Could not minimize the window.', error);
    });
});

async function readTargetTab() {
  const stored = await chrome.storage.session.get(WINDOW_STATE_KEY);
  targetTabId = stored[WINDOW_STATE_KEY]?.targetTabId ?? null;
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'session' || !changes[WINDOW_STATE_KEY]) return;
  targetTabId = changes[WINDOW_STATE_KEY].newValue?.targetTabId ?? null;
});

readTargetTab().catch((error) => {
  console.warn('[Page Notes] Could not read the target tab id.', error);
});

loadModel();

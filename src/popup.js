import { WebWorkerMLCEngine } from '@mlc-ai/web-llm';
import { stripEmptyThinkingBlock } from './answer.js';
import { DEFAULT_MODEL_ID } from './models.js';
import {
  buildGoogleDocsExportUrl,
  buildPageContext,
  classifyGoogleDocsResult,
  extractPageFromTab,
  fetchGoogleDocFromTab,
  MAX_RAW_PAGE_CHARS,
} from './page-capture.js';
import { buildChatMessages } from './prompt.js';

const statusEl = document.querySelector('#status');
const statusText = document.querySelector('#status-text');
const progressWrap = document.querySelector('#progress-wrap');
const progress = document.querySelector('#progress');
const statusDetail = document.querySelector('#status-detail');
const contextText = document.querySelector('#context-text');
const recaptureButton = document.querySelector('#recapture-button');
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
let capturing = false;
let captureSeq = 0;
let capturePromise = null;
let pageContext = { status: 'reading' };

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.round(seconds % 60);
  return `${minutes} m ${remainder} s`;
}

function formatCount(value) {
  return Number(value || 0).toLocaleString('en-US');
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
  const hasQuestion = questionInput.value.trim().length > 0;
  askButton.disabled = !(ready && !busy && hasQuestion);
  stopButton.hidden = !busy;
  stopButton.disabled = !(ready && busy && !stopRequested);
  recaptureButton.disabled = capturing || busy;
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
  progressWrap.hidden = state !== 'loading';
}

function showFailure(message) {
  ready = false;
  busy = false;
  engine = null;
  setStatus('error', 'Error');
  placeholder.hidden = true;
  answerEl.textContent = message;
  answerEl.classList.add('error-text');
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

function renderPageContext() {
  const ctx = pageContext;
  contextText.removeAttribute('title');
  delete contextText.dataset.state;

  if (ctx.status === 'reading') {
    contextText.textContent = 'Reading page…';
    return;
  }
  if (ctx.status === 'error') {
    contextText.dataset.state = 'error';
    contextText.textContent = ctx.message;
    contextText.title = ctx.message;
    return;
  }
  const label = ctx.label || 'page';
  const display = label[0].toUpperCase() + label.slice(1);
  if (ctx.status === 'empty') {
    contextText.textContent = `${display} has no readable text`;
    return;
  }
  if (ctx.truncated) {
    contextText.textContent = `Part of ${label} · ${formatCount(ctx.text.length)} of ${formatCount(ctx.totalChars)} chars`;
    contextText.title = `Only part of the ${label} was read.`;
  } else {
    contextText.textContent = `${display} · ${formatCount(ctx.text.length)} chars`;
    contextText.title = contextText.textContent;
  }
}

function capturePage() {
  const seq = ++captureSeq;
  capturing = true;
  pageContext = { status: 'reading' };
  renderPageContext();
  updateControls();

  const task = (async () => {
    let next;
    try {
      let [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) {
        [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      }
      if (!tab?.id) throw new Error('No active tab.');

      const exportUrl = tab.url ? buildGoogleDocsExportUrl(tab.url) : null;
      if (exportUrl) {
        const [injection] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: fetchGoogleDocFromTab,
          args: [exportUrl, MAX_RAW_PAGE_CHARS],
        });
        const classified = classifyGoogleDocsResult(injection?.result);
        if (!classified.ok) {
          next = { status: 'error', message: classified.message };
        } else {
          const built = buildPageContext({
            kind: 'page',
            text: classified.result.text,
            totalChars: classified.result.totalChars,
          });
          next = built.text
            ? { status: 'captured', ...built, label: 'google doc' }
            : { status: 'empty', label: 'Google Doc' };
        }
      } else {
        const [injection] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: extractPageFromTab,
          args: [MAX_RAW_PAGE_CHARS],
        });
        const built = buildPageContext(
          injection?.result ?? { kind: 'page', text: '', totalChars: 0 },
        );
        const label = built.kind === 'selection' ? 'selection' : 'page';
        next = built.text ? { status: 'captured', ...built, label } : { status: 'empty', label };
      }
    } catch (error) {
      console.warn('[Page Notes] Could not read the page.', error);
      next = { status: 'error', message: "Can't read this page." };
    }

    if (seq !== captureSeq) return;
    pageContext = next;
    capturing = false;
    renderPageContext();
    updateControls();
  })();

  capturePromise = task;
  const clearCapture = () => {
    if (capturePromise === task) capturePromise = null;
  };
  task.then(clearCapture, clearCapture);
  return task;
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
    worker.addEventListener('error', (event) => {
      console.error('[Page Notes] Model worker error.', event);
      if (busy) {
        busy = false;
        stopRequested = false;
      }
      showFailure(
        `The model worker stopped: ${event.message || 'unknown worker error'}. Close this popup and open it again to retry.`,
      );
    });

    engine = new WebWorkerMLCEngine(worker, {
      initProgressCallback: (report) => {
        if (ready) return;
        const fraction = Number.isFinite(report.progress) ? report.progress : 0;
        progress.value = Math.max(0, Math.min(100, Math.round(fraction * 100)));
        const text = report.text || 'Preparing model…';
        const loading = /loading/i.test(text) && !/fetch/i.test(text);
        const percent = Math.round(progress.value);
        setStatus(
          'loading',
          loading ? `Loading ${percent}%` : `Downloading ${percent}%`,
          text,
        );
      },
    });

    await engine.reload(DEFAULT_MODEL_ID);

    loadedInSeconds = (performance.now() - started) / 1000;
    ready = true;
    busy = false;
    stopRequested = false;
    setStatus('ready', 'Ready');
    statsEl.textContent = `loaded in ${formatDuration(loadedInSeconds)}`;
    console.info(
      `[Page Notes] ${DEFAULT_MODEL_ID} loaded in ${loadedInSeconds.toFixed(2)} s.`,
    );
    updateControls();
    if (document.activeElement !== questionInput) questionInput.focus();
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
  setStatus('working', 'Working…');
  updateControls();

  if (capturePromise) {
    try {
      await capturePromise;
    } catch {
      // capturePage handles its own errors.
    }
  }
  const page = pageContext.status === 'captured' && pageContext.text ? pageContext : null;

  let answer = '';
  let usage = null;

  try {
    const stream = await engine.chat.completions.create({
      messages: buildChatMessages(question, page),
      stream: true,
      stream_options: { include_usage: true },
      temperature: 0.1,
      max_tokens: 384,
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
      setStatus('stopped', 'Stopped');
    } else {
      setStatus('ready', 'Ready');
    }

    if (!stripEmptyThinkingBlock(answer).trim()) {
      answerEl.textContent = stopRequested
        ? 'Stopped before any text was produced.'
        : 'No text was returned.';
    }

    if (usage) {
      console.info('[Page Notes] Generation stats.', usage);
    }
  } catch (error) {
    const message = normalizeError(error);
    console.error('[Page Notes] Generation failed.', error);
    answerEl.classList.add('error-text');
    answerEl.textContent = message;
    setStatus('error', 'Error');
  } finally {
    busy = false;
    stopRequested = false;
    updateControls();
    if (document.activeElement !== questionInput) questionInput.focus();
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const question = questionInput.value.trim();
  if (!question || !ready || busy) return;
  ask(question);
});

questionInput.addEventListener('input', updateControls);

questionInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    form.requestSubmit();
  }
});

stopButton.addEventListener('click', () => {
  if (!engine || !busy || stopRequested) return;
  stopRequested = true;
  setStatus('working', 'Stopping…');
  updateControls();
  try {
    engine.interruptGenerate();
  } catch (error) {
    console.error('[Page Notes] Could not interrupt generation.', error);
  }
});

recaptureButton.addEventListener('click', () => {
  if (capturing || busy) return;
  capturePage();
});

renderPageContext();
updateControls();
capturePage();
loadModel();

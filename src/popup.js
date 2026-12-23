import { captureTabPage } from './page-capture.js';
import { COMPACT_MODE_KEY } from './compact.js';
import {
  DEFAULT_MODEL_ID,
  MODEL_ID_KEY,
  MODEL_SOURCE_KEY,
  getModel,
} from './models.js';
import { contextSignature, normalizePageKey } from './threads.js';

const OFFSCREEN_PATH = 'offscreen.html';
const PORT_NAME = 'qumo';
const MAX_RECONNECT_ATTEMPTS = 12;

const statusEl = document.querySelector('#status');
const statusText = document.querySelector('#status-text');
const progressWrap = document.querySelector('#progress-wrap');
const progress = document.querySelector('#progress');
const statusDetail = document.querySelector('#status-detail');
const contextText = document.querySelector('#context-text');
const retryButton = document.querySelector('#retry-button');
const clearButton = document.querySelector('#clear-button');
const recaptureButton = document.querySelector('#recapture-button');
const modelButton = document.querySelector('#model-button');
const modelButtonLabel = document.querySelector('#model-button-label');
const modelPanel = document.querySelector('#model-panel');
const modelSourceRow = document.querySelector('#model-source-row');
const modelChoiceInputs = [...document.querySelectorAll('input[name="model-choice"]')];
const modelSourceInputs = [...document.querySelectorAll('input[name="model-source"]')];
const toolbarModeInputs = [...document.querySelectorAll('input[name="toolbar-mode"]')];
const compactNote = document.querySelector('#compact-note');
const noticeEl = document.querySelector('#notice');
const modeButtons = [...document.querySelectorAll('.mode-button')];
const chatEl = document.querySelector('#chat');
const placeholder = document.querySelector('#placeholder');
const messagesEl = document.querySelector('#messages');
const form = document.querySelector('#ask-form');
const questionInput = document.querySelector('#question');
const modeNote = document.querySelector('#mode-note');
const askButton = document.querySelector('#ask-button');
const stopButton = document.querySelector('#stop-button');
const statsEl = document.querySelector('#stats');

let pageKey = 'page';
let pageTitle = '';
let activeTab = null;
let pageContext = { status: 'reading' };
let capturing = false;
let captureSeq = 0;
let capturePromise = null;

let port = null;
let connecting = false;
let closing = false;
let reconnectAttempts = 0;
let reconnectTimer = null;
let offscreenCreating = null;

let modelState = createConnectingModel();
let modelStats = '';
let modelSource = 'remote';
let selectedModelId = DEFAULT_MODEL_ID;
let bundledModels = new Set();
let engineInitialized = false;
let current = null;
let outcome = null;
let messages = [];
let mode = 'ask';
let pendingMode = null;
let sending = false;
let clientSeq = 0;
const pendingRuns = new Map();
let connectionError = '';
let modelPanelOpen = false;
let mirroredModelId = '';
let mirroredModelSource = '';
let compactMode = false;
let compactShortcut = '';

function createConnectingModel() {
  return {
    status: 'connecting',
    error: '',
    loadedInSeconds: null,
    progress: { value: 0, detail: '', phase: '' },
  };
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  const remainder = total % 60;
  return `${minutes} m ${remainder} s`;
}

function formatCount(value) {
  return Number(value || 0).toLocaleString('en-US');
}

function formatUsage(usage, stopped) {
  const parts = [];
  if (usage) {
    const extra = usage.extra ?? {};
    if (Number.isFinite(usage.completion_tokens)) {
      parts.push(`${usage.completion_tokens} tokens`);
    }
    if (Number.isFinite(extra.decode_tokens_per_s)) {
      parts.push(`${extra.decode_tokens_per_s.toFixed(1)} tok/s`);
    }
    if (Number.isFinite(extra.e2e_latency_s)) {
      parts.push(`${extra.e2e_latency_s.toFixed(1)} s`);
    }
  }
  if (stopped) {
    return parts.length > 0 ? `Stopped · ${parts.join(' · ')}` : 'Stopped';
  }
  return parts.join(' · ');
}

function normalizeModel(raw) {
  return {
    status:
      raw && (raw.status === 'loading' || raw.status === 'ready' || raw.status === 'error')
        ? raw.status
        : 'connecting',
    error: typeof raw?.error === 'string' ? raw.error : '',
    loadedInSeconds: Number.isFinite(raw?.loadedInSeconds) ? raw.loadedInSeconds : null,
    progress: {
      value: Number.isFinite(raw?.progress?.value) ? raw.progress.value : 0,
      detail: typeof raw?.progress?.detail === 'string' ? raw.progress.detail : '',
      phase: typeof raw?.progress?.phase === 'string' ? raw.progress.phase : '',
    },
  };
}

function isConnected() {
  return Boolean(port) && !connectionError;
}

function isReady() {
  return isConnected() && modelState.status === 'ready';
}

function hasReadablePage() {
  return pageContext.status === 'captured' && Boolean(pageContext.text);
}

function showNotice(message) {
  noticeEl.textContent = message;
  noticeEl.hidden = false;
}

function hideNotice() {
  noticeEl.textContent = '';
  noticeEl.hidden = true;
}

function renderStatus() {
  let state = 'loading';
  let text = 'Starting…';
  let detail = '';
  let showProgress = false;
  let progressValue = 0;

  if (connectionError) {
    state = 'error';
    text = 'Error';
    detail = connectionError;
  } else if (modelState.status === 'connecting') {
    state = 'loading';
    text = 'Starting…';
  } else if (modelState.status === 'loading') {
    state = 'loading';
    const percent = Math.max(0, Math.min(100, Math.round(modelState.progress.value || 0)));
    const phase = modelState.progress.phase;
    if (phase === 'bundling') {
      text = `Preparing model ${percent}%`;
      detail =
        modelState.progress.detail ||
        'Copying the bundled model into local browser storage.';
    } else if (phase === 'preparing') {
      text = 'Preparing model…';
      detail =
        modelState.progress.detail ||
        'The first run downloads model weights. Later runs load from the local cache.';
    } else {
      text = phase === 'loading' ? `Loading ${percent}%` : `Downloading ${percent}%`;
      detail = modelState.progress.detail;
    }
    showProgress = true;
    progressValue = percent;
  } else if (modelState.status === 'error') {
    state = 'error';
    text = 'Error';
    detail = modelState.error || 'Model load failed.';
  } else if (current) {
    state = 'working';
    text = current.stopRequested ? 'Stopping…' : 'Working…';
  } else if (outcome === 'stopped') {
    state = 'stopped';
    text = 'Stopped';
  } else {
    state = 'ready';
    text = 'Ready';
  }

  statusEl.dataset.state = state;
  statusText.textContent = text;
  progress.hidden = !showProgress;
  progress.value = progressValue;
  progressWrap.hidden = !(showProgress || detail);
  statusDetail.hidden = !detail;
  statusDetail.textContent = detail;
  statusDetail.title = detail;
}

function renderContext() {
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

function setModelPanel(open) {
  modelPanelOpen = Boolean(open);
  modelPanel.hidden = !modelPanelOpen;
  modelButton.setAttribute('aria-expanded', modelPanelOpen ? 'true' : 'false');
}

function renderToolbarMode() {
  for (const input of toolbarModeInputs) {
    input.checked =
      input.value === 'compact' ? compactMode : !compactMode;
  }
  compactNote.hidden = !compactMode;
  if (!compactMode) {
    compactNote.textContent = '';
    return;
  }
  const back = compactShortcut
    ? `Press ${compactShortcut} to switch back to the popup.`
    : 'Set a shortcut at brave://extensions/shortcuts to switch back to the popup.';
  compactNote.textContent = `Icon click: next answer · [ / ]: prev/next. ${back}`;
}

async function changeToolbarMode(nextCompact) {
  if (nextCompact === compactMode) return;
  const previous = compactMode;
  compactMode = nextCompact;
  renderToolbarMode();
  try {
    await chrome.storage.local.set({ [COMPACT_MODE_KEY]: nextCompact });
  } catch (error) {
    console.warn('[Qumo] Could not change the toolbar mode.', error);
    compactMode = previous;
    renderToolbarMode();
    showNotice('Could not change the toolbar mode. Try again.');
  }
}

async function loadToolbarSettings() {
  try {
    const stored = await chrome.storage.local.get(COMPACT_MODE_KEY);
    compactMode = Boolean(stored[COMPACT_MODE_KEY]);
  } catch (error) {
    console.warn('[Qumo] Could not read the toolbar mode.', error);
  }
  try {
    const commands = chrome.commands?.getAll ? await chrome.commands.getAll() : [];
    compactShortcut =
      commands.find((command) => command.name === 'toggle-compact')?.shortcut || '';
  } catch (error) {
    console.warn('[Qumo] Could not read the toolbar shortcut.', error);
  }
  renderToolbarMode();
}

function renderModelSource() {
  let label = 'Model';
  try {
    label = getModel(selectedModelId).label;
  } catch {
    // Keep the generic label if the engine reports an unknown model id.
  }
  modelButtonLabel.textContent = label;
  modelButton.title = `Change model (currently ${label})`;
  modelSourceRow.hidden = !bundledModels.has(selectedModelId);
  const disabled = !isConnected() || Boolean(current) || sending;
  for (const input of modelChoiceInputs) {
    input.checked = input.value === selectedModelId;
    input.disabled = disabled;
  }
  for (const input of modelSourceInputs) {
    input.checked = input.value === modelSource;
    input.disabled = disabled;
  }
  modelButton.disabled = !isConnected();
  if (modelPanelOpen && (!isConnected() || Boolean(current) || sending)) {
    setModelPanel(false);
  }
}

function renderMode() {
  for (const button of modeButtons) {
    const active = button.dataset.mode === mode;
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  const askMode = mode === 'ask';
  questionInput.hidden = !askMode;
  modeNote.hidden = askMode;
  if (askMode) {
    modeNote.textContent = '';
  } else {
    let note;
    if (!hasReadablePage()) {
      note = 'Needs readable page text.';
    } else if (pendingMode === mode) {
      if (modelState.status === 'error' || connectionError) {
        note = 'Model unavailable.';
      } else {
        note = 'Will answer as soon as the model is ready…';
      }
    } else if (current && current.pageKey === pageKey) {
      note = current.stopRequested ? 'Stopping…' : 'Answering…';
    } else {
      note =
        mode === 'mcq'
          ? 'Answers the multiple-choice questions on this page.'
          : 'Answers the questions on this page automatically.';
    }
    modeNote.textContent = note;
  }
  askButton.textContent = askMode ? 'Ask' : 'Answer';
  askButton.title = askMode
    ? 'Ask about this page'
    : mode === 'mcq'
      ? 'Answer the MCQs on this page'
      : 'Answer the questions on this page';
}

function buildMessageNode(message) {
  const article = document.createElement('article');
  article.className = `msg msg-${message.role}${message.isError ? ' is-error' : ''}`;
  const body = document.createElement('div');
  body.className = 'msg-body';
  body.textContent = message.content;
  article.append(body);
  if (message.role === 'assistant') {
    const metaText = formatUsage(message.usage, message.stopped === true);
    if (metaText) {
      const meta = document.createElement('div');
      meta.className = 'msg-meta';
      meta.textContent = metaText;
      article.append(meta);
    }
  }
  return article;
}

function renderChat() {
  messagesEl.textContent = '';
  for (const message of messages) {
    messagesEl.append(buildMessageNode(message));
  }

  const activeDraft = current && current.pageKey === pageKey ? current : null;
  if (activeDraft) {
    const draft = document.createElement('article');
    draft.className = 'msg msg-assistant streaming';
    draft.dataset.draft = 'true';
    const body = document.createElement('div');
    body.className = 'msg-body';
    if (activeDraft.text) {
      body.textContent = activeDraft.text;
    } else {
      body.textContent = '…';
      body.classList.add('waiting');
    }
    draft.append(body);
    messagesEl.append(draft);
  }

  const hasAny = messages.length > 0 || Boolean(activeDraft);
  placeholder.hidden = hasAny;
  if (!hasAny) {
    if (pageContext.status === 'reading') {
      placeholder.textContent = 'Reading page…';
    } else if (mode !== 'ask') {
      placeholder.textContent = pendingMode
        ? 'Waiting for the model…'
        : 'Press Answer to run this mode on the current page.';
    } else if (hasReadablePage()) {
      placeholder.textContent = 'Ask a short question about this page.';
    } else {
      placeholder.textContent =
        'Ask a general question, or open a readable page for MCQ and Auto.';
    }
  }
  chatEl.scrollTop = chatEl.scrollHeight;
}

function updateDraft(text) {
  const body = messagesEl.querySelector('.msg.streaming .msg-body');
  if (!body) {
    renderChat();
    return;
  }
  body.textContent = text || '…';
  body.classList.toggle('waiting', !text);
  chatEl.scrollTop = chatEl.scrollHeight;
}

function updateControls() {
  renderMode();
  const connected = isConnected();
  const ready = isReady();
  const busy = Boolean(current);
  const readable = hasReadablePage();
  const hasQuestion = questionInput.value.trim().length > 0;
  const sendBusy = sending || pendingRuns.size > 0;

  for (const button of modeButtons) {
    if (button.dataset.mode === 'ask') {
      button.disabled = sendBusy;
    } else {
      button.disabled =
        busy ||
        sendBusy ||
        !readable ||
        !connected ||
        modelState.status === 'error' ||
        modelState.status === 'connecting';
    }
  }

  if (mode === 'ask') {
    askButton.disabled = !(ready && !busy && !sendBusy && hasQuestion);
  } else {
    askButton.disabled = !(
      ready &&
      !busy &&
      !sendBusy &&
      readable &&
      pendingMode === null
    );
  }

  stopButton.hidden = !busy;
  stopButton.disabled = !(busy && current && !current.stopRequested);
  recaptureButton.disabled = capturing || busy || sendBusy;
  clearButton.hidden = messages.length === 0;
  clearButton.disabled = busy || sendBusy || !connected;
  retryButton.hidden = !(connectionError || modelState.status === 'error');
  retryButton.disabled = connecting || modelState.status === 'loading';
  renderModelSource();
  statsEl.textContent = modelStats;
}

function refresh({ chat = false } = {}) {
  renderStatus();
  renderContext();
  if (chat) renderChat();
  updateControls();
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function queryActiveTab() {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      let [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) {
        [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      }
      if (!tab?.id) {
        [tab] = await chrome.tabs.query({ active: true });
      }
      if (tab?.id) return tab;
    } catch {
      // The popup can open a moment before the window has an active tab.
    }
    if (attempt < 4) await delay(60);
  }
  return null;
}

function capturePage(tabArg) {
  const seq = ++captureSeq;
  capturing = true;
  hideNotice();
  pageContext = { status: 'reading' };
  refresh({ chat: true });

  const task = (async () => {
    let next;
    try {
      const tab = tabArg ?? (await queryActiveTab());
      if (!tab?.id) throw new Error('No active tab.');
      activeTab = tab;
      if (tab.title) pageTitle = String(tab.title).slice(0, 200);
      // If the first active-tab lookup came up empty, adopt the real tab here
      // so threads and the engine snapshot use the right page key.
      if (pageKey === 'page' && tab.url) {
        const nextKey = normalizePageKey(tab.url);
        if (nextKey !== pageKey) {
          pageKey = nextKey;
          if (port) {
            try {
              port.postMessage({ type: 'hello', pageKey });
            } catch {
              // The reconnect loop handles a dropped port.
            }
          }
        }
      }

      next = await captureTabPage(tab, chrome.scripting);
    } catch (error) {
      console.warn('[Qumo] Could not read the page.', error);
      next = { status: 'error', message: "Can't read this page." };
    }

    if (seq !== captureSeq) return;
    pageContext = next;
    capturing = false;
    if (next.status !== 'captured' && mode !== 'ask') {
      mode = 'ask';
      pendingMode = null;
    }
    refresh({ chat: true });
  })();

  capturePromise = task;
  const clearCapture = () => {
    if (capturePromise === task) capturePromise = null;
  };
  task.then(clearCapture, clearCapture);
  return task;
}

// The offscreen engine owns and persists the choice in localStorage; the
// popup mirrors it to chrome.storage.local so extension storage reflects it.
function mirrorModelChoice() {
  if (
    selectedModelId === mirroredModelId &&
    modelSource === mirroredModelSource
  ) {
    return;
  }
  mirroredModelId = selectedModelId;
  mirroredModelSource = modelSource;
  try {
    chrome.storage.local
      .set({
        [MODEL_ID_KEY]: selectedModelId,
        [MODEL_SOURCE_KEY]: modelSource,
      })
      .catch((error) =>
        console.warn('[Qumo] Could not mirror the model choice.', error),
      );
  } catch (error) {
    console.warn('[Qumo] Could not mirror the model choice.', error);
  }
}

function applyEngineState(message, { snapshot = false } = {}) {
  const previousStatus = modelState.status;
  const wasInitialized = engineInitialized;
  if (snapshot) engineInitialized = true;
  if (Array.isArray(message.bundledModels)) {
    bundledModels = new Set(message.bundledModels);
  }
  if (typeof message.modelId === 'string') {
    selectedModelId = message.modelId;
  }
  if (message.modelSource === 'bundled' || message.modelSource === 'remote') {
    modelSource = message.modelSource;
  }
  mirrorModelChoice();
  modelState = normalizeModel(message.model);
  current = message.current ?? null;
  outcome = message.outcome === 'stopped' ? 'stopped' : null;

  const loadedText = Number.isFinite(modelState.loadedInSeconds)
    ? `loaded in ${formatDuration(modelState.loadedInSeconds)}`
    : '';

  if (!wasInitialized) {
    if (snapshot) {
      if (modelState.status === 'ready') modelStats = 'model warm';
    } else {
      engineInitialized = true;
      if (modelState.status === 'ready') modelStats = loadedText;
    }
  } else if (modelState.status === 'ready' && previousStatus !== 'ready') {
    modelStats = loadedText;
  } else if (modelState.status !== 'ready') {
    modelStats = '';
  }
  connectionError = '';
}

function handleSnapshot(message) {
  if (message.pageKey === pageKey) {
    messages = Array.isArray(message.messages) ? message.messages : [];
  }
  applyEngineState({ ...message, outcome: null }, { snapshot: true });
  refresh({ chat: true });
  maybeRunPending();
  if (mode === 'ask' && isReady() && !current && document.activeElement === document.body) {
    questionInput.focus();
  }
}

function handleState(message) {
  const beforeCurrentId = current?.id ?? null;
  applyEngineState(message);
  renderStatus();
  if ((current?.id ?? null) !== beforeCurrentId) {
    renderChat();
  }
  updateControls();
  maybeRunPending();
  if (
    mode === 'ask' &&
    isReady() &&
    !current &&
    document.activeElement === document.body
  ) {
    questionInput.focus();
  }
}

function handleThread(message) {
  if (message.pageKey !== pageKey) return;
  messages = Array.isArray(message.messages) ? message.messages : [];
  renderChat();
  updateControls();
}

function handleDelta(message) {
  if (message.pageKey !== pageKey) return;
  if (!current || current.id !== message.requestId) return;
  const text = typeof message.text === 'string' ? message.text : '';
  current = { ...current, text };
  updateDraft(text);
}

function handleAck(message) {
  const pending = pendingRuns.get(message.clientId);
  pendingRuns.delete(message.clientId);
  sending = pendingRuns.size > 0;
  if (!message.accepted) {
    if (pending?.mode && mode === pending.mode && pendingMode === pending.mode) {
      pendingMode = null;
    }
    let notice = 'Could not start answering. Try again.';
    if (message.reason === 'no-page') {
      notice = 'This page has no readable text for that mode.';
    } else if (
      message.reason === 'model-error' ||
      message.reason === 'model-loading'
    ) {
      notice = 'The model is not ready. Press Retry.';
    }
    showNotice(notice);
  } else {
    hideNotice();
    if (
      pending?.clearInput &&
      mode === 'ask' &&
      questionInput.value.trim() === pending.question
    ) {
      questionInput.value = '';
    }
  }
  refresh({ chat: true });
}

function handleEngineMessage(message) {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'snapshot') handleSnapshot(message);
  else if (message.type === 'state') handleState(message);
  else if (message.type === 'thread') handleThread(message);
  else if (message.type === 'delta') handleDelta(message);
  else if (message.type === 'ack') handleAck(message);
}

async function ensureOffscreen() {
  const offscreenUrl = chrome.runtime.getURL(OFFSCREEN_PATH);
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [offscreenUrl],
  });
  if (contexts.length > 0) return;
  if (!offscreenCreating) {
    offscreenCreating = chrome.offscreen
      .createDocument({
        url: OFFSCREEN_PATH,
        reasons: ['WORKERS', 'LOCAL_STORAGE'],
        justification:
          'Keep the local WebLLM model loaded and finish answers after the popup closes.',
      })
      .catch((error) => {
        const text = String(error?.message || error);
        if (!/single offscreen|already exists/i.test(text)) throw error;
      })
      .finally(() => {
        offscreenCreating = null;
      });
  }
  await offscreenCreating;
}

function clearReconnectTimer() {
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function scheduleReconnect() {
  if (closing) return;
  clearReconnectTimer();
  reconnectAttempts += 1;
  sending = false;
  pendingRuns.clear();
  current = null;
  if (reconnectAttempts > MAX_RECONNECT_ATTEMPTS) {
    connectionError =
      'Lost the connection to the local engine. Press Retry or reopen the popup.';
    engineInitialized = false;
    modelState = createConnectingModel();
    modelStats = '';
    refresh({ chat: true });
    return;
  }
  connectionError = '';
  engineInitialized = false;
  modelState = createConnectingModel();
  modelStats = '';
  refresh();
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void connectEngine();
  }, 250);
}

async function connectEngine() {
  if (connecting || closing) return;
  connecting = true;
  clearReconnectTimer();
  connectionError = '';
  refresh();
  try {
    await ensureOffscreen();
    if (closing) return;
    const nextPort = chrome.runtime.connect({ name: PORT_NAME });
    port = nextPort;
    reconnectAttempts = 0;
    nextPort.onMessage.addListener((message) => {
      if (port === nextPort) handleEngineMessage(message);
    });
    nextPort.onDisconnect.addListener(() => {
      if (port !== nextPort) return;
      port = null;
      if (closing) return;
      scheduleReconnect();
    });
    nextPort.postMessage({ type: 'hello', pageKey });
  } catch (error) {
    console.error('[Qumo] Could not start the local engine.', error);
    connectionError =
      'Could not start the local engine. Press Retry or reopen the popup.';
  } finally {
    connecting = false;
    refresh();
  }
}

function resetModelUi() {
  modelState = {
    status: 'loading',
    error: '',
    loadedInSeconds: null,
    progress: { value: 0, detail: '', phase: 'preparing' },
  };
  modelStats = '';
  refresh();
}

function changeModel(nextModelId) {
  if (!port || connectionError || current || sending) {
    renderModelSource();
    return;
  }
  const previous = selectedModelId;
  if (nextModelId === previous) {
    renderModelSource();
    return;
  }
  selectedModelId = nextModelId;
  resetModelUi();
  setModelPanel(false);
  try {
    port.postMessage({ type: 'set-model', modelId: nextModelId });
  } catch (error) {
    console.warn('[Qumo] Could not change the model.', error);
    selectedModelId = previous;
    showNotice('Could not change the model. Try again.');
    refresh();
  }
}

function changeModelSource(nextSource) {
  if (
    !port ||
    connectionError ||
    current ||
    sending ||
    (nextSource === 'bundled' && !bundledModels.has(selectedModelId))
  ) {
    renderModelSource();
    return;
  }
  const previous = modelSource;
  if (nextSource === previous) {
    renderModelSource();
    return;
  }
  modelSource = nextSource;
  resetModelUi();
  setModelPanel(false);
  try {
    port.postMessage({ type: 'set-model-source', source: nextSource });
  } catch (error) {
    console.warn('[Qumo] Could not change the model source.', error);
    modelSource = previous;
    showNotice('Could not change the model source. Try again.');
    refresh();
  }
}

async function handleRetry() {
  if (connecting) return;
  hideNotice();
  if (connectionError || !port) {
    clearReconnectTimer();
    reconnectAttempts = 0;
    engineInitialized = false;
    modelState = createConnectingModel();
    modelStats = '';
    current = null;
    outcome = null;
    sending = false;
    pendingRuns.clear();
    connectionError = '';
    refresh({ chat: true });
    await connectEngine();
    return;
  }
  if (modelState.status !== 'error') return;
  pendingRuns.clear();
  sending = false;
  modelStats = '';
  modelState = {
    status: 'loading',
    error: '',
    loadedInSeconds: null,
    progress: { value: 0, detail: '', phase: 'preparing' },
  };
  try {
    port.postMessage({ type: 'retry' });
  } catch (error) {
    console.warn('[Qumo] Could not ask the engine to retry.', error);
    port = null;
    scheduleReconnect();
    return;
  }
  refresh({ chat: true });
}

function buildRunPayload(runMode, question) {
  const readable = hasReadablePage();
  const page = readable
    ? {
        kind: pageContext.kind,
        text: pageContext.text,
        totalChars: pageContext.totalChars,
        truncated: Boolean(pageContext.truncated),
        questions: Array.isArray(pageContext.questions) ? pageContext.questions : [],
      }
    : null;
  clientSeq += 1;
  return {
    type: 'run',
    clientId: `c-${Date.now().toString(36)}-${clientSeq}`,
    pageKey,
    pageTitle,
    page,
    contextKey: readable ? contextSignature(pageContext) : '',
    mode: runMode,
    question: runMode === 'ask' ? question : '',
  };
}

function sendRun(payload, pendingInfo) {
  if (!port || connectionError) {
    sending = false;
    showNotice('Not connected to the local engine. Press Retry.');
    refresh();
    return false;
  }
  sending = true;
  pendingRuns.set(payload.clientId, pendingInfo);
  try {
    port.postMessage(payload);
  } catch (error) {
    console.warn('[Qumo] Could not send the question.', error);
    pendingRuns.delete(payload.clientId);
    sending = pendingRuns.size > 0;
    showNotice('Could not send the question. Try again.');
    refresh();
    return false;
  }
  refresh();
  return true;
}

function maybeRunPending() {
  if (!pendingMode || mode !== pendingMode) return;
  if (sending || current || !isReady() || !hasReadablePage()) return;
  const nextMode = pendingMode;
  pendingMode = null;
  const payload = buildRunPayload(nextMode, '');
  hideNotice();
  sendRun(payload, { clearInput: false, mode: nextMode });
}

function chooseMode(nextMode) {
  setModelPanel(false);
  if (nextMode === 'ask') {
    if (sending) return;
    mode = 'ask';
    pendingMode = null;
    hideNotice();
    refresh({ chat: true });
    questionInput.focus();
    return;
  }
  if (current || sending) return;
  if (!hasReadablePage() || !isConnected()) return;
  if (modelState.status === 'error' || modelState.status === 'connecting') return;

  mode = nextMode;
  pendingMode = null;
  hideNotice();
  if (!isReady()) {
    pendingMode = nextMode;
    refresh({ chat: true });
    return;
  }
  refresh({ chat: true });
  const payload = buildRunPayload(nextMode, '');
  sendRun(payload, { clearInput: false, mode: nextMode });
}

async function submitAsk() {
  if (mode !== 'ask' || sending || current || !isReady()) return;
  setModelPanel(false);
  const question = questionInput.value.trim();
  if (!question) return;
  sending = true;
  updateControls();
  try {
    if (capturePromise) await capturePromise;
  } catch {
    // capturePage handles its own errors.
  }
  if (mode !== 'ask' || !isReady() || current) {
    sending = false;
    updateControls();
    return;
  }
  const payload = buildRunPayload('ask', question);
  hideNotice();
  sendRun(payload, { clearInput: true, question, mode: 'ask' });
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (mode === 'ask') {
    void submitAsk();
  } else {
    chooseMode(mode);
  }
});

questionInput.addEventListener('input', updateControls);

questionInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    form.requestSubmit();
  }
});

for (const button of modeButtons) {
  button.addEventListener('click', () => {
    chooseMode(button.dataset.mode);
  });
}

for (const input of modelChoiceInputs) {
  input.addEventListener('change', () => {
    if (input.checked) changeModel(input.value);
  });
}

for (const input of modelSourceInputs) {
  input.addEventListener('change', () => {
    if (input.checked) changeModelSource(input.value);
  });
}

for (const input of toolbarModeInputs) {
  input.addEventListener('change', () => {
    if (input.checked) void changeToolbarMode(input.value === 'compact');
  });
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[COMPACT_MODE_KEY]) return;
  compactMode = Boolean(changes[COMPACT_MODE_KEY].newValue);
  renderToolbarMode();
});

modelButton.addEventListener('click', () => {
  if (modelButton.disabled) return;
  setModelPanel(!modelPanelOpen);
  if (modelPanelOpen) renderModelSource();
});

document.addEventListener('click', (event) => {
  if (!modelPanelOpen) return;
  if (modelPanel.contains(event.target) || modelButton.contains(event.target)) return;
  setModelPanel(false);
});

modelPanel.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !modelPanelOpen) return;
  event.preventDefault();
  event.stopPropagation();
  setModelPanel(false);
  modelButton.focus();
});

stopButton.addEventListener('click', () => {
  if (!port || !current || current.stopRequested) return;
  try {
    port.postMessage({ type: 'stop' });
  } catch (error) {
    console.warn('[Qumo] Could not request a stop.', error);
    return;
  }
  current = { ...current, stopRequested: true };
  refresh();
});

recaptureButton.addEventListener('click', () => {
  if (capturing || current || sending) return;
  void capturePage();
});

clearButton.addEventListener('click', () => {
  if (!port || current || sending) return;
  try {
    port.postMessage({ type: 'clear', pageKey });
  } catch (error) {
    console.warn('[Qumo] Could not clear the chat.', error);
  }
});

retryButton.addEventListener('click', () => {
  void handleRetry();
});

window.addEventListener('pagehide', () => {
  closing = true;
  clearReconnectTimer();
  if (port) {
    try {
      port.disconnect();
    } catch {
      // The port may already be closed while the popup unloads.
    }
    port = null;
  }
});

async function init() {
  renderToolbarMode();
  refresh({ chat: true });
  void loadToolbarSettings();
  if (mode === 'ask') questionInput.focus();
  try {
    activeTab = await queryActiveTab();
  } catch (error) {
    console.warn('[Qumo] Could not find the active tab.', error);
    activeTab = null;
  }
  pageKey = normalizePageKey(activeTab?.url);
  pageTitle = activeTab?.title ? String(activeTab.title).slice(0, 200) : '';
  renderContext();
  void capturePage(activeTab);
  void connectEngine();
  updateControls();
}

void init();

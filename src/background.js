// Background service worker for compact ("icon only") MCQ mode.
//
// In compact mode the toolbar popup is disabled for the whole extension:
// clicking the Qumo icon captures the active page, runs the same offscreen
// MCQ pipeline as the popup, and paints the answer letter + question number
// onto the per-tab toolbar icon. Clicking again advances to the next answer;
// the tabs keep their own position. An injected, invisible key listener sends
// [ and ] back to the worker so previous/next works without opening any UI.

import {
  COMPACT_MODE_KEY,
  COMPACT_SESSIONS_KEY,
  DEFAULT_ACTION_ICON,
  clampCompactIndex,
  compactIconPath,
  describeCompactState,
  findLatestCompactAssistant,
  mergeCompactAnswers,
  nextCompactIndex,
  parseCompactAnswers,
} from './compact.js';
import { captureTabPage } from './page-capture.js';
import {
  API_SECRET_DB_NAME,
  API_SECRET_STORE_NAME,
  API_SECRET_WRAP_KEY_ID,
  createApiSecretStore,
  createSecretWrappingKey,
  isAllowedSecretRequest,
} from './secret-store.js';
import { contextSignature, normalizePageKey } from './threads.js';
import {
  OPEN_POPUP_COMMAND,
  TOGGLE_COMPACT_COMMAND,
  openPopupFromCommand,
} from './shortcut.js';

const PORT_NAME = 'qumo';
const OFFSCREEN_PATH = 'offscreen.html';
const DEFAULT_TITLE = 'Qumo';

let port = null;
let portConnecting = null;
let offscreenCreating = null;
let compactMode = false;

let sessions = new Map();
let sessionsLoaded = false;
let sessionsLoading = null;
let writeChain = Promise.resolve();

let secretQueue = Promise.resolve();
let wrapKeyPromise = null;

let snapshotWaiters = new Map();
let engineModelStatus = '';
let engineCurrentId = null;
let activeJobs = new Map();
let pendingStarts = new Map();
let pendingAcks = new Map();
let clientSeq = 0;

const tabQueues = new Map();
const renderQueues = new Map();
const lastRendered = new Map();
const compactKeyTabs = new Set();
let compactModeQueue = Promise.resolve();

async function setCompactKeysEnabled(tabId, enabled) {
  try {
    await chrome.tabs.sendMessage(tabId, {
      type: 'qumo-compact-keys',
      enabled,
    });
  } catch {
    // No active listener (restricted page, old document, or closed tab).
  }
}

function ensureSessions() {
  if (sessionsLoaded) return Promise.resolve();
  if (sessionsLoading) return sessionsLoading;
  sessionsLoading = (async () => {
    try {
      const stored = await chrome.storage.session.get(COMPACT_SESSIONS_KEY);
      const raw = stored?.[COMPACT_SESSIONS_KEY];
      if (raw && typeof raw === 'object') {
        for (const [key, value] of Object.entries(raw)) {
          const tabId = Number(key);
          const session = sanitizeSession(value);
          if (Number.isInteger(tabId) && session) sessions.set(tabId, session);
        }
      }
    } catch (error) {
      console.warn('[Qumo] Could not read compact sessions.', error);
    }
    sessionsLoaded = true;
  })().finally(() => {
    sessionsLoading = null;
  });
  return sessionsLoading;
}

function sanitizeSession(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.pageKey !== 'string' || !raw.pageKey) return null;
  const status =
    raw.status === 'working' || raw.status === 'ready' || raw.status === 'error'
      ? raw.status
      : 'error';
  const answers = Array.isArray(raw.answers)
    ? raw.answers
        .filter(
          (answer) =>
            answer &&
            Number.isInteger(answer.number) &&
            typeof answer.letter === 'string' &&
            typeof answer.text === 'string',
        )
        .map((answer) => ({
          number: answer.number,
          letter: answer.letter,
          text: answer.text,
          reason: typeof answer.reason === 'string' ? answer.reason : '',
          summary:
            typeof answer.summary === 'string'
              ? answer.summary
              : `${answer.letter}. ${answer.text}`,
          line:
            typeof answer.line === 'string'
              ? answer.line
              : `${answer.number}. ${answer.text}`,
        }))
    : [];
  return createSession({
    pageKey: raw.pageKey,
    contextKey: typeof raw.contextKey === 'string' ? raw.contextKey : '',
    pageTitle: typeof raw.pageTitle === 'string' ? raw.pageTitle.slice(0, 200) : '',
    status,
    answers,
    index: Number.isFinite(raw.index) ? raw.index : 0,
    total: Number.isFinite(raw.total) ? raw.total : answers.length,
    detail: typeof raw.detail === 'string' ? raw.detail.slice(0, 200) : '',
    message: typeof raw.message === 'string' ? raw.message.slice(0, 300) : '',
    startedAt: Number.isFinite(raw.startedAt) ? raw.startedAt : 0,
  });
}

function createSession(fields = {}) {
  return {
    pageKey: fields.pageKey || '',
    contextKey: fields.contextKey || '',
    pageTitle: fields.pageTitle || '',
    status: fields.status || 'working',
    answers: Array.isArray(fields.answers) ? fields.answers : [],
    index: Number.isFinite(fields.index) ? fields.index : 0,
    total: Number.isFinite(fields.total) ? fields.total : 0,
    detail: fields.detail || '',
    message: fields.message || '',
    startedAt: Number.isFinite(fields.startedAt) ? fields.startedAt : 0,
    updatedAt: Date.now(),
  };
}

function persistSessions() {
  const payload = {};
  for (const [tabId, session] of sessions) {
    payload[String(tabId)] = session;
  }
  writeChain = writeChain
    .then(async () => {
      try {
        await chrome.storage.session.set({ [COMPACT_SESSIONS_KEY]: payload });
      } catch (error) {
        console.warn('[Qumo] Could not save compact sessions.', error);
      }
    })
    .catch(() => {});
  return writeChain;
}

function setSession(tabId, session) {
  if (!session) {
    sessions.delete(tabId);
  } else {
    session.updatedAt = Date.now();
    sessions.set(tabId, session);
  }
  void persistSessions();
}

function iconForView(view) {
  return view.iconLetter
    ? compactIconPath(view.iconLetter)
    : DEFAULT_ACTION_ICON;
}

function enqueueRender(tabId, task) {
  if (!Number.isInteger(tabId)) return Promise.resolve();
  const previous = renderQueues.get(tabId) ?? Promise.resolve();
  const run = previous.then(task, task).catch(() => {});
  const tracked = run.finally(() => {
    if (renderQueues.get(tabId) === tracked) renderQueues.delete(tabId);
  });
  renderQueues.set(tabId, tracked);
  return tracked;
}

function renderTab(tabId, session) {
  return enqueueRender(tabId, async () => {
    if (!compactMode) return;
    const view = describeCompactState(session);
    const signature = JSON.stringify(view);
    if (lastRendered.get(tabId) === signature) return;
    lastRendered.set(tabId, signature);
    try {
      await chrome.action.setIcon({ tabId, path: iconForView(view) });
      await chrome.action.setBadgeText({ tabId, text: view.badge || '' });
      if (view.badge) {
        await chrome.action.setBadgeBackgroundColor({
          tabId,
          color: view.badgeBackground,
        });
        if (typeof chrome.action.setBadgeTextColor === 'function') {
          await chrome.action.setBadgeTextColor({
            tabId,
            color: view.badgeTextColor,
          });
        }
      }
      await chrome.action.setTitle({ tabId, title: view.title });
    } catch (error) {
      if (lastRendered.get(tabId) === signature) lastRendered.delete(tabId);
      if (!/No tab with id/i.test(String(error?.message || error))) {
        console.warn('[Qumo] Could not update the toolbar icon.', error);
      }
    }
  });
}

function clearTabIcon(tabId) {
  return enqueueRender(tabId, async () => {
    lastRendered.delete(tabId);
    try {
      await chrome.action.setIcon({ tabId, path: DEFAULT_ACTION_ICON });
      await chrome.action.setBadgeText({ tabId, text: '' });
      await chrome.action.setTitle({ tabId, title: DEFAULT_TITLE });
    } catch {
      // The tab may already be gone.
    }
  });
}

async function resetDefaultAction() {
  try {
    await chrome.action.setIcon({ path: DEFAULT_ACTION_ICON });
    await chrome.action.setBadgeText({ text: '' });
    await chrome.action.setTitle({ title: DEFAULT_TITLE });
  } catch (error) {
    console.warn('[Qumo] Could not reset the toolbar action.', error);
  }
}

async function notifyAllTabsCompactKeys(enabled) {
  try {
    const tabs = await chrome.tabs.query({});
    const ids = tabs
      .map((tab) => tab?.id)
      .filter((id) => Number.isInteger(id));
    await Promise.all(ids.map((tabId) => setCompactKeysEnabled(tabId, enabled)));
  } catch (error) {
    console.warn('[Qumo] Could not reset compact keyboard shortcuts.', error);
  }
}

async function applyCompactMode(enabled) {
  const next = Boolean(enabled);
  const changed = next !== compactMode;
  compactMode = next;
  try {
    await chrome.action.setPopup({ popup: compactMode ? '' : 'popup.html' });
  } catch (error) {
    console.warn('[Qumo] Could not update the toolbar popup.', error);
  }
  if (!compactMode) {
    await ensureSessions();
    const tabIds = new Set([
      ...sessions.keys(),
      ...lastRendered.keys(),
      ...renderQueues.keys(),
      ...activeJobs.keys(),
      ...pendingStarts.keys(),
    ]);
    await Promise.all([...tabIds].map((tabId) => releaseJob(tabId)));
    const keyTabs = [...compactKeyTabs];
    compactKeyTabs.clear();
    sessions.clear();
    void persistSessions();
    await Promise.all([
      ...[...tabIds].map((tabId) => clearTabIcon(tabId)),
      ...keyTabs.map((tabId) => setCompactKeysEnabled(tabId, false)),
      notifyAllTabsCompactKeys(false),
    ]);
    await resetDefaultAction();
  } else if (changed) {
    lastRendered.clear();
  }
}

function syncCompactMode(next) {
  const value = Boolean(next);
  const run = compactModeQueue.then(async () => {
    if (value === compactMode) return;
    await applyCompactMode(value);
  });
  compactModeQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

const readyPromise = (async () => {
  try {
    const stored = await chrome.storage.local.get(COMPACT_MODE_KEY);
    await applyCompactMode(Boolean(stored?.[COMPACT_MODE_KEY]));
    await ensureSessions();
  } catch (error) {
    console.warn('[Qumo] Could not initialize compact mode.', error);
  }
})();

function enqueueTab(tabId, task) {
  if (!Number.isInteger(tabId)) return Promise.resolve();
  const previous = tabQueues.get(tabId) ?? Promise.resolve();
  const run = previous.then(task, task).catch((error) => {
    console.warn('[Qumo] Compact action failed.', error);
  });
  const tracked = run.finally(() => {
    if (tabQueues.get(tabId) === tracked) tabQueues.delete(tabId);
  });
  tabQueues.set(tabId, tracked);
  return tracked;
}

// Injected into the page after a compact-mode icon click. It is intentionally
// self-contained because chrome.scripting serializes the function.
function installCompactKeyListener() {
  const existing = globalThis.__qumoCompactKeyState;
  if (existing) {
    existing.enabled = true;
    return;
  }
  const state = { enabled: true };
  globalThis.__qumoCompactKeyState = state;
  try {
    chrome.runtime.onMessage.addListener((message) => {
      if (message && message.type === 'qumo-compact-keys') {
        state.enabled = Boolean(message.enabled);
      }
      return false;
    });
  } catch {
    // The extension runtime may be unavailable after a reload.
  }
  const isEditable = (target) => {
    if (!target || typeof target !== 'object' || target.nodeType !== 1) return false;
    const tag = String(target.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (target.isContentEditable) return true;
    const role =
      typeof target.getAttribute === 'function' ? target.getAttribute('role') : '';
    return role === 'textbox' || role === 'searchbox' || role === 'combobox';
  };
  window.addEventListener(
    'keydown',
    (event) => {
      if (!state.enabled) return;
      if (!event.isTrusted) return;
      if (event.defaultPrevented || event.isComposing) return;
      if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
      const path =
        typeof event.composedPath === 'function' ? event.composedPath() : [];
      if (path.some(isEditable) || isEditable(event.target)) return;
      let action = '';
      if (event.key === '[') action = 'prev';
      else if (event.key === ']') action = 'next';
      else if (event.key === 'Unidentified' || event.key === '') {
        if (event.code === 'BracketLeft') action = 'prev';
        else if (event.code === 'BracketRight') action = 'next';
      }
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      try {
        const result = chrome.runtime.sendMessage({
          type: 'qumo-compact-nav',
          action,
        });
        if (result && typeof result.catch === 'function') result.catch(() => {});
      } catch {
        // The extension may have been reloaded since injection.
      }
    },
    true,
  );
}

async function injectCompactKeys(tabId) {
  try {
    // Always install in the top frame first so cross-origin embeds cannot
    // block [ and ] on pages that contain third-party iframes.
    await chrome.scripting.executeScript({
      target: { tabId },
      func: installCompactKeyListener,
    });
  } catch {
    // Restricted pages cannot be scripted; the icon click still reports it.
    return;
  }
  compactKeyTabs.add(tabId);
  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: installCompactKeyListener,
    });
  } catch {
    // Embedded frames that disallow injection are optional.
  }
}

// Drop a tab's handle on a run. If no other tab is reading the same run,
// ask the engine to stop so the model is free for the next click.
async function releaseJob(tabId) {
  const job = activeJobs.get(tabId);
  activeJobs.delete(tabId);
  pendingStarts.delete(tabId);
  for (const [clientId, pending] of [...pendingAcks]) {
    if (pending.tabId === tabId) pendingAcks.delete(clientId);
  }
  if (!job || !job.runId || !engineCurrentId || job.runId !== engineCurrentId) {
    return;
  }
  const shared = [...activeJobs.values()].some((other) => other.runId === job.runId);
  if (shared) return;
  try {
    port?.postMessage({ type: 'stop', pageKey: job.pageKey });
  } catch {
    // The port is already gone.
  }
}

function nextClientId() {
  clientSeq += 1;
  return `bg-${Date.now().toString(36)}-${clientSeq}`;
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
          'Keep the model loaded and answer MCQs for icon-only mode.',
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

function removeSnapshotWaiter(pageKey, entry) {
  const list = snapshotWaiters.get(pageKey);
  if (!list) return;
  const index = list.indexOf(entry);
  if (index !== -1) list.splice(index, 1);
  if (list.length === 0) snapshotWaiters.delete(pageKey);
}

function rejectSnapshotWaiters(message) {
  for (const list of snapshotWaiters.values()) {
    for (const entry of list) {
      clearTimeout(entry.timer);
      entry.reject(new Error(message));
    }
  }
  snapshotWaiters.clear();
}

function handlePortDisconnect() {
  engineModelStatus = '';
  engineCurrentId = null;
  rejectSnapshotWaiters('Engine disconnected.');
  pendingAcks.clear();
  activeJobs.clear();
  pendingStarts.clear();
  for (const [tabId, session] of [...sessions]) {
    if (session.status !== 'working') continue;
    session.status = 'error';
    session.message = 'Lost the connection to the Qumo engine. Click to try again.';
    session.detail = '';
    setSession(tabId, session);
    void renderTab(tabId, session);
  }
}

async function ensurePort() {
  if (port) return port;
  if (portConnecting) return portConnecting;
  portConnecting = (async () => {
    await ensureOffscreen();
    const next = chrome.runtime.connect({ name: PORT_NAME });
    port = next;
    next.onMessage.addListener((message) => {
      if (port !== next) return;
      try {
        handleEngineMessage(message);
      } catch (error) {
        console.warn('[Qumo] Compact engine message failed.', error);
      }
    });
    next.onDisconnect.addListener(() => {
      if (port !== next) return;
      port = null;
      handlePortDisconnect();
    });
    try {
      // Prime the worker's view of the model and any running generation.
      next.postMessage({ type: 'hello', pageKey: '__prime__' });
    } catch {
      // The disconnect handler will clear the port if it is already closed.
    }
    return next;
  })().finally(() => {
    portConnecting = null;
  });
  return portConnecting;
}

function requestSnapshot(pageKey) {
  return new Promise((resolve, reject) => {
    if (!port) {
      reject(new Error('Engine not connected.'));
      return;
    }
    const list = snapshotWaiters.get(pageKey) ?? [];
    const entry = {
      resolve,
      reject,
      timer: setTimeout(() => {
        removeSnapshotWaiter(pageKey, entry);
        reject(new Error('Engine did not respond.'));
      }, 8000),
    };
    list.push(entry);
    snapshotWaiters.set(pageKey, list);
    try {
      port.postMessage({ type: 'hello', pageKey });
    } catch (error) {
      removeSnapshotWaiter(pageKey, entry);
      clearTimeout(entry.timer);
      reject(error);
    }
  });
}

function modelProgressText(model) {
  if (!model) return 'Preparing model…';
  if (model.status === 'ready') return 'Solving MCQs on this page…';
  if (model.status === 'error') return 'Model unavailable.';
  const percent = Math.max(
    0,
    Math.min(100, Math.round(Number(model.progress?.value) || 0)),
  );
  if (model.progress?.phase === 'bundling') {
    return `Preparing bundled model ${percent}%…`;
  }
  return `Preparing model ${percent}%…`;
}

async function updateModelProgress(model) {
  for (const [tabId, session] of [...sessions]) {
    if (session.status !== 'working' || session.answers.length > 0) continue;
    const detail = modelProgressText(model);
    if (detail === session.detail) continue;
    session.detail = detail;
    await renderTab(tabId, session);
  }
}

function attachCurrent(current) {
  for (const [tabId, job] of [...activeJobs]) {
    if (job.pageKey !== current.pageKey || job.contextKey !== current.contextKey) {
      continue;
    }
    if (!job.runId) job.runId = current.id;
    const session = sessions.get(tabId);
    if (
      !session ||
      session.status !== 'working' ||
      session.contextKey !== current.contextKey ||
      session.pageKey !== current.pageKey
    ) {
      continue;
    }
    let changed = false;
    const total = Number.isFinite(current.total) ? current.total : 0;
    if (total && session.total !== total) {
      session.total = total;
      changed = true;
    }
    if (
      Number.isFinite(current.startedAt) &&
      session.startedAt !== current.startedAt
    ) {
      session.startedAt = current.startedAt;
      changed = true;
    }
    if (changed) {
      setSession(tabId, session);
      void renderTab(tabId, session);
    }
  }
}

function handleEngineMessage(message) {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'snapshot') {
    engineModelStatus = message.model?.status || engineModelStatus;
    engineCurrentId = message.current?.id || null;
    const waiters = snapshotWaiters.get(message.pageKey);
    if (waiters) {
      snapshotWaiters.delete(message.pageKey);
      for (const entry of waiters) {
        clearTimeout(entry.timer);
        entry.resolve(message);
      }
    }
    return;
  }
  if (message.type === 'state') {
    handleEngineState(message);
    return;
  }
  if (message.type === 'delta') {
    handleEngineDelta(message);
    return;
  }
  if (message.type === 'thread') {
    void handleEngineThread(message);
    return;
  }
  if (message.type === 'ack') {
    handleEngineAck(message);
  }
}

function handleEngineState(message) {
  const status = message.model?.status || '';
  const previousStatus = engineModelStatus;
  engineModelStatus = status;
  const current = message.current || null;
  if (current) {
    attachCurrent(current);
  } else if (engineCurrentId) {
    // The thread broadcast follows the state message; let it land first.
    setTimeout(() => {
      void flushPendingStarts();
    }, 0);
  }
  engineCurrentId = current?.id || null;
  void updateModelProgress(message.model);
  if (status === 'ready' && previousStatus !== 'ready') {
    setTimeout(() => {
      void flushPendingStarts();
    }, 0);
  }
  if (status === 'error' && message.model?.error) {
    failPendingStarts(message.model.error);
  }
}

function handleEngineDelta(message) {
  if (!message.pageKey || !message.requestId) return;
  const parsed = parseCompactAnswers(message.text || '', {
    complete: message.complete === true,
  });
  if (!parsed.length) return;
  for (const [tabId, job] of [...activeJobs]) {
    if (job.pageKey !== message.pageKey) continue;
    if (job.runId && job.runId !== message.requestId) continue;
    const session = sessions.get(tabId);
    if (!session || session.status !== 'working') continue;
    const merged = mergeCompactAnswers(session.answers, parsed);
    if (merged.length === session.answers.length) continue;
    session.answers = merged;
    session.detail = 'Solving MCQs on this page…';
    setSession(tabId, session);
    void renderTab(tabId, session);
  }
}

async function handleEngineThread(message) {
  if (!message.pageKey || !Array.isArray(message.messages)) return;
  await ensureSessions();
  let changed = false;
  for (const [tabId, session] of [...sessions]) {
    if (session.pageKey !== message.pageKey || session.status !== 'working') {
      continue;
    }
    const answer = findLatestCompactAssistant(message.messages, session.contextKey);
    if (!answer) continue;
    if (session.startedAt && Number(answer.ts) < session.startedAt) continue;
    finalizeSession(tabId, session, answer);
    changed = true;
  }
  if (changed) void persistSessions();
}

function finalizeSession(tabId, session, answer) {
  activeJobs.delete(tabId);
  pendingStarts.delete(tabId);
  session.detail = '';
  if (answer.isError) {
    session.status = 'error';
    session.message = String(answer.content || 'Generation failed.')
      .trim()
      .slice(0, 300);
  } else {
    const parsed = parseCompactAnswers(answer.content, { complete: true });
    session.answers = mergeCompactAnswers(session.answers, parsed);
    session.total = Math.max(session.total, session.answers.length);
    session.status = 'ready';
    session.message = '';
    session.index = clampCompactIndex(
      session.index,
      Math.max(1, session.answers.length),
    );
  }
  session.startedAt = 0;
  setSession(tabId, session);
  void renderTab(tabId, session);
}

function handleEngineAck(message) {
  const job = pendingAcks.get(message.clientId);
  if (!job) return;
  pendingAcks.delete(message.clientId);
  if (message.accepted) return;
  activeJobs.delete(job.tabId);
  const session = sessions.get(job.tabId);
  if (!session) return;
  if (message.reason === 'model-loading') {
    pendingStarts.set(job.tabId, job);
    session.status = 'working';
    session.detail = 'Preparing model…';
    setSession(job.tabId, session);
    void renderTab(job.tabId, session);
    return;
  }
  let text = 'Could not start answering. Click to try again.';
  if (message.reason === 'busy') {
    text = 'Qumo is busy in another tab. Click again when it finishes.';
  } else if (message.reason === 'no-page') {
    text = 'This page has no readable text.';
  } else if (message.reason === 'model-error') {
    text = 'The model is unavailable. Open the popup to reload it.';
  } else if (message.reason === 'api-key-missing') {
    text = 'The API key is not available. Open Qumo settings and enter it again.';
  }
  session.status = 'error';
  session.message = text;
  session.detail = '';
  setSession(job.tabId, session);
  void renderTab(job.tabId, session);
}

function failPendingStarts(message) {
  for (const [tabId, job] of [...pendingStarts]) {
    pendingStarts.delete(tabId);
    const session = sessions.get(tabId);
    if (!session || session.status !== 'working') continue;
    session.status = 'error';
    session.message = String(message || 'Model load failed.').slice(0, 300);
    session.detail = '';
    setSession(tabId, session);
    void renderTab(tabId, session);
  }
}

function sendRun(job, session) {
  pendingStarts.delete(job.tabId);
  const startedAt = Date.now();
  session.status = 'working';
  session.startedAt = startedAt;
  session.detail = 'Solving MCQs on this page…';
  session.message = '';
  setSession(job.tabId, session);
  activeJobs.set(job.tabId, {
    clientId: job.payload.clientId,
    pageKey: job.pageKey,
    contextKey: job.contextKey,
    pageTitle: job.pageTitle,
    runId: '',
    startedAt,
  });
  pendingAcks.set(job.payload.clientId, job);
  try {
    port.postMessage(job.payload);
  } catch (error) {
    pendingAcks.delete(job.payload.clientId);
    activeJobs.delete(job.tabId);
    session.status = 'error';
    session.message = 'Could not start answering. Click to try again.';
    session.detail = '';
    setSession(job.tabId, session);
    void renderTab(job.tabId, session);
    return;
  }
  void renderTab(job.tabId, session);
}

async function flushPendingStarts() {
  if (!compactMode || engineModelStatus !== 'ready') return;
  if (!port) {
    try {
      await ensurePort();
    } catch {
      return;
    }
  }
  for (const [tabId, job] of [...pendingStarts]) {
    if (!sessions.has(tabId) || activeJobs.has(tabId)) continue;
    const session = sessions.get(tabId);
    if (!session || session.status !== 'working') {
      pendingStarts.delete(tabId);
      continue;
    }
    pendingStarts.delete(tabId);
    sendRun(job, session);
    break;
  }
}

async function advanceCompact(tabId, step) {
  await ensureSessions();
  const session = sessions.get(tabId);
  if (!session || session.answers.length === 0) return;
  if (session.status === 'working') {
    if (step > 0 && session.index + 1 < session.answers.length) {
      session.index += 1;
    } else if (step < 0 && session.index > 0) {
      session.index -= 1;
    } else {
      return;
    }
  } else {
    session.index = nextCompactIndex(
      session.index,
      session.answers.length,
      step,
    );
  }
  setSession(tabId, session);
  await renderTab(tabId, session);
}

async function startOrResumeCompact(tab, pageKey) {
  const tabId = tab.id;
  const pageTitle = tab.title ? String(tab.title).slice(0, 200) : '';
  const portPromise = ensurePort().catch((error) => {
    console.warn('[Qumo] Could not start the Qumo engine.', error);
    return null;
  });

  let captured;
  try {
    captured = await captureTabPage(tab, chrome.scripting);
  } catch (error) {
    console.warn('[Qumo] Could not read the page for compact mode.', error);
    captured = { status: 'error', message: "Can't read this page." };
  }
  if (captured.status !== 'captured') {
    const message =
      captured.status === 'error'
        ? captured.message || "Can't read this page."
        : 'No readable text on this page.';
    const session = createSession({
      pageKey,
      pageTitle,
      status: 'error',
      message,
    });
    setSession(tabId, session);
    await renderTab(tabId, session);
    return;
  }

  const page = {
    kind: captured.kind,
    text: captured.text,
    totalChars: captured.totalChars,
    truncated: Boolean(captured.truncated),
    questions: Array.isArray(captured.questions) ? captured.questions : [],
  };
  const contextKey = contextSignature(page);
  const working = createSession({
    pageKey,
    contextKey,
    pageTitle,
    status: 'working',
    answers: [],
    index: 0,
    total: 0,
    detail: 'Preparing model…',
  });
  setSession(tabId, working);
  await renderTab(tabId, working);

  let snapshot;
  try {
    const connected = await portPromise;
    if (!connected) throw new Error('Engine not connected.');
    snapshot = await requestSnapshot(pageKey);
  } catch (error) {
    console.warn('[Qumo] Could not reach the Qumo engine.', error);
    working.status = 'error';
    working.message = 'Could not reach the Qumo engine. Click to try again.';
    working.detail = '';
    setSession(tabId, working);
    await renderTab(tabId, working);
    return;
  }

  const current = snapshot.current;
  if (
    current &&
    current.mode === 'mcq' &&
    current.pageKey === pageKey &&
    current.contextKey === contextKey
  ) {
    const answers = parseCompactAnswers(current.text || '', { complete: false });
    working.status = 'working';
    working.total = Number.isFinite(current.total)
      ? current.total
      : working.total;
    working.answers = mergeCompactAnswers(working.answers, answers);
    working.index = clampCompactIndex(working.index, Math.max(1, working.answers.length));
    working.startedAt = Number.isFinite(current.startedAt)
      ? current.startedAt
      : Date.now();
    working.detail = 'Solving MCQs on this page…';
    setSession(tabId, working);
    activeJobs.set(tabId, {
      clientId: '',
      pageKey,
      contextKey,
      pageTitle,
      runId: current.id,
      startedAt: working.startedAt,
    });
    await updateModelProgress(snapshot.model);
    await renderTab(tabId, working);
    return;
  }

  const answerMessage = findLatestCompactAssistant(snapshot.messages, contextKey);
  if (answerMessage && !answerMessage.isError) {
    working.status = 'ready';
    working.answers = parseCompactAnswers(answerMessage.content, {
      complete: true,
    });
    working.total = Math.max(working.answers.length, Number(current?.total) || 0);
    working.index = 0;
    working.detail = '';
    working.startedAt = 0;
    setSession(tabId, working);
    await renderTab(tabId, working);
    return;
  }

  if (current) {
    working.status = 'error';
    working.message = 'Qumo is busy in another tab. Click again when it finishes.';
    working.detail = '';
    setSession(tabId, working);
    await renderTab(tabId, working);
    return;
  }

  const model = snapshot.model;
  if (model?.status === 'error') {
    working.status = 'error';
    working.message = model.error || 'Model load failed.';
    working.detail = '';
    setSession(tabId, working);
    await renderTab(tabId, working);
    return;
  }

  const payload = {
    type: 'run',
    clientId: nextClientId(),
    pageKey,
    pageTitle,
    page,
    contextKey,
    mode: 'mcq',
    question: '',
  };
  const job = { tabId, payload, pageKey, contextKey, pageTitle };
  if (model?.status !== 'ready') {
    working.detail = modelProgressText(model);
    pendingStarts.set(tabId, job);
    setSession(tabId, working);
    await renderTab(tabId, working);
    return;
  }
  sendRun(job, working);
}

async function handleActionClick(tab) {
  await readyPromise;
  if (!compactMode || !Number.isInteger(tab?.id)) return;
  await ensureSessions();
  const tabId = tab.id;
  await injectCompactKeys(tabId);
  const pageKey = normalizePageKey(tab.url);
  const existing = sessions.get(tabId);
  if (existing && existing.pageKey === pageKey) {
    if (existing.status === 'ready' && existing.answers.length > 0) {
      await advanceCompact(tabId, 1);
      return;
    }
    if (existing.status === 'working') {
      if (pendingStarts.has(tabId) || activeJobs.has(tabId)) {
        if (existing.index + 1 < existing.answers.length) {
          existing.index += 1;
          setSession(tabId, existing);
          await renderTab(tabId, existing);
        } else {
          await renderTab(tabId, existing);
        }
        return;
      }
      // The worker restarted or the job was lost; recapture and resync.
    }
  }
  await startOrResumeCompact(tab, pageKey);
}

async function resetTabSession(tabId) {
  const changed = sessions.delete(tabId);
  compactKeyTabs.delete(tabId);
  await releaseJob(tabId);
  if (changed) void persistSessions();
  await clearTabIcon(tabId);
}

async function removeTab(tabId) {
  const changed = sessions.delete(tabId);
  compactKeyTabs.delete(tabId);
  await releaseJob(tabId);
  lastRendered.delete(tabId);
  if (changed) void persistSessions();
}

async function handleToggleCommand() {
  await readyPromise;
  const next = !compactMode;
  try {
    await chrome.storage.local.set({ [COMPACT_MODE_KEY]: next });
    await syncCompactMode(next);
  } catch (error) {
    console.warn('[Qumo] Could not switch the toolbar mode.', error);
  }
}

async function handleOpenPopupCommand() {
  await readyPromise;
  await openPopupFromCommand({
    isCompact: compactMode,
    disableCompact: async () => {
      await chrome.storage.local.set({ [COMPACT_MODE_KEY]: false });
      await syncCompactMode(false);
    },
    openPopup: async () => {
      if (typeof chrome.action.openPopup !== 'function') {
        throw new Error('chrome.action.openPopup is not available.');
      }
      await chrome.action.openPopup();
    },
    onError: (error) => {
      console.warn('[Qumo] Could not open the popup from the shortcut.', error);
    },
  });
}

chrome.action.onClicked.addListener((tab) => {
  void enqueueTab(tab?.id, () => handleActionClick(tab));
});

chrome.commands.onCommand.addListener((command) => {
  if (command === OPEN_POPUP_COMMAND) void handleOpenPopupCommand();
  else if (command === TOGGLE_COMPACT_COMMAND) void handleToggleCommand();
});

function isWrappingKey(value) {
  return Boolean(
    value &&
      typeof value === 'object' &&
      value.type === 'secret' &&
      value.extractable === false &&
      value.algorithm &&
      value.algorithm.name === 'AES-GCM',
  );
}

function openSecretDb() {
  return new Promise((resolve, reject) => {
    let request;
    try {
      request = indexedDB.open(API_SECRET_DB_NAME, 1);
    } catch (error) {
      reject(error);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(API_SECRET_STORE_NAME)) {
        db.createObjectStore(API_SECRET_STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error('Could not open the secret store.'));
  });
}

function secretRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error('Secret storage request failed.'));
  });
}

function secretTransactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error || new Error('Secret storage write failed.'));
    transaction.onabort = () =>
      reject(transaction.error || new Error('Secret storage write was aborted.'));
  });
}

function getSecretWrappingKey() {
  if (!wrapKeyPromise) {
    wrapKeyPromise = (async () => {
      const db = await openSecretDb();
      try {
        const readTx = db.transaction(API_SECRET_STORE_NAME, 'readonly');
        const existing = await secretRequest(
          readTx.objectStore(API_SECRET_STORE_NAME).get(API_SECRET_WRAP_KEY_ID),
        );
        if (isWrappingKey(existing)) return existing;
        const next = await createSecretWrappingKey();
        const writeTx = db.transaction(API_SECRET_STORE_NAME, 'readwrite');
        writeTx.objectStore(API_SECRET_STORE_NAME).put(next, API_SECRET_WRAP_KEY_ID);
        await secretTransactionDone(writeTx);
        return next;
      } finally {
        db.close();
      }
    })().catch((error) => {
      wrapKeyPromise = null;
      throw error;
    });
  }
  return wrapKeyPromise;
}

const apiSecretStore = createApiSecretStore({
  sessionStore: {
    get: (key) => chrome.storage.session.get(key),
    set: (items) => chrome.storage.session.set(items),
    remove: (key) => chrome.storage.session.remove(key),
  },
  localStore: {
    get: (key) => chrome.storage.local.get(key),
    set: (items) => chrome.storage.local.set(items),
    remove: (key) => chrome.storage.local.remove(key),
  },
  getWrappingKey: getSecretWrappingKey,
});

function enqueueSecretTask(task) {
  const run = secretQueue.then(task, task);
  secretQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

const secretRequestContext = {
  extensionId: chrome.runtime.id,
  extensionUrl: chrome.runtime.getURL(''),
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const type = message?.type;
  if (
    type !== 'api-secret-save' &&
    type !== 'api-secret-load' &&
    type !== 'api-secret-clear'
  ) {
    return false;
  }
  if (!isAllowedSecretRequest(type, sender, secretRequestContext)) {
    sendResponse({ ok: false, error: 'Not allowed.' });
    return false;
  }
  const task =
    type === 'api-secret-save'
      ? () => apiSecretStore.save(message.secret)
      : type === 'api-secret-load'
        ? () =>
            apiSecretStore
              .load()
              .then((secret) => ({ ok: true, secret }))
        : () => apiSecretStore.clear();
  enqueueSecretTask(task).then(
    (result) => sendResponse(result),
    (error) => {
      console.warn('[Qumo] Could not update the API key store.', error);
      sendResponse({ ok: false, error: 'Could not update the API key store.' });
    },
  );
  return true;
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (!message || message.type !== 'qumo-compact-nav') return false;
  const tabId = sender?.tab?.id;
  const step =
    message.action === 'prev' ? -1 : message.action === 'next' ? 1 : 0;
  if (!Number.isInteger(tabId) || step === 0) return false;
  void enqueueTab(tabId, async () => {
    await readyPromise;
    if (!compactMode) return;
    await advanceCompact(tabId, step);
  });
  return false;
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status !== 'loading') return;
  void enqueueTab(tabId, async () => {
    await readyPromise;
    if (!compactMode) return;
    await resetTabSession(tabId);
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void enqueueTab(tabId, async () => {
    await readyPromise;
    await removeTab(tabId);
  });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !Object.prototype.hasOwnProperty.call(changes, COMPACT_MODE_KEY)) {
    return;
  }
  const next = Boolean(changes[COMPACT_MODE_KEY].newValue);
  void readyPromise.then(() => syncCompactMode(next));
});

void readyPromise;

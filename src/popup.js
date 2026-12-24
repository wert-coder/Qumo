import { currentBrowser } from './browser.js';
import { captureTabPage } from './page-capture.js';
import { COMPACT_MODE_KEY } from './compact.js';
import {
  apiHostLabel,
  cloudflareBaseUrl,
  getApiProvider,
  hostPermissionPattern,
  isRemoteProvider,
  normalizeBaseUrl,
  validateApiConfig,
} from './api.js';
import { DEFAULT_MODEL_ID, getModel } from './models.js';
import { contextSignature, normalizePageKey } from './threads.js';

const browserInfo = currentBrowser();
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
const minimalButton = document.querySelector('#minimal-button');
const modelButton = document.querySelector('#model-button');
const modelButtonLabel = document.querySelector('#model-button-label');
const modelPanel = document.querySelector('#model-panel');
const runOnButtons = [...document.querySelectorAll('[data-run-on]')];
const providerSelect = document.querySelector('#provider-select');
const localSettings = document.querySelector('#local-settings');
const apiSettings = document.querySelector('#api-settings');
const apiAccountRow = document.querySelector('#api-account-row');
const apiAccountInput = document.querySelector('#api-account-input');
const apiModelInput = document.querySelector('#api-model-input');
const apiBaseRow = document.querySelector('#api-base-row');
const apiBaseInput = document.querySelector('#api-base-input');
const apiKeyRow = document.querySelector('#api-key-row');
const apiKeyLabel = document.querySelector('#api-key-label');
const apiKeyInput = document.querySelector('#api-key-input');
const apiRememberRow = document.querySelector('#api-remember-row');
const apiRememberLabel = document.querySelector('#api-remember-label');
const apiRememberCheckbox = document.querySelector('#api-remember-checkbox');
const apiNote = document.querySelector('#api-note');
const apiStorageNote = document.querySelector('#api-storage-note');
const apiSaveButton = document.querySelector('#api-save-button');
const apiStatus = document.querySelector('#api-status');
const modelSourceRow = document.querySelector('#model-source-row');
const modelSelect = document.querySelector('#model-select');
const modelSourceSelect = document.querySelector('#model-source-select');
const shortcutNote = document.querySelector('#shortcut-note');
const noticeEl = document.querySelector('#notice');
const modeButtons = [...document.querySelectorAll('.mode-button')];
const chatEl = document.querySelector('#chat');
const chatLive = document.querySelector('#chat-live');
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
let compactMode = false;
let compactShortcut = '';
let openShortcut = '';
let minimalSaving = false;
let lastRemoteProvider = 'openai';
let apiInfo = {
  provider: 'local',
  baseUrl: '',
  model: '',
  hasKey: false,
  accountId: '',
  rememberKey: false,
};
let providerDraft = 'local';
let draftTouched = false;
let apiStatusText = '';
let apiStatusState = 'error';
let apiPermissionMissing = false;
let permissionNotice = '';
let apiPermissionSeq = 0;
let apiSaving = false;
let apiTesting = false;
let apiTestSeq = 0;
let lastAnnouncedMessageKey = '';
let suppressChatAnnouncement = false;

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
      parts.push(`${formatCount(usage.completion_tokens)} tokens`);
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

function showNotice(message, state = 'error') {
  noticeEl.textContent = message;
  noticeEl.dataset.state = state;
  noticeEl.setAttribute('role', state === 'success' ? 'status' : 'alert');
  noticeEl.hidden = false;
}

function hideNotice() {
  noticeEl.textContent = '';
  delete noticeEl.dataset.state;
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
        (modelSource === 'bundled'
          ? 'Preparing the bundled model for local browser storage.'
          : 'The first run downloads model weights. Later runs load from the local cache.');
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
  } else if (apiKeyMissing()) {
    state = 'error';
    text = 'API key needed';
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
  if (statusDetail.textContent !== detail) statusDetail.textContent = detail;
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
    contextText.title = `Only part of the ${label} was read: ${formatCount(ctx.text.length)} of ${formatCount(ctx.totalChars)} chars.`;
  } else {
    contextText.textContent = `${display} · ${formatCount(ctx.text.length)} chars`;
    const chunkCount = Number.isFinite(ctx.chunkCount) ? ctx.chunkCount : 1;
    contextText.title =
      chunkCount > 1 ? `Read in ${chunkCount} chunks.` : contextText.textContent;
  }
}

function setModelPanel(open) {
  const next = Boolean(open);
  const wasOpen = modelPanelOpen;
  const focusInside = modelPanel.contains(document.activeElement);
  modelPanelOpen = next;
  modelPanel.hidden = !modelPanelOpen;
  modelButton.setAttribute('aria-expanded', modelPanelOpen ? 'true' : 'false');
  if (!modelPanelOpen && wasOpen && focusInside) {
    modelButton.focus();
  }
}

function isMinimalBusy() {
  return (
    minimalSaving ||
    capturing ||
    Boolean(current) ||
    sending ||
    pendingRuns.size > 0 ||
    pendingMode !== null ||
    (!compactMode && apiKeyMissing())
  );
}

function renderToolbarMode() {
  minimalButton.disabled = isMinimalBusy();
  minimalButton.setAttribute('aria-pressed', compactMode ? 'true' : 'false');
  minimalButton.textContent = compactMode ? 'Exit Minimal' : 'Minimal';
  if (compactMode) {
    minimalButton.title = compactShortcut
      ? `Exit Minimal mode (${compactShortcut})`
      : `Exit Minimal mode. Set a shortcut at ${browserInfo.shortcutsUrl}.`;
  } else if (apiKeyMissing()) {
    minimalButton.title = 'Minimal mode needs the saved API key. Open settings and enter it again.';
  } else if (compactShortcut) {
    minimalButton.title = `Minimal mode — MCQ answers on the toolbar icon (${compactShortcut})`;
  } else {
    minimalButton.title = `Minimal mode — MCQ answers on the toolbar icon. Set a shortcut at ${browserInfo.shortcutsUrl}.`;
  }
  const hints = [];
  if (openShortcut) {
    hints.push(`${openShortcut} opens Qumo from any page (leaves Minimal mode if on).`);
  }
  if (compactShortcut) hints.push(`${compactShortcut} toggles Minimal mode.`);
  if (hints.length === 0) hints.push(`Set shortcuts at ${browserInfo.shortcutsUrl}.`);
  shortcutNote.hidden = false;
  shortcutNote.textContent = hints.join(' ');
}

async function changeToolbarMode(nextCompact) {
  const next = Boolean(nextCompact);
  if (next === compactMode) return true;
  if (isMinimalBusy()) return false;
  const previous = compactMode;
  minimalSaving = true;
  compactMode = next;
  renderToolbarMode();
  try {
    await chrome.storage.local.set({ [COMPACT_MODE_KEY]: next });
    return true;
  } catch (error) {
    console.warn('[Qumo] Could not change the toolbar mode.', error);
    compactMode = previous;
    showNotice('Could not change the toolbar mode. Try again.');
    return false;
  } finally {
    minimalSaving = false;
    renderToolbarMode();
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
    openShortcut =
      commands.find((command) => command.name === 'open-popup')?.shortcut || '';
  } catch (error) {
    console.warn('[Qumo] Could not read the toolbar shortcut.', error);
  }
  renderToolbarMode();
}

function normalizeApiInfo(raw) {
  if (!raw || typeof raw !== 'object' || !isRemoteProvider(raw.provider)) {
    return {
      provider: 'local',
      baseUrl: '',
      model: '',
      hasKey: false,
      accountId: '',
      rememberKey: false,
    };
  }
  return {
    provider: raw.provider,
    baseUrl: typeof raw.baseUrl === 'string' ? raw.baseUrl : '',
    model: typeof raw.model === 'string' ? raw.model : '',
    hasKey: raw.hasKey === true,
    accountId: typeof raw.accountId === 'string' ? raw.accountId : '',
    rememberKey: raw.rememberKey === true,
  };
}

function isRemoteActive() {
  return isRemoteProvider(apiInfo.provider);
}

function apiKeyMissing() {
  return (
    isRemoteActive() &&
    getApiProvider(apiInfo.provider).needsKey &&
    !apiInfo.hasKey
  );
}

function renderApiStatus() {
  apiStatus.textContent = apiStatusText;
  if (apiStatusText) apiStatus.dataset.state = apiStatusState;
  else delete apiStatus.dataset.state;
  apiStatus.hidden = !apiStatusText;
}

function setApiStatus(message, state = 'error') {
  apiStatusText = message || '';
  apiStatusState = state;
  renderApiStatus();
}

function syncApiDraft(providerId) {
  providerDraft = isRemoteProvider(providerId) ? providerId : 'local';
  if (providerDraft === 'local') {
    apiModelInput.value = '';
    apiAccountInput.value = '';
    apiBaseInput.value = '';
    apiKeyInput.value = '';
    apiRememberCheckbox.checked = false;
    return;
  }
  const def = getApiProvider(providerDraft);
  const sameActive = isRemoteActive() && apiInfo.provider === providerDraft;
  apiModelInput.value = sameActive
    ? apiInfo.model || def.defaultModel || ''
    : def.defaultModel || '';
  apiAccountInput.value =
    providerDraft === 'cloudflare'
      ? (sameActive ? apiInfo.accountId : '')
      : '';
  apiBaseInput.value =
    providerDraft === 'custom' ? (sameActive ? apiInfo.baseUrl : '') : '';
  apiKeyInput.value = '';
  apiRememberCheckbox.checked = sameActive && apiInfo.rememberKey === true;
}

function draftBaseUrl() {
  if (providerDraft === 'local') return '';
  if (providerDraft === 'custom') return normalizeBaseUrl(apiBaseInput.value);
  if (providerDraft === 'cloudflare') return cloudflareBaseUrl(apiAccountInput.value);
  return getApiProvider(providerDraft).baseUrl;
}

function draftMatchesSavedEndpoint() {
  const baseUrl = draftBaseUrl();
  return (
    isRemoteActive() &&
    apiInfo.provider === providerDraft &&
    Boolean(baseUrl) &&
    baseUrl === apiInfo.baseUrl
  );
}

function updateApiDraftUi() {
  const apiDraft = isRemoteProvider(providerDraft);
  for (const button of runOnButtons) {
    const active = button.dataset.runOn === (apiDraft ? 'api' : 'local');
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  if (!apiDraft) {
    localSettings.hidden = false;
    apiSettings.hidden = true;
    renderApiStatus();
    return;
  }
  const def = getApiProvider(providerDraft);
  const cloudflare = providerDraft === 'cloudflare';
  const same = draftMatchesSavedEndpoint();
  const needsKeyField = providerDraft !== 'ollama';
  const tokenWord = cloudflare ? 'token' : 'key';
  localSettings.hidden = true;
  apiSettings.hidden = false;
  apiAccountRow.hidden = !cloudflare;
  apiBaseRow.hidden = providerDraft !== 'custom';
  apiKeyRow.hidden = !needsKeyField;
  apiRememberRow.hidden = !needsKeyField;
  apiKeyLabel.textContent = cloudflare ? 'API token' : 'API key';
  apiRememberLabel.textContent = cloudflare
    ? 'Remember token on this device'
    : 'Remember key on this device';
  apiModelInput.placeholder = def.defaultModel || 'Model name';
  if (providerDraft === 'ollama') {
    apiKeyInput.placeholder = '';
  } else if (same && apiInfo.hasKey) {
    apiKeyInput.placeholder = `Saved ${tokenWord} — leave blank to keep`;
  } else {
    apiKeyInput.placeholder = cloudflare
      ? 'Paste Cloudflare API token'
      : def.needsKey
        ? 'Paste API key'
        : 'Optional API key';
  }
  const host = apiHostLabel(draftBaseUrl());
  if (cloudflare) {
    apiNote.textContent = host
      ? `Default is GLM-4.7 Flash; change Model only for another @cf/... model. Sent to ${host}.`
      : 'Default is GLM-4.7 Flash; change Model only for another @cf/... model.';
  } else {
    apiNote.textContent = host
      ? `Page text and questions are sent to ${host}.`
      : 'Page text and questions are sent to the API endpoint.';
  }
  if (same && apiInfo.hasKey) {
    apiStorageNote.dataset.state = 'saved';
    apiStorageNote.textContent = apiInfo.rememberKey
      ? `Saved ${tokenWord}: remembered and encrypted on this device.`
      : `Saved ${tokenWord}: memory-only, clears when the browser closes.`;
  } else {
    delete apiStorageNote.dataset.state;
    apiStorageNote.textContent = needsKeyField
      ? 'Keys stay in memory until the browser closes. Remembered keys are encrypted on this device.'
      : 'No API key is needed for this provider.';
  }
  renderApiStatus();
}

function openModelPanel() {
  if (noticeEl.dataset.state === 'success') hideNotice();
  providerDraft = isRemoteActive() ? apiInfo.provider : 'local';
  if (isRemoteActive()) lastRemoteProvider = apiInfo.provider;
  draftTouched = false;
  syncApiDraft(providerDraft);
  apiStatusText = '';
  apiStatusState = 'error';
  if (apiTesting) {
    apiStatusText = `Saved. Testing ${getApiProvider(apiInfo.provider).label} connection…`;
    apiStatusState = 'pending';
  } else if (apiPermissionMissing && isRemoteProvider(providerDraft)) {
    const host = apiHostLabel(apiInfo.baseUrl) || 'the API host';
    apiStatusText = `Permission to contact ${host} was denied. Press Save to allow it.`;
  } else if (isRemoteProvider(providerDraft) && apiKeyMissing()) {
    apiStatusText = 'API key needed. Paste it again and press Save.';
  }
  setModelPanel(true);
  renderModelSource();
}

function changeProviderDraft(providerId) {
  const next = isRemoteProvider(providerId) ? providerId : 'local';
  if (next === 'local') {
    if (isRemoteProvider(providerDraft)) lastRemoteProvider = providerDraft;
    providerDraft = 'local';
    draftTouched = false;
    syncApiDraft('local');
    setApiStatus('');
    if (isRemoteActive()) {
      void switchToLocalProvider();
    } else {
      renderModelSource();
    }
    return;
  }
  lastRemoteProvider = next;
  providerDraft = next;
  draftTouched = true;
  syncApiDraft(next);
  setApiStatus('');
  renderModelSource();
}

function postApiConfig(config) {
  if (!port || connectionError || current || sending) {
    showNotice('Could not change the provider right now. Try again.');
    renderModelSource();
    return false;
  }
  try {
    port.postMessage({ type: 'set-api-config', config });
  } catch (error) {
    console.warn('[Qumo] Could not change the API settings.', error);
    showNotice('Could not change the API settings. Try again.');
    renderModelSource();
    return false;
  }
  return true;
}

async function removeHostPermission(baseUrl) {
  const pattern = baseUrl ? hostPermissionPattern(baseUrl) : '';
  if (!pattern || typeof chrome.permissions?.remove !== 'function') return;
  try {
    await chrome.permissions.remove({ origins: [pattern] });
  } catch (error) {
    console.warn('[Qumo] Could not drop the API host permission.', error);
  }
}

async function sendSecretMessage(message) {
  try {
    const response = await chrome.runtime.sendMessage(message);
    if (response && typeof response === 'object') return response;
    return { ok: false, error: 'The API key store did not respond.' };
  } catch (error) {
    console.warn('[Qumo] Could not reach the API key store.', error);
    return { ok: false, error: 'Could not reach the API key store.' };
  }
}

async function storeApiSecret(secret) {
  const result = await sendSecretMessage({ type: 'api-secret-save', secret });
  if (result.ok) return { ok: true };
  return {
    ok: false,
    error: result.error || 'Could not save the API key. Try again.',
  };
}

async function clearStoredApiSecret() {
  const result = await sendSecretMessage({ type: 'api-secret-clear' });
  if (result.ok) return { ok: true };
  return {
    ok: false,
    error: result.error || 'Could not clear the saved API key. Try again.',
  };
}

function requestHostPermission(pattern) {
  if (!pattern || typeof chrome.permissions?.request !== 'function') {
    return Promise.resolve(true);
  }
  // Must be invoked synchronously from the Save click so Chromium still sees
  // the user gesture; do not await the secret store before starting it.
  try {
    return Promise.resolve(chrome.permissions.request({ origins: [pattern] })).catch(
      (error) => {
        console.warn('[Qumo] Could not request API host permission.', error);
        return false;
      },
    );
  } catch (error) {
    console.warn('[Qumo] Could not request API host permission.', error);
    return Promise.resolve(false);
  }
}

async function switchToLocalProvider() {
  const previousBase = isRemoteActive() ? apiInfo.baseUrl : '';
  apiPermissionSeq += 1;
  apiPermissionMissing = false;
  if (permissionNotice) {
    if (noticeEl.textContent === permissionNotice) hideNotice();
    permissionNotice = '';
  }
  // Tell the engine first; if that fails, the remote provider and its saved
  // key are left untouched. Only clear the key after the switch is applied.
  if (!postApiConfig({ provider: 'local' })) {
    providerDraft = isRemoteActive() ? apiInfo.provider : 'local';
    syncApiDraft(providerDraft);
    renderModelSource();
    return;
  }
  hideNotice();
  resetModelUi();
  renderModelSource();
  const cleared = await clearStoredApiSecret();
  if (previousBase) await removeHostPermission(previousBase);
  if (!cleared.ok) {
    showNotice(cleared.error);
  }
}

async function saveApiSettings() {
  if (!isRemoteProvider(providerDraft) || apiSaving || apiTesting) return;
  if (!isConnected() || current || sending) {
    setApiStatus('Could not save the API settings right now. Try again.');
    return;
  }
  const def = getApiProvider(providerDraft);
  const baseInput = providerDraft === 'custom' ? apiBaseInput.value : '';
  const typedKey = apiKeyInput.value.trim();
  const draftBase = draftBaseUrl();
  const existingSame =
    isRemoteActive() &&
    apiInfo.provider === providerDraft &&
    Boolean(draftBase) &&
    draftBase === apiInfo.baseUrl;
  const keepSavedKey = existingSame && apiInfo.hasKey && !typedKey;
  const validation = validateApiConfig({
    provider: providerDraft,
    baseUrl: baseInput,
    accountId: apiAccountInput.value,
    model: apiModelInput.value,
    apiKey: keepSavedKey ? 'existing-saved-key' : apiKeyInput.value,
    rememberKey: apiRememberCheckbox.checked === true,
  });
  if (!validation.ok) {
    setApiStatus(validation.error);
    return;
  }
  setApiStatus('Saving…', 'pending');
  apiSaving = true;
  renderModelSource();

  const previousBase = isRemoteActive() ? apiInfo.baseUrl : '';
  const previousPattern = previousBase ? hostPermissionPattern(previousBase) : '';
  const pattern = hostPermissionPattern(validation.config.baseUrl);
  const host = apiHostLabel(validation.config.baseUrl) || 'the API host';

  // Ask for host access first, synchronously in the click/keypress gesture,
  // before mutating the key store or switching the engine. A denied permission
  // must leave the active provider and saved key untouched.
  const permissionPromise = requestHostPermission(pattern);
  let granted = true;
  if (pattern) {
    granted = await permissionPromise;
    if (!granted) {
      apiSaving = false;
      apiPermissionMissing = true;
      const message = `Qumo needs permission to contact ${host}. Open settings and press Save to allow it.`;
      permissionNotice = message;
      showNotice(message);
      setApiStatus(`Permission to contact ${host} was denied. Press Save to allow it.`);
      setModelPanel(true);
      renderModelSource();
      return;
    }
  }
  apiPermissionMissing = false;
  if (permissionNotice) {
    if (noticeEl.textContent === permissionNotice) hideNotice();
    permissionNotice = '';
  }

  // The background worker owns the key store; the secret is saved before the
  // engine receives only the non-secret settings.
  const needsSecret =
    def.needsKey ||
    keepSavedKey ||
    (def.id === 'custom' && validation.config.apiKey.length > 0);
  if (needsSecret) {
    const stored = await storeApiSecret({
      provider: validation.config.provider,
      baseUrl: validation.config.baseUrl,
      apiKey: keepSavedKey ? '' : validation.config.apiKey,
      keepExisting: keepSavedKey,
      remember: validation.config.rememberKey,
    });
    if (!stored.ok) {
      apiSaving = false;
      setApiStatus(stored.error || 'Could not save the API key. Try again.');
      if (pattern && pattern !== previousPattern) {
        await removeHostPermission(validation.config.baseUrl);
      }
      renderModelSource();
      return;
    }
  }

  const config = {
    provider: validation.config.provider,
    baseUrl: validation.config.baseUrl,
    model: validation.config.model,
    accountId: validation.config.accountId,
    rememberKey: validation.config.rememberKey,
  };
  const posted = postApiConfig(config);
  if (!posted) {
    apiSaving = false;
    if (pattern && pattern !== previousPattern) {
      await removeHostPermission(validation.config.baseUrl);
    }
    setApiStatus('Could not change the API settings. Try again.');
    renderModelSource();
    return;
  }
  if (!needsSecret) {
    const cleared = await clearStoredApiSecret();
    if (!cleared.ok) {
      showNotice(cleared.error);
      setApiStatus(cleared.error, 'error');
      apiSaving = false;
      renderModelSource();
      return;
    }
  }
  lastRemoteProvider = validation.config.provider;
  draftTouched = false;
  apiKeyInput.value = '';
  if (previousPattern && previousPattern !== pattern) {
    await removeHostPermission(previousBase);
  }

  apiSaving = false;
  apiTestSeq += 1;
  const testId = apiTestSeq;
  if (!port || connectionError) {
    setApiStatus('Saved, but the connection test could not start. Reopen the popup to test it.', 'error');
    renderModelSource();
    return;
  }
  apiTesting = true;
  setApiStatus(`Saved. Testing ${def.label} connection…`, 'pending');
  renderModelSource();
  try {
    port.postMessage({ type: 'test-api', id: testId });
  } catch (error) {
    console.warn('[Qumo] Could not start the API connection test.', error);
    apiTesting = false;
    setApiStatus('Saved, but the connection test could not start. Reopen the popup to test it.', 'error');
    renderModelSource();
  }
}

async function checkApiPermission() {
  if (!isRemoteActive()) {
    apiPermissionSeq += 1;
    apiPermissionMissing = false;
    if (permissionNotice) {
      if (noticeEl.textContent === permissionNotice) hideNotice();
      permissionNotice = '';
    }
    return;
  }
  const pattern = hostPermissionPattern(apiInfo.baseUrl);
  if (!pattern || typeof chrome.permissions?.contains !== 'function') return;
  const seq = ++apiPermissionSeq;
  let granted = false;
  try {
    granted = await chrome.permissions.contains({ origins: [pattern] });
  } catch {
    granted = false;
  }
  if (seq !== apiPermissionSeq) return;
  if (!isRemoteActive() || hostPermissionPattern(apiInfo.baseUrl) !== pattern) return;
  const host = apiHostLabel(apiInfo.baseUrl) || 'the API host';
  apiPermissionMissing = !granted;
  if (!granted) {
    const message = `Qumo needs permission to contact ${host}. Open settings and press Save to allow it.`;
    permissionNotice = message;
    showNotice(message);
    if (modelPanelOpen && providerDraft === apiInfo.provider && !apiStatusText) {
      apiStatusText = `Permission to contact ${host} was denied. Press Save to allow it.`;
      apiStatusState = 'error';
      renderApiStatus();
    }
  } else if (permissionNotice) {
    if (noticeEl.textContent === permissionNotice) hideNotice();
    permissionNotice = '';
  }
}

function renderModelSource() {
  let label = 'Model';
  try {
    label = getModel(selectedModelId).label;
  } catch {
    // Keep the generic label if the engine reports an unknown model id.
  }
  const remote = isRemoteActive();
  if (remote) {
    const providerLabel = getApiProvider(apiInfo.provider).label;
    const modelName = apiInfo.model || providerLabel;
    modelButtonLabel.textContent = modelName;
    modelButton.title = `Change provider or model (${providerLabel}: ${modelName})`;
  } else {
    modelButtonLabel.textContent = label;
    modelButton.title = `Change model (currently ${label})`;
  }
  modelSourceRow.hidden = !bundledModels.has(selectedModelId);
  const disabled = !isConnected() || Boolean(current) || sending;
  modelSelect.value = selectedModelId;
  modelSelect.disabled = disabled;
  modelSourceSelect.value = modelSource;
  modelSourceSelect.disabled = disabled;
  const apiDisabled = disabled || apiSaving || apiTesting;
  for (const button of runOnButtons) button.disabled = apiDisabled;
  providerSelect.value = isRemoteProvider(providerDraft)
    ? providerDraft
    : lastRemoteProvider;
  providerSelect.disabled = apiDisabled;
  apiModelInput.disabled = apiDisabled;
  apiAccountInput.disabled = apiDisabled || providerDraft !== 'cloudflare';
  apiBaseInput.disabled = apiDisabled || providerDraft !== 'custom';
  apiKeyInput.disabled = apiDisabled || providerDraft === 'ollama';
  apiRememberCheckbox.disabled = apiDisabled || providerDraft === 'ollama';
  apiSaveButton.disabled = apiDisabled;
  apiSaveButton.textContent = apiTesting ? 'Testing…' : apiSaving ? 'Saving…' : 'Save';
  updateApiDraftUi();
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
    } else if (apiKeyMissing()) {
      note = 'API key needed. Open settings and enter it again.';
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
  const speaker = document.createElement('span');
  speaker.className = 'sr-only';
  speaker.textContent = message.role === 'assistant' ? 'Qumo: ' : 'You: ';
  const body = document.createElement('div');
  body.className = 'msg-body';
  body.textContent = message.content;
  article.append(speaker, body);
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
    const speaker = document.createElement('span');
    speaker.className = 'sr-only';
    speaker.textContent = 'Qumo: ';
    const body = document.createElement('div');
    body.className = 'msg-body';
    if (activeDraft.text) {
      body.textContent = activeDraft.text;
    } else {
      body.textContent = '…';
      body.classList.add('waiting');
    }
    draft.append(speaker, body);
    messagesEl.append(draft);
  }

  messagesEl.setAttribute('aria-busy', activeDraft ? 'true' : 'false');
  if (chatLive) {
    const lastMessage = messages.length ? messages[messages.length - 1] : null;
    if (!activeDraft && lastMessage) {
      const key = `${messages.length}:${lastMessage.id || ''}:${
        lastMessage.ts || ''
      }:${String(lastMessage.content ?? '').slice(0, 40)}`;
      if (key !== lastAnnouncedMessageKey) {
        lastAnnouncedMessageKey = key;
        if (!suppressChatAnnouncement) {
          const who = lastMessage.role === 'assistant' ? 'Qumo' : 'You';
          const prefix = lastMessage.isError ? `${who} error: ` : `${who}: `;
          const spoken = String(lastMessage.content ?? '')
            .replace(/\s+/g, ' ')
            .trim();
          chatLive.textContent = `${prefix}${
            spoken.length > 240 ? `${spoken.slice(0, 237)}…` : spoken
          }`;
        }
      }
    } else if (!activeDraft && !lastMessage && lastAnnouncedMessageKey) {
      lastAnnouncedMessageKey = '';
      if (!suppressChatAnnouncement) chatLive.textContent = 'Chat cleared.';
    }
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
  const ready = isReady() && !apiKeyMissing();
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
        apiKeyMissing() ||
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
  renderToolbarMode();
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
  const nextApi = normalizeApiInfo(message.api);
  const apiChanged =
    nextApi.provider !== apiInfo.provider ||
    nextApi.baseUrl !== apiInfo.baseUrl ||
    nextApi.model !== apiInfo.model ||
    nextApi.hasKey !== apiInfo.hasKey ||
    nextApi.accountId !== apiInfo.accountId ||
    nextApi.rememberKey !== apiInfo.rememberKey;
  apiInfo = nextApi;
  if (isRemoteActive()) lastRemoteProvider = apiInfo.provider;
  if (apiChanged && (!modelPanelOpen || !draftTouched)) {
    providerDraft = isRemoteActive() ? apiInfo.provider : 'local';
    syncApiDraft(providerDraft);
  }
  modelState = normalizeModel(message.model);
  current = message.current ?? null;
  outcome = message.outcome === 'stopped' ? 'stopped' : null;

  const loadedText = Number.isFinite(modelState.loadedInSeconds)
    ? `loaded in ${formatDuration(modelState.loadedInSeconds)}`
    : '';
  const remote = isRemoteActive();
  const apiStats = remote ? `API · ${apiInfo.model}` : '';

  if (!wasInitialized) {
    if (snapshot) {
      if (modelState.status === 'ready') {
        modelStats = remote ? apiStats : 'model warm';
      }
    } else {
      engineInitialized = true;
      if (modelState.status === 'ready') {
        modelStats = remote ? apiStats : loadedText;
      }
    }
  } else if (modelState.status === 'ready' && previousStatus !== 'ready') {
    modelStats = remote ? apiStats : loadedText;
  } else if (modelState.status === 'ready' && remote) {
    modelStats = apiStats;
  } else if (modelState.status !== 'ready') {
    modelStats = '';
  }
  connectionError = '';
  void checkApiPermission();
}

function handleSnapshot(message) {
  messages =
    message.pageKey === pageKey && Array.isArray(message.messages)
      ? message.messages
      : [];
  applyEngineState({ ...message, outcome: null }, { snapshot: true });
  suppressChatAnnouncement = true;
  try {
    refresh({ chat: true });
  } finally {
    suppressChatAnnouncement = false;
  }
  maybeRunPending();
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
    } else if (message.reason === 'api-key-missing') {
      notice = 'API key needed. Open settings and enter it again.';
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

function handleApiTestResult(message) {
  if (!apiTesting || message.id !== apiTestSeq) return;
  apiTesting = false;
  const provider = getApiProvider(apiInfo.provider);
  if (message.ok) {
    setApiStatus('');
    draftTouched = false;
    setModelPanel(false);
    refresh();
    showNotice(
      mode === 'ask'
        ? `Connected to ${provider.label}. Type a question below, or choose MCQ or Auto.`
        : `Connected to ${provider.label}. Press Answer when you are ready.`,
      'success',
    );
    return;
  }
  const error =
    typeof message.error === 'string' && message.error.trim()
      ? message.error.trim()
      : 'Connection test failed.';
  if (!modelPanelOpen) openModelPanel();
  setApiStatus(`Saved, but the connection test failed: ${error}`, 'error');
  renderModelSource();
}

function handleEngineMessage(message) {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'snapshot') handleSnapshot(message);
  else if (message.type === 'state') handleState(message);
  else if (message.type === 'thread') handleThread(message);
  else if (message.type === 'delta') handleDelta(message);
  else if (message.type === 'ack') handleAck(message);
  else if (message.type === 'api-test-result') handleApiTestResult(message);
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
          'Keep the model loaded and finish answers after the popup closes.',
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
  if (apiTesting) {
    apiTesting = false;
    apiTestSeq += 1;
    if (apiStatusState === 'pending') setApiStatus('');
  }
  if (reconnectAttempts > MAX_RECONNECT_ATTEMPTS) {
    connectionError =
      'Lost the connection to the Qumo engine. Press Retry or reopen the popup.';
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
    console.error('[Qumo] Could not start the Qumo engine.', error);
    connectionError =
      'Could not start the Qumo engine. Press Retry or reopen the popup.';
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
    showNotice('Not connected to the Qumo engine. Press Retry.');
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
  if (sending || current || !isReady() || apiKeyMissing() || !hasReadablePage()) return;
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
  if (!hasReadablePage() || !isConnected() || apiKeyMissing()) return;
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
  if (mode !== 'ask' || sending || current || !isReady() || apiKeyMissing()) return;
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
  if (mode !== 'ask' || !isReady() || current || apiKeyMissing()) {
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

modelSelect.addEventListener('change', () => {
  changeModel(modelSelect.value);
});

modelSourceSelect.addEventListener('change', () => {
  changeModelSource(modelSourceSelect.value);
});

providerSelect.addEventListener('change', () => {
  changeProviderDraft(providerSelect.value);
});

apiModelInput.addEventListener('input', () => {
  draftTouched = true;
  setApiStatus('');
});

apiBaseInput.addEventListener('input', () => {
  draftTouched = true;
  setApiStatus('');
  updateApiDraftUi();
});

apiAccountInput.addEventListener('input', () => {
  draftTouched = true;
  setApiStatus('');
  updateApiDraftUi();
});

apiKeyInput.addEventListener('input', () => {
  draftTouched = true;
  setApiStatus('');
});

apiRememberCheckbox.addEventListener('change', () => {
  draftTouched = true;
  setApiStatus('');
});

apiSaveButton.addEventListener('click', () => {
  void saveApiSettings();
});

apiSettings.addEventListener('keydown', (event) => {
  if (
    event.key !== 'Enter' ||
    event.isComposing ||
    event.shiftKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey
  ) {
    return;
  }
  const target = event.target;
  if (!target || String(target.tagName || '').toUpperCase() !== 'INPUT') return;
  const type = String(target.getAttribute('type') || 'text').toLowerCase();
  if (type !== 'text' && type !== 'password' && type !== 'url') return;
  event.preventDefault();
  void saveApiSettings();
});

for (const button of runOnButtons) {
  button.addEventListener('click', () => {
    if (button.disabled) return;
    if (button.dataset.runOn === 'api') {
      if (isRemoteProvider(providerDraft)) return;
      const next = isRemoteProvider(lastRemoteProvider) ? lastRemoteProvider : 'openai';
      changeProviderDraft(next);
    } else if (providerDraft !== 'local') {
      changeProviderDraft('local');
    }
  });
}

minimalButton.addEventListener('click', () => {
  if (minimalButton.disabled || minimalSaving) return;
  const next = !compactMode;
  void changeToolbarMode(next).then((changed) => {
    if (changed && next) window.close();
  });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[COMPACT_MODE_KEY]) return;
  compactMode = Boolean(changes[COMPACT_MODE_KEY].newValue);
  renderToolbarMode();
});

modelButton.addEventListener('click', () => {
  if (modelButton.disabled) return;
  if (modelPanelOpen) {
    setModelPanel(false);
  } else {
    openModelPanel();
  }
});

document.addEventListener('click', (event) => {
  if (!modelPanelOpen) return;
  if (modelPanel.contains(event.target) || modelButton.contains(event.target)) return;
  setModelPanel(false);
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !modelPanelOpen) return;
  event.preventDefault();
  event.stopPropagation();
  setModelPanel(false);
  if (document.activeElement === document.body) modelButton.focus();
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

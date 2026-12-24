import { WebWorkerMLCEngine } from '@mlc-ai/web-llm';
import {
  API_CONFIG_KEY,
  API_DEFAULTS_VERSION,
  API_DEFAULTS_VERSION_KEY,
  apiConfigForStorage,
  getApiProvider,
  isRemoteProvider,
  migrateApiConfigDefaults,
  publicApiConfig,
  resolveStoredApiConfig,
  streamChatCompletion,
  testApiConnection,
  validateApiConfig,
} from './api.js';
import { currentBrowser } from './browser.js';
import {
  cleanQuestionAnswer,
  formatQuestionLine,
  guardPromptLeak,
  matchRecallOption,
  stripEmptyThinkingBlock,
} from './answer.js';
import {
  DEFAULT_MODEL_ID,
  MODELS,
  MODEL_ID_KEY,
  MODEL_SOURCE_KEY,
  MODEL_SOURCES,
  friendlyLocalModelError,
  getModel,
  isModelNotLoadedError,
  isRecoverableLocalModelError,
  modelBundleManifestPath,
  normalizeBundleManifest,
  resolveModelId,
  resolveModelSource,
} from './models.js';
import {
  CHUNK_CHARS,
  isSummaryRequest,
  selectRelevantChunks,
  splitIntoChunks,
} from './chunks.js';
import { MAX_RAW_PAGE_CHARS } from './page-capture.js';
import {
  buildChatMessages,
  buildChunkScanMessages,
  buildChunkSummaryMessages,
  buildCombinedSummaryMessages,
  buildQuestionChatMessages,
  buildQuizRecallMessages,
  userMessageForMode,
} from './prompt.js';
import {
  extractQuestionContext,
  hasReferenceFacts,
  normalizeStructuredQuestions,
  selectQuestionsForPage,
  selectStructuredQuestionsForMode,
  stripStructuredQuestions,
} from './questions.js';
import { routeAskQuestion } from './router.js';
import {
  MAX_PAGE_KEY_CHARS,
  MAX_STORED_CHARS,
  STORAGE_KEY,
  addMessage,
  clearThread,
  compactUsageForStorage,
  dropOldestThread,
  getThreadMessages,
  parseThreads,
  serializeThreads,
} from './threads.js';

const PORT_NAME = 'qumo';
const SETTINGS_STORAGE_KEY = 'qumo.settings.v1';
const ports = new Set();
let worker = null;
let engine = null;
let threads = {};
let current = null;
let outcome = null;
let messageSeq = 0;
let runSeq = 0;
let loadSeq = 0;
let model = createModelState('loading');
let preferredModelSource = MODEL_SOURCES.BUNDLED;
let modelSource = MODEL_SOURCES.REMOTE;
let selectedModelId = DEFAULT_MODEL_ID;
let apiConfig = {
  provider: 'local',
  baseUrl: '',
  model: '',
  apiKey: '',
  accountId: '',
  rememberKey: false,
};
let messageQueue = Promise.resolve();
let resolveSettingsReady;
const settingsReady = new Promise((resolve) => {
  resolveSettingsReady = resolve;
});
const bundleManifests = new Map();
const bundledModels = new Set();

function isRemoteMode() {
  return isRemoteProvider(apiConfig.provider);
}

function readyModelState() {
  return {
    status: 'ready',
    error: '',
    loadedInSeconds: null,
    progress: { value: 100, detail: '', phase: 'ready' },
  };
}

function createModelState(status) {
  return {
    status,
    error: '',
    loadedInSeconds: null,
    progress: {
      value: 0,
      detail: '',
      phase: status === 'loading' ? 'preparing' : '',
    },
  };
}

// Offscreen documents can only use chrome.runtime, so the engine persists its
// own model choice beside the thread store in localStorage. API keys are never
// written here: the background worker owns the secret store.
function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (error) {
    console.warn('[Qumo] Could not read the model settings.', error);
    return {};
  }
}

function persistSettings() {
  try {
    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        [MODEL_ID_KEY]: selectedModelId,
        [MODEL_SOURCE_KEY]: preferredModelSource,
        [API_CONFIG_KEY]: apiConfigForStorage(apiConfig),
        [API_DEFAULTS_VERSION_KEY]: API_DEFAULTS_VERSION,
      }),
    );
  } catch (error) {
    console.warn('[Qumo] Could not save the model settings.', error);
  }
}

function loadThreads() {
  try {
    threads = parseThreads(localStorage.getItem(STORAGE_KEY));
  } catch (error) {
    console.warn('[Qumo] Could not read chat history.', error);
    threads = {};
  }
}

function persistThreads() {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      localStorage.setItem(STORAGE_KEY, serializeThreads(threads));
      return;
    } catch (error) {
      if (Object.keys(threads).length <= 1) {
        console.warn('[Qumo] Could not save chat history.', error);
        return;
      }
      threads = dropOldestThread(threads).threads;
    }
  }
}

function nextId(prefix) {
  messageSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${messageSeq}`;
}

function publicState() {
  return {
    model: {
      status: model.status,
      error: model.error,
      loadedInSeconds: model.loadedInSeconds,
      progress: { ...model.progress },
    },
    modelSource,
    modelId: selectedModelId,
    api: publicApiConfig(apiConfig),
    bundledModels: [...bundledModels],
    bundledAvailable: bundledModels.has(selectedModelId),
    current: current
      ? {
          id: current.id,
          pageKey: current.pageKey,
          mode: current.mode,
          contextKey: current.contextKey || '',
          total: Number.isFinite(current.total) ? current.total : 0,
          startedAt: current.startedAt,
          text: current.text,
          stopRequested: current.stopRequested,
        }
      : null,
    outcome,
  };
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

function safePost(port, message) {
  try {
    port.postMessage(message);
  } catch {
    ports.delete(port);
  }
}

function broadcast(message) {
  for (const port of [...ports]) safePost(port, message);
}

function broadcastState() {
  broadcast({ type: 'state', ...publicState() });
}

function broadcastThread(pageKey) {
  broadcast({
    type: 'thread',
    pageKey,
    messages: getThreadMessages(threads, pageKey),
  });
}

function cleanPage(raw) {
  if (!raw || typeof raw.text !== 'string' || !raw.text) return null;
  const clipped = raw.text.slice(0, MAX_RAW_PAGE_CHARS);
  const kind = raw.kind === 'selection' ? 'selection' : 'page';
  return {
    kind,
    text: clipped,
    totalChars: Number.isFinite(raw.totalChars) ? raw.totalChars : raw.text.length,
    truncated: Boolean(raw.truncated) || clipped.length < raw.text.length,
    questions:
      kind === 'page' ? normalizeStructuredQuestions(raw.questions) : [],
  };
}

function appendAssistantMessage(run, { content, usage, stopped, isError }) {
  if (current !== run) return;
  const clipped =
    content.length > MAX_STORED_CHARS ? content.slice(0, MAX_STORED_CHARS) : content;
  const message = {
    id: nextId('a'),
    role: 'assistant',
    content: clipped,
    mode: run.mode,
    ts: Date.now(),
  };
  if (run.contextKey) message.contextKey = run.contextKey;
  if (run.mode === 'ask' && (run.route === 'page' || run.route === 'general')) {
    message.route = run.route;
  }
  const compact = compactUsageForStorage(usage);
  if (compact) message.usage = compact;
  if (stopped) message.stopped = true;
  if (isError) message.isError = true;
  threads = addMessage(threads, run.pageKey, {
    title: run.pageTitle,
    message,
  });
  persistThreads();
  current = null;
  outcome = stopped ? 'stopped' : null;
  broadcastState();
  broadcastThread(run.pageKey);
}

async function generate(run, { question, page, historyBefore }) {
  let raw = '';
  let usage = null;
  let failure = null;
  let questions = null;
  let referenceText = '';
  let quizFallback = false;
  let genStart = 0;
  let decodeWeighted = 0;
  let decodeTokens = 0;

  const collectUsage = (chunkUsage) => {
    if (!chunkUsage || typeof chunkUsage !== 'object') return;
    if (!usage) usage = { completion_tokens: 0, prompt_tokens: 0, extra: {} };
    if (Number.isFinite(chunkUsage.completion_tokens)) {
      usage.completion_tokens += chunkUsage.completion_tokens;
    }
    if (Number.isFinite(chunkUsage.prompt_tokens)) {
      usage.prompt_tokens += chunkUsage.prompt_tokens;
    }
    const extra =
      chunkUsage.extra && typeof chunkUsage.extra === 'object' ? chunkUsage.extra : null;
    if (!extra) return;
    const tokens = chunkUsage.completion_tokens;
    if (
      Number.isFinite(extra.decode_tokens_per_s) &&
      Number.isFinite(tokens) &&
      tokens > 0
    ) {
      decodeWeighted += extra.decode_tokens_per_s * tokens;
      decodeTokens += tokens;
      usage.extra.decode_tokens_per_s = decodeWeighted / decodeTokens;
    }
    if (Number.isFinite(extra.prefill_tokens_per_s)) {
      usage.extra.prefill_tokens_per_s = extra.prefill_tokens_per_s;
    }
    if (
      Number.isFinite(extra.time_to_first_token_s) &&
      usage.extra.time_to_first_token_s === undefined
    ) {
      usage.extra.time_to_first_token_s = extra.time_to_first_token_s;
    }
  };

  if (run.mode !== 'ask') {
    const structured = selectStructuredQuestionsForMode(page.questions, run.mode);
    questions = selectQuestionsForPage(page, run.mode);
    if (questions.length === 0) {
      appendAssistantMessage(run, {
        content:
          run.mode === 'mcq'
            ? 'No MCQs found on this page.'
            : 'No questions found on this page.',
        usage: null,
        stopped: false,
        isError: false,
      });
      return;
    }
    referenceText = extractQuestionContext(page.text).referenceText;
    if (structured.length) {
      referenceText = stripStructuredQuestions(referenceText, structured);
    }
    quizFallback = !hasReferenceFacts(referenceText);
  }

  const effectivePage =
    run.mode === 'ask' && page && run.route === 'general' ? null : page;
  const leakGuardOptions = {
    mode: run.mode,
    route: run.route || (effectivePage ? 'page' : 'general'),
  };
  genStart = performance.now();

  const streamAnswer = async (messages, maxTokens, onDelta) => {
    const protect = (text) => guardPromptLeak(text, leakGuardOptions);
    const emit = (text) => {
      if (onDelta && current === run) onDelta(protect(text));
    };
    if (!isRemoteMode()) {
      let recovered = false;
      while (true) {
        let text = '';
        const chunkUsages = [];
        try {
          const stream = await engine.chat.completions.create({
            messages,
            stream: true,
            stream_options: { include_usage: true },
            temperature: 0,
            max_tokens: maxTokens,
            extra_body: { enable_thinking: false },
          });
          for await (const chunk of stream) {
            const delta = chunk.choices?.[0]?.delta?.content;
            if (delta) {
              text += delta;
              emit(text);
            }
            chunkUsages.push(chunk.usage);
          }
          for (const chunkUsage of chunkUsages) collectUsage(chunkUsage);
          return protect(text);
        } catch (error) {
          if (!isRecoverableLocalModelError(error)) throw error;
          if (!recovered && !run.stopRequested) {
            recovered = true;
            const reloaded = await recoverLocalModel(run);
            if (reloaded) continue;
            if (current !== run || run.stopRequested) throw error;
          }
          const detail =
            model.status === 'error' && model.error
              ? model.error
              : 'The on-device model was unloaded. Press Retry to reload it.';
          if (model.status !== 'error') {
            model = createModelState('error');
            model.error = detail;
            broadcastState();
          }
          throw new Error(detail);
        }
      }
    }

    const controller = new AbortController();
    run.abortController = controller;
    try {
      const result = await streamChatCompletion({
        config: apiConfig,
        messages,
        maxTokens,
        signal: controller.signal,
        onDelta: emit,
      });
      if (result.usage) collectUsage(result.usage);
      return protect(result.text);
    } finally {
      if (run.abortController === controller) run.abortController = null;
    }
  };

  const publishDraft = (text, complete = false) => {
    if (current !== run) return;
    run.text = text;
    broadcast({
      type: 'delta',
      pageKey: run.pageKey,
      requestId: run.id,
      text,
      complete,
    });
  };

  const publishRaw = (text, complete = false) => {
    raw = text;
    publishDraft(text, complete);
  };

  if (run.mode !== 'ask') {
    const answers = [];
    const referenceChunks = referenceText
      ? splitIntoChunks(referenceText, CHUNK_CHARS)
      : [];
    const publish = () => {
      raw = answers.join('\n');
      publishDraft(raw, true);
    };
    for (let index = 0; index < questions.length; index += 1) {
      if (current !== run || run.stopRequested) break;
      const item = questions[index];
      try {
        let line = null;
        if (quizFallback && item.kind === 'mcq') {
          // Recall the answer first without showing the options; fall back to
          // the options prompt only when the recall does not map to an option.
          const recallText = await streamAnswer(buildQuizRecallMessages(item), 24, null);
          if (current !== run) return;
          if (run.stopRequested) break;
          const matched = matchRecallOption(recallText, item);
          if (matched) line = formatQuestionLine(matched.text, index, item);
        }
        if (!line) {
          let questionReference = referenceText;
          let partial = Boolean(page.truncated);
          if (referenceChunks.length > 1) {
            const query = [
              item.text,
              ...(item.options ?? []).map((option) => option.text),
            ].join(' ');
            const selection = selectRelevantChunks(referenceChunks, query, {
              maxChars: CHUNK_CHARS,
            });
            if (selection.text) {
              questionReference = selection.text;
              partial = partial || selection.partial;
            } else {
              questionReference = referenceChunks[0];
              partial = true;
            }
          }
          const part = await streamAnswer(
            buildQuestionChatMessages(
              item,
              quizFallback ? '' : questionReference,
              {
                partial,
                quiz: quizFallback,
              },
            ),
            item.kind === 'open' ? 96 : 160,
            (partialRaw) => {
              if (current !== run) return;
              const partialAnswer = cleanQuestionAnswer(partialRaw, item);
              if (!partialAnswer) return;
              run.text = [...answers, `${index + 1}. ${partialAnswer}`].join('\n');
              raw = run.text;
              broadcast({
                type: 'delta',
                pageKey: run.pageKey,
                requestId: run.id,
                text: run.text,
                complete: false,
              });
            },
          );
          if (current !== run) return;
          if (run.stopRequested) break;
          line = formatQuestionLine(part, index, item);
        }
        answers.push(line);
        publish();
      } catch (error) {
        failure = error;
        break;
      }
    }
  } else if (!run.stopRequested) {
    const chunks = effectivePage?.text
      ? splitIntoChunks(effectivePage.text, CHUNK_CHARS)
      : [];

    if (chunks.length > 1 && isSummaryRequest(question)) {
      // Long-page summary: summarize each chunk separately, then combine.
      const notes = [];
      for (let index = 0; index < chunks.length; index += 1) {
        if (current !== run || run.stopRequested) break;
        publishDraft(
          notes.length
            ? notes.join('\n')
            : `Summarizing part ${index + 1} of ${chunks.length}…`,
        );
        try {
          const part = await streamAnswer(
            buildChunkSummaryMessages(chunks[index], index, chunks.length),
            128,
            null,
          );
          if (current !== run) return;
          if (run.stopRequested) break;
          const note = stripEmptyThinkingBlock(String(part ?? '')).trim();
          if (note) notes.push(note);
          publishRaw(notes.join('\n'));
        } catch (error) {
          if (run.stopRequested) break;
          failure = error;
          break;
        }
      }
      if (current !== run) return;
      if (!failure && !run.stopRequested && notes.length) {
        try {
          await streamAnswer(
            buildCombinedSummaryMessages(notes),
            256,
            (partialRaw) => {
              if (current !== run) return;
              raw = partialRaw;
              publishDraft(stripEmptyThinkingBlock(raw));
            },
          );
        } catch (error) {
          if (!run.stopRequested) failure = error;
        }
      }
    } else if (chunks.length > 1) {
      const selection = selectRelevantChunks(chunks, question, {
        maxChars: CHUNK_CHARS,
      });
      if (selection.text) {
        try {
          await streamAnswer(
            buildChatMessages(
              question,
              {
                ...effectivePage,
                text: selection.text,
                truncated: Boolean(effectivePage.truncated) || selection.partial,
              },
              {
                mode: run.mode,
                history: historyBefore,
                route: run.route,
                questions,
              },
            ),
            384,
            (partialRaw) => {
              if (current !== run) return;
              raw = partialRaw;
              publishDraft(stripEmptyThinkingBlock(raw));
            },
          );
        } catch (error) {
          if (!run.stopRequested) failure = error;
        }
      } else {
        // No lexical match: scan every chunk for a relevant fact, then answer
        // once from the collected excerpts. This keeps Ask grounded in the
        // whole page even when the question uses different words.
        const candidates = [];
        for (let index = 0; index < chunks.length; index += 1) {
          if (current !== run || run.stopRequested) break;
          publishDraft(`Searching part ${index + 1} of ${chunks.length}…`);
          try {
            const found = await streamAnswer(
              buildChunkScanMessages(question, chunks[index], index, chunks.length),
              96,
              null,
            );
            if (current !== run) return;
            if (run.stopRequested) break;
            const cleaned = stripEmptyThinkingBlock(String(found ?? ''))
              .trim()
              .replace(/^["'`]+|["'`]+$/g, '')
              .trim();
            if (cleaned && !/^(?:NONE|Not in the page)\.?$/i.test(cleaned)) {
              candidates.push(cleaned.slice(0, 600));
            }
          } catch (error) {
            if (run.stopRequested) break;
            failure = error;
            break;
          }
        }
        if (current !== run) return;
        if (run.stopRequested) {
          if (candidates.length) {
            publishRaw(candidates.join('\n\n').slice(0, CHUNK_CHARS));
          }
        } else if (!failure) {
          if (!candidates.length) {
            publishRaw('Not in the page.');
          } else {
            const excerpts = candidates.join('\n\n').slice(0, CHUNK_CHARS);
            try {
              await streamAnswer(
                buildChatMessages(
                  question,
                  {
                    ...effectivePage,
                    text: excerpts,
                    truncated: true,
                  },
                  {
                    mode: run.mode,
                    history: historyBefore,
                    route: run.route,
                    questions,
                  },
                ),
                384,
                (partialRaw) => {
                  if (current !== run) return;
                  raw = partialRaw;
                  publishDraft(stripEmptyThinkingBlock(raw));
                },
              );
            } catch (error) {
              if (!run.stopRequested) failure = error;
            }
          }
        }
      }
    } else {
      try {
        await streamAnswer(
          buildChatMessages(question, effectivePage, {
            mode: run.mode,
            history: historyBefore,
            route: run.route,
            questions,
          }),
          384,
          (partialRaw) => {
            if (current !== run) return;
            raw = partialRaw;
            publishDraft(stripEmptyThinkingBlock(raw));
          },
        );
      } catch (error) {
        if (!run.stopRequested) failure = error;
      }
    }
  }

  if (current !== run) return;
  const stopped = run.stopRequested;
  if (failure && !stopped) {
    console.error('[Qumo] Generation failed.', failure);
    appendAssistantMessage(run, {
      content: normalizeError(failure) || 'Generation failed.',
      isError: true,
    });
    return;
  }

  let finalText = guardPromptLeak(
    stripEmptyThinkingBlock(raw).trim(),
    leakGuardOptions,
  ).trim();
  if (!finalText) {
    finalText = stopped
      ? 'Stopped before any text was produced.'
      : 'No text was returned.';
  }
  if (usage) {
    usage.extra.e2e_latency_s = (performance.now() - genStart) / 1000;
    if (Object.keys(usage.extra).length === 0) delete usage.extra;
  }
  appendAssistantMessage(run, { content: finalText, usage, stopped });
}

function startRun(message) {
  if (
    isRemoteMode() &&
    getApiProvider(apiConfig.provider).needsKey &&
    !apiConfig.apiKey
  ) {
    return { accepted: false, reason: 'api-key-missing' };
  }
  const engineReady = isRemoteMode() ? Boolean(apiConfig.model) : Boolean(engine);
  if (model.status !== 'ready' || !engineReady) {
    return {
      accepted: false,
      reason: model.status === 'error' ? 'model-error' : 'model-loading',
    };
  }
  if (current) return { accepted: false, reason: 'busy' };

  const mode =
    message.mode === 'mcq' || message.mode === 'auto' ? message.mode : 'ask';
  const pageKey =
    typeof message.pageKey === 'string' && message.pageKey
      ? message.pageKey.slice(0, MAX_PAGE_KEY_CHARS)
      : 'page';
  const pageTitle =
    typeof message.pageTitle === 'string' ? message.pageTitle.slice(0, 200) : '';
  const page = cleanPage(message.page);
  const question = userMessageForMode(mode, message.question).slice(0, 2000);
  if (!question) return { accepted: false, reason: 'empty-question' };
  if ((mode === 'mcq' || mode === 'auto') && !page) {
    return { accepted: false, reason: 'no-page' };
  }
  const contextKey =
    typeof message.contextKey === 'string' ? message.contextKey.slice(0, 200) : '';

  const historyBefore = getThreadMessages(threads, pageKey).slice();
  const userMessage = {
    id: nextId('u'),
    role: 'user',
    content: question,
    mode,
    ts: Date.now(),
  };
  if (contextKey) userMessage.contextKey = contextKey;
  threads = addMessage(threads, pageKey, { title: pageTitle, message: userMessage });
  persistThreads();

  runSeq += 1;
  const run = {
    id: `r-${Date.now().toString(36)}-${runSeq}`,
    pageKey,
    pageTitle,
    mode,
    contextKey,
    total: mode === 'ask' ? 0 : selectQuestionsForPage(page, mode).length,
    route: mode === 'ask' && page ? routeAskQuestion(question, page, historyBefore) : null,
    startedAt: Date.now(),
    text: '',
    stopRequested: false,
    abortController: null,
  };
  current = run;
  outcome = null;
  broadcastState();
  broadcastThread(pageKey);
  void generate(run, { question, page, historyBefore });
  return { accepted: true };
}

function handleMessage(port, message) {
  if (!message || typeof message !== 'object') return;

  if (message.type === 'hello') {
    const pageKey =
      typeof message.pageKey === 'string' && message.pageKey ? message.pageKey : 'page';
    safePost(port, {
      type: 'snapshot',
      pageKey,
      ...publicState(),
      messages: getThreadMessages(threads, pageKey),
    });
    return;
  }

  if (message.type === 'run') {
    const result = startRun(message);
    safePost(port, { type: 'ack', clientId: message.clientId, ...result });
    return;
  }

  if (message.type === 'stop') {
    if (!current || current.stopRequested) return;
    current.stopRequested = true;
    broadcastState();
    if (current.abortController) {
      try {
        current.abortController.abort();
      } catch (error) {
        console.error('[Qumo] Could not abort the API request.', error);
      }
    }
    if (engine) {
      try {
        engine.interruptGenerate();
      } catch (error) {
        console.error('[Qumo] Could not interrupt generation.', error);
      }
    }
    return;
  }

  if (message.type === 'clear') {
    const pageKey = typeof message.pageKey === 'string' ? message.pageKey : 'page';
    if (current && current.pageKey === pageKey) return;
    threads = clearThread(threads, pageKey);
    persistThreads();
    broadcastThread(pageKey);
    return;
  }

  if (message.type === 'set-model') {
    if (!MODELS.some((model) => model.id === message.modelId)) return;
    const next = message.modelId;
    if (current) {
      safePost(port, { type: 'state', ...publicState() });
      return;
    }
    if (next === selectedModelId && model.status !== 'error') {
      broadcastState();
      return;
    }
    selectedModelId = next;
    modelSource = resolveModelSource(
      preferredModelSource,
      bundledModels.has(selectedModelId),
    );
    persistSettings();
    if (isRemoteMode()) {
      broadcastState();
      return;
    }
    reloadModel();
    return;
  }

  if (message.type === 'set-model-source') {
    const requested =
      message.source === MODEL_SOURCES.BUNDLED
        ? MODEL_SOURCES.BUNDLED
        : MODEL_SOURCES.REMOTE;
    const next = resolveModelSource(
      requested,
      bundledModels.has(selectedModelId),
    );
    if (current) {
      safePost(port, { type: 'state', ...publicState() });
      return;
    }
    preferredModelSource = requested;
    if (isRemoteMode()) {
      modelSource = next;
      persistSettings();
      broadcastState();
      return;
    }
    persistSettings();
    if (next === modelSource && model.status !== 'error') {
      broadcastState();
      return;
    }
    modelSource = next;
    reloadModel();
    return;
  }

  if (message.type === 'set-api-config') {
    return handleSetApiConfig(port, message);
  }

  if (message.type === 'test-api') {
    // Run outside the message queue so a slow connection test cannot block a
    // question or a settings change; the active config is already applied.
    const id = Number.isFinite(message.id) ? message.id : 0;
    void handleTestApi(port, id);
    return;
  }

  if (message.type === 'retry') {
    if (isRemoteMode()) {
      broadcastState();
      return;
    }
    if (model.status === 'loading') return;
    reloadModel();
  }
}

function handleConnect(port) {
  if (port.name !== PORT_NAME) return;
  ports.add(port);
  port.onMessage.addListener((message) => {
    // Serialize messages so a run cannot overtake config hydration or async key lookup.
    messageQueue = messageQueue
      .then(() => settingsReady)
      .then(() => handleMessage(port, message))
      .catch((error) => {
        console.error('[Qumo] Engine message failed.', error);
      });
  });
  port.onDisconnect.addListener(() => {
    ports.delete(port);
  });
}

async function loadBundleManifest(modelId) {
  try {
    const response = await fetch(chrome.runtime.getURL(modelBundleManifestPath(modelId)), {
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const manifest = normalizeBundleManifest(await response.json(), modelId);
    if (!manifest) {
      console.warn(`[Qumo] Ignoring an invalid bundled manifest for ${modelId}.`);
      return null;
    }
    return manifest;
  } catch {
    // A model without bundled files falls back to download-once mode.
    return null;
  }
}

async function prepareBundledModel(seq, modelId) {
  const manifest = bundleManifests.get(modelId);
  if (!manifest) {
    throw new Error('The bundled model files are missing from this build.');
  }

  const cachesByScope = new Map();
  const getCacheInfo = async (scope) => {
    if (!cachesByScope.has(scope)) {
      const cache = await caches.open(scope);
      const keys = new Set((await cache.keys()).map((request) => request.url));
      cachesByScope.set(scope, { cache, keys });
    }
    return cachesByScope.get(scope);
  };

  let doneBytes = 0;
  const report = (detail) => {
    if (seq !== loadSeq) return;
    const value = Math.min(
      99,
      Math.round((doneBytes / manifest.totalBytes) * 100),
    );
    model.progress = { value, detail, phase: 'bundling' };
    broadcastState();
  };

  report(`Preparing bundled model… 0/${manifest.files.length} files`);
  for (let index = 0; index < manifest.files.length; index += 1) {
    if (seq !== loadSeq) return false;
    const file = manifest.files[index];
    const { cache, keys } = await getCacheInfo(file.cache);

    if (keys.has(file.url)) {
      // Verify an existing cache entry instead of trusting its key; replace a
      // truncated or stale entry so WebLLM never loads a corrupt shard.
      const existing = await cache.match(file.url);
      const existingBytes = existing ? (await existing.blob()).size : -1;
      if (existingBytes !== file.bytes) {
        await cache.delete(file.url);
        keys.delete(file.url);
      }
    }

    if (!keys.has(file.url)) {
      const localUrl = chrome.runtime.getURL(`models/${modelId}/${file.path}`);
      let response;
      try {
        response = await fetch(localUrl, { cache: 'no-store' });
      } catch (error) {
        throw new Error(
          `Could not read bundled model file ${file.path}: ${normalizeError(error)}`,
        );
      }
      if (!response.ok) {
        throw new Error(
          `Bundled model file ${file.path} is missing (HTTP ${response.status}).`,
        );
      }
      if (seq !== loadSeq) return false;

      try {
        await cache.put(file.url, response);
      } catch (error) {
        throw new Error(
          `Could not copy bundled model file ${file.path}: ${normalizeError(error)}`,
        );
      }
      keys.add(file.url);

      const stored = await cache.match(file.url);
      const storedBytes = stored ? (await stored.blob()).size : -1;
      if (storedBytes !== file.bytes) {
        await cache.delete(file.url);
        keys.delete(file.url);
        throw new Error(
          `Bundled model file ${file.path} copied ${storedBytes} of ${file.bytes} bytes.`,
        );
      }
    }

    doneBytes += file.bytes;
    report(
      `Preparing bundled model… ${index + 1}/${manifest.files.length} files`,
    );
  }

  if (seq !== loadSeq) return false;
  console.info(
    `[Qumo] Bundled model ready in the browser cache (${manifest.files.length} files).`,
  );
  return true;
}

function terminateLocalEngine() {
  loadSeq += 1;
  if (worker) {
    try {
      worker.terminate();
    } catch {
      // A fresh worker replaces it on the next local load.
    }
  }
  worker = null;
  engine = null;
}

function applyApiConfig(next) {
  const previous = apiConfig;
  const wasRemote = isRemoteProvider(previous.provider);
  const nowRemote = isRemoteProvider(next.provider);
  const sameRemote =
    wasRemote &&
    nowRemote &&
    previous.provider === next.provider &&
    previous.baseUrl === next.baseUrl &&
    previous.model === next.model &&
    previous.apiKey === next.apiKey &&
    previous.accountId === next.accountId &&
    previous.rememberKey === next.rememberKey;
  if (sameRemote || (!wasRemote && !nowRemote)) {
    apiConfig = next;
    persistSettings();
    broadcastState();
    return;
  }

  apiConfig = next;
  persistSettings();
  outcome = null;
  if (nowRemote) {
    terminateLocalEngine();
    current = null;
    model = readyModelState();
    console.info(`[Qumo] Using the ${next.provider} API model ${next.model}.`);
    broadcastState();
    return;
  }
  console.info('[Qumo] Switching back to the on-device model.');
  reloadModel();
}

async function requestApiSecret(message) {
  try {
    const response = await chrome.runtime.sendMessage(message);
    if (response && typeof response === 'object') return response;
    return { ok: false, error: 'No response from the API key store.' };
  } catch (error) {
    console.warn('[Qumo] API key store unavailable.', error);
    return { ok: false, error: 'Could not reach the API key store.' };
  }
}

async function loadApiConfig(storedRaw) {
  const storedConfig = resolveStoredApiConfig(storedRaw);
  if (!isRemoteProvider(storedConfig.provider)) {
    // The popup clears the key after switching to On-device. Do not clear it
    // here: startup hydration can race a newly saved key before set-api-config.
    return storedConfig;
  }

  // Migrate v0.10.x plaintext localStorage keys out to the background store.
  const legacyKey =
    storedRaw && typeof storedRaw.apiKey === 'string'
      ? storedRaw.apiKey.trim()
      : '';
  if (legacyKey) {
    const migrated = await requestApiSecret({
      type: 'api-secret-save',
      secret: {
        provider: storedConfig.provider,
        baseUrl: storedConfig.baseUrl,
        apiKey: legacyKey,
        remember: false,
      },
    });
    if (!migrated.ok) {
      console.warn('[Qumo] Could not migrate the legacy API key; it was removed from localStorage.');
    }
  }

  const loaded = await requestApiSecret({ type: 'api-secret-load' });
  const secret = loaded.ok ? loaded.secret : null;
  if (
    secret &&
    secret.provider === storedConfig.provider &&
    secret.baseUrl === storedConfig.baseUrl
  ) {
    return {
      ...storedConfig,
      apiKey: secret.apiKey,
      rememberKey: secret.remember === true,
    };
  }
  return { ...storedConfig, apiKey: '', rememberKey: false };
}

// The popup writes/clears the key through the background store first, then
// sends only the non-secret settings here. This handler loads the matching key
// into memory and never writes it to localStorage.
async function handleSetApiConfig(port, message) {
  if (current) {
    safePost(port, { type: 'state', ...publicState() });
    return;
  }
  const input =
    message.config && typeof message.config === 'object' ? message.config : {};
  const validated = validateApiConfig(
    { ...input, apiKey: '' },
    { requireKey: false },
  );
  if (!validated.ok) {
    console.warn('[Qumo] Ignoring an invalid API configuration:', validated.error);
    safePost(port, { type: 'state', ...publicState() });
    return;
  }
  const next = validated.config;
  if (!isRemoteProvider(next.provider)) {
    applyApiConfig(next);
    return;
  }

  let apiKey = '';
  let rememberKey = false;
  if (getApiProvider(next.provider).id !== 'ollama') {
    const loaded = await requestApiSecret({ type: 'api-secret-load' });
    const secret = loaded.ok ? loaded.secret : null;
    if (
      secret &&
      secret.provider === next.provider &&
      secret.baseUrl === next.baseUrl
    ) {
      apiKey = secret.apiKey;
      rememberKey = secret.remember === true;
    }
  }
  if (current) {
    safePost(port, { type: 'state', ...publicState() });
    return;
  }
  applyApiConfig({ ...next, apiKey, rememberKey });
}

async function handleTestApi(port, id) {
  if (!isRemoteMode() || !apiConfig.baseUrl || !apiConfig.model) {
    safePost(port, {
      type: 'api-test-result',
      id,
      ok: false,
      error: 'Save the API settings first.',
    });
    return;
  }
  try {
    await testApiConnection({ config: apiConfig });
    safePost(port, { type: 'api-test-result', id, ok: true });
  } catch (error) {
    safePost(port, {
      type: 'api-test-result',
      id,
      ok: false,
      error: normalizeError(error) || 'Connection test failed.',
    });
  }
}

function reloadModel() {
  loadSeq += 1;
  if (worker) {
    try {
      worker.terminate();
    } catch {
      // A fresh worker replaces it below.
    }
  }
  worker = null;
  engine = null;
  current = null;
  outcome = null;
  void loadModel();
}

// WebLLM can resolve reload() with an empty engine when a WebGPU device loss
// aborts the reload (the abort is swallowed inside WebLLM 0.2.89). Probing
// getMessage() throws ModelNotLoadedError in that state so the popup never
// shows a ready model that cannot answer.
async function verifyLocalModelReady(nextEngine, modelId) {
  try {
    await nextEngine.getMessage(modelId);
  } catch (error) {
    if (isModelNotLoadedError(error)) {
      throw new Error(
        'The on-device model did not finish loading. Press Retry to reload it.',
      );
    }
    throw error;
  }
}

// WebLLM unloads its pipelines when the WebGPU device is lost (common on
// Windows with an integrated GPU or limited VRAM), and a lost GPU runtime can
// also dispose TVM objects mid-request ("Object has already been disposed").
// The worker and offscreen state can still look ready. Reload a fresh worker,
// keeping the active run so its request can be retried once instead of showing
// the raw WebLLM error.
async function recoverLocalModel(run) {
  if (isRemoteMode() || run.stopRequested) return false;
  console.warn(
    '[Qumo] The local model was unloaded; reloading it before retrying the request.',
  );
  loadSeq += 1;
  if (worker) {
    try {
      worker.terminate();
    } catch {
      // A fresh worker replaces it below.
    }
  }
  worker = null;
  engine = null;
  await loadModel({
    detail: 'Reloading the model after the browser unloaded it…',
  });
  return (
    !isRemoteMode() &&
    current === run &&
    !run.stopRequested &&
    model.status === 'ready' &&
    Boolean(engine)
  );
}

async function loadModel({ detail = '' } = {}) {
  if (isRemoteMode()) {
    terminateLocalEngine();
    model = readyModelState();
    broadcastState();
    return;
  }
  if (!navigator.gpu) {
    model = createModelState('error');
    model.error =
      `WebGPU is not available in ${currentBrowser().name}. Enable hardware acceleration and WebGPU, or switch Run on to API.`;
    broadcastState();
    return;
  }

  loadSeq += 1;
  const seq = loadSeq;
  const modelDef = getModel(selectedModelId);
  modelSource = resolveModelSource(
    preferredModelSource,
    bundledModels.has(selectedModelId),
  );
  model = createModelState('loading');
  if (detail) model.progress.detail = detail;
  broadcastState();

  try {
    if (modelSource === MODEL_SOURCES.BUNDLED) {
      const isCurrent = await prepareBundledModel(seq, selectedModelId);
      if (!isCurrent || seq !== loadSeq) return;
    }

    const started = performance.now();
    // A device loss while loading can surface as "Object has already been
    // disposed", a device-lost error, or model-not-loaded. Retry once in a
    // fresh worker before showing an error.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (seq !== loadSeq) return;
      const nextWorker = new Worker(chrome.runtime.getURL('worker.js'));
      worker = nextWorker;
      nextWorker.addEventListener('error', (event) => {
        if (worker !== nextWorker || seq !== loadSeq) return;
        console.error('[Qumo] Model worker error.', event);
        const detail = `The model worker stopped: ${event.message || 'unknown worker error'}. Press Retry to reload the model.`;
        if (current) appendAssistantMessage(current, { content: detail, isError: true });
        if (model.status === 'error') return;
        try {
          nextWorker.terminate();
        } catch {
          // The worker already stopped.
        }
        worker = null;
        engine = null;
        model = createModelState('error');
        model.error = detail;
        broadcastState();
      });

      const nextEngine = new WebWorkerMLCEngine(nextWorker, {
        initProgressCallback: (report) => {
          if (
            worker !== nextWorker ||
            seq !== loadSeq ||
            model.status !== 'loading'
          ) {
            return;
          }
          const fraction = Number.isFinite(report.progress) ? report.progress : 0;
          const value = Math.max(0, Math.min(100, Math.round(fraction * 100)));
          const text = report.text || 'Preparing model…';
          const loading = /loading/i.test(text) && !/fetch/i.test(text);
          model.progress = {
            value,
            detail: text,
            phase: loading ? 'loading' : 'downloading',
          };
          broadcastState();
        },
      });
      engine = nextEngine;

      try {
        await nextEngine.reload(modelDef.id);
        if (seq !== loadSeq || model.status === 'error') return;
        await verifyLocalModelReady(nextEngine, modelDef.id);
        if (seq !== loadSeq || model.status === 'error') return;
        const loadedInSeconds = (performance.now() - started) / 1000;
        model = {
          status: 'ready',
          error: '',
          loadedInSeconds,
          progress: { value: 100, detail: '', phase: 'ready' },
        };
        console.info(
          `[Qumo] ${modelDef.id} loaded in ${loadedInSeconds.toFixed(2)} s.`,
        );
        broadcastState();
        return;
      } catch (error) {
        if (seq !== loadSeq || model.status === 'error') return;
        const canRetry =
          attempt === 0 && isRecoverableLocalModelError(error);
        if (worker === nextWorker) {
          try {
            nextWorker.terminate();
          } catch {
            // The worker already stopped.
          }
          worker = null;
          engine = null;
        }
        if (!canRetry) throw error;
        console.warn(
          '[Qumo] The GPU runtime was reset while loading the model; retrying with a fresh worker.',
        );
        model.progress = {
          value: 0,
          detail: 'The GPU reset while loading the model. Retrying…',
          phase: 'preparing',
        };
        broadcastState();
      }
    }
  } catch (error) {
    if (seq !== loadSeq || model.status === 'error') return;
    const detail =
      friendlyLocalModelError(error, currentBrowser().name) ||
      normalizeError(error) ||
      'Model load failed.';
    console.error('[Qumo] Model load failed.', error);
    if (worker) {
      try {
        worker.terminate();
      } catch {
        // The failed worker is discarded either way.
      }
    }
    worker = null;
    engine = null;
    model = createModelState('error');
    model.error = detail;
    broadcastState();
  }
}

async function init() {
  loadThreads();
  for (const model of MODELS) {
    const manifest = await loadBundleManifest(model.id);
    if (manifest) {
      bundleManifests.set(model.id, manifest);
      bundledModels.add(model.id);
    }
  }

  const stored = loadSettings();
  selectedModelId = resolveModelId(stored[MODEL_ID_KEY]);
  preferredModelSource =
    stored[MODEL_SOURCE_KEY] === MODEL_SOURCES.REMOTE
      ? MODEL_SOURCES.REMOTE
      : MODEL_SOURCES.BUNDLED;
  modelSource = resolveModelSource(
    preferredModelSource,
    bundledModels.has(selectedModelId),
  );
  const storedApiRaw = migrateApiConfigDefaults(
    stored[API_CONFIG_KEY],
    stored[API_DEFAULTS_VERSION_KEY],
  );
  if (storedApiRaw !== stored[API_CONFIG_KEY]) {
    console.info(`[Qumo] Updated the saved Cloudflare model to ${storedApiRaw.model}.`);
  }
  apiConfig = await loadApiConfig(storedApiRaw);
  persistSettings();
  resolveSettingsReady();
  if (isRemoteMode()) {
    model = readyModelState();
    broadcastState();
    return;
  }
  await loadModel();
}

chrome.runtime.onConnect.addListener(handleConnect);
void init().catch((error) => {
  console.error('[Qumo] Engine initialization failed.', error);
  resolveSettingsReady();
});

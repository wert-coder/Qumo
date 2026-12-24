// Optional OpenAI-compatible API providers. On-device WebGPU remains the
// default; a remote provider is only used after the user configures it and
// grants the extension host access to its endpoint. No remote code is loaded.

export const CLOUDFLARE_DEFAULT_MODEL = '@cf/zai-org/glm-4.7-flash';
const CLOUDFLARE_LEGACY_DEFAULT_MODELS = new Set([
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
]);
export const API_DEFAULTS_VERSION_KEY = 'apiDefaultsVersion';
export const API_DEFAULTS_VERSION = 2;

const PROVIDER_DEFINITIONS = [
  {
    id: 'local',
    label: 'On-device',
    baseUrl: '',
    defaultModel: '',
    needsKey: false,
    local: true,
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    needsKey: true,
    maxTokensField: 'max_completion_tokens',
    streamOptions: true,
  },
  {
    id: 'cloudflare',
    label: 'Cloudflare Workers AI',
    shortLabel: 'Cloudflare AI',
    baseUrl: '',
    defaultModel: CLOUDFLARE_DEFAULT_MODEL,
    needsKey: true,
    needsAccountId: true,
    maxTokensField: 'max_tokens',
    streamOptions: false,
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4o-mini',
    needsKey: true,
    maxTokensField: 'max_tokens',
    streamOptions: true,
  },
  {
    id: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    needsKey: true,
    maxTokensField: 'max_tokens',
    streamOptions: false,
  },
  {
    id: 'ollama',
    label: 'Ollama (local)',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen3:4b',
    needsKey: false,
    maxTokensField: 'max_tokens',
    streamOptions: false,
  },
  {
    id: 'custom',
    label: 'Custom API',
    baseUrl: '',
    defaultModel: '',
    needsKey: false,
    maxTokensField: 'max_tokens',
    streamOptions: false,
  },
];

export const API_PROVIDERS = Object.freeze(
  PROVIDER_DEFINITIONS.map((provider) => Object.freeze(provider)),
);

const PROVIDER_MAP = new Map(
  API_PROVIDERS.map((provider) => [provider.id, provider]),
);

export const LOCAL_PROVIDER_ID = 'local';
export const API_CONFIG_KEY = 'apiConfig';
export const MAX_API_KEY_CHARS = 1000;
export const MAX_API_MODEL_CHARS = 160;
export const MAX_API_URL_CHARS = 500;
const CLOUDFLARE_ACCOUNT_ID_PATTERN = /^[0-9a-f]{32}$/;

function emptyLocalConfig() {
  return {
    provider: LOCAL_PROVIDER_ID,
    baseUrl: '',
    model: '',
    apiKey: '',
    accountId: '',
    rememberKey: false,
  };
}

export function normalizeCloudflareAccountId(raw) {
  if (typeof raw !== 'string') return '';
  const value = raw.trim().toLowerCase();
  return CLOUDFLARE_ACCOUNT_ID_PATTERN.test(value) ? value : '';
}

export function cloudflareBaseUrl(accountId) {
  const normalized = normalizeCloudflareAccountId(accountId);
  return normalized
    ? `https://api.cloudflare.com/client/v4/accounts/${normalized}/ai/v1`
    : '';
}

export function getApiProvider(providerId) {
  return PROVIDER_MAP.get(providerId) || PROVIDER_MAP.get(LOCAL_PROVIDER_ID);
}

export function isRemoteProvider(providerId) {
  const provider = PROVIDER_MAP.get(providerId);
  return Boolean(provider && !provider.local);
}

export function isLoopbackHostname(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

/**
 * Normalize an API base URL and reject anything that would send page text or
 * keys insecurely: only https, or http on loopback for a local server.
 */
export function normalizeBaseUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_API_URL_CHARS) return '';
  let url;
  try {
    url = new URL(trimmed);
  } catch {
    return '';
  }
  if (url.username || url.password) return '';
  if (url.search || url.hash) return '';
  if (url.protocol !== 'https:') {
    if (url.protocol !== 'http:' || !isLoopbackHostname(url.hostname)) return '';
  }
  if (!url.hostname) return '';
  const pathname = url.pathname.replace(/\/+$/, '');
  return `${url.origin}${pathname}`;
}

export function apiHostLabel(baseUrl) {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) return '';
  return new URL(normalized).host;
}

export function hostPermissionPattern(baseUrl) {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) return '';
  const url = new URL(normalized);
  return `${url.protocol}//${url.hostname}/*`;
}

export function chatCompletionsUrl(baseUrl) {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) return '';
  if (/\/chat\/completions$/i.test(normalized)) return normalized;
  return `${normalized}/chat/completions`;
}

function hasControlChars(value) {
  return /[\u0000-\u001f\u007f]/.test(value);
}

function requestedBaseUrl(provider, input) {
  if (provider.id === 'custom') return normalizeBaseUrl(input.baseUrl);
  if (provider.id === 'cloudflare') return cloudflareBaseUrl(input.accountId);
  return provider.baseUrl;
}

/**
 * Validate a provider config. Returns `{ ok: true, config }` with a normalized
 * base URL/trimmed fields, or `{ ok: false, error }` with a short message.
 * Pass `{ requireKey: false }` for non-secret settings, which may outlive a
 * memory-only key after the browser restarts.
 */
export function validateApiConfig(raw, { requireKey = true } = {}) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const providerId =
    typeof input.provider === 'string' && input.provider
      ? input.provider
      : LOCAL_PROVIDER_ID;
  const provider = PROVIDER_MAP.get(providerId);
  if (!provider) return { ok: false, error: 'Unknown API provider.' };
  if (provider.local) return { ok: true, config: emptyLocalConfig() };

  const accountId =
    provider.id === 'cloudflare'
      ? normalizeCloudflareAccountId(input.accountId)
      : '';
  if (provider.id === 'cloudflare' && !accountId) {
    return {
      ok: false,
      error: 'Enter a valid Cloudflare Account ID (32 hex characters).',
    };
  }
  const baseUrl = requestedBaseUrl(provider, { ...input, accountId });
  if (!baseUrl) {
    return {
      ok: false,
      error:
        provider.id === 'cloudflare'
          ? 'Enter a valid Cloudflare Account ID (32 hex characters).'
          : 'Enter a valid API URL (https, or http on localhost).',
    };
  }

  const rawModel = typeof input.model === 'string' ? input.model.trim() : '';
  if (!rawModel) return { ok: false, error: 'Enter a model name.' };
  if (rawModel.length > MAX_API_MODEL_CHARS) {
    return { ok: false, error: 'Model name is too long.' };
  }
  if (hasControlChars(rawModel)) {
    return { ok: false, error: 'Model name contains invalid characters.' };
  }

  let apiKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
  if (apiKey.length > MAX_API_KEY_CHARS) {
    return {
      ok: false,
      error: provider.id === 'cloudflare' ? 'API token is too long.' : 'API key is too long.',
    };
  }
  if (hasControlChars(apiKey)) {
    return {
      ok: false,
      error:
        provider.id === 'cloudflare'
          ? 'API token contains invalid characters.'
          : 'API key contains invalid characters.',
    };
  }
  if (requireKey && provider.needsKey && !apiKey) {
    return {
      ok: false,
      error:
        provider.id === 'cloudflare'
          ? 'Enter a Cloudflare API token.'
          : 'Enter an API key.',
    };
  }
  if (provider.id === 'ollama') apiKey = '';

  return {
    ok: true,
    config: {
      provider: provider.id,
      baseUrl,
      model: rawModel,
      apiKey,
      accountId,
      rememberKey: provider.id === 'ollama' ? false : input.rememberKey === true,
    },
  };
}

/**
 * Keep an already-saved key when the user edits the model name (or re-saves)
 * for the same provider and endpoint without typing the key again.
 */
export function validateApiConfigWithKeyRetention(raw, previous) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const providerId =
    typeof input.provider === 'string' && input.provider
      ? input.provider
      : LOCAL_PROVIDER_ID;
  const provider = PROVIDER_MAP.get(providerId);
  let apiKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
  if (
    !apiKey &&
    provider &&
    !provider.local &&
    previous &&
    isRemoteProvider(previous.provider) &&
    previous.provider === providerId &&
    typeof previous.apiKey === 'string' &&
    previous.apiKey
  ) {
    const incomingBase = requestedBaseUrl(provider, input);
    if (incomingBase && incomingBase === previous.baseUrl) {
      apiKey = previous.apiKey;
    }
  }
  return validateApiConfig({ ...input, provider: providerId, apiKey });
}

/**
 * One-time upgrade for saved settings that still hold a preset's old default.
 * A stored defaults version keeps an intentional re-selection of the legacy
 * model from being rewritten on every restart.
 */
export function migrateApiConfigDefaults(raw, storedVersion) {
  if (
    Number(storedVersion) >= API_DEFAULTS_VERSION ||
    !raw ||
    typeof raw !== 'object'
  ) {
    return raw;
  }
  if (
    raw.provider !== 'cloudflare' ||
    typeof raw.model !== 'string' ||
    !CLOUDFLARE_LEGACY_DEFAULT_MODELS.has(raw.model.trim().toLowerCase())
  ) {
    return raw;
  }
  return { ...raw, model: CLOUDFLARE_DEFAULT_MODEL };
}

export function resolveStoredApiConfig(raw) {
  const result = validateApiConfig(raw, { requireKey: false });
  if (result.ok && isRemoteProvider(result.config.provider)) {
    // Never hand a stored plaintext key back through the non-secret config.
    return { ...apiConfigForStorage(result.config), apiKey: '' };
  }
  return emptyLocalConfig();
}

/** Non-secret config that is safe to persist in extension page localStorage. */
export function apiConfigForStorage(config) {
  if (!config || typeof config !== 'object' || !isRemoteProvider(config.provider)) {
    return {
      provider: LOCAL_PROVIDER_ID,
      baseUrl: '',
      model: '',
      accountId: '',
      rememberKey: false,
    };
  }
  return {
    provider: config.provider,
    baseUrl: typeof config.baseUrl === 'string' ? config.baseUrl : '',
    model: typeof config.model === 'string' ? config.model : '',
    accountId: typeof config.accountId === 'string' ? config.accountId : '',
    rememberKey: config.rememberKey === true,
  };
}

/** Safe view for the popup/background: never includes the API key. */
export function publicApiConfig(config) {
  if (!config || typeof config !== 'object' || !isRemoteProvider(config.provider)) {
    return {
      provider: LOCAL_PROVIDER_ID,
      baseUrl: '',
      model: '',
      hasKey: false,
      accountId: '',
      rememberKey: false,
    };
  }
  return {
    provider: config.provider,
    baseUrl: typeof config.baseUrl === 'string' ? config.baseUrl : '',
    model: typeof config.model === 'string' ? config.model : '',
    hasKey: typeof config.apiKey === 'string' && config.apiKey.length > 0,
    accountId: typeof config.accountId === 'string' ? config.accountId : '',
    rememberKey: config.rememberKey === true,
  };
}

export function buildChatHeaders(config) {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  };
  const key = typeof config?.apiKey === 'string' ? config.apiKey.trim() : '';
  if (key) headers.Authorization = `Bearer ${key}`;
  return headers;
}

// Workers AI reasoning models think by default. Qumo asks for short, grounded
// answers with small max_tokens budgets, so thinking would add latency and can
// consume the budget before any answer text is emitted. These models document
// chat_template_kwargs.enable_thinking; leave unknown custom models untouched.
const CLOUDFLARE_THINKING_MODELS = new Set([
  '@cf/zai-org/glm-4.7-flash',
  '@cf/google/gemma-4-26b-a4b-it',
]);

export function buildChatRequest(config, { messages, maxTokens }) {
  const provider = getApiProvider(config?.provider);
  const body = {
    model: config?.model,
    messages,
    stream: true,
  };
  const limit = Number.isFinite(maxTokens)
    ? Math.max(1, Math.round(maxTokens))
    : 384;
  body[provider.maxTokensField || 'max_tokens'] = limit;
  const modelName = String(config?.model || '');
  if (
    provider.id === 'cloudflare' &&
    CLOUDFLARE_THINKING_MODELS.has(modelName.trim().toLowerCase())
  ) {
    body.chat_template_kwargs = { enable_thinking: false };
  }
  // Reasoning models on OpenAI reject temperature unless it is the default.
  const openAiReasoning =
    provider.id === 'openai' && /^(o\d|gpt-5)/i.test(modelName);
  if (!openAiReasoning) body.temperature = 0;
  if (provider.streamOptions) body.stream_options = { include_usage: true };
  return body;
}

/**
 * Incremental server-sent-events parser. `onData` receives each joined event
 * `data:` payload; call `flush()` once the stream ends.
 */
export function createSseParser(onData) {
  let lineBuffer = '';
  let dataLines = [];

  const dispatch = () => {
    if (dataLines.length === 0) return;
    const data = dataLines.join('\n');
    dataLines = [];
    onData(data);
  };

  const processLine = (rawLine) => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (line === '') {
      dispatch();
      return;
    }
    if (line.startsWith(':')) return;
    if (line.startsWith('data:')) {
      let value = line.slice(5);
      if (value.startsWith(' ')) value = value.slice(1);
      dataLines.push(value);
    }
  };

  return {
    push(chunk) {
      lineBuffer += chunk;
      let newlineIndex = lineBuffer.indexOf('\n');
      while (newlineIndex !== -1) {
        const line = lineBuffer.slice(0, newlineIndex);
        lineBuffer = lineBuffer.slice(newlineIndex + 1);
        processLine(line);
        newlineIndex = lineBuffer.indexOf('\n');
      }
    },
    flush() {
      if (lineBuffer.length > 0) {
        processLine(lineBuffer);
        lineBuffer = '';
      }
      dispatch();
    },
  };
}

function scalarToText(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return String(value);
  return '';
}

function contentToText(content) {
  if (Array.isArray(content)) {
    let text = '';
    for (const part of content) {
      if (part && typeof part === 'object') text += scalarToText(part.text);
      else text += scalarToText(part);
    }
    return text;
  }
  // Some Workers AI OpenAI-compatible streams send number/boolean tokens as
  // JSON scalars (for example {"content":6}); keep their text instead of
  // dropping digits from the answer.
  return scalarToText(content);
}

/**
 * Read an OpenAI-compatible streaming delta, a non-streaming completion, or an
 * error payload.
 */
export function readCompletionChunk(payload) {
  if (!payload || typeof payload !== 'object') {
    return { content: '', usage: null, error: '' };
  }
  if (payload.error) {
    const error =
      typeof payload.error === 'string'
        ? payload.error
        : typeof payload.error.message === 'string'
          ? payload.error.message
          : JSON.stringify(payload.error);
    return { content: '', usage: null, error: String(error) };
  }
  const choice = Array.isArray(payload.choices) ? payload.choices[0] : null;
  let content = '';
  if (choice) {
    if (choice.delta && choice.delta.content !== undefined) {
      content = contentToText(choice.delta.content);
    } else if (choice.message && choice.message.content !== undefined) {
      content = contentToText(choice.message.content);
    } else if (choice.text !== undefined) {
      content = scalarToText(choice.text);
    }
  }
  let usage = null;
  if (payload.usage && typeof payload.usage === 'object') {
    const prompt = Number(payload.usage.prompt_tokens);
    const completion = Number(payload.usage.completion_tokens);
    if (Number.isFinite(prompt) || Number.isFinite(completion)) {
      usage = {
        prompt_tokens: Number.isFinite(prompt) ? prompt : 0,
        completion_tokens: Number.isFinite(completion) ? completion : 0,
      };
    }
  }
  return { content, usage, error: '' };
}

function extractApiErrorMessage(bodyText) {
  const text = String(bodyText || '').trim();
  if (!text) return '';
  try {
    const parsed = JSON.parse(text);
    const error = parsed?.error;
    if (typeof error === 'string') return error;
    if (error && typeof error.message === 'string') return error.message;
    const errors = Array.isArray(parsed?.errors) ? parsed.errors : [];
    if (errors.length > 0) {
      if (typeof errors[0] === 'string') return errors[0];
      if (errors[0] && typeof errors[0].message === 'string') {
        return errors[0].message;
      }
    }
    if (typeof parsed?.message === 'string') return parsed.message;
  } catch {
    // Plain-text error bodies are shown as-is.
  }
  return text;
}

export function describeApiError(status, bodyText) {
  const detail = extractApiErrorMessage(bodyText).replace(/\s+/g, ' ').slice(0, 300);
  let hint = '';
  if (status === 401 || status === 403) {
    hint = ' Check the API key in Qumo settings.';
  } else if (status === 404) {
    hint = ' Check the model name and API URL.';
  } else if (status === 429) {
    hint = ' Rate limit reached; try again shortly.';
  }
  const head = detail ? `API error ${status}: ${detail}` : `API error ${status}.`;
  return `${head}${hint}`;
}

/**
 * Send a streaming chat-completions request and return `{ text, usage }`.
 * Falls back to a plain JSON response when the endpoint ignores `stream`.
 */
export async function streamChatCompletion({
  config,
  messages,
  maxTokens,
  signal,
  onDelta,
  fetchImpl = fetch,
} = {}) {
  const url = chatCompletionsUrl(config?.baseUrl);
  if (!url) {
    throw new Error('API URL is invalid. Open settings and check the endpoint.');
  }
  const host = apiHostLabel(config.baseUrl) || 'the API';
  const body = buildChatRequest(config, { messages, maxTokens });

  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: buildChatHeaders(config),
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new Error(
      `Could not reach ${host}. Check the API URL, network, and host permission.`,
    );
  }

  if (!response.ok) {
    let text = '';
    try {
      text = await response.text();
    } catch {
      // Keep the status-only error message.
    }
    throw new Error(describeApiError(response.status, text));
  }

  const contentType = String(
    response.headers?.get?.('content-type') || '',
  ).toLowerCase();
  const canStream = Boolean(response.body?.getReader);
  if (contentType.includes('application/json') || !canStream) {
    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new Error('The API returned an unreadable response.');
    }
    const chunk = readCompletionChunk(payload);
    if (chunk.error) throw new Error(`API error: ${chunk.error}`);
    if (chunk.content && onDelta) onDelta(chunk.content);
    return { text: chunk.content || '', usage: chunk.usage };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let usage = null;
  let streamError = '';
  let finished = false;

  const parser = createSseParser((data) => {
    if (finished) return;
    if (data.trim() === '[DONE]') {
      finished = true;
      return;
    }
    let payload;
    try {
      payload = JSON.parse(data);
    } catch {
      return;
    }
    const chunk = readCompletionChunk(payload);
    if (chunk.error) {
      streamError = chunk.error;
      finished = true;
      return;
    }
    if (chunk.usage) usage = chunk.usage;
    if (chunk.content) {
      text += chunk.content;
      if (onDelta) onDelta(text);
    }
  });

  try {
    while (!finished) {
      const { done, value } = await reader.read();
      if (done) break;
      parser.push(decoder.decode(value, { stream: true }));
    }
    if (!finished) {
      parser.push(decoder.decode());
      parser.flush();
    }
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new Error(`The API stream stopped: ${error?.message || error}`);
  } finally {
    try {
      await reader.cancel();
    } catch {
      // The stream may already be closed.
    }
  }

  if (streamError) throw new Error(`API error: ${streamError}`);
  return { text, usage };
}

export const API_TEST_MAX_TOKENS = 16;

/**
 * Send a tiny real request through the same streaming path used by Ask/MCQ/Auto
 * so the user learns whether the endpoint, token, and model actually work.
 */
export async function testApiConnection({
  config,
  signal,
  fetchImpl = fetch,
  timeoutMs = 20000,
} = {}) {
  const provider = getApiProvider(config?.provider);
  if (!isRemoteProvider(provider.id)) {
    throw new Error('Choose an API provider first.');
  }
  if (typeof config?.baseUrl !== 'string' || !config.baseUrl) {
    throw new Error('Save the API settings first.');
  }
  if (typeof config?.model !== 'string' || !config.model.trim()) {
    throw new Error('Enter a model name first.');
  }
  const key = typeof config.apiKey === 'string' ? config.apiKey.trim() : '';
  if (provider.needsKey && !key) {
    throw new Error('Enter an API key first.');
  }

  const controller = new AbortController();
  let timedOut = false;
  const timeout =
    Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 20000;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeout);
  const relayAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', relayAbort, { once: true });
  }
  try {
    await streamChatCompletion({
      config,
      messages: [{ role: 'user', content: 'Reply with OK.' }],
      maxTokens: API_TEST_MAX_TOKENS,
      signal: controller.signal,
      fetchImpl,
    });
    return { ok: true, provider: provider.id, model: config.model };
  } catch (error) {
    if (timedOut) {
      throw new Error(
        'Connection test timed out. Check the endpoint, network, and host permission.',
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener?.('abort', relayAbort);
  }
}

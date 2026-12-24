import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  API_DEFAULTS_VERSION,
  API_DEFAULTS_VERSION_KEY,
  API_PROVIDERS,
  API_TEST_MAX_TOKENS,
  CLOUDFLARE_DEFAULT_MODEL,
  apiConfigForStorage,
  apiHostLabel,
  buildChatHeaders,
  buildChatRequest,
  chatCompletionsUrl,
  cloudflareBaseUrl,
  createSseParser,
  describeApiError,
  getApiProvider,
  hostPermissionPattern,
  isRemoteProvider,
  migrateApiConfigDefaults,
  normalizeBaseUrl,
  normalizeCloudflareAccountId,
  publicApiConfig,
  readCompletionChunk,
  resolveStoredApiConfig,
  streamChatCompletion,
  testApiConnection,
  validateApiConfig,
  validateApiConfigWithKeyRetention,
} from '../src/api.js';

const CLOUDFLARE_ACCOUNT = '0123456789abcdef0123456789abcdef';
const CLOUDFLARE_BASE = `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT}/ai/v1`;

function startServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        server,
        port,
        baseUrl: `http://127.0.0.1:${port}/v1`,
      });
    });
  });
}

function closeServer(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

async function readRequestBody(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
  return body;
}

test('API providers list keeps On-device first and presets are distinct', () => {
  assert.deepEqual(
    API_PROVIDERS.map((provider) => provider.id),
    ['local', 'openai', 'cloudflare', 'openrouter', 'groq', 'ollama', 'custom'],
  );
  assert.equal(getApiProvider('openai').baseUrl, 'https://api.openai.com/v1');
  assert.equal(getApiProvider('ollama').baseUrl, 'http://localhost:11434/v1');
  const cloudflare = getApiProvider('cloudflare');
  assert.equal(cloudflare.label, 'Cloudflare Workers AI');
  assert.equal(cloudflare.needsAccountId, true);
  assert.equal(cloudflare.needsKey, true);
  assert.equal(cloudflare.defaultModel, CLOUDFLARE_DEFAULT_MODEL);
  assert.equal(cloudflare.defaultModel, '@cf/zai-org/glm-4.7-flash');
  assert.equal(getApiProvider('unknown').id, 'local');
  assert.equal(isRemoteProvider('local'), false);
  assert.equal(isRemoteProvider('openai'), true);
  assert.equal(isRemoteProvider('unknown'), false);
});

test('Cloudflare account ids derive the Workers AI OpenAI-compatible endpoint', () => {
  assert.equal(normalizeCloudflareAccountId(CLOUDFLARE_ACCOUNT), CLOUDFLARE_ACCOUNT);
  assert.equal(
    normalizeCloudflareAccountId(`  ${CLOUDFLARE_ACCOUNT.toUpperCase()}  `),
    CLOUDFLARE_ACCOUNT,
  );
  assert.equal(cloudflareBaseUrl(CLOUDFLARE_ACCOUNT), CLOUDFLARE_BASE);
  assert.equal(normalizeCloudflareAccountId('short'), '');
  assert.equal(normalizeCloudflareAccountId('g'.repeat(32)), '');
  assert.equal(normalizeCloudflareAccountId(null), '');
  assert.equal(cloudflareBaseUrl('short'), '');
});

test('normalizeBaseUrl allows https or loopback http and strips trailing slashes', () => {
  assert.equal(normalizeBaseUrl('https://api.example.com/v1/'), 'https://api.example.com/v1');
  assert.equal(normalizeBaseUrl('  http://localhost:11434/v1/  '), 'http://localhost:11434/v1');
  assert.equal(normalizeBaseUrl('http://127.0.0.1:8080/v1'), 'http://127.0.0.1:8080/v1');
  assert.equal(
    normalizeBaseUrl('https://example.com/v1/chat/completions'),
    'https://example.com/v1/chat/completions',
  );
  assert.equal(normalizeBaseUrl('http://example.com/v1'), '');
  assert.equal(normalizeBaseUrl('ftp://example.com/v1'), '');
  assert.equal(normalizeBaseUrl('https://user:pass@example.com/v1'), '');
  assert.equal(normalizeBaseUrl('https://example.com/v1?x=1'), '');
  assert.equal(normalizeBaseUrl('https://example.com/v1#x'), '');
  assert.equal(normalizeBaseUrl('not a url'), '');
  assert.equal(normalizeBaseUrl(''), '');
  assert.equal(normalizeBaseUrl(null), '');
});

test('validateApiConfig normalizes presets and requires keys where needed', () => {
  const local = validateApiConfig({
    provider: 'local',
    baseUrl: 'https://ignored.example',
    model: 'ignored',
    apiKey: 'ignored',
  });
  assert.deepEqual(local, {
    ok: true,
    config: {
      provider: 'local',
      baseUrl: '',
      model: '',
      apiKey: '',
      accountId: '',
      rememberKey: false,
    },
  });

  const openai = validateApiConfig({
    provider: 'openai',
    baseUrl: 'https://evil.example/v1',
    model: '  gpt-4o-mini  ',
    apiKey: '  sk-test  ',
    rememberKey: true,
  });
  assert.deepEqual(openai, {
    ok: true,
    config: {
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      apiKey: 'sk-test',
      accountId: '',
      rememberKey: true,
    },
  });

  const cloudflare = validateApiConfig({
    provider: 'cloudflare',
    accountId: ` ${CLOUDFLARE_ACCOUNT.toUpperCase()} `,
    baseUrl: 'https://evil.example/v1',
    model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    apiKey: 'cf-token',
  });
  assert.deepEqual(cloudflare, {
    ok: true,
    config: {
      provider: 'cloudflare',
      baseUrl: CLOUDFLARE_BASE,
      model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      apiKey: 'cf-token',
      accountId: CLOUDFLARE_ACCOUNT,
      rememberKey: false,
    },
  });
  assert.deepEqual(
    validateApiConfig({
      provider: 'cloudflare',
      accountId: 'not-an-account',
      model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      apiKey: 'cf-token',
    }),
    {
      ok: false,
      error: 'Enter a valid Cloudflare Account ID (32 hex characters).',
    },
  );
  assert.equal(
    validateApiConfig({
      provider: 'cloudflare',
      accountId: CLOUDFLARE_ACCOUNT,
      model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    }).error,
    'Enter a Cloudflare API token.',
  );
  assert.equal(
    validateApiConfig({
      provider: 'cloudflare',
      accountId: CLOUDFLARE_ACCOUNT,
      model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      apiKey: 'x'.repeat(1001),
    }).error,
    'API token is too long.',
  );
  assert.equal(
    validateApiConfig({
      provider: 'cloudflare',
      accountId: CLOUDFLARE_ACCOUNT,
      model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      apiKey: 'bad\u0007token',
    }).error,
    'API token contains invalid characters.',
  );
  assert.deepEqual(
    validateApiConfig(
      {
        provider: 'cloudflare',
        accountId: CLOUDFLARE_ACCOUNT,
        baseUrl: CLOUDFLARE_BASE,
        model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      },
      { requireKey: false },
    ),
    {
      ok: true,
      config: {
        provider: 'cloudflare',
        baseUrl: CLOUDFLARE_BASE,
        model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
        apiKey: '',
        accountId: CLOUDFLARE_ACCOUNT,
        rememberKey: false,
      },
    },
  );

  const ollama = validateApiConfig({
    provider: 'ollama',
    model: 'qwen3:4b',
    apiKey: 'unused',
    rememberKey: true,
  });
  assert.equal(ollama.ok, true);
  assert.equal(ollama.config.baseUrl, 'http://localhost:11434/v1');
  assert.equal(ollama.config.apiKey, '');
  assert.equal(ollama.config.rememberKey, false);

  const custom = validateApiConfig({
    provider: 'custom',
    baseUrl: 'https://llm.example.com/v1/',
    model: 'my-model',
  });
  assert.equal(custom.ok, true);
  assert.equal(custom.config.baseUrl, 'https://llm.example.com/v1');
  assert.equal(custom.config.apiKey, '');
  assert.equal(custom.config.accountId, '');
  assert.equal(custom.config.rememberKey, false);

  assert.deepEqual(validateApiConfig({ provider: 'unknown' }), {
    ok: false,
    error: 'Unknown API provider.',
  });
  assert.deepEqual(validateApiConfig({ provider: 'openai', model: 'gpt-4o-mini' }), {
    ok: false,
    error: 'Enter an API key.',
  });
  assert.deepEqual(
    validateApiConfig({ provider: 'openai', model: ' ', apiKey: 'sk-test' }),
    { ok: false, error: 'Enter a model name.' },
  );
  assert.equal(
    validateApiConfig({
      provider: 'custom',
      baseUrl: 'http://example.com/v1',
      model: 'm',
    }).ok,
    false,
  );
  assert.equal(
    validateApiConfig({
      provider: 'openai',
      model: 'm',
      apiKey: 'bad\nkey',
    }).error,
    'API key contains invalid characters.',
  );
  assert.equal(
    validateApiConfig({
      provider: 'openai',
      model: 'm\u0000',
      apiKey: 'sk-test',
    }).error,
    'Model name contains invalid characters.',
  );
  assert.equal(
    validateApiConfig({
      provider: 'openai',
      model: 'x'.repeat(161),
      apiKey: 'sk-test',
    }).error,
    'Model name is too long.',
  );
  assert.equal(
    validateApiConfig({
      provider: 'openai',
      model: 'm',
      apiKey: 'k'.repeat(1001),
    }).error,
    'API key is too long.',
  );
});

test('host permission patterns and labels target only the endpoint host', () => {
  assert.equal(hostPermissionPattern('https://api.openai.com/v1'), 'https://api.openai.com/*');
  assert.equal(hostPermissionPattern('http://localhost:11434/v1'), 'http://localhost/*');
  assert.equal(hostPermissionPattern('http://127.0.0.1:8080/v1/'), 'http://127.0.0.1/*');
  assert.equal(hostPermissionPattern('https://llm.example.com:8443/v1'), 'https://llm.example.com/*');
  assert.equal(hostPermissionPattern('not a url'), '');
  assert.equal(apiHostLabel('http://localhost:11434/v1'), 'localhost:11434');
  assert.equal(apiHostLabel('https://api.openai.com/v1'), 'api.openai.com');
  assert.equal(apiHostLabel('bad'), '');
  assert.equal(
    chatCompletionsUrl('https://api.openai.com/v1/'),
    'https://api.openai.com/v1/chat/completions',
  );
  assert.equal(
    chatCompletionsUrl('https://example.com/v1/chat/completions'),
    'https://example.com/v1/chat/completions',
  );
  assert.equal(chatCompletionsUrl('bad'), '');
});

test('saved keys are retained only for the same provider and endpoint', () => {
  const previous = validateApiConfig({
    provider: 'openai',
    model: 'gpt-4o-mini',
    apiKey: 'sk-saved',
  }).config;
  const renamed = validateApiConfigWithKeyRetention(
    { provider: 'openai', model: 'gpt-4o' },
    previous,
  );
  assert.equal(renamed.ok, true);
  assert.equal(renamed.config.apiKey, 'sk-saved');
  assert.equal(renamed.config.model, 'gpt-4o');

  const switched = validateApiConfigWithKeyRetention(
    { provider: 'groq', model: 'llama-3.3-70b-versatile' },
    previous,
  );
  assert.deepEqual(switched, { ok: false, error: 'Enter an API key.' });

  const replaced = validateApiConfigWithKeyRetention(
    { provider: 'openai', model: 'gpt-4o-mini', apiKey: 'sk-new' },
    previous,
  );
  assert.equal(replaced.config.apiKey, 'sk-new');

  const customPrevious = validateApiConfig({
    provider: 'custom',
    baseUrl: 'https://llm.example.com/v1',
    model: 'one',
    apiKey: 'secret',
  }).config;
  const customSame = validateApiConfigWithKeyRetention(
    { provider: 'custom', baseUrl: 'https://llm.example.com/v1/', model: 'two' },
    customPrevious,
  );
  assert.equal(customSame.config.apiKey, 'secret');
  const customMoved = validateApiConfigWithKeyRetention(
    { provider: 'custom', baseUrl: 'https://other.example.com/v1', model: 'two' },
    customPrevious,
  );
  assert.equal(customMoved.ok, true);
  assert.equal(customMoved.config.apiKey, '');

  const cloudflarePrevious = validateApiConfig({
    provider: 'cloudflare',
    accountId: CLOUDFLARE_ACCOUNT,
    model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    apiKey: 'cf-saved',
  }).config;
  const cloudflareRenamed = validateApiConfigWithKeyRetention(
    {
      provider: 'cloudflare',
      accountId: CLOUDFLARE_ACCOUNT,
      model: '@cf/meta/llama-3.1-8b-instruct',
    },
    cloudflarePrevious,
  );
  assert.equal(cloudflareRenamed.ok, true);
  assert.equal(cloudflareRenamed.config.apiKey, 'cf-saved');
  assert.equal(cloudflareRenamed.config.model, '@cf/meta/llama-3.1-8b-instruct');
  const cloudflareMoved = validateApiConfigWithKeyRetention(
    {
      provider: 'cloudflare',
      accountId: 'fedcba9876543210fedcba9876543210',
      model: '@cf/meta/llama-3.1-8b-instruct',
    },
    cloudflarePrevious,
  );
  assert.deepEqual(cloudflareMoved, {
    ok: false,
    error: 'Enter a Cloudflare API token.',
  });
});

test('public, storage, and stored config views never expose the API key', () => {
  const config = {
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    apiKey: 'sk-secret',
    accountId: '',
    rememberKey: true,
  };
  const publicView = publicApiConfig(config);
  assert.deepEqual(publicView, {
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    hasKey: true,
    accountId: '',
    rememberKey: true,
  });
  assert.equal('apiKey' in publicView, false);
  assert.deepEqual(apiConfigForStorage(config), {
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    accountId: '',
    rememberKey: true,
  });
  assert.equal('apiKey' in apiConfigForStorage(config), false);
  assert.deepEqual(publicApiConfig({ provider: 'local' }), {
    provider: 'local',
    baseUrl: '',
    model: '',
    hasKey: false,
    accountId: '',
    rememberKey: false,
  });

  const cloudflareView = publicApiConfig({
    provider: 'cloudflare',
    baseUrl: CLOUDFLARE_BASE,
    model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    apiKey: 'cf-token',
    accountId: CLOUDFLARE_ACCOUNT,
    rememberKey: false,
  });
  assert.deepEqual(cloudflareView, {
    provider: 'cloudflare',
    baseUrl: CLOUDFLARE_BASE,
    model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    hasKey: true,
    accountId: CLOUDFLARE_ACCOUNT,
    rememberKey: false,
  });
  assert.equal('apiKey' in cloudflareView, false);

  // Non-secret settings may outlive a memory-only key after a restart.
  assert.deepEqual(resolveStoredApiConfig(config), {
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    apiKey: '',
    accountId: '',
    rememberKey: true,
  });
  assert.deepEqual(
    resolveStoredApiConfig({ provider: 'openai', model: 'x', apiKey: 'sk-old' }),
    {
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'x',
      apiKey: '',
      accountId: '',
      rememberKey: false,
    },
  );
  assert.deepEqual(
    resolveStoredApiConfig({ provider: 'custom', model: 'x' }),
    {
      provider: 'local',
      baseUrl: '',
      model: '',
      apiKey: '',
      accountId: '',
      rememberKey: false,
    },
  );
  assert.deepEqual(resolveStoredApiConfig(null), {
    provider: 'local',
    baseUrl: '',
    model: '',
    apiKey: '',
    accountId: '',
    rememberKey: false,
  });
});

test('saved legacy Cloudflare default migrates once to GLM-4.7 Flash', () => {
  const legacy = {
    provider: 'cloudflare',
    baseUrl: CLOUDFLARE_BASE,
    model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    apiKey: 'cf-saved',
    accountId: CLOUDFLARE_ACCOUNT,
    rememberKey: true,
  };
  assert.equal(API_DEFAULTS_VERSION_KEY, 'apiDefaultsVersion');
  assert.equal(API_DEFAULTS_VERSION, 2);

  const migrated = migrateApiConfigDefaults(legacy, undefined);
  assert.notEqual(migrated, legacy);
  assert.deepEqual(migrated, { ...legacy, model: CLOUDFLARE_DEFAULT_MODEL });
  assert.equal(
    migrateApiConfigDefaults(
      { ...legacy, model: '  @cf/META/llama-3.3-70b-instruct-fp8-fast ' },
      undefined,
    ).model,
    CLOUDFLARE_DEFAULT_MODEL,
  );
  assert.equal(migrateApiConfigDefaults(migrated, API_DEFAULTS_VERSION), migrated);

  const explicitLegacy = {
    ...legacy,
    model: '  @cf/meta/llama-3.3-70b-instruct-fp8-fast  ',
  };
  assert.equal(
    migrateApiConfigDefaults(explicitLegacy, API_DEFAULTS_VERSION),
    explicitLegacy,
  );
  const custom = { ...legacy, model: '@cf/meta/llama-3.1-8b-instruct' };
  assert.equal(migrateApiConfigDefaults(custom, undefined), custom);
  const openai = {
    provider: 'openai',
    model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  };
  assert.equal(migrateApiConfigDefaults(openai, undefined), openai);
  assert.equal(migrateApiConfigDefaults(null, undefined), null);
});

test('chat requests adapt token field, temperature, stream options, and headers', () => {
  const messages = [{ role: 'user', content: 'hi' }];
  const openai = buildChatRequest(
    {
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      apiKey: 'sk-test',
    },
    { messages, maxTokens: 160 },
  );
  assert.deepEqual(openai, {
    model: 'gpt-4o-mini',
    messages,
    stream: true,
    max_completion_tokens: 160,
    temperature: 0,
    stream_options: { include_usage: true },
  });

  const reasoning = buildChatRequest(
    {
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'o3-mini',
    },
    { messages, maxTokens: 96 },
  );
  assert.equal('temperature' in reasoning, false);
  assert.equal(reasoning.max_completion_tokens, 96);

  const groq = buildChatRequest(
    {
      provider: 'groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'llama-3.3-70b-versatile',
    },
    { messages, maxTokens: 24 },
  );
  assert.equal(groq.max_tokens, 24);
  assert.equal('stream_options' in groq, false);
  assert.equal(groq.temperature, 0);

  const ollama = buildChatRequest(
    {
      provider: 'ollama',
      baseUrl: 'http://localhost:11434/v1',
      model: 'qwen3:4b',
    },
    { messages },
  );
  assert.equal(ollama.max_tokens, 384);

  const cloudflare = buildChatRequest(
    {
      provider: 'cloudflare',
      baseUrl: CLOUDFLARE_BASE,
      model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    },
    { messages, maxTokens: 120 },
  );
  assert.equal(cloudflare.model, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
  assert.equal(cloudflare.max_tokens, 120);
  assert.equal('max_completion_tokens' in cloudflare, false);
  assert.equal('stream_options' in cloudflare, false);
  assert.equal(cloudflare.temperature, 0);
  assert.equal('chat_template_kwargs' in cloudflare, false);

  const cloudflareDefault = buildChatRequest(
    {
      provider: 'cloudflare',
      baseUrl: CLOUDFLARE_BASE,
      model: '@cf/zai-org/glm-4.7-flash',
    },
    { messages, maxTokens: 160 },
  );
  assert.equal(cloudflareDefault.model, '@cf/zai-org/glm-4.7-flash');
  assert.equal(cloudflareDefault.max_tokens, 160);
  assert.equal(cloudflareDefault.temperature, 0);
  assert.deepEqual(cloudflareDefault.chat_template_kwargs, {
    enable_thinking: false,
  });

  const cloudflareGemma = buildChatRequest(
    {
      provider: 'cloudflare',
      baseUrl: CLOUDFLARE_BASE,
      model: '@cf/google/gemma-4-26b-a4b-it',
    },
    { messages, maxTokens: 64 },
  );
  assert.deepEqual(cloudflareGemma.chat_template_kwargs, {
    enable_thinking: false,
  });

  assert.deepEqual(
    buildChatHeaders({ apiKey: ' sk-test ' }),
    {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Authorization: 'Bearer sk-test',
    },
  );
  assert.equal('Authorization' in buildChatHeaders({ apiKey: '' }), false);
});

test('SSE parser handles split chunks, CRLF, comments, and multi-line data', () => {
  const events = [];
  const parser = createSseParser((data) => events.push(data));
  parser.push('data: {"a":');
  parser.push('1}\r\n\r\ndata: second');
  parser.push('\ndata: line\n\n: keepalive\n\nevent: ignored\nid: 2\ndata: last');
  parser.flush();
  assert.deepEqual(events, ['{"a":1}', 'second\nline', 'last']);
});

test('readCompletionChunk handles deltas, arrays, full messages, usage, and errors', () => {
  assert.deepEqual(
    readCompletionChunk({
      choices: [{ delta: { content: 'Hel' } }],
    }),
    { content: 'Hel', usage: null, error: '' },
  );
  assert.deepEqual(
    readCompletionChunk({
      choices: [
        {
          delta: {
            content: [
              { type: 'text', text: 'A' },
              { type: 'text', text: 'B' },
            ],
          },
        },
      ],
    }),
    { content: 'AB', usage: null, error: '' },
  );
  assert.deepEqual(
    readCompletionChunk({
      choices: [{ message: { content: 'full answer' } }],
      usage: { prompt_tokens: 12, completion_tokens: 3 },
    }),
    {
      content: 'full answer',
      usage: { prompt_tokens: 12, completion_tokens: 3 },
      error: '',
    },
  );
  assert.deepEqual(
    readCompletionChunk({ choices: [{ text: 'legacy' }] }),
    { content: 'legacy', usage: null, error: '' },
  );
  assert.deepEqual(
    readCompletionChunk({ choices: [{ delta: { content: 6 } }] }),
    { content: '6', usage: null, error: '' },
  );
  assert.deepEqual(
    readCompletionChunk({ choices: [{ delta: { content: 0 } }] }),
    { content: '0', usage: null, error: '' },
  );
  assert.deepEqual(
    readCompletionChunk({ choices: [{ delta: { content: false } }] }),
    { content: 'false', usage: null, error: '' },
  );
  assert.deepEqual(
    readCompletionChunk({
      choices: [{ delta: { content: [{ type: 'text', text: 155724 }] } }],
    }),
    { content: '155724', usage: null, error: '' },
  );
  assert.deepEqual(
    readCompletionChunk({ choices: [{ text: 42 }] }),
    { content: '42', usage: null, error: '' },
  );
  assert.deepEqual(readCompletionChunk({ error: { message: 'bad key' } }), {
    content: '',
    usage: null,
    error: 'bad key',
  });
  assert.deepEqual(readCompletionChunk({ error: 'bad thing' }), {
    content: '',
    usage: null,
    error: 'bad thing',
  });
  assert.deepEqual(readCompletionChunk(null), {
    content: '',
    usage: null,
    error: '',
  });
});

test('describeApiError includes provider detail and actionable hints', () => {
  assert.equal(
    describeApiError(401, JSON.stringify({ error: { message: 'Incorrect API key.' } })),
    'API error 401: Incorrect API key. Check the API key in Qumo settings.',
  );
  assert.equal(
    describeApiError(404, 'not found'),
    'API error 404: not found Check the model name and API URL.',
  );
  assert.equal(
    describeApiError(
      403,
      JSON.stringify({
        success: false,
        errors: [{ code: 10000, message: 'Authentication error' }],
      }),
    ),
    'API error 403: Authentication error Check the API key in Qumo settings.',
  );
  assert.equal(describeApiError(500, ''), 'API error 500.');
});

test('streamChatCompletion sends Cloudflare requests to the derived endpoint with a bearer token', async () => {
  const config = validateApiConfig({
    provider: 'cloudflare',
    accountId: CLOUDFLARE_ACCOUNT,
    model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    apiKey: 'cf-secret-token',
  }).config;
  let request = null;
  const fetchImpl = async (url, init) => {
    request = {
      url,
      method: init.method,
      headers: init.headers,
      body: JSON.parse(init.body),
    };
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: 'Cloudflare reply' } }],
        usage: { prompt_tokens: 7, completion_tokens: 2 },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };
  const result = await streamChatCompletion({
    config,
    messages: [{ role: 'user', content: 'Hi' }],
    maxTokens: 64,
    fetchImpl,
  });
  assert.equal(result.text, 'Cloudflare reply');
  assert.equal(
    request.url,
    `${CLOUDFLARE_BASE}/chat/completions`,
  );
  assert.equal(request.method, 'POST');
  assert.equal(request.headers.Authorization, 'Bearer cf-secret-token');
  assert.equal(request.body.model, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
  assert.equal(request.body.max_tokens, 64);
  assert.equal('stream_options' in request.body, false);
});

test('testApiConnection sends a tiny request through the real provider path', async () => {
  const config = validateApiConfig({
    provider: 'cloudflare',
    accountId: ` ${CLOUDFLARE_ACCOUNT.toUpperCase()} `,
    model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    apiKey: 'cf-secret-token',
  }).config;
  let request = null;
  const fetchImpl = async (url, init) => {
    request = {
      url,
      method: init.method,
      headers: init.headers,
      body: JSON.parse(init.body),
    };
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: 'OK' } }],
        usage: { prompt_tokens: 8, completion_tokens: 1 },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };
  const result = await testApiConnection({ config, fetchImpl });
  assert.deepEqual(result, {
    ok: true,
    provider: 'cloudflare',
    model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  });
  assert.equal(request.url, `${CLOUDFLARE_BASE}/chat/completions`);
  assert.equal(request.method, 'POST');
  assert.equal(request.headers.Authorization, 'Bearer cf-secret-token');
  assert.equal(request.body.model, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
  assert.equal(request.body.stream, true);
  assert.equal(request.body.max_tokens, API_TEST_MAX_TOKENS);
  assert.equal('stream_options' in request.body, false);
  assert.equal(request.body.messages[0].role, 'user');
});

test('testApiConnection rejects invalid configs and surfaces provider errors', async () => {
  await assert.rejects(
    testApiConnection({
      config: { provider: 'local', baseUrl: '', model: '', apiKey: '' },
    }),
    /Choose an API provider first\./,
  );
  await assert.rejects(
    testApiConnection({
      config: validateApiConfig(
        {
          provider: 'cloudflare',
          accountId: CLOUDFLARE_ACCOUNT,
          model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
          apiKey: '',
        },
        { requireKey: false },
      ).config,
    }),
    /Enter an API key first\./,
  );
  await assert.rejects(
    testApiConnection({
      config: validateApiConfig({
        provider: 'cloudflare',
        accountId: CLOUDFLARE_ACCOUNT,
        model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
        apiKey: 'cf-wrong-token',
      }).config,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            success: false,
            errors: [{ code: 10000, message: 'Authentication error' }],
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        ),
    }),
    /API error 401: Authentication error Check the API key in Qumo settings\./,
  );
});

test('testApiConnection times out a hanging endpoint without leaking the timer', async () => {
  let aborted = false;
  const config = {
    provider: 'custom',
    baseUrl: 'https://api.example.com/v1',
    model: 'slow-model',
    apiKey: '',
  };
  const fetchImpl = (url, init) =>
    new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        aborted = true;
        const error = new Error('Aborted');
        error.name = 'AbortError';
        reject(error);
      });
    });
  const started = Date.now();
  await assert.rejects(
    testApiConnection({ config, fetchImpl, timeoutMs: 25 }),
    /Connection test timed out\. Check the endpoint, network, and host permission\./,
  );
  assert.equal(aborted, true);
  assert.ok(Date.now() - started < 2000);
});

test('streamChatCompletion streams SSE deltas, usage, and request details', async () => {
  let received = null;
  const { server, baseUrl } = await startServer(async (req, res) => {
    const body = await readRequestBody(req);
    received = {
      url: req.url,
      method: req.method,
      authorization: req.headers.authorization,
      body: JSON.parse(body),
    };
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
    });
    res.write('data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n');
    res.write('data: {"choices":[{"delta":{"content":"lo"}}]}\n\n');
    res.write(
      'data: {"choices":[],"usage":{"prompt_tokens":11,"completion_tokens":2}}\n\n',
    );
    res.end('data: [DONE]\n\n');
  });

  try {
    const deltas = [];
    const result = await streamChatCompletion({
      config: {
        provider: 'openai',
        baseUrl,
        model: 'gpt-4o-mini',
        apiKey: 'sk-test',
      },
      messages: [{ role: 'user', content: 'Say hello' }],
      maxTokens: 50,
      onDelta: (text) => deltas.push(text),
    });
    assert.deepEqual(deltas, ['Hel', 'Hello']);
    assert.equal(result.text, 'Hello');
    assert.deepEqual(result.usage, { prompt_tokens: 11, completion_tokens: 2 });
    assert.equal(received.url, '/v1/chat/completions');
    assert.equal(received.method, 'POST');
    assert.equal(received.authorization, 'Bearer sk-test');
    assert.equal(received.body.model, 'gpt-4o-mini');
    assert.equal(received.body.stream, true);
    assert.equal(received.body.max_completion_tokens, 50);
    assert.equal(received.body.stream_options.include_usage, true);
  } finally {
    await closeServer(server);
  }
});

test('streamChatCompletion keeps numeric stream tokens from Workers AI', async () => {
  const { server, baseUrl } = await startServer(async (req, res) => {
    await readRequestBody(req);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
    });
    res.write('data: {"choices":[{"delta":{"content":"Price: $"}}]}\n\n');
    res.write('data: {"choices":[{"delta":{"content":0.005}}]}\n\n');
    res.write('data: {"choices":[{"delta":{"content":6}}]}\n\n');
    res.end('data: [DONE]\n\n');
  });
  try {
    const deltas = [];
    const result = await streamChatCompletion({
      config: {
        provider: 'cloudflare',
        baseUrl,
        model: '@cf/zai-org/glm-4.7-flash',
        apiKey: 'cf-token',
      },
      messages: [{ role: 'user', content: 'Give the price' }],
      maxTokens: 50,
      onDelta: (text) => deltas.push(text),
    });
    assert.equal(result.text, 'Price: $0.0056');
    assert.deepEqual(deltas, ['Price: $', 'Price: $0.005', 'Price: $0.0056']);
  } finally {
    await closeServer(server);
  }
});

test('streamChatCompletion falls back to plain JSON responses', async () => {
  const { server, baseUrl } = await startServer(async (req, res) => {
    await readRequestBody(req);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        choices: [{ message: { content: '4' } }],
        usage: { prompt_tokens: 5, completion_tokens: 1 },
      }),
    );
  });
  try {
    const deltas = [];
    const result = await streamChatCompletion({
      config: {
        provider: 'custom',
        baseUrl,
        model: 'mock-model',
        apiKey: '',
      },
      messages: [{ role: 'user', content: '2 + 2?' }],
      maxTokens: 20,
      onDelta: (text) => deltas.push(text),
    });
    assert.equal(result.text, '4');
    assert.deepEqual(deltas, ['4']);
    assert.deepEqual(result.usage, { prompt_tokens: 5, completion_tokens: 1 });
  } finally {
    await closeServer(server);
  }
});

test('streamChatCompletion reports HTTP, stream, and network errors clearly', async () => {
  const { server, baseUrl } = await startServer(async (req, res) => {
    const body = await readRequestBody(req);
    const parsed = JSON.parse(body);
    if (parsed.model === 'unauthorized') {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Incorrect API key.' } }));
      return;
    }
    if (parsed.model === 'stream-error') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.end('data: {"error":{"message":"quota exhausted"}}\n\n');
      return;
    }
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('server exploded');
  });

  const configFor = (model) => ({
    provider: 'custom',
    baseUrl,
    model,
    apiKey: '',
  });
  try {
    await assert.rejects(
      streamChatCompletion({
        config: configFor('unauthorized'),
        messages: [{ role: 'user', content: 'hi' }],
        maxTokens: 10,
      }),
      /API error 401: Incorrect API key\. Check the API key in Qumo settings\./,
    );
    await assert.rejects(
      streamChatCompletion({
        config: configFor('stream-error'),
        messages: [{ role: 'user', content: 'hi' }],
        maxTokens: 10,
      }),
      /API error: quota exhausted/,
    );
    await assert.rejects(
      streamChatCompletion({
        config: configFor('boom'),
        messages: [{ role: 'user', content: 'hi' }],
        maxTokens: 10,
      }),
      /API error 500: server exploded/,
    );
    await assert.rejects(
      streamChatCompletion({
        config: configFor('network'),
        messages: [{ role: 'user', content: 'hi' }],
        maxTokens: 10,
        fetchImpl: async () => {
          throw new TypeError('fetch failed');
        },
      }),
      /Could not reach 127\.0\.0\.1:\d+\. Check the API URL, network, and host permission\./,
    );
  } finally {
    await closeServer(server);
  }
});

test('streamChatCompletion stops when aborted', async () => {
  const { server, baseUrl } = await startServer(async (req, res) => {
    await readRequestBody(req);
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n');
    // Keep the stream open until the client aborts.
    req.on('close', () => {
      try {
        res.end();
      } catch {
        // Already closed.
      }
    });
  });
  const controller = new AbortController();
  try {
    await assert.rejects(
      streamChatCompletion({
        config: {
          provider: 'custom',
          baseUrl,
          model: 'slow',
          apiKey: '',
        },
        messages: [{ role: 'user', content: 'hi' }],
        maxTokens: 10,
        signal: controller.signal,
        onDelta: (text) => {
          assert.equal(text, 'partial');
          controller.abort();
        },
      }),
      (error) => error?.name === 'AbortError',
    );
  } finally {
    await closeServer(server);
  }
});

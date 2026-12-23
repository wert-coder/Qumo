import test from 'node:test';
import assert from 'node:assert/strict';
import {
  API_SECRET_LOCAL_KEY,
  API_SECRET_SESSION_KEY,
  createApiSecretStore,
  createSecretWrappingKey,
  decryptApiKey,
  encryptApiKey,
  isAllowedSecretRequest,
  isEncryptedSecretRecord,
  normalizeApiSecret,
  normalizeSecretBinding,
  secretRequesterPath,
} from '../src/secret-store.js';

const CLOUDFLARE_ACCOUNT = '0123456789abcdef0123456789abcdef';
const CLOUDFLARE_BASE = `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT}/ai/v1`;
const OPENAI = {
  provider: 'openai',
  baseUrl: 'https://api.openai.com/v1',
};
const GROQ = {
  provider: 'groq',
  baseUrl: 'https://api.groq.com/openai/v1',
};

function memoryArea() {
  const data = new Map();
  const area = {
    data,
    failGet: false,
    failSet: false,
    failRemove: false,
    async get(key) {
      if (area.failGet) throw new Error('get failed');
      const result = {};
      if (typeof key === 'string' && data.has(key)) {
        result[key] = structuredClone(data.get(key));
      }
      return result;
    },
    async set(items) {
      if (area.failSet) throw new Error('set failed');
      for (const [key, value] of Object.entries(items)) {
        data.set(key, structuredClone(value));
      }
    },
    async remove(key) {
      if (area.failRemove) throw new Error('remove failed');
      data.delete(key);
    },
  };
  return area;
}

function makeStore({ key = null, onWarning = () => {} } = {}) {
  const session = memoryArea();
  const local = memoryArea();
  const wrappingKey = key ?? createSecretWrappingKey({});
  const store = createApiSecretStore({
    sessionStore: session,
    localStore: local,
    getWrappingKey: async () => wrappingKey,
    onWarning,
  });
  return { store, session, local, wrappingKey };
}

test('secret normalization trims keys and binds them to a valid provider/endpoint', () => {
  assert.deepEqual(
    normalizeApiSecret({
      apiKey: '  sk-test  ',
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      remember: true,
    }),
    {
      apiKey: 'sk-test',
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      remember: true,
    },
  );
  assert.deepEqual(
    normalizeApiSecret({
      apiKey: 'cf-token',
      provider: 'cloudflare',
      baseUrl: CLOUDFLARE_BASE,
    }),
    {
      apiKey: 'cf-token',
      provider: 'cloudflare',
      baseUrl: CLOUDFLARE_BASE,
      remember: false,
    },
  );
  assert.deepEqual(
    normalizeSecretBinding({
      provider: 'custom',
      baseUrl: 'https://llm.example.com/v1',
      remember: true,
    }),
    {
      provider: 'custom',
      baseUrl: 'https://llm.example.com/v1',
      remember: true,
    },
  );

  assert.equal(
    normalizeApiSecret({
      apiKey: 'sk-test',
      provider: 'openai',
      baseUrl: 'https://evil.example/v1',
    }),
    null,
  );
  assert.equal(
    normalizeApiSecret({
      apiKey: 'sk-test',
      provider: 'local',
      baseUrl: '',
    }),
    null,
  );
  assert.equal(
    normalizeApiSecret({
      apiKey: 'unused',
      provider: 'ollama',
      baseUrl: 'http://localhost:11434/v1',
    }),
    null,
  );
  assert.equal(
    normalizeApiSecret({
      apiKey: 'cf-token',
      provider: 'cloudflare',
      baseUrl: 'https://api.cloudflare.com/client/v4/accounts/bad/ai/v1',
    }),
    null,
  );
  assert.equal(
    normalizeApiSecret({
      apiKey: '',
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
    }),
    null,
  );
  assert.equal(
    normalizeApiSecret({
      apiKey: 'bad\nkey',
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
    }),
    null,
  );
  assert.equal(
    normalizeApiSecret({
      apiKey: 'k'.repeat(1001),
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
    }),
    null,
  );
  assert.equal(normalizeSecretBinding(null), null);
  assert.equal(normalizeSecretBinding({ provider: 'openai' }), null);
});

test('AES-GCM helpers round-trip, bind context, and reject bad records', async () => {
  const key = await createSecretWrappingKey();
  assert.equal(key.extractable, false);
  assert.equal(key.algorithm.name, 'AES-GCM');
  assert.equal(key.usages.includes('encrypt'), true);
  assert.equal(key.usages.includes('decrypt'), true);

  const first = await encryptApiKey({ apiKey: 'sk-secret', key });
  const second = await encryptApiKey({ apiKey: 'sk-secret', key });
  assert.notEqual(first.iv, second.iv);
  assert.notEqual(first.ciphertext, second.ciphertext);
  assert.equal('sk-secret' in first, false);
  assert.equal(
    await decryptApiKey({ record: first, key }),
    'sk-secret',
  );

  const bound = await encryptApiKey({
    apiKey: 'sk-secret',
    key,
    context: 'openai\nhttps://api.openai.com/v1',
  });
  assert.equal(
    await decryptApiKey({
      record: bound,
      key,
      context: 'openai\nhttps://api.openai.com/v1',
    }),
    'sk-secret',
  );
  assert.equal(
    await decryptApiKey({
      record: bound,
      key,
      context: 'groq\nhttps://api.groq.com/openai/v1',
    }),
    null,
  );
  assert.equal(
    await decryptApiKey({ record: { ...bound, ciphertext: 'AAAA' }, key }),
    null,
  );
  assert.equal(await decryptApiKey({ record: null, key }), null);
  assert.equal(await decryptApiKey({ record: bound, key: null }), null);
  await assert.rejects(encryptApiKey({ apiKey: '', key }), /No API key/);
  assert.equal(isEncryptedSecretRecord(bound), false);
  assert.equal(
    isEncryptedSecretRecord({
      version: 1,
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      iv: first.iv,
      ciphertext: first.ciphertext,
    }),
    true,
  );
});

test('only popup writes and offscreen reads may use the secret message API', () => {
  const options = {
    extensionId: 'extension-id',
    extensionUrl: 'chrome-extension://extension-id/',
  };
  const sender = (url, extra = {}) => ({
    id: 'extension-id',
    url,
    ...extra,
  });
  const popup = sender('chrome-extension://extension-id/popup.html');
  const offscreen = sender('chrome-extension://extension-id/offscreen.html');
  const offscreenQuery = sender('chrome-extension://extension-id/offscreen.html?x=1');
  const content = sender('chrome-extension://extension-id/popup.html', { tab: { id: 7 } });
  const foreign = sender('chrome-extension://other-id/popup.html', { id: 'other-id' });
  const web = sender('https://example.com/popup.html');

  assert.equal(secretRequesterPath(popup, options), 'popup.html');
  assert.equal(secretRequesterPath(offscreenQuery, options), 'offscreen.html');
  assert.equal(secretRequesterPath(content, options), '');
  assert.equal(secretRequesterPath(foreign, options), '');
  assert.equal(secretRequesterPath(web, options), '');
  assert.equal(secretRequesterPath({ id: 'extension-id' }, options), '');

  assert.equal(isAllowedSecretRequest('api-secret-save', popup, options), true);
  assert.equal(isAllowedSecretRequest('api-secret-clear', popup, options), true);
  assert.equal(isAllowedSecretRequest('api-secret-load', popup, options), false);
  assert.equal(isAllowedSecretRequest('api-secret-load', offscreen, options), true);
  assert.equal(isAllowedSecretRequest('api-secret-load', offscreenQuery, options), true);
  assert.equal(isAllowedSecretRequest('api-secret-save', offscreen, options), true);
  assert.equal(isAllowedSecretRequest('api-secret-clear', offscreen, options), true);
  assert.equal(isAllowedSecretRequest('api-secret-save', content, options), false);
  assert.equal(isAllowedSecretRequest('api-secret-load', foreign, options), false);
  assert.equal(isAllowedSecretRequest('api-secret-load', web, options), false);
  assert.equal(isAllowedSecretRequest('other-type', popup, options), false);
  assert.equal(isAllowedSecretRequest('api-secret-save', popup, {}), false);
});

test('default saves stay in memory and never write localStorage', async () => {
  const { store, session, local } = makeStore();
  const saved = await store.save({
    ...OPENAI,
    apiKey: '  sk-session  ',
  });
  assert.deepEqual(saved, { ok: true });
  assert.deepEqual(await store.load(), {
    apiKey: 'sk-session',
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    remember: false,
  });
  assert.equal(local.data.size, 0);
  assert.deepEqual(
    [...session.data.keys()],
    [API_SECRET_SESSION_KEY],
  );
  assert.equal(JSON.stringify([...session.data.values()]).includes('sk-session'), true);
});

test('remembered keys are encrypted at rest and survive a fresh store instance', async () => {
  const session = memoryArea();
  const local = memoryArea();
  const wrappingKey = await createSecretWrappingKey();
  const options = {
    sessionStore: session,
    localStore: local,
    getWrappingKey: async () => wrappingKey,
  };
  const first = createApiSecretStore(options);
  assert.deepEqual(
    await first.save({
      ...OPENAI,
      apiKey: 'sk-remembered',
      remember: true,
    }),
    { ok: true },
  );
  assert.equal(session.data.size, 0, 'plaintext key is not kept in session storage');
  assert.deepEqual([...local.data.keys()], [API_SECRET_LOCAL_KEY]);
  const record = local.data.get(API_SECRET_LOCAL_KEY);
  assert.equal(isEncryptedSecretRecord(record), true);
  assert.equal(record.version, 1);
  assert.equal(record.provider, 'openai');
  assert.equal(record.baseUrl, 'https://api.openai.com/v1');
  assert.equal(JSON.stringify(record).includes('sk-remembered'), false);

  // A new service-worker lifetime sees empty session storage and restores from
  // the encrypted record with the same non-extractable wrapping key.
  const second = createApiSecretStore(options);
  assert.deepEqual(await second.load(), {
    apiKey: 'sk-remembered',
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    remember: true,
  });
  assert.equal(session.data.size, 0);
});

test('remembered cloudflare keys are bound to the derived account endpoint', async () => {
  const { store, local } = makeStore();
  assert.deepEqual(
    await store.save({
      provider: 'cloudflare',
      baseUrl: CLOUDFLARE_BASE,
      apiKey: 'cf-secret',
      remember: true,
    }),
    { ok: true },
  );
  const record = local.data.get(API_SECRET_LOCAL_KEY);
  assert.equal(record.baseUrl, CLOUDFLARE_BASE);
  assert.deepEqual(await store.load(), {
    apiKey: 'cf-secret',
    provider: 'cloudflare',
    baseUrl: CLOUDFLARE_BASE,
    remember: true,
  });

  // Relabelling the stored record to another provider makes it undecryptable.
  local.data.set(API_SECRET_LOCAL_KEY, {
    ...record,
    provider: 'groq',
    baseUrl: 'https://api.groq.com/openai/v1',
  });
  assert.equal(await store.load(), null);
  assert.equal(local.data.has(API_SECRET_LOCAL_KEY), false);
});

test('saving edits keeps an existing key only for the same provider and endpoint', async () => {
  const { store, local, session } = makeStore();
  await store.save({ ...OPENAI, apiKey: 'sk-saved', remember: true });
  assert.deepEqual(
    await store.save({
      ...OPENAI,
      keepExisting: true,
      remember: false,
    }),
    { ok: true },
  );
  assert.deepEqual(await store.load(), {
    apiKey: 'sk-saved',
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    remember: false,
  });
  assert.equal(local.data.size, 0);
  assert.equal(session.data.size, 1);

  assert.deepEqual(
    await store.save({
      ...OPENAI,
      keepExisting: true,
      remember: true,
    }),
    { ok: true },
  );
  assert.deepEqual(await store.load(), {
    apiKey: 'sk-saved',
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    remember: true,
  });
  assert.equal(session.data.size, 0);
  assert.equal(local.data.size, 1);

  assert.deepEqual(
    await store.save({
      ...GROQ,
      keepExisting: true,
      remember: true,
    }),
    { ok: false, error: 'Enter an API key.' },
  );
  assert.equal((await store.load()).apiKey, 'sk-saved');
  assert.equal(local.data.size, 1);
});

test('invalid saves do not clear or replace the stored secret', async () => {
  const { store, local, session } = makeStore();
  await store.save({ ...OPENAI, apiKey: 'sk-keep', remember: true });
  const result = await store.save({
    ...OPENAI,
    apiKey: 'bad\nkey',
    remember: false,
  });
  assert.deepEqual(result, { ok: false, error: 'Enter an API key.' });
  assert.deepEqual(await store.load(), {
    apiKey: 'sk-keep',
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    remember: true,
  });
  assert.equal(local.data.size, 1);
  assert.equal(session.data.size, 0);

  assert.deepEqual(
    await store.save({
      provider: 'groq',
      baseUrl: 'https://evil.example/v1',
      apiKey: 'sk-groq',
    }),
    { ok: false, error: 'Check the API provider and endpoint.' },
  );
  assert.equal((await store.load()).apiKey, 'sk-keep');

  assert.deepEqual(await store.clear(), { ok: true });
  assert.equal(local.data.size, 0);
  assert.equal(session.data.size, 0);
  assert.equal(await store.load(), null);
});

test('corrupt records and bad session entries are discarded on load', async () => {
  const warnings = [];
  const { store, local, session } = makeStore({
    onWarning: (...args) => warnings.push(args),
  });
  session.data.set(API_SECRET_SESSION_KEY, {
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
  });
  local.data.set(API_SECRET_LOCAL_KEY, {
    version: 1,
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    iv: 'not-base64!',
    ciphertext: 'also bad!',
  });
  assert.equal(await store.load(), null);
  assert.equal(session.data.has(API_SECRET_SESSION_KEY), false);
  assert.equal(local.data.has(API_SECRET_LOCAL_KEY), false);
});

test('failed writes roll back so a known secret is never replaced halfway', async () => {
  // A remembered key survives a failed session-only save.
  {
    const { store, session, local } = makeStore();
    await store.save({ ...OPENAI, apiKey: 'sk-old', remember: true });
    const oldRecord = structuredClone(local.data.get(API_SECRET_LOCAL_KEY));
    session.failSet = true;
    assert.deepEqual(
      await store.save({ ...OPENAI, apiKey: 'sk-new', remember: false }),
      { ok: false, error: 'Could not save the API key.' },
    );
    session.failSet = false;
    assert.deepEqual(local.data.get(API_SECRET_LOCAL_KEY), oldRecord);
    assert.deepEqual(await store.load(), {
      apiKey: 'sk-old',
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      remember: true,
    });
  }

  // A session-only key survives a failed remembered save.
  {
    const { store, session, local } = makeStore();
    await store.save({ ...OPENAI, apiKey: 'sk-old', remember: false });
    local.failSet = true;
    assert.deepEqual(
      await store.save({ ...OPENAI, apiKey: 'sk-new', remember: true }),
      { ok: false, error: 'Could not save the API key.' },
    );
    local.failSet = false;
    assert.equal(local.data.size, 0);
    assert.deepEqual(await store.load(), {
      apiKey: 'sk-old',
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      remember: false,
    });
  }

  // A failed clear reports an error instead of pretending success.
  {
    const { store, session } = makeStore();
    await store.save({ ...OPENAI, apiKey: 'sk-old', remember: false });
    session.failRemove = true;
    assert.deepEqual(await store.clear(), {
      ok: false,
      error: 'Could not clear the saved API key.',
    });
  }
});

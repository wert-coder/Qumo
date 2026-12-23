// Helpers for Qumo's local API-key store. By default a key is held only in
// memory (chrome.storage.session). Opting in to "Remember on this device"
// encrypts it with AES-GCM before writing to chrome.storage.local; the
// non-extractable wrapping key lives in the extension's IndexedDB key storage.

import {
  MAX_API_KEY_CHARS,
  cloudflareBaseUrl,
  getApiProvider,
  isRemoteProvider,
  normalizeBaseUrl,
} from './api.js';

export const API_SECRET_SESSION_KEY = 'qumo.api.secret.session.v1';
export const API_SECRET_LOCAL_KEY = 'qumo.api.secret.local.v1';
export const API_SECRET_DB_NAME = 'qumo-secret-store';
export const API_SECRET_STORE_NAME = 'keys';
export const API_SECRET_WRAP_KEY_ID = 'api-key-wrap-v1';
export const API_SECRET_RECORD_VERSION = 1;
export const API_SECRET_IV_BYTES = 12;

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const CLOUDFLARE_BASE_PATTERN =
  /^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/[0-9a-f]{32}\/ai\/v1$/;

function expectedBaseUrl(providerId, baseUrl) {
  const provider = getApiProvider(providerId);
  if (!provider || provider.local || provider.id === 'ollama') return '';
  if (provider.id === 'custom') return normalizeBaseUrl(baseUrl);
  if (provider.id === 'cloudflare') {
    if (!CLOUDFLARE_BASE_PATTERN.test(String(baseUrl || ''))) return '';
    const accountId = String(baseUrl).split('/accounts/')[1].split('/')[0];
    return cloudflareBaseUrl(accountId);
  }
  return provider.baseUrl;
}

/**
 * Validate the non-secret provider/endpoint binding and remember choice.
 * Returns `{ provider, baseUrl, remember }` or null.
 */
export function normalizeSecretBinding(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const provider = typeof raw.provider === 'string' ? raw.provider : '';
  const baseUrl = typeof raw.baseUrl === 'string' ? raw.baseUrl : '';
  if (!isRemoteProvider(provider)) return null;
  const expected = expectedBaseUrl(provider, baseUrl);
  if (!expected || expected !== baseUrl) return null;
  return {
    provider,
    baseUrl,
    remember: raw.remember === true,
  };
}

/**
 * Validate the non-secret binding and secret value before storing or restoring
 * it. Returns `{ apiKey, provider, baseUrl, remember }` or null.
 */
export function normalizeApiSecret(raw) {
  const binding = normalizeSecretBinding(raw);
  if (!binding) return null;
  if (typeof raw.apiKey !== 'string') return null;
  const apiKey = raw.apiKey.trim();
  if (!apiKey || apiKey.length > MAX_API_KEY_CHARS) return null;
  if (CONTROL_CHARS.test(apiKey)) return null;
  return {
    apiKey,
    provider: binding.provider,
    baseUrl: binding.baseUrl,
    remember: binding.remember,
  };
}

export function isEncryptedSecretRecord(record) {
  return Boolean(
    record &&
      typeof record === 'object' &&
      record.version === API_SECRET_RECORD_VERSION &&
      typeof record.provider === 'string' &&
      typeof record.baseUrl === 'string' &&
      typeof record.iv === 'string' &&
      typeof record.ciphertext === 'string',
  );
}

function secretContext(provider, baseUrl) {
  return `qumo-api-key-v1\n${provider}\n${baseUrl}`;
}

function ivBytesFrom(iv, cryptoImpl) {
  if (!iv) {
    return cryptoImpl.getRandomValues(new Uint8Array(API_SECRET_IV_BYTES));
  }
  return iv instanceof Uint8Array ? iv : new Uint8Array(iv);
}

export function bytesToBase64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function base64ToBytes(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export async function createSecretWrappingKey({
  cryptoImpl = globalThis.crypto,
} = {}) {
  if (!cryptoImpl?.subtle) throw new Error('Web Crypto is unavailable.');
  return cryptoImpl.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptApiKey({
  apiKey,
  key,
  context = '',
  cryptoImpl = globalThis.crypto,
  iv = null,
} = {}) {
  if (typeof apiKey !== 'string' || !apiKey) {
    throw new Error('No API key to encrypt.');
  }
  if (!key || !cryptoImpl?.subtle) {
    throw new Error('Encryption is unavailable.');
  }
  const ivBytes = ivBytesFrom(iv, cryptoImpl);
  if (ivBytes.length !== API_SECRET_IV_BYTES) {
    throw new Error('Invalid AES-GCM IV length.');
  }
  const algorithm = { name: 'AES-GCM', iv: ivBytes };
  if (context) {
    algorithm.additionalData = new TextEncoder().encode(context);
  }
  const ciphertext = await cryptoImpl.subtle.encrypt(
    algorithm,
    key,
    new TextEncoder().encode(apiKey),
  );
  return {
    iv: bytesToBase64(ivBytes),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

export async function decryptApiKey({
  record,
  key,
  context = '',
  cryptoImpl = globalThis.crypto,
} = {}) {
  if (!record || !key || !cryptoImpl?.subtle) return null;
  if (typeof record.iv !== 'string' || typeof record.ciphertext !== 'string') {
    return null;
  }
  try {
    const algorithm = {
      name: 'AES-GCM',
      iv: base64ToBytes(record.iv),
    };
    if (context) {
      algorithm.additionalData = new TextEncoder().encode(context);
    }
    const plaintext = await cryptoImpl.subtle.decrypt(
      algorithm,
      key,
      base64ToBytes(record.ciphertext),
    );
    return new TextDecoder().decode(plaintext);
  } catch {
    return null;
  }
}

const SECRET_WRITE_PAGES = new Set(['popup.html', 'offscreen.html']);

/**
 * Resolve an extension-page path for a runtime message sender. Returns '' for
 * content scripts, other extensions, web pages, or senders without a URL.
 */
export function secretRequesterPath(sender, { extensionId, extensionUrl } = {}) {
  if (!sender || !extensionId || typeof extensionUrl !== 'string' || !extensionUrl) {
    return '';
  }
  if (sender.id !== extensionId || sender.tab) return '';
  if (typeof sender.url !== 'string' || !sender.url.startsWith(extensionUrl)) {
    return '';
  }
  return sender.url.slice(extensionUrl.length).split(/[?#]/, 1)[0];
}

/**
 * The popup may save or clear the key. Reading the plaintext key is reserved
 * for the extension's own offscreen engine page.
 */
export function isAllowedSecretRequest(type, sender, options) {
  const page = secretRequesterPath(sender, options);
  if (!page) return false;
  if (type === 'api-secret-load') return page === 'offscreen.html';
  if (type === 'api-secret-save' || type === 'api-secret-clear') {
    return SECRET_WRITE_PAGES.has(page);
  }
  return false;
}

function entrySnapshot(stored, key) {
  const has =
    Boolean(stored) &&
    typeof stored === 'object' &&
    Object.prototype.hasOwnProperty.call(stored, key);
  return { has, value: has ? stored[key] : undefined };
}

async function readEntry(store, key) {
  const stored = await store.get(key);
  return entrySnapshot(stored, key);
}

async function restoreEntry(store, key, snapshot) {
  if (snapshot.has) await store.set({ [key]: snapshot.value });
  else await store.remove(key);
}

/**
 * Create the API secret store used by the background worker. Storage adapters
 * follow the chrome.storage area API (`get(key)`, `set(items)`, `remove(key)`).
 * Only `chrome.storage.session` holds a plaintext key (memory-only); the
 * optional remembered record in `chrome.storage.local` is AES-GCM ciphertext.
 */
export function createApiSecretStore({
  sessionStore,
  localStore,
  getWrappingKey,
  cryptoImpl = globalThis.crypto,
  onWarning = (message, error) => console.warn(message, error),
} = {}) {
  if (
    !sessionStore ||
    !localStore ||
    typeof getWrappingKey !== 'function'
  ) {
    throw new Error('The API key store needs storage and a wrapping key.');
  }

  async function readSessionSecret() {
    let stored;
    try {
      stored = await sessionStore.get(API_SECRET_SESSION_KEY);
    } catch (error) {
      onWarning('[Qumo] Could not read the session API key.', error);
      return null;
    }
    const raw = entrySnapshot(stored, API_SECRET_SESSION_KEY).value;
    if (!raw) return null;
    const secret = normalizeApiSecret(raw);
    if (secret) return secret;
    try {
      await sessionStore.remove(API_SECRET_SESSION_KEY);
    } catch {
      // A malformed entry will be ignored again next time.
    }
    return null;
  }

  async function readRememberedSecret() {
    let stored;
    try {
      stored = await localStore.get(API_SECRET_LOCAL_KEY);
    } catch (error) {
      onWarning('[Qumo] Could not read the remembered API key.', error);
      return null;
    }
    const record = entrySnapshot(stored, API_SECRET_LOCAL_KEY).value;
    if (!record) return null;
    if (!isEncryptedSecretRecord(record)) {
      try {
        await localStore.remove(API_SECRET_LOCAL_KEY);
      } catch {
        // An invalid record is never used.
      }
      return null;
    }
    try {
      const key = await getWrappingKey();
      const apiKey = await decryptApiKey({
        record,
        key,
        context: secretContext(record.provider, record.baseUrl),
        cryptoImpl,
      });
      const restored = normalizeApiSecret({
        apiKey,
        provider: record.provider,
        baseUrl: record.baseUrl,
        remember: true,
      });
      if (restored) return restored;
    } catch (error) {
      onWarning('[Qumo] Could not restore the remembered API key.', error);
      return null;
    }
    // The record is corrupt, was relabelled, or its key no longer matches.
    try {
      await localStore.remove(API_SECRET_LOCAL_KEY);
    } catch {
      // It will fail validation again next time.
    }
    return null;
  }

  async function load() {
    const session = await readSessionSecret();
    if (session) return session;
    return readRememberedSecret();
  }

  async function rollback(snapshots) {
    for (const [store, key, snapshot] of snapshots) {
      try {
        await restoreEntry(store, key, snapshot);
      } catch (error) {
        onWarning('[Qumo] Could not roll back the API key store.', error);
      }
    }
  }

  async function save(raw) {
    if (!raw || typeof raw !== 'object') {
      return { ok: false, error: 'Enter an API key.' };
    }
    const binding = normalizeSecretBinding(raw);
    if (!binding) {
      return { ok: false, error: 'Check the API provider and endpoint.' };
    }
    let secret;
    if (raw.keepExisting === true) {
      const current = await load();
      if (
        !current ||
        current.provider !== binding.provider ||
        current.baseUrl !== binding.baseUrl
      ) {
        return { ok: false, error: 'Enter an API key.' };
      }
      secret = normalizeApiSecret({
        apiKey: current.apiKey,
        provider: binding.provider,
        baseUrl: binding.baseUrl,
        remember: binding.remember,
      });
    } else {
      secret = normalizeApiSecret(raw);
    }
    if (!secret) {
      return { ok: false, error: 'Enter an API key.' };
    }

    try {
      const localSnapshot = await readEntry(localStore, API_SECRET_LOCAL_KEY);
      const sessionSnapshot = await readEntry(
        sessionStore,
        API_SECRET_SESSION_KEY,
      );
      if (!secret.remember) {
        // Default: memory-only. Remove any remembered ciphertext first, then
        // write the session key; a failure restores the previous state.
        try {
          await localStore.remove(API_SECRET_LOCAL_KEY);
          await sessionStore.set({ [API_SECRET_SESSION_KEY]: secret });
        } catch (error) {
          await rollback([
            [localStore, API_SECRET_LOCAL_KEY, localSnapshot],
            [sessionStore, API_SECRET_SESSION_KEY, sessionSnapshot],
          ]);
          throw error;
        }
        return { ok: true };
      }

      // Opt-in persistence: only AES-GCM ciphertext reaches storage.local,
      // bound to the provider and endpoint so a record cannot be relabelled.
      const key = await getWrappingKey();
      const encrypted = await encryptApiKey({
        apiKey: secret.apiKey,
        key,
        context: secretContext(secret.provider, secret.baseUrl),
        cryptoImpl,
      });
      const record = {
        version: API_SECRET_RECORD_VERSION,
        provider: secret.provider,
        baseUrl: secret.baseUrl,
        iv: encrypted.iv,
        ciphertext: encrypted.ciphertext,
      };
      try {
        await sessionStore.remove(API_SECRET_SESSION_KEY);
        await localStore.set({ [API_SECRET_LOCAL_KEY]: record });
      } catch (error) {
        await rollback([
          [sessionStore, API_SECRET_SESSION_KEY, sessionSnapshot],
          [localStore, API_SECRET_LOCAL_KEY, localSnapshot],
        ]);
        throw error;
      }
      return { ok: true };
    } catch (error) {
      onWarning('[Qumo] Could not save the API key.', error);
      return { ok: false, error: 'Could not save the API key.' };
    }
  }

  async function clear() {
    const results = await Promise.allSettled([
      sessionStore.remove(API_SECRET_SESSION_KEY),
      localStore.remove(API_SECRET_LOCAL_KEY),
    ]);
    if (results.some((result) => result.status === 'rejected')) {
      const failed = results.find((result) => result.status === 'rejected');
      onWarning('[Qumo] Could not clear the API key.', failed.reason);
      return { ok: false, error: 'Could not clear the saved API key.' };
    }
    return { ok: true };
  }

  return { save, load, clear };
}

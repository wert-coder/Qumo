// Pure helpers for persisted per-page chat threads. Chat history lives in the
// offscreen document's localStorage (same extension origin), so it survives
// popup closes and offscreen restarts.
export const STORAGE_KEY = 'qumo.threads.v1';
export const MAX_PAGE_KEY_CHARS = 2048;
export const MAX_THREADS = 15;
export const MAX_MESSAGES = 24;
export const MAX_STORED_CHARS = 4000;

function clampPageKey(value) {
  return value.length > MAX_PAGE_KEY_CHARS
    ? value.slice(0, MAX_PAGE_KEY_CHARS)
    : value;
}

export function normalizePageKey(url) {
  const raw = String(url ?? '').trim();
  if (!raw) return 'page';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      if (parsed.hostname === 'docs.google.com') {
        const match = parsed.pathname.match(
          /^(\/document(?:\/u\/\d+)?\/d\/[^/]+)(?:\/|$)/,
        );
        if (match) return clampPageKey(`${parsed.origin}${match[1]}`);
      }
      parsed.hash = '';
      return clampPageKey(parsed.href);
    }
    return clampPageKey(parsed.href);
  } catch {
    return clampPageKey(raw);
  }
}

export function contextSignature(page) {
  const text = String(page?.text ?? '');
  const kind = page?.kind === 'selection' ? 'selection' : 'page';
  const truncated = page?.truncated ? '1' : '0';
  const total = Number.isFinite(page?.totalChars) ? page.totalChars : text.length;
  const input = `${kind}|${truncated}|${total}|${text}`;
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${kind}:${(hash >>> 0).toString(16)}:${text.length}`;
}

function compactUsage(usage) {
  if (!usage || typeof usage !== 'object') return undefined;
  const next = {};
  if (Number.isFinite(usage.completion_tokens)) {
    next.completion_tokens = usage.completion_tokens;
  }
  if (Number.isFinite(usage.prompt_tokens)) {
    next.prompt_tokens = usage.prompt_tokens;
  }
  const extra = usage.extra && typeof usage.extra === 'object' ? usage.extra : null;
  if (extra) {
    const kept = {};
    for (const key of [
      'decode_tokens_per_s',
      'prefill_tokens_per_s',
      'e2e_latency_s',
      'time_to_first_token_s',
    ]) {
      if (Number.isFinite(extra[key])) kept[key] = extra[key];
    }
    if (Object.keys(kept).length > 0) next.extra = kept;
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

export function sanitizeMessage(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const role =
    raw.role === 'assistant' ? 'assistant' : raw.role === 'user' ? 'user' : null;
  if (!role) return null;
  let content = typeof raw.content === 'string' ? raw.content : '';
  if (!content.trim()) return null;
  if (content.length > MAX_STORED_CHARS) {
    content = content.slice(0, MAX_STORED_CHARS);
  }
  const message = {
    id:
      typeof raw.id === 'string' && raw.id
        ? raw.id.slice(0, 80)
        : `msg-${Math.random().toString(36).slice(2)}`,
    role,
    content,
    ts: Number.isFinite(raw.ts) ? raw.ts : Date.now(),
  };
  if (raw.mode === 'mcq' || raw.mode === 'auto' || raw.mode === 'ask') {
    message.mode = raw.mode;
  }
  if (raw.route === 'page' || raw.route === 'general') {
    message.route = raw.route;
  }
  if (typeof raw.contextKey === 'string' && raw.contextKey) {
    message.contextKey = raw.contextKey.slice(0, 200);
  }
  const usage = compactUsage(raw.usage);
  if (usage) message.usage = usage;
  if (raw.stopped === true) message.stopped = true;
  if (raw.isError === true) message.isError = true;
  return message;
}

function capThreads(threads) {
  const entries = Object.entries(threads);
  if (entries.length <= MAX_THREADS) return threads;
  entries.sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0));
  return Object.fromEntries(entries.slice(0, MAX_THREADS));
}

export function parseThreads(raw) {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed.threads) ||
      !parsed.threads ||
      typeof parsed.threads !== 'object'
    ) {
      return {};
    }
    const threads = Object.create(null);
    for (const [pageKey, value] of Object.entries(parsed.threads)) {
      if (!pageKey || pageKey === '__proto__' || !value || !Array.isArray(value.messages)) continue;
      const messages = value.messages
        .map(sanitizeMessage)
        .filter(Boolean)
        .slice(-MAX_MESSAGES);
      if (messages.length === 0) continue;
      threads[pageKey.slice(0, MAX_PAGE_KEY_CHARS)] = {
        title: typeof value.title === 'string' ? value.title.slice(0, 200) : '',
        updatedAt: Number.isFinite(value.updatedAt) ? value.updatedAt : 0,
        messages,
      };
    }
    return capThreads(threads);
  } catch {
    return {};
  }
}

export function serializeThreads(threads) {
  return JSON.stringify({ version: 1, threads });
}

export function getThreadMessages(threads, pageKey) {
  return threads?.[pageKey]?.messages ?? [];
}

export function addMessage(threads, pageKey, { title = '', message } = {}) {
  if (!pageKey || !message) return threads ?? {};
  const existing = threads?.[pageKey];
  const messages = [...(existing?.messages ?? []), message].slice(-MAX_MESSAGES);
  const next = {
    ...(threads ?? {}),
    [pageKey]: {
      title: title || existing?.title || '',
      updatedAt: Number.isFinite(message.ts) ? message.ts : Date.now(),
      messages,
    },
  };
  return capThreads(next);
}

export function clearThread(threads, pageKey) {
  if (!threads || !(pageKey in threads)) return threads ?? {};
  const next = { ...threads };
  delete next[pageKey];
  return next;
}

export function dropOldestThread(threads) {
  const entries = Object.entries(threads ?? {});
  if (entries.length === 0) return { threads: threads ?? {}, removed: false };
  entries.sort((a, b) => (a[1]?.updatedAt || 0) - (b[1]?.updatedAt || 0));
  const [oldestKey] = entries[0];
  const next = { ...(threads ?? {}) };
  delete next[oldestKey];
  return { threads: next, removed: true };
}

export function compactUsageForStorage(usage) {
  return compactUsage(usage);
}

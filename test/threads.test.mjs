import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_MESSAGES,
  MAX_STORED_CHARS,
  MAX_THREADS,
  addMessage,
  clearThread,
  compactUsageForStorage,
  contextSignature,
  dropOldestThread,
  getThreadMessages,
  normalizePageKey,
  parseThreads,
  sanitizeMessage,
  serializeThreads,
} from '../src/threads.js';

function message(role, content, extra = {}) {
  return { id: `${role}-${content.slice(0, 8)}`, role, content, ts: 1000, ...extra };
}

test('normalizePageKey keeps page identity stable and canonicalizes Google Docs', () => {
  assert.equal(normalizePageKey('https://example.com/page#section'), 'https://example.com/page');
  assert.equal(
    normalizePageKey('https://example.com/quiz?id=2#top'),
    'https://example.com/quiz?id=2',
  );
  assert.equal(
    normalizePageKey('https://docs.google.com/document/u/0/d/abc/edit?usp=sharing#x'),
    'https://docs.google.com/document/u/0/d/abc',
  );
  assert.equal(
    normalizePageKey('https://docs.google.com/document/d/abc/view'),
    'https://docs.google.com/document/d/abc',
  );
  assert.equal(
    normalizePageKey('https://docs.google.com/spreadsheets/d/x/edit#gid=1'),
    'https://docs.google.com/spreadsheets/d/x/edit',
  );
  assert.equal(normalizePageKey('https://example.com:443/a#b'), 'https://example.com/a');
  assert.equal(normalizePageKey(''), 'page');
  assert.equal(normalizePageKey(null), 'page');
  assert.equal(normalizePageKey('chrome://version'), 'chrome://version');
  assert.equal(normalizePageKey('not a url'), 'not a url');
});

test('contextSignature is stable and changes with captured context', () => {
  const base = { kind: 'page', text: 'Hello page', totalChars: 10, truncated: false };
  assert.equal(contextSignature(base), contextSignature({ ...base }));
  assert.notEqual(contextSignature(base), contextSignature({ ...base, text: 'Other' }));
  assert.notEqual(contextSignature(base), contextSignature({ ...base, kind: 'selection' }));
  assert.notEqual(contextSignature(base), contextSignature({ ...base, truncated: true }));
  assert.notEqual(contextSignature(base), contextSignature({ ...base, totalChars: 99 }));
  assert.match(contextSignature(base), /^page:[0-9a-f]+:10$/);
});

test('sanitizeMessage filters malformed messages and keeps bounded metadata', () => {
  assert.equal(sanitizeMessage(null), null);
  assert.equal(sanitizeMessage({ role: 'system', content: 'x' }), null);
  assert.equal(sanitizeMessage({ role: 'user', content: '   ' }), null);
  assert.equal(sanitizeMessage({ role: 'assistant', content: 42 }), null);

  const long = sanitizeMessage({ role: 'assistant', content: 'y'.repeat(MAX_STORED_CHARS + 10) });
  assert.equal(long.content.length, MAX_STORED_CHARS);
  assert.match(long.id, /^msg-/);

  const kept = sanitizeMessage({
    id: 'm1',
    role: 'assistant',
    content: 'Paris.',
    mode: 'mcq',
    contextKey: 'page:abc:10',
    ts: 123,
    stopped: true,
    usage: {
      completion_tokens: 6,
      prompt_tokens: 100,
      extra: {
        decode_tokens_per_s: 15.5,
        e2e_latency_s: 2.5,
        time_to_first_token_s: 0.4,
        ignored: 99,
      },
    },
  });
  assert.deepEqual(kept, {
    id: 'm1',
    role: 'assistant',
    content: 'Paris.',
    mode: 'mcq',
    contextKey: 'page:abc:10',
    ts: 123,
    stopped: true,
    usage: {
      completion_tokens: 6,
      prompt_tokens: 100,
      extra: {
        decode_tokens_per_s: 15.5,
        e2e_latency_s: 2.5,
        time_to_first_token_s: 0.4,
      },
    },
  });

  assert.equal(sanitizeMessage({ role: 'user', content: 'hi', mode: 'other' }).mode, undefined);
  assert.equal(
    sanitizeMessage({ role: 'user', content: 'hi', usage: { extra: { bogus: 1 } } }).usage,
    undefined,
  );
  assert.equal(compactUsageForStorage(null), undefined);
  assert.equal(compactUsageForStorage({ extra: { decode_tokens_per_s: NaN } }), undefined);
});

test('parseThreads tolerates bad data and enforces caps', () => {
  assert.deepEqual(parseThreads(null), {});
  assert.deepEqual(parseThreads('not json'), {});
  assert.deepEqual(parseThreads('[]'), {});
  assert.deepEqual(parseThreads('{"threads":[]}'), {});

  const messages = Array.from({ length: MAX_MESSAGES + 5 }, (_, index) =>
    message(index % 2 === 0 ? 'user' : 'assistant', `m${index}`),
  );
  const parsed = parseThreads({
    version: 1,
    threads: {
      'https://example.com/': {
        title: 'T'.repeat(250),
        updatedAt: 50,
        messages: [{ role: 'system', content: 'drop' }, ...messages, { role: 'user', content: '' }],
      },
      'https://example.com/empty': { messages: [{ role: 'nope', content: 'x' }] },
    },
  });
  assert.equal(Object.keys(parsed).length, 1);
  const thread = parsed['https://example.com/'];
  assert.equal(thread.title.length, 200);
  assert.equal(thread.messages.length, MAX_MESSAGES);
  assert.equal(thread.messages[0].content, 'm5');
  assert.equal(thread.messages.at(-1).content, `m${MAX_MESSAGES + 4}`);
});

test('parseThreads keeps the most recently updated threads', () => {
  const threads = {};
  for (let index = 0; index < MAX_THREADS + 4; index += 1) {
    threads[`https://example.com/${index}`] = {
      updatedAt: index,
      messages: [message('user', `q${index}`)],
    };
  }
  const parsed = parseThreads(serializeThreads(threads));
  assert.equal(Object.keys(parsed).length, MAX_THREADS);
  assert.equal(parsed['https://example.com/0'], undefined);
  assert.equal(parsed['https://example.com/3'], undefined);
  assert.ok(parsed[`https://example.com/${MAX_THREADS + 3}`]);
});

test('addMessage appends without mutating and caps messages and threads', () => {
  const original = {};
  let threads = addMessage(original, 'https://example.com/', {
    title: 'Example',
    message: message('user', 'q0'),
  });
  assert.deepEqual(original, {});
  assert.equal(threads['https://example.com/'].title, 'Example');
  assert.equal(getThreadMessages(threads, 'https://example.com/').length, 1);
  assert.equal(getThreadMessages(threads, 'missing').length, 0);

  for (let index = 1; index <= MAX_MESSAGES + 3; index += 1) {
    threads = addMessage(threads, 'https://example.com/', {
      title: '',
      message: { role: 'user', content: `q${index}`, ts: 1000 + index },
    });
  }
  const capped = getThreadMessages(threads, 'https://example.com/');
  assert.equal(capped.length, MAX_MESSAGES);
  assert.equal(capped[0].content, 'q4');
  assert.equal(capped.at(-1).content, `q${MAX_MESSAGES + 3}`);
  assert.equal(threads['https://example.com/'].title, 'Example');
  assert.equal(threads['https://example.com/'].updatedAt, 1000 + MAX_MESSAGES + 3);

  for (let index = 0; index <= MAX_THREADS + 2; index += 1) {
    threads = addMessage(threads, `https://example.com/t${index}`, {
      message: { role: 'user', content: 'q', ts: 5000 + index },
    });
  }
  assert.equal(Object.keys(threads).length, MAX_THREADS);
  assert.equal(threads['https://example.com/t0'], undefined);
  assert.ok(threads[`https://example.com/t${MAX_THREADS + 2}`]);
});

test('clearThread and dropOldestThread remove entries without mutating input', () => {
  const threads = {
    a: { updatedAt: 10, messages: [] },
    b: { updatedAt: 5, messages: [] },
  };
  const cleared = clearThread(threads, 'a');
  assert.deepEqual(Object.keys(cleared), ['b']);
  assert.deepEqual(Object.keys(threads), ['a', 'b']);
  assert.equal(clearThread(null, 'a') && Object.keys(clearThread(null, 'a')).length, 0);

  const dropped = dropOldestThread(threads);
  assert.equal(dropped.removed, true);
  assert.deepEqual(Object.keys(dropped.threads), ['a']);
  assert.deepEqual(dropOldestThread({}), { threads: {}, removed: false });
});

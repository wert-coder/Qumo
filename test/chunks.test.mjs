import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHUNK_CHARS,
  isSummaryRequest,
  selectRelevantChunks,
  splitIntoChunks,
  stem,
} from '../src/chunks.js';

const squash = (value) => value.replace(/\s+/g, ' ').trim();

test('splitIntoChunks keeps short and empty text intact', () => {
  assert.deepEqual(splitIntoChunks(''), []);
  assert.deepEqual(splitIntoChunks('   \n\t '), []);
  assert.deepEqual(splitIntoChunks('  Short page text.  '), ['Short page text.']);
  assert.deepEqual(splitIntoChunks('a'.repeat(CHUNK_CHARS)), ['a'.repeat(CHUNK_CHARS)]);
});

test('splitIntoChunks splits at paragraph boundaries and preserves all text', () => {
  const paragraph = 'A paragraph about rivers, mountains, and the people who live near them.';
  const text = Array.from({ length: 60 }, (_, index) => `${index + 1}. ${paragraph}`).join(
    '\n\n',
  );
  const chunks = splitIntoChunks(text, 500);
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 500, `chunk too long: ${chunk.length}`);
  }
  assert.equal(squash(chunks.join(' ')), squash(text));
  for (const chunk of chunks.slice(0, -1)) {
    assert.ok(chunk.endsWith('them.'), 'prefers paragraph boundaries');
  }
});

test('splitIntoChunks falls back to sentences, words, and hard cuts', () => {
  const sentences = Array.from(
    { length: 40 },
    (_, index) => `Sentence ${index + 1} carries a short fact.`,
  ).join(' ');
  const sentenceChunks = splitIntoChunks(sentences, 160);
  assert.ok(sentenceChunks.length > 1);
  for (const chunk of sentenceChunks) {
    assert.ok(chunk.length <= 160);
    assert.match(chunk, /\.$/, 'ends at a sentence boundary');
  }
  assert.equal(squash(sentenceChunks.join(' ')), squash(sentences));

  const words = Array.from({ length: 80 }, (_, index) => `word${index}`).join(' ');
  const wordChunks = splitIntoChunks(words, 40);
  assert.ok(wordChunks.length > 1);
  for (const chunk of wordChunks) {
    assert.ok(chunk.length <= 40);
    assert.doesNotMatch(chunk, /^ord/, 'does not cut through a word');
  }
  assert.equal(squash(wordChunks.join(' ')), squash(words));

  const hard = 'x'.repeat(95);
  assert.deepEqual(splitIntoChunks(hard, 40).map((chunk) => chunk.length), [40, 40, 15]);
});

test('splitIntoChunks handles tiny limits without looping forever', () => {
  assert.deepEqual(splitIntoChunks('abcdef', 1), ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.deepEqual(splitIntoChunks('ab cd', 2), ['ab', 'cd']);
});

test('selectRelevantChunks ranks by query overlap and keeps page order', () => {
  const chunks = [
    'Intro about apples and orchards.',
    'The capital of France is Paris and the Seine flows through it.',
    'Closing notes about apples and baking pies.',
  ];
  const picked = selectRelevantChunks(chunks, 'What is the capital of France?', {
    maxChars: 200,
  });
  assert.deepEqual(picked.indices, [1]);
  assert.equal(picked.text, chunks[1]);
  assert.equal(picked.partial, true);

  const both = selectRelevantChunks(chunks, 'apple orchards baking pies', {
    maxChars: 200,
  });
  assert.deepEqual(both.indices, [0, 2]);
  assert.equal(both.text, `${chunks[0]}\n\n${chunks[2]}`);

  const all = selectRelevantChunks(chunks, 'anything', { maxChars: 500 });
  assert.deepEqual(all.indices, []);
  assert.equal(all.text, '');
  assert.equal(all.partial, true);

  const single = selectRelevantChunks([chunks[1]], 'Paris');
  assert.deepEqual(single.indices, [0]);
  assert.equal(single.partial, false);
});

test('selectRelevantChunks respects the character budget', () => {
  const chunks = ['alpha '.repeat(30).trim(), 'alpha '.repeat(30).trim(), 'alpha '.repeat(10).trim()];
  const picked = selectRelevantChunks(chunks, 'alpha', { maxChars: 200 });
  assert.equal(picked.chunks.length, 1);
  assert.ok(picked.text.length <= 200);
});

test('isSummaryRequest distinguishes summaries from page fact questions', () => {
  for (const question of [
    'Summarize this page.',
    'summarise the article',
    'Give me a summary',
    'TL;DR',
    'What is this page about?',
    "What's this article about?",
    'What are the key points?',
    'Give me an overview of this document',
  ]) {
    assert.equal(isSummaryRequest(question), true, question);
  }
  for (const question of [
    'What does this page say about energy?',
    'What is the capital of France?',
    'Who wrote this?',
    'How many chapters are in the book?',
    '',
  ]) {
    assert.equal(isSummaryRequest(question), false, question);
  }
});


test('stem normalizes common plurals and plural e forms', () => {
  assert.equal(stem('cache'), 'cach');
  assert.equal(stem('caches'), 'cach');
  assert.equal(stem('movie'), 'movy');
  assert.equal(stem('movies'), 'movy');
  assert.equal(stem('class'), 'class');
  assert.equal(stem('classes'), 'class');
  assert.equal(stem('bus'), 'bus');
  assert.equal(stem('buses'), 'bus');
  assert.equal(stem('status'), 'status');
  assert.equal(stem('analysis'), 'analysis');
  assert.equal(stem('free'), 'free');
  assert.equal(stem(''), '');
});

test('isSummaryRequest accepts overview, outline, gist, and takeaways wording', () => {
  for (const question of [
    "What's the overview?",
    'What is the gist?',
    'List the main points',
    'What is the main idea?',
    'What are the takeaways?',
    'Provide a summary',
    'Outline the page',
    'overview',
  ]) {
    assert.equal(isSummaryRequest(question), true, question);
  }
  for (const question of ['List all items', 'Describe the cache', 'What are the rules?']) {
    assert.equal(isSummaryRequest(question), false, question);
  }
});

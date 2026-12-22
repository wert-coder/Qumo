import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_THINKING_BLOCK,
  cleanQuestionAnswer,
  formatQuestionLine,
  normalizeMcqAnswer,
  stripEmptyThinkingBlock,
} from '../src/answer.js';

test('strips the exact empty thinking block WebLLM prepends', () => {
  assert.equal(EMPTY_THINKING_BLOCK.charCodeAt(0), 60);
  assert.ok(EMPTY_THINKING_BLOCK.includes('think'));
  assert.ok(!EMPTY_THINKING_BLOCK.includes(' '));
  assert.equal(
    stripEmptyThinkingBlock(`${EMPTY_THINKING_BLOCK}The capital is Paris.`),
    'The capital is Paris.',
  );
  assert.equal(
    stripEmptyThinkingBlock(` ${EMPTY_THINKING_BLOCK}408`),
    '408',
  );
});

test('hides partial prefixes while streaming and leaves normal text alone', () => {
  const partial = EMPTY_THINKING_BLOCK.slice(0, 8);
  assert.equal(stripEmptyThinkingBlock(''), '');
  assert.equal(stripEmptyThinkingBlock(' '), '');
  assert.equal(stripEmptyThinkingBlock(partial), '');
  assert.equal(stripEmptyThinkingBlock(EMPTY_THINKING_BLOCK), '');
  assert.equal(stripEmptyThinkingBlock('The capital is Paris.'), 'The capital is Paris.');
  assert.equal(
    stripEmptyThinkingBlock(String.fromCharCode(60) + 'think is not removed'),
    String.fromCharCode(60) + 'think is not removed',
  );
});

test('cleanQuestionAnswer removes numbering and cleans open answers', () => {
  const mcq = { kind: 'mcq', options: [{ letter: 'B', text: 'Mars' }] };
  const open = { kind: 'open', options: [] };
  assert.equal(cleanQuestionAnswer('B. Mars — the text says so.', mcq), 'B. Mars — the text says so.');
  assert.equal(cleanQuestionAnswer('1. B. Mars — the text says so.', mcq), 'B. Mars — the text says so.');
  assert.equal(cleanQuestionAnswer('  Condensation  \n', open), 'Condensation');
  assert.equal(cleanQuestionAnswer('1. chemical — the text says so.', open), 'Chemical — the text says so.');
  assert.equal(cleanQuestionAnswer('A. Oxygen', open), 'Oxygen');
  assert.equal(cleanQuestionAnswer('Unsure.', mcq), 'Unsure');
  assert.equal(cleanQuestionAnswer('unsure', open), 'Unsure');
  assert.equal(cleanQuestionAnswer('1. Unsure.', mcq), 'Unsure');
  assert.equal(cleanQuestionAnswer('   ', open), '');
});

test('formatQuestionLine renumbers deterministically and falls back to Unsure', () => {
  const mcq = { kind: 'mcq', options: [] };
  const open = { kind: 'open', options: [] };
  assert.equal(formatQuestionLine('B. Mars — the text says so.', 0, mcq), '1. B. Mars — the text says so.');
  assert.equal(formatQuestionLine('1. B. Mars — the text says so.', 1, mcq), '2. B. Mars — the text says so.');
  assert.equal(formatQuestionLine('C. Evaporation — the text says so.', 2, mcq), '3. C. Evaporation — the text says so.');
  assert.equal(formatQuestionLine('condensation', 0, open), '1. Condensation');
  assert.equal(formatQuestionLine('', 1, mcq), '2. Unsure');
  assert.equal(formatQuestionLine('Unsure.', 0, mcq), '1. Unsure');
  assert.equal(formatQuestionLine('   ', 0, open), '1. Unsure');
});

test('normalizeMcqAnswer maps option text back to its letter', () => {
  const question = {
    kind: 'mcq',
    text: 'What are female elephants called?',
    options: [
      { letter: 'A', text: 'Nelly' },
      { letter: 'B', text: 'Cows' },
      { letter: 'C', text: 'Horses' },
    ],
  };
  assert.equal(normalizeMcqAnswer('Cows — the term for female elephants', question), 'B. Cows — the term for female elephants');
  assert.equal(normalizeMcqAnswer('B. Cows — the term for female elephants', question), 'B. Cows — the term for female elephants');
  assert.equal(normalizeMcqAnswer('Cows: the term for female elephants', question), 'B. Cows — the term for female elephants');
  assert.equal(normalizeMcqAnswer('Cows', question), 'B. Cows');
  assert.equal(normalizeMcqAnswer('Unsure', question), 'Unsure');
  assert.equal(normalizeMcqAnswer('Something else', question), 'Something else');
  assert.equal(normalizeMcqAnswer('B. Cows — reason', { kind: 'mcq', options: [] }), 'B. Cows — reason');
});

test('formatQuestionLine adds the matched option letter for MCQ text answers', () => {
  const question = {
    kind: 'mcq',
    options: [
      { letter: 'A', text: 'Earth' },
      { letter: 'B', text: 'Mars' },
    ],
  };
  assert.equal(
    formatQuestionLine('Mars — the Red Planet', 0, question),
    '1. B. Mars — the Red Planet',
  );
  assert.equal(
    formatQuestionLine('B. Mars — the Red Planet', 1, question),
    '2. B. Mars — the Red Planet',
  );
  assert.equal(formatQuestionLine('Unsure', 2, question), '3. Unsure');
});

test('normalizeMcqAnswer handles letter-first dash replies and prompt placeholders', () => {
  const question = {
    kind: 'mcq',
    options: [
      { letter: 'A', text: 'True' },
      { letter: 'B', text: 'False' },
    ],
  };
  assert.equal(normalizeMcqAnswer('B — False', question), 'B. False');
  assert.equal(
    normalizeMcqAnswer('B — False — the statement is wrong', question),
    'B. False — the statement is wrong',
  );
  assert.equal(
    normalizeMcqAnswer('B — the statement is wrong', question),
    'B. False — the statement is wrong',
  );
  assert.equal(
    cleanQuestionAnswer('A. Rhino — <3-8 word reason> Rhinos are large.', question),
    'A. Rhino — Rhinos are large.',
  );
});

test('normalizeMcqAnswer strips false page-reference framing from reasons', () => {
  const question = {
    kind: 'mcq',
    options: [
      { letter: 'A', text: 'Bamboo' },
      { letter: 'B', text: 'Fish' },
    ],
  };
  assert.equal(
    normalizeMcqAnswer('A. Bamboo — The text states that pandas mostly eat bamboo', question),
    'A. Bamboo — pandas mostly eat bamboo',
  );
  assert.equal(
    normalizeMcqAnswer('Bamboo — According to the page, pandas mostly eat bamboo', question),
    'A. Bamboo — pandas mostly eat bamboo',
  );
  assert.equal(
    normalizeMcqAnswer('A — The text says pandas mostly eat bamboo', question),
    'A. Bamboo — pandas mostly eat bamboo',
  );
});

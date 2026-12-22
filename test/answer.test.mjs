import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_THINKING_BLOCK,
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

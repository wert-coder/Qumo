import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isFollowUpQuestion,
  lastAskRoute,
  routeAskQuestion,
} from '../src/router.js';

const photosynthesis = {
  text:
    'Photosynthesis Check\n\nPhotosynthesis happens in chloroplasts. ' +
    'It converts light energy into chemical energy. Plants release oxygen during photosynthesis.',
};
const blankPage = { text: 'Example Domain\n\nThis domain is for use in illustrative examples.' };

test('general knowledge and arithmetic route to general even with page text', () => {
  for (const question of [
    'What is the capital of Japan?',
    'Who wrote Hamlet?',
    'What is the boiling point of water?',
    'What is 2 + 2? Answer with just the number.',
  ]) {
    assert.equal(routeAskQuestion(question, photosynthesis), 'general', question);
  }
});

test('page questions and summaries route to page when text is available', () => {
  for (const question of [
    'What gas do plants release?',
    'What is photosynthesis?',
    'Summarize this page.',
    'Give me an overview.',
    'What is the gist?',
    'What does the text say about energy?',
    'Who wrote this?',
    'What website is this?',
    'What is the title of this quiz?',
    'Read what is on the page.',
    'read whats on page',
    "What's on the page?",
    'Show me the page.',
    'Explain the article.',
  ]) {
    assert.equal(routeAskQuestion(question, photosynthesis), 'page', question);
  }
});

test('without page text every Ask question routes to general', () => {
  assert.equal(routeAskQuestion('What is photosynthesis?', null), 'general');
  assert.equal(routeAskQuestion('Summarize this page.', { text: '  ' }), 'general');
});

test('follow-ups keep the route of the latest Ask answer', () => {
  const generalHistory = [
    { role: 'user', content: 'What is the capital of Japan?', mode: 'ask' },
    {
      role: 'assistant',
      content: 'Tokyo.',
      mode: 'ask',
      route: 'general',
    },
  ];
  assert.equal(routeAskQuestion('What river runs through it?', photosynthesis, generalHistory), 'general');

  const pageHistory = [
    { role: 'user', content: 'What gas do plants release?', mode: 'ask' },
    { role: 'assistant', content: 'Oxygen.', mode: 'ask', route: 'page' },
  ];
  assert.equal(routeAskQuestion('Where is it produced?', photosynthesis, pageHistory), 'page');

  assert.equal(lastAskRoute(pageHistory), 'page');
  assert.equal(
    lastAskRoute([
      ...pageHistory,
      { role: 'assistant', content: '1. A. Oxygen', mode: 'auto' },
    ]),
    'page',
  );
  assert.equal(lastAskRoute([]), null);
  assert.equal(lastAskRoute(null), null);
});

test('explicit page signals win over follow-up wording', () => {
  const generalHistory = [
    { role: 'user', content: 'What is the capital of Japan?', mode: 'ask' },
    { role: 'assistant', content: 'Tokyo.', mode: 'ask', route: 'general' },
  ];
  assert.equal(
    routeAskQuestion('What does this page say about it?', photosynthesis, generalHistory),
    'page',
  );
  assert.equal(isFollowUpQuestion('What river runs through it?'), true);
  assert.equal(isFollowUpQuestion('What is the capital of Japan?'), false);
});


test('standalone follow-ups fall back to lexical overlap instead of assuming a page route', () => {
  const text = { text: 'Rivers carry water. The Nile river runs through Egypt and Sudan.' };
  assert.equal(routeAskQuestion('What river runs through it?', text), 'page');
  assert.equal(routeAskQuestion('What river runs through it?', photosynthesis), 'general');
  assert.equal(routeAskQuestion('What is it?', text), 'general');

  const generalHistory = [
    { role: 'user', content: 'What is the capital of Japan?', mode: 'ask' },
    { role: 'assistant', content: 'Tokyo.', mode: 'ask', route: 'general' },
  ];
  assert.equal(routeAskQuestion('What river runs through it?', text, generalHistory), 'general');
});

test('routing shares the plural/e stemmer with chunk selection', () => {
  const text = { text: 'The cache stores recently visited copies of files for speed.' };
  assert.equal(routeAskQuestion('caches', text), 'page');
  const ambiguous = { text: 'Data sits in a cache for quick access.' };
  assert.equal(routeAskQuestion('Where does the cache sit?', ambiguous), 'page');
  assert.equal(routeAskQuestion('Where does the cache sit?', text), 'general');
});

test('curly apostrophes do not break arithmetic or follow-up detection', () => {
  assert.equal(routeAskQuestion('What’s 2 + 2?', photosynthesis), 'general');
  assert.equal(isFollowUpQuestion('What about it?'), true);
});

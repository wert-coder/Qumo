import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractQuestionContext,
  extractQuestions,
  formatQuestionsForPrompt,
  hasReferenceFacts,
  normalizeStructuredQuestions,
  selectQuestionsForMode,
  selectQuestionsForPage,
  stripStructuredQuestions,
} from '../src/questions.js';

const quizText = `Solar System Quiz

The Sun is a star at the center of the solar system. Earth is the third planet from the Sun. Mars is known as the Red Planet because of iron oxide on its surface. Jupiter is the largest planet.

1. Which planet is known as the Red Planet?
A. Earth
B. Mars
C. Jupiter
D. Venus

2. Which planet is the largest?
A. Jupiter
B. Earth
C. Mars
D. Mercury`;

test('extractQuestionContext parses numbered MCQs and keeps only reference prose', () => {
  const context = extractQuestionContext(quizText);
  assert.deepEqual(context.questions, [
    {
      kind: 'mcq',
      text: 'Which planet is known as the Red Planet?',
      options: [
        { letter: 'A', text: 'Earth' },
        { letter: 'B', text: 'Mars' },
        { letter: 'C', text: 'Jupiter' },
        { letter: 'D', text: 'Venus' },
      ],
    },
    {
      kind: 'mcq',
      text: 'Which planet is the largest?',
      options: [
        { letter: 'A', text: 'Jupiter' },
        { letter: 'B', text: 'Earth' },
        { letter: 'C', text: 'Mars' },
        { letter: 'D', text: 'Mercury' },
      ],
    },
  ]);
  assert.match(context.referenceText, /^Solar System Quiz/);
  assert.match(context.referenceText, /Jupiter is the largest planet\./);
  assert.doesNotMatch(context.referenceText, /Which planet is known/);
  assert.doesNotMatch(context.referenceText, /B\. Mars/);
});

test('extractQuestionContext handles inline options, Q prefixes, and parenthesis style', () => {
  const inline = extractQuestions(`1. Which planet is known as the Red Planet? A. Earth B. Mars C. Jupiter D. Venus
2. Which planet is the largest?
A) Jupiter
B) Earth
C) Mars
D) Mercury
Q3: Which planet is third from the Sun?
(A) Earth
(B) Mars`);
  assert.equal(inline.length, 3);
  assert.deepEqual(
    inline[0].options.map((option) => `${option.letter}:${option.text}`),
    ['A:Earth', 'B:Mars', 'C:Jupiter', 'D:Venus'],
  );
  assert.equal(inline[1].text, 'Which planet is the largest?');
  assert.deepEqual(
    inline[1].options.map((option) => `${option.letter}:${option.text}`),
    ['A:Jupiter', 'B:Earth', 'C:Mars', 'D:Mercury'],
  );
  assert.equal(inline[2].options[0].letter, 'A');
  assert.equal(inline[2].options[1].text, 'Mars');
});

test('question extraction ignores numbered headings and incomplete option blocks', () => {
  const text = `1. Introduction
This guide explains the water cycle.

2. What is evaporation?
A. Liquid turning into vapor
B. Vapor turning into ice

3. Conclusion
Thanks for reading.`;
  const context = extractQuestionContext(text);
  assert.equal(context.questions.length, 1);
  assert.equal(context.questions[0].text, 'What is evaporation?');
  assert.match(context.referenceText, /1\. Introduction/);
  assert.match(context.referenceText, /3\. Conclusion/);
  assert.doesNotMatch(context.referenceText, /What is evaporation/);
});

test('mixed pages select MCQs for mcq mode and all questions for auto mode', () => {
  const mixed = `Water Cycle Check

The water cycle moves water through evaporation, condensation, and precipitation. Evaporation turns liquid water into vapor. Condensation turns water vapor into liquid droplets that form clouds.

1. What process turns water vapor into liquid droplets? Answer in one word.
2. Which step turns liquid water into vapor?
A. Condensation
B. Precipitation
C. Evaporation
D. Collection`;
  const all = selectQuestionsForMode(mixed, 'auto');
  assert.equal(all.length, 2);
  assert.equal(all[0].kind, 'open');
  assert.equal(all[1].kind, 'mcq');
  const mcqs = selectQuestionsForMode(mixed, 'mcq');
  assert.equal(mcqs.length, 1);
  assert.equal(mcqs[0].text, 'Which step turns liquid water into vapor?');
  assert.deepEqual(selectQuestionsForMode(mixed, 'ask'), []);
});

test('plain pages have no questions and keep their full text as reference', () => {
  const text = 'Evaporation turns liquid water into vapor. Condensation forms clouds.';
  const context = extractQuestionContext(text);
  assert.deepEqual(context.questions, []);
  assert.equal(context.referenceText, text);
  assert.deepEqual(extractQuestions(''), []);
});

test('a page made only of questions has no reference prose outside them', () => {
  const context = extractQuestionContext(`1. What is 2 + 2?
A. 3
B. 4`);
  assert.equal(context.questions.length, 1);
  assert.equal(context.referenceText, '');
});

test('prose after an option block is not appended to the last option', () => {
  const context = extractQuestionContext(`1. Which step is evaporation?
A. Solid to liquid
B. Liquid to vapor

Evaporation happens when liquid water is heated by the sun.`);
  assert.equal(context.questions.length, 1);
  assert.equal(context.questions[0].options[1].text, 'Liquid to vapor');
  assert.match(context.referenceText, /Evaporation happens when liquid water is heated/);
});

test('options must be sequential and a repeated or skipped letter is ignored', () => {
  const context = extractQuestionContext(`1. Pick one.
A. First
C. Third
B. Second`);
  assert.equal(context.questions.length, 1);
  assert.deepEqual(
    context.questions[0].options.map((option) => option.letter),
    ['A', 'B'],
  );
  assert.equal(context.questions[0].options[1].text, 'Second');
});

test('formatQuestionsForPrompt numbers questions in page order', () => {
  const questions = extractQuestions(quizText);
  assert.equal(
    formatQuestionsForPrompt(questions),
    `1. Which planet is known as the Red Planet?
A. Earth
B. Mars
C. Jupiter
D. Venus

2. Which planet is the largest?
A. Jupiter
B. Earth
C. Mars
D. Mercury`,
  );
  assert.equal(
    formatQuestionsForPrompt([{ kind: 'open', text: 'What is condensation?', options: [] }]),
    '1. What is condensation?',
  );
});

test('structured DOM questions work without numbered text (Google Forms style)', () => {
  const questions = normalizeStructuredQuestions([
    {
      kind: 'mcq',
      text: 'Rabbits are born blind.',
      options: ['True', 'False'],
    },
    {
      text: 'What makes up nearly all (99%) of a Giant Panda Diet?',
      options: [{ text: 'Bamboo' }, { text: 'Strawberries' }, { text: 'Bananas' }],
    },
    {
      text: 'Rabbits are born blind.',
      options: ['Duplicate', 'Ignored'],
    },
    { text: 'Only one option', options: ['Yes'] },
    { text: '', options: ['A', 'B'] },
    null,
    'not an object',
  ]);
  assert.deepEqual(questions, [
    {
      kind: 'mcq',
      text: 'Rabbits are born blind.',
      options: [
        { letter: 'A', text: 'True' },
        { letter: 'B', text: 'False' },
      ],
    },
    {
      kind: 'mcq',
      text: 'What makes up nearly all (99%) of a Giant Panda Diet?',
      options: [
        { letter: 'A', text: 'Bamboo' },
        { letter: 'B', text: 'Strawberries' },
        { letter: 'C', text: 'Bananas' },
      ],
    },
  ]);
  assert.deepEqual(normalizeStructuredQuestions(null), []);
});

test('selectQuestionsForPage prefers structured questions and dedupes text blocks', () => {
  const page = {
    text: `Quiz

1. Which planet is known as the Red Planet?
A. Earth
B. Mars

2. What is the largest planet?
A. Jupiter
B. Earth`,
    questions: [
      { text: 'Which planet is known as the Red Planet?', options: ['Earth', 'Mars'] },
      { text: 'What is the largest planet?', options: ['Jupiter', 'Earth'] },
    ],
  };
  const mcqs = selectQuestionsForPage(page, 'mcq');
  assert.equal(mcqs.length, 2);
  assert.deepEqual(
    mcqs[0].options.map((option) => `${option.letter}:${option.text}`),
    ['A:Earth', 'B:Mars'],
  );
  assert.deepEqual(selectQuestionsForPage(page, 'ask'), []);
  assert.equal(selectQuestionsForPage({ text: page.text, questions: [] }, 'mcq').length, 2);
});

test('stripStructuredQuestions removes form questions, options, and point markers', () => {
  const text = `Science Quiz
See how many you get right!
Rabbits are born blind.
1 point
True
False
Science fact: rabbits are born blind.
What makes up nearly all (99%) of a Giant Panda Diet?
1 point
Bamboo
Strawberries
Bananas
Pandas mostly eat bamboo.`;
  const questions = [
    { text: 'Rabbits are born blind.', options: ['True', 'False'] },
    {
      text: 'What makes up nearly all (99%) of a Giant Panda Diet?',
      options: ['Bamboo', 'Strawberries', 'Bananas'],
    },
  ];
  assert.equal(
    stripStructuredQuestions(text, questions),
    'Science Quiz\nSee how many you get right!\nScience fact: rabbits are born blind.\nPandas mostly eat bamboo.',
  );
  assert.equal(stripStructuredQuestions(text, []), text.trim());
});

test('hasReferenceFacts ignores form chrome but keeps real prose', () => {
  assert.equal(
    hasReferenceFacts(`Science Quiz
See how many you get right!
Sign in to Google to save your progress. Learn more
Name
Your answer
Submit
Clear form
Never submit passwords through Google Forms.
This form was created inside of Example School.`),
    false,
  );
  assert.equal(
    hasReferenceFacts(
      'The Sun is a star at the center of the solar system. Earth is the third planet from the Sun.',
    ),
    true,
  );
  assert.equal(hasReferenceFacts(''), false);
});


test('questions beyond the cap are still stripped from reference prose', () => {
  const blocks = Array.from({ length: 42 }, (_, index) => {
    return `${index + 1}. Question ${index + 1}?\nA. First option\nB. Second option`;
  });
  const context = extractQuestionContext(`Reference fact: water boils at 100 C.\n\n${blocks.join('\n\n')}\n\nTrailing note.`);
  assert.equal(context.questions.length, 40);
  assert.equal(context.questions[0].text, 'Question 1?');
  assert.equal(context.questions[39].text, 'Question 40?');
  assert.match(context.referenceText, /^Reference fact: water boils at 100 C\./);
  assert.match(context.referenceText, /Trailing note\.$/);
  assert.doesNotMatch(context.referenceText, /Question 41|Question 42|First option/);
});

test('MCQ blocks with a single-character prompt are ignored as questions', () => {
  const context = extractQuestionContext('1. -\nA. Alpha\nB. Beta\n\nReal prose stays.');
  assert.deepEqual(context.questions, []);
  assert.match(context.referenceText, /Real prose stays\./);
});

test('hasReferenceFacts keeps short factual prose and drops instructions', () => {
  assert.equal(hasReferenceFacts('The capital of France is Paris.'), true);
  assert.equal(hasReferenceFacts('Water freezes at zero degrees.'), true);
  assert.equal(hasReferenceFacts('Read the passage and answer the questions.'), false);
  assert.equal(hasReferenceFacts('Answer all questions\n10 points'), false);
  assert.equal(hasReferenceFacts('Science Quiz\nName'), false);
});

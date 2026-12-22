import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractQuestionContext,
  extractQuestions,
  formatQuestionsForPrompt,
  selectQuestionsForMode,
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

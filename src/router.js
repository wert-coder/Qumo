// Deterministic routing for Ask questions when page text is available.
// Deciding with small lexical rules is faster and more predictable than asking
// the 1.7B model to classify its own question: page questions stay grounded
// in the page, general knowledge is answered from the model, and follow-ups
// keep the route of the previous Ask answer.

import { stem } from './chunks.js';

const PAGE_NOUNS =
  'page|article|site|website|webpage|post|document|passage|text|paper|report|study|domain|url|tab|blog|essay|chapter|book|story|video|author|writer|publisher|creator|company|organization|product|service|project|repo|repository|quiz|form|survey|worksheet';

const PAGE_SIGNAL_RE = new RegExp(
  `\\b(?:this|the|that)\\s+(?:${PAGE_NOUNS})\\b|` +
    '\\b(?:summarize|summarise|summary|tl;?dr|main idea|main point|key points?|key takeaways?|takeaways?|outline|overview|gist)\\b|' +
    '\\b(?:according to|in this (?:page|article|text|document|post)|on this (?:page|site|website)|from the (?:page|article|text|passage|author|document))\\b|' +
    '\\b(?:does|did)\\s+(?:it|the (?:page|article|text|author|site|website|document))\\s+say\\b|' +
    '\\b(?:who|what)\\s+(?:wrote|made|created|built|published|owns?|runs?)\\s+(?:this|it)\\b|' +
    '\\b(?:what|which)\\s+(?:site|website|webpage|page|domain)\\b|' +
    '\\bthis\\s+(?:page|article|site|website|webpage|post|document|passage|text|tab)\\b|' +
    '\\b(?:read|show|tell|summari[sz]e|quote|explain|describe)\\s+(?:me\\s+)?(?:what(?:\'s|\\s+is|s)?\\s+)?(?:on|in|from)\\s+(?:the\\s+|this\\s+)?(?:page|screen|tab|site|website|webpage|article|document)\\b|' +
    '\\b(?:read|summari[sz]e|quote|explain|describe)\\s+(?:me\\s+)?(?:the\\s+|this\\s+)?(?:page|screen|tab|site|website|webpage|article|document)\\b|' +
    '\\bwhat(?:\'s|\\s+is|s)?\\s+(?:on|in)\\s+(?:the\\s+|this\\s+)?(?:page|screen|tab|site|website|webpage|article|document)\\b',
  'i',
);

const ARITHMETIC_RE =
  /\b(?:what\s+is|what's|whats|calculate|compute|solve|evaluate)\s+(?:the\s+)?[-+\d\s*/().×÷^%]+(?:\?|$|\s)/i;

const FOLLOW_UP_START_RE =
  /^(?:and|but|so|also|then|what about|how about|what else|why|how so|really|ok(?:ay)?)\b/i;
const FOLLOW_UP_PRONOUN_RE =
  /(?:\b(?:it|its|itself|they|them|their|theirs|he|him|his|she|her|hers|that|those|these|there|such)\b|\bthis\b(?!\s+(?:page|article|site|website|webpage|post|document|passage|text|paper|report|study|domain|url|tab|blog|essay|chapter|book|story|video)\b))/i;

const STOPWORDS = new Set(
  (
    'a an the is are was were be been being am do does did done of in on at to for ' +
    'from by with about as into like through after over between out against during ' +
    'without before under around among and or but if then so than that this these ' +
    'those it its itself they them their theirs he him his she her hers we us our ' +
    'you your i me my what which who whom whose when where why how not no yes can ' +
    'could should would will shall may might must have has had having just very ' +
    'more most some any all each every both few many much other such only own same ' +
    'too also please answer briefly short one word sentence tell explain give list ' +
    'name mean means meaning define true false statement following correct question ' +
    'questions'
  ).split(' '),
);

function tokenize(text) {
  const normalized = String(text ?? '')
    .toLowerCase()
    .replace(/['’]s\b/g, '');
  return normalized.match(/[\p{L}\p{N}]+/gu) ?? [];
}

function contentWords(text) {
  return tokenize(text).filter((word) => word.length > 1 && !STOPWORDS.has(word));
}

export function lastAskRoute(history = []) {
  if (!Array.isArray(history)) return null;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const message = history[index];
    if (!message || message.role !== 'assistant' || message.isError) continue;
    if (message.route === 'general' || message.route === 'page') {
      return message.route;
    }
  }
  return null;
}

export function isFollowUpQuestion(question) {
  const text = String(question ?? '').trim();
  if (!text) return false;
  return FOLLOW_UP_START_RE.test(text) || FOLLOW_UP_PRONOUN_RE.test(text);
}

export function routeAskQuestion(question, page, history = []) {
  const text = String(question ?? '')
    .trim()
    .replace(/[’‘]/g, "'");
  if (!page || !String(page.text ?? '').trim()) return 'general';
  if (!text) return 'page';
  if (ARITHMETIC_RE.test(text)) return 'general';
  if (PAGE_SIGNAL_RE.test(text)) return 'page';
  if (isFollowUpQuestion(text)) {
    const previous = lastAskRoute(history);
    if (previous) return previous;
  }

  const words = [...new Set(contentWords(text).map(stem))];
  if (words.length === 0) return 'general';
  const pageWords = new Set(contentWords(page.text).map(stem));
  let overlap = 0;
  for (const word of words) {
    if (pageWords.has(word)) overlap += 1;
  }
  if (overlap >= 2) return 'page';
  if (overlap === 1 && words.length === 1) return 'page';
  return 'general';
}

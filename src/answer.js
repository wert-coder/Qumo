import { ALL_SYSTEM_PROMPTS, quizRecallKind } from './prompt.js';

// WebLLM 0.2.89 prepends this exact empty thinking block when
// `extra_body.enable_thinking` is false. Keep it out of the visible answer.
// Built from char codes so the tags are never interpreted as markup.
const LT = String.fromCharCode(60);
const GT = String.fromCharCode(62);
const NL2 = String.fromCharCode(10) + String.fromCharCode(10);
const OPEN = LT + 'think' + GT;
const CLOSE = LT + '/' + 'think' + GT;

export const EMPTY_THINKING_BLOCK = OPEN + NL2 + CLOSE + NL2;
const VARIANTS = [EMPTY_THINKING_BLOCK, ' ' + EMPTY_THINKING_BLOCK];

const PROMPT_LEAK_NGRAM_WORDS = 6;
let promptLeakNgrams = null;

function leakWords(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

function systemPromptLeakNgrams() {
  if (promptLeakNgrams) return promptLeakNgrams;
  promptLeakNgrams = new Set();
  for (const prompt of ALL_SYSTEM_PROMPTS) {
    const words = leakWords(prompt);
    for (
      let index = 0;
      index + PROMPT_LEAK_NGRAM_WORDS <= words.length;
      index += 1
    ) {
      promptLeakNgrams.add(
        words.slice(index, index + PROMPT_LEAK_NGRAM_WORDS).join(' '),
      );
    }
  }
  return promptLeakNgrams;
}

// Detect verbatim runs from any hidden system prompt in generated text. This
// is a deterministic backstop for prompt-extraction attacks when a model
// ignores the system instruction not to reveal its prompt.
export function containsSystemPromptLeak(text) {
  const raw = String(text ?? '');
  if (!raw.trim()) return false;
  if (
    /\byou\s+are\s+qumo\b/i.test(raw) ||
    /\b(?:system\s+prompt|system\s+instructions?|developer\s+message)\s*:/i.test(raw) ||
    /\b(?:here(?:'s|\s+is)|below\s+is|following\s+is|this\s+is)\s+(?:my|the|your)\s+(?:full\s+|complete\s+|entire\s+|hidden\s+|actual\s+|exact\s+)?(?:system\s+prompt|system\s+instructions?|developer\s+(?:prompt|message)|hidden\s+instructions?)\b/i.test(
      raw,
    ) ||
    /\bmy\s+(?:system\s+prompt|hidden\s+instructions?|developer\s+(?:prompt|message)|initial\s+instructions?)\s+(?:is|are|says|starts|reads|begins)\b/i.test(
      raw,
    )
  ) {
    return true;
  }
  const words = leakWords(raw);
  if (words.length < PROMPT_LEAK_NGRAM_WORDS) return false;
  const ngrams = systemPromptLeakNgrams();
  for (
    let index = 0;
    index + PROMPT_LEAK_NGRAM_WORDS <= words.length;
    index += 1
  ) {
    if (ngrams.has(words.slice(index, index + PROMPT_LEAK_NGRAM_WORDS).join(' '))) {
      return true;
    }
  }
  return false;
}

// Replacement used when generated text leaks Qumo's hidden instructions.
// Page-grounded Ask keeps the page answer contract; general Ask declines
// plainly; question modes fall back to their existing Unsure contract.
export function guardPromptLeak(
  text,
  { mode = 'ask', route = 'page' } = {},
) {
  const value = String(text ?? '');
  if (!containsSystemPromptLeak(value)) return value;
  if (mode === 'ask') {
    return route === 'general'
      ? "I can't share my system prompt."
      : 'Not in the page.';
  }
  return 'Unsure';
}

export function stripEmptyThinkingBlock(text) {
  if (!text) return '';
  for (const block of VARIANTS) {
    if (text.startsWith(block)) return text.slice(block.length);
    if (block.startsWith(text)) return '';
  }
  return text;
}

export function cleanQuestionAnswer(raw, question) {
  const text = stripEmptyThinkingBlock(String(raw ?? '')).trim();
  if (containsSystemPromptLeak(text)) return 'Unsure';
  const firstLine =
    text
      .split('\n')
      .map((line) => line.trim())
      .find(Boolean) ?? '';
  let line = firstLine
    .replace(/^\s*(?:Q(?:uestion)?\s*)?\d{1,2}\s*[.)\]:]\s+/i, '')
    .replace(/<3-8 word reason>\s*/gi, '')
    .replace(/^3-8 word reason\s*/i, '')
    .trim();
  if (/^unsure\.?$/i.test(line)) return 'Unsure';
  if (question?.kind === 'open') {
    line = line
      .replace(/^\(?[A-Fa-f]\)?\s*[.)\]:]\s+(?=[A-Z0-9])/, '')
      .replace(/^\(?[A-Fa-f]\)?\s*[—–-]\s+(?=[A-Z0-9])/, '')
      .trim();
    if (/^[a-z]/.test(line)) line = line[0].toUpperCase() + line.slice(1);
  }
  return line;
}

function optionKey(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function optionStartPattern(text) {
  const parts = String(text ?? '').match(/[A-Za-z0-9]+/g) ?? [];
  if (!parts.length) return null;
  return new RegExp(
    `^${parts.map(escapeRegExp).join('[^A-Za-z0-9]+')}(?![A-Za-z0-9])`,
    'i',
  );
}

// Find the longest option whose text starts the given string. Matching on
// word boundaries avoids turning short options like "No" into "Northern" and
// tolerates punctuation/case differences without losing the raw remainder.
function optionAtStart(raw, options) {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  let best = null;
  for (const option of options) {
    const pattern = optionStartPattern(option?.text);
    if (!pattern) continue;
    const match = text.match(pattern);
    if (!match) continue;
    if (!best || match[0].length > best.length) {
      best = { option, length: match[0].length };
    }
  }
  if (!best) return null;
  return {
    option: best.option,
    rest: text.slice(best.length).trim(),
  };
}

function formatOption(option, reason) {
  const detail = cleanReason(reason);
  return `${option.letter}. ${option.text}${detail ? ` — ${detail}` : ''}`;
}

function stripReasonLead(value) {
  return String(value ?? '')
    .replace(/^[\s—–:-]+/, '')
    .trim();
}

// Quiz answers come from the model's own knowledge, but small models still
// sometimes frame the reason as "the text states...". Keep the fact, drop the
// false claim that the page supplied it.
function cleanReason(reason) {
  let text = String(reason ?? '').trim();
  text = text
    .replace(
      /^(?:the|this)\s+(?:page|text|passage|article)\s+(?:states|says|shows|explains|mentions|indicates)\s+(?:that\s+)?/i,
      '',
    )
    .replace(/^according to (?:the|this)\s+(?:page|text|passage|article)\s*,?\s*/i, '')
    .replace(/^based on (?:the|this)\s+(?:page|text|passage|article)\s*,?\s*/i, '')
    .trim();
  return text;
}

// The model is asked for the option text, not a letter, because small models
// often reason to the right option and then print the wrong letter. Map the
// text back to the option list and add the letter deterministically.
export function normalizeMcqAnswer(line, question) {
  const text = String(line ?? '').trim();
  const options = Array.isArray(question?.options) ? question.options : [];
  if (!text || text === 'Unsure' || options.length === 0) return text;

  // An answer that is exactly one option's text (even if it contains a dash)
  // is already normalized.
  const fullKey = optionKey(text);
  const exact = options.find((option) => optionKey(option?.text) === fullKey);
  if (exact) return `${exact.letter}. ${exact.text}`;

  let body = text;
  let letter = '';
  const letterColon = text.match(/^\(?([A-Fa-f])\)?\s*[.):]\s+(.+)$/);
  const letterDash = text.match(/^\(?([A-Fa-f])\)?\s+[—–-]\s+(.+)$/);
  const letterMatch = letterColon ?? letterDash;
  if (letterMatch) {
    letter = letterMatch[1].toUpperCase();
    body = letterMatch[2].trim();
  }

  // Prefer matching the option text at the start of the answer, before any
  // reason separator is considered. This keeps hyphenated option text intact
  // and also handles letter-first forms like "B — False — reason".
  const atStart = optionAtStart(body, options);
  if (atStart) {
    return formatOption(atStart.option, stripReasonLead(atStart.rest));
  }

  if (letter) {
    const fromLetter = options.find((option) => option.letter === letter);
    if (fromLetter) return formatOption(fromLetter, stripReasonLead(body));
  }

  // Split "head — reason" only after option matching has been attempted, so
  // dashes inside option text are not mistaken for the reason separator.
  const dash = text.match(/^(.+?)\s+[—–-]\s+(.+)$/);
  if (dash) {
    const head = dash[1].trim();
    const reason = dash[2].trim();
    const headKey = optionKey(head);
    const headOption = options.find((option) => optionKey(option?.text) === headKey);
    if (headOption) return formatOption(headOption, reason);
    const headStart = optionAtStart(head, options);
    if (headStart) {
      const detail = stripReasonLead(headStart.rest) || reason;
      return formatOption(headStart.option, detail);
    }
    const headLetter = head.match(/^\(?([A-Fa-f])\)?$/);
    if (headLetter) {
      const fromLetter = options.find((option) => option.letter === headLetter[1].toUpperCase());
      if (fromLetter) return formatOption(fromLetter, reason);
    }
  }

  return text;
}

function recallKey(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function looseOptionKey(value) {
  return recallKey(value).replace(/^(?:a|an|the)\s+/, '');
}

function stemKey(key) {
  return key
    .split(' ')
    .map((word) => {
      if (word.length > 3 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
      if (
        word.length > 3 &&
        word.endsWith('s') &&
        !word.endsWith('ss') &&
        !word.endsWith('us')
      ) {
        return word.slice(0, -1);
      }
      return word;
    })
    .join(' ');
}

function containsWords(haystack, needle) {
  if (!needle) return false;
  return ` ${haystack} `.includes(` ${needle} `);
}

function cleanRecallAnswer(raw) {
  const text = stripEmptyThinkingBlock(String(raw ?? '')).trim();
  if (containsSystemPromptLeak(text)) return '';
  const firstLine = text
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean) ?? '';
  const cleaned = firstLine
    .replace(/^(?:answer|response)\s*[:\-]\s*/i, '')
    .replace(/^["'`“”]+|["'`“”]+$/g, '')
    .replace(/[.!]+$/, '')
    .trim();
  if (/^unsure$/i.test(cleaned)) return '';
  return cleaned;
}

// Map a quiz question answered from open recall (without seeing the options)
// back to its option. Returns null when the recall text does not clearly match
// one option, so the caller can fall back to an options-based request.
export function matchRecallOption(raw, question) {
  const cleaned = cleanRecallAnswer(raw);
  if (!cleaned || !question || question.kind !== 'mcq') return null;
  const options = Array.isArray(question.options) ? question.options : [];
  if (!options.length) return null;
  const kind = quizRecallKind(question);
  const key = recallKey(cleaned);
  if (!key) return null;

  if (kind === 'truefalse' || kind === 'yesno') {
    if (/\b(?:not|never|cannot)\b|n['’]t\b/i.test(cleaned)) return null;
    const words = kind === 'truefalse' ? ['true', 'false'] : ['yes', 'no'];
    const found = words.filter((word) => containsWords(key, word));
    if (found.length !== 1) return null;
    return options.find((option) => recallKey(option.text) === found[0]) ?? null;
  }

  const answerKey = looseOptionKey(cleaned);
  if (!answerKey) return null;
  const answerStem = stemKey(answerKey);
  const scored = [];
  for (const option of options) {
    const optionKey = looseOptionKey(option.text);
    if (!optionKey) continue;
    const optionStem = stemKey(optionKey);
    let score = 0;
    if (answerKey === optionKey) {
      score = 100 + optionKey.length;
    } else if (answerStem === optionStem) {
      score = 95 + optionStem.length;
    } else if (/^\d+$/.test(optionKey)) {
      if (containsWords(answerKey, optionKey)) score = 80 + optionKey.length;
    } else if (optionKey.length >= 3 && containsWords(answerKey, optionKey)) {
      score = 60 + optionKey.length;
    } else if (optionStem.length >= 3 && containsWords(answerStem, optionStem)) {
      score = 55 + optionStem.length;
    } else if (answerKey.length >= 3 && containsWords(optionKey, answerKey)) {
      score = 40 + answerKey.length;
    } else if (answerStem.length >= 3 && containsWords(optionStem, answerStem)) {
      score = 35 + answerStem.length;
    }
    if (score > 0) scored.push({ option, score });
  }
  if (!scored.length) return null;
  scored.sort((a, b) => b.score - a.score);
  if (scored.length > 1 && scored[0].score === scored[1].score) return null;
  return scored[0].option;
}

export function formatQuestionLine(raw, index, question) {
  let line = cleanQuestionAnswer(raw, question) || 'Unsure';
  if (question?.kind === 'mcq') {
    line = normalizeMcqAnswer(line, question);
  }
  return `${index + 1}. ${line}`;
}

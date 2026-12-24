// Extract numbered multiple-choice and short-answer questions from normalized
// page text. This is deliberately conservative: only clearly labelled question
// blocks are returned so MCQ/Auto modes never invent questions on plain pages.
// Question blocks are also removed from the reference text so answer choices
// are never mistaken for page facts.

const MAX_QUESTIONS = 40;
const MAX_TEXT_CHARS = 500;
const MAX_OPTIONS = 6;

const QUESTION_RE = /^\s*(?:Q(?:uestion)?\s*)?(\d{1,3})\s*[\.\):]\s+(.+)$/i;
const PAREN_QUESTION_RE = /^\s*\((\d{1,3})\)\s+(.+)$/;
const BARE_Q_RE = /^\s*Q(?:uestion)?\s*(\d{1,3})\s+(.+)$/i;
const OPTION_RE = /^\s*\(?([A-Fa-f])\s*[\.\):]\s+(.+)$/;
const INLINE_OPTION_RE = /(?:^|\s)\(?([A-Fa-f])[\.\):]\s+/g;
const OPEN_QUESTION_RE =
  /\?|_{2,}|\b(?:fill in the blanks?|short answer|answer in one word|true or false|write the (?:correct )?(?:word|answer))\b/i;

function clean(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TEXT_CHARS);
}

function parseQuestionStart(line) {
  for (const pattern of [QUESTION_RE, PAREN_QUESTION_RE, BARE_Q_RE]) {
    const match = line.match(pattern);
    if (match) return { number: match[1], text: clean(match[2]) };
  }
  return null;
}

function parseInlineOptions(text) {
  const markers = [];
  INLINE_OPTION_RE.lastIndex = 0;
  let match;
  while ((match = INLINE_OPTION_RE.exec(text)) !== null) {
    const letter = match[1].toUpperCase();
    const letterIndex = match.index + match[0].indexOf(match[1]);
    const start = text[letterIndex - 1] === '(' ? letterIndex - 1 : letterIndex;
    markers.push({
      letter,
      start,
      after: match.index + match[0].length,
    });
  }
  if (markers.length < 2 || markers[0].letter !== 'A') return null;

  let expected = 65;
  const chain = [];
  for (const marker of markers) {
    if (marker.letter.charCodeAt(0) === expected) {
      chain.push(marker);
      expected += 1;
    }
  }
  if (chain.length < 2) return null;

  const before = text.slice(0, chain[0].start).replace(/[\s(]+$/, '').trim();
  const options = [];
  for (let index = 0; index < chain.length; index += 1) {
    const marker = chain[index];
    const end = index + 1 < chain.length ? chain[index + 1].start : text.length;
    const optionText = clean(text.slice(marker.after, end).replace(/[\s(]+$/, ''));
    if (!optionText) return null;
    options.push({ letter: marker.letter, text: optionText });
  }
  return { before, options };
}

function isOpenQuestion(text) {
  return text.length >= 4 && OPEN_QUESTION_RE.test(text);
}

export function extractQuestionContext(pageText) {
  const raw = String(pageText ?? '');
  const lines = raw.split('\n');
  const questions = [];
  const removedRanges = [];
  let current = null;

  function flush() {
    if (!current) return;
    const options = current.options;
    const text = current.text;
    let valid = null;
    if (options.length >= 2 && text.trim().length >= 2) {
      const letters = new Set(options.map((option) => option.letter));
      if (letters.size >= 2) {
        valid = {
          kind: 'mcq',
          text,
          options: options.slice(0, MAX_OPTIONS),
        };
      }
    } else if (!options.length && isOpenQuestion(text)) {
      valid = { kind: 'open', text, options: [] };
    }
    if (valid) {
      if (!current.skipped) questions.push(valid);
      removedRanges.push([current.start, current.end]);
    }
    current = null;
  }

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) continue;

    const start = parseQuestionStart(line);
    if (start) {
      flush();
      const inline = parseInlineOptions(start.text);
      current = {
        text: inline ? clean(inline.before) : start.text,
        options: inline ? inline.options : [],
        start: index,
        end: index,
        // Keep scanning after the cap so later question blocks are still
        // stripped from reference prose instead of leaking answer options.
        skipped: questions.length >= MAX_QUESTIONS,
      };
      continue;
    }

    if (!current) continue;

    if (!current.options.length) {
      const inline = parseInlineOptions(line);
      if (inline && !inline.before) {
        current.options = inline.options;
        current.end = index;
        continue;
      }
      const optionMatch = line.match(OPTION_RE);
      if (optionMatch && optionMatch[1].toUpperCase() === 'A') {
        const inlineFirst = parseInlineOptions(line);
        current.options =
          inlineFirst && inlineFirst.options.length >= 2
            ? inlineFirst.options
            : [{ letter: 'A', text: clean(optionMatch[2]) }];
        current.end = index;
        continue;
      }
      if (current.text.length < MAX_TEXT_CHARS) {
        current.text = clean(`${current.text} ${line}`);
        current.end = index;
      }
      continue;
    }

    const optionMatch = line.match(OPTION_RE);
    if (optionMatch) {
      const letter = optionMatch[1].toUpperCase();
      const last = current.options[current.options.length - 1];
      const expected = String.fromCharCode(last.letter.charCodeAt(0) + 1);
      if (letter === expected) {
        const inline = parseInlineOptions(line);
        if (inline && inline.options.length >= 2) {
          current.options.push(...inline.options);
        } else {
          current.options.push({ letter, text: clean(optionMatch[2]) });
        }
        current.end = index;
      }
    }
  }

  flush();

  const removed = new Set();
  for (const [from, to] of removedRanges) {
    for (let index = from; index <= to; index += 1) removed.add(index);
  }
  const referenceText = lines
    .filter((_, index) => !removed.has(index))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    questions,
    referenceText: removedRanges.length ? referenceText : raw.trim(),
  };
}

export function extractQuestions(pageText) {
  return extractQuestionContext(pageText).questions;
}

export function selectQuestionsForMode(pageText, mode) {
  const questions = extractQuestions(pageText);
  if (mode === 'mcq') return questions.filter((question) => question.kind === 'mcq');
  if (mode === 'auto') return questions;
  return [];
}

export function formatQuestionsForPrompt(questions) {
  return questions
    .map((question, index) => {
      const header = `${index + 1}. ${question.text}`;
      if (!question.options.length) return header;
      const options = question.options
        .map((option) => `${option.letter}. ${option.text}`)
        .join('\n');
      return `${header}\n${options}`;
    })
    .join('\n\n');
}

const STRUCTURED_MAX_QUESTIONS = 40;
const STRUCTURED_MAX_OPTIONS = 6;
const STRUCTURED_MAX_CHARS = 500;

function cleanStructured(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, STRUCTURED_MAX_CHARS);
}

function questionKey(text) {
  return cleanStructured(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Validate question objects captured from page DOM controls (for example
// Google Forms radio groups, which have no "1." numbering in the page text).
export function normalizeStructuredQuestions(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (out.length >= STRUCTURED_MAX_QUESTIONS) break;
    if (!item || typeof item !== 'object') continue;
    const text = cleanStructured(item.text);
    if (text.length < 2) continue;
    const kind = item.kind === 'open' ? 'open' : 'mcq';
    const options = [];
    if (kind === 'mcq') {
      if (!Array.isArray(item.options)) continue;
      for (const option of item.options) {
        if (options.length >= STRUCTURED_MAX_OPTIONS) break;
        const optionText = cleanStructured(
          typeof option === 'string' ? option : option?.text,
        );
        if (!optionText) continue;
        const letter = String.fromCharCode(65 + options.length);
        if (options.some((existing) => existing.text.toLowerCase() === optionText.toLowerCase())) {
          continue;
        }
        options.push({ letter, text: optionText });
      }
      if (options.length < 2) continue;
    } else if (Array.isArray(item.options) && item.options.length) {
      continue;
    }
    const key = questionKey(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ kind, text, options });
  }
  return out;
}

export function selectStructuredQuestionsForMode(rawQuestions, mode) {
  const questions = normalizeStructuredQuestions(rawQuestions);
  if (mode === 'mcq') return questions.filter((question) => question.kind === 'mcq');
  if (mode === 'auto') return questions;
  return [];
}

export function mergeQuestions(primary, secondary) {
  const out = [];
  const seen = new Set();
  for (const list of [primary, secondary]) {
    if (!Array.isArray(list)) continue;
    for (const question of list) {
      if (out.length >= MAX_QUESTIONS) return out;
      const key = questionKey(question?.text);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(question);
    }
  }
  return out;
}

// Choose DOM-captured questions first, then fall back to numbered blocks in
// page text. Both kinds of pages are supported, with duplicates removed.
export function selectQuestionsForPage(page, mode) {
  if (mode !== 'mcq' && mode !== 'auto') return [];
  const structured = selectStructuredQuestionsForMode(page?.questions, mode);
  const extracted = selectQuestionsForMode(page?.text ?? '', mode);
  return mergeQuestions(structured, extracted);
}

// Remove lines that belong to DOM-captured questions (question text, option
// labels, and Google Forms "N point(s)" markers) from reference prose.
export function stripStructuredQuestions(text, questions) {
  const raw = String(text ?? '');
  if (!Array.isArray(questions) || !questions.length) return raw.trim();
  const drop = new Set();
  for (const question of questions) {
    const textKey = questionKey(question?.text);
    if (textKey) drop.add(textKey);
    for (const option of question?.options ?? []) {
      const optionKey = questionKey(
        typeof option === 'string' ? option : option?.text,
      );
      if (optionKey) drop.add(optionKey);
    }
  }
  const lines = raw.split('\n');
  const kept = lines.filter((line) => {
    const trimmed = line.trim();
    if (!trimmed) return true;
    if (/^\d+\s+points?$/i.test(trimmed)) return false;
    return !drop.has(questionKey(trimmed));
  });
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Decide whether stripped reference text contains real prose facts or only
// page chrome (form title, instructions, sign-in notices, buttons). Quiz pages
// with no facts use the model's own knowledge instead of guessing from chrome.
export function hasReferenceFacts(text) {
  const chrome = [
    /^sign in to google/i,
    /^never submit passwords/i,
    /^this form was created/i,
    /^does this form look suspicious/i,
    /^see how many you get right/i,
    /^(submit|clear form|forms|help and feedback|your answer|name|required|page \d+)$/i,
    /^all responses will be/i,
    /^(?:read|answer|choose|select|solve)\b.*\b(?:questions?|answers?|passage|options?)\b/i,
    /^answer all questions/i,
    /^\d+\s+points?$/i,
  ];
  const kept = String(text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !chrome.some((pattern) => pattern.test(line)));
  const words = kept.join(' ').match(/[A-Za-z0-9][A-Za-z0-9'’.-]*/g) ?? [];
  // Short factual prose ("The capital of France is Paris.") still counts;
  // form titles and instructions ("Science Quiz") fall below this bar.
  return words.length >= 4;
}

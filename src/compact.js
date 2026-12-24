// Pure helpers for icon-only ("compact") MCQ mode. The background service
// worker uses these to parse streamed answers and describe the toolbar icon,
// badge, and tooltip. Nothing here touches extension APIs so it can be tested
// directly in Node.

export const COMPACT_MODE_KEY = 'compactMode';
export const COMPACT_SESSIONS_KEY = 'qumo.compact.sessions.v1';

export const COMPACT_LETTERS = Object.freeze(['A', 'B', 'C', 'D', 'E', 'F']);

export const DEFAULT_ACTION_ICON = Object.freeze({
  16: 'icons/icon-16.png',
  32: 'icons/icon-32.png',
  48: 'icons/icon-48.png',
  128: 'icons/icon-128.png',
});

const BADGE_BACKGROUND = '#18181b';
const BADGE_ERROR_BACKGROUND = '#b91c1c';
const BADGE_TEXT = '#ffffff';

export function compactIconPath(letter) {
  const key =
    typeof letter === 'string' && /^[A-Fa-f]$/.test(letter)
      ? letter.toLowerCase()
      : 'q';
  return {
    16: `icons/compact/${key}-16.png`,
    32: `icons/compact/${key}-32.png`,
  };
}

function parseCompactLine(raw) {
  const line = String(raw ?? '').trim();
  const match = line.match(/^(\d{1,2})[.)]\s+(.+)$/);
  if (!match) return null;
  const number = Number(match[1]);
  if (!Number.isInteger(number) || number < 1 || number > 40) return null;
  const body = match[2].trim();
  if (!body) return null;

  let head = body;
  let reason = '';
  const separator = body.indexOf(' — ');
  if (separator !== -1) {
    head = body.slice(0, separator).trim();
    reason = body.slice(separator + 3).trim();
  }

  let letter = '?';
  let text = head;
  const mcq = head.match(/^([A-Fa-f])\.\s+(.+)$/);
  if (mcq) {
    letter = mcq[1].toUpperCase();
    text = mcq[2].trim();
  } else if (/^unsure\.?$/i.test(head)) {
    text = 'Unsure';
  }

  const summary =
    letter === '?'
      ? `${text}${reason ? ` — ${reason}` : ''}`
      : `${letter}. ${text}${reason ? ` — ${reason}` : ''}`;
  return {
    number,
    letter,
    text,
    reason,
    summary,
    line: `${number}. ${body}`,
  };
}

// Parse lines shaped like "1. A. Mercury — closest to the Sun" or
// "2. Unsure". With complete=false, the last (possibly still-streaming) line is
// ignored so the icon only reflects finished answers.
export function parseCompactAnswers(text, { complete = true } = {}) {
  const lines = String(text ?? '').split('\n');
  const candidates = complete ? lines : lines.slice(0, -1);
  const byNumber = new Map();
  for (const line of candidates) {
    const parsed = parseCompactLine(line);
    if (parsed) byNumber.set(parsed.number, parsed);
  }
  return [...byNumber.values()].sort((a, b) => a.number - b.number);
}

// Keep streamed answers when a later thread snapshot is shorter (chat messages
// are capped at 4,000 stored characters, which can clip a long quiz).
export function mergeCompactAnswers(existing, incoming) {
  const byNumber = new Map();
  for (const item of Array.isArray(existing) ? existing : []) {
    if (item && Number.isInteger(item.number)) byNumber.set(item.number, item);
  }
  for (const item of Array.isArray(incoming) ? incoming : []) {
    if (item && Number.isInteger(item.number) && !byNumber.has(item.number)) {
      byNumber.set(item.number, item);
    }
  }
  return [...byNumber.values()].sort((a, b) => a.number - b.number);
}

export function clampCompactIndex(index, length) {
  if (!Number.isFinite(length) || length <= 0) return 0;
  const value = Number.isFinite(index) ? Math.trunc(index) : 0;
  return Math.min(Math.max(0, value), length - 1);
}

export function nextCompactIndex(index, length, step = 1) {
  if (!Number.isFinite(length) || length <= 0) return 0;
  const value = Number.isFinite(index) ? Math.trunc(index) : 0;
  const delta = Number.isFinite(step) ? Math.trunc(step) : 1;
  return ((value + delta) % length + length) % length;
}

export function findLatestCompactAssistant(messages, contextKey) {
  if (!Array.isArray(messages) || !contextKey) return null;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (
      message?.role === 'assistant' &&
      message.mode === 'mcq' &&
      message.contextKey === contextKey &&
      message.stopped !== true &&
      typeof message.content === 'string' &&
      message.content.trim()
    ) {
      return message;
    }
  }
  return null;
}

function shorten(text, maxChars) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (value.length <= maxChars) return value;
  return `${value.slice(0, maxChars - 1).trimEnd()}…`;
}

function answerLabel(answer) {
  if (!answer) return '';
  if (answer.letter && answer.letter !== '?') {
    return `${answer.letter}. ${answer.text}${answer.reason ? ` — ${answer.reason}` : ''}`;
  }
  return `${answer.text}${answer.reason ? ` — ${answer.reason}` : ''}`;
}

// Turn a stored compact session into what the toolbar should show. Letter
// variants are used when an answer is known; no letter keeps the Qumo icon.
export function describeCompactState(state) {
  const hint = 'click: next · [ / ]: prev/next';
  if (!state) {
    return {
      letter: '',
      iconLetter: '',
      badge: '',
      badgeBackground: BADGE_BACKGROUND,
      badgeTextColor: BADGE_TEXT,
      title: `Qumo — click for MCQ answers · ${hint}`,
      empty: false,
      error: false,
    };
  }

  const answers = Array.isArray(state.answers) ? state.answers : [];
  const total = Math.max(Number(state.total) || 0, answers.length);

  if (state.status === 'error') {
    return {
      letter: '?',
      iconLetter: '?',
      badge: '!',
      badgeBackground: BADGE_ERROR_BACKGROUND,
      badgeTextColor: BADGE_TEXT,
      title: shorten(`Qumo — ${state.message || 'Could not answer this page.'}`, 240),
      empty: false,
      error: true,
    };
  }

  if (state.status === 'working') {
    if (!answers.length) {
      return {
        letter: '',
        iconLetter: '',
        badge: '…',
        badgeBackground: BADGE_BACKGROUND,
        badgeTextColor: BADGE_TEXT,
        title: `Qumo — ${shorten(state.detail || 'Solving MCQs on this page…', 140)}`,
        empty: false,
        error: false,
      };
    }
    const index = clampCompactIndex(state.index, answers.length);
    const current = answers[index];
    const position =
      state.total && state.total > answers.length
        ? `Q${current.number}/${state.total} · solving ${answers.length}/${state.total}`
        : `Q${current.number}/${total}`;
    return {
      letter: current.letter,
      iconLetter: current.letter,
      badge: String(current.number),
      badgeBackground: BADGE_BACKGROUND,
      badgeTextColor: BADGE_TEXT,
      title: shorten(`Qumo — ${position}: ${answerLabel(current)} · ${hint}`, 300),
      empty: false,
      error: false,
    };
  }

  if (!answers.length) {
    return {
      letter: '?',
      iconLetter: '?',
      badge: '0',
      badgeBackground: BADGE_BACKGROUND,
      badgeTextColor: BADGE_TEXT,
      title: 'Qumo — no MCQs found on this page.',
      empty: true,
      error: false,
    };
  }

  const index = clampCompactIndex(state.index, answers.length);
  const current = answers[index];
  const position = `Q${current.number}/${total || answers.length}`;
  return {
    letter: current.letter,
    iconLetter: current.letter,
    badge: String(current.number),
    badgeBackground: BADGE_BACKGROUND,
    badgeTextColor: BADGE_TEXT,
    title: shorten(`Qumo — ${position}: ${answerLabel(current)} · ${hint}`, 300),
    empty: false,
    error: false,
  };
}

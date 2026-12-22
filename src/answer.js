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
  const firstLine =
    text
      .split('\n')
      .map((line) => line.trim())
      .find(Boolean) ?? '';
  let line = firstLine
    .replace(/^\s*(?:Q(?:uestion)?\s*)?1\s*[.)\]:]\s*/i, '')
    .trim();
  if (/^unsure\.?$/i.test(line)) return 'Unsure';
  if (question?.kind === 'open') {
    line = line.replace(/^\(?[A-Fa-f]\s*[.)\]:]\s+/, '').trim();
    if (/^[a-z]/.test(line)) line = line[0].toUpperCase() + line.slice(1);
  }
  return line;
}

export function formatQuestionLine(raw, index, question) {
  const line = cleanQuestionAnswer(raw, question) || 'Unsure';
  return `${index + 1}. ${line}`;
}

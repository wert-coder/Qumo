// Long-page chunking helpers. Page text is captured up to a raw transport cap,
// then split into model-sized chunks. Ask selects relevant chunks or scans them
// for an answer, summaries are mapped and combined, and MCQ/Auto pick the
// chunks relevant to each question. Everything here is pure for unit tests.

export const CHUNK_CHARS = 8000;
const MAX_SELECTED_CHUNKS = 3;

const SUMMARY_REQUEST_RE =
  /\b(?:summar(?:ize|ise|y|izing|ising)|tl;?dr)\b|\bwhat(?:'s|’s| is| are)?\s+(?:the\s+)?(?:overview|outline|gist|summary|takeaways?|main\s+(?:idea|point|points|message|takeaways?)|key\s+(?:points?|takeaways?|ideas?|facts?))\b|\bwhat(?:'s|’s| is| are)?\s+(?:this|the)\s+(?:page|article|document|text|post|site|website)\s+about\b|\b(?:main\s+(?:idea|point|points|message|takeaways?)|key\s+(?:points?|takeaways?|ideas?|facts?))\b|\b(?:give|list|provide|share|write|show)\s+(?:me\s+)?(?:an?\s+|the\s+)?(?:overview|outline|summary|gist|takeaways?)\b|^(?:overview|outline|gist)\b/i;

export function isSummaryRequest(question) {
  return SUMMARY_REQUEST_RE.test(String(question ?? ''));
}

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

// Light plural/silent-e stemmer shared with Ask routing and chunk ranking.
// It intentionally maps singular and plural forms to the same key
// (`cache`/`caches` -> `cach`, `movie`/`movies` -> `movy`).
export function stem(word) {
  const raw = String(word ?? '');
  let stemmed = raw;
  if (stemmed.length > 4 && stemmed.endsWith('ies')) {
    stemmed = `${stemmed.slice(0, -3)}y`;
  } else if (stemmed.length > 4 && /(?:s|x|z|ch|sh)es$/.test(stemmed)) {
    stemmed = stemmed.slice(0, -2);
  } else if (stemmed.length > 4 && stemmed.endsWith('ie')) {
    stemmed = `${stemmed.slice(0, -2)}y`;
  } else if (
    stemmed.length > 3 &&
    stemmed.endsWith('s') &&
    !stemmed.endsWith('ss') &&
    !stemmed.endsWith('us') &&
    !stemmed.endsWith('is')
  ) {
    stemmed = stemmed.slice(0, -1);
  }
  if (stemmed.length >= 3 && stemmed.endsWith('e') && !stemmed.endsWith('ee')) {
    stemmed = stemmed.slice(0, -1);
  }
  return stemmed || raw;
}

function tokenize(text) {
  const normalized = String(text ?? '')
    .toLowerCase()
    .replace(/['’]s\b/g, '');
  return normalized.match(/[\p{L}\p{N}]+/gu) ?? [];
}

function queryTerms(text) {
  return [
    ...new Set(
      tokenize(text)
        .filter((word) => word.length > 1 && !STOPWORDS.has(word))
        .map(stem),
    ),
  ];
}

function findBreak(text, maxChars) {
  const window = text.slice(0, maxChars);
  const minUseful = Math.max(1, Math.floor(maxChars * 0.45));
  for (const separator of ['\n\n', '\n']) {
    const index = window.lastIndexOf(separator);
    if (index >= minUseful) return index;
  }
  let lastSentence = -1;
  const sentenceRe = /[.!?]["')\]]?(?=\s)/g;
  let match;
  while ((match = sentenceRe.exec(window)) !== null) {
    lastSentence = match.index + match[0].length;
  }
  if (lastSentence >= minUseful) return lastSentence;
  const lastSpace = window.lastIndexOf(' ');
  if (lastSpace >= minUseful) return lastSpace;
  return maxChars;
}

// Split normalized page text into ordered chunks no longer than maxChars.
// Prefer paragraph, line, sentence, then word boundaries; fall back to a hard
// cut for unbroken strings.
export function splitIntoChunks(text, maxChars = CHUNK_CHARS) {
  const raw = String(text ?? '');
  const limit =
    Number.isFinite(maxChars) && Math.floor(maxChars) >= 1
      ? Math.floor(maxChars)
      : CHUNK_CHARS;
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.length <= limit) return [trimmed];
  const chunks = [];
  let start = 0;
  while (start < raw.length) {
    while (start < raw.length && /\s/.test(raw[start])) start += 1;
    if (start >= raw.length) break;
    const remaining = raw.length - start;
    if (remaining <= limit) {
      const tail = raw.slice(start).trim();
      if (tail) chunks.push(tail);
      break;
    }
    const slice = raw.slice(start);
    let end = findBreak(slice, limit);
    if (!Number.isFinite(end) || end < 1) end = Math.min(limit, slice.length);
    end = Math.min(Math.max(1, Math.floor(end)), limit);
    let piece = raw.slice(start, start + end).trim();
    if (!piece) {
      // Defensive fallback for unexpected whitespace-only slices.
      end = Math.min(limit, slice.length);
      piece = raw.slice(start, start + end);
    }
    if (piece) chunks.push(piece);
    start += end;
  }
  return chunks;
}

function scoreChunk(chunk, terms) {
  const frequencies = new Map();
  for (const token of tokenize(chunk)) {
    const key = stem(token);
    frequencies.set(key, (frequencies.get(key) ?? 0) + 1);
  }
  let score = 0;
  for (const term of terms) {
    const count = frequencies.get(term) ?? 0;
    if (!count) continue;
    score += 1 + Math.min(count - 1, 3) * 0.25;
  }
  return score;
}

// Rank chunks by query-term overlap and return the best chunks (in page order)
// that fit within maxChars. `partial` is true whenever some chunks were left
// out, including when no chunk matched the query.
export function selectRelevantChunks(
  chunks,
  query,
  { maxChars = CHUNK_CHARS, maxChunks = MAX_SELECTED_CHUNKS } = {},
) {
  const list = Array.isArray(chunks) ? chunks.map((chunk) => String(chunk ?? '')) : [];
  if (list.length === 0) {
    return { indices: [], chunks: [], text: '', partial: false };
  }
  if (list.length === 1) {
    return { indices: [0], chunks: [list[0]], text: list[0], partial: false };
  }
  const terms = queryTerms(query);
  if (terms.length === 0) {
    return { indices: [], chunks: [], text: '', partial: true };
  }
  const ranked = list
    .map((chunk, index) => ({ index, score: scoreChunk(chunk, terms) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const picked = [];
  let total = 0;
  for (const item of ranked) {
    if (picked.length >= maxChunks) break;
    const length = list[item.index].length;
    const separator = picked.length ? 2 : 0;
    if (total + separator + length > maxChars) continue;
    picked.push(item.index);
    total += separator + length;
  }
  picked.sort((a, b) => a - b);
  const selected = picked.map((index) => list[index]);
  return {
    indices: picked,
    chunks: selected,
    text: selected.join('\n\n'),
    partial: picked.length < list.length,
  };
}

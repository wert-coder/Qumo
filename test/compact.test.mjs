import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_ACTION_ICON,
  clampCompactIndex,
  compactIconPath,
  describeCompactState,
  findLatestCompactAssistant,
  mergeCompactAnswers,
  nextCompactIndex,
  parseCompactAnswers,
} from '../src/compact.js';

test('parseCompactAnswers reads formatted MCQ lines, Unsure, and labels', () => {
  const answers = parseCompactAnswers(
    [
      '1. A. Mercury — closest planet to the Sun',
      '2. C. Carbon dioxide — plants absorb it for photosynthesis',
      '3. Unsure',
      '4. Not in the page.',
      'junk line',
      '55. A. Out of range',
      '6. B. False — not actually true',
    ].join('\r\n'),
  );
  assert.deepEqual(
    answers.map((answer) => ({
      number: answer.number,
      letter: answer.letter,
      text: answer.text,
      reason: answer.reason,
      summary: answer.summary,
    })),
    [
      {
        number: 1,
        letter: 'A',
        text: 'Mercury',
        reason: 'closest planet to the Sun',
        summary: 'A. Mercury — closest planet to the Sun',
      },
      {
        number: 2,
        letter: 'C',
        text: 'Carbon dioxide',
        reason: 'plants absorb it for photosynthesis',
        summary: 'C. Carbon dioxide — plants absorb it for photosynthesis',
      },
      { number: 3, letter: '?', text: 'Unsure', reason: '', summary: 'Unsure' },
      {
        number: 4,
        letter: '?',
        text: 'Not in the page.',
        reason: '',
        summary: 'Not in the page.',
      },
      {
        number: 6,
        letter: 'B',
        text: 'False',
        reason: 'not actually true',
        summary: 'B. False — not actually true',
      },
    ],
  );
  assert.equal(answers[0].line, '1. A. Mercury — closest planet to the Sun');
});

test('parseCompactAnswers ignores a streaming last line unless complete', () => {
  const text = '1. A. Mercury — closest\n2. C. Carbon diox';
  assert.deepEqual(
    parseCompactAnswers(text, { complete: false }).map((answer) => answer.number),
    [1],
  );
  assert.deepEqual(
    parseCompactAnswers(text, { complete: true }).map((answer) => answer.text),
    ['Mercury', 'Carbon diox'],
  );
  assert.deepEqual(parseCompactAnswers(''), []);
  assert.deepEqual(parseCompactAnswers('1. A. Incomplete', { complete: false }), []);
});

test('mergeCompactAnswers fills missing answers without replacing streamed ones', () => {
  const streamed = parseCompactAnswers(
    '1. A. Mercury — closest planet\n2. C. Carbon dioxide — taken in by plants',
  );
  const clipped = parseCompactAnswers('1. A. Mer');
  const merged = mergeCompactAnswers(streamed, clipped);
  assert.deepEqual(merged.map((answer) => answer.summary), [
    'A. Mercury — closest planet',
    'C. Carbon dioxide — taken in by plants',
  ]);
  const extended = mergeCompactAnswers(streamed, parseCompactAnswers('3. D. Pacific'));
  assert.deepEqual(extended.map((answer) => answer.number), [1, 2, 3]);
  assert.deepEqual(mergeCompactAnswers(null, streamed), streamed);
});

test('compact navigation clamps and wraps indexes', () => {
  assert.equal(clampCompactIndex(-2, 4), 0);
  assert.equal(clampCompactIndex(9, 4), 3);
  assert.equal(clampCompactIndex(1, 0), 0);
  assert.equal(clampCompactIndex(Number.NaN, 4), 0);
  assert.equal(nextCompactIndex(0, 3, 1), 1);
  assert.equal(nextCompactIndex(2, 3, 1), 0);
  assert.equal(nextCompactIndex(0, 3, -1), 2);
  assert.equal(nextCompactIndex(1, 0, 1), 0);
  assert.equal(nextCompactIndex(1, 3, 0), 1);
});

test('icon paths cover letters A-F, question mark fallback, and default Qumo icons', () => {
  for (const letter of ['A', 'b', 'C', 'd', 'E', 'f']) {
    const key = letter.toLowerCase();
    assert.deepEqual(compactIconPath(letter), {
      16: `icons/compact/${key}-16.png`,
      32: `icons/compact/${key}-32.png`,
    });
  }
  assert.deepEqual(compactIconPath('?'), {
    16: 'icons/compact/q-16.png',
    32: 'icons/compact/q-32.png',
  });
  assert.deepEqual(compactIconPath(''), compactIconPath('?'));
  assert.deepEqual(compactIconPath('Z'), compactIconPath('?'));
  assert.deepEqual(DEFAULT_ACTION_ICON, {
    16: 'icons/icon-16.png',
    32: 'icons/icon-32.png',
    48: 'icons/icon-48.png',
    128: 'icons/icon-128.png',
  });
});

test('findLatestCompactAssistant matches mode, context, and role', () => {
  const messages = [
    { role: 'assistant', mode: 'mcq', contextKey: 'page:a:1', content: '1. A. Old', ts: 1 },
    { role: 'user', mode: 'mcq', contextKey: 'page:a:1', content: 'Answer the MCQs', ts: 2 },
    { role: 'assistant', mode: 'mcq', contextKey: 'page:b:2', content: '1. B. Other', ts: 3 },
    { role: 'assistant', mode: 'ask', contextKey: 'page:a:1', content: 'Answer', ts: 4 },
    { role: 'assistant', mode: 'mcq', contextKey: 'page:a:1', content: '1. C. New', ts: 5 },
  ];
  assert.equal(
    findLatestCompactAssistant(messages, 'page:a:1').content,
    '1. C. New',
  );
  assert.equal(findLatestCompactAssistant(messages, 'page:missing:0'), null);
  assert.equal(findLatestCompactAssistant(null, 'page:a:1'), null);
  assert.equal(
    findLatestCompactAssistant(
      [
        ...messages,
        {
          role: 'assistant',
          mode: 'mcq',
          contextKey: 'page:a:1',
          content: '1. D. Partial',
          stopped: true,
          ts: 6,
        },
      ],
      'page:a:1',
    ).content,
    '1. C. New',
    'stopped partial answers must not replace the completed answer',
  );
});

test('describeCompactState describes loading, answers, empty, and error states', () => {
  const none = describeCompactState(null);
  assert.equal(none.iconLetter, '');
  assert.equal(none.badge, '');
  assert.match(none.title, /click for MCQ answers/);

  const loading = describeCompactState({
    status: 'working',
    answers: [],
    detail: 'Preparing model 42%…',
  });
  assert.equal(loading.iconLetter, '');
  assert.equal(loading.badge, '…');
  assert.equal(loading.title, 'Qumo — Preparing model 42%…');

  const solving = describeCompactState({
    status: 'working',
    answers: parseCompactAnswers('1. A. Mercury — closest planet'),
    total: 3,
    index: 0,
  });
  assert.equal(solving.iconLetter, 'A');
  assert.equal(solving.badge, '1');
  assert.match(solving.title, /Q1\/3 · solving 1\/3: A\. Mercury — closest planet/);
  assert.match(solving.title, /click: next · \[ \/ \]: prev\/next/);

  const ready = describeCompactState({
    status: 'ready',
    answers: parseCompactAnswers('1. A. Mercury — closest\n2. C. Carbon dioxide'),
    total: 3,
    index: 1,
  });
  assert.equal(ready.iconLetter, 'C');
  assert.equal(ready.badge, '2');
  assert.match(ready.title, /Q2\/3: C\. Carbon dioxide/);

  const wrapped = describeCompactState({
    status: 'ready',
    answers: parseCompactAnswers('1. A. Mercury\n2. C. Carbon dioxide'),
    index: 0,
  });
  assert.equal(wrapped.badge, '1');
  assert.match(wrapped.title, /Q1\/2/);

  const unsure = describeCompactState({
    status: 'ready',
    answers: parseCompactAnswers('1. Unsure'),
    index: 0,
  });
  assert.equal(unsure.iconLetter, '?');
  assert.equal(unsure.badge, '1');
  assert.match(unsure.title, /Q1\/1: Unsure/);

  const empty = describeCompactState({
    status: 'ready',
    answers: [],
    total: 0,
  });
  assert.equal(empty.iconLetter, '?');
  assert.equal(empty.badge, '0');
  assert.equal(empty.empty, true);
  assert.equal(empty.title, 'Qumo — no MCQs found on this page.');

  const error = describeCompactState({
    status: 'error',
    message: "Can't read this page.",
  });
  assert.equal(error.iconLetter, '?');
  assert.equal(error.badge, '!');
  assert.equal(error.error, true);
  assert.equal(error.badgeBackground, '#b91c1c');
  assert.match(error.title, /Can't read this page/);
});

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSource = (file) => readFile(path.join(ROOT, 'src', file), 'utf8');

test('compact key listener is self-contained when serialized by executeScript', async () => {
  const source = await readSource('background.js');
  const start = source.indexOf('function installCompactKeyListener() {');
  const end = source.indexOf('\n}\n\nasync function injectCompactKeys', start);
  assert.ok(start >= 0 && end > start, 'listener function found');
  const listenerSource = source.slice(start, end + 2);
  const install = new Function(`return (${listenerSource});`)();

  const listeners = [];
  const messages = [];
  const previousWindow = globalThis.window;
  const previousChrome = globalThis.chrome;
  delete globalThis.__qumoCompactKeyState;
  try {
    globalThis.window = {
      addEventListener(type, listener) {
        if (type === 'keydown') listeners.push(listener);
      },
    };
    globalThis.chrome = {
      runtime: {
        onMessage: { addListener() {} },
        sendMessage(message) {
          messages.push(message);
        },
      },
    };
    install();
    assert.equal(listeners.length, 1);
    const keydown = listeners[0];
    const event = (overrides = {}) => ({
      isTrusted: true,
      defaultPrevented: false,
      isComposing: false,
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      key: '[',
      code: 'BracketLeft',
      target: null,
      composedPath: () => [],
      prevented: false,
      preventDefault() {
        this.prevented = true;
      },
      stopPropagation() {},
      ...overrides,
    });

    const prev = event();
    keydown(prev);
    assert.deepEqual(messages.at(-1), { type: 'qumo-compact-nav', action: 'prev' });
    assert.equal(prev.prevented, true);

    keydown(event({ isTrusted: false, key: ']', code: 'BracketRight' }));
    keydown(event({ key: ']', code: 'BracketRight', shiftKey: true }));
    keydown(
      event({
        key: ']',
        code: 'BracketRight',
        target: { nodeType: 1, tagName: 'INPUT' },
      }),
    );
    keydown(
      event({
        key: ']',
        code: 'BracketRight',
        composedPath: () => [{ nodeType: 1, tagName: 'TEXTAREA' }],
      }),
    );
    assert.equal(messages.length, 1);

    keydown(event({ key: 'Unidentified', code: 'BracketRight' }));
    assert.deepEqual(messages.at(-1), { type: 'qumo-compact-nav', action: 'next' });
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    if (previousChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = previousChrome;
    delete globalThis.__qumoCompactKeyState;
  }
});

test('background worker switches the popup off and paints only per-tab toolbar state', async () => {
  const source = await readSource('background.js');
  const offscreen = await readSource('offscreen.js');
  assert.match(
    source,
    /chrome\.action\.setPopup\(\{ popup: compactMode \? '' : 'popup\.html' \}\)/,
  );
  assert.match(source, /chrome\.action\.onClicked\.addListener/);
  assert.match(source, /chrome\.commands\.onCommand\.addListener/);
  assert.match(source, /command === OPEN_POPUP_COMMAND/);
  assert.match(source, /handleOpenPopupCommand/);
  assert.match(source, /chrome\.action\.openPopup\(\)/);
  assert.match(source, /chrome\.action\.setIcon\(\{ tabId, path: iconForView\(view\) \}\)/);
  assert.match(source, /chrome\.action\.setBadgeText\(\{ tabId, text: view\.badge \|\| '' \}\)/);
  assert.match(source, /chrome\.action\.setTitle\(\{ tabId, title: view\.title \}\)/);
  assert.match(source, /captureTabPage\(tab, chrome\.scripting\)/);
  assert.match(source, /chrome\.storage\.session/);
  assert.match(source, /type: 'qumo-compact-nav'/);
  assert.match(source, /type: 'qumo-compact-keys'/);
  assert.match(source, /__qumoCompactKeyState/);
  assert.match(source, /state\.enabled = false|state\.enabled = Boolean\(message\.enabled\)/);
  assert.match(source, /if \(!event\.isTrusted\) return;/);
  assert.match(source, /const renderQueues = new Map\(\);/);
  assert.match(source, /function enqueueRender\(tabId, task\)/);
  assert.match(source, /previous\.then\(task, task\)/);
  assert.match(source, /if \(lastRendered\.get\(tabId\) === signature\) lastRendered\.delete\(tabId\)/);
  assert.match(source, /lastRendered\.delete\(tabId\);[^}]*chrome\.action\.setIcon\(\{ tabId, path: DEFAULT_ACTION_ICON \}\)/);
  assert.match(source, /notifyAllTabsCompactKeys\(false\)/);
  assert.match(source, /const run = compactModeQueue\.then/);
  assert.match(source, /path\.some\(isEditable\) \|\| isEditable\(event\.target\)/);
  assert.match(source, /if \(event\.shiftKey \|\| event\.ctrlKey \|\| event\.metaKey \|\| event\.altKey\) return;/);
  assert.match(source, /event\.composedPath\(\)/);
  assert.match(source, /if \(event\.key === '\['\) action = 'prev';/);
  assert.match(source, /else if \(event\.key === '\]'\) action = 'next';/);
  assert.match(source, /event\.key === 'Unidentified' \|\| event\.key === ''/);
  assert.match(source, /if \(event\.code === 'BracketLeft'\) action = 'prev';/);
  assert.match(source, /else if \(event\.code === 'BracketRight'\) action = 'next';/);
  assert.match(source, /message\.action === 'prev' \? -1 : message\.action === 'next' \? 1 : 0/);
  assert.match(source, /func: installCompactKeyListener/);
  const topFrameAt = source.indexOf('target: { tabId },');
  const allFramesAt = source.indexOf('target: { tabId, allFrames: true }');
  assert.ok(topFrameAt > 0 && allFramesAt > topFrameAt, 'top frame is scripted first');
  assert.match(source, /chrome\.tabs\.sendMessage\(tabId, \{/);
  assert.match(source, /type: 'qumo-compact-keys',\s*enabled/);
  assert.match(source, /No tab with id/);
  assert.match(source, /mode: 'mcq'/);
  assert.match(source, /api-key-missing/);
  assert.match(source, /API key is not available/);
  assert.match(source, /api-secret-load/);
  assert.match(source, /api-secret-save/);
  assert.match(source, /api-secret-clear/);
  assert.match(source, /isAllowedSecretRequest\(type, sender, secretRequestContext\)/);
  assert.match(source, /extensionId: chrome\.runtime\.id/);
  assert.match(source, /extensionUrl: chrome\.runtime\.getURL\(''\)/);
  assert.match(source, /createApiSecretStore\(/);
  assert.match(source, /chrome\.storage\.session/);
  assert.match(source, /chrome\.storage\.local/);
  assert.ok(
    source.indexOf('apiSecretStore = createApiSecretStore') <
      source.indexOf("type !== 'api-secret-save'"),
    'the secret store is created before message handling',
  );
  assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  assert.doesNotMatch(source, /chrome\.contextMenus|<all_urls>|fetch\(['"]https?:/);
  assert.match(offscreen, /contextKey: current\.contextKey \|\| ''/);
  assert.match(offscreen, /total: Number\.isFinite\(current\.total\) \? current\.total : 0/);
  assert.match(offscreen, /publishDraft\(raw, true\)/);
  assert.match(offscreen, /complete = false/);
});

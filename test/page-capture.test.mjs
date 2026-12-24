import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleDocsExportUrl,
  buildPageContext,
  captureTabPage,
  classifyGoogleDocsResult,
  extractPageFromTab,
  fetchGoogleDocFromTab,
  MAX_PAGE_CHARS,
  normalizePageText,
  readSelectionFromTab,
} from '../src/page-capture.js';

test('buildGoogleDocsExportUrl keeps any /u/N/ segment', () => {
  assert.equal(
    buildGoogleDocsExportUrl('https://docs.google.com/document/d/abc123/edit'),
    'https://docs.google.com/document/d/abc123/export?format=txt',
  );
  assert.equal(
    buildGoogleDocsExportUrl(
      'https://docs.google.com/document/u/0/d/abc123/edit?usp=sharing',
    ),
    'https://docs.google.com/document/u/0/d/abc123/export?format=txt',
  );
  assert.equal(
    buildGoogleDocsExportUrl('https://docs.google.com/document/u/3/d/abc123'),
    'https://docs.google.com/document/u/3/d/abc123/export?format=txt',
  );
});

test('buildGoogleDocsExportUrl ignores non-document URLs', () => {
  assert.equal(buildGoogleDocsExportUrl('https://example.com/document/d/x/edit'), null);
  assert.equal(
    buildGoogleDocsExportUrl('https://docs.google.com/spreadsheets/d/x/edit'),
    null,
  );
  assert.equal(buildGoogleDocsExportUrl('not a url'), null);
  assert.equal(buildGoogleDocsExportUrl(''), null);
});

test('normalizePageText compacts whitespace without losing paragraphs', () => {
  assert.equal(
    normalizePageText('  Hello\u00a0world  \r\n\r\n\r\nSecond\tline  \n\n\nThird  '),
    'Hello world\n\nSecond line\n\nThird',
  );
  assert.equal(normalizePageText('   \n\t '), '');
});

test('buildPageContext keeps long text whole and reports chunk count', () => {
  const text = 'a'.repeat(MAX_PAGE_CHARS + 500);
  const built = buildPageContext({ kind: 'page', text, totalChars: text.length });
  assert.equal(built.kind, 'page');
  assert.equal(built.text.length, text.length);
  assert.equal(built.totalChars, text.length);
  assert.equal(built.truncated, false);
  assert.equal(built.chunkCount, 2);
});

test('buildPageContext splits paragraphs into ordered chunks without cutting text', () => {
  const paragraph = 'This paragraph explains a fact about the topic in a sentence. ';
  const text = Array.from({ length: 220 }, () => paragraph.trim()).join('\n\n');
  const built = buildPageContext({ kind: 'page', text, totalChars: text.length });
  assert.equal(built.truncated, false);
  assert.ok(built.chunkCount > 1);
  assert.equal(built.text, text);
  assert.equal(built.text.length, text.length);
});

test('buildPageContext keeps short pages and selections intact', () => {
  const selection = buildPageContext({
    kind: 'selection',
    text: '  selected words  ',
    totalChars: 17,
  });
  assert.deepEqual(selection, {
    kind: 'selection',
    text: 'selected words',
    totalChars: 18,
    truncated: false,
    chunkCount: 1,
    questions: [],
  });

  const empty = buildPageContext({ kind: 'page', text: '   ', totalChars: 3 });
  assert.equal(empty.text, '');
  assert.equal(empty.truncated, false);
  assert.equal(empty.chunkCount, 0);
  assert.equal(empty.totalChars, 0);
});

test('buildPageContext marks a raw transport slice as partial but keeps its chunks', () => {
  const text = 'word '.repeat(4000).trim();
  const built = buildPageContext({ kind: 'page', text, totalChars: 100000 });
  assert.equal(built.truncated, true);
  assert.equal(built.totalChars, 100000);
  assert.equal(built.text, text);
  assert.ok(built.chunkCount > 1);
});

test('extractPageFromTab prefers selected text over body text', () => {
  globalThis.window = { getSelection: () => ({ toString: () => '  picked text  ' }) };
  globalThis.document = { body: { innerText: 'whole page' } };
  try {
    assert.deepEqual(extractPageFromTab(1000), {
      kind: 'selection',
      text: 'picked text',
      totalChars: 11,
    });
  } finally {
    delete globalThis.window;
    delete globalThis.document;
  }
});

test('extractPageFromTab falls back to body.innerText', () => {
  globalThis.window = { getSelection: () => ({ toString: () => '   ' }) };
  globalThis.document = { body: { innerText: 'page body text' } };
  try {
    assert.deepEqual(extractPageFromTab(5), {
      kind: 'page',
      text: 'page ',
      totalChars: 14,
      questions: [],
    });
  } finally {
    delete globalThis.window;
    delete globalThis.document;
  }
});

test('fetchGoogleDocFromTab returns response details and handles failures', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      url: 'https://docs.google.com/document/d/doc/export?format=txt',
      headers: { get: () => 'text/plain; charset=utf-8' },
      text: async () => 'Document body',
    });
    assert.deepEqual(await fetchGoogleDocFromTab('https://docs.google.com/export', 4), {
      ok: true,
      status: 200,
      finalUrl: 'https://docs.google.com/document/d/doc/export?format=txt',
      contentType: 'text/plain; charset=utf-8',
      text: 'Docu',
      totalChars: 13,
    });

    globalThis.fetch = async () => {
      throw new Error('network down');
    };
    const failed = await fetchGoogleDocFromTab('https://docs.google.com/export', 100);
    assert.equal(failed.ok, false);
    assert.equal(failed.error, 'network down');
    assert.equal(failed.text, '');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('classifyGoogleDocsResult reports sign-in and error pages', () => {
  assert.equal(classifyGoogleDocsResult(null).ok, false);
  assert.equal(
    classifyGoogleDocsResult({
      ok: true,
      status: 200,
      finalUrl: 'https://docs.google.com/document/d/doc/export?format=txt',
      contentType: 'text/plain',
      text: 'Real document text',
    }).ok,
    true,
  );
  assert.match(
    classifyGoogleDocsResult({
      ok: true,
      status: 200,
      finalUrl: 'https://accounts.google.com/ServiceLogin',
      contentType: 'text/html',
      text: '<html>sign in</html>',
    }).message,
    /sign-in required/,
  );
  assert.match(
    classifyGoogleDocsResult({ ok: false, status: 403, finalUrl: '', contentType: '', text: '' })
      .message,
    /sign-in required/,
  );
  assert.match(
    classifyGoogleDocsResult({ ok: false, status: 404, finalUrl: '', contentType: '', text: '' })
      .message,
    /HTTP 404/,
  );
  assert.match(
    classifyGoogleDocsResult({
      ok: true,
      status: 200,
      finalUrl: 'https://docs.google.com/document/d/doc/export?format=txt',
      contentType: 'text/html',
      text: '<!doctype html><html></html>',
    }).message,
    /sign-in or error page/,
  );
  assert.match(
    classifyGoogleDocsResult({ error: 'network down' }).message,
    /Could not export/,
  );
});

test('captureTabPage injected functions are self-contained when serialized', async () => {
  const isolated = (fn) => new Function(`return (${fn.toString()});`)();
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  const previousFetch = globalThis.fetch;
  try {
    globalThis.window = { getSelection: () => ({ toString: () => '  chosen text  ' }) };
    globalThis.document = { body: { innerText: 'page body' } };

    assert.deepEqual(isolated(readSelectionFromTab)(500), {
      kind: 'selection',
      text: 'chosen text',
      totalChars: 11,
    });

    const selected = isolated(extractPageFromTab)(500);
    assert.equal(selected.kind, 'selection');
    assert.equal(selected.text, 'chosen text');

    globalThis.window = { getSelection: () => ({ toString: () => '   ' }) };
    assert.deepEqual(isolated(extractPageFromTab)(5), {
      kind: 'page',
      text: 'page ',
      totalChars: 9,
      questions: [],
    });

    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      url: 'https://docs.google.com/document/d/abc/export?format=txt',
      headers: { get: () => 'text/plain' },
      text: async () => 'exported doc',
    });
    const doc = await isolated(fetchGoogleDocFromTab)(
      'https://docs.google.com/document/d/abc/export?format=txt',
      100,
    );
    assert.equal(doc.ok, true);
    assert.equal(doc.text, 'exported doc');
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousFetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = previousFetch;
  }
});

test('captureTabPage shares page, Google Docs, and error capture paths', async () => {
  await assert.rejects(() => captureTabPage({}, {}), /No active tab/);

  const calls = [];
  const scriptingFor = (...results) => {
    let index = 0;
    return {
      async executeScript(options) {
        calls.push(options);
        const next = results[Math.min(index, results.length - 1)];
        index += 1;
        return [{ result: typeof next === 'function' ? next(options) : next }];
      },
    };
  };
  const emptySelection = { kind: 'selection', text: '', totalChars: 0 };

  const selection = await captureTabPage(
    { id: 7, url: 'https://example.com/article' },
    scriptingFor({ kind: 'selection', text: '  picked words  ', totalChars: 16 }),
  );
  assert.equal(calls[0].target.tabId, 7);
  assert.equal(calls[0].func, extractPageFromTab);
  assert.equal(selection.status, 'captured');
  assert.equal(selection.kind, 'selection');
  assert.equal(selection.label, 'selection');
  assert.equal(selection.text, 'picked words');
  assert.equal(selection.truncated, false);
  assert.equal(selection.chunkCount, 1);

  const empty = await captureTabPage(
    { id: 8, url: 'https://example.com/empty' },
    scriptingFor({ kind: 'page', text: '   ', totalChars: 3 }),
  );
  assert.deepEqual(empty, { status: 'empty', label: 'page' });

  const googleDoc = await captureTabPage(
    { id: 9, url: 'https://docs.google.com/document/d/abc/edit' },
    scriptingFor(emptySelection, {
      ok: true,
      status: 200,
      finalUrl: 'https://docs.google.com/document/d/abc/export?format=txt',
      contentType: 'text/plain',
      text: 'Doc body\n',
      totalChars: 9,
    }),
  );
  assert.equal(calls.at(-2).func, readSelectionFromTab);
  assert.equal(calls.at(-1).func, fetchGoogleDocFromTab);
  assert.deepEqual(calls.at(-1).args[0], 'https://docs.google.com/document/d/abc/export?format=txt');
  assert.equal(googleDoc.status, 'captured');
  assert.equal(googleDoc.label, 'Google Doc');
  assert.equal(googleDoc.text, 'Doc body');

  const googleDocSelection = await captureTabPage(
    { id: 11, url: 'https://docs.google.com/document/d/abc/edit' },
    scriptingFor({
      kind: 'selection',
      text: '  picked doc text  ',
      totalChars: 20,
    }),
  );
  assert.equal(googleDocSelection.status, 'captured');
  assert.equal(googleDocSelection.kind, 'selection');
  assert.equal(googleDocSelection.label, 'selection');
  assert.equal(googleDocSelection.text, 'picked doc text');

  const googleDocError = await captureTabPage(
    { id: 10, url: 'https://docs.google.com/document/d/abc/edit' },
    scriptingFor(
      emptySelection,
      {
        ok: false,
        status: 403,
        finalUrl: '',
        contentType: '',
        text: '',
        totalChars: 0,
      },
    ),
  );
  assert.equal(googleDocError.status, 'error');
  assert.match(googleDocError.message, /sign-in required/);
});

test('buildPageContext keeps captured structured questions for pages only', () => {
  const built = buildPageContext({
    kind: 'page',
    text: 'Quiz\nRabbits are born blind.\n1 point\nTrue\nFalse',
    totalChars: 50,
    questions: [
      { kind: 'mcq', text: 'Rabbits are born blind.', options: ['True', 'False'] },
      { text: 'Broken', options: ['One'] },
    ],
  });
  assert.deepEqual(built.questions, [
    {
      kind: 'mcq',
      text: 'Rabbits are born blind.',
      options: [
        { letter: 'A', text: 'True' },
        { letter: 'B', text: 'False' },
      ],
    },
  ]);

  const selection = buildPageContext({
    kind: 'selection',
    text: 'picked',
    totalChars: 6,
    questions: [{ text: 'Ignored', options: ['A', 'B'] }],
  });
  assert.deepEqual(selection.questions, []);
});


test('extractPageFromTab collects structured ARIA radiogroups alongside body text', () => {
  const optionNode = (label) => ({
    innerText: label,
    textContent: label,
    getAttribute: (name) => (name === 'aria-label' ? label : null),
    closest: () => null,
  });
  const group = ({ label, labelledby, labels }) => ({
    getAttribute(name) {
      if (name === 'role') return 'radiogroup';
      if (name === 'aria-label') return label ?? null;
      if (name === 'aria-labelledby') return labelledby ?? null;
      return null;
    },
    querySelectorAll(selector) {
      return selector.includes('radio') ? labels.map(optionNode) : [];
    },
  });
  const heading = {
    innerText: 'Which planet is the largest?',
    textContent: 'Which planet is the largest?',
    getAttribute: (name) => (name === 'role' ? 'heading' : null),
  };
  const groups = [
    group({
      label: '  Which planet is known as   the Red Planet? ',
      labels: ['Earth', 'Mars', 'Earth'],
    }),
    group({ labelledby: 'heading-2', labels: ['Jupiter', 'Earth'] }),
    group({ label: 'Only one option', labels: ['Yes'] }),
    group({ label: '', labels: ['A', 'B'] }),
  ];
  globalThis.window = { getSelection: () => ({ toString: () => '' }) };
  globalThis.document = {
    body: { innerText: 'Quiz body' },
    querySelectorAll: (selector) =>
      selector === '[role="radiogroup"]' ? groups : [],
    getElementById: (id) => (id === 'heading-2' ? heading : null),
  };
  try {
    const result = extractPageFromTab(1000);
    assert.equal(result.kind, 'page');
    assert.equal(result.text, 'Quiz body');
    assert.deepEqual(result.questions, [
      {
        kind: 'mcq',
        text: 'Which planet is known as the Red Planet?',
        options: ['Earth', 'Mars'],
      },
      {
        kind: 'mcq',
        text: 'Which planet is the largest?',
        options: ['Jupiter', 'Earth'],
      },
    ]);
  } finally {
    delete globalThis.window;
    delete globalThis.document;
  }
});

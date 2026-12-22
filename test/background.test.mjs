import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearWindowState,
  openOrFocusWindow,
  readWindowState,
  registerBackground,
  WINDOW_HEIGHT,
  WINDOW_WIDTH,
} from '../src/background.js';
import { WINDOW_STATE_KEY } from '../src/shared.js';

const WINDOW_URL = 'chrome-extension://test/window.html';

function makeChromeMock({ windows = [], stored = {} } = {}) {
  const state = { ...stored };
  const calls = {
    create: [],
    update: [],
    get: [],
    getAll: 0,
    removedListeners: [],
    actionListeners: [],
  };
  const windowList = windows.map((win) => ({ ...win }));

  const chromeApi = {
    runtime: {
      getURL: (path) => `chrome-extension://test/${path}`,
    },
    storage: {
      session: {
        get: async (key) => ({ [key]: state[key] }),
        set: async (value) => Object.assign(state, value),
        remove: async (key) => {
          delete state[key];
        },
      },
    },
    action: {
      onClicked: {
        addListener: (listener) => calls.actionListeners.push(listener),
      },
    },
    windows: {
      get: async (windowId, options) => {
        calls.get.push({ windowId, options });
        const found = windowList.find((win) => win.id === windowId);
        if (!found) throw new Error('No window with id');
        return found;
      },
      getAll: async (options) => {
        calls.getAll += 1;
        calls.getAllOptions = options;
        return windowList;
      },
      create: async (options) => {
        calls.create.push(options);
        const created = {
          id: 10 + calls.create.length,
          state: 'normal',
          tabs: [{ url: options.url }],
        };
        windowList.push(created);
        return created;
      },
      update: async (windowId, update) => {
        calls.update.push({ windowId, update });
        const found = windowList.find((win) => win.id === windowId);
        if (!found) throw new Error('No window with id');
        Object.assign(found, update);
        return found;
      },
      onRemoved: {
        addListener: (listener) => calls.removedListeners.push(listener),
      },
    },
  };

  return { chromeApi, state, calls, windowList };
}

test('first click creates a compact popup window and stores the target tab id', async () => {
  const { chromeApi, state, calls } = makeChromeMock();

  const windowId = await openOrFocusWindow({ id: 42 }, chromeApi);

  assert.equal(windowId, 11);
  assert.equal(calls.create.length, 1);
  assert.deepEqual(calls.create[0], {
    url: WINDOW_URL,
    type: 'popup',
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    focused: true,
  });
  assert.equal(WINDOW_WIDTH, 340);
  assert.equal(WINDOW_HEIGHT, 440);
  assert.deepEqual(state[WINDOW_STATE_KEY], { windowId: 11, targetTabId: 42 });
});

test('a second click reuses the open window, updates the tab id, and does not create a window', async () => {
  const { chromeApi, state, calls } = makeChromeMock({
    windows: [
      {
        id: 7,
        state: 'normal',
        tabs: [{ url: WINDOW_URL }],
      },
    ],
    stored: { [WINDOW_STATE_KEY]: { windowId: 7, targetTabId: 42 } },
  });

  const windowId = await openOrFocusWindow({ id: 99 }, chromeApi);

  assert.equal(windowId, 7);
  assert.equal(calls.create.length, 0);
  assert.deepEqual(calls.update, [
    { windowId: 7, update: { focused: true } },
  ]);
  assert.deepEqual(state[WINDOW_STATE_KEY], { windowId: 7, targetTabId: 99 });
});

test('reusing a minimized window restores it and focuses it', async () => {
  const { chromeApi, calls } = makeChromeMock({
    windows: [
      {
        id: 7,
        state: 'minimized',
        tabs: [{ url: WINDOW_URL }],
      },
    ],
    stored: { [WINDOW_STATE_KEY]: { windowId: 7, targetTabId: 1 } },
  });

  await openOrFocusWindow({ id: 2 }, chromeApi);

  assert.deepEqual(calls.update, [
    { windowId: 7, update: { focused: true, state: 'normal' } },
  ]);
});

test('a stale stored window id falls back to scanning popup windows', async () => {
  const { chromeApi, state, calls } = makeChromeMock({
    windows: [
      { id: 5, state: 'normal', tabs: [{ url: 'https://example.com/' }] },
      { id: 8, state: 'normal', tabs: [{ url: WINDOW_URL }] },
    ],
    stored: { [WINDOW_STATE_KEY]: { windowId: 404, targetTabId: 1 } },
  });

  const windowId = await openOrFocusWindow({ id: 3 }, chromeApi);

  assert.equal(windowId, 8);
  assert.equal(calls.create.length, 0);
  assert.equal(calls.getAll, 1);
  assert.deepEqual(calls.getAllOptions, { populate: true, windowTypes: ['popup'] });
  assert.deepEqual(state[WINDOW_STATE_KEY], { windowId: 8, targetTabId: 3 });
});

test('clearing state only removes the matching window and a later click creates a new window', async () => {
  const { chromeApi, state } = makeChromeMock({
    windows: [{ id: 7, state: 'normal', tabs: [{ url: WINDOW_URL }] }],
    stored: { [WINDOW_STATE_KEY]: { windowId: 7, targetTabId: 1 } },
  });

  await clearWindowState(999, chromeApi);
  assert.deepEqual(state[WINDOW_STATE_KEY], { windowId: 7, targetTabId: 1 });

  await clearWindowState(7, chromeApi);
  assert.equal(state[WINDOW_STATE_KEY], undefined);
  assert.equal(await readWindowState(chromeApi), null);
});

test('registered listeners open on action click and clear on window removal', async () => {
  const { chromeApi, state, calls } = makeChromeMock();
  const { onActionClicked, onWindowRemoved } = registerBackground(chromeApi);

  assert.deepEqual(calls.actionListeners, [onActionClicked]);
  assert.deepEqual(calls.removedListeners, [onWindowRemoved]);

  await onActionClicked({ id: 5 });
  assert.equal(calls.create.length, 1);
  assert.equal(state[WINDOW_STATE_KEY].windowId, 11);

  await onWindowRemoved(11);
  assert.equal(state[WINDOW_STATE_KEY], undefined);
});

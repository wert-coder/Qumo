import { WINDOW_STATE_KEY } from './shared.js';

export const WINDOW_WIDTH = 340;
export const WINDOW_HEIGHT = 440;

export async function readWindowState(chromeApi) {
  const stored = await chromeApi.storage.session.get(WINDOW_STATE_KEY);
  return stored[WINDOW_STATE_KEY] ?? null;
}

export async function writeWindowState(chromeApi, state) {
  await chromeApi.storage.session.set({ [WINDOW_STATE_KEY]: state });
}

function isPageNotesWindow(win, windowUrl) {
  return Boolean(
    win?.tabs?.some(
      (tab) => typeof tab.url === 'string' && tab.url.startsWith(windowUrl),
    ),
  );
}

export async function findExistingWindow(chromeApi, windowUrl) {
  const state = await readWindowState(chromeApi);
  if (state?.windowId != null) {
    try {
      const win = await chromeApi.windows.get(state.windowId, { populate: true });
      if (isPageNotesWindow(win, windowUrl)) return win;
    } catch {
      // The stored window is gone; fall through to a scan.
    }
  }

  const windows = await chromeApi.windows.getAll({
    populate: true,
    windowTypes: ['popup'],
  });
  return windows.find((win) => isPageNotesWindow(win, windowUrl)) ?? null;
}

export async function openOrFocusWindow(tab, chromeApi) {
  const windowUrl = chromeApi.runtime.getURL('window.html');
  const targetTabId = tab?.id ?? null;
  const existing = await findExistingWindow(chromeApi, windowUrl);

  if (existing) {
    await writeWindowState(chromeApi, { windowId: existing.id, targetTabId });
    const update = { focused: true };
    if (existing.state === 'minimized') update.state = 'normal';
    await chromeApi.windows.update(existing.id, update);
    return existing.id;
  }

  const created = await chromeApi.windows.create({
    url: windowUrl,
    type: 'popup',
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    focused: true,
  });
  await writeWindowState(chromeApi, { windowId: created.id, targetTabId });
  return created.id;
}

export async function clearWindowState(windowId, chromeApi) {
  const state = await readWindowState(chromeApi);
  if (state?.windowId === windowId) {
    await chromeApi.storage.session.remove(WINDOW_STATE_KEY);
  }
}

export function registerBackground(chromeApi) {
  let windowQueue = Promise.resolve();

  function enqueue(task) {
    const run = windowQueue.then(task, task);
    windowQueue = run.catch(() => {});
    return run;
  }

  const onActionClicked = (tab) => {
    const run = enqueue(() => openOrFocusWindow(tab, chromeApi));
    run.catch((error) => {
      console.error('[Page Notes] Could not open the window.', error);
    });
    return run;
  };

  const onWindowRemoved = (windowId) => {
    const run = enqueue(() => clearWindowState(windowId, chromeApi));
    run.catch((error) => {
      console.error('[Page Notes] Could not clear window state.', error);
    });
    return run;
  };

  chromeApi.action.onClicked.addListener(onActionClicked);
  chromeApi.windows.onRemoved.addListener(onWindowRemoved);
  return { onActionClicked, onWindowRemoved };
}

if (typeof chrome !== 'undefined' && chrome.action?.onClicked) {
  registerBackground(chrome);
}

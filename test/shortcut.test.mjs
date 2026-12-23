import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OPEN_POPUP_COMMAND,
  OPEN_POPUP_SHORTCUT,
  TOGGLE_COMPACT_COMMAND,
  openPopupFromCommand,
} from '../src/shortcut.js';

test('command names and suggested open shortcut are stable', () => {
  assert.equal(OPEN_POPUP_COMMAND, 'open-popup');
  assert.equal(TOGGLE_COMPACT_COMMAND, 'toggle-compact');
  assert.equal(OPEN_POPUP_SHORTCUT, 'Alt+Shift+P');
});

test('open-popup command opens the popup directly in normal mode', async () => {
  const calls = [];
  const result = await openPopupFromCommand({
    isCompact: false,
    disableCompact: async () => calls.push('disableCompact'),
    openPopup: async () => calls.push('openPopup'),
  });
  assert.equal(result.opened, true);
  assert.equal(result.leftCompact, false);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(calls, ['openPopup']);
});

test('open-popup command leaves compact mode before opening the popup', async () => {
  const calls = [];
  const result = await openPopupFromCommand({
    isCompact: true,
    disableCompact: async () => calls.push('disableCompact'),
    openPopup: async () => calls.push('openPopup'),
  });
  assert.equal(result.opened, true);
  assert.equal(result.leftCompact, true);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(calls, ['disableCompact', 'openPopup']);
});

test('open-popup command reports popup failures without throwing', async () => {
  const errors = [];
  const failure = new Error('no openPopup');
  const result = await openPopupFromCommand({
    isCompact: false,
    disableCompact: async () => {},
    openPopup: async () => {
      throw failure;
    },
    onError: (error) => errors.push(error),
  });
  assert.equal(result.opened, false);
  assert.equal(result.leftCompact, false);
  assert.deepEqual(result.errors, [failure]);
  assert.deepEqual(errors, [failure]);
});

test('open-popup command still tries to open if leaving compact mode fails', async () => {
  const errors = [];
  const disableError = new Error('storage failed');
  const calls = [];
  const result = await openPopupFromCommand({
    isCompact: true,
    disableCompact: async () => {
      throw disableError;
    },
    openPopup: async () => calls.push('openPopup'),
    onError: (error) => errors.push(error),
  });
  assert.equal(result.opened, true);
  assert.equal(result.leftCompact, false);
  assert.deepEqual(result.errors, [disableError]);
  assert.deepEqual(calls, ['openPopup']);
  assert.deepEqual(errors, [disableError]);
});

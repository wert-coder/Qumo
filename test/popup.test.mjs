import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSource = (file) => readFile(path.join(ROOT, 'src', file), 'utf8');

test('Minimal button is a topbar shortcut that saves compactMode and closes only after success', async () => {
  const source = await readSource('popup.js');
  assert.match(source, /minimalButton\.disabled = isMinimalBusy\(\)/);
  assert.match(source, /minimalButton\.setAttribute\('aria-pressed'/);
  assert.match(source, /minimalButton\.textContent = compactMode \? 'Exit Minimal' : 'Minimal'/);
  assert.match(source, /capturing \|\|/);
  assert.match(source, /Boolean\(current\) \|\|/);
  assert.match(source, /sending \|\|/);
  assert.match(source, /pendingRuns\.size > 0 \|\|/);
  assert.match(source, /pendingMode !== null/);
  assert.match(source, /chrome\.storage\.local\.set\(\{ \[COMPACT_MODE_KEY\]: next \}\)/);
  assert.match(source, /Could not change the toolbar mode\. Try again\./);
  assert.match(source, /if \(changed && next\) window\.close\(\);/);
  assert.doesNotMatch(source, /toolbarModeSelect|compactNote|compact-note/);
  assert.match(source, /renderToolbarMode\(\);/);
});

test('run-on toggle switches between on-device and API drafts without losing the API provider', async () => {
  const source = await readSource('popup.js');
  assert.match(source, /let lastRemoteProvider = 'openai'/);
  assert.match(source, /if \(isRemoteProvider\(providerDraft\)\) lastRemoteProvider = providerDraft/);
  assert.match(source, /const next = isRemoteProvider\(lastRemoteProvider\) \? lastRemoteProvider : 'openai'/);
  assert.match(source, /changeProviderDraft\(next\)/);
  assert.match(source, /changeProviderDraft\('local'\)/);
  assert.match(source, /lastRemoteProvider = validation\.config\.provider/);
  assert.match(source, /button\.dataset\.runOn === \(apiDraft \? 'api' : 'local'\)/);
  assert.match(source, /apiSettings\.hidden = false/);
  assert.match(source, /localSettings\.hidden = false/);
  assert.match(
    source,
    /providerSelect\.value = isRemoteProvider\(providerDraft\)\s*\? providerDraft\s*: lastRemoteProvider/,
  );
});

test('popup CSS provides visible, disabled, pressed, and keyboard-focus states for new controls', async () => {
  const css = await readSource('styles.css');
  assert.match(css, /\.minimal-button/);
  assert.match(css, /\.minimal-button\[aria-pressed="true"\]/);
  assert.match(css, /\.minimal-button:disabled/);
  assert.match(css, /\.segmented-control/);
  assert.match(css, /\.segment-button\[aria-pressed="true"\]/);
  assert.match(css, /\.segment-button:disabled/);
  assert.match(css, /\.minimal-button:focus-visible/);
  assert.match(css, /\.segment-button:focus-visible/);
  assert.match(css, /\.minimal-button:focus-visible,[\s\S]*\.segment-button:focus-visible/);
});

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
  assert.match(css, /\.setting-check/);
  assert.match(css, /\.setting-check input\[type="checkbox"\]/);
  assert.match(css, /\.setting-check:has\(input:disabled\)/);
  assert.match(css, /\.setting-check input\[type="checkbox"\]:focus-visible/);
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none !important;\s*\}/);
});

test('Cloudflare preset, remember-key control, and background secret handling are wired', async () => {
  const source = await readSource('popup.js');
  assert.match(source, /cloudflareBaseUrl\(apiAccountInput\.value\)/);
  assert.match(source, /apiAccountRow\.hidden = !cloudflare/);
  assert.match(source, /apiKeyLabel\.textContent = cloudflare \? 'API token' : 'API key'/);
  assert.match(
    source,
    /apiRememberLabel\.textContent = cloudflare\s*\?\s*'Remember token on this device'\s*:\s*'Remember key on this device'/,
  );
  assert.match(source, /keepExisting: keepSavedKey/);
  assert.match(source, /remember: validation\.config\.rememberKey/);
  assert.match(source, /async function sendSecretMessage/);
  assert.match(source, /async function switchToLocalProvider/);
  assert.match(source, /const cleared = await clearStoredApiSecret\(\)/);
  assert.match(source, /if \(!cleared\.ok\)/);
  assert.match(source, /apiStatusText = 'API key needed\. Paste it again and press Save\.'/);
  assert.match(source, /message\.reason === 'api-key-missing'/);
  assert.match(source, /apiKeyInput\.placeholder = `Saved \$\{tokenWord\} — leave blank to keep`/);
  assert.match(source, /apiStorageNote\.dataset\.state = 'saved'/);
  assert.match(
    source,
    /`Saved \$\{tokenWord\}: remembered and encrypted on this device\.`/,
  );
  assert.match(
    source,
    /`Saved \$\{tokenWord\}: memory-only, clears when the browser closes\.`/,
  );
  assert.match(
    source,
    /Default is GLM-4\.7 Flash; change Model only for another @cf\/\.\.\. model\./,
  );
});

test('saving API settings tests the connection and reports the result clearly', async () => {
  const source = await readSource('popup.js');
  const offscreen = await readSource('offscreen.js');
  const css = await readSource('styles.css');

  assert.match(source, /setApiStatus\('Saving…', 'pending'\)/);
  assert.match(source, /Saved\. Testing \$\{def\.label\} connection…/);
  assert.match(source, /port\.postMessage\(\{ type: 'test-api', id: testId \}\)/);
  assert.match(source, /message\.type === 'api-test-result'/);
  assert.match(source, /apiSaveButton\.textContent = apiTesting \? 'Testing…' : apiSaving \? 'Saving…' : 'Save'/);
  assert.match(source, /Saved, but the connection test failed: \$\{error\}/);
  assert.match(
    source,
    /Connected to \$\{provider\.label\}\. Type a question below, or choose MCQ or Auto\./,
  );
  assert.match(source, /showNotice\([\s\S]*?'success',?\s*\)/);
  assert.match(source, /if \(noticeEl\.dataset\.state === 'success'\) hideNotice\(\);/);
  assert.match(source, /apiStatus\.dataset\.state = apiStatusState/);
  assert.match(source, /apiStatusState = 'pending'/);
  assert.match(source, /apiStatusState = 'error'/);
  assert.match(source, /noticeEl\.dataset\.state = state/);
  assert.match(css, /#api-status\[data-state="pending"\]/);
  assert.match(css, /#api-status\[data-state="error"\]/);
  assert.match(css, /\.setting-note\[data-state="saved"\]/);
  assert.match(css, /\.notice\[data-state="success"\]/);
  assert.match(offscreen, /testApiConnection/);
  assert.match(offscreen, /async function handleTestApi\(port, id\)/);
  assert.match(offscreen, /void handleTestApi\(port, id\)/);
  assert.match(offscreen, /type: 'api-test-result'/);
  assert.match(offscreen, /await testApiConnection\(\{ config: apiConfig \}\)/);
});


test('popup live regions, speaker labels, and panel focus handling are accessible', async () => {
  const html = await readSource('popup.html');
  const source = await readSource('popup.js');
  const css = await readSource('styles.css');
  assert.match(html, /<p id="status-detail" class="detail" aria-live="polite" hidden><\/p>/);
  assert.match(html, /<main id="chat" class="chat" aria-label="Chat">/);
  assert.doesNotMatch(html, /<main id="chat"[^>]*aria-live/);
  assert.match(html, /<p id="chat-live" class="sr-only" aria-live="polite" aria-atomic="true"><\/p>/);
  assert.doesNotMatch(html, /<span id="stats"[^>]*aria-live/);
  assert.match(source, /const chatLive = document\.querySelector\('#chat-live'\)/);
  assert.match(source, /speaker\.className = 'sr-only'/);
  assert.match(source, /speaker\.textContent = message\.role === 'assistant' \? 'Qumo: ' : 'You: '/);
  assert.match(source, /speaker\.textContent = 'Qumo: '/);
  assert.match(source, /messagesEl\.setAttribute\('aria-busy', activeDraft \? 'true' : 'false'\)/);
  assert.match(source, /if \(!suppressChatAnnouncement\) chatLive\.textContent = 'Chat cleared\.'/);
  assert.match(source, /const focusInside = modelPanel\.contains\(document\.activeElement\)/);
  assert.match(source, /if \(!modelPanelOpen && wasOpen && focusInside\) \{\s*modelButton\.focus\(\);/);
  assert.match(source, /document\.addEventListener\('keydown', \(event\) => \{\s*if \(event\.key !== 'Escape' \|\| !modelPanelOpen\) return;/);
  assert.match(source, /if \(document\.activeElement === document\.body\) modelButton\.focus\(\)/);
  assert.match(css, /\.sr-only\s*\{/);
  assert.match(source, /return parts\.length > 0 \? `Stopped · \$\{parts\.join\(' · '\)\}` : 'Stopped'/);
  assert.match(source, /return parts\.join\(' · '\)/);
});

test('Minimal mode and Ask shortcuts require an API key only when remote is active', async () => {
  const source = await readSource('popup.js');
  assert.match(source, /\(!compactMode && apiKeyMissing\(\)\)/);
  assert.match(source, /} else if \(apiKeyMissing\(\)\) \{\s*minimalButton\.title = 'Minimal mode needs the saved API key/);
  assert.match(source, /if \(mode !== 'ask' \|\| sending \|\| current \|\| !isReady\(\) \|\| apiKeyMissing\(\)\) return;/);
  assert.match(source, /if \(mode !== 'ask' \|\| !isReady\(\) \|\| current \|\| apiKeyMissing\(\)\) \{\s*sending = false;\s*updateControls\(\);\s*return;/);
});

test('Save asks for host permission before mutating the key store or engine', async () => {
  const source = await readSource('popup.js');
  const start = source.indexOf('async function saveApiSettings()');
  const end = source.indexOf('async function checkApiPermission()', start);
  const body = source.slice(start, end);
  const permissionAt = body.indexOf('const permissionPromise = requestHostPermission(pattern);');
  const storeAt = body.indexOf('const stored = await storeApiSecret({');
  const postAt = body.indexOf('const posted = postApiConfig(config);');
  assert.ok(permissionAt > 0 && storeAt > permissionAt && postAt > storeAt);
  assert.match(body.slice(permissionAt, storeAt), /granted = await permissionPromise;/);
  assert.match(body.slice(permissionAt, storeAt), /if \(!granted\) \{[\s\S]*apiSaving = false;[\s\S]*return;/);
  assert.match(body, /pattern && pattern !== previousPattern\) \{\s*await removeHostPermission\(validation\.config\.baseUrl\);/);
  assert.equal((body.match(/removeHostPermission\(validation\.config\.baseUrl\)/g) ?? []).length, 2);
  assert.match(body, /if \(!needsSecret\) \{\s*const cleared = await clearStoredApiSecret\(\);/);
  assert.match(body, /if \(!cleared\.ok\) \{[\s\S]*apiSaving = false;[\s\S]*return;/);
  assert.match(body, /if \(!isRemoteProvider\(providerDraft\) \|\| apiSaving \|\| apiTesting\) return;/);
  assert.match(body, /if \(!isConnected\(\) \|\| current \|\| sending\)/);
});

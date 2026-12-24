import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODELS, MODEL_BUNDLE_MANIFEST } from '../src/models.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(
  await readFile(path.join(ROOT, 'src/manifest.json'), 'utf8'),
);
const packageJson = JSON.parse(
  await readFile(path.join(ROOT, 'package.json'), 'utf8'),
);

function pngSize(buffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  assert.ok(buffer.subarray(0, 8).equals(signature), 'not a PNG');
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

test('manifest is MV3 with only the allowed permissions including offscreen', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, 'Qumo');
  assert.equal(manifest.version, packageJson.version);
  assert.doesNotMatch(manifest.description, /Brave/);
  assert.match(manifest.description, /browser toolbar/);
  assert.deepEqual([...manifest.permissions].sort(), [
    'activeTab',
    'offscreen',
    'scripting',
    'storage',
  ]);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.optional_permissions, undefined);
  assert.deepEqual([...manifest.optional_host_permissions].sort(), [
    'http://127.0.0.1/*',
    'http://localhost/*',
    'https://*/*',
  ]);
  assert.equal(manifest.minimum_chrome_version, '116');
});

test('manifest opens the toolbar popup and registers the compact-mode worker', () => {
  assert.equal(manifest.action.default_popup, 'popup.html');
  assert.deepEqual(manifest.background, { service_worker: 'background.js' });
  assert.equal(
    manifest.commands?.['toggle-compact']?.description,
    'Switch between the Qumo popup and icon-only mode',
  );
  assert.deepEqual(manifest.commands?.['toggle-compact']?.suggested_key, {
    default: 'Alt+Shift+Q',
    mac: 'Alt+Shift+Q',
  });
  assert.equal(manifest.commands?.['open-popup']?.description, 'Open the Qumo popup');
  assert.deepEqual(manifest.commands?.['open-popup']?.suggested_key, {
    default: 'Alt+Shift+P',
    mac: 'Alt+Shift+P',
  });
});

test('popup markup exposes Ask, MCQ, Auto, Minimal, and run-on controls with external assets only', async () => {
  const html = await readFile(path.join(ROOT, 'src/popup.html'), 'utf8');
  assert.match(html, /<script src="popup\.js" defer><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="styles\.css" \/>/);
  assert.match(html, /data-mode="ask"/);
  assert.match(html, /data-mode="mcq"/);
  assert.match(html, /data-mode="auto"/);
  assert.match(html, /id="chat"/);
  assert.match(html, /id="messages"/);
  assert.match(html, /id="notice"/);
  assert.match(html, /id="minimal-button"/);
  assert.ok(
    html.indexOf('id="minimal-button"') < html.indexOf('id="model-panel"'),
    'Minimal button should stay visible outside the settings panel',
  );
  assert.match(html, /id="model-button"/);
  assert.match(html, /id="model-panel"/);
  assert.match(html, /id="model-button-label"/);
  assert.match(html, /aria-controls="model-panel"/);
  assert.match(html, /<select id="model-select"/);
  assert.match(html, /<select id="model-source-select"/);
  assert.match(html, /<select id="provider-select"/);
  assert.match(html, /id="run-on-control"/);
  assert.match(html, /id="run-on-local"/);
  assert.match(html, /id="run-on-api"/);
  assert.match(html, /data-run-on="local"/);
  assert.match(html, /data-run-on="api"/);
  assert.match(html, /id="local-settings"/);
  assert.match(html, /id="api-settings"/);
  assert.match(html, /id="api-account-input"/);
  assert.match(html, /id="api-model-input"/);
  assert.match(html, /id="api-base-input"/);
  assert.match(html, /id="api-key-input"/);
  assert.match(html, /id="api-remember-checkbox"/);
  assert.match(html, /id="api-storage-note"/);
  assert.match(html, /id="api-save-button"/);
  assert.match(html, /name="provider"/);
  assert.match(html, /name="api-account-id"/);
  assert.match(html, /name="api-remember"/);
  assert.match(html, /name="model-source"/);
  assert.match(html, /name="model-choice"/);
  assert.doesNotMatch(html, /toolbar-mode-select|name="toolbar-mode"|id="compact-note"/);
  assert.doesNotMatch(html, /value="local"/);
  for (const provider of ['openai', 'cloudflare', 'openrouter', 'groq', 'ollama', 'custom']) {
    assert.match(html, new RegExp(`<option value="${provider}">`));
  }
  assert.match(html, /id="shortcut-note"/);
  assert.match(html, /value="Qwen3\.5-4B-q4f16_1-MLC"/);
  assert.match(html, /value="Qwen3-4B-q4f16_1-MLC"/);
  assert.match(html, /value="Qwen3-1\.7B-q4f16_1-MLC"/);
  assert.doesNotMatch(html, /type="radio"/);
  assert.doesNotMatch(html, /<style[\s>]/i);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  assert.equal((html.match(/<script\b/gi) || []).length, 1);
});

test('offscreen markup uses only its external bundle script', async () => {
  const html = await readFile(path.join(ROOT, 'src/offscreen.html'), 'utf8');
  assert.match(html, /<script src="offscreen\.js"><\/script>/);
  assert.doesNotMatch(html, /<style[\s>]/i);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  assert.equal((html.match(/<script\b/gi) || []).length, 1);
});

test('CSP allows wasm compilation, blocks inline/eval/remote scripts, and limits connections to self, https, and local APIs', () => {
  const csp = manifest.content_security_policy.extension_pages;
  const directives = csp.split(';').map((part) => part.trim());
  const scriptSrc = directives.find((part) => part.startsWith('script-src '));
  assert.ok(scriptSrc, 'script-src missing');
  assert.deepEqual(
    scriptSrc.split(/\s+/).slice(1).sort(),
    ["'self'", "'wasm-unsafe-eval'"].sort(),
  );
  assert.doesNotMatch(csp, /(^|[;\s])'unsafe-eval'/);
  assert.doesNotMatch(csp, /'unsafe-inline'/);
  assert.doesNotMatch(csp, /raw\.githubusercontent\.com/);
  assert.doesNotMatch(csp, /<all_urls>/);
  assert.doesNotMatch(scriptSrc, /https?:/);
  const connectSrc = directives.find((part) => part.startsWith('connect-src '));
  assert.ok(connectSrc, 'connect-src missing');
  assert.deepEqual(connectSrc.split(/\s+/).slice(1).sort(), [
    "'self'",
    'http://127.0.0.1:*',
    'http://localhost:*',
    'https:',
  ].sort());
});

test('icons exist at 16, 32, 48, and 128 px', async () => {
  for (const size of [16, 32, 48, 128]) {
    const relative = `src/icons/icon-${size}.png`;
    assert.equal(manifest.icons[String(size)], `icons/icon-${size}.png`);
    assert.equal(manifest.action.default_icon[String(size)], `icons/icon-${size}.png`);
    const buffer = await readFile(path.join(ROOT, relative));
    assert.deepEqual(pngSize(buffer), { width: size, height: size });
    assert.ok((await stat(path.join(ROOT, relative))).size > 40);
  }
});

test('compact icon variants exist at 16 and 32 px', async () => {
  for (const key of ['a', 'b', 'c', 'd', 'e', 'f', 'q']) {
    for (const size of [16, 32]) {
      const relative = `src/icons/compact/${key}-${size}.png`;
      const buffer = await readFile(path.join(ROOT, relative));
      assert.deepEqual(pngSize(buffer), { width: size, height: size }, relative);
    }
  }
});

test('declared dist files exist after a build', async (t) => {
  const distIndex = await readFile(path.join(ROOT, 'dist/manifest.json'), 'utf8').catch(
    () => null,
  );
  if (distIndex === null) {
    // A clean checkout has no dist/ until `npm run build`. Do not fail unit tests.
    t.skip('dist/ has not been built');
    return;
  }
  for (const file of [
    'manifest.json',
    'background.js',
    'popup.js',
    'popup.html',
    'offscreen.js',
    'offscreen.html',
    'styles.css',
    'worker.js',
    'wasm/Qwen3-1.7B-q4f16_1_cs1k-webgpu.wasm',
    'wasm/Qwen3-4B-q4f16_1_cs1k-webgpu.wasm',
    'wasm/Qwen3.5-4B-q4f16_1_cs1k-webgpu.wasm',
    'icons/compact/a-16.png',
    'icons/compact/q-32.png',
  ]) {
    assert.ok((await stat(path.join(ROOT, 'dist', file))).size > 0, file);
  }
});

test('bundled dist model manifests list files that exist', async (t) => {
  let found = false;
  for (const model of MODELS) {
    const modelDist = path.join(ROOT, 'dist/models', model.id);
    const manifestSource = await readFile(
      path.join(modelDist, MODEL_BUNDLE_MANIFEST),
      'utf8',
    ).catch(() => null);
    if (manifestSource === null) continue;
    found = true;
    const manifest = JSON.parse(manifestSource);
    assert.equal(manifest.version, 1);
    assert.equal(manifest.modelId, model.id);
    assert.equal(manifest.baseUrl, model.cacheBaseUrl);
    assert.ok(Array.isArray(manifest.files) && manifest.files.length > 0);
    for (const file of manifest.files) {
      const info = await stat(path.join(modelDist, file.path));
      assert.equal(info.size, file.bytes, file.path);
    }
  }
  if (!found) {
    // Download-once builds have no bundled model manifests.
    t.skip('download-once build has no bundled model manifests');
  }
});

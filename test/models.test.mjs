import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebWorkerMLCEngine, prebuiltAppConfig } from '@mlc-ai/web-llm';
import {
  getLockedModel,
  loadModelLock,
  requiredModelFiles,
} from '../scripts/model-lock.mjs';
import {
  DEFAULT_MODEL,
  DEFAULT_MODEL_ID,
  MODEL_BUNDLE_MANIFEST,
  MODEL_ID_KEY,
  MODEL_SOURCE_KEY,
  MODEL_SOURCES,
  MODELS,
  friendlyLocalModelError,
  getModel,
  isGpuRuntimeLostError,
  isModelNotLoadedError,
  isNoCompatibleGpuError,
  isRecoverableLocalModelError,
  modelBundleManifestPath,
  normalizeBundleManifest,
  resolveModelId,
  resolveModelSource,
} from '../src/models.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSource = (file) => readFile(path.join(ROOT, 'src', file), 'utf8');

test('default model id exists in the installed WebLLM package', () => {
  assert.equal(DEFAULT_MODEL_ID, 'Qwen3.5-4B-q4f16_1-MLC');
  const record = prebuiltAppConfig.model_list.find(
    (candidate) => candidate.model_id === DEFAULT_MODEL_ID,
  );
  assert.ok(record, 'default model missing from prebuiltAppConfig');
  assert.equal(record.model, 'https://huggingface.co/mlc-ai/Qwen3.5-4B-q4f16_1-MLC');
  assert.equal(DEFAULT_MODEL.remoteUrl, record.model);
  assert.equal(DEFAULT_MODEL.revision, '44b42469f9e192814bfd90440e3b377d89ba7a13');
  assert.equal(
    DEFAULT_MODEL.cacheBaseUrl,
    `https://huggingface.co/mlc-ai/Qwen3.5-4B-q4f16_1-MLC/resolve/${DEFAULT_MODEL.revision}/`,
  );
  assert.equal(
    record.model_lib,
    'https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/Qwen3.5-4B-q4f16_1_cs1k-webgpu.wasm',
  );
  assert.equal(DEFAULT_MODEL.wasmFile, 'wasm/Qwen3.5-4B-q4f16_1_cs1k-webgpu.wasm');
});

test('all selectable models exist in the installed WebLLM package', () => {
  assert.equal(MODELS.length, 3);
  assert.deepEqual(
    MODELS.map((model) => model.id),
    [
      'Qwen3.5-4B-q4f16_1-MLC',
      'Qwen3-4B-q4f16_1-MLC',
      'Qwen3-1.7B-q4f16_1-MLC',
    ],
  );
  assert.equal(DEFAULT_MODEL.id, DEFAULT_MODEL_ID);
  assert.equal(DEFAULT_MODEL.label, 'Qwen3.5 4B');
  assert.equal(DEFAULT_MODEL.shortLabel, '4B');
  assert.equal(getModel(DEFAULT_MODEL_ID), DEFAULT_MODEL);

  for (const model of MODELS) {
    const record = prebuiltAppConfig.model_list.find(
      (candidate) => candidate.model_id === model.id,
    );
    assert.ok(record, `${model.id} missing from prebuiltAppConfig`);
    assert.equal(model.remoteUrl, record.model);
    assert.match(model.revision, /^[0-9a-f]{40}$/);
    assert.equal(
      model.cacheBaseUrl,
      `${record.model}/resolve/${model.revision}/`,
    );
    assert.equal(
      model.wasmFile,
      `wasm/${record.model_lib.split('/').pop()}`,
      `${model.id} wasm must match the pinned WebLLM runtime library`,
    );
  }

  const fourB = getModel('Qwen3-4B-q4f16_1-MLC');
  assert.equal(fourB.label, 'Qwen3 4B');
  assert.equal(fourB.shortLabel, '4B');
  const small = getModel('Qwen3-1.7B-q4f16_1-MLC');
  assert.equal(small.shortLabel, '1.7B');
  assert.throws(() => getModel('Qwen3-8B-q4f16_1-MLC'), /Unknown model/);
});

test('model pins and checksums match src/model-checksums.json', async () => {
  const lock = await loadModelLock();
  for (const model of MODELS) {
    const entry = getLockedModel(lock, model);
    assert.equal(entry.revision, model.revision);
    assert.equal(model.cacheBaseUrl, `${model.remoteUrl}/resolve/${model.revision}/`);
    assert.match(model.cacheBaseUrl, /^https:\/\/huggingface\.co\/mlc-ai\//);
    assert.ok(entry.totalBytes > 0);
    const files = Object.entries(entry.files);
    assert.ok(files.length > 3, `${model.id} lock should include model shards`);
    for (const fixed of ['mlc-chat-config.json', 'tokenizer.json', 'tensor-cache.json']) {
      assert.ok(entry.files[fixed], `${model.id} lock is missing ${fixed}`);
    }
    for (const [name, file] of files) {
      assert.match(name, /^[A-Za-z0-9._-]+$/);
      assert.ok(Number.isSafeInteger(file.bytes) && file.bytes > 0, `${model.id}/${name}`);
      assert.match(file.sha256, /^[0-9a-f]{64}$/, `${model.id}/${name}`);
    }
  }
  assert.equal(lock.models[DEFAULT_MODEL_ID].files['params_shard_0.bin'].bytes, 317849600);
});

test('requiredModelFiles derives the WebLLM file list from tensor-cache records and the lock', async () => {
  const lock = await loadModelLock();
  const model = getModel('Qwen3-1.7B-q4f16_1-MLC');
  const entry = getLockedModel(lock, model);
  const fixed = new Set(['mlc-chat-config.json', 'tokenizer.json', 'tensor-cache.json']);
  const records = Object.entries(entry.files)
    .filter(([name]) => !fixed.has(name))
    .map(([dataPath, file]) => ({ dataPath, nbytes: file.bytes }));
  const files = requiredModelFiles(model.id, { records }, entry);
  assert.equal(files.length, Object.keys(entry.files).length);
  assert.deepEqual(
    files.slice(0, 3).map((file) => [file.path, file.cache]),
    [
      ['mlc-chat-config.json', 'webllm/config'],
      ['tokenizer.json', 'webllm/model'],
      ['tensor-cache.json', 'webllm/model'],
    ],
  );
  assert.equal(
    files.reduce((sum, file) => sum + file.bytes, 0),
    entry.totalBytes,
  );
  // Duplicate records for the same shard with the same size are allowed.
  const duplicate = requiredModelFiles(
    model.id,
    { records: [...records, { dataPath: records[0].dataPath, nbytes: records[0].nbytes }] },
    entry,
  );
  assert.equal(duplicate.length, files.length);

  assert.throws(
    () => requiredModelFiles(model.id, { records: records.slice(1) }, entry),
    /lists files Qumo does not use|missing/,
  );
  assert.throws(
    () =>
      requiredModelFiles(
        model.id,
        { records: [{ dataPath: records[0].dataPath, nbytes: records[0].nbytes + 1 }] },
        entry,
      ),
    /expects .* bytes/,
  );
  assert.throws(
    () =>
      requiredModelFiles(
        model.id,
        { records: [...records, { dataPath: 'extra.bin', nbytes: 1 }] },
        entry,
      ),
    /missing .*extra\.bin/,
  );
  assert.throws(
    () => requiredModelFiles(model.id, { records: [] }, entry),
    /no parameter shard records/,
  );
  assert.throws(
    () =>
      requiredModelFiles(
        model.id,
        { records: [{ dataPath: '../escape.bin', nbytes: 1 }] },
        entry,
      ),
    /unsafe dataPath/,
  );
  const extraLock = { ...entry, files: { ...entry.files, 'unused.bin': { bytes: 1, sha256: 'a'.repeat(64) } } };
  assert.throws(
    () => requiredModelFiles(model.id, { records }, extraLock),
    /lists files Qumo does not use/,
  );
});

test('model source defaults to bundled when available and falls back to remote', () => {
  assert.equal(MODEL_SOURCE_KEY, 'modelSource');
  assert.equal(MODEL_ID_KEY, 'modelId');
  assert.equal(MODEL_BUNDLE_MANIFEST, 'bundle.json');
  assert.equal(
    modelBundleManifestPath(DEFAULT_MODEL_ID),
    'models/Qwen3.5-4B-q4f16_1-MLC/bundle.json',
  );
  assert.equal(
    modelBundleManifestPath('Qwen3-4B-q4f16_1-MLC'),
    'models/Qwen3-4B-q4f16_1-MLC/bundle.json',
  );
  assert.equal(
    modelBundleManifestPath('Qwen3-1.7B-q4f16_1-MLC'),
    'models/Qwen3-1.7B-q4f16_1-MLC/bundle.json',
  );
  assert.equal(resolveModelId('Qwen3-4B-q4f16_1-MLC'), 'Qwen3-4B-q4f16_1-MLC');
  assert.equal(resolveModelId('unknown'), DEFAULT_MODEL_ID);
  assert.equal(resolveModelId(undefined), DEFAULT_MODEL_ID);
  assert.equal(resolveModelSource(undefined, true), MODEL_SOURCES.BUNDLED);
  assert.equal(resolveModelSource(MODEL_SOURCES.BUNDLED, true), MODEL_SOURCES.BUNDLED);
  assert.equal(resolveModelSource(MODEL_SOURCES.BUNDLED, false), MODEL_SOURCES.REMOTE);
  assert.equal(resolveModelSource(MODEL_SOURCES.REMOTE, true), MODEL_SOURCES.REMOTE);
  assert.equal(resolveModelSource('other', true), MODEL_SOURCES.REMOTE);
});

test('bundle manifest maps files to WebLLM cache keys and rejects unsafe data', () => {
  const manifest = normalizeBundleManifest({
    version: 1,
    modelId: DEFAULT_MODEL_ID,
    baseUrl: DEFAULT_MODEL.cacheBaseUrl,
    files: [
      { path: 'mlc-chat-config.json', cache: 'webllm/config', bytes: 2075 },
      { path: 'params_shard_0.bin', cache: 'webllm/model', bytes: 100 },
    ],
  });
  assert.ok(manifest);
  assert.equal(manifest.totalBytes, 2175);
  assert.equal(
    manifest.files[0].url,
    `https://huggingface.co/mlc-ai/Qwen3.5-4B-q4f16_1-MLC/resolve/${DEFAULT_MODEL.revision}/mlc-chat-config.json`,
  );
  assert.equal(manifest.files[1].cache, 'webllm/model');

  const small = getModel('Qwen3-1.7B-q4f16_1-MLC');
  const manifest17b = normalizeBundleManifest(
    {
      version: 1,
      modelId: small.id,
      baseUrl: small.cacheBaseUrl,
      files: [{ path: 'params_shard_0.bin', cache: 'webllm/model', bytes: 100 }],
    },
    small.id,
  );
  assert.ok(manifest17b);
  assert.equal(
    manifest17b.files[0].url,
    `https://huggingface.co/mlc-ai/Qwen3-1.7B-q4f16_1-MLC/resolve/${small.revision}/params_shard_0.bin`,
  );

  const base = {
    version: 1,
    modelId: DEFAULT_MODEL_ID,
    baseUrl: DEFAULT_MODEL.cacheBaseUrl,
    files: [{ path: 'a.bin', cache: 'webllm/model', bytes: 1 }],
  };
  assert.equal(normalizeBundleManifest({ ...base, version: 2 }), null);
  assert.equal(normalizeBundleManifest({ ...base, modelId: 'other' }), null);
  assert.equal(
    normalizeBundleManifest({ ...base, baseUrl: 'https://example.com/' }),
    null,
  );
  assert.equal(
    normalizeBundleManifest({
      ...base,
      files: [{ path: '../secret', cache: 'webllm/model', bytes: 1 }],
    }),
    null,
  );
  assert.equal(
    normalizeBundleManifest({
      ...base,
      files: [{ path: 'a.bin', cache: 'other', bytes: 1 }],
    }),
    null,
  );
  assert.equal(
    normalizeBundleManifest({
      ...base,
      files: [{ path: 'a.bin', cache: 'webllm/model', bytes: 0 }],
    }),
    null,
  );
});

test('worker replaces remote model_lib with the local bundled wasm', async () => {
  const source = await readSource('worker.js');
  assert.match(source, /model: model\.cacheBaseUrl,/);
  assert.match(source, /model_lib: new URL\(model\.wasmFile, self\.location\.href\)\.href/);
  assert.match(source, /new WebWorkerMLCEngineHandler\(\)/);
  assert.match(source, /installAdapterFallback\(globalThis\.navigator\?\.gpu\)/);
  assert.doesNotMatch(source, /raw\.githubusercontent\.com/);
});

test('WebLLM model-not-loaded errors are recognized for automatic recovery', () => {
  assert.equal(
    isModelNotLoadedError(
      'ModelNotLoadedError: Model not loaded before trying to complete ChatCompletionRequest. Please ensure you have called MLCEngine.reload(model) to load the model before initiating APIs, or initialize your engine using CreateMLCEngine() with a valid model configuration.',
    ),
    true,
  );
  assert.equal(
    isModelNotLoadedError(
      new Error(
        'ModelNotLoadedError: Model not loaded before trying to complete ChatCompletionRequest.',
      ),
    ),
    true,
  );
  assert.equal(
    isModelNotLoadedError(
      'WorkerEngineModelNotLoadedError: WebWorkerMLCEngine is not loaded with a model. Did you call `engine.reload()`?',
    ),
    true,
  );
  assert.equal(isModelNotLoadedError('Model load failed.'), false);
  assert.equal(isModelNotLoadedError(new Error('API error 401')), false);
  assert.equal(isModelNotLoadedError(''), false);
  assert.equal(isModelNotLoadedError(null), false);
  assert.equal(typeof WebWorkerMLCEngine.prototype.getMessage, 'function');
  assert.equal(typeof WebWorkerMLCEngine.prototype.reload, 'function');
});

test('GPU runtime disposal and device-loss errors are recognized for recovery', () => {
  assert.equal(isGpuRuntimeLostError('Error: Object has already been disposed'), true);
  assert.equal(
    isGpuRuntimeLostError(new Error('The current Object has already been disposed')),
    true,
  );
  assert.equal(isGpuRuntimeLostError('Tensor has already been disposed'), true);
  assert.equal(
    isGpuRuntimeLostError(
      'DeviceLostError: The WebGPU device was lost while loading the model.',
    ),
    true,
  );
  assert.equal(
    isGpuRuntimeLostError(
      'The on-device model did not finish loading. Press Retry to reload it.',
    ),
    true,
  );
  assert.equal(
    isGpuRuntimeLostError('Device was lost. Please try to reload WebLLM.'),
    true,
  );
  assert.equal(isGpuRuntimeLostError('API error 401'), false);
  assert.equal(
    isGpuRuntimeLostError('ModelNotLoadedError: Model not loaded before trying to complete ChatCompletionRequest.'),
    false,
  );
  assert.equal(
    isRecoverableLocalModelError(
      'ModelNotLoadedError: Model not loaded before trying to complete ChatCompletionRequest.',
    ),
    true,
  );
  assert.equal(isRecoverableLocalModelError('Error: Object has already been disposed'), true);
  assert.equal(isRecoverableLocalModelError('Something unrelated'), false);
});

test('no-compatible-GPU errors become actionable local-model messages', () => {
  const webllmNoGpu =
    "Error: Unable to find a compatible GPU. This issue might be because your computer doesn't have a GPU, or your system settings are not configured properly. Please check if your device has a GPU properly set up.";
  const webllmUnavailable =
    'WebGPUNotAvailableError: WebGPU is not supported in your current environment, but it is necessary to run the WebLLM engine.';
  assert.equal(isNoCompatibleGpuError(webllmNoGpu), true);
  assert.equal(isNoCompatibleGpuError(webllmUnavailable), true);
  assert.equal(isNoCompatibleGpuError('Cannot find WebGPU in the environment'), true);
  assert.equal(isNoCompatibleGpuError('Error: Object has already been disposed'), false);

  assert.equal(
    friendlyLocalModelError(webllmNoGpu, 'Brave'),
    'No compatible GPU found. Check hardware acceleration and your GPU driver, then restart Brave or press Retry. Or switch Run on to API.',
  );
  assert.match(
    friendlyLocalModelError('Error: Object has already been disposed', 'Chrome'),
    /^The GPU reset while loading the model\. Press Retry, update your GPU driver, or try Qwen3 1\.7B\./,
  );
  assert.equal(
    friendlyLocalModelError(
      'The on-device model did not finish loading. Press Retry to reload it.',
      'Brave',
    ),
    'The on-device model did not finish loading. Press Retry to reload it.',
  );
  assert.equal(
    friendlyLocalModelError('ModelNotLoadedError: Model not loaded before trying to complete ChatCompletionRequest.', 'Brave'),
    'The on-device model was unloaded. Press Retry to reload it.',
  );
  assert.equal(friendlyLocalModelError('Some other failure', 'Brave'), '');
});

test('popup captures the active page and keeps the engine in an offscreen document', async () => {
  const source = await readSource('popup.js');
  const captureSource = await readSource('page-capture.js');
  assert.match(source, /chrome\.tabs\.query\(\{\s*active:\s*true/);
  assert.match(source, /captureTabPage\(tab, chrome\.scripting\)/);
  assert.match(captureSource, /scripting\.executeScript\(\{/);
  assert.match(captureSource, /func:\s*extractPageFromTab/);
  assert.match(captureSource, /func:\s*fetchGoogleDocFromTab/);
  assert.match(source, /chrome\.offscreen\s*\.createDocument\(\{/);
  assert.match(source, /reasons:\s*\['WORKERS',\s*'LOCAL_STORAGE'\]/);
  assert.match(source, /chrome\.runtime\.connect\(\{\s*name:\s*PORT_NAME\s*\}\)/);
  assert.match(source, /const PORT_NAME = 'qumo'/);
  assert.match(source, /type:\s*'hello'/);
  assert.match(source, /type:\s*'set-model-source'/);
  assert.match(source, /type:\s*'set-model'/);
  assert.match(source, /type:\s*'set-api-config'/);
  assert.match(source, /type:\s*'api-secret-save'/);
  assert.match(source, /type:\s*'api-secret-clear'/);
  assert.match(source, /cloudflareBaseUrl/);
  assert.match(source, /apiAccountInput/);
  assert.match(source, /apiRememberCheckbox/);
  assert.match(source, /function apiKeyMissing\(\)/);
  assert.match(source, /API key needed/);
  assert.match(
    source,
    /const config = \{\s*provider: validation\.config\.provider,\s*baseUrl: validation\.config\.baseUrl,\s*model: validation\.config\.model,\s*accountId: validation\.config\.accountId,\s*rememberKey: validation\.config\.rememberKey,\s*\};/,
  );
  assert.doesNotMatch(
    source,
    /postApiConfig\(\s*\{[^}]*apiKey/,
    'the popup must not post an API key to the offscreen engine',
  );
  assert.match(source, /command\.name === 'open-popup'/);
  assert.match(source, /browserInfo\.shortcutsUrl/);
  assert.match(source, /currentBrowser\(\)/);
  assert.match(source, /from '\.\/browser\.js'/);
  assert.match(source, /shortcutNote\.textContent = hints\.join\(' '\)/);
  assert.match(source, /providerSelect\.value = isRemoteProvider\(providerDraft\)/);
  assert.match(source, /chrome\.permissions\.request\(\{ origins: \[pattern\] \}\)/);
  assert.match(source, /chrome\.permissions\.contains\(\{ origins: \[pattern\] \}\)/);
  assert.match(source, /modelSourceSelect\.value = modelSource/);
  assert.match(source, /modelSelect\.value = selectedModelId/);
  assert.match(source, /getModel\(selectedModelId\)\.label/);
  assert.match(source, /aria-expanded/);
  assert.match(source, /chrome\.storage\.local\s*\.set\(/);
  assert.doesNotMatch(source, /mirrorModelChoice\(/);
  assert.doesNotMatch(
    source,
    /MODEL_ID_KEY|MODEL_SOURCE_KEY/,
    'the offscreen engine owns the persisted model choice in localStorage',
  );
  assert.match(
    source,
    /questions: Array\.isArray\(pageContext\.questions\) \? pageContext\.questions : \[\]/,
  );
  assert.doesNotMatch(source, /from '@mlc-ai\/web-llm'/);
  assert.doesNotMatch(source, /new WebWorkerMLCEngine/);
  assert.match(source, /\.textContent\s*=/);
  assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});

test('offscreen engine owns the model, turns thinking off, and keeps page threads', async () => {
  const source = await readSource('offscreen.js');
  assert.match(source, /currentBrowser\(\)\.name/);
  assert.match(source, /import \{ WebWorkerMLCEngine \} from '@mlc-ai\/web-llm'/);
  assert.match(source, /new WebWorkerMLCEngine\(nextWorker, \{/);
  assert.match(source, /nextEngine\.reload\(modelDef\.id\)/);
  assert.match(source, /extra_body:\s*\{\s*enable_thinking:\s*false\s*\}/);
  assert.match(source, /buildQuestionChatMessages\(/);
  assert.match(source, /quizFallback \? '' : questionReference/);
  assert.match(source, /selectRelevantChunks\(referenceChunks, query/);
  assert.match(source, /splitIntoChunks\(effectivePage\.text, CHUNK_CHARS\)/);
  assert.match(source, /isSummaryRequest\(question\)/);
  assert.match(source, /buildChunkSummaryMessages\(chunks\[index\], index, chunks\.length\)/);
  assert.match(source, /buildCombinedSummaryMessages\(notes\)/);
  assert.match(source, /buildChunkScanMessages\(question, chunks\[index\], index, chunks\.length\)/);
  assert.match(source, /referenceChunks = referenceText/);
  assert.match(source, /buildQuizRecallMessages\(item\)/);
  assert.match(source, /matchRecallOption\(recallText, item\)/);
  assert.match(source, /hasReferenceFacts\(referenceText\)/);
  assert.match(source, /normalizeStructuredQuestions\(raw\.questions\)/);
  assert.match(source, /selectQuestionsForPage\(page, run\.mode\)/);
  assert.match(source, /formatQuestionLine\(part, index, item\)/);
  assert.match(source, /extractQuestionContext\(page\.text\)\.referenceText/);
  assert.match(source, /routeAskQuestion\(question, page, historyBefore\)/);
  assert.match(source, /No MCQs found on this page\./);
  assert.match(source, /No questions found on this page\./);
  assert.match(source, /mode:\s*run\.mode/);
  assert.match(source, /history:\s*historyBefore/);
  assert.match(source, /route:\s*run\.route/);
  assert.match(source, /chrome\.runtime\.onConnect\.addListener\(handleConnect\)/);
  assert.match(source, /const PORT_NAME = 'qumo'/);
  assert.match(source, /port\.name !== PORT_NAME/);
  assert.match(source, /engine\.interruptGenerate\(\)/);
  assert.match(source, /isRecoverableLocalModelError\(error\)/);
  assert.match(source, /async function verifyLocalModelReady\(nextEngine, modelId\)/);
  assert.match(source, /await nextEngine\.getMessage\(modelId\)/);
  assert.match(source, /async function recoverLocalModel\(run\)/);
  assert.match(source, /const reloaded = await recoverLocalModel\(run\)/);
  assert.match(source, /await verifyLocalModelReady\(nextEngine, modelDef\.id\)/);
  assert.match(source, /friendlyLocalModelError\(error, currentBrowser\(\)\.name\)/);
  assert.match(source, /The GPU runtime was reset while loading the model; retrying with a fresh worker\./);
  assert.match(source, /The GPU reset while loading the model\. Retrying…/);
  assert.match(source, /for \(const chunkUsage of chunkUsages\) collectUsage\(chunkUsage\)/);
  assert.match(
    source,
    /Reloading the model after the browser unloaded it…/,
  );
  assert.match(
    source,
    /The on-device model did not finish loading\. Press Retry to reload it\./,
  );
  assert.match(source, /worker !== nextWorker \|\| seq !== loadSeq/);
  assert.match(source, /localStorage\.setItem\(STORAGE_KEY/);
  assert.match(source, /const SETTINGS_STORAGE_KEY = 'qumo\.settings\.v1'/);
  assert.match(source, /function loadSettings\(\)/);
  assert.match(source, /function persistSettings\(\)/);
  assert.match(source, /persistSettings\(\)/);
  assert.match(source, /reloadModel\(\)/);
  assert.match(source, /streamChatCompletion\(/);
  assert.match(source, /testApiConnection\(\{ config: apiConfig \}\)/);
  assert.match(source, /message\.type === 'test-api'/);
  assert.match(source, /type: 'api-test-result'/);
  assert.match(source, /type === 'set-api-config'/);
  assert.match(source, /publicApiConfig\(apiConfig\)/);
  assert.match(source, /resolveStoredApiConfig\(storedRaw\)/);
  assert.match(
    source,
    /migrateApiConfigDefaults\(\s*stored\[API_CONFIG_KEY\],\s*stored\[API_DEFAULTS_VERSION_KEY\],\s*\)/,
  );
  assert.match(source, /apiConfig = await loadApiConfig\(storedApiRaw\)/);
  assert.match(source, /\[API_CONFIG_KEY\]: apiConfigForStorage\(apiConfig\)/);
  assert.match(source, /\[API_DEFAULTS_VERSION_KEY\]: API_DEFAULTS_VERSION/);
  assert.doesNotMatch(
    source,
    /\[API_CONFIG_KEY\]:\s*apiConfig\s*,/,
    'offscreen localStorage must never receive the full API config with its key',
  );
  assert.match(source, /type: 'api-secret-save'/);
  assert.match(source, /type: 'api-secret-load'/);
  assert.doesNotMatch(
    source,
    /type: 'api-secret-clear'/,
    'offscreen must not clear the key store; startup hydration can race a newly saved key',
  );
  assert.match(source, /reason: 'api-key-missing'/);
  assert.match(source, /getApiProvider\(apiConfig\.provider\)\.needsKey/);
  assert.match(source, /\.then\(\(\) => settingsReady\)/);
  assert.match(source, /current\.abortController\.abort\(\)/);
  assert.match(source, /const stored = loadSettings\(\)/);
  assert.match(source, /prepareBundledModel\(seq, selectedModelId\)/);
  assert.match(source, /caches\.open\(scope\)/);
  assert.match(source, /cache\.match\(file\.url\)/);
  assert.match(source, /existingBytes !== file\.bytes/);
  assert.match(source, /message\.type === 'set-model'/);
  assert.match(source, /message\.type === 'set-model-source'/);
  assert.match(source, /modelBundleManifestPath\(modelId\)/);
  assert.match(source, /MODEL_ID_KEY/);
  assert.doesNotMatch(source, /chrome\.storage\.local/);
  assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});

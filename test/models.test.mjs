import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prebuiltAppConfig } from '@mlc-ai/web-llm';
import { DEFAULT_MODEL, DEFAULT_MODEL_ID, MODELS, getModel } from '../src/models.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('default model id exists in the installed WebLLM package', () => {
  assert.equal(DEFAULT_MODEL_ID, 'Qwen3-1.7B-q4f16_1-MLC');
  const record = prebuiltAppConfig.model_list.find(
    (candidate) => candidate.model_id === DEFAULT_MODEL_ID,
  );
  assert.ok(record, 'default model missing from prebuiltAppConfig');
  assert.equal(record.model, 'https://huggingface.co/mlc-ai/Qwen3-1.7B-q4f16_1-MLC');
  assert.equal(
    record.model_lib,
    'https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/Qwen3-1.7B-q4f16_1_cs1k-webgpu.wasm',
  );
});

test('only the default model is selectable in phase 1', () => {
  assert.deepEqual(MODELS, [DEFAULT_MODEL]);
  assert.equal(DEFAULT_MODEL.id, DEFAULT_MODEL_ID);
  assert.equal(getModel(DEFAULT_MODEL_ID), DEFAULT_MODEL);
  assert.throws(() => getModel('Qwen3-4B-q4f16_1-MLC'), /Unknown model/);
});

test('worker replaces remote model_lib with the local bundled wasm', async () => {
  const source = await readFile(path.join(ROOT, 'src/worker.js'), 'utf8');
  assert.match(source, /model_lib: new URL\(model\.wasmFile, self\.location\.href\)\.href/);
  assert.match(source, /new WebWorkerMLCEngineHandler\(\)/);
  assert.doesNotMatch(source, /raw\.githubusercontent\.com/);
});

test('popup captures the active page and turns Qwen3 thinking off', async () => {
  const source = await readFile(path.join(ROOT, 'src/popup.js'), 'utf8');
  assert.match(source, /chrome\.tabs\.query\(\{\s*active:\s*true/);
  assert.match(source, /chrome\.scripting\.executeScript\(\{/);
  assert.match(source, /func:\s*extractPageFromTab/);
  assert.match(source, /func:\s*fetchGoogleDocFromTab/);
  assert.match(source, /buildChatMessages\(question, page\)/);
  assert.match(source, /extra_body:\s*\{\s*enable_thinking:\s*false\s*\}/);
  assert.match(source, /\.textContent\s*=/);
  assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});

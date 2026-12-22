import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prebuiltAppConfig } from '@mlc-ai/web-llm';
import { DEFAULT_MODEL, DEFAULT_MODEL_ID, MODELS, getModel } from '../src/models.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSource = (file) => readFile(path.join(ROOT, 'src', file), 'utf8');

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
  const source = await readSource('worker.js');
  assert.match(source, /model_lib: new URL\(model\.wasmFile, self\.location\.href\)\.href/);
  assert.match(source, /new WebWorkerMLCEngineHandler\(\)/);
  assert.doesNotMatch(source, /raw\.githubusercontent\.com/);
});

test('popup captures the active page and keeps the engine in an offscreen document', async () => {
  const source = await readSource('popup.js');
  assert.match(source, /chrome\.tabs\.query\(\{\s*active:\s*true/);
  assert.match(source, /chrome\.scripting\.executeScript\(\{/);
  assert.match(source, /func:\s*extractPageFromTab/);
  assert.match(source, /func:\s*fetchGoogleDocFromTab/);
  assert.match(source, /chrome\.offscreen\s*\.createDocument\(\{/);
  assert.match(source, /reasons:\s*\['WORKERS',\s*'LOCAL_STORAGE'\]/);
  assert.match(source, /chrome\.runtime\.connect\(\{\s*name:\s*PORT_NAME\s*\}\)/);
  assert.match(source, /const PORT_NAME = 'page-notes'/);
  assert.match(source, /type:\s*'hello'/);
  assert.doesNotMatch(source, /from '@mlc-ai\/web-llm'/);
  assert.doesNotMatch(source, /new WebWorkerMLCEngine/);
  assert.match(source, /\.textContent\s*=/);
  assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});

test('offscreen engine owns the model, turns thinking off, and keeps page threads', async () => {
  const source = await readSource('offscreen.js');
  assert.match(source, /import \{ WebWorkerMLCEngine \} from '@mlc-ai\/web-llm'/);
  assert.match(source, /new WebWorkerMLCEngine\(nextWorker, \{/);
  assert.match(source, /nextEngine\.reload\(DEFAULT_MODEL_ID\)/);
  assert.match(source, /extra_body:\s*\{\s*enable_thinking:\s*false\s*\}/);
  assert.match(source, /buildQuestionChatMessages\(item, referenceText, \{/);
  assert.match(source, /formatQuestionLine\(part, index, item\)/);
  assert.match(source, /extractQuestionContext\(page\.text\)\.referenceText/);
  assert.match(source, /routeAskQuestion\(question, page, historyBefore\)/);
  assert.match(source, /No MCQs found on this page\./);
  assert.match(source, /No questions found on this page\./);
  assert.match(source, /mode:\s*run\.mode/);
  assert.match(source, /history:\s*historyBefore/);
  assert.match(source, /route:\s*run\.route/);
  assert.match(source, /chrome\.runtime\.onConnect\.addListener\(handleConnect\)/);
  assert.match(source, /const PORT_NAME = 'page-notes'/);
  assert.match(source, /port\.name !== PORT_NAME/);
  assert.match(source, /engine\.interruptGenerate\(\)/);
  assert.match(source, /worker !== nextWorker \|\| seq !== loadSeq/);
  assert.match(source, /localStorage\.setItem\(STORAGE_KEY/);
  assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});

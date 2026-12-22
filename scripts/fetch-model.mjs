import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { DEFAULT_MODEL, MODELS, getModel } from '../src/models.js';

// Developer helper: populate models/<modelId>/ so `npm run build` can bundle a
// copy of the model into dist/ for offline use. Normal download-once builds do
// not need this script. Pass a model ID, `all`, or set PAGE_NOTES_MODEL_ID to
// fetch a specific model; the default is the default model (Qwen3.5-4B).
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requestedModel =
  process.argv[2] || process.env.PAGE_NOTES_MODEL_ID || DEFAULT_MODEL.id;
const customOut = process.env.PAGE_NOTES_MODEL_DIR
  ? path.resolve(process.env.PAGE_NOTES_MODEL_DIR)
  : null;
const CONCURRENCY = 4;
let MODELS_TO_FETCH;

try {
  if (requestedModel === 'all') {
    if (process.env.PAGE_NOTES_MODEL_DIR) {
      throw new Error('PAGE_NOTES_MODEL_DIR cannot be combined with `all`.');
    }
    MODELS_TO_FETCH = MODELS;
  } else {
    MODELS_TO_FETCH = [getModel(requestedModel)];
  }
} catch (error) {
  console.error('[model] Failed:', error.message);
  process.exit(1);
}

async function sizeOf(file) {
  try {
    return (await stat(file)).size;
  } catch (error) {
    if (error.code === 'ENOENT') return -1;
    throw error;
  }
}

function checkName(name) {
  if (
    typeof name !== 'string' ||
    !name ||
    name.includes('/') ||
    name.includes('\\') ||
    name.includes('..')
  ) {
    throw new Error(`Unsafe model file name: ${name}`);
  }
}

async function download(outDir, baseUrl, name, expectedBytes) {
  checkName(name);
  const dest = path.join(outDir, name);
  const existing = await sizeOf(dest);
  if (expectedBytes !== undefined && existing === expectedBytes) {
    console.log(`[model] already downloaded: ${name}`);
    return;
  }

  console.log(`[model] downloading: ${name}`);
  const response = await fetch(new URL(name, baseUrl));
  if (!response.ok) {
    throw new Error(`Could not download ${name} (HTTP ${response.status}).`);
  }
  const temp = `${dest}.part`;
  await pipeline(Readable.fromWeb(response.body), createWriteStream(temp));
  const actual = await sizeOf(temp);
  if (expectedBytes !== undefined && actual !== expectedBytes) {
    await rm(temp, { force: true });
    throw new Error(
      `${name} downloaded ${actual} bytes; expected ${expectedBytes}.`,
    );
  }
  await rename(temp, dest);
  console.log(`[model] saved: ${name} (${actual} bytes)`);
}

async function fetchModel(model) {
  const outDir = customOut ?? path.join(ROOT, 'models', model.id);
  console.log(`[model] ${model.id} -> ${path.relative(ROOT, outDir) || outDir}`);
  await mkdir(outDir, { recursive: true });
  const tensorCachePath = path.join(outDir, 'tensor-cache.json');
  if ((await sizeOf(tensorCachePath)) < 0) {
    await download(outDir, model.cacheBaseUrl, 'tensor-cache.json');
  }
  const tensorCache = JSON.parse(await readFile(tensorCachePath, 'utf8'));
  if (!Array.isArray(tensorCache.records) || tensorCache.records.length === 0) {
    throw new Error('tensor-cache.json has no parameter shard records.');
  }

  await download(outDir, model.cacheBaseUrl, 'mlc-chat-config.json');
  await download(outDir, model.cacheBaseUrl, 'tokenizer.json');

  const queue = tensorCache.records.filter(
    (record) => record && typeof record.dataPath === 'string',
  );
  let next = 0;
  const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    while (next < queue.length) {
      const record = queue[next];
      next += 1;
      await download(outDir, model.cacheBaseUrl, record.dataPath, record.nbytes);
    }
  });
  await Promise.all(workers);
  console.log(`[model] Ready in ${path.relative(ROOT, outDir) || outDir}.`);
}

async function main() {
  for (const model of MODELS_TO_FETCH) await fetchModel(model);
  console.log(
    '[model] Run `npm run build` to bundle present models into dist/, or use PAGE_NOTES_BUNDLE_MODEL=0 for download-once.',
  );
}

main().catch((error) => {
  console.error('[model] Failed:', error.message);
  process.exitCode = 1;
});

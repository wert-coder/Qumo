import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { DEFAULT_MODEL, MODELS, getModel } from '../src/models.js';
import {
  getLockedModel,
  hashFile,
  loadModelLock,
  requiredModelFiles,
} from './model-lock.mjs';

// Developer helper: populate models/<modelId>/ so `npm run build` can bundle a
// copy of the model into dist/ for offline use. Normal download-once builds do
// not need this script. Pass a model ID, `all`, or set QUMO_MODEL_ID to
// fetch a specific model; the default is the default model (Qwen3.5-4B).
// Downloads use the pinned Hugging Face revision in src/models.js and verify
// every file's size and SHA-256 against src/model-checksums.json.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requestedModel =
  process.argv[2] || process.env.QUMO_MODEL_ID || DEFAULT_MODEL.id;
const customOut = process.env.QUMO_MODEL_DIR
  ? path.resolve(process.env.QUMO_MODEL_DIR)
  : null;
const CONCURRENCY = 4;
let MODELS_TO_FETCH;

try {
  if (requestedModel === 'all') {
    if (process.env.QUMO_MODEL_DIR) {
      throw new Error('QUMO_MODEL_DIR cannot be combined with `all`.');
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

async function verifyFile(filePath, expected) {
  if ((await sizeOf(filePath)) !== expected.bytes) return false;
  return (await hashFile(filePath)) === expected.sha256;
}

async function download(outDir, baseUrl, file) {
  const dest = path.join(outDir, file.path);
  if (await verifyFile(dest, file)) {
    console.log(`[model] already verified: ${file.path}`);
    return;
  }
  const existing = await sizeOf(dest);
  if (existing >= 0) {
    console.warn(`[model] replacing damaged cached file: ${file.path}`);
  }

  console.log(`[model] downloading: ${file.path}`);
  const response = await fetch(new URL(file.path, baseUrl));
  if (!response.ok) {
    throw new Error(`Could not download ${file.path} (HTTP ${response.status}).`);
  }
  if (!response.body) {
    throw new Error(`Could not download ${file.path} (empty response).`);
  }
  const temp = `${dest}.part`;
  try {
    await pipeline(Readable.fromWeb(response.body), createWriteStream(temp));
    const actual = await sizeOf(temp);
    if (actual !== file.bytes) {
      throw new Error(
        `${file.path} downloaded ${actual} bytes; expected ${file.bytes}.`,
      );
    }
    const digest = await hashFile(temp);
    if (digest !== file.sha256) {
      throw new Error(
        `${file.path} failed SHA-256 verification (expected ${file.sha256}, got ${digest}).`,
      );
    }
    await rename(temp, dest);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
  console.log(`[model] saved: ${file.path} (${file.bytes} bytes)`);
}

async function fetchModel(model, lock) {
  const locked = getLockedModel(lock, model);
  const outDir = customOut ?? path.join(ROOT, 'models', model.id);
  console.log(`[model] ${model.id} -> ${path.relative(ROOT, outDir) || outDir}`);
  await mkdir(outDir, { recursive: true });

  // tensor-cache.json is small and verified against the lock before its
  // records are trusted to describe the parameter shards.
  const tensorCacheEntry = locked.files['tensor-cache.json'];
  if (!tensorCacheEntry) {
    throw new Error(`src/model-checksums.json is missing ${model.id}/tensor-cache.json.`);
  }
  await download(outDir, model.cacheBaseUrl, {
    path: 'tensor-cache.json',
    cache: 'webllm/model',
    bytes: tensorCacheEntry.bytes,
    sha256: tensorCacheEntry.sha256,
  });
  let tensorCache;
  try {
    tensorCache = JSON.parse(
      await readFile(path.join(outDir, 'tensor-cache.json'), 'utf8'),
    );
  } catch (error) {
    throw new Error(`tensor-cache.json is not valid JSON: ${error.message}`);
  }
  const files = requiredModelFiles(model.id, tensorCache, locked);

  const queue = files.filter((file) => file.path !== 'tensor-cache.json');
  let next = 0;
  const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    while (next < queue.length) {
      const file = queue[next];
      next += 1;
      await download(outDir, model.cacheBaseUrl, file);
    }
  });
  await Promise.all(workers);
  console.log(
    `[model] Ready in ${path.relative(ROOT, outDir) || outDir} (${files.length} files verified).`,
  );
}

async function main() {
  const lock = await loadModelLock();
  for (const model of MODELS_TO_FETCH) await fetchModel(model, lock);
  console.log(
    '[model] Run `npm run build` to bundle present models into dist/, or use QUMO_BUNDLE_MODEL=0 for download-once.',
  );
}

main().catch((error) => {
  console.error('[model] Failed:', error.message);
  process.exitCode = 1;
});

import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { DEFAULT_MODEL } from '../src/models.js';

// Developer helper: populate models/ so `npm run build` can bundle a copy of
// the model into dist/ for offline use. Normal download-once builds do not
// need this script.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.env.PAGE_NOTES_MODEL_DIR
  ? path.resolve(process.env.PAGE_NOTES_MODEL_DIR)
  : path.join(ROOT, 'models');
const BASE = DEFAULT_MODEL.cacheBaseUrl;
const CONCURRENCY = 4;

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

async function download(name, expectedBytes) {
  checkName(name);
  const dest = path.join(OUT, name);
  const existing = await sizeOf(dest);
  if (expectedBytes !== undefined && existing === expectedBytes) {
    console.log(`[model] already downloaded: ${name}`);
    return;
  }

  console.log(`[model] downloading: ${name}`);
  const response = await fetch(new URL(name, BASE));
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

async function main() {
  await mkdir(OUT, { recursive: true });
  const tensorCachePath = path.join(OUT, 'tensor-cache.json');
  if ((await sizeOf(tensorCachePath)) < 0) {
    await download('tensor-cache.json');
  }
  const tensorCache = JSON.parse(await readFile(tensorCachePath, 'utf8'));
  if (!Array.isArray(tensorCache.records) || tensorCache.records.length === 0) {
    throw new Error('tensor-cache.json has no parameter shard records.');
  }

  await download('mlc-chat-config.json');
  await download('tokenizer.json');

  const queue = tensorCache.records.filter(
    (record) => record && typeof record.dataPath === 'string',
  );
  let next = 0;
  const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    while (next < queue.length) {
      const record = queue[next];
      next += 1;
      await download(record.dataPath, record.nbytes);
    }
  });
  await Promise.all(workers);
  console.log(`[model] Ready in ${path.relative(ROOT, OUT) || OUT}.`);
  console.log('[model] Run `npm run build` to bundle it into dist/, or use PAGE_NOTES_BUNDLE_MODEL=0 for download-once.');
}

main().catch((error) => {
  console.error('[model] Failed:', error.message);
  process.exitCode = 1;
});

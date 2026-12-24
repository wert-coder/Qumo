// Shared checksum and pinned-revision validation for developer scripts.
// The browser extension itself never imports this file (only Node scripts do).
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MODEL_LOCK_PATH = path.join(ROOT, 'src', 'model-checksums.json');

export function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex');
}

export function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

function isSafeModelPath(filePath) {
  return (
    typeof filePath === 'string' &&
    filePath.length > 0 &&
    /^[A-Za-z0-9._-]+$/.test(filePath) &&
    !filePath.includes('..')
  );
}

function isLockedFile(entry) {
  return (
    entry &&
    typeof entry === 'object' &&
    Number.isSafeInteger(entry.bytes) &&
    entry.bytes > 0 &&
    typeof entry.sha256 === 'string' &&
    /^[0-9a-f]{64}$/.test(entry.sha256)
  );
}

export async function loadModelLock(lockPath = MODEL_LOCK_PATH) {
  let raw;
  try {
    raw = JSON.parse(await readFile(lockPath, 'utf8'));
  } catch (error) {
    throw new Error(`Could not read ${path.basename(lockPath)}: ${error.message}`);
  }
  if (
    !raw ||
    raw.version !== 1 ||
    !raw.models ||
    typeof raw.models !== 'object' ||
    Array.isArray(raw.models)
  ) {
    throw new Error('src/model-checksums.json has an unsupported format.');
  }
  return raw;
}

export function getLockedModel(lock, model) {
  const entry = lock.models?.[model.id];
  if (!entry || typeof entry !== 'object') {
    throw new Error(`src/model-checksums.json has no entry for ${model.id}.`);
  }
  if (typeof entry.revision !== 'string' || !/^[0-9a-f]{40}$/.test(entry.revision)) {
    throw new Error(`src/model-checksums.json has no valid revision for ${model.id}.`);
  }
  if (model.revision !== entry.revision) {
    throw new Error(
      `${model.id} must pin revision ${entry.revision} in src/models.js.`,
    );
  }
  const expectedBaseUrl = `${model.remoteUrl}/resolve/${entry.revision}/`;
  if (model.cacheBaseUrl !== expectedBaseUrl) {
    throw new Error(
      `${model.id} cacheBaseUrl must be the pinned URL ${expectedBaseUrl}.`,
    );
  }
  if (!entry.files || typeof entry.files !== 'object' || Array.isArray(entry.files)) {
    throw new Error(`src/model-checksums.json has no file checksums for ${model.id}.`);
  }
  let totalBytes = 0;
  for (const [filePath, file] of Object.entries(entry.files)) {
    if (!isSafeModelPath(filePath)) {
      throw new Error(`src/model-checksums.json has an unsafe path for ${model.id}: ${filePath}`);
    }
    if (!isLockedFile(file)) {
      throw new Error(`src/model-checksums.json has an invalid checksum for ${model.id}/${filePath}.`);
    }
    totalBytes += file.bytes;
  }
  if (entry.totalBytes !== totalBytes) {
    throw new Error(
      `src/model-checksums.json totalBytes for ${model.id} is ${entry.totalBytes}, but its files sum to ${totalBytes}.`,
    );
  }
  return entry;
}

const FIXED_FILES = [
  { path: 'mlc-chat-config.json', cache: 'webllm/config' },
  { path: 'tokenizer.json', cache: 'webllm/model' },
  { path: 'tensor-cache.json', cache: 'webllm/model' },
];

/**
 * Validate tensor-cache.json against the checksum lock and return every file
 * WebLLM needs, in download order, with its expected size and SHA-256. The lock
 * must describe exactly this set so missing or unexpected files fail early.
 */
export function requiredModelFiles(modelId, tensorCache, locked) {
  if (
    !tensorCache ||
    typeof tensorCache !== 'object' ||
    !Array.isArray(tensorCache.records) ||
    tensorCache.records.length === 0
  ) {
    throw new Error(`models/${modelId}/tensor-cache.json has no parameter shard records.`);
  }
  const files = [];
  const seen = new Set();
  for (const fixed of FIXED_FILES) {
    const expected = locked.files[fixed.path];
    if (!isLockedFile(expected)) {
      throw new Error(
        `src/model-checksums.json is missing ${modelId}/${fixed.path}.`,
      );
    }
    files.push({ ...fixed, bytes: expected.bytes, sha256: expected.sha256 });
    seen.add(fixed.path);
  }
  for (const record of tensorCache.records) {
    if (!record || typeof record !== 'object') {
      throw new Error(`models/${modelId}/tensor-cache.json has an invalid record.`);
    }
    const filePath = record.dataPath;
    if (!isSafeModelPath(filePath)) {
      throw new Error(`tensor-cache.json has an unsafe dataPath: ${String(filePath)}`);
    }
    if (!Number.isSafeInteger(record.nbytes) || record.nbytes <= 0) {
      throw new Error(`tensor-cache.json has an invalid size for ${filePath}.`);
    }
    if (seen.has(filePath)) {
      const existing = files.find((file) => file.path === filePath);
      if (existing.bytes !== record.nbytes) {
        throw new Error(`tensor-cache.json lists ${filePath} with conflicting sizes.`);
      }
      continue;
    }
    const expected = locked.files[filePath];
    if (!isLockedFile(expected)) {
      throw new Error(
        `src/model-checksums.json is missing ${modelId}/${filePath} from tensor-cache.json.`,
      );
    }
    if (expected.bytes !== record.nbytes) {
      throw new Error(
        `models/${modelId}/${filePath} expects ${record.nbytes} bytes in tensor-cache.json, but src/model-checksums.json has ${expected.bytes}.`,
      );
    }
    files.push({
      path: filePath,
      cache: 'webllm/model',
      bytes: expected.bytes,
      sha256: expected.sha256,
    });
    seen.add(filePath);
  }
  const lockedNames = Object.keys(locked.files).sort();
  const requiredNames = [...seen].sort();
  const extra = lockedNames.filter((name) => !seen.has(name));
  if (extra.length > 0) {
    throw new Error(
      `src/model-checksums.json lists files Qumo does not use for ${modelId}: ${extra.join(', ')}`,
    );
  }
  if (requiredNames.length !== lockedNames.length) {
    throw new Error(`src/model-checksums.json does not match the files needed for ${modelId}.`);
  }
  const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
  if (totalBytes !== locked.totalBytes) {
    throw new Error(
      `src/model-checksums.json totalBytes for ${modelId} is ${locked.totalBytes}, but required files sum to ${totalBytes}.`,
    );
  }
  return files;
}

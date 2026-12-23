import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { copyFile, cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODELS, MODEL_BUNDLE_MANIFEST } from '../src/models.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const VENDOR = path.join(ROOT, 'vendor');
const MODEL_SRC = path.join(ROOT, 'models');
const MODEL_DIST = path.join(DIST, 'models');

// Pinned WebAssembly runtime libraries from @mlc-ai/web-llm 0.2.89's
// prebuiltAppConfig (modelVersion "v0_2_87/base"). They are copied into dist/
// so the extension never fetches executable code at runtime.
const RUNTIME_LIBS = [
  {
    file: 'Qwen3.5-4B-q4f16_1_cs1k-webgpu.wasm',
    url: 'https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/Qwen3.5-4B-q4f16_1_cs1k-webgpu.wasm',
    sha256: '678b0de0a58403011036d32eae82c8b81a10a87f6abb9622ee97db45df96464b',
  },
  {
    file: 'Qwen3-1.7B-q4f16_1_cs1k-webgpu.wasm',
    url: 'https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/Qwen3-1.7B-q4f16_1_cs1k-webgpu.wasm',
    sha256: '363f4dbb789f0518e52295d1f4685d2d61feae4ac4e2a6a95621e4af29450bd7',
  },
  {
    file: 'Qwen3-4B-q4f16_1_cs1k-webgpu.wasm',
    url: 'https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/Qwen3-4B-q4f16_1_cs1k-webgpu.wasm',
    sha256: '2afc399ed01d8ae641beac0528567c8ce22e8c9c7203ba0827c44e13c62be99c',
  },
];

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

async function loadRuntimeLib(lib) {
  const cachedPath = path.join(VENDOR, lib.file);
  try {
    const cached = await readFile(cachedPath);
    if (sha256(cached) === lib.sha256) return cached;
    console.warn(`[build] ${lib.file} failed its SHA-256 check; downloading again.`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  console.log(`[build] Downloading runtime library ${lib.file} (one-time cache)…`);
  const response = await fetch(lib.url);
  if (!response.ok) {
    throw new Error(`Could not download ${lib.url} (HTTP ${response.status}).`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  const actual = sha256(buffer);
  if (actual !== lib.sha256) {
    throw new Error(
      `SHA-256 mismatch for ${lib.file}: expected ${lib.sha256}, got ${actual}.`,
    );
  }
  await mkdir(VENDOR, { recursive: true });
  await writeFile(cachedPath, buffer);
  return buffer;
}

async function copyStaticFiles() {
  await cp(path.join(SRC, 'manifest.json'), path.join(DIST, 'manifest.json'));
  await cp(path.join(SRC, 'popup.html'), path.join(DIST, 'popup.html'));
  await cp(path.join(SRC, 'offscreen.html'), path.join(DIST, 'offscreen.html'));
  await cp(path.join(SRC, 'styles.css'), path.join(DIST, 'styles.css'));
  await cp(path.join(SRC, 'icons'), path.join(DIST, 'icons'), { recursive: true });
  await cp(path.join(ROOT, 'LICENSE'), path.join(DIST, 'LICENSE'));
  await cp(path.join(ROOT, 'THIRD_PARTY_NOTICES.md'), path.join(DIST, 'THIRD_PARTY_NOTICES.md'));
}

async function copyRuntimeLibs() {
  const wasmDir = path.join(DIST, 'wasm');
  await mkdir(wasmDir, { recursive: true });
  for (const lib of RUNTIME_LIBS) {
    const buffer = await loadRuntimeLib(lib);
    await writeFile(path.join(wasmDir, lib.file), buffer);
  }
}

function safeModelPath(filePath) {
  return (
    typeof filePath === 'string' &&
    filePath.length > 0 &&
    !filePath.includes('/') &&
    !filePath.includes('\\') &&
    !filePath.includes('..')
  );
}

/**
 * Copy optional model files from models/<modelId>/ into dist/models/<modelId>/
 * and write a per-model manifest the offscreen document uses to seed WebLLM's
 * browser cache. The extension still uses WebLLM's normal Hugging Face URLs as
 * cache keys, so the same engine code works for bundled and download-once
 * builds.
 */
async function bundleModelFor(model, setting) {
  const sourceDir = path.join(MODEL_SRC, model.id);
  const destDir = path.join(MODEL_DIST, model.id);
  let tensorCacheSource;
  try {
    tensorCacheSource = await readFile(path.join(sourceDir, 'tensor-cache.json'), 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    if (setting === '1' || setting === 'true' || setting === 'on') {
      throw new Error(
        `QUMO_BUNDLE_MODEL is enabled but models/${model.id}/tensor-cache.json is missing.`,
      );
    }
    return null;
  }

  const tensorCache = JSON.parse(tensorCacheSource);
  if (!Array.isArray(tensorCache.records) || tensorCache.records.length === 0) {
    throw new Error(`models/${model.id}/tensor-cache.json has no parameter shard records.`);
  }

  const files = [
    { path: 'mlc-chat-config.json', cache: 'webllm/config' },
    { path: 'tokenizer.json', cache: 'webllm/model' },
    { path: 'tensor-cache.json', cache: 'webllm/model' },
  ];
  const seen = new Set(files.map((file) => file.path));
  for (const record of tensorCache.records) {
    if (!safeModelPath(record.dataPath)) {
      throw new Error(`Unsafe model shard path: ${record.dataPath}`);
    }
    if (seen.has(record.dataPath)) continue;
    seen.add(record.dataPath);
    files.push({
      path: record.dataPath,
      cache: 'webllm/model',
      expectedBytes: record.nbytes,
    });
  }

  await mkdir(destDir, { recursive: true });
  const entries = [];
  let totalBytes = 0;
  for (const file of files) {
    const source = path.join(sourceDir, file.path);
    const info = await stat(source).catch((error) => {
      if (error.code === 'ENOENT') {
        throw new Error(
          `models/${model.id}/${file.path} is missing. Add the complete model bundle or build with QUMO_BUNDLE_MODEL=0.`,
        );
      }
      throw error;
    });
    if (!info.isFile()) {
      throw new Error(`models/${model.id}/${file.path} is not a file.`);
    }
    if (file.expectedBytes !== undefined && info.size !== file.expectedBytes) {
      throw new Error(
        `models/${model.id}/${file.path} is ${info.size} bytes; tensor-cache.json expects ${file.expectedBytes}.`,
      );
    }
    await copyFile(source, path.join(destDir, file.path));
    entries.push({
      path: file.path,
      cache: file.cache,
      bytes: info.size,
    });
    totalBytes += info.size;
  }

  const manifest = {
    version: 1,
    modelId: model.id,
    baseUrl: model.cacheBaseUrl,
    files: entries,
    totalBytes,
  };
  await writeFile(
    path.join(destDir, MODEL_BUNDLE_MANIFEST),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  const mb = (totalBytes / (1024 * 1024)).toFixed(1);
  console.log(
    `[build] Bundled model ${model.id}: ${entries.length} files, ${mb} MB.`,
  );
  return manifest;
}

async function bundleModels() {
  const setting = String(process.env.QUMO_BUNDLE_MODEL || 'auto').toLowerCase();
  if (setting === '0' || setting === 'false' || setting === 'off') {
    console.log('[build] Model bundle disabled; building download-once mode.');
    return [];
  }

  const bundled = [];
  for (const model of MODELS) {
    const manifest = await bundleModelFor(model, setting);
    if (manifest) bundled.push(manifest);
  }
  if (bundled.length === 0) {
    console.log('[build] No models/ folders found; building download-once mode.');
  }
  return bundled;
}

async function bundleScripts() {
  await build({
    absWorkingDir: ROOT,
    entryPoints: {
      background: 'src/background.js',
      popup: 'src/popup.js',
      offscreen: 'src/offscreen.js',
      worker: 'src/worker.js',
    },
    outdir: 'dist',
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome120'],
    legalComments: 'none',
    logLevel: 'warning',
  });
}

async function main() {
  await rm(DIST, { recursive: true, force: true });
  await mkdir(DIST, { recursive: true });
  await copyStaticFiles();
  await copyRuntimeLibs();
  const bundled = await bundleModels();
  await bundleScripts();

  for (const file of [
    'background.js',
    'popup.js',
    'offscreen.js',
    'worker.js',
    'popup.html',
    'offscreen.html',
    'styles.css',
    'manifest.json',
  ]) {
    const buffer = await readFile(path.join(DIST, file));
    const kb = (buffer.length / 1024).toFixed(1);
    console.log(`[build] dist/${file} (${kb} kB)`);
  }
  console.log(
    `[build] Done (${bundled.length ? `bundled: ${bundled.map((model) => model.modelId).join(', ')}` : 'download-once model'}). Load dist/ as an unpacked extension in a Chromium browser (Brave, Chrome, Edge, or similar).`,
  );
}

main().catch((error) => {
  console.error('[build] Failed:', error.message);
  process.exitCode = 1;
});

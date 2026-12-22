import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const VENDOR = path.join(ROOT, 'vendor');

// Pinned WebAssembly runtime libraries from @mlc-ai/web-llm 0.2.89's
// prebuiltAppConfig (modelVersion "v0_2_87/base"). They are copied into dist/
// so the extension never fetches executable code at runtime.
const RUNTIME_LIBS = [
  {
    file: 'Qwen3-1.7B-q4f16_1_cs1k-webgpu.wasm',
    url: 'https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/Qwen3-1.7B-q4f16_1_cs1k-webgpu.wasm',
    sha256: '363f4dbb789f0518e52295d1f4685d2d61feae4ac4e2a6a95621e4af29450bd7',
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
}

async function copyRuntimeLibs() {
  const wasmDir = path.join(DIST, 'wasm');
  await mkdir(wasmDir, { recursive: true });
  for (const lib of RUNTIME_LIBS) {
    const buffer = await loadRuntimeLib(lib);
    await writeFile(path.join(wasmDir, lib.file), buffer);
  }
}

async function bundleScripts() {
  await build({
    absWorkingDir: ROOT,
    entryPoints: {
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
  await bundleScripts();

  for (const file of [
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
  console.log('[build] Done. Load dist/ as an unpacked extension in Brave.');
}

main().catch((error) => {
  console.error('[build] Failed:', error.message);
  process.exitCode = 1;
});

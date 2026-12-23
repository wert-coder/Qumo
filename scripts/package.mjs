import { access, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeZip } from './zip.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const REQUIRED_DIST_FILES = [
  'manifest.json',
  'background.js',
  'popup.js',
  'offscreen.js',
  'worker.js',
  'popup.html',
  'offscreen.html',
  'styles.css',
  'LICENSE',
  'THIRD_PARTY_NOTICES.md',
];

export function packageOutputName(version, bundled) {
  return `qumo-v${version}-${bundled ? 'bundled' : 'download-once'}.zip`;
}

export async function countBundledModels(distDir) {
  let entries;
  try {
    entries = await readdir(path.join(distDir, 'models'), { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return 0;
    throw error;
  }
  let count = 0;
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      await access(path.join(distDir, 'models', entry.name, 'bundle.json'));
      count += 1;
    } catch {
      // Not a bundled model folder.
    }
  }
  return count;
}

export async function validateDist(distDir, expectedVersion) {
  for (const file of REQUIRED_DIST_FILES) {
    try {
      await access(path.join(distDir, file));
    } catch {
      throw new Error(`dist/${file} is missing. Run "npm run build" before packaging.`);
    }
  }
  const manifest = JSON.parse(await readFile(path.join(distDir, 'manifest.json'), 'utf8'));
  if (manifest.name !== 'Qumo') {
    throw new Error('dist/manifest.json is not a Qumo manifest.');
  }
  if (expectedVersion && manifest.version !== expectedVersion) {
    throw new Error(
      `dist/manifest.json is version ${manifest.version}, but package.json is ${expectedVersion}. Run "npm run build" before packaging.`,
    );
  }
  return manifest;
}

export async function packageExtension({
  root = ROOT,
  outFile,
  log = console.log,
} = {}) {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const distDir = path.join(root, 'dist');
  const manifest = await validateDist(distDir, pkg.version);
  const bundledCount = await countBundledModels(distDir);
  const target =
    outFile ||
    path.join(root, 'release', packageOutputName(pkg.version, bundledCount > 0));
  const result = await writeZip(distDir, target);
  const zipMb = (result.zipBytes / (1024 * 1024)).toFixed(1);
  const kind = bundledCount > 0 ? `bundled (${bundledCount} model${bundledCount === 1 ? '' : 's'})` : 'download-once';
  log(`[package] Qumo v${manifest.version} ${kind}: ${result.files} files, ${zipMb} MB.`);
  log(`[package] Wrote ${path.relative(root, target) || target}`);
  log('[package] Extract the zip, open your extensions page (brave://extensions, chrome://extensions, or edge://extensions), enable Developer mode, and click Load unpacked.');
  return { ...result, bundledCount, version: manifest.version };
}

export async function main(argv = process.argv.slice(2)) {
  let outFile;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') {
      console.log('Usage: npm run package [-- --out <file.zip>]');
      console.log('Packages dist/ into release/qumo-v<version>-<download-once|bundled>.zip.');
      return;
    }
    if (arg === '--out') {
      const value = argv[index + 1];
      if (!value) throw new Error('--out needs a file path.');
      outFile = path.resolve(value);
      index += 1;
      continue;
    }
    if (arg.startsWith('--out=')) {
      outFile = path.resolve(arg.slice(6));
      continue;
    }
    throw new Error(`Unknown option: ${arg}. Run with --help for usage.`);
  }
  await packageExtension({ outFile });
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main().catch((error) => {
    console.error('[package] Failed:', error.message);
    process.exitCode = 1;
  });
}

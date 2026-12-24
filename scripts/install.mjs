// Cross-platform source-build helper used by `npm run install:local` on
// macOS, Linux, and Windows. It checks Node, installs dependencies, optionally
// downloads model files, builds dist/, and prints Load unpacked steps. Pure
// helpers are exported for unit tests.
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_MODEL_ID, MODELS } from '../src/models.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MIN_NODE_MAJOR = 20;

function normalizeModels(value) {
  const raw = String(value ?? '').trim();
  const lower = raw.toLowerCase();
  if (lower === 'default' || lower === 'all' || lower === 'none') return lower;
  if (MODELS.some((model) => model.id === raw)) return raw;
  throw new Error(
    `Unknown --models value "${raw}". Use default, all, none, or a model ID (${MODELS.map((model) => model.id).join(', ')}).`,
  );
}

export function parseInstallArgs(argv) {
  const options = { help: false, models: 'default', skipNpm: false };
  if (argv.some((arg) => arg === '--help' || arg === '-h')) {
    options.help = true;
    return options;
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--skip-npm') {
      options.skipNpm = true;
    } else if (arg === '--download-once') {
      options.models = 'none';
    } else if (arg === '--all-models') {
      options.models = 'all';
    } else if (arg === '--models') {
      const value = argv[index + 1];
      if (!value || value.startsWith('-')) {
        throw new Error('--models needs default, all, none, or a model ID.');
      }
      options.models = normalizeModels(value);
      index += 1;
    } else if (arg.startsWith('--models=')) {
      options.models = normalizeModels(arg.slice('--models='.length));
    } else {
      throw new Error(`Unknown option: ${arg}. Run with --help for usage.`);
    }
  }
  return options;
}

export function modelDownloadArgs(models) {
  const mode = normalizeModels(models);
  if (mode === 'none') return null;
  if (mode === 'all') return ['all'];
  if (mode === 'default') return [DEFAULT_MODEL_ID];
  return [mode];
}

export function buildEnv(models, baseEnv = process.env) {
  const mode = normalizeModels(models);
  const env = {
    ...baseEnv,
    QUMO_BUNDLE_MODEL: mode === 'none' ? '0' : 'auto',
  };
  if (mode === 'none') env.QUMO_BUNDLE_MODELS = '';
  else if (mode === 'all') env.QUMO_BUNDLE_MODELS = MODELS.map((model) => model.id).join(',');
  else env.QUMO_BUNDLE_MODELS = mode === 'default' ? DEFAULT_MODEL_ID : mode;
  return env;
}

export function nodeSupported(version = process.versions.node) {
  const major = Number.parseInt(String(version).split('.')[0], 10);
  return Number.isFinite(major) && major >= MIN_NODE_MAJOR;
}

export function npmCommandFor(platform = process.platform) {
  return platform === 'win32' ? 'npm.cmd' : 'npm';
}

export function nextSteps({ root = ROOT, version, platform = process.platform } = {}) {
  const distDir = path.join(root, 'dist');
  const shortcuts =
    platform === 'darwin'
      ? 'Shortcuts: Option+Shift+P opens Qumo, Option+Shift+Q switches icon-only mode.'
      : 'Shortcuts: Alt+Shift+P opens Qumo, Alt+Shift+Q switches icon-only mode.';
  return [
    '',
    `Qumo v${version} is ready in: ${distDir}`,
    'Load it in Brave, Chrome, Edge, or another Chromium browser:',
    '  1. Open the extensions page (brave://extensions, chrome://extensions, or edge://extensions)',
    '  2. Turn on Developer mode',
    '  3. Click "Load unpacked" and select the dist folder above',
    '  4. Pin Qumo to the toolbar',
    shortcuts,
  ];
}

export function usage() {
  return [
    'Usage: node scripts/install.mjs [options]',
    '  --models default   Bundle the default model (Qwen3.5 4B, ~2.38 GB) [default]',
    '  --models all       Bundle all three models (~5.63 GB)',
    '  --models none      Build a download-once extension (~35 MB, no model download)',
    '  --models <id>      Bundle one specific model ID',
    '  --download-once    Same as --models none',
    '  --all-models       Same as --models all',
    '  --skip-npm         Skip npm ci (use existing node_modules)',
    '  -h, --help         Show this help',
  ].join('\n');
}

function run(command, args, { env = process.env, shell = false } = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', env, shell });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} exited with ${result.status === null ? 'a signal' : `code ${result.status}`}.`,
    );
  }
}

export async function install({
  root = ROOT,
  options,
  platform = process.platform,
  baseEnv = process.env,
  log = console.log,
  runCommand = run,
} = {}) {
  if (!nodeSupported()) {
    throw new Error(
      `Node.js ${MIN_NODE_MAJOR} or newer is required (found ${process.versions.node}). Install Node.js LTS from https://nodejs.org/ and run this again.`,
    );
  }
  log(`[install] Qumo setup (models: ${options.models})`);
  if (!options.skipNpm) {
    log('[install] Installing dependencies with npm ci...');
    runCommand(
      npmCommandFor(platform),
      ['ci', '--no-audit', '--no-fund'],
      { shell: platform === 'win32', env: baseEnv },
    );
  } else {
    log('[install] Skipping npm ci (--skip-npm).');
  }

  const modelArgs = modelDownloadArgs(options.models);
  if (modelArgs) {
    log(`[install] Downloading model files: ${modelArgs.join(' ')} (large download)...`);
    runCommand(
      process.execPath,
      [path.join(root, 'scripts', 'fetch-model.mjs'), ...modelArgs],
      { env: baseEnv },
    );
  } else {
    log('[install] Skipping model download; building a download-once extension.');
  }

  log('[install] Building Qumo...');
  runCommand(process.execPath, [path.join(root, 'scripts', 'build.mjs')], {
    env: buildEnv(options.models, baseEnv),
  });

  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const manifest = JSON.parse(
    await readFile(path.join(root, 'dist', 'manifest.json'), 'utf8'),
  );
  if (manifest.version !== pkg.version) {
    throw new Error(
      `dist/manifest.json is version ${manifest.version}, expected ${pkg.version}.`,
    );
  }
  for (const line of nextSteps({ root, version: pkg.version, platform })) log(line);
  return { version: pkg.version, models: options.models };
}

async function main() {
  const options = parseInstallArgs(process.argv.slice(2));
  if (options.help) {
    console.log(usage());
    return;
  }
  await install({ options });
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main().catch((error) => {
    console.error('[install] Failed:', error.message);
    process.exitCode = 1;
  });
}

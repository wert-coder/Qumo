import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_MODEL_ID, MODELS } from '../src/models.js';
import {
  MIN_NODE_MAJOR,
  buildEnv,
  modelDownloadArgs,
  nextSteps,
  nodeSupported,
  npmCommandFor,
  install,
  parseInstallArgs,
  usage,
} from '../scripts/install.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('install args default to bundling the default model', () => {
  assert.deepEqual(parseInstallArgs([]), {
    help: false,
    models: 'default',
    skipNpm: false,
  });
  assert.equal(parseInstallArgs(['--help']).help, true);
  assert.equal(parseInstallArgs(['--skip-npm']).skipNpm, true);
});

test('install args accept model modes, model IDs, and aliases', () => {
  assert.equal(parseInstallArgs(['--models', 'all']).models, 'all');
  assert.equal(parseInstallArgs(['--models=none']).models, 'none');
  assert.equal(parseInstallArgs(['--download-once']).models, 'none');
  assert.equal(parseInstallArgs(['--all-models']).models, 'all');
  assert.equal(
    parseInstallArgs(['--models', 'Qwen3-1.7B-q4f16_1-MLC']).models,
    'Qwen3-1.7B-q4f16_1-MLC',
  );
  assert.throws(() => parseInstallArgs(['--models', 'huge']), /Unknown --models/);
  assert.throws(() => parseInstallArgs(['--models']), /needs default/);
  assert.throws(() => parseInstallArgs(['--bogus']), /Unknown option/);
});

test('model download arguments match the selected mode', () => {
  assert.equal(modelDownloadArgs('none'), null);
  assert.deepEqual(modelDownloadArgs('all'), ['all']);
  assert.deepEqual(modelDownloadArgs('default'), [DEFAULT_MODEL_ID]);
  const alternate = MODELS[2].id;
  assert.deepEqual(modelDownloadArgs(alternate), [alternate]);
  assert.throws(() => modelDownloadArgs('other'), /Unknown --models/);
});

test('build environment forces download-once only for none', () => {
  const base = { PATH: '/bin', QUMO_BUNDLE_MODEL: '1' };
  assert.equal(buildEnv('none', base).QUMO_BUNDLE_MODEL, '0');
  assert.equal(buildEnv('default', base).QUMO_BUNDLE_MODEL, 'auto');
  assert.equal(buildEnv('all', base).QUMO_BUNDLE_MODEL, 'auto');
  assert.equal(base.QUMO_BUNDLE_MODEL, '1');
  assert.equal(buildEnv('none', base).PATH, '/bin');
});

test('installer checks Node 20+ and picks the right npm command per platform', () => {
  assert.equal(MIN_NODE_MAJOR, 20);
  assert.equal(nodeSupported('20.0.0'), true);
  assert.equal(nodeSupported('24.22.1'), true);
  assert.equal(nodeSupported('18.20.5'), false);
  assert.equal(nodeSupported('unknown'), false);
  assert.equal(npmCommandFor('win32'), 'npm.cmd');
  assert.equal(npmCommandFor('darwin'), 'npm');
  assert.equal(npmCommandFor('linux'), 'npm');
});

test('installer next steps point at dist and the Load unpacked flow', () => {
  const windows = nextSteps({
    root: path.join('C:', 'Qumo'),
    version: '1.2.3',
    platform: 'win32',
  }).join('\n');
  assert.match(windows, /Qumo v1\.2\.3 is ready/);
  assert.match(windows, /dist/);
  assert.match(windows, /brave:\/\/extensions/);
  assert.match(windows, /Load unpacked/);
  assert.match(windows, /Alt\+Shift\+P opens Qumo/);
  const mac = nextSteps({
    root: '/tmp/Qumo',
    version: '1.2.3',
    platform: 'darwin',
  }).join('\n');
  assert.match(mac, /Option\+Shift\+P opens Qumo/);
  assert.match(mac, /Option\+Shift\+Q switches icon-only mode/);
  assert.doesNotMatch(mac, /Alt\+Shift/);
  assert.match(usage(), /--models default[^\n]*2\.38 GB/);
  assert.match(usage(), /--models all[^\n]*5\.63 GB/);
  assert.match(usage(), /--models none[^\n]*download-once/);
  assert.match(usage(), /--download-once/);
});

test('install args reject missing values, bad help combinations, and unknown options', () => {
  assert.equal(parseInstallArgs(['--help', '--bogus']).help, true);
  assert.equal(parseInstallArgs(['--models', '--help']).help, true);
  assert.equal(parseInstallArgs(['--models', 'none', '--skip-npm']).models, 'none');
  assert.throws(() => parseInstallArgs(['--models', '--download-once']), /needs default/);
  assert.throws(() => parseInstallArgs(['--models=']), /Unknown --models/);
});

test('build environment passes an explicit model allowlist to the bundler', () => {
  const none = buildEnv('none', { PATH: '/bin' });
  assert.equal(none.QUMO_BUNDLE_MODEL, '0');
  assert.equal(none.QUMO_BUNDLE_MODELS, '');
  assert.equal(buildEnv('default', {}).QUMO_BUNDLE_MODELS, DEFAULT_MODEL_ID);
  assert.equal(
    buildEnv('all', {}).QUMO_BUNDLE_MODELS,
    MODELS.map((model) => model.id).join(','),
  );
  assert.equal(
    buildEnv('Qwen3-1.7B-q4f16_1-MLC', {}).QUMO_BUNDLE_MODELS,
    'Qwen3-1.7B-q4f16_1-MLC',
  );
});

test('install-windows.cmd is ASCII, CRLF, and calls the no-Node PowerShell installer', async () => {
  const buffer = await readFile(path.join(ROOT, 'install-windows.cmd'));
  assert.ok([...buffer].every((byte) => byte < 128), 'batch file must stay ASCII');
  const source = buffer.toString('ascii');
  assert.match(source, /\r\n/);
  assert.ok(!/(^|[^\r])\n/.test(source), 'batch file must use CRLF line endings');
  assert.match(
    source,
    /powershell\.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\\install-windows\.ps1" %\*/,
  );
  assert.match(source, /where powershell\.exe/);
  assert.match(source, /releases\/latest/);
  assert.match(source, /pause/);
  assert.match(source, /exit \/b %QUMO_RC%/);
  assert.doesNotMatch(source, /node\s+scripts\\install\.mjs/);
  assert.doesNotMatch(source, /where node\b/);
});

test('install-windows.ps1 downloads the latest download-once release into the per-user Programs folder', async () => {
  const buffer = await readFile(path.join(ROOT, 'scripts', 'install-windows.ps1'));
  assert.ok([...buffer].every((byte) => byte < 128), 'PowerShell installer must stay ASCII');
  const source = buffer.toString('ascii');
  assert.match(source, /#requires -Version 5\.1/);
  assert.match(source, /\$Repo = 'wert-coder\/Qumo'/);
  assert.match(source, /https:\/\/api\.github\.com\/repos\/\$Repo\/releases\/latest/);
  assert.ok(
    source.includes(
      '^qumo-v\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?-download-once\\.zip$',
    ),
  );
  assert.match(source, /Invoke-RestMethod[^\n]*-UseBasicParsing -TimeoutSec 60/);
  assert.match(source, /Assert-SafeArchive \$zipPath \$staging/);
  assert.match(source, /Get-FileHash -LiteralPath \$zipPath -Algorithm SHA256/);
  assert.match(source, /unsupported digest format/);
  assert.match(source, /SHA-256 digest for this release asset; skipping checksum verification/);
  assert.match(source, /LocalApplicationData/);
  assert.ok(source.includes("'Programs\\Qumo'"));
  assert.match(source, /Invoke-RestMethod/);
  assert.ok(source.includes('$env:GITHUB_TOKEN'));
  assert.ok(source.includes("'Accept' = 'application/octet-stream'"));
  assert.ok(source.includes('/releases/assets/$assetId'));
  assert.match(source, /Invoke-WebRequest[\s\S]*?UseBasicParsing/);
  assert.match(source, /Get-FileHash[\s\S]*?SHA256/);
  assert.match(source, /Expand-Archive/);
  assert.match(source, /\[string\]\$ZipFile = ''/);
  assert.match(source, /Test-Path -LiteralPath \$zipPath -PathType Leaf/);
  for (const file of [
    'manifest.json',
    'background.js',
    'popup.js',
    'offscreen.js',
    'worker.js',
    'popup.html',
    'offscreen.html',
    'styles.css',
  ]) {
    assert.ok(source.includes(`'${file}'`), `missing required-file check for ${file}`);
  }
  assert.match(source, /Set-Clipboard -Value \$installPath/);
  assert.match(source, /UserChoice/);
  for (const page of [
    'brave://extensions',
    'chrome://extensions',
    'edge://extensions',
    'vivaldi://extensions',
    'opera://extensions',
  ]) {
    assert.ok(source.includes(page), `missing browser page ${page}`);
  }
  assert.match(source, /Start-Process -FilePath \$exe -ArgumentList \$def\.Page/);
  assert.match(source, /Developer mode/);
  assert.match(source, /Load unpacked/);
  assert.match(source, /UserProfile/);
  assert.match(source, /ApplicationData/);
  assert.doesNotMatch(source, /RunAsAdministrator|Verb RunAs|Start-Process[^\n]*-Verb RunAs/);
});

test('install-windows.ps1 asks for explicit consent before downloading or writing anything', async () => {
  const source = await readFile(
    path.join(ROOT, 'scripts', 'install-windows.ps1'),
    'utf8',
  );
  assert.match(source, /\[switch\]\$Yes/);
  assert.match(
    source,
    /function Confirm-QumoSetup\(\[string\]\$Dir, \[string\]\$Source, \[string\]\$NextStep\)/,
  );
  assert.match(source, /if \(\$Yes\) \{ return \$true \}/);
  assert.match(source, /Read-Host 'Install Qumo now\? Type Y to continue \(anything else cancels\)'/);
  assert.match(
    source,
    /return \(\[string\]\$answer\)\.Trim\(\) -match '\^\(\?i:y\|yes\)\$'/,
  );
  assert.match(source, /Write-Host 'Qumo setup will:'/);
  assert.match(source, /Put the extension files in: \$Dir/);
  assert.match(source, /Use: \$Source/);
  assert.match(source, /Copy the folder path and try to open your browser extensions page\./);
  assert.match(
    source,
    /Download only from GitHub, copy the folder path, and try to open your browser extensions page\./,
  );
  assert.match(source, /Never request administrator rights or change browser policies\./);
  assert.match(source, /You will still confirm Developer mode and click Load unpacked in your browser yourself\./);
  assert.match(
    source,
    /if \(-not \(Confirm-QumoSetup \$installPath \$sourceText \$downloadLine\)\) \{/,
  );
  assert.match(source, /Setup cancelled\. Nothing was changed\./);
  assert.match(source, /sourceText = if \(\$zipPath\)/);
  assert.match(source, /'the latest public GitHub release'/);

  const code = source
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');
  const consentAt = code.indexOf('Confirm-QumoSetup $installPath $sourceText');
  const lastValidationAt = code.indexOf(
    'Stop-Setup "Zip file not found: $zipPath"',
  );
  assert.ok(lastValidationAt > 0 && lastValidationAt < consentAt, 'zip validated before consent');
  for (const marker of [
    "Write-Info 'Checking the latest Qumo release...'",
    'Invoke-RestMethod',
    'Invoke-WebRequest',
    'New-Item -ItemType Directory -Path $tempRoot',
    'Expand-Archive',
    '$staging = Join-Path $parent',
    'Move-Item -LiteralPath $staging -Destination $installPath',
    'Set-Clipboard',
  ]) {
    const position = code.indexOf(marker);
    assert.ok(
      position > consentAt,
      `${marker} must not run before the consent check`,
    );
  }
  assert.match(source, /Setup cancelled\. Nothing was changed\./);
  assert.match(source, /exit 0/);
});

test('package.json exposes installer and packager scripts', async () => {
  const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.package, 'node scripts/package.mjs');
  assert.equal(pkg.scripts['install:local'], 'node scripts/install.mjs');
});


test('install() runs npm ci, fetch-model, and build with the expected environment', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'qumo-install-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, 'dist'), { recursive: true });
  await writeFile(path.join(dir, 'package.json'), '{"name":"qumo","version":"1.2.3"}\n');
  await writeFile(path.join(dir, 'dist', 'manifest.json'), '{"version":"1.2.3"}\n');
  const base = { PATH: '/bin' };
  const calls = [];
  const logs = [];
  const runCommand = (command, args, options) => calls.push({ command, args, options });

  const result = await install({
    root: dir,
    options: { help: false, models: 'Qwen3-1.7B-q4f16_1-MLC', skipNpm: false },
    platform: 'linux',
    baseEnv: base,
    log: (line) => logs.push(line),
    runCommand,
  });
  assert.deepEqual(result, { version: '1.2.3', models: 'Qwen3-1.7B-q4f16_1-MLC' });
  assert.equal(calls.length, 3);
  assert.equal(calls[0].command, 'npm');
  assert.deepEqual(calls[0].args, ['ci', '--no-audit', '--no-fund']);
  assert.equal(calls[0].options.env, base);
  assert.equal(calls[1].command, process.execPath);
  assert.deepEqual(calls[1].args, [
    path.join(dir, 'scripts', 'fetch-model.mjs'),
    'Qwen3-1.7B-q4f16_1-MLC',
  ]);
  assert.equal(calls[1].options.env, base);
  assert.deepEqual(calls[2].args, [path.join(dir, 'scripts', 'build.mjs')]);
  assert.equal(calls[2].options.env.QUMO_BUNDLE_MODEL, 'auto');
  assert.equal(calls[2].options.env.QUMO_BUNDLE_MODELS, 'Qwen3-1.7B-q4f16_1-MLC');
  assert.equal(calls[2].options.env.PATH, '/bin');
  assert.ok(logs.some((line) => /Load unpacked/.test(line)));

  calls.length = 0;
  await install({
    root: dir,
    options: { help: false, models: 'none', skipNpm: true },
    platform: 'win32',
    baseEnv: base,
    log: () => {},
    runCommand,
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.env.QUMO_BUNDLE_MODEL, '0');
  assert.equal(calls[0].options.env.QUMO_BUNDLE_MODELS, '');
});

test('install() fails clearly when dist/manifest.json has a stale version', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'qumo-install-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, 'dist'), { recursive: true });
  await writeFile(path.join(dir, 'package.json'), '{"name":"qumo","version":"1.2.3"}\n');
  await writeFile(path.join(dir, 'dist', 'manifest.json'), '{"version":"1.2.2"}\n');
  await assert.rejects(
    () =>
      install({
        root: dir,
        options: { help: false, models: 'none', skipNpm: true },
        platform: 'linux',
        baseEnv: {},
        log: () => {},
        runCommand: () => {},
      }),
    /dist\/manifest\.json is version 1\.2\.2, expected 1\.2\.3/,
  );
});

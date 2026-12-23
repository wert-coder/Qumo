import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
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
  const lines = nextSteps({ root: path.join('C:', 'Qumo'), version: '1.2.3' }).join('\n');
  assert.match(lines, /Qumo v1\.2\.3 is ready/);
  assert.match(lines, /dist/);
  assert.match(lines, /brave:\/\/extensions/);
  assert.match(lines, /Load unpacked/);
  assert.match(lines, /Alt\+Shift\+P/);
  assert.match(usage(), /--models default/);
  assert.match(usage(), /--download-once/);
});

test('install-windows.cmd is ASCII, calls the installer, and points at releases', async () => {
  const buffer = await readFile(path.join(ROOT, 'install-windows.cmd'));
  assert.ok([...buffer].every((byte) => byte < 128), 'batch file must stay ASCII');
  const source = buffer.toString('ascii');
  assert.match(source, /node scripts\\install\.mjs %\*/);
  assert.match(source, /where node/);
  assert.match(source, /releases\/latest/);
  assert.match(source, /pause/);
});

test('package.json exposes installer and packager scripts', async () => {
  const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.package, 'node scripts/package.mjs');
  assert.equal(pkg.scripts['install:local'], 'node scripts/install.mjs');
});

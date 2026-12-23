import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nextVersion } from '../scripts/version.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('nextVersion bumps pre-1.0 versions with SemVer rules', () => {
  assert.equal(nextVersion('0.2.0', 'patch'), '0.2.1');
  assert.equal(nextVersion('0.2.0', 'minor'), '0.3.0');
  assert.equal(nextVersion('0.2.0', 'major'), '1.0.0');
  assert.equal(nextVersion('0.2.3', '0.3.0'), '0.3.0');
  assert.equal(nextVersion('0.2.3', '1.0.0'), '1.0.0');
});

test('nextVersion rejects invalid or non-increasing targets', () => {
  assert.throws(() => nextVersion('0.2.0', '0.2.0'), /must be greater/);
  assert.throws(() => nextVersion('0.2.0', '0.1.9'), /must be greater/);
  assert.throws(() => nextVersion('0.2.0', 'next'), /Unknown version bump/);
  assert.throws(() => nextVersion('v0.2', 'patch'), /not X\.Y\.Z/);
});

test('package, lockfile, manifest, and changelog agree on the release version', async () => {
  const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
  const lock = JSON.parse(await readFile(path.join(ROOT, 'package-lock.json'), 'utf8'));
  const manifest = JSON.parse(
    await readFile(path.join(ROOT, 'src', 'manifest.json'), 'utf8'),
  );
  const changelog = await readFile(path.join(ROOT, 'CHANGELOG.md'), 'utf8');

  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages?.['']?.version, pkg.version);
  const escaped = pkg.version.replaceAll('.', '\\.');
  assert.match(changelog, new RegExp(`^## v${escaped}(?:\\s|$)`, 'm'));
});

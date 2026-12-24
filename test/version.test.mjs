import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bumpVersion, nextVersion } from '../scripts/version.mjs';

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


async function makeVersionFixture(t, { pkgVersion = '0.12.3', manifestVersion = pkgVersion, lockVersion = pkgVersion, rootVersion = lockVersion } = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'qumo-version-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, 'src'), { recursive: true });
  await writeFile(
    path.join(dir, 'package.json'),
    `${JSON.stringify({ name: 'qumo', version: pkgVersion, license: 'MIT' }, null, 2)}\n`,
  );
  await writeFile(
    path.join(dir, 'package-lock.json'),
    `${JSON.stringify(
      {
        name: 'qumo',
        version: lockVersion,
        lockfileVersion: 3,
        packages: {
          '': { name: 'qumo', version: rootVersion, license: 'MIT' },
          'node_modules/dep': { version: '1.0.0' },
        },
      },
      null,
      2,
    )}\n`,
  );
  await writeFile(
    path.join(dir, 'src', 'manifest.json'),
    `${JSON.stringify({ manifest_version: 3, name: 'Qumo', version: manifestVersion }, null, 2)}\n`,
  );
  return dir;
}

test('bumpVersion updates package, lockfile root entry, and manifest together', async (t) => {
  const dir = await makeVersionFixture(t);
  const logs = [];
  const result = await bumpVersion({ root: dir, bump: 'patch', log: (line) => logs.push(line) });
  assert.deepEqual(result, { previous: '0.12.3', next: '0.12.4' });

  const pkg = JSON.parse(await readFile(path.join(dir, 'package.json'), 'utf8'));
  const lock = JSON.parse(await readFile(path.join(dir, 'package-lock.json'), 'utf8'));
  const manifest = JSON.parse(await readFile(path.join(dir, 'src', 'manifest.json'), 'utf8'));
  assert.equal(pkg.version, '0.12.4');
  assert.equal(pkg.license, 'MIT');
  assert.equal(lock.version, '0.12.4');
  assert.equal(lock.packages[''].version, '0.12.4');
  assert.equal(lock.packages[''].license, 'MIT');
  assert.equal(lock.packages['node_modules/dep'].version, '1.0.0');
  assert.equal(manifest.version, '0.12.4');
  assert.equal(manifest.manifest_version, 3);
  assert.ok(logs.some((line) => /v0\.12\.4/.test(line)));
  assert.equal(
    await readFile(path.join(dir, 'package.json'), 'utf8'),
    `${JSON.stringify(pkg, null, 2)}\n`,
  );
  const leftovers = (await readdir(dir)).filter((name) => name.endsWith('.tmp'));
  assert.deepEqual(leftovers, []);

  const minor = await bumpVersion({ root: dir, bump: 'minor', log: () => {} });
  assert.equal(minor.next, '0.13.0');
});

test('bumpVersion refuses mismatched metadata without touching files', async (t) => {
  const cases = [
    [{ manifestVersion: '0.12.2' }, /src\/manifest\.json version 0\.12\.2 does not match/],
    [{ lockVersion: '0.12.2' }, /package-lock\.json version 0\.12\.2 does not match/],
    [{ rootVersion: '0.12.2' }, /root package version 0\.12\.2 does not match/],
  ];
  for (const [overrides, pattern] of cases) {
    const dir = await makeVersionFixture(t, overrides);
    const before = await readFile(path.join(dir, 'package.json'), 'utf8');
    await assert.rejects(
      () => bumpVersion({ root: dir, bump: 'patch', log: () => {} }),
      pattern,
    );
    assert.equal(await readFile(path.join(dir, 'package.json'), 'utf8'), before);
    assert.deepEqual(
      (await readdir(dir)).filter((name) => name.endsWith('.tmp')),
      [],
    );
  }

  const dir = await makeVersionFixture(t);
  await writeFile(path.join(dir, 'package.json'), '{"name":"qumo"}\n');
  await assert.rejects(
    () => bumpVersion({ root: dir, bump: 'patch', log: () => {} }),
    /no version field/,
  );
});

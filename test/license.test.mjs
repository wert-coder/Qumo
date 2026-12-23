import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REQUIRED_DIST_FILES } from '../scripts/package.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('MIT license is present and declared consistently', async () => {
  const license = await readFile(path.join(ROOT, 'LICENSE'), 'utf8');
  assert.match(license, /^MIT License\r?\n/);
  assert.match(license, /Copyright \(c\) 2026 Qumo contributors/);
  assert.match(license, /Permission is hereby granted, free of charge/);
  assert.match(license, /THE SOFTWARE IS PROVIDED "AS IS"/);
  assert.match(license, /IN NO EVENT SHALL THE\s+AUTHORS OR COPYRIGHT HOLDERS BE LIABLE/);
  assert.ok([...Buffer.from(license)].every((byte) => byte < 128), 'LICENSE must stay ASCII');

  const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
  const lock = JSON.parse(await readFile(path.join(ROOT, 'package-lock.json'), 'utf8'));
  assert.equal(pkg.license, 'MIT');
  assert.equal(lock.packages?.['']?.license, 'MIT');

  const readme = await readFile(path.join(ROOT, 'README.md'), 'utf8');
  assert.match(readme, /href="LICENSE"/);
  assert.match(readme, /## License/);
  assert.match(readme, /\[MIT License\]\(LICENSE\)/);
  assert.match(readme, /\[third-party notices\]\(THIRD_PARTY_NOTICES\.md\)/i);
});

test('third-party notices cover the bundled WebLLM package and ship in the build', async () => {
  const notices = await readFile(path.join(ROOT, 'THIRD_PARTY_NOTICES.md'), 'utf8');
  assert.match(notices, /@mlc-ai\/web-llm 0\.2\.89/);
  assert.match(notices, /Apache License/);
  assert.match(notices, /Version 2\.0, January 2004/);
  assert.match(notices, /Copyright 2023-2026 WebLLM Team/);
  assert.ok([...Buffer.from(notices)].every((byte) => byte < 128), 'notices must stay ASCII');

  const build = await readFile(path.join(ROOT, 'scripts', 'build.mjs'), 'utf8');
  assert.match(build, /cp\(path\.join\(ROOT, 'LICENSE'\), path\.join\(DIST, 'LICENSE'\)\)/);
  assert.match(
    build,
    /cp\(path\.join\(ROOT, 'THIRD_PARTY_NOTICES\.md'\), path\.join\(DIST, 'THIRD_PARTY_NOTICES\.md'\)\)/,
  );
  assert.ok(REQUIRED_DIST_FILES.includes('LICENSE'));
  assert.ok(REQUIRED_DIST_FILES.includes('THIRD_PARTY_NOTICES.md'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_MODEL, MODELS } from '../src/models.js';
import {
  getLockedModel,
  hashFile,
  loadModelLock,
  requiredModelFiles,
  sha256Hex,
} from '../scripts/model-lock.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('loadModelLock rejects unreadable and malformed lock files', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'qumo-lock-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const missing = path.join(dir, 'missing.json');
  await assert.rejects(() => loadModelLock(missing), /Could not read missing\.json/);

  const invalid = path.join(dir, 'invalid.json');
  await writeFile(invalid, '{not json');
  await assert.rejects(() => loadModelLock(invalid), /Could not read invalid\.json/);

  for (const [name, body] of [
    ['array.json', '[]'],
    ['version.json', '{"version":2,"models":{}}'],
    ['models-array.json', '{"version":1,"models":[]}'],
    ['models-missing.json', '{"version":1}'],
  ]) {
    const file = path.join(dir, name);
    await writeFile(file, body);
    await assert.rejects(() => loadModelLock(file), /unsupported format/, name);
  }

  const valid = path.join(dir, 'valid.json');
  await writeFile(valid, '{"version":1,"models":{}}');
  assert.deepEqual(await loadModelLock(valid), { version: 1, models: {} });
});

test('getLockedModel enforces pinned revisions, URLs, safe paths, and totals', async () => {
  const lock = await loadModelLock();
  const entry = getLockedModel(lock, DEFAULT_MODEL);
  assert.equal(entry.revision, DEFAULT_MODEL.revision);

  assert.throws(
    () => getLockedModel({ version: 1, models: {} }, DEFAULT_MODEL),
    /no entry/,
  );
  const badRevision = {
    ...lock,
    models: { ...lock.models, [DEFAULT_MODEL.id]: { ...entry, revision: 'abc' } },
  };
  assert.throws(() => getLockedModel(badRevision, DEFAULT_MODEL), /no valid revision/);
  assert.throws(
    () => getLockedModel(lock, { ...DEFAULT_MODEL, revision: 'f'.repeat(40) }),
    /must pin revision/,
  );
  assert.throws(
    () =>
      getLockedModel(lock, {
        ...DEFAULT_MODEL,
        cacheBaseUrl: `${DEFAULT_MODEL.remoteUrl}/resolve/main/`,
      }),
    /pinned URL/,
  );

  const withFiles = (files) => ({
    version: 1,
    models: {
      ...lock.models,
      [DEFAULT_MODEL.id]: { ...entry, files, totalBytes: 1 },
    },
  });
  assert.throws(
    () => getLockedModel(withFiles([]), DEFAULT_MODEL),
    /no file checksums/,
  );
  assert.throws(
    () =>
      getLockedModel(
        withFiles({ '../escape.bin': { bytes: 1, sha256: 'a'.repeat(64) } }),
        DEFAULT_MODEL,
      ),
    /unsafe path/,
  );
  assert.throws(
    () =>
      getLockedModel(
        withFiles({ 'a.bin': { bytes: 1, sha256: 'not-a-digest' } }),
        DEFAULT_MODEL,
      ),
    /invalid checksum/,
  );
  assert.throws(
    () =>
      getLockedModel(
        withFiles({ 'a.bin': { bytes: 0, sha256: 'a'.repeat(64) } }),
        DEFAULT_MODEL,
      ),
    /invalid checksum/,
  );
  assert.throws(
    () =>
      getLockedModel(
        withFiles({ 'a.bin': { bytes: 2, sha256: 'a'.repeat(64) } }),
        DEFAULT_MODEL,
      ),
    /sum to 2/,
  );
});

test('requiredModelFiles rejects inconsistent tensor-cache records and lock entries', async () => {
  const lock = await loadModelLock();
  const model = MODELS[2];
  const entry = getLockedModel(lock, model);
  const records = Object.entries(entry.files)
    .filter(([name]) => !['mlc-chat-config.json', 'tokenizer.json', 'tensor-cache.json'].includes(name))
    .map(([dataPath, file]) => ({ dataPath, nbytes: file.bytes }));
  const withFile = (name, value) => ({
    ...entry,
    files: { ...entry.files, [name]: value },
  });

  assert.throws(
    () => requiredModelFiles(model.id, { records: [null] }, entry),
    /invalid record/,
  );
  assert.throws(
    () =>
      requiredModelFiles(
        model.id,
        { records: [{ dataPath: records[0].dataPath, nbytes: 0 }] },
        entry,
      ),
    /invalid size/,
  );
  assert.throws(
    () =>
      requiredModelFiles(
        model.id,
        { records: [{ dataPath: '..', nbytes: 1 }] },
        entry,
      ),
    /unsafe dataPath/,
  );
  assert.throws(
    () =>
      requiredModelFiles(
        model.id,
        { records: [records[0], { dataPath: records[0].dataPath, nbytes: records[0].nbytes + 1 }] },
        entry,
      ),
    /conflicting sizes/,
  );
  const { 'mlc-chat-config.json': _removed, ...withoutConfig } = entry.files;
  assert.throws(
    () =>
      requiredModelFiles(
        model.id,
        { records },
        { ...entry, files: withoutConfig },
      ),
    /missing .*mlc-chat-config\.json/,
  );
  assert.throws(
    () =>
      requiredModelFiles(
        model.id,
        { records },
        withFile('params_shard_99.bin', { bytes: 1, sha256: 'a'.repeat(64) }),
      ),
    /lists files Qumo does not use|sum to/,
  );
  const wrongTotal = { ...entry, totalBytes: entry.totalBytes + 1 };
  assert.throws(
    () => requiredModelFiles(model.id, { records }, wrongTotal),
    /required files sum to/,
  );
});

test('sha256 helpers match Node crypto for buffers and streamed files', async (t) => {
  const payload = Buffer.from('qumo checksum test\n');
  assert.equal(
    sha256Hex(payload),
    createHash('sha256').update(payload).digest('hex'),
  );
  const dir = await mkdtemp(path.join(os.tmpdir(), 'qumo-hash-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'payload.bin');
  await writeFile(file, payload);
  assert.equal(await hashFile(file), sha256Hex(payload));
});

test('fetcher and bundler verify pinned sizes and SHA-256 checksums before use', async () => {
  const fetchSource = await readFile(path.join(ROOT, 'scripts/fetch-model.mjs'), 'utf8');
  assert.match(fetchSource, /const response = await fetch\(new URL\(file\.path, baseUrl\)\)/);
  assert.match(fetchSource, /download\(outDir, model\.cacheBaseUrl, \{/);
  assert.match(fetchSource, /if \(actual !== file\.bytes\) \{/);
  assert.match(fetchSource, /const digest = await hashFile\(temp\);/);
  assert.match(fetchSource, /if \(digest !== file\.sha256\) \{/);
  assert.match(fetchSource, /await rm\(temp, \{ force: true \}\);/);
  assert.ok(
    fetchSource.indexOf('if (digest !== file.sha256)') <
      fetchSource.indexOf('await rename(temp, dest)'),
    'a file is only moved into models/ after checksum verification',
  );
  assert.match(fetchSource, /const files = requiredModelFiles\(model\.id, tensorCache, locked\)/);
  assert.doesNotMatch(fetchSource, /\/resolve\/main\//);

  const buildSource = await readFile(path.join(ROOT, 'scripts/build.mjs'), 'utf8');
  assert.match(buildSource, /if \(info\.size !== file\.bytes\) \{/);
  assert.match(buildSource, /const digest = await hashFile\(source\);/);
  assert.match(buildSource, /if \(digest !== file\.sha256\) \{/);
  assert.ok(
    buildSource.indexOf('if (digest !== file.sha256)') <
      buildSource.indexOf('await copyFile(source, path.join(destDir, file.path))'),
    'bundled files are copied into dist/ only after checksum verification',
  );
  assert.match(buildSource, /baseUrl: model\.cacheBaseUrl,/);
  assert.doesNotMatch(buildSource, /\/resolve\/main\//);
});

test('the checked-in lock covers exactly the selectable models', async () => {
  const lock = await loadModelLock();
  assert.deepEqual(
    Object.keys(lock.models).sort(),
    MODELS.map((model) => model.id).sort(),
  );
  for (const model of MODELS) {
    const entry = getLockedModel(lock, model);
    assert.ok(entry.files['mlc-chat-config.json']);
    assert.ok(entry.files['tokenizer.json']);
    assert.ok(entry.files['tensor-cache.json']);
    assert.equal(entry.revision, model.revision);
  }
});

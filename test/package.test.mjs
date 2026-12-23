import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { crc32, writeZip } from '../scripts/zip.mjs';
import {
  countBundledModels,
  packageOutputName,
  validateDist,
} from '../scripts/package.mjs';

function findEndOfCentralDirectory(buffer) {
  for (let offset = buffer.length - 22; offset >= 0; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) return offset;
  }
  throw new Error('EOCD not found');
}

function parseZip(buffer) {
  const eocdOffset = findEndOfCentralDirectory(buffer);
  let count = buffer.readUInt16LE(eocdOffset + 10);
  let centralOffset = buffer.readUInt32LE(eocdOffset + 16);
  let centralSize = buffer.readUInt32LE(eocdOffset + 12);
  let zip64 = false;
  if (count === 0xffff || centralOffset === 0xffffffff || centralSize === 0xffffffff) {
    zip64 = true;
    const locatorOffset = eocdOffset - 20;
    assert.equal(buffer.readUInt32LE(locatorOffset), 0x07064b50);
    const eocd64Offset = Number(buffer.readBigUInt64LE(locatorOffset + 8));
    assert.equal(buffer.readUInt32LE(eocd64Offset), 0x06064b50);
    count = Number(buffer.readBigUInt64LE(eocd64Offset + 32));
    centralSize = Number(buffer.readBigUInt64LE(eocd64Offset + 40));
    centralOffset = Number(buffer.readBigUInt64LE(eocd64Offset + 48));
  }
  const entries = [];
  let offset = centralOffset;
  for (let index = 0; index < count; index += 1) {
    assert.equal(buffer.readUInt32LE(offset), 0x02014b50);
    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const dosTime = buffer.readUInt16LE(offset + 12);
    const dosDate = buffer.readUInt16LE(offset + 14);
    const crc = buffer.readUInt32LE(offset + 16);
    let compressedSize = buffer.readUInt32LE(offset + 20);
    let uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    let localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer
      .subarray(offset + 46, offset + 46 + nameLength)
      .toString(flags & 0x0800 ? 'utf8' : 'latin1');
    if (
      uncompressedSize === 0xffffffff ||
      compressedSize === 0xffffffff ||
      localOffset === 0xffffffff
    ) {
      let cursor = offset + 46 + nameLength;
      const extraEnd = cursor + extraLength;
      let found = false;
      while (cursor + 4 <= extraEnd) {
        const id = buffer.readUInt16LE(cursor);
        const size = buffer.readUInt16LE(cursor + 2);
        if (id === 0x0001) {
          let field = cursor + 4;
          if (uncompressedSize === 0xffffffff) {
            uncompressedSize = Number(buffer.readBigUInt64LE(field));
            field += 8;
          }
          if (compressedSize === 0xffffffff) {
            compressedSize = Number(buffer.readBigUInt64LE(field));
            field += 8;
          }
          if (localOffset === 0xffffffff) {
            localOffset = Number(buffer.readBigUInt64LE(field));
          }
          found = true;
          break;
        }
        cursor += 4 + size;
      }
      assert.ok(found, `ZIP64 extra missing for ${name}`);
    }
    assert.equal(buffer.readUInt32LE(localOffset), 0x04034b50);
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    entries.push({
      name,
      method,
      dosTime,
      dosDate,
      crc,
      compressedSize,
      uncompressedSize,
      localOffset,
      dataOffset,
      data: buffer.subarray(dataOffset, dataOffset + compressedSize),
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return { entries, zip64, centralSize, centralOffset };
}

async function makeFixture(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'qumo-zip-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'dist');
  await mkdir(path.join(source, 'icons'), { recursive: true });
  await mkdir(path.join(source, 'models', 'Demo'), { recursive: true });
  await writeFile(path.join(source, 'manifest.json'), '{"name":"Qumo","version":"1.2.3"}\n');
  await writeFile(path.join(source, 'popup.html'), '<!doctype html><title>Qumo</title>\n');
  await writeFile(path.join(source, 'icons', 'icon.png'), Buffer.from([137, 80, 78, 71, 1, 2, 3]));
  await writeFile(path.join(source, 'models', 'Demo', 'bundle.json'), '{"version":1}\n');
  await writeFile(path.join(source, 'empty.txt'), '');
  await writeFile(path.join(source, '.DS_Store'), 'ignore me');
  return { dir, source };
}

for (const forceZip64 of [false, true]) {
  test(`writeZip stores files and round-trips (${forceZip64 ? 'ZIP64' : 'standard'})`, async (t) => {
    const { dir, source } = await makeFixture(t);
    const zipPath = path.join(dir, 'out.zip');
    const result = await writeZip(source, zipPath, { forceZip64 });
    const buffer = await readFile(zipPath);
    assert.equal(result.files, 5);
    assert.equal(result.zipBytes, buffer.length);
    const parsed = parseZip(buffer);
    assert.equal(parsed.zip64, forceZip64);
    const names = parsed.entries.map((entry) => entry.name);
    assert.deepEqual(names, [
      'empty.txt',
      'icons/icon.png',
      'manifest.json',
      'models/Demo/bundle.json',
      'popup.html',
    ]);
    for (const entry of parsed.entries) {
      assert.equal(entry.method, 0);
      assert.ok(entry.dosDate > 0 && entry.dosTime > 0, `missing timestamp for ${entry.name}`);
      const year = (entry.dosDate >> 9) + 1980;
      assert.ok(year >= 2024, `unexpected year ${year}`);
      assert.equal(entry.crc, crc32(entry.data));
      assert.equal(entry.compressedSize, entry.uncompressedSize);
      const original = await readFile(path.join(source, ...entry.name.split('/')));
      assert.ok(entry.data.equals(original), `content mismatch for ${entry.name}`);
    }

    const unzipCheck = spawnSync('unzip', ['-t', zipPath], { encoding: 'utf8' });
    if (!unzipCheck.error) {
      assert.equal(unzipCheck.status, 0, unzipCheck.stderr || unzipCheck.stdout);
      const extractDir = path.join(dir, 'extracted');
      await mkdir(extractDir);
      const extracted = spawnSync('unzip', ['-q', zipPath, '-d', extractDir], {
        encoding: 'utf8',
      });
      assert.equal(extracted.status, 0, extracted.stderr || extracted.stdout);
      assert.equal(
        await readFile(path.join(extractDir, 'manifest.json'), 'utf8'),
        '{"name":"Qumo","version":"1.2.3"}\n',
      );
      assert.deepEqual(
        await readFile(path.join(extractDir, 'icons', 'icon.png')),
        Buffer.from([137, 80, 78, 71, 1, 2, 3]),
      );
    }
  });
}

test('crc32 continues across chunks', () => {
  const whole = Buffer.from('Qumo packages pages locally.');
  const split = 7;
  const partial = crc32(whole.subarray(0, split));
  assert.equal(crc32(whole.subarray(split), partial), crc32(whole));
});

test('writeZip rejects an empty folder', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'qumo-zip-empty-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await assert.rejects(() => writeZip(dir, path.join(dir, 'out.zip')), /No files/);
});

test('package output names and bundled model counts follow dist contents', async (t) => {
  assert.equal(packageOutputName('1.2.3', false), 'qumo-v1.2.3-download-once.zip');
  assert.equal(packageOutputName('1.2.3', true), 'qumo-v1.2.3-bundled.zip');
  const dir = await mkdtemp(path.join(os.tmpdir(), 'qumo-package-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  assert.equal(await countBundledModels(dir), 0);
  await mkdir(path.join(dir, 'models', 'A'), { recursive: true });
  await mkdir(path.join(dir, 'models', 'B'), { recursive: true });
  await writeFile(path.join(dir, 'models', 'A', 'bundle.json'), '{}');
  assert.equal(await countBundledModels(dir), 1);
  await writeFile(path.join(dir, 'models', 'B', 'bundle.json'), '{}');
  assert.equal(await countBundledModels(dir), 2);
});

test('validateDist rejects missing files and stale manifest versions', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'qumo-dist-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await assert.rejects(() => validateDist(dir, '1.2.3'), /manifest\.json is missing/);
  const files = [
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
  for (const file of files) {
    await writeFile(
      path.join(dir, file),
      file === 'manifest.json' ? '{"name":"Qumo","version":"1.0.0"}' : '',
    );
  }
  await assert.rejects(() => validateDist(dir, '1.2.3'), /version 1\.0\.0/);
  assert.equal((await validateDist(dir, '1.0.0')).name, 'Qumo');
});

// Minimal reproducible ZIP writer for packaging dist/ without external tools.
// Files are stored uncompressed (fast for multi-gigabyte model shards) and
// ZIP64 records are emitted when sizes or offsets need them, so the same code
// works for the ~35 MB download-once build and multi-GB bundled builds.
// Timestamps come from SOURCE_DATE_EPOCH (UTC) or a fixed 1980-01-01 epoch, so
// identical inputs produce identical zip bytes on every machine.
import { mkdir, open, readdir, stat } from 'node:fs/promises';
import path from 'node:path';

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;
const ZIP64_EOCD_SIG = 0x06064b50;
const ZIP64_LOCATOR_SIG = 0x07064b50;
const U32_MAX = 0xffffffff;
const U16_MAX = 0xffff;
const CHUNK_SIZE = 1024 * 1024;
const UTF8_FLAG = 0x0800;
const VERSION_BASE = 20;
const VERSION_ZIP64 = 45;
const IGNORED_NAMES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

export function crc32(buffer, previous = 0) {
  let crc = (previous ^ U32_MAX) >>> 0;
  for (let index = 0; index < buffer.length; index += 1) {
    crc = CRC_TABLE[(crc ^ buffer[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ U32_MAX) >>> 0;
}

export async function listZipFiles(sourceDir) {
  const files = [];
  async function walk(directory, relative) {
    const items = await readdir(directory, { withFileTypes: true });
    items.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const item of items) {
      if (IGNORED_NAMES.has(item.name)) continue;
      const full = path.join(directory, item.name);
      const name = relative ? `${relative}/${item.name}` : item.name;
      if (item.isDirectory()) {
        await walk(full, name);
      } else if (item.isFile()) {
        files.push({ full, name });
      }
    }
  }
  await walk(sourceDir, '');
  return files;
}

function dosTimestamp(epoch = process.env.SOURCE_DATE_EPOCH) {
  const fixed = { time: 0, date: (1 << 5) | 1 }; // 1980-01-01 00:00:00
  if (epoch === undefined || epoch === null || String(epoch).trim() === '') {
    return fixed;
  }
  const text = String(epoch).trim();
  if (!/^\d+$/.test(text)) {
    throw new Error('SOURCE_DATE_EPOCH must be a non-negative integer number of seconds.');
  }
  const millis = Number(text) * 1000;
  if (!Number.isFinite(millis) || millis < Date.UTC(1980, 0, 1)) return fixed;
  const date = new Date(Math.min(millis, Date.UTC(2107, 11, 31, 23, 59, 58)));
  const year = date.getUTCFullYear();
  const time =
    (date.getUTCHours() << 11) |
    (date.getUTCMinutes() << 5) |
    (date.getUTCSeconds() >> 1);
  const day =
    ((year - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate();
  return { time: time & 0xffff, date: day & 0xffff };
}

function writeUInt64(buffer, value, offset) {
  buffer.writeBigUInt64LE(BigInt(value), offset);
}

function buildLocalHeader(entry, zip64) {
  const nameBuffer = Buffer.from(entry.name, 'utf8');
  const extra = zip64 ? Buffer.alloc(20) : Buffer.alloc(0);
  if (zip64) {
    extra.writeUInt16LE(0x0001, 0);
    extra.writeUInt16LE(16, 2);
    writeUInt64(extra, entry.size, 4);
    writeUInt64(extra, entry.size, 12);
  }
  const header = Buffer.alloc(30);
  header.writeUInt32LE(LOCAL_SIG, 0);
  header.writeUInt16LE(zip64 ? VERSION_ZIP64 : VERSION_BASE, 4);
  header.writeUInt16LE(UTF8_FLAG, 6);
  header.writeUInt16LE(0, 8);
  header.writeUInt16LE(entry.dosTime, 10);
  header.writeUInt16LE(entry.dosDate, 12);
  header.writeUInt32LE(0, 14);
  header.writeUInt32LE(zip64 ? U32_MAX : entry.size, 18);
  header.writeUInt32LE(zip64 ? U32_MAX : entry.size, 22);
  header.writeUInt16LE(nameBuffer.length, 26);
  header.writeUInt16LE(extra.length, 28);
  return { nameBuffer, extra, header };
}

function buildCentralHeader(entry, forceZip64) {
  const nameBuffer = Buffer.from(entry.name, 'utf8');
  const needsSize64 = forceZip64 || entry.size >= U32_MAX;
  const needsOffset64 = forceZip64 || entry.offset >= U32_MAX;
  const fields = [];
  if (needsSize64) fields.push(entry.size, entry.size);
  if (needsOffset64) fields.push(entry.offset);
  const zip64 = fields.length > 0;
  const extra = zip64 ? Buffer.alloc(4 + fields.length * 8) : Buffer.alloc(0);
  if (zip64) {
    extra.writeUInt16LE(0x0001, 0);
    extra.writeUInt16LE(fields.length * 8, 2);
    fields.forEach((value, index) => writeUInt64(extra, value, 4 + index * 8));
  }
  const header = Buffer.alloc(46);
  header.writeUInt32LE(CENTRAL_SIG, 0);
  header.writeUInt16LE(zip64 ? VERSION_ZIP64 : VERSION_BASE, 4);
  header.writeUInt16LE(zip64 ? VERSION_ZIP64 : VERSION_BASE, 6);
  header.writeUInt16LE(UTF8_FLAG, 8);
  header.writeUInt16LE(0, 10);
  header.writeUInt16LE(entry.dosTime, 12);
  header.writeUInt16LE(entry.dosDate, 14);
  header.writeUInt32LE(entry.crc, 16);
  header.writeUInt32LE(needsSize64 ? U32_MAX : entry.size, 20);
  header.writeUInt32LE(needsSize64 ? U32_MAX : entry.size, 24);
  header.writeUInt16LE(nameBuffer.length, 28);
  header.writeUInt16LE(extra.length, 30);
  header.writeUInt16LE(0, 32);
  header.writeUInt16LE(0, 34);
  header.writeUInt16LE(0, 36);
  header.writeUInt32LE(0, 38);
  header.writeUInt32LE(needsOffset64 ? U32_MAX : entry.offset, 42);
  return { nameBuffer, extra, header };
}

/**
 * Write every file under sourceDir into a ZIP at outputFile. Paths inside the
 * archive are relative, using forward slashes. `forceZip64` is for tests.
 */
export async function writeZip(
  sourceDir,
  outputFile,
  { forceZip64 = false, sourceDateEpoch } = {},
) {
  const files = await listZipFiles(sourceDir);
  if (files.length === 0) {
    throw new Error(`No files to package in ${sourceDir}.`);
  }
  const timestamp = dosTimestamp(sourceDateEpoch);
  await mkdir(path.dirname(outputFile), { recursive: true });
  const handle = await open(outputFile, 'w');
  const entries = [];
  let offset = 0;
  let totalBytes = 0;
  try {
    const scratch = Buffer.allocUnsafe(CHUNK_SIZE);
    for (const file of files) {
      const info = await stat(file.full);
      if (!info.isFile()) continue;
      const entry = {
        name: file.name,
        size: info.size,
        offset,
        crc: 0,
        dosTime: timestamp.time,
        dosDate: timestamp.date,
      };
      const zip64Local = forceZip64 || info.size >= U32_MAX;
      const { nameBuffer, extra, header } = buildLocalHeader(entry, zip64Local);
      await handle.write(header, 0, header.length, offset);
      await handle.write(nameBuffer, 0, nameBuffer.length, offset + 30);
      if (extra.length > 0) {
        await handle.write(extra, 0, extra.length, offset + 30 + nameBuffer.length);
      }
      let dataOffset = offset + 30 + nameBuffer.length + extra.length;
      const source = await open(file.full, 'r');
      let crc = 0;
      let remaining = info.size;
      try {
        while (remaining > 0) {
          const length = Math.min(CHUNK_SIZE, remaining);
          const { bytesRead } = await source.read(scratch, 0, length, null);
          if (bytesRead === 0) break;
          crc = crc32(scratch.subarray(0, bytesRead), crc);
          await handle.write(scratch, 0, bytesRead, dataOffset);
          dataOffset += bytesRead;
          remaining -= bytesRead;
        }
      } finally {
        await source.close();
      }
      if (remaining !== 0) {
        throw new Error(`File changed size while packaging: ${file.full}`);
      }
      entry.crc = crc;
      const crcBuffer = Buffer.alloc(4);
      crcBuffer.writeUInt32LE(crc, 0);
      await handle.write(crcBuffer, 0, 4, offset + 14);
      offset = dataOffset;
      totalBytes += info.size;
      entries.push(entry);
    }

    const centralOffset = offset;
    for (const entry of entries) {
      const { nameBuffer, extra, header } = buildCentralHeader(entry, forceZip64);
      await handle.write(header, 0, header.length, offset);
      await handle.write(nameBuffer, 0, nameBuffer.length, offset + 46);
      if (extra.length > 0) {
        await handle.write(extra, 0, extra.length, offset + 46 + nameBuffer.length);
      }
      offset += header.length + nameBuffer.length + extra.length;
    }
    const centralSize = offset - centralOffset;
    const count = entries.length;
    const needsZip64 =
      forceZip64 ||
      count >= U16_MAX ||
      centralSize >= U32_MAX ||
      centralOffset >= U32_MAX;

    if (needsZip64) {
      const eocd64Offset = offset;
      const eocd64 = Buffer.alloc(56);
      eocd64.writeUInt32LE(ZIP64_EOCD_SIG, 0);
      writeUInt64(eocd64, 44, 4);
      eocd64.writeUInt16LE(VERSION_ZIP64, 12);
      eocd64.writeUInt16LE(VERSION_ZIP64, 14);
      eocd64.writeUInt32LE(0, 16);
      eocd64.writeUInt32LE(0, 20);
      writeUInt64(eocd64, count, 24);
      writeUInt64(eocd64, count, 32);
      writeUInt64(eocd64, centralSize, 40);
      writeUInt64(eocd64, centralOffset, 48);
      await handle.write(eocd64, 0, eocd64.length, offset);
      offset += eocd64.length;

      const locator = Buffer.alloc(20);
      locator.writeUInt32LE(ZIP64_LOCATOR_SIG, 0);
      locator.writeUInt32LE(0, 4);
      writeUInt64(locator, eocd64Offset, 8);
      locator.writeUInt32LE(1, 16);
      await handle.write(locator, 0, locator.length, offset);
      offset += locator.length;
    }

    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(EOCD_SIG, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(needsZip64 ? U16_MAX : count, 8);
    eocd.writeUInt16LE(needsZip64 ? U16_MAX : count, 10);
    eocd.writeUInt32LE(needsZip64 ? U32_MAX : centralSize, 12);
    eocd.writeUInt32LE(needsZip64 ? U32_MAX : centralOffset, 16);
    eocd.writeUInt16LE(0, 20);
    await handle.write(eocd, 0, eocd.length, offset);
    offset += eocd.length;
  } finally {
    await handle.close();
  }
  return { outputFile, files: entries.length, bytes: totalBytes, zipBytes: offset };
}

/**
 * Reads the files in a backup's zip, in order, one at a time.
 *
 * Gus writes each file before its size is known, so the size isn't in front of
 * the file: it's in the zip's index, at the end. A reader that goes from front
 * to back can only guess where a file stops by looking for the zip's markers,
 * and guesses wrong when a file holds a marker of its own, as every e-book and
 * Word document does. So this reads the index first.
 *
 * The files must fill the archive exactly, end to end, as Gus writes them.
 * Nothing can hide between them. Positions are added up rather than read from
 * the index, where they wrap round after 4 GB.
 *
 * This reader holds the whole backup in the web view, so it reads only small
 * ones: an archive with Zip64 records (over 4 GB, or more than 65,535 files)
 * is refused as too large. The storage core reads those (store/src/backup.rs).
 *
 * Layout: https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT
 */

import { inflateSync } from 'fflate';
import { BackupError } from './format';

export type BackupSource = Uint8Array | Blob;

const FILE = 0x04034b50;
const AFTER_FILE = 0x08074b50;
const INDEX = 0x02014b50;
const END = 0x06054b50;
const ZIP64_LOCATOR = 0x07064b50;
const FILE_HEADER = 30;
const INDEX_HEADER = 46;
const END_SIZE = 22;
/** Bytes after a file whose size wasn't known in advance: marker, checksum, two sizes. */
const AFTER_FILE_SIZE = 16;

interface Entry {
  name: string;
  crc: number;
  flags: number;
  method: number;
  packed: number;
  size: number;
  /** As the index has it: only the last 32 bits. */
  position: number;
}

const damaged = (name?: string) => new BackupError('not-a-backup', name ? `The backup is damaged (${name}).` : 'This file isn’t a readable backup.');
const tooLarge = () => new BackupError('too-large', 'This backup is too large to read here. Restore it in the Gus app.');
const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

export async function* readZip(source: BackupSource): AsyncGenerator<{ name: string; bytes: Uint8Array }> {
  const length = source instanceof Uint8Array ? source.length : source.size;
  const read = async (from: number, to: number): Promise<Uint8Array> => {
    if (from < 0 || to > length) throw damaged();
    return source instanceof Uint8Array ? source.subarray(from, to) : new Uint8Array(await source.slice(from, to).arrayBuffer());
  };

  const { entries, indexStart } = await readIndex(length, read);

  let at = 0;
  for (const entry of entries) {
    if (at % 2 ** 32 !== entry.position || at + FILE_HEADER > indexStart) throw damaged(entry.name);
    const header = view(await read(at, at + FILE_HEADER));
    if (header.getUint32(0, true) !== FILE) throw damaged(entry.name);
    const nameStart = at + FILE_HEADER;
    const nameEnd = nameStart + header.getUint16(26, true);
    if (text(await read(nameStart, nameEnd)) !== entry.name) throw damaged(entry.name);

    const start = nameEnd + header.getUint16(28, true);
    const end = start + entry.packed;
    if (end > indexStart) throw damaged(entry.name);
    const packed = await read(start, end);
    at = end;
    if (entry.flags & 8) {
      at += AFTER_FILE_SIZE;
      if (at > indexStart || view(await read(end, at)).getUint32(0, true) !== AFTER_FILE) throw damaged(entry.name);
    }

    const bytes = unpack(entry, packed);
    // The CRC-32 is what protects the manifest, which has no hash of its own (F1, found by the storage core's tests).
    if (bytes.length !== entry.size || crc32(bytes) !== entry.crc) throw damaged(entry.name);
    yield { name: entry.name, bytes };
  }
  if (at !== indexStart) throw damaged();
}

async function readIndex(length: number, read: (from: number, to: number) => Promise<Uint8Array>): Promise<{ entries: Entry[]; indexStart: number }> {
  // Gus's backups end with the end record: no comment after it.
  const end = view(await read(length - END_SIZE, length));
  if (end.getUint32(0, true) !== END || end.getUint16(20, true) !== 0) throw damaged();
  const seeZip64 = end.getUint16(10, true) === 0xffff || end.getUint32(12, true) === 0xffffffff || end.getUint32(16, true) === 0xffffffff;
  const locator = length >= END_SIZE + 20 && view(await read(length - END_SIZE - 20, length - END_SIZE)).getUint32(0, true) === ZIP64_LOCATOR;
  if (seeZip64 || locator) throw tooLarge();
  const indexSize = end.getUint32(12, true);
  const indexStart = length - END_SIZE - indexSize;
  const index = await read(indexStart, length - END_SIZE);
  if (end.getUint32(16, true) !== indexStart % 2 ** 32) throw damaged();

  const entries: Entry[] = [];
  const fields = view(index);
  for (let i = 0; i < indexSize; ) {
    if (i + INDEX_HEADER > indexSize || fields.getUint32(i, true) !== INDEX) throw damaged();
    const nameEnd = i + INDEX_HEADER + fields.getUint16(i + 28, true);
    const next = nameEnd + fields.getUint16(i + 30, true) + fields.getUint16(i + 32, true);
    if (next > indexSize) throw damaged();
    if (fields.getUint32(i + 20, true) === 0xffffffff || fields.getUint32(i + 24, true) === 0xffffffff || fields.getUint32(i + 42, true) === 0xffffffff) throw tooLarge();
    entries.push({
      name: text(index.subarray(i + INDEX_HEADER, nameEnd)),
      flags: fields.getUint16(i + 8, true),
      method: fields.getUint16(i + 10, true),
      crc: fields.getUint32(i + 16, true),
      packed: fields.getUint32(i + 20, true),
      size: fields.getUint32(i + 24, true),
      position: fields.getUint32(i + 42, true),
    });
    i = next;
  }
  if (entries.length % 2 ** 16 !== end.getUint16(10, true)) throw damaged();
  return { entries, indexStart };
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** The zip's CRC-32 (IEEE 802.3), as in the entry's index record. */
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function unpack(entry: Entry, packed: Uint8Array): Uint8Array {
  if (entry.flags & 1) throw damaged(entry.name); // encrypted
  if (entry.method === 0) return packed;
  if (entry.method !== 8) throw damaged(entry.name);
  try {
    return inflateSync(packed);
  } catch {
    throw damaged(entry.name);
  }
}

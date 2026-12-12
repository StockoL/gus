/**
 * Files whose own bytes look like parts of a ZIP: e-books and Word documents
 * (which are ZIPs), and other files that happen to hold a ZIP marker. A backup
 * must give every one of them back byte for byte.
 */
import { strToU8, Zip, ZipPassThrough, zipSync } from 'fflate';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { addMedia, getBlob } from '../mediaStore';
import type { GusDatabase } from '../schema';
import { emptyDatabase, expectIntegrity, freshDatabase } from '../testing';
import { BackupError } from './format';
import { readZip } from './readZip';
import { restoreBackup } from './restoreBackup';
import { backupToBlob } from './writeBackup';

const opened: GusDatabase[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});
const track = <T extends GusDatabase>(db: T) => (opened.push(db), db);

/** Repeatable bytes that hold no ZIP marker ("PK" never appears). */
const plain = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + (i >> 8)) & 0x7f).map((b) => (b === 0x50 ? 0 : b));
const withMarker = (marker: number[], at = 500) => {
  const bytes = plain(2000);
  bytes.set([0x50, 0x4b, ...marker], at);
  return bytes;
};
const zip = (files: Record<string, string>, level: 0 | 6 = 6) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), { level });

const epub = zipSync({
  mimetype: [strToU8('application/epub+zip'), { level: 0 }],
  'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>'),
  'book.opf': strToU8('<package><metadata><title>An invented cookbook</title></metadata></package>'),
  'chapter.xhtml': strToU8(`<html><body>${'<p>Simmer until done.</p>'.repeat(200)}</body></html>`),
});
const docx = zip({
  '[Content_Types].xml': '<Types><Override PartName="/word/document.xml"/></Types>',
  '_rels/.rels': '<Relationships/>',
  'word/document.xml': `<w:document>${'<w:p>Invented notes.</w:p>'.repeat(200)}</w:document>`,
});

const files: [string, Uint8Array][] = [
  ['an ordinary file', plain(2000)],
  ['an empty ZIP', zip({})],
  ['a ZIP', zip({ 'a.txt': 'words' })],
  ['an uncompressed ZIP', zip({ 'a.txt': 'words' }, 0)],
  ['a ZIP in a ZIP', zipSync({ 'inner.zip': zip({ 'a.txt': 'words' }) })],
  ['an EPUB', epub],
  ['a DOCX', docx],
  ['the marker of a file', withMarker([3, 4])],
  ['the marker of a file, at the start', withMarker([3, 4], 0)],
  ['the marker of a file, at the very end', withMarker([3, 4], 1996)],
  ['the marker after a file', withMarker([7, 8])],
  ['the marker of an index', withMarker([1, 2])],
  ['the marker of the end', withMarker([5, 6])],
  ['the marker of the end, at the very end', withMarker([5, 6], 1978)],
  ['“PK” alone', withMarker([0, 0])],
];

const roundTrip = async (items: Uint8Array[]) => {
  const source = track(await freshDatabase());
  for (const bytes of items) await addMedia(source, new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/octet-stream' }), { restriction: 'workplace' });
  const { blob } = await backupToBlob(source, { appVersion: 'test' });
  for (const from of [blob, new Uint8Array(await blob.arrayBuffer())]) {
    const target = track(await emptyDatabase());
    await restoreBackup(target, from);
    await expectIntegrity(target);
    const read = async (db: GusDatabase) => Promise.all((await db.blobs.orderBy('hash').toArray()).map(async (b) => [b.hash, [...new Uint8Array(await (await getBlob(db, b.hash))!.arrayBuffer())]]));
    expect(await read(target)).toEqual(await read(source));
    expect(await target.mediaRecords.toArray()).toEqual(await source.mediaRecords.toArray());
  }
};

describe('backups of files that look like ZIPs', () => {
  it.each(files)('gives back %s', async (_name, bytes) => roundTrip([bytes]));
  it('gives back all of them together', async () => roundTrip(files.map(([, bytes]) => bytes)));
});

describe('backups holding them, damaged', () => {
  const small = async () => {
    const source = track(await freshDatabase());
    await addMedia(source, new Blob([zip({ 'a.txt': 'words' }) as Uint8Array<ArrayBuffer>]), { restriction: 'workplace' });
    return new Uint8Array(await (await backupToBlob(source, { appVersion: 'test' })).blob.arrayBuffer());
  };
  // One empty target, kept while restores are refused (a refusal must leave it
  // untouched, which is checked) and replaced after one that restored.
  let target: GusDatabase | null = null;
  const outcome = async (bytes: Uint8Array) => {
    target ??= await emptyDatabase();
    try {
      await restoreBackup(target, bytes);
      const blobs = await Promise.all((await target.blobs.toArray()).map(async (b) => [b.hash, [...new Uint8Array(await (await getBlob(target!, b.hash))!.arrayBuffer())]]));
      const result = JSON.stringify([await target.mediaRecords.toArray(), blobs]);
      await target.delete();
      target = null;
      return result;
    } catch (error) {
      expect(error).toBeInstanceOf(BackupError);
      expect(await target!.mediaRecords.count()).toBe(0);
      return 'refused';
    }
  };
  afterAll(async () => {
    await target?.delete();
  });

  it('refuses one cut short anywhere, or with anything added', async () => {
    const good = await small();
    for (let n = 0; n < good.length; n += 7) expect(await outcome(good.subarray(0, n)), `cut at ${n}`).toBe('refused');
    expect(await outcome(good.subarray(0, good.length - 1))).toBe('refused');
    for (const extra of [[0], [0x50, 0x4b, 5, 6]]) {
      expect(await outcome(Uint8Array.from([...good, ...extra]))).toBe('refused');
      expect(await outcome(Uint8Array.from([...extra, ...good]))).toBe('refused');
    }
  }, 60_000);

  it('never restores anything different when one byte is wrong', async () => {
    const good = await small();
    const right = await outcome(good);
    expect(right).not.toBe('refused');
    for (let i = 0; i < good.length; i++) {
      const bad = good.slice();
      bad[i]! ^= 1 << (i % 8);
      expect(['refused', right], `byte ${i}`).toContain(await outcome(bad));
    }
  }, 120_000);

  it('refuses a file the index leaves out', async () => {
    const good = await small();
    const end = new DataView(good.buffer, good.length - 22);
    const indexStart = end.getUint32(16, true);
    const hidden = zipSync({ 'hidden.txt': strToU8('words') });
    const hiddenFile = hidden.subarray(0, new DataView(hidden.buffer, hidden.length - 22).getUint32(16, true));
    const bytes = Uint8Array.from([...good.subarray(0, indexStart), ...hiddenFile, ...good.subarray(indexStart)]);
    new DataView(bytes.buffer, bytes.length - 22).setUint32(16, indexStart + hiddenFile.length, true);
    expect(await outcome(bytes)).toBe('refused');
  });

  it('reads more files than the index can count', async () => {
    const parts: Uint8Array[] = [];
    const writer = new Zip((_error, chunk) => parts.push(chunk));
    for (let i = 0; i < 70_000; i++) {
      const file = new ZipPassThrough(String(i));
      writer.add(file);
      file.push(strToU8(String(i)), true);
    }
    writer.end();
    let n = 0;
    for await (const { name, bytes } of readZip(new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer()))) {
      if (name !== String(n) || String.fromCharCode(...bytes) !== name) throw new Error(`file ${n}`);
      n++;
    }
    expect(n).toBe(70_000);
  }, 60_000);
});

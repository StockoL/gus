/**
 * Importing a folder as captures (F3.5; A-11): text, photos and other files
 * each become one capture with the original kept; provenance kept; unknown
 * dates stay unknown; stopping part-way leaves complete captures only, and
 * carrying on skips what was done. Synthetic files only.
 */
import { mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { importFolder, kindOf, planImport, titleOf, type FolderFile, type ImportRun } from './captureImport';
import { checkIntegrity } from './integrity';
import type { GusDatabase } from './schema';
import { searchNotebook } from './search';
import { freshDatabase } from './testing';

const opened: GusDatabase[] = [];
const dir = mkdtempSync(join(tmpdir(), 'gus-import-'));
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function fresh() {
  const db = await freshDatabase();
  opened.push(db);
  return db;
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDK+mmyAAAAABJRU5ErkJggg==', 'base64');

/** A synthetic exported notes folder: a note (with a byte-order mark), a photo in a subfolder, and a PDF. */
function notesFolder(): FolderFile[] {
  const root = mkdtempSync(join(dir, 'Old notes-'));
  mkdirSync(join(root, 'photos'));
  const files: [string, Buffer][] = [
    ['beurre blanc.txt', Buffer.from('﻿Beurre blanc\nReduce shallots in white wine and vinegar, mount with cold butter.', 'utf-8')],
    ['photos/pass.png', PNG],
    ['costing.pdf', Buffer.from('%PDF-1.4 synthetic')],
  ];
  const modified = new Date('2019-03-04T10:00:00.000Z');
  return files.map(([relative, bytes]) => {
    const path = join(root, ...relative.split('/'));
    writeFileSync(path, bytes);
    utimesSync(path, modified, modified);
    return { path, relative, size: bytes.length, modifiedMs: modified.getTime() };
  });
}

const run = (total: number): ImportRun => ({ id: crypto.randomUUID(), folder: 'Old notes', startedAt: '2026-12-15T09:00:00.000Z', total });

describe('naming and kinds', () => {
  it('reads kinds and titles from file names', () => {
    expect(kindOf('a/b.TXT')).toBe('text');
    expect(kindOf('notes.md')).toBe('text');
    expect(kindOf('pass.jpeg')).toBe('image');
    expect(kindOf('costing.pdf')).toBe('other');
    expect(titleOf('photos/pass.png')).toBe('pass');
    expect(titleOf('.hidden')).toBe('.hidden');
  });
});

describe('importing a folder', () => {
  it('keeps every file as a capture with its original, provenance and an unknown date', async () => {
    const db = await fresh();
    const files = notesFolder();
    const r = run(files.length);
    const result = await importFolder(db, r, files);
    expect(result).toMatchObject({ done: 3, stopped: false, counts: { text: 1, image: 1, other: 1 }, failed: [] });
    const captures = await db.captures.where('importRunId').equals(r.id).toArray();
    expect(captures).toHaveLength(3);
    const note = captures.find((c) => c.title === 'beurre blanc')!;
    expect(note).toMatchObject({
      origin: 'import',
      capturedAt: null,
      status: 'open',
      restriction: 'unknown',
      sourcePath: 'Old notes/beurre blanc.txt',
      fileModifiedAt: '2019-03-04T10:00:00.000Z',
      body: 'Beurre blanc\nReduce shallots in white wine and vinegar, mount with cold butter.',
    });
    const media = (await db.mediaRecords.bulkGet(captures.flatMap((c) => c.mediaRecordIds))).map((m) => m!);
    expect(media.map((m) => [m.filename, m.type, m.origin, m.capturedAt])).toEqual(
      expect.arrayContaining([
        ['beurre blanc.txt', 'text/plain', 'import', null],
        ['pass.png', 'image/png', 'import', null],
        ['costing.pdf', 'application/pdf', 'import', null],
      ]),
    );
    expect(captures.find((c) => c.title === 'costing')!.body).toBe('');
    expect(await checkIntegrity(db)).toEqual([]);
    // Usable before it's interpreted: found by its words and its title.
    const found = await searchNotebook(db, 'shallots', { archived: false, kitchenId: null });
    expect(found!.best.some((x) => x.kind === 'capture' && x.recordId === note.id)).toBe(true);
  });

  it('stops between files with only complete captures, and carrying on skips what was done', async () => {
    const db = await fresh();
    const files = notesFolder();
    const r = run(files.length);
    let n = 0;
    const first = await importFolder(db, r, files, { stop: () => n++ >= 1 });
    expect(first).toMatchObject({ stopped: true, done: 1 });
    expect(await db.captures.where('importRunId').equals(r.id).count()).toBe(1);
    expect(await checkIntegrity(db)).toEqual([]);
    const second = await importFolder(db, r, files);
    expect(second).toMatchObject({ stopped: false, done: 3, alreadyDone: 1 });
    expect(await db.captures.where('importRunId').equals(r.id).count()).toBe(3);
  });

  it('reports a file that has gone and imports the rest', async () => {
    const db = await fresh();
    const files = notesFolder();
    rmSync(files[2]!.path);
    const result = await importFolder(db, run(files.length), files);
    expect(result.failed.map((f) => f.relative)).toEqual(['costing.pdf']);
    expect(result.counts).toEqual({ text: 1, image: 1, other: 0 });
    expect(await checkIntegrity(db)).toEqual([]);
  });
});

describe('a file changed before carrying on (D176)', () => {
  it('is imported again as a new capture, said so, and the earlier one is left as it was', async () => {
    const db = await fresh();
    const files = notesFolder();
    const r = run(files.length);
    let n = 0;
    await importFolder(db, r, files, { stop: () => n++ >= 1 }); // the note only
    const first = (await db.captures.where('importRunId').equals(r.id).toArray())[0]!;
    // The note is edited before the import is carried on.
    const note = files[0]!;
    writeFileSync(note.path, 'Beurre blanc\nNow with a splash of cream.');
    const later = new Date('2020-01-01T10:00:00.000Z');
    utimesSync(note.path, later, later);
    const now = files.map((f) => (f === note ? { ...f, size: statSync(f.path).size, modifiedMs: later.getTime() } : f));
    const plan = await planImport(db, r, now);
    expect(plan.changed.map((f) => f.relative)).toEqual(['beurre blanc.txt']);
    expect(plan.already).toHaveLength(0);
    const result = await importFolder(db, r, now);
    expect(result.changed).toEqual(['beurre blanc.txt']);
    expect(result.alreadyDone).toBe(0);
    const notes = (await db.captures.where('importRunId').equals(r.id).toArray()).filter((c) => c.sourcePath === 'Old notes/beurre blanc.txt');
    expect(notes).toHaveLength(2);
    expect((await db.captures.get(first.id))!.body).toBe(first.body);
    expect(notes.find((c) => c.id !== first.id)!.body).toBe('Beurre blanc\nNow with a splash of cream.');
    // Carrying on once more: nothing is imported a third time.
    const again = await importFolder(db, r, now);
    expect(again.alreadyDone).toBe(3);
    expect(await checkIntegrity(db)).toEqual([]);
  });
});

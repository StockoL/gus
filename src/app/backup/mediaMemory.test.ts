import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { checkIntegrity } from '../../data/integrity';
import { addMedia, getBlob, putBlob, unreferencedBlobs } from '../../data/mediaStore';
import { setSetting } from '../../data/records';
import { GusDatabase } from '../../data/schema';
import { engine } from '../../data/store/engine';
import { expectIntegrity, freshDatabase, freshNotebook, seedDifficultCases, syntheticImage } from '../../data/testing';
import { collectGarbage } from '../media/collectGarbage';
import { backUpNotebook, restoreNotebook, verifyBackupFile } from './backup';

/**
 * Media bytes stay out of the page (F1 correction, media memory): rows of
 * `blobs` carry what's known about a file, never the file. Metadata reads,
 * counts, keys, integrity checks (deep too), garbage collection, backup,
 * verification, restore and putting a recovery copy back must not fetch a
 * single file's bytes; only an explicit getBlob does, one file at a time.
 */
const dir = mkdtempSync(join(tmpdir(), 'gus-media-memory-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const opened: GusDatabase[] = [];
let bytesFetched: MockInstance;
beforeEach(() => {
  bytesFetched = vi.spyOn(engine(), 'getBlob');
});
afterEach(async () => {
  bytesFetched.mockRestore();
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});
const track = <T extends GusDatabase>(db: T) => (opened.push(db), db);

async function withMedia(): Promise<{ db: GusDatabase; hashes: string[] }> {
  const db = track(await freshDatabase());
  await setSetting(db, 'units', 'metric');
  const hashes: string[] = [];
  for (const seed of [1, 2, 3]) {
    const id = await addMedia(db, syntheticImage(seed, 64 * 1024), { restriction: 'personal' });
    hashes.push((await db.mediaRecords.get(id))!.blobHash);
  }
  return { db, hashes };
}

describe('no media bytes in the page unless one file is asked for', () => {
  it('reading, counting and listing blobs, by key, scan or inside a transaction, carries no bytes', async () => {
    const { db, hashes } = await withMedia();
    bytesFetched.mockClear();
    const row = await db.blobs.get(hashes[0]!);
    expect(row).toMatchObject({ hash: hashes[0], size: 64 * 1024 });
    expect(row).not.toHaveProperty('blob');
    expect((await db.blobs.toArray()).every((b) => !('blob' in b))).toBe(true);
    expect(await db.blobs.count()).toBe(3);
    expect((await db.blobs.toCollection().primaryKeys()).sort()).toEqual([...hashes].sort());
    await db.transaction(async (db) => {
      await db.blobs.count();
      await db.blobs.toArray();
    });
    // A row written in a transaction, read back in it, is the same as later: no bytes.
    const added = await putBlob(db, syntheticImage(9, 1000));
    expect(await db.blobs.get(added.hash)).not.toHaveProperty('blob');
    expect(bytesFetched).not.toHaveBeenCalled();
  });

  it('a count inside a transaction still sees its own writes', async () => {
    const { db } = await withMedia();
    const seen = await db.transaction(async (db) => {
      await db.blobs.add({ hash: 'f'.repeat(64), size: 1, type: 'x', createdAt: 'now' });
      return db.blobs.count();
    }).catch(() => -1);
    // The row refers to no stored file, so integrity would refuse it later; here only the count matters.
    expect(seen).toBe(4);
  });

  it('integrity checks, shallow and deep, hash in the core: no bytes fetched, damage still found', async () => {
    const { db, hashes } = await withMedia();
    bytesFetched.mockClear();
    expect(await checkIntegrity(db)).toEqual([]);
    expect(await checkIntegrity(db, { deep: true })).toEqual([]);
    expect(bytesFetched).not.toHaveBeenCalled();
    // A row whose file isn't there: found by the shallow check, from the file system alone.
    await db.blobs.put({ hash: 'e'.repeat(64), size: 5, type: 'image/png', createdAt: 'now' });
    const problems = await checkIntegrity(db);
    expect(problems).toContainEqual({ table: 'blobs', id: 'e'.repeat(64), problem: 'the file is missing' });
    expect(hashes.length).toBe(3);
    expect(bytesFetched).not.toHaveBeenCalled();
  });

  it('garbage collection reads keys only', async () => {
    const { db } = await withMedia();
    const orphan = await putBlob(db, syntheticImage(7, 2000));
    bytesFetched.mockClear();
    expect(await unreferencedBlobs(db)).toEqual([orphan.hash]);
    expect(await collectGarbage(db)).toEqual([orphan.hash]);
    expect(bytesFetched).not.toHaveBeenCalled();
  });

  it('backing up, verifying the backup and restoring it fetch no bytes', async () => {
    const { db } = await withMedia();
    const path = join(dir, 'memory.zip');
    bytesFetched.mockClear();
    expect(await backUpNotebook(db, 'test', async () => path)).toMatchObject({ kind: 'saved' });
    expect(await verifyBackupFile(path)).toMatchObject({ ok: true, result: { mediaRestored: 3 } });
    const working = new GusDatabase('gus'); // the working notebook: closed, never dropped
    await working.open();
    const outcome = await restoreNotebook(path);
    expect(outcome).toMatchObject({ ok: true, result: { mediaRestored: 3 } });
    expect(bytesFetched).not.toHaveBeenCalled();
    await working.open();
    await expectIntegrity(working);
    working.close();
  });

  it('a restore replacing a notebook with media fetches no bytes, and putting the recovery copy back gives it whole', async () => {
    // The backup that replaces it: another notebook, with no media.
    const other = track(await freshDatabase());
    await setSetting(other, 'units', 'metric');
    const path = join(dir, 'replacement.zip');
    expect(await backUpNotebook(other, 'test', async () => path)).toMatchObject({ kind: 'saved' });

    const db = await freshNotebook();
    await seedDifficultCases(db);
    const hashes: string[] = [];
    for (const seed of [1, 2, 3]) {
      const id = await addMedia(db, syntheticImage(seed, 64 * 1024), { restriction: 'personal' });
      hashes.push((await db.mediaRecords.get(id))!.blobHash);
    }
    bytesFetched.mockClear();
    db.close();
    const outcome = await restoreNotebook(path);
    expect(outcome).toMatchObject({ ok: true });
    if (!outcome.ok) return;
    expect(bytesFetched).not.toHaveBeenCalled();
    await db.open();
    expect(await db.preparations.count()).toBe(0);
    await expectIntegrity(db);
    db.close();

    // The notebook as it was is the recovery copy, its media still there: putting it back fetches nothing.
    await engine().putBack(outcome.recovery);
    await db.open();
    expect((await db.blobs.toCollection().primaryKeys()).sort()).toEqual([...hashes].sort());
    expect(await db.preparations.get('prep-romesco')).toBeDefined();
    expect(bytesFetched).not.toHaveBeenCalled();
    await expectIntegrity(db);
    // Asking for one photo fetches exactly that one.
    expect((await getBlob(db, hashes[1]!))!.size).toBe(64 * 1024);
    expect(bytesFetched).toHaveBeenCalledTimes(1);
    expect(bytesFetched).toHaveBeenCalledWith(hashes[1]);
    db.close();
  });
});

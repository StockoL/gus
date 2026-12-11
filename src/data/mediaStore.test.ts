import { afterEach, describe, expect, it } from 'vitest';
import { checkIntegrity } from './integrity';
import { addMedia, BLOB_REFERENCES, collectUnreferencedBlobs, getBlob, MediaError, putBlob, sha256Hex, unreferencedBlobs } from './mediaStore';
import { tombstone } from './records';
import type { GusDatabase } from './schema';
import { expectIntegrity, freshDatabase, syntheticImage } from './testing';

let db: GusDatabase;
afterEach(async () => db?.delete());

describe('media store (§8.3)', () => {
  it('stores bytes once by their SHA-256, and gives them back unchanged', async () => {
    db = await freshDatabase();
    const image = syntheticImage(1);
    const first = await putBlob(db, image);
    const second = await putBlob(db, syntheticImage(1));
    expect(first.hash).toBe(second.hash);
    expect(first.hash).toBe(await sha256Hex(await image.arrayBuffer()));
    expect(await db.blobs.count()).toBe(1);
    const back = await getBlob(db, first.hash);
    expect(new Uint8Array(await back!.arrayBuffer())).toEqual(new Uint8Array(await image.arrayBuffer()));
  });

  it('two records can share one blob and keep their own identity and restriction', async () => {
    db = await freshDatabase();
    const a = await addMedia(db, syntheticImage(2), { restriction: 'personal' });
    const b = await addMedia(db, syntheticImage(2), { restriction: 'workplace' });
    const [ra, rb] = await Promise.all([db.mediaRecords.get(a), db.mediaRecords.get(b)]);
    expect(ra!.blobHash).toBe(rb!.blobHash);
    expect([ra!.restriction, rb!.restriction]).toEqual(['personal', 'workplace']);
    await expectIntegrity(db);
  });

  it('new media is unknown; label and sheet photos are always workplace', async () => {
    db = await freshDatabase();
    const plain = await addMedia(db, syntheticImage(3));
    const label = await addMedia(db, syntheticImage(4), { restriction: 'personal', inherentlyWorkplace: true });
    expect((await db.mediaRecords.get(plain))!.restriction).toBe('unknown');
    expect((await db.mediaRecords.get(label))!.restriction).toBe('workplace');
    await expectIntegrity(db);
  });
});

describe('garbage collection is safe (§8.3)', () => {
  it('removes only blobs nothing refers to', async () => {
    db = await freshDatabase();
    await addMedia(db, syntheticImage(5));
    const orphan = await putBlob(db, syntheticImage(6));
    expect(await collectUnreferencedBlobs(db)).toEqual([orphan.hash]);
    expect(await db.blobs.count()).toBe(1);
    await expectIntegrity(db);
  });

  it('keeps the blob of a deleted (tombstoned) record', async () => {
    db = await freshDatabase();
    const id = await addMedia(db, syntheticImage(7));
    await tombstone(db, 'mediaRecords', id);
    expect(await collectUnreferencedBlobs(db)).toEqual([]);
    await expectIntegrity(db);
  });

  it('keeps blobs an unfinished import or restore refers to, and refuses to collect while one is unfinished', async () => {
    db = await freshDatabase();
    const staged = await putBlob(db, syntheticImage(8));
    const now = new Date().toISOString();
    await db.runs.add({ id: 'run-1', kind: 'restore', state: 'staged', startedAt: now, updatedAt: now, blobHashes: [staged.hash], error: null });
    expect(await unreferencedBlobs(db)).toEqual([]);
    await expect(collectUnreferencedBlobs(db)).rejects.toThrow(MediaError);
    await db.runs.update('run-1', { state: 'failed' });
    expect(await collectUnreferencedBlobs(db)).toEqual([staged.hash]);
  });

  it('every table with a blob-hash field is registered as a source of references', async () => {
    db = await freshDatabase();
    const registered = new Set(BLOB_REFERENCES.map((r) => `${r.table}.${r.field}`));
    for (const table of db.tables) {
      if (table.name === 'blobs') continue;
      const sample = (await table.toArray())[0] as Record<string, unknown> | undefined;
      const fields = new Set([...Object.keys(sample ?? {}), ...table.indexes]);
      for (const field of fields) if (/blobHash/i.test(field)) expect(registered).toContain(`${table.name}.${field}`);
    }
  });

  it('an integrity check finds a record whose blob is missing', async () => {
    db = await freshDatabase();
    const id = await addMedia(db, syntheticImage(9));
    await db.blobs.clear();
    expect((await checkIntegrity(db)).map((p) => [p.id, p.problem.startsWith('blob ')])).toEqual([[id, true]]);
  });
});

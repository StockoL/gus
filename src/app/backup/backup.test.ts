import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { addMedia, putBlob } from '../../data/mediaStore';
import { setSetting } from '../../data/records';
import { GusDatabase } from '../../data/schema';
import { freshDatabase, syntheticImage } from '../../data/testing';
import { collectGarbage } from '../media/collectGarbage';
import { backUpNotebook, verifyBackupFile } from './backup';

const dir = mkdtempSync(join(tmpdir(), 'gus-app-backup-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let db: GusDatabase;
afterEach(async () => db?.delete());

describe('verifying a saved backup', () => {
  it('re-reads it completely in a staging database, then removes the staging database', async () => {
    db = await freshDatabase();
    await setSetting(db, 'units', 'metric');
    await addMedia(db, syntheticImage(1), { restriction: 'personal' });
    const path = join(dir, 'saved.zip');
    const saved = await backUpNotebook(db, 'test', async (name) => (expect(name).toMatch(/^gus-backup-.*\.zip$/), path));
    expect(saved).toMatchObject({ kind: 'saved', path });
    const outcome = await verifyBackupFile(path);
    expect(outcome).toMatchObject({ ok: true, result: { counts: { settings: 1, mediaRecords: 1 }, mediaRestored: 1 } });
    const names = await GusDatabase.list();
    expect(names.filter((n) => n.startsWith('gus-staging-'))).toEqual([]);
  });

  it('reports a damaged backup in words, without throwing', async () => {
    const path = join(dir, 'damaged.zip');
    writeFileSync(path, new Uint8Array([1, 2, 3]));
    const outcome = await verifyBackupFile(path);
    expect(outcome).toMatchObject({ ok: false, problem: 'not-a-backup' });
  });

  it('does nothing when the chef cancels the save dialog', async () => {
    db = await freshDatabase();
    expect(await backUpNotebook(db, 'test', async () => null)).toEqual({ kind: 'cancelled' });
  });
});

describe('garbage collection under the notebook lock', () => {
  it('removes unreferenced bytes only', async () => {
    db = await freshDatabase();
    await addMedia(db, syntheticImage(2));
    const orphan = await putBlob(db, syntheticImage(3));
    expect(await collectGarbage(db)).toEqual([orphan.hash]);
  });
});

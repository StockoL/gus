import { afterEach, describe, expect, it } from 'vitest';
import { backupToBlob } from '../../data/backup/writeBackup';
import { addMedia, putBlob } from '../../data/mediaStore';
import { setSetting } from '../../data/records';
import { GusDatabase } from '../../data/schema';
import { freshDatabase, syntheticImage } from '../../data/testing';
import { collectGarbage } from '../media/collectGarbage';
import { verifyBackupFile } from './backup';

let db: GusDatabase;
afterEach(async () => db?.delete());

describe('verifying a saved backup', () => {
  it('re-reads it completely in a staging database, then removes the staging database', async () => {
    db = await freshDatabase();
    await setSetting(db, 'units', 'metric');
    await addMedia(db, syntheticImage(1), { restriction: 'personal' });
    const { blob } = await backupToBlob(db, { appVersion: 'test' });
    const outcome = await verifyBackupFile(blob);
    expect(outcome).toMatchObject({ ok: true, result: { counts: { settings: 1, mediaRecords: 1 }, mediaRestored: 1 } });
    const names = await GusDatabase.list();
    expect(names.filter((n) => n.startsWith('gus-staging-'))).toEqual([]);
  });

  it('reports a damaged backup in words, without throwing', async () => {
    const outcome = await verifyBackupFile(new Blob([new Uint8Array([1, 2, 3])]));
    expect(outcome.ok).toBe(false);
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

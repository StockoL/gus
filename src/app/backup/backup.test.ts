import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { addMedia, putBlob } from '../../data/mediaStore';
import { setSetting } from '../../data/records';
import { GusDatabase } from '../../data/schema';
import { freshDatabase, syntheticImage } from '../../data/testing';
import { collectGarbage } from '../media/collectGarbage';
import type { DeviceMeta, NotebookMeta } from '../../data/schema';
import { getSetting } from '../../data/records';
import { takeAuthorityHere } from '../../data/transfer/authority';
import { backUpNotebook, restoreNotebook, verifyBackupFile } from './backup';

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

describe('restoring a backup over the working notebook', () => {
  it('switches to the checked backup with a new epoch and a device of its own, keeping the old notebook', async () => {
    db = await freshDatabase();
    await setSetting(db, 'units', 'imperial');
    await addMedia(db, syntheticImage(4), { restriction: 'personal' });
    const path = join(dir, 'to-restore.zip');
    await backUpNotebook(db, 'test', async () => path);
    const source = (await db.meta.get('notebook'))!.value as NotebookMeta;
    const sourceDevice = (await db.meta.get('device'))!.value as DeviceMeta;

    const working = new GusDatabase('gus');
    await working.open();
    await setSetting(working, 'units', 'metric');
    const outcome = await restoreNotebook(path);
    expect(outcome).toMatchObject({ ok: true, result: { counts: { settings: 1, mediaRecords: 1 } } });
    if (!outcome.ok) return;
    expect(outcome.recovery).toMatch(/^gus\.before-restore-\d+\.sqlite$/);

    await working.open();
    expect((await getSetting(working, 'units', null))).toBe('imperial');
    const restored = (await working.meta.get('notebook'))!.value as NotebookMeta;
    expect(restored.notebookId).toBe(source.notebookId);
    expect(restored.epoch).not.toBe(source.epoch);
    const device = (await working.meta.get('device'))?.value as DeviceMeta | undefined;
    expect(device?.deviceId).not.toBe(sourceDevice.deviceId);
    expect((await GusDatabase.list()).filter((n) => n.startsWith('gus-staging-'))).toEqual([]);
    // Restoring another notebook's backup brings its contents, never editing authority (D178 U-2).
    await expect(setSetting(working, 'units', 'changed here')).rejects.toMatchObject({ code: 'read-only' });
    working.close();
  });

  it('a damaged backup changes nothing', async () => {
    const working = new GusDatabase('gus');
    await working.open();
    await takeAuthorityHere(working);
    await setSetting(working, 'units', 'unchanged');
    const path = join(dir, 'damaged-restore.zip');
    writeFileSync(path, new Uint8Array([80, 75, 3, 4, 0]));
    expect(await restoreNotebook(path)).toMatchObject({ ok: false, problem: 'not-a-backup' });
    expect((await getSetting(working, 'units', null))).toBe('unchanged');
    expect((await GusDatabase.list()).filter((n) => n.startsWith('gus-staging-'))).toEqual([]);
    working.close();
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

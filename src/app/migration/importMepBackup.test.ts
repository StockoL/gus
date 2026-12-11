import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { restoreBackup } from '../../data/backup/restoreBackup';
import { backupToBlob } from '../../data/backup/writeBackup';
import { ensureNotebook } from '../../data/records';
import { RECORD_TABLES, GusDatabase } from '../../data/schema';
import { emptyDatabase, expectIntegrity, freshDatabase, seedDifficultCases } from '../../data/testing';
import { importMepBackup, recoverImportRuns } from './importMepBackup';

const fixture = (v: string) => new Blob([readFileSync(join(__dirname, '../../data/mepImport/fixtures', `mep-v${v}-synthetic.zip`))]);
const opened: GusDatabase[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});
const track = <T extends GusDatabase>(db: T) => (opened.push(db), db);
const stagingLeft = async () => (await GusDatabase.list()).filter((n) => n.startsWith('gus-staging-'));
const sortedIds = async (db: GusDatabase, table: string) => ((await db.table(table).toArray()) as { id: string }[]).map((r) => r.id).sort();

describe('importing a Mep backup (GUS_MIGRATION §3, §8)', () => {
  it('imports into an empty notebook: staged, verified, committed, verified after, reported', async () => {
    const db = track(await freshDatabase());
    const outcome = await importMepBackup(db, fixture('14'));
    expect(outcome.kind).toBe('imported');
    if (outcome.kind !== 'imported') return;
    expect(outcome.replaced).toBe(false);
    expect(await db.preparations.count()).toBe(4);
    expect(await db.formulations.count()).toBeGreaterThan(4);
    expect(await db.preparationUses.count()).toBeGreaterThan(0); // indexes rebuilt
    expect(outcome.report.review.blocking).toEqual([]);
    expect(outcome.report.temporaryLegacy.map((t) => t.table)).toContain('notes');
    const run = (await db.runs.toArray())[0]!;
    expect(run).toMatchObject({ kind: 'import', state: 'complete', blobHashes: [] });
    expect(await stagingLeft()).toEqual([]);
    await expectIntegrity(db);
  });

  it('recognises the same backup by its logical content, and says when it was imported', async () => {
    const db = track(await freshDatabase());
    await importMepBackup(db, fixture('14'));
    const again = await importMepBackup(db, fixture('14'));
    expect(again.kind).toBe('already-imported');
  });

  it('gives the same records and ids in any notebook (deterministic)', async () => {
    const a = track(await freshDatabase());
    const b = track(await freshDatabase());
    await importMepBackup(a, fixture('14'));
    await importMepBackup(b, fixture('14'));
    for (const table of ['preparations', 'formulations', 'formulationRevisions', 'sources', 'dishLines', 'legacyRecords']) expect(await sortedIds(b, table), table).toEqual(await sortedIds(a, table));
  });

  it('asks before replacing a notebook that has records; replacing keeps a verified recovery copy until it’s done, and starts a new epoch', async () => {
    const db = track(await freshDatabase());
    await seedDifficultCases(db);
    const before = (await ensureNotebook(db)).notebook;
    expect((await importMepBackup(db, fixture('14'))).kind).toBe('needs-confirmation');
    expect(await db.preparations.get('prep-romesco')).toBeDefined(); // nothing changed

    const outcome = await importMepBackup(db, fixture('14'), { replace: true });
    expect(outcome).toMatchObject({ kind: 'imported', replaced: true });
    expect(await db.preparations.get('prep-romesco')).toBeUndefined();
    const after = (await ensureNotebook(db)).notebook;
    expect(after.notebookId).toBe(before.notebookId);
    expect(after.epoch).not.toBe(before.epoch);
    expect(await stagingLeft()).toEqual([]);
    await expectIntegrity(db);
  });

  it('refuses a file that isn’t a readable Mep backup, changing nothing', async () => {
    const db = track(await freshDatabase());
    expect(await importMepBackup(db, new Blob(['not a zip']))).toMatchObject({ kind: 'refused', problem: 'not-a-mep-backup' });
    expect(await db.runs.count()).toBe(0);
  });

  it('an imported notebook survives a Gus backup and restore unchanged (§11.3)', async () => {
    const db = track(await freshDatabase());
    await importMepBackup(db, fixture('09'));
    const { blob } = await backupToBlob(db, { appVersion: 'test' });
    const restored = track(await emptyDatabase());
    await restoreBackup(restored, blob);
    for (const table of RECORD_TABLES) expect(await restored.table(table).toArray(), table).toEqual(await db.table(table).toArray());
  });
});

describe('recovery after an interruption (§8.4)', () => {
  it('interrupted after staging: the staging data is discarded and the notebook was never touched', async () => {
    const db = track(await freshDatabase());
    await seedDifficultCases(db);
    await expect(importMepBackup(db, fixture('14'), { replace: true, stopAfter: 'staged' })).rejects.toThrow();
    expect((await db.runs.toArray())[0]!.state).toBe('staged');
    expect(await recoverImportRuns(db)).toBe(1);
    expect((await db.runs.toArray())[0]!.state).toBe('failed');
    expect(await db.preparations.get('prep-romesco')).toBeDefined();
    expect(await stagingLeft()).toEqual([]);
    await expectIntegrity(db);
  });

  it('interrupted before the commit transaction completed: rolled back, recovered as failed, notebook unchanged', async () => {
    const db = track(await freshDatabase());
    await seedDifficultCases(db);
    await expect(importMepBackup(db, fixture('14'), { replace: true, stopAfter: 'committing' })).rejects.toThrow();
    await recoverImportRuns(db);
    expect((await db.runs.toArray())[0]!.state).toBe('failed');
    expect(await db.preparations.get('prep-romesco')).toBeDefined();
    expect(await stagingLeft()).toEqual([]);
  });

  it('interrupted after the commit: recovery verifies the result and completes the run; repeating it changes nothing', async () => {
    const db = track(await freshDatabase());
    await expect(importMepBackup(db, fixture('14'), { stopAfter: 'committed' })).rejects.toThrow();
    expect((await db.runs.toArray())[0]!.state).toBe('committed');
    await recoverImportRuns(db);
    await recoverImportRuns(db);
    expect((await db.runs.toArray())[0]!.state).toBe('complete');
    expect(await db.preparations.count()).toBe(4);
    expect(await stagingLeft()).toEqual([]);
    await expectIntegrity(db);
  });
});

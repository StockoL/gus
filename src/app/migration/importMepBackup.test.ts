import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { restoreBackup } from '../../data/backup/restoreBackup';
import { backupToBlob } from '../../data/backup/writeBackup';
import { checkIntegrity } from '../../data/integrity';
import { ensureNotebook, setSetting, updateRecord } from '../../data/records';
import { RECORD_TABLES, GusDatabase } from '../../data/schema';
import { engine, setEngine, StoreError } from '../../data/store/engine';
import type { CliEngine } from '../../../tests/setup/cliEngine';
import { emptyDatabase, expectIntegrity, freshNotebook, seedDifficultCases } from '../../data/testing';
import { mepFixture } from '../../../tests/setup/fixtures';
import { importMepBackup, importOutcomeSince, recoverImportRuns, type ImportRun } from './importMepBackup';

/**
 * The import end to end through the storage core (F2 W2): the core reads the
 * file, the mapping streams into staging, and the core switches staging in,
 * keeping the notebook as it was as a recovery copy.
 */
const dir = mkdtempSync(join(tmpdir(), 'gus-mep-import-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const opened: GusDatabase[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => (db.name === 'gus' ? db.close() : db.delete())));
});
const notebook = async () => {
  const db = await freshNotebook();
  opened.push(db);
  return db;
};
const stagingLeft = async () => (await GusDatabase.list()).filter((n) => n.startsWith('gus-staging-'));
const sortedIds = async (db: GusDatabase, table: string) => ((await db.table(table).toArray()) as { id: string }[]).map((r) => r.id).sort();
const runs = async (db: GusDatabase) => (await db.runs.toArray()) as ImportRun[];

describe('importing a Mep backup (GUS_MIGRATION §3, §8)', () => {
  it('imports into an empty notebook: read by the core, staged, verified, switched in, verified after, reported', async () => {
    const db = await notebook();
    const outcome = await importMepBackup(db, mepFixture('14'));
    expect(outcome.kind).toBe('imported');
    if (outcome.kind !== 'imported') return;
    expect(outcome.replaced).toBe(false);
    expect(outcome.recovery).toMatch(/^gus\.before-import-\d+\.sqlite$/);
    expect(await db.preparations.count()).toBe(4);
    expect(await db.formulations.count()).toBeGreaterThan(4);
    expect(await db.preparationUses.count()).toBeGreaterThan(0); // indexes rebuilt
    expect(outcome.report.review.blocking).toEqual([]);
    expect(outcome.report.temporaryLegacy.map((t) => t.table)).toContain('notes');
    const [run] = await runs(db);
    expect(run).toMatchObject({ kind: 'import', state: 'complete', recoveryDb: outcome.recovery });
    expect(await stagingLeft()).toEqual([]);
    expect((await engine().recoveryCopies()).copies.map((c) => c.file)).toContain(outcome.recovery);
    await expectIntegrity(db);
  });

  it('after the switch reloads the window, the outcome is found once recovery has finished the run', async () => {
    const db = await notebook();
    const since = new Date().toISOString();
    expect(await importOutcomeSince(db, since)).toBeNull();
    // The window reloads just after the switch: the import never returns.
    await expect(importMepBackup(db, mepFixture('14'), { stopAfter: 'committed' })).rejects.toThrow();
    expect(await importOutcomeSince(db, since)).toBeNull(); // not finished yet
    await recoverImportRuns(db); // at start-up
    const outcome = await importOutcomeSince(db, since);
    expect(outcome).toMatchObject({ kind: 'imported' });
    if (outcome?.kind === 'imported') expect(outcome.report.created.preparations).toBe(4);
  });

  it('recognises the same backup by its logical content, and says when it was imported', async () => {
    const db = await notebook();
    await importMepBackup(db, mepFixture('14'));
    const again = await importMepBackup(db, mepFixture('14'));
    expect(again.kind).toBe('already-imported');
    expect(await stagingLeft()).toEqual([]);
  });

  it('gives the same records and ids in any notebook (deterministic)', async () => {
    const a = await notebook();
    await importMepBackup(a, mepFixture('14'));
    const first: Record<string, string[]> = {};
    const tables = ['preparations', 'formulations', 'formulationRevisions', 'sources', 'dishLines', 'legacyRecords'];
    for (const table of tables) first[table] = await sortedIds(a, table);
    const b = await notebook();
    await importMepBackup(b, mepFixture('14'));
    for (const table of tables) expect(await sortedIds(b, table), table).toEqual(first[table]);
  });

  it('asks before replacing a notebook that has records; replacing keeps it as a recovery copy and starts a new epoch', async () => {
    const db = await notebook();
    await seedDifficultCases(db);
    const before = (await ensureNotebook(db)).notebook;
    expect((await importMepBackup(db, mepFixture('14'))).kind).toBe('needs-confirmation');
    expect(await db.preparations.get('prep-romesco')).toBeDefined(); // nothing changed
    expect(await stagingLeft()).toEqual([]);

    const outcome = await importMepBackup(db, mepFixture('14'), { replace: true });
    expect(outcome).toMatchObject({ kind: 'imported', replaced: true });
    if (outcome.kind !== 'imported') return;
    expect(await db.preparations.get('prep-romesco')).toBeUndefined();
    const after = (await ensureNotebook(db)).notebook;
    expect(after.notebookId).toBe(before.notebookId);
    expect(after.epoch).not.toBe(before.epoch);
    expect(await stagingLeft()).toEqual([]);
    await expectIntegrity(db);

    // The notebook as it was is kept whole: putting it back gives it again.
    await engine().putBack(outcome.recovery);
    await db.open();
    expect(await db.preparations.get('prep-romesco')).toBeDefined();
    // The same notebook, in a new epoch: its counters may have been used since (D121).
    const putBack = (await ensureNotebook(db)).notebook;
    expect(putBack.notebookId).toBe(before.notebookId);
    expect(putBack.epoch).not.toBe(before.epoch);
    expect(putBack.epoch).not.toBe(after.epoch);
    await expectIntegrity(db);
  });

  it('asks part-way when given a way to ask: the file is read once, and declining changes nothing', async () => {
    const db = await notebook();
    await seedDifficultCases(db);
    const asked: string[] = [];
    const declined = await importMepBackup(db, mepFixture('14'), { decide: async (q) => (asked.push(q.kind), false) });
    expect(declined).toEqual({ kind: 'cancelled' });
    expect(await db.preparations.get('prep-romesco')).toBeDefined();
    expect(await stagingLeft()).toEqual([]);
    const accepted = await importMepBackup(db, mepFixture('14'), { decide: async (q) => (asked.push(q.kind), true) });
    expect(accepted.kind).toBe('imported');
    const repeated = await importMepBackup(db, mepFixture('14'), { decide: async (q) => (asked.push(q.kind), false) });
    expect(repeated).toEqual({ kind: 'cancelled' });
    expect(asked).toEqual(['needs-confirmation', 'needs-confirmation', 'already-imported']);
  });

  it('refuses what isn’t a readable Mep backup, changing nothing and leaving nothing behind', async () => {
    const db = await notebook();
    const cases: [string, Uint8Array | null, string][] = [
      ['not-a-zip.zip', new TextEncoder().encode('not a zip'), 'not-a-mep-backup'],
      ['missing.zip', null, 'not-found'],
    ];
    for (const [name, bytes, problem] of cases) {
      const path = join(dir, name);
      if (bytes) writeFileSync(path, bytes);
      expect(await importMepBackup(db, path), name).toMatchObject({ kind: 'refused', problem });
    }
    expect(await db.runs.count()).toBe(0);
    expect(await stagingLeft()).toEqual([]);
  });

  it('an imported notebook survives a Gus backup and restore unchanged (§11.3)', async () => {
    const db = await notebook();
    await importMepBackup(db, mepFixture('09'));
    const { blob } = await backupToBlob(db, { appVersion: 'test' });
    const restored = await emptyDatabase();
    opened.push(restored);
    await restoreBackup(restored, blob);
    for (const table of RECORD_TABLES) expect(await restored.table(table).toArray(), table).toEqual(await db.table(table).toArray());
  });
});

describe('recovery after an interruption (§8.4)', () => {
  it('fails part-way while the core keeps tables whole: nothing changes, nothing is left, and trying again gives the same records', async () => {
    const db = await notebook();
    await seedDifficultCases(db);
    const before = await sortedIds(db, 'preparations');
    const core = engine();
    let calls = 0;
    const failing = Object.create(core) as typeof core;
    failing.mepKeepWhole = (request) => (++calls === 3 ? Promise.reject(new Error('the core stopped part-way')) : core.mepKeepWhole(request));
    setEngine(failing);
    try {
      await expect(importMepBackup(db, mepFixture('14'), { replace: true })).rejects.toThrow('the core stopped part-way');
    } finally {
      setEngine(core);
    }
    expect(calls).toBe(3);
    expect((await runs(db))[0]).toMatchObject({ state: 'failed' });
    expect(await sortedIds(db, 'preparations')).toEqual(before);
    expect(await stagingLeft()).toEqual([]);
    await expectIntegrity(db);

    const first = await importMepBackup(db, mepFixture('14'), { replace: true });
    expect(first.kind).toBe('imported');
    const legacy = await sortedIds(db, 'legacyRecords');
    const map = await sortedIds(db, 'importMap');
    expect(legacy.length).toBeGreaterThan(0);
    // Deterministic: importing the same backup again makes the same identities.
    expect((await importMepBackup(db, mepFixture('14'), { replace: true, again: true })).kind).toBe('imported');
    expect(await sortedIds(db, 'legacyRecords')).toEqual(legacy);
    expect(await sortedIds(db, 'importMap')).toEqual(map);
    await expectIntegrity(db);
  });

  it('interrupted after staging: the staging and scratch databases are dropped and the notebook was never touched', async () => {
    const db = await notebook();
    await seedDifficultCases(db);
    await expect(importMepBackup(db, mepFixture('14'), { replace: true, stopAfter: 'staged' })).rejects.toThrow();
    expect((await runs(db))[0]!.state).toBe('staged');
    expect((await stagingLeft()).length).toBe(2); // the scratch database and the candidate
    expect(await recoverImportRuns(db)).toBe(1);
    expect((await runs(db))[0]!.state).toBe('failed');
    expect(await db.preparations.get('prep-romesco')).toBeDefined();
    expect(await stagingLeft()).toEqual([]);
    await expectIntegrity(db);
  });

  it('interrupted just before the switch: recovered as failed, notebook unchanged', async () => {
    const db = await notebook();
    await seedDifficultCases(db);
    await expect(importMepBackup(db, mepFixture('14'), { replace: true, stopAfter: 'committing' })).rejects.toThrow();
    expect((await runs(db))[0]!.state).toBe('committing');
    await recoverImportRuns(db);
    expect((await runs(db))[0]!.state).toBe('failed');
    expect(await db.preparations.get('prep-romesco')).toBeDefined();
    expect(await stagingLeft()).toEqual([]);
  });

  it('interrupted after the switch: recovery verifies the result and completes the run; repeating it changes nothing', async () => {
    const db = await notebook();
    await expect(importMepBackup(db, mepFixture('14'), { stopAfter: 'committed' })).rejects.toThrow();
    expect((await runs(db))[0]!.state).toBe('committed');
    await recoverImportRuns(db);
    await recoverImportRuns(db);
    expect((await runs(db))[0]!.state).toBe('complete');
    expect(await db.preparations.count()).toBe(4);
    expect(await stagingLeft()).toEqual([]);
    await expectIntegrity(db);
  });

  it('a switched-in notebook that fails its check is put back from the recovery copy, which recovery finds even if it wasn’t recorded', async () => {
    const db = await notebook();
    await seedDifficultCases(db);
    const before = await ensureNotebook(db);
    await expect(importMepBackup(db, mepFixture('14'), { replace: true, stopAfter: 'committed' })).rejects.toThrow();
    // As if the app ended between the switch and recording its recovery copy, and the result were damaged.
    const [run] = await runs(db);
    await db.runs.put({ ...run!, recoveryDb: null, expected: { ...run!.expected, preparations: 999 } } as ImportRun);
    await recoverImportRuns(db);
    expect(await db.preparations.get('prep-romesco')).toBeDefined(); // the notebook as it was
    const [after] = await runs(db);
    expect(after).toMatchObject({ state: 'failed' });
    expect(after!.error).toMatch(/^Put back the notebook as it was before the import/);
    expect(await stagingLeft()).toEqual([]);
    // The notebook that failed is kept too.
    expect((await engine().recoveryCopies()).copies.some((c) => c.reason === 'put-back')).toBe(true);
    // The put-back notebook's counters may already have been used by the one set aside: a new epoch and device, so no dot repeats (D121).
    const now = await ensureNotebook(db);
    expect(now.notebook.notebookId).toBe(before.notebook.notebookId);
    expect(now.notebook.epoch).not.toBe(before.notebook.epoch);
    expect(now.device.deviceId).not.toBe(before.device.deviceId);
    await expectIntegrity(db);
  });

  it('a put-back the app ends straight after is never writable with counters the set-aside notebook used, and its run says what happened', async () => {
    const db = await notebook();
    await seedDifficultCases(db);
    const before = await ensureNotebook(db);
    const installation = (await engine().installation()).installationId;
    await expect(importMepBackup(db, mepFixture('14'), { replace: true, stopAfter: 'committed' })).rejects.toThrow();
    const imported = await ensureNotebook(db);
    expect(imported.device.deviceId).toBe(before.device.deviceId); // the import carried on from the same device
    expect(imported.device.counter).toBeGreaterThan(before.device.counter);
    const [run] = await runs(db);
    // The put-back happens (as recovery does it), then the app ends before anything else is written.
    await engine().putBack(run!.recoveryDb!);
    await db.open();
    const now = await ensureNotebook(db);
    expect(await db.preparations.get('prep-romesco')).toBeDefined(); // the notebook as it was
    expect(now.notebook.notebookId).toBe(before.notebook.notebookId);
    expect(now.notebook.createdAt).toBe(before.notebook.createdAt);
    expect([before.notebook.epoch, imported.notebook.epoch]).not.toContain(now.notebook.epoch);
    expect(now.device).toEqual({ deviceId: expect.any(String), counter: 0, installationId: installation });
    expect(now.device.deviceId).not.toBe(before.device.deviceId);
    // Start-up recovery finds the run as this notebook last knew it (committing) and records the put-back.
    await recoverImportRuns(db);
    const [after] = await runs(db);
    expect(after).toMatchObject({ state: 'failed' });
    expect(after!.error).toMatch(/^Put back the notebook as it was before the import/);
    expect(await stagingLeft()).toEqual([]);
    await expectIntegrity(db);
  });
});

/**
 * Verified once, then bound (F2 W4 supplementary review B1; store/src/seal.rs).
 * The deep verification runs once, on the candidate; after the switch the
 * notebook must be exactly that candidate. Each case below would pass a check
 * of counts and record metadata, so only the binding can refuse it.
 */
describe('the notebook switched in is the candidate that was verified (B1)', () => {
  const counts = async (name: string) => Object.fromEntries(await Promise.all(RECORD_TABLES.map(async (t) => [t, (await engine().count(name, t)).count] as const)));
  /** A real change with valid change metadata: counts and metadata checks can't tell. */
  const renameOne = async (db: GusDatabase) => {
    const [id] = await sortedIds(db, 'preparations');
    await updateRecord(db, 'preparations', id!, { name: 'Something else entirely' } as never);
  };
  const codeOf = async (p: Promise<unknown>) => p.then(() => 'none', (e: unknown) => (e instanceof StoreError ? e.code : String(e)));

  it('records the seal of the verified candidate, and the notebook in place has it', async () => {
    const db = await notebook();
    expect((await importMepBackup(db, mepFixture('14'))).kind).toBe('imported');
    const [run] = await runs(db);
    expect(run!.seal).toMatch(/^[0-9a-f]{64}$/);
    expect((await engine().seal('gus')).seal).toBe(run!.seal);
    expect(await engine().verifying()).toBe(false);
  });

  it('a candidate changed after it was verified, counts and metadata intact, is refused at the switch; the notebook is untouched', async () => {
    const db = await notebook();
    await seedDifficultCases(db);
    await expect(importMepBackup(db, mepFixture('14'), { replace: true, stopAfter: 'committing' })).rejects.toThrow();
    const [run] = await runs(db);
    const staging = new GusDatabase(run!.stagingDb!);
    await staging.open();
    await renameOne(staging);
    // What a count-and-metadata comparison sees: nothing wrong.
    expect(await checkIntegrity(staging, { deep: true })).toEqual([]);
    expect(await counts(staging.name)).toEqual(run!.expected);
    staging.close();
    expect(await codeOf(engine().adopt(run!.stagingDb!, 'import', run!.seal))).toBe('changed');
    expect(await engine().verifying()).toBe(false);
    expect(await db.preparations.get('prep-romesco')).toBeDefined();
    await recoverImportRuns(db);
    expect((await runs(db))[0]).toMatchObject({ state: 'failed' });
    expect(await stagingLeft()).toEqual([]);
  });

  it('a candidate is never switched in without its seal, nor with another candidate’s', async () => {
    const db = await notebook();
    await expect(importMepBackup(db, mepFixture('14'), { stopAfter: 'committing' })).rejects.toThrow();
    const [run] = await runs(db);
    expect(await codeOf(engine().adopt(run!.stagingDb!, 'import'))).toBe('unsealed');
    expect(await codeOf(engine().adopt(run!.stagingDb!, 'import', 'f'.repeat(64)))).toBe('changed');
    await recoverImportRuns(db);
    expect((await runs(db))[0]).toMatchObject({ state: 'failed' });
    expect(await stagingLeft()).toEqual([]);
  });

  it('a candidate that changes while it is being verified is refused before the switch', async () => {
    const db = await notebook();
    const core = engine();
    const meddling = Object.create(core) as typeof core;
    let done = false;
    meddling.checkRecords = async (name, table) => {
      if (!done && name.startsWith('gus-staging-import-')) {
        done = true;
        const staging = new GusDatabase(name);
        await staging.open();
        await renameOne(staging);
      }
      return core.checkRecords(name, table);
    };
    setEngine(meddling);
    let outcome;
    try {
      outcome = await importMepBackup(db, mepFixture('14'));
    } finally {
      setEngine(core);
    }
    expect(done).toBe(true);
    expect(outcome).toMatchObject({ kind: 'refused', problem: 'changed' });
    expect((await runs(db))[0]).toMatchObject({ state: 'failed' });
    expect(await db.preparations.count()).toBe(0);
    expect(await stagingLeft()).toEqual([]);
  });

  it('until the run has ended the core refuses every ordinary write to the switched-in notebook; recovery lifts the gate', async () => {
    const db = await notebook();
    await expect(importMepBackup(db, mepFixture('14'), { stopAfter: 'committed' })).rejects.toThrow();
    expect(await engine().verifying()).toBe(true);
    expect(await codeOf(renameOne(db))).toBe('verifying');
    expect(await codeOf(ensureNotebook(db).then((i) => db.meta.put({ key: 'device', value: { ...i.device, counter: i.device.counter + 1 } })))).toBe('verifying');
    expect(await codeOf(setSetting(db, 'x', 1))).toBe('verifying');
    // The import's own run records are the only writes it takes.
    const [run] = await runs(db);
    await db.runs.put({ ...run! });
    await recoverImportRuns(db);
    expect((await runs(db))[0]).toMatchObject({ state: 'complete' });
    expect(await engine().verifying()).toBe(false);
    await renameOne(db);
  });

  it('a notebook in place that was changed after the switch, counts and metadata intact, is put back, not accepted', async () => {
    const db = await notebook();
    await seedDifficultCases(db);
    await expect(importMepBackup(db, mepFixture('14'), { replace: true, stopAfter: 'committed' })).rejects.toThrow();
    const [run] = await runs(db);
    // As if a change got past the gate (an older build, or a change by hand).
    await engine().settleImport();
    await renameOne(db);
    expect(await checkIntegrity(db, { deep: true })).toEqual([]);
    expect(await counts('gus')).toEqual(run!.expected);
    await recoverImportRuns(db);
    const [after] = await runs(db);
    expect(after).toMatchObject({ state: 'failed' });
    expect(after!.error).toMatch(/isn’t the notebook that was checked/);
    expect(await db.preparations.get('prep-romesco')).toBeDefined(); // the notebook as it was
    expect(await engine().verifying()).toBe(false);
  });

  it('a notebook in place substituted for another (here, another notebook’s identity), counts and metadata intact, is put back', async () => {
    const db = await notebook();
    await seedDifficultCases(db);
    await expect(importMepBackup(db, mepFixture('14'), { replace: true, stopAfter: 'committed' })).rejects.toThrow();
    await engine().settleImport();
    const identity = await ensureNotebook(db);
    await db.meta.put({ key: 'notebook', value: { ...identity.notebook, notebookId: crypto.randomUUID() } });
    expect(await checkIntegrity(db, { deep: true })).toEqual([]);
    await recoverImportRuns(db);
    expect((await runs(db))[0]!.error).toMatch(/isn’t the notebook that was checked/);
    expect(await db.preparations.get('prep-romesco')).toBeDefined();
  });

  it('a media file damaged after the switch is found (the files are re-hashed) and the notebook is put back', async () => {
    const db = await notebook();
    await seedDifficultCases(db);
    await expect(importMepBackup(db, mepFixture('14'), { replace: true, stopAfter: 'committed' })).rejects.toThrow();
    const blobs = (await db.blobs.toArray()) as { hash: string }[];
    expect(blobs.length).toBeGreaterThan(0);
    const file = join((engine() as CliEngine).dir, 'media', blobs[0]!.hash.slice(0, 2), blobs[0]!.hash);
    const bytes = readFileSync(file);
    bytes[0] = bytes[0]! ^ 0xff; // same size, different bytes
    writeFileSync(file, bytes);
    await recoverImportRuns(db);
    expect((await runs(db))[0]!.error).toMatch(/media file .* doesn’t match its hash/);
    expect(await db.preparations.get('prep-romesco')).toBeDefined();
    bytes[0] = bytes[0]! ^ 0xff;
    writeFileSync(file, bytes); // the content store is shared: put it right for later tests
  });

  it('a run recorded without a seal (before this) gets the full verification after the switch, as before', async () => {
    const db = await notebook();
    await expect(importMepBackup(db, mepFixture('14'), { stopAfter: 'committed' })).rejects.toThrow();
    const [run] = await runs(db);
    const { seal: _seal, ...unsealed } = run!;
    await db.runs.put(unsealed as ImportRun);
    await recoverImportRuns(db);
    expect((await runs(db))[0]).toMatchObject({ state: 'complete' });
    expect(await engine().verifying()).toBe(false);
  });

  // Four imports in one test: its own time budget, not the 5 s default (a loaded run took 5.1 s).
  it('interrupted at each state, recovery ends with a verified notebook or the notebook as it was, and the gate lifted', { timeout: 30_000 }, async () => {
    for (const stopAfter of ['staged', 'verified', 'committing', 'committed'] as const) {
      const db = await notebook();
      await seedDifficultCases(db);
      const left = await stagingLeft();
      await expect(importMepBackup(db, mepFixture('14'), { replace: true, stopAfter })).rejects.toThrow();
      expect(await engine().verifying(), stopAfter).toBe(stopAfter === 'committed');
      await recoverImportRuns(db);
      await recoverImportRuns(db); // repeating it changes nothing
      const [run] = await runs(db);
      expect(run!.state, stopAfter).toBe(stopAfter === 'committed' ? 'complete' : 'failed');
      expect(await db.preparations.get('prep-romesco'), stopAfter).toEqual(stopAfter === 'committed' ? undefined : expect.anything());
      expect(await engine().verifying(), stopAfter).toBe(false);
      expect(await stagingLeft(), stopAfter).toEqual(left);
      await expectIntegrity(db);
    }
  });
});

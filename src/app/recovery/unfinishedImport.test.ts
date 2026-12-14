/**
 * Import runs an earlier build left unfinished (H): opening a notebook whose
 * import was abandoned before the switch, verified after it, or switched in and
 * never verified. Synthetic notebooks, as a v6 build left them.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { notebook, startNotebook } from '../notebook';
import { collectUnreferencedBlobs } from '../../data/mediaStore';
import { ensureNotebook, stampNew } from '../../data/records';
import { GusDatabase, SCHEMA_VERSION, type Run } from '../../data/schema';
import { engine } from '../../data/store/engine';
import { classifyImportRuns, UnfinishedImportError } from './unfinishedImport';

afterEach(async () => {
  await notebook.close();
});

const run = (id: string, state: Run['state'], extra: Partial<Run> = {}): Run => ({
  id,
  kind: 'import',
  state,
  startedAt: new Date(Date.now() - 60_000).toISOString(),
  updatedAt: new Date().toISOString(),
  blobHashes: [],
  error: null,
  logicalHash: 'h',
  stagingDb: null,
  recoveryDb: null,
  ...extra,
});

/** Makes a v6 notebook with these runs and one kitchen named `which`, and switches it in as the notebook. */
async function switchInV6(runs: Run[], which: string): Promise<string> {
  const name = `gus-staging-unfinished-${crypto.randomUUID()}`;
  const db = new GusDatabase(name, { maxVersion: 6 });
  await db.open();
  await ensureNotebook(db);
  await db.table('kitchens').bulkAdd(await stampNew(db, [{ id: 'k', name: which, archived: false }] as never));
  if (runs.length) await db.runs.bulkPut(runs);
  db.close();
  return (await engine().adopt(name)).recovery;
}

async function inPlace(): Promise<{ version: number; kitchen: string; runs: Run[] }> {
  const db = new GusDatabase('gus');
  await db.open();
  try {
    return { version: db.verno, kitchen: (await db.kitchens.get('k'))!.name, runs: await db.runs.toArray() };
  } finally {
    db.close();
  }
}

describe('classifying', () => {
  it('sorts import runs by what the notebook in place is; restores and ended runs aren’t imports to settle', () => {
    const runs = [run('a', 'preparing'), run('b', 'committing'), run('c', 'verified-after'), run('d', 'committed'), run('e', 'complete'), { ...run('f', 'committed'), kind: 'restore' as const }];
    const { abandoned, verified, unverified } = classifyImportRuns(runs);
    expect(abandoned.map((r) => r.id)).toEqual(['a', 'b']);
    expect(verified.map((r) => r.id)).toEqual(['c']);
    expect(unverified.map((r) => r.id)).toEqual(['d']);
  });
});

describe('opening the notebook', () => {
  it('an import abandoned before its switch: the notebook in place is the chef’s; the run ends failed and its staging goes', async () => {
    const leftover = `gus-staging-import-${crypto.randomUUID()}`;
    const staging = new GusDatabase(leftover);
    await staging.open();
    staging.close();
    await switchInV6([run('r1', 'committing', { stagingDb: leftover, blobHashes: ['x'] })], 'Own kitchen');
    await startNotebook();
    const runs = await notebook.runs.toArray();
    expect(runs.map((r) => [r.id, r.state])).toEqual([['r1', 'failed']]);
    expect(notebook.verno).toBe(SCHEMA_VERSION);
    expect(await engine().list()).not.toContain(leftover);
    // The run no longer holds media back from cleanup.
    await expect(collectUnreferencedBlobs(notebook)).resolves.toBeDefined();
  });

  it('an import verified after its switch, only its last step missing: the run is marked complete', async () => {
    await switchInV6([run('r2', 'verified-after')], 'Imported kitchen');
    await startNotebook();
    expect((await notebook.runs.get('r2'))!.state).toBe('complete');
  });

  it('an import switched in and never verified is refused before anything is written, the upgrade included', async () => {
    await switchInV6([run('r3', 'committing')], 'Before the import');
    const recovery = await switchInV6([run('r3', 'committed')], 'Imported, unchecked');
    // The switch recorded its copy in the run (as the import did).
    const v6 = new GusDatabase('gus', { maxVersion: 6 });
    await v6.open();
    await v6.runs.update('r3', { recoveryDb: recovery });
    v6.close();
    const copies = (await engine().recoveryCopies()).copies.length;

    const refused = await startNotebook().catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(UnfinishedImportError);
    expect((refused as UnfinishedImportError).recovery).toBe(recovery);
    expect((refused as UnfinishedImportError).run.id).toBe('r3');
    // Untouched: still schema 6, no upgrade copy made, the run as it was.
    expect((await engine().recoveryCopies()).copies.length).toBe(copies);
    const v6Again = new GusDatabase('gus', { maxVersion: 6 });
    await v6Again.open();
    expect(v6Again.verno).toBe(6);
    expect((await v6Again.runs.get('r3'))!.state).toBe('committed');
    v6Again.close();

    // Putting back the notebook from before the import: it opens, and its run ends as abandoned.
    await engine().putBack(recovery);
    await startNotebook();
    expect((await notebook.kitchens.get('k'))!.name).toBe('Before the import');
    expect((await notebook.runs.get('r3'))!.state).toBe('failed');
  });

  it('the chef may keep it instead: only after a deep integrity check, and the run says so', async () => {
    await switchInV6([run('r4', 'committing')], 'Before the import');
    await switchInV6([run('r4', 'committed')], 'Imported, unchecked');
    await expect(startNotebook()).rejects.toBeInstanceOf(UnfinishedImportError);
    await startNotebook({ keepImportRun: 'r4' });
    expect((await notebook.kitchens.get('k'))!.name).toBe('Imported, unchecked');
    const kept = (await notebook.runs.get('r4'))!;
    expect(kept.state).toBe('complete');
    expect(kept.error).toMatch(/Kept by the chef after a deep integrity check/);
    // Settled: the next start needs no decision.
    await notebook.close();
    await startNotebook();
  });

  it('keeping one never lets another unverified import through', async () => {
    await switchInV6([run('r5', 'committed'), run('r6', 'committed')], 'Two unchecked');
    await expect(startNotebook({ keepImportRun: 'r5' })).rejects.toMatchObject({ run: { id: 'r6' } });
  });

  it('a notebook with nothing unfinished opens as usual', async () => {
    await switchInV6([run('r7', 'complete'), run('r8', 'failed')], 'Ordinary');
    await startNotebook();
    expect((await inPlaceAfterClose()).kitchen).toBe('Ordinary');
  });
});

async function inPlaceAfterClose() {
  await notebook.close();
  return inPlace();
}

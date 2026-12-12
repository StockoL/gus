/**
 * Importing a Mep backup (GUS_MIGRATION §3, §8; D117):
 *   read → verify → normalise (frozen v14 code) → map → stage → verify staged
 *   → commit (locked, with a verified recovery path) → verify after → report
 * The lifecycle is recorded durably in `runs`, so an interruption at any point
 * is recovered safely at start-up (`recoverImportRuns`): before the commit the
 * working notebook was never touched; after it, the result is verified and,
 * if it fails, the recovery copy is put back. Every step is safe to repeat.
 */

import { stagingDatabaseName } from '../../config/deployment';
import { checkIntegrity } from '../../data/integrity';
import { copyNotebook, hasRecords, recordCounts, replaceWithCandidate } from '../../data/mepImport/commit';
import { MepImportError, readMepExport } from '../../data/mepImport/legacy/readMepExport';
import { mapMepV14 } from '../../data/mepImport/map';
import { buildReport, type ImportReport } from '../../data/mepImport/report';
import { verifyRestrictions } from '../../data/mepImport/restrictions';
import { verifyCandidate, writeCandidate } from '../../data/mepImport/stage';
import { ensureNotebook } from '../../data/records';
import { GusDatabase, TERMINAL_RUN_STATES, type Run, type RunState } from '../../data/schema';
import { withLock } from '../../platform/locks';
import { storageState } from '../../platform/storagePersistence';

export type ImportOutcome =
  | { kind: 'imported'; report: ImportReport; replaced: boolean }
  | { kind: 'already-imported'; on: string; runId: string }
  | { kind: 'needs-confirmation'; reason: 'notebook-not-empty' }
  | { kind: 'refused'; problem: string; message: string; report?: ImportReport };

export interface ImportOptions {
  /** The chef confirmed replacing a notebook that already has records. */
  replace?: boolean;
  /** Import even though this backup was imported before. */
  again?: boolean;
  /** For tests: stop after this state, as if interrupted. */
  stopAfter?: RunState;
}

class Interrupted extends Error {}

async function setState(db: GusDatabase, runId: string, state: RunState, extra: Partial<Run> = {}) {
  await db.runs.update(runId, { state, updatedAt: new Date().toISOString(), ...extra });
}

async function dropDatabase(name: string | null | undefined) {
  if (name) await GusDatabase.delete(name);
}

/** Room for the candidate, a recovery copy and the media (§8.2), where the browser says. */
async function enoughRoom(bytes: number, working: GusDatabase): Promise<boolean> {
  const state = await storageState();
  if (state.usage === null || state.quota === null) return true; // unknown: the browser will refuse if it must
  const workingSize = (await working.blobs.toArray()).reduce((sum, b) => sum + b.size, 0);
  return state.quota - state.usage > bytes * 3 + workingSize * 2;
}

export async function importMepBackup(working: GusDatabase, file: Blob, options: ImportOptions = {}): Promise<ImportOutcome> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let backup;
  try {
    backup = await readMepExport(bytes);
  } catch (error) {
    if (error instanceof MepImportError) return { kind: 'refused', problem: error.problem, message: error.message };
    throw error;
  }

  const previous = (await working.runs.where('logicalHash').equals(backup.logicalHash).toArray()).find((r) => r.kind === 'import' && r.state === 'complete');
  if (previous && !options.again) return { kind: 'already-imported', on: previous.updatedAt, runId: previous.id };

  const replacing = await hasRecords(working);
  if (replacing && !options.replace) return { kind: 'needs-confirmation', reason: 'notebook-not-empty' };
  if (!(await enoughRoom(bytes.length, working))) return { kind: 'refused', problem: 'no-room', message: 'There isn’t enough storage on this device for the import and a recovery copy. Nothing was changed.' };

  return withLock('notebook-write', async () => {
    const runId = crypto.randomUUID();
    const stagingDb = stagingDatabaseName(`import-${runId}`);
    const recoveryDb = replacing ? stagingDatabaseName(`recovery-${runId}`) : null;
    const now = new Date().toISOString();
    await working.runs.add({ id: runId, kind: 'import', state: 'preparing', startedAt: now, updatedAt: now, blobHashes: backup.media.map((m) => m.hash), error: null, logicalHash: backup.logicalHash, stagingDb, recoveryDb, report: null });
    const stop = (state: RunState) => {
      if (options.stopAfter === state) throw new Interrupted(state);
    };
    const staging = new GusDatabase(stagingDb);
    try {
      // Map and stage (§3 steps 4–5).
      const mapping = mapMepV14(backup);
      await staging.open();
      await writeCandidate(staging, backup, mapping, await ensureNotebook(working), runId);
      await setState(working, runId, 'staged');
      stop('staged');

      // Verify the candidate (§3 step 6). Anything blocking stops here; the working notebook is untouched.
      const restrictions = verifyRestrictions(backup, mapping);
      const check = await verifyCandidate(staging, mapping);
      const report = buildReport(runId, backup, mapping, restrictions, check);
      if (report.review.blocking.length) {
        await setState(working, runId, 'failed', { error: report.review.blocking[0]!, report });
        staging.close();
        await dropDatabase(stagingDb);
        return { kind: 'refused', problem: 'blocking', message: report.review.blocking[0]!, report };
      }
      await setState(working, runId, 'verified', { report });
      stop('verified');

      // A verified recovery path before replacing anything (§8.3 step 2): the
      // records copied, the media shared (no bytes through the page), checked deeply.
      if (recoveryDb) {
        const recovery = new GusDatabase(recoveryDb);
        await recovery.open();
        await copyNotebook(working, recovery);
        const problems = await checkIntegrity(recovery, { deep: true });
        recovery.close();
        if (problems.length) throw new Error('The recovery copy of the current notebook didn’t verify; nothing was replaced.');
      }

      // Commit: one transaction, which also records the run as committed (§8.3 step 3).
      await setState(working, runId, 'committing');
      stop('committing');
      const expected = await replaceWithCandidate(working, staging, runId, { newEpoch: replacing });
      stop('committed');

      // Verify after (§3 step 8).
      await verifyAfter(working, runId, expected);
      staging.close();
      await dropDatabase(stagingDb);
      await dropDatabase(recoveryDb);
      await setState(working, runId, 'complete', { blobHashes: [] });
      return { kind: 'imported', report, replaced: replacing };
    } catch (error) {
      staging.close();
      if (error instanceof Interrupted) throw error;
      const state = (await working.runs.get(runId))?.state;
      if (state === 'committed') {
        // The notebook was replaced but couldn't be verified: recovery puts it right.
        await recoverRun(working, runId);
      } else {
        await setState(working, runId, 'failed', { error: error instanceof Error ? error.message : String(error), blobHashes: [] });
        await dropDatabase(stagingDb);
        await dropDatabase(recoveryDb);
      }
      throw error;
    }
  });
}

async function verifyAfter(working: GusDatabase, runId: string, expected: Record<string, number>): Promise<void> {
  const problems = await checkIntegrity(working, { deep: true });
  const counts = await recordCounts(working);
  const differs = Object.entries(expected).filter(([t, n]) => counts[t] !== n);
  if (problems.length || differs.length) throw new Error(`The imported notebook didn’t verify after the commit (${problems[0]?.problem ?? `${differs[0]![0]} count differs`}).`);
  await setState(working, runId, 'verified-after');
}

/** Recovers one unfinished run (§8.4). Idempotent: safe to repeat after another interruption. */
async function recoverRun(working: GusDatabase, runId: string): Promise<void> {
  const run = await working.runs.get(runId);
  if (!run || TERMINAL_RUN_STATES.includes(run.state)) return;
  switch (run.state) {
    case 'preparing':
    case 'staged':
    case 'verified':
    case 'committing': // the commit transaction didn't complete, so Dexie rolled it back
      await dropDatabase(run.stagingDb);
      await dropDatabase(run.recoveryDb);
      await setState(working, runId, 'failed', { error: `Interrupted (${run.state}); the working notebook was never changed.`, blobHashes: [] });
      return;
    case 'committed':
    case 'verified-after': {
      const staging = new GusDatabase(run.stagingDb!);
      await staging.open();
      const expected = await recordCounts(staging);
      staging.close();
      try {
        if (run.state === 'committed') await verifyAfter(working, runId, expected);
        await dropDatabase(run.stagingDb);
        await dropDatabase(run.recoveryDb);
        await setState(working, runId, 'complete', { blobHashes: [] });
      } catch (error) {
        if (!run.recoveryDb) {
          // Nothing was there before: an empty notebook is the safe state to return to.
          const empty = new GusDatabase(stagingDatabaseName(`empty-${runId}`));
          await empty.open();
          await ensureNotebook(empty);
          await replaceWithCandidate(working, empty, runId, { newEpoch: false });
          empty.close();
          await dropDatabase(empty.name);
        } else {
          const recovery = new GusDatabase(run.recoveryDb);
          await recovery.open();
          await replaceWithCandidate(working, recovery, runId, { newEpoch: true });
          recovery.close();
        }
        await setState(working, runId, 'failed', { error: `Put back the notebook as it was before the import: ${error instanceof Error ? error.message : String(error)}`, blobHashes: [] });
      }
      return;
    }
  }
}

/** At start-up: recovers every unfinished import run. */
export async function recoverImportRuns(working: GusDatabase): Promise<number> {
  const unfinished = (await working.runs.toArray()).filter((r) => r.kind === 'import' && !TERMINAL_RUN_STATES.includes(r.state));
  for (const run of unfinished) await withLock('notebook-write', () => recoverRun(working, run.id));
  return unfinished.length;
}

/** The most recent completed import's report, for the From Mep area. */
export async function latestImportReport(working: GusDatabase): Promise<ImportReport | null> {
  const runs = (await working.runs.toArray()).filter((r) => r.kind === 'import' && r.state === 'complete').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (runs[0]?.report as ImportReport | undefined) ?? null;
}

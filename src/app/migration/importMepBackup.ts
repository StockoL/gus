/**
 * Importing a Mep backup (GUS_MIGRATION §3, §8; D117; F2 W2):
 *   read (storage core, streamed) → verify → normalise (frozen v14 code, per row)
 *   → map (a batch at a time) → stage → verify staged → commit (the core
 *   switches staging in, keeping the notebook as a recovery copy)
 *   → verify after → report
 *
 * Bounded: the page never holds the export, the candidate or the notebook.
 * The core reads the file into a scratch database and copies its media into
 * the content store; the mapping reads that a batch at a time and writes each
 * batch into staging; checks read staging back in batches; the commit is the
 * core's recorded switch (no rows pass through the page).
 *
 * The lifecycle is recorded durably in `runs`, so an interruption at any point
 * is recovered safely at start-up (`recoverImportRuns`). Before the switch the
 * working notebook was never touched. The switch is one recorded step the core
 * finishes at its next start if the app ends part-way, and the notebook it
 * replaced is kept as `gus.before-import-<time>.sqlite`. Staging carries the
 * notebook's runs with this run already `committed`, so whichever notebook is
 * in place says truthfully whether the switch happened. After it, the result
 * is verified; if it fails, the recovery copy is put back. Every step is safe
 * to repeat.
 *
 * Verified once, then bound (F2 W4 review B1; store/src/seal.rs): the candidate
 * is sealed before and after its deep verification, and the seals must match;
 * the core seals it again at the switch and refuses one that differs; from the
 * switch until the run ends the core refuses every ordinary write to the
 * notebook (a durable gate, kept across restarts). After the switch the
 * notebook in place is sealed and compared with the run's seal, with its counts
 * and its media files re-hashed, instead of a second deep verification: it is
 * the very state that was verified. A mismatch puts the notebook back. A run
 * with no seal (recorded before this) gets the full verification as before.
 */

import { stagingDatabaseName, workingDatabaseName } from '../../config/deployment';
import { checkIntegrity } from '../../data/integrity';
import { hasRecords } from '../../data/mepImport/commit';
import { MepImportError } from '../../data/mepImport/legacy/readMepExport';
import { mapMep } from '../../data/mepImport/map';
import { buildReport, type ImportReport } from '../../data/mepImport/report';
import { checkBlobFiles } from '../../data/mediaStore';
import { readMepExportNative, type MepSource } from '../../data/mepImport/source';
import { beginCandidate, finishCandidate, stageMedia, stagingSink, verifyCandidate } from '../../data/mepImport/stage';
import { ensureNotebook } from '../../data/records';
import { GusDatabase, RECORD_TABLES, TERMINAL_RUN_STATES, type Run, type RunState } from '../../data/schema';
import { engine, StoreError } from '../../data/store/engine';
import { withLock } from '../../platform/locks';

export type ImportOutcome =
  | { kind: 'imported'; report: ImportReport; replaced: boolean; recovery: string }
  | { kind: 'already-imported'; on: string; runId: string }
  | { kind: 'needs-confirmation'; reason: 'notebook-not-empty' }
  | { kind: 'refused'; problem: string; message: string; report?: ImportReport }
  | { kind: 'cancelled' };

/** A question the import asks part-way, once it has read the backup. */
export type ImportQuestion = { kind: 'already-imported'; on: string } | { kind: 'needs-confirmation' };

export interface ImportOptions {
  /** The chef confirmed replacing a notebook that already has records. */
  replace?: boolean;
  /** Import even though this backup was imported before. */
  again?: boolean;
  /**
   * Asks the chef, part-way, instead of returning `already-imported` or
   * `needs-confirmation`: the file the chef chose can be read only once
   * (src-tauri/src/files.rs), so the app asks while the read is held.
   * `replace` and `again` answer in advance.
   */
  decide?: (question: ImportQuestion) => Promise<boolean>;
  /** For tests: stop after this state, as if interrupted. */
  stopAfter?: RunState;
}

/** The extra fields an import run keeps (the Run type allows them as optional). */
export interface ImportRun extends Run {
  scratchDb?: string | null;
  /** Records per table the switched-in notebook must hold. */
  expected?: Record<string, number>;
  /** The seal of the candidate that was verified (store/src/seal.rs): the notebook switched in must have it. */
  seal?: string;
}

class Interrupted extends Error {}

/** Refusals the core makes that are the chef's to read, not faults. */
const REFUSALS = ['no-room', 'other-windows', 'not-found'];

/** Said when the candidate isn't the state that was checked; the notebook is untouched. */
const CHANGED = 'The imported notebook changed after it was checked, so it wasn’t switched in. Your notebook is as it was.';

async function setState(db: GusDatabase, runId: string, state: RunState, extra: Partial<ImportRun> = {}) {
  await db.runs.update(runId, { state, updatedAt: new Date().toISOString(), ...extra } as Partial<Run>);
}

async function dropDatabase(name: string | null | undefined) {
  if (name) await GusDatabase.delete(name);
}

/** Records per table, counted by the core. */
async function countRecords(name: string): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const table of RECORD_TABLES) out[table] = (await engine().count(name, table)).count;
  return out;
}

const describeSource = (s: MepSource) => ({ logicalHash: s.logicalHash, schemaVersion: s.schemaVersion, exportedAt: s.exportedAt, transformations: s.transformations });

/**
 * Imports the Mep backup at `path` (a file the chef chose; the core reads it).
 * `working` is the notebook (`gus`): the import replaces it as a whole.
 */
export async function importMepBackup(working: GusDatabase, path: string, options: ImportOptions = {}): Promise<ImportOutcome> {
  if (working.name !== workingDatabaseName()) throw new Error('A Mep backup is imported into the working notebook.');
  return withLock('notebook-write', async () => {
    const runId = crypto.randomUUID();
    const scratchDb = stagingDatabaseName(`mep-${runId}`);
    const stagingDb = stagingDatabaseName(`import-${runId}`);

    // Read (§3 steps 1–3): the core streams the file into the scratch database.
    let source: MepSource;
    try {
      source = await readMepExportNative(path, scratchDb);
    } catch (error) {
      await dropDatabase(scratchDb);
      if (error instanceof MepImportError) return { kind: 'refused', problem: error.problem, message: error.message };
      if (error instanceof StoreError && REFUSALS.includes(error.code)) return { kind: 'refused', problem: error.code, message: error.message };
      throw error;
    }

    const previous = (await working.runs.where('logicalHash').equals(source.logicalHash).toArray()).find((r) => r.kind === 'import' && r.state === 'complete');
    if (previous && !options.again) {
      const go = options.decide ? await options.decide({ kind: 'already-imported', on: previous.updatedAt }) : false;
      if (!go) {
        await dropDatabase(scratchDb);
        return options.decide ? { kind: 'cancelled' } : { kind: 'already-imported', on: previous.updatedAt, runId: previous.id };
      }
    }
    const replacing = await hasRecords(working);
    if (replacing && !options.replace) {
      const go = options.decide ? await options.decide({ kind: 'needs-confirmation' }) : false;
      if (!go) {
        await dropDatabase(scratchDb);
        return options.decide ? { kind: 'cancelled' } : { kind: 'needs-confirmation', reason: 'notebook-not-empty' };
      }
    }

    const now = new Date().toISOString();
    const run: ImportRun = { id: runId, kind: 'import', state: 'preparing', startedAt: now, updatedAt: now, blobHashes: [], error: null, logicalHash: source.logicalHash, stagingDb, recoveryDb: null, scratchDb, report: null };
    await working.runs.add(run);
    const stop = (state: RunState) => {
      if (options.stopAfter === state) throw new Interrupted(state);
    };
    const staging = new GusDatabase(stagingDb);
    try {
      // Map and stage (§3 steps 4–5), a batch at a time. A replaced notebook keeps its id and starts a new epoch.
      await staging.open();
      const identity = await ensureNotebook(working);
      await beginCandidate(staging, { notebook: replacing ? { ...identity.notebook, epoch: crypto.randomUUID() } : identity.notebook, device: identity.device });
      const summary = await mapMep(source, stagingSink(staging, runId));
      await stageMedia(staging, source.media, summary.media);
      await finishCandidate(staging);
      await setState(working, runId, 'staged');
      stop('staged');

      // Verify the candidate (§3 step 6). Anything blocking stops here; the working notebook is untouched.
      // Sealed before and after: the verification read exactly the sealed state (B1).
      const { seal } = await engine().seal(stagingDb);
      const check = await verifyCandidate(staging, summary);
      if ((await engine().seal(stagingDb)).seal !== seal) {
        await setState(working, runId, 'failed', { error: CHANGED });
        staging.close();
        await dropDatabase(stagingDb);
        await dropDatabase(scratchDb);
        return { kind: 'refused', problem: 'changed', message: CHANGED };
      }
      const report = buildReport(runId, describeSource(source), summary, check);
      if (report.review.blocking.length) {
        await setState(working, runId, 'failed', { error: report.review.blocking[0]!, report });
        staging.close();
        await dropDatabase(stagingDb);
        await dropDatabase(scratchDb);
        return { kind: 'refused', problem: 'blocking', message: report.review.blocking[0]!, report };
      }
      await setState(working, runId, 'verified', { report, seal });
      stop('verified');

      // Commit (§8.3): staging carries the notebook's runs, this one already
      // committed, then the core switches it in and keeps the notebook as it was.
      const expected = await countRecords(stagingDb);
      await setState(working, runId, 'committing', { expected });
      const runs = (await working.runs.toArray()) as ImportRun[];
      await staging.runs.bulkPut(runs.map((r) => (r.id === runId ? { ...r, state: 'committed' as const, updatedAt: new Date().toISOString() } : r)));
      staging.close();
      stop('committing');
      let recovery: string;
      try {
        // The core seals the candidate again and switches it in only if it is still the state verified.
        ({ recovery } = await engine().adopt(stagingDb, 'import', seal));
      } catch (error) {
        if (error instanceof StoreError && (error.code === 'other-windows' || error.code === 'changed')) {
          await setState(working, runId, 'failed', { error: error.message });
          await dropDatabase(stagingDb);
          await dropDatabase(scratchDb);
          return { kind: 'refused', problem: error.code, message: error.message, report };
        }
        throw error;
      }
      // From here `working` is the imported notebook (the app reloads on gus:replaced; start-up recovery finishes the run).
      await working.open();
      await setState(working, runId, 'committed', { recoveryDb: recovery });
      stop('committed');
      await dropDatabase(scratchDb);

      // Verify after (§3 step 8).
      await verifyAfter(working, runId);
      await setState(working, runId, 'complete');
      await settleIfEnded(working);
      return { kind: 'imported', report, replaced: replacing, recovery };
    } catch (error) {
      staging.close();
      if (error instanceof Interrupted) throw error;
      const state = (await working.runs.get(runId))?.state;
      if (state === 'committed' || state === 'verified-after') {
        // The notebook was switched but couldn't be verified: recovery puts it right.
        await recoverRun(working, runId);
        await settleIfEnded(working);
      } else if (state && !TERMINAL_RUN_STATES.includes(state)) {
        await setState(working, runId, 'failed', { error: error instanceof Error ? error.message : String(error) });
        await dropDatabase(stagingDb);
        await dropDatabase(scratchDb);
      }
      throw error;
    }
  });
}

/**
 * After the switch (§3 step 8): is the notebook in place the candidate that was
 * verified? With a seal, the core seals the notebook (rows only, no records
 * into the page) and it must match; the counts must too, and every media file
 * the notebook refers to is re-hashed by the core. Without one (a run recorded
 * before seals), the full deep verification as before.
 */
async function verifyAfter(working: GusDatabase, runId: string): Promise<void> {
  const run = (await working.runs.get(runId)) as ImportRun | undefined;
  const problem = run?.seal ? await sealedProblem(working, run.seal, run.expected) : await fullProblem(working, run?.expected);
  if (problem) throw new Error(`The imported notebook didn’t verify after the switch (${problem}).`);
  await setState(working, runId, 'verified-after');
}

async function sealedProblem(working: GusDatabase, seal: string, expected: Record<string, number> | undefined): Promise<string | null> {
  if ((await engine().seal(working.name)).seal !== seal) return 'it isn’t the notebook that was checked';
  const differs = await countsDiffer(working, expected);
  if (differs) return differs;
  // The media files: content-addressed, so re-hashing them shows they are the bytes verified.
  let after: string | null = null;
  for (;;) {
    const { rows } = await engine().pageFields(working.name, 'blobs', ['size'], after, 500);
    const files = await checkBlobFiles(rows.map((r) => r.key), { deep: true });
    for (const r of rows) {
      const file = files.get(r.key);
      if (!file || file.size === null) return `media file ${r.key} is missing`;
      if (file.size !== (r.json as { size: number }).size || file.intact === false) return `media file ${r.key} doesn’t match its hash`;
    }
    if (rows.length < 500) return null;
    after = rows[rows.length - 1]!.key;
  }
}

async function fullProblem(working: GusDatabase, expected: Record<string, number> | undefined): Promise<string | null> {
  const problems = await checkIntegrity(working, { deep: true });
  return problems[0]?.problem ?? (await countsDiffer(working, expected));
}

async function countsDiffer(working: GusDatabase, expected: Record<string, number> | undefined): Promise<string | null> {
  const counts = await countRecords(working.name);
  const differs = Object.entries(expected ?? {}).find(([t, n]) => counts[t] !== n);
  return differs ? `${differs[0]} count differs` : null;
}

/**
 * Lifts the core's gate once no import run is unfinished: from then on the
 * notebook in place has been verified (or put back), and ordinary writes may begin.
 */
async function settleIfEnded(working: GusDatabase): Promise<void> {
  const unfinished = (await working.runs.toArray()).some((r) => r.kind === 'import' && !TERMINAL_RUN_STATES.includes(r.state));
  if (!unfinished) await engine().settleImport();
}

/**
 * The recovery copy this run's switch made. Recorded in the run straight after
 * the switch; if the app ended between the two, it's the newest import copy
 * made since the run started (switches only happen under the notebook lock).
 */
async function recoveryFor(run: ImportRun): Promise<string | null> {
  if (run.recoveryDb) return run.recoveryDb;
  const since = Date.parse(run.startedAt);
  const copies = (await engine().recoveryCopies()).copies.filter((c) => c.reason === 'import' && c.madeAtMs >= since);
  return copies.sort((a, b) => b.madeAtMs - a.madeAtMs)[0]?.file ?? null;
}

/** Whether a put-back was made since the run started (only an import's failed verification makes one). */
async function putBackSince(run: ImportRun): Promise<boolean> {
  const since = Date.parse(run.startedAt);
  return (await engine().recoveryCopies()).copies.some((c) => c.reason === 'put-back' && c.madeAtMs >= since);
}

/** Recovers one unfinished run (§8.4). Idempotent: safe to repeat after another interruption. */
async function recoverRun(working: GusDatabase, runId: string): Promise<void> {
  const run = (await working.runs.get(runId)) as ImportRun | undefined;
  if (!run || TERMINAL_RUN_STATES.includes(run.state)) return;
  switch (run.state) {
    case 'preparing':
    case 'staged':
    case 'verified':
    case 'committing': {
      // This notebook is the one in place, so either the switch didn't happen,
      // or it did, the result didn't verify, and this notebook was put back
      // (the app ended before the run could say so). The core gave it a new
      // epoch and device as it put it back, so nothing is left to do but say which.
      await dropDatabase(run.stagingDb);
      await dropDatabase(run.scratchDb);
      const putBack = await putBackSince(run);
      await setState(working, runId, 'failed', {
        error: putBack
          ? 'Put back the notebook as it was before the import: the imported notebook didn’t verify after the switch.'
          : `Interrupted (${run.state}); the working notebook was never changed.`,
      });
      return;
    }
    case 'committed':
    case 'verified-after': {
      await dropDatabase(run.scratchDb);
      try {
        if (run.state === 'committed') await verifyAfter(working, runId);
        await setState(working, runId, 'complete');
      } catch (error) {
        const why = error instanceof Error ? error.message : String(error);
        const recovery = await recoveryFor(run);
        if (!recovery) {
          await setState(working, runId, 'failed', { error: `${why} The recovery copy couldn’t be found; nothing was put back.` });
          return;
        }
        // The notebook as it was comes back; the one that failed is kept as a recovery copy in turn.
        // The core gives it a new epoch and device before the switch (D121), so however the app
        // ends from here, the put-back notebook is never writable with counters already used.
        await engine().putBack(recovery);
        await working.open();
        await setState(working, runId, 'failed', { error: `Put back the notebook as it was before the import: ${why}` });
      }
      return;
    }
  }
}

/**
 * At start-up, before anything else writes (app/notebook.ts → startNotebook):
 * recovers every unfinished import run, then lifts the core's gate.
 */
export async function recoverImportRuns(working: GusDatabase): Promise<number> {
  const unfinished = (await working.runs.toArray()).filter((r) => r.kind === 'import' && !TERMINAL_RUN_STATES.includes(r.state));
  await withLock('notebook-write', async () => {
    for (const run of unfinished) await recoverRun(working, run.id);
    await settleIfEnded(working);
  });
  return unfinished.length;
}

/**
 * How an import started at or after `since` ended, if it has. The switch makes
 * every window start again (`gus:replaced`), the importing one included, so the
 * importing window learns its outcome here after the reload, once start-up
 * recovery has verified and finished the run (F2 W2; found by the memory journey).
 */
export async function importOutcomeSince(working: GusDatabase, since: string): Promise<ImportOutcome | { kind: 'failed'; message: string } | null> {
  const run = ((await working.runs.toArray()) as ImportRun[])
    .filter((r) => r.kind === 'import' && r.startedAt >= since)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
  if (!run) return null;
  if (run.state === 'complete' && run.report) return { kind: 'imported', report: run.report as ImportReport, replaced: false, recovery: run.recoveryDb ?? '' };
  if (run.state === 'failed') return { kind: 'failed', message: run.error ?? 'The import didn’t finish. Your notebook is as it was.' };
  return null;
}

/** The most recent completed import's report, for the From Mep area. */
export async function latestImportReport(working: GusDatabase): Promise<ImportReport | null> {
  const runs = (await working.runs.toArray()).filter((r) => r.kind === 'import' && r.state === 'complete').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (runs[0]?.report as ImportReport | undefined) ?? null;
}

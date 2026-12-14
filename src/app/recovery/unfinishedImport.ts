/**
 * Import runs left unfinished by a build from before H (D168, D169).
 *
 * The Mep import is retired, and with it the machinery that finished or undid
 * an interrupted import at start-up (and the storage core's `verifying.json`
 * gate, which this build's core no longer reads). A notebook last used by an
 * earlier build can still hold an import run that never ended. Which notebook
 * is in place decides what that means, and the run in the notebook in place
 * says which it is:
 *
 *  - **preparing, staged, verified, committing**: the run in the notebook the
 *    import started from. Either the switch never happened, or it happened, the
 *    imported notebook failed its check and this one was put back. Either way
 *    the notebook in place is the chef's own, as it was. The staging work is
 *    abandoned: the run is marked failed and its staging databases removed.
 *  - **verified-after**: the imported notebook, switched in and verified after
 *    the switch; only the run's last step was missing. It is marked complete,
 *    as the import itself would have.
 *  - **committed**: the imported notebook was switched in but never verified
 *    after the switch. It may be sound, or it may not be the state that was
 *    checked. Gus doesn't decide: it refuses to open the notebook (before
 *    anything is written, the upgrade included) and the chef chooses to put
 *    back the notebook from before the import, or to keep this one after a deep
 *    integrity check. Nothing is accepted silently.
 *
 * A stale `verifying.json` left beside the notebook is harmless on its own: the
 * runs decide. Nothing here imports anything.
 */

import type { GusDatabase, Run } from '../../data/schema';
import { checkIntegrity } from '../../data/integrity';
import { engine, type OpenInfo } from '../../data/store/engine';

const ABANDONED: readonly Run['state'][] = ['preparing', 'staged', 'verified', 'committing'];

/** The notebook in place holds an import that was switched in and never verified. */
export class UnfinishedImportError extends Error {
  constructor(
    readonly run: Pick<Run, 'id' | 'state' | 'startedAt'>,
    /** The recovery copy made by its switch: the notebook from before the import. Null if it can't be found. */
    readonly recovery: string | null,
    /** Set when the chef chose to keep it and the deep integrity check found this: keeping is no longer offered. */
    readonly checkFailed: string | null = null,
  ) {
    super('An import from Mep, started by an earlier version of Gus, switched this notebook in but never finished checking it.');
    this.name = 'UnfinishedImportError';
  }
}

/** Sorts a notebook's unfinished import runs by what they mean (see the header). Pure. */
export function classifyImportRuns(runs: readonly Run[]): { abandoned: Run[]; verified: Run[]; unverified: Run[] } {
  const imports = runs.filter((r) => r.kind === 'import');
  return {
    abandoned: imports.filter((r) => ABANDONED.includes(r.state)),
    verified: imports.filter((r) => r.state === 'verified-after'),
    unverified: imports.filter((r) => r.state === 'committed'),
  };
}

/**
 * The recovery copy an import's switch made: recorded in the run straight after
 * the switch, or, if the app ended between the two, the newest import copy made
 * since the run started (switches only ever happened under the notebook lock).
 */
export async function recoveryForImport(run: Pick<Run, 'startedAt' | 'recoveryDb'>): Promise<string | null> {
  const copies = (await engine().recoveryCopies()).copies;
  if (run.recoveryDb && copies.some((c) => c.file === run.recoveryDb)) return run.recoveryDb;
  const since = Date.parse(run.startedAt);
  return copies.filter((c) => c.reason === 'import' && c.madeAtMs >= since).sort((a, b) => b.madeAtMs - a.madeAtMs)[0]?.file ?? null;
}

/**
 * The working notebook's check before anything is written (`Database.beforeWrites`).
 * Refuses a notebook with an unverified import unless the chef has chosen to
 * keep it (`keep`: that run's id); everything else waits for `settleImportRuns`.
 */
export function refuseUnverifiedImport(name: string, keep: () => string | null): (info: OpenInfo) => Promise<void> {
  return async (info) => {
    if (info.found === 0) return; // A new notebook has no runs.
    const runs = (await engine().all(name, 'runs')).rows.map((r) => r.json as unknown as Run);
    const run = classifyImportRuns(runs).unverified.find((r) => r.id !== keep());
    if (run) throw new UnfinishedImportError(run, await recoveryForImport(run));
  };
}

async function dropIfThere(name: string | null | undefined): Promise<void> {
  if (!name) return;
  try {
    await engine().drop(name);
  } catch {
    // Already gone (switched in, or removed by an earlier attempt).
  }
}

/**
 * After the notebook has opened: ends the runs the check let through. Safe to
 * repeat; each run's change is one write. A kept unverified run is accepted
 * only if the deep integrity check finds nothing; otherwise it stays as it is
 * and the problem is reported, so the chef can still put the earlier notebook back.
 */
export async function settleImportRuns(db: GusDatabase, keep: string | null): Promise<{ abandoned: number; verified: number; kept: boolean }> {
  const { abandoned, verified, unverified } = classifyImportRuns(await db.runs.toArray());
  const at = new Date().toISOString();
  for (const run of abandoned) {
    await dropIfThere(run.stagingDb);
    await dropIfThere((run as Run & { scratchDb?: string }).scratchDb);
    await db.runs.put({ ...run, state: 'failed', updatedAt: at, error: `Ended unfinished (${run.state}) by an earlier version of Gus; this notebook was never replaced by it, or was put back.` });
  }
  for (const run of verified) await db.runs.put({ ...run, state: 'complete', updatedAt: at });
  const kept = unverified.find((r) => r.id === keep);
  if (kept) {
    const problems = await checkIntegrity(db, { deep: true });
    if (problems.length) throw new UnfinishedImportError(kept, await recoveryForImport(kept), `${problems.length} problem(s), the first: ${problems[0]!.table} ${problems[0]!.problem}`);
    await db.runs.put({ ...kept, state: 'complete', updatedAt: at, error: 'Kept by the chef after a deep integrity check; the import’s own check after the switch never finished.' });
  }
  return { abandoned: abandoned.length, verified: verified.length, kept: Boolean(kept) };
}

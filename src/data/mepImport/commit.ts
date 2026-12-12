/**
 * Making a verified candidate the working notebook (GUS_MIGRATION §8.3 step 3),
 * in ONE transaction that also records the run as `committed`, so after any
 * interruption the run's state says truthfully whether the replacement
 * happened. Derived indexes are rebuilt in the same transaction.
 * The caller holds the notebook lock and has a verified recovery path.
 */

import { rebuildIndexes } from '../indexes';
import { RECORD_TABLES, type DeviceMeta, type GusDatabase, type NotebookMeta } from '../schema';

export async function replaceWithCandidate(working: GusDatabase, candidate: GusDatabase, runId: string, options: { newEpoch: boolean }): Promise<Record<string, number>> {
  const rows: Record<string, unknown[]> = {};
  for (const name of RECORD_TABLES) rows[name] = await candidate.table(name).toArray();
  const blobs = await candidate.blobs.toArray();
  const candidateDevice = (await candidate.meta.get('device'))?.value as DeviceMeta | undefined;

  await working.transaction(async (working) => {
    for (const name of RECORD_TABLES) {
      await working.table(name).clear();
      if (rows[name]!.length) await working.table(name).bulkAdd(rows[name]!);
    }
    await working.blobs.clear();
    if (blobs.length) await working.blobs.bulkAdd(blobs);
    const notebook = (await working.meta.get('notebook'))?.value as NotebookMeta | undefined;
    if (notebook && options.newEpoch) await working.meta.put({ key: 'notebook', value: { ...notebook, epoch: crypto.randomUUID() } });
    // The candidate was stamped with this installation's device; its counter moved on.
    const device = (await working.meta.get('device'))?.value as DeviceMeta | undefined;
    if (device && candidateDevice && candidateDevice.deviceId === device.deviceId && candidateDevice.counter > device.counter) await working.meta.put({ key: 'device', value: candidateDevice });
    await rebuildIndexes(working);
    await working.runs.update(runId, { state: 'committed', updatedAt: new Date().toISOString() });
  });
  return Object.fromEntries(Object.entries(rows).map(([n, r]) => [n, r.length]));
}

/**
 * A recovery copy of the working notebook before it's replaced (§8.3 step 2):
 * every record, the identity, and the rows describing its media, copied into an
 * empty database. The media files themselves are shared, content-addressed, and
 * not copied: no bytes pass through the page. While the copy exists its rows
 * keep those files from being swept (the core counts every database in the
 * folder). The caller verifies it deeply before relying on it.
 */
export async function copyNotebook(from: GusDatabase, to: GusDatabase): Promise<void> {
  const rows: Record<string, unknown[]> = {};
  const blobs = await from.transaction(async (from) => {
    for (const name of RECORD_TABLES) rows[name] = await from.table(name).toArray();
    return from.blobs.toArray();
  });
  const notebook = await from.meta.get('notebook');
  await to.transaction(async (to) => {
    for (const name of RECORD_TABLES) if (rows[name]!.length) await to.table(name).bulkAdd(rows[name]!);
    if (blobs.length) await to.blobs.bulkAdd(blobs);
    if (notebook) await to.meta.put(notebook);
    await rebuildIndexes(to);
  });
}

/** True when the notebook holds any records at all. */
export async function hasRecords(db: GusDatabase): Promise<boolean> {
  for (const name of RECORD_TABLES) if ((await db.table(name).count()) > 0) return true;
  return (await db.blobs.count()) > 0;
}

/** Counts per record table, for verifying after a commit. */
export async function recordCounts(db: GusDatabase): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const name of RECORD_TABLES) out[name] = await db.table(name).count();
  return out;
}

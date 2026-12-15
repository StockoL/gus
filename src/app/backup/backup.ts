/**
 * Backing up and checking backups (GUS_ARCHITECTURE §8.5–8.6, D118).
 *
 * - `backUpNotebook`: writes a complete backup to a file the chef chooses.
 *   The storage core streams it, so a large notebook never passes through
 *   the page, and an earlier file there is replaced only once the new one is
 *   complete.
 * - `verifyBackupFile`: re-reads a saved backup into a throwaway staging
 *   database and checks it completely: format, hashes, counts, integrity.
 *   A started download isn't proof a backup exists; this is.
 *
 * Replacing the working notebook from a backup (restore with a recovery copy,
 * a new epoch and a durable run record) is built with import and restore,
 * not in S0.
 */

import { STAGING_DATABASE_PREFIX, stagingDatabaseName } from '../../config/deployment';
import { BackupError, backupFileName, type BackupManifest } from '../../data/backup/format';
import { restoreBackupFile, writeBackupFile } from '../../data/backup/fileBackup';
import type { RestoreResult } from '../../data/backup/restoreBackup';
import { engine, StoreError } from '../../data/store/engine';
import { checkIntegrity } from '../../data/integrity';
import { GusDatabase } from '../../data/schema';
import { chooseFile } from '../../platform/files';
import { withLock } from '../../platform/locks';

export type BackupOutcome = { kind: 'saved'; manifest: BackupManifest; path: string } | { kind: 'cancelled' };

/**
 * Backs up `db` to a file. `choose` asks where (the native dialog by default;
 * tests pass a path).
 */
export async function backUpNotebook(
  db: GusDatabase,
  appVersion: string,
  choose: (suggestedName: string) => Promise<string | null> = (name) => chooseFile('saveBackup', name),
): Promise<BackupOutcome> {
  const problems = await checkIntegrity(db);
  if (problems.length) throw new Error(`The notebook failed its integrity check (${problems[0]!.table}: ${problems[0]!.problem}). Nothing was backed up.`);
  const path = await choose(backupFileName());
  if (!path) return { kind: 'cancelled' };
  try {
    return { kind: 'saved', manifest: await writeBackupFile(db, path, { appVersion }), path };
  } catch (error) {
    if (error instanceof StoreError && error.code === 'no-space') throw new Error('There wasn’t room to save the backup there. Nothing was replaced; free some space or choose another place.');
    throw error;
  }
}

/** Staging a restore or a backup check makes; any left by an interruption is removed at the next start. */
export const BACKUP_STAGING = ['restore-', 'verify-'] as const;

/**
 * At start: removes staging left by a restore or a backup check that was
 * interrupted before its switch (the notebook was never changed by it; F10
 * stage A found a restore ended at `restore:staged` left its staging behind).
 * It takes the same lock as restoring and checking, so staging that a restore
 * still running in another window is using is never touched.
 */
export async function settleBackupStaging(): Promise<void> {
  await withLock('notebook-write', async () => {
    for (const name of await GusDatabase.list()) {
      if (BACKUP_STAGING.some((prefix) => name.startsWith(`${STAGING_DATABASE_PREFIX}${prefix}`))) await GusDatabase.delete(name).catch(() => undefined);
    }
  });
}

export type VerifyOutcome = { ok: true; result: RestoreResult } | { ok: false; problem: string; message: string };

/** Checks a saved backup end to end in a staging database, then throws the staging copy away. */
export async function verifyBackupFile(path: string): Promise<VerifyOutcome> {
  return withLock('notebook-write', async () => {
    const staging = new GusDatabase(stagingDatabaseName(`verify-${crypto.randomUUID()}`));
    try {
      await staging.open();
      const result = await restoreBackupFile(staging, path);
      const problems = await checkIntegrity(staging, { deep: true });
      if (problems.length) return { ok: false, problem: 'integrity', message: `${problems[0]!.table}: ${problems[0]!.problem}` };
      return { ok: true, result };
    } catch (error) {
      if (error instanceof BackupError) return { ok: false, problem: error.problem, message: error.message };
      throw error;
    } finally {
      staging.close();
      await GusDatabase.delete(staging.name);
    }
  });
}

export type RestoreOutcome = { ok: true; result: RestoreResult; recovery: string } | { ok: false; problem: string; message: string };

/**
 * Replaces the working notebook with a backup (§8.6, F1-20). The backup is
 * restored into a staging database with a new epoch and checked completely;
 * only then does the storage core switch it in, by a recorded step that a
 * restart finishes if the app ends part-way. The notebook as it was is kept
 * beside it as a recovery copy, and a refused backup changes nothing.
 * The app then starts again on the new notebook (main.tsx → gus:replaced).
 */
export async function restoreNotebook(path: string): Promise<RestoreOutcome> {
  return withLock('notebook-write', async () => {
    const staging = new GusDatabase(stagingDatabaseName(`restore-${crypto.randomUUID()}`));
    let adopted = false;
    try {
      await staging.open();
      const result = await restoreBackupFile(staging, path, { newEpoch: true });
      const problems = await checkIntegrity(staging, { deep: true });
      if (problems.length) return { ok: false, problem: 'integrity', message: `${problems[0]!.table}: ${problems[0]!.problem}` };
      await staging.close();
      const { recovery } = await engine().adopt(staging.name);
      adopted = true;
      return { ok: true, result, recovery };
    } catch (error) {
      if (error instanceof BackupError) return { ok: false, problem: error.problem, message: error.message };
      if (error instanceof StoreError && error.code === 'other-windows') return { ok: false, problem: error.code, message: error.message };
      throw error;
    } finally {
      if (!adopted) await GusDatabase.delete(staging.name);
    }
  });
}

/**
 * Backups as files, streamed by the storage core (F1_PLAN §5.3). This side
 * decides what a backup holds and finishes a restore by the same rules as the
 * reference reader (restoreBackup.ts → finishRestore); the core reads and
 * writes the zip, hashes, and moves the bytes, so a large backup never passes
 * through the web view. The TypeScript writer and reader stay as the
 * reference: tests restore each one's backups with the other.
 */

import { MORE_MEDIA } from '../mediaStore';
import { ensureNotebook } from '../records';
import { RECORD_TABLES, RETIRED_TABLES_V7, SCHEMA_VERSION, type GusDatabase } from '../schema';
import { engine, StoreError, type ReadBackupResult } from '../store/engine';
import { BackupError, type BackupData, type BackupManifest, type BackupProblem } from './format';
import { assertEmpty, finishStagedRestore, type RestoreResult } from './restoreBackup';

const PROBLEMS: readonly string[] = [
  'not-a-backup', 'missing-manifest', 'unknown-format', 'unsupported-format-version', 'newer-schema', 'missing-data',
  'data-hash-mismatch', 'malformed-data', 'count-mismatch', 'media-missing', 'media-hash-mismatch', 'unexpected-file',
];

/** The core's refusal, as the same BackupError the reference reader gives. */
function asBackupError(error: unknown): unknown {
  if (error instanceof StoreError && PROBLEMS.includes(error.code)) return new BackupError(error.code as BackupProblem, error.message);
  return error;
}

/**
 * Writes a complete backup of `db` to `path`; an earlier file there is replaced
 * only when the new one is complete and the core has read it back with the
 * restore's own parser (structurally: every record of the zip, the manifest,
 * data.json, each media entry against the manifest). Deep verification, every
 * media file hashed, is verifyBackupFile (backup.ts).
 */
export async function writeBackupFile(db: GusDatabase, path: string, options: { appVersion: string; simulateFullAfter?: number; forceZip64?: boolean }): Promise<BackupManifest> {
  await ensureNotebook(db);
  await db.open();
  const written = (await engine().writeBackup({
    name: db.name,
    out: path,
    tables: RECORD_TABLES,
    mediaTable: 'mediaRecords',
    mediaField: 'blobHash',
    moreMedia: MORE_MEDIA,
    blobsTable: 'blobs',
    metaTable: 'meta',
    appVersion: options.appVersion,
    schemaVersion: SCHEMA_VERSION,
    createdAt: new Date().toISOString(),
    ...(options.simulateFullAfter === undefined ? {} : { simulateFullAfter: options.simulateFullAfter }),
    ...(options.forceZip64 ? { forceZip64: true } : {}),
  })) as BackupManifest & { readBack?: string };
  // Not part of the file: the core's word that it read the backup back before keeping it.
  const { readBack, ...manifest } = written;
  if (readBack !== 'structural') throw new BackupError('not-a-backup', 'The backup was written but not read back, so it can’t be trusted.');
  return manifest;
}

/**
 * Restores a backup file into an empty (staging) database, bounded (F2 closure): the
 * core streams the records straight into it, checked, and returns only what describes
 * them; the rules are then applied a batch at a time (finishStagedRestore). Neither
 * side holds the notebook whole.
 */
export async function restoreBackupFile(target: GusDatabase, path: string, options: { newEpoch?: boolean } = {}): Promise<RestoreResult> {
  await assertEmpty(target);
  let read: ReadBackupResult;
  try {
    // An older backup may hold tables v7 retired: counted, not written (finishStagedRestore decides, D169).
    read = await engine().readBackup({ path, maxSchema: SCHEMA_VERSION, tables: [...RECORD_TABLES, ...RETIRED_TABLES_V7], into: target.name });
  } catch (error) {
    throw asBackupError(error);
  }
  const manifest = read.manifest as BackupManifest;
  return finishStagedRestore(target, manifest, { notebook: read.notebook as BackupData['notebook'], counts: read.counts ?? {} }, { mediaRestored: read.mediaRestored, blobRows: manifest.media }, options);
}

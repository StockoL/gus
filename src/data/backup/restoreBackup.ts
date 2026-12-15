/**
 * Reads a backup and restores it into an EMPTY database: in practice a
 * staging database (GUS_ARCHITECTURE §8.6). The working notebook is replaced
 * only after the candidate is verified, by the restore operation in src/app.
 *
 * The zip's files are read one at a time (readZip.ts) and each is checked
 * before the next: the manifest first, then data.json against its hash and
 * counts, then every blob against its hash and size, written to the target as
 * it's verified. Nothing is trusted that hasn't been checked; any problem
 * stops the restore with a stated reason (BackupError), and the caller
 * discards the candidate.
 */

import { strFromU8 } from 'fflate';
import { rebuildIndexes, rebuildIndexesInBatches } from '../indexes';
import { rebuildSearch, rebuildSearchInBatches } from '../searchIndex';
import { checkIntegrity } from '../integrity';
import { sha256Hex } from '../mediaStore';
import { RECORD_TABLES, RETIRED_TABLES_V7, SCHEMA_VERSION, type GusDatabase } from '../schema';
import { tablesWithFixes, upgradeRows } from '../rowFixes';
import { applyV7, planV7, UPGRADE_REPORT, upgradeReport } from '../upgrades/v7';
import {
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  BackupError,
  DATA_FILE,
  MANIFEST_FILE,
  MEDIA_FOLDER,
  type BackupData,
  type BackupManifest,
} from './format';
import { readZip, type BackupSource } from './readZip';

export interface RestoreResult {
  manifest: BackupManifest;
  counts: Record<string, number>;
  mediaRestored: number;
}

/** Checks the manifest's own claims: format, versions, shape. */
function checkManifest(value: unknown): BackupManifest {
  const manifest = value as Partial<BackupManifest>;
  if (manifest?.format !== BACKUP_FORMAT) throw new BackupError('unknown-format', 'This file isn’t a Gus backup.');
  if (manifest.backupFormatVersion !== BACKUP_FORMAT_VERSION)
    throw new BackupError('unsupported-format-version', `Backup format ${String(manifest.backupFormatVersion)} isn’t supported by this version of Gus.`);
  if (typeof manifest.schemaVersion !== 'number' || manifest.schemaVersion > SCHEMA_VERSION)
    throw new BackupError('newer-schema', 'This backup was made by a newer version of Gus. Update Gus, then restore it.');
  if (!manifest.data?.sha256 || !Array.isArray(manifest.media) || !manifest.counts) throw new BackupError('malformed-data', 'The backup’s manifest is incomplete.');
  return manifest as BackupManifest;
}

/** A backup is only ever restored into an empty database (a staging one). */
export async function assertEmpty(target: GusDatabase): Promise<void> {
  let existing = await target.blobs.count();
  for (const name of RECORD_TABLES) existing += await target.table(name).count();
  if (existing > 0) {
    throw new BackupError('target-not-empty', 'A backup is only restored into an empty notebook.');
  }
}

export async function restoreBackup(target: GusDatabase, source: BackupSource, options: { newEpoch?: boolean } = {}): Promise<RestoreResult> {
  await assertEmpty(target);

  let manifest: BackupManifest | null = null;
  let data: BackupData | null = null;
  const mediaSeen = new Set<string>();

  const handle = async ({ name, bytes }: { name: string; bytes: Uint8Array }) => {
    if (!manifest) {
      if (name !== MANIFEST_FILE) throw new BackupError('missing-manifest', 'The backup has no manifest at its start.');
      manifest = checkManifest(parseJson(bytes));
      return;
    }
    if (name === DATA_FILE) {
      if ((await sha256Hex(bytes)) !== manifest.data.sha256 || bytes.length !== manifest.data.size)
        throw new BackupError('data-hash-mismatch', 'The backup’s records don’t match its manifest: it may be damaged.');
      data = parseJson(bytes) as BackupData;
      if (!data?.notebook?.notebookId || !data.tables) throw new BackupError('malformed-data', 'The backup’s records are incomplete.');
      const known: readonly string[] = [...RECORD_TABLES, ...RETIRED_TABLES_V7];
      const unknown = Object.keys(data.tables).filter((t) => !known.includes(t));
      if (unknown.length) throw new BackupError('malformed-data', `The backup holds tables this Gus doesn’t know (${unknown.join(', ')}).`);
      for (const [table, count] of Object.entries(manifest.counts)) {
        const rows = (data.tables as Record<string, unknown[]>)[table];
        if (!Array.isArray(rows) || rows.length !== count) throw new BackupError('count-mismatch', `The backup’s ${table} don’t match its manifest.`);
      }
      return;
    }
    if (name.startsWith(MEDIA_FOLDER)) {
      const hash = name.slice(MEDIA_FOLDER.length);
      const expected = manifest.media.find((m) => m.hash === hash);
      if (!expected) throw new BackupError('unexpected-file', `The backup holds a file its manifest doesn’t list (${name}).`);
      if (bytes.length !== expected.size || (await sha256Hex(bytes)) !== hash)
        throw new BackupError('media-hash-mismatch', 'A photo or recording in the backup is damaged.');
      await target.blobs.put({ hash, blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: expected.type }), size: expected.size, type: expected.type, createdAt: new Date().toISOString() });
      mediaSeen.add(hash);
      return;
    }
    throw new BackupError('unexpected-file', `The backup holds a file Gus doesn’t know (${name}).`);
  };

  try {
    for await (const file of readZip(source)) await handle(file);
  } catch (error) {
    if (error instanceof BackupError) throw error;
    throw new BackupError('not-a-backup', 'This file isn’t a readable backup.');
  }

  const finalManifest = manifest as BackupManifest | null;
  const finalData = data as BackupData | null;
  if (!finalManifest) throw new BackupError('missing-manifest', 'This file isn’t a Gus backup.');
  if (!finalData) throw new BackupError('missing-data', 'The backup has no records.');
  const missing = finalManifest.media.filter((m) => !mediaSeen.has(m.hash));
  if (missing.length) throw new BackupError('media-missing', `${missing.length} photo or recording file(s) are missing from the backup.`);

  return finishRestore(target, finalManifest, finalData, { mediaRestored: mediaSeen.size, blobRows: [] }, options);
}

/**
 * The rules half of a restore, shared by both readers (this file's, and the
 * storage core's in fileBackup.ts): row fixes for an older schema, the
 * records and identity in one transaction, rebuilt indexes, the integrity
 * check. `blobRows` describes media the storage core has already stored.
 */
export async function finishRestore(
  target: GusDatabase,
  finalManifest: BackupManifest,
  finalData: BackupData,
  media: { mediaRestored: number; blobRows: { hash: string; size: number; type: string }[] },
  options: { newEpoch?: boolean } = {},
): Promise<RestoreResult> {
  // Tables schema v7 retired (D169): only an older backup may hold them, and they're discarded.
  const from = finalManifest.schemaVersion;
  const retired = Object.keys(finalData.tables).filter((t) => (RETIRED_TABLES_V7 as readonly string[]).includes(t));
  if (retired.length && from >= 7) throw new BackupError('malformed-data', `The backup holds tables this Gus doesn’t know (${retired.join(', ')}).`);
  const raw = finalData.tables as Record<string, unknown[] | undefined>;
  // The v7 upgrade's plan is made from the rows as they were, before the row fixes (upgrades/v7.ts).
  const v7 = from < 7 ? planV7({ kitchens: (raw.kitchens ?? []) as Record<string, unknown>[], formulations: (raw.formulations ?? []) as Record<string, unknown>[], choices: (raw.formulationChoices ?? []) as Record<string, unknown>[] }) : null;
  // A backup from an earlier schema gets the same row fixes as a database upgrade.
  const tables = Object.fromEntries(Object.entries(raw).filter(([name]) => !retired.includes(name)).map(([name, rows]) => [name, upgradeRows(name, rows ?? [], from)]));

  // Records, media descriptions, then identity, in one transaction.
  const notebook = { ...finalData.notebook, epoch: options.newEpoch ? crypto.randomUUID() : finalData.notebook.epoch };
  const createdAt = new Date().toISOString();
  // Search entries are made once, from everything restored, below (not commit by commit).
  target.derivesSearch = false;
  try {
    await target.transaction(async (target) => {
      for (const name of RECORD_TABLES) {
        const rows = tables[name];
        if (rows?.length) await target.table(name).bulkAdd(rows);
      }
      // The bytes are already in the content store: the row describes them, with no Blob to write.
      for (const b of media.blobRows) await target.table('blobs').put({ hash: b.hash, size: b.size, type: b.type, createdAt });
      await target.meta.put({ key: 'notebook', value: notebook });
      // This installation's device identity is its own, never the backup's (CONTINUITY.md §4).
      // The v7 upgrade's changes are this installation's, made after the notebook's identity is in place.
      if (v7) {
        if (v7.choices.length || v7.sources.length) await applyV7(target, v7);
        await target.meta.put({ key: UPGRADE_REPORT, value: upgradeReport(v7) });
      }
    });
  } finally {
    target.derivesSearch = true;
  }

  // Derived indexes are never in a backup: rebuilt from the records (§8.5).
  await rebuildIndexes(target);
  await rebuildSearch(target);

  const problems = await checkIntegrity(target);
  if (problems.length) throw new BackupError('integrity', `The restored notebook failed its integrity check: ${problems[0]!.table} ${problems[0]!.problem}.`);

  return {
    manifest: finalManifest,
    counts: Object.fromEntries(Object.entries(finalData.tables).map(([table, rows]) => [table, (rows ?? []).length])),
    mediaRestored: media.mediaRestored,
  };
}

/**
 * The rules half of a **bounded** restore (F2 closure): the storage core has already
 * written the records into `target` (a staging database nothing else sees) as they
 * streamed, exactly as they are in the backup, and checked them against the manifest.
 * Here, by the same rules as finishRestore, without holding the notebook:
 * - an older backup's v7 plan, from the rows as they were (pre-v7 backups only: kitchens,
 *   formulations and choices, the tables the plan is about), then its row fixes, a batch
 *   at a time, for the tables that have one;
 * - media descriptions a batch at a time, then identity and the v7 changes in one transaction;
 * - indexes and search entries rebuilt a batch at a time; the integrity check (it pages).
 * A failure leaves staging to be discarded by the caller; the working notebook is untouched.
 */
export async function finishStagedRestore(
  target: GusDatabase,
  finalManifest: BackupManifest,
  staged: { notebook: BackupData['notebook']; counts: Record<string, number> },
  media: { mediaRestored: number; blobRows: { hash: string; size: number; type: string }[] },
  options: { newEpoch?: boolean } = {},
): Promise<RestoreResult> {
  const from = finalManifest.schemaVersion;
  const retired = Object.keys(staged.counts).filter((t) => (RETIRED_TABLES_V7 as readonly string[]).includes(t));
  if (retired.length && from >= 7) throw new BackupError('malformed-data', `The backup holds tables this Gus doesn’t know (${retired.join(', ')}).`);
  if (!staged.notebook?.notebookId) throw new BackupError('malformed-data', 'The backup’s records are incomplete.');

  target.derivesSearch = false;
  try {
    // The v7 upgrade's plan is made from the rows as they were, before the row fixes (upgrades/v7.ts).
    const v7 =
      from < 7
        ? planV7({
            kitchens: (await target.kitchens.toArray()) as unknown as Record<string, unknown>[],
            formulations: (await target.formulations.toArray()) as unknown as Record<string, unknown>[],
            choices: (await target.formulationChoices.toArray()) as unknown as Record<string, unknown>[],
          })
        : null;
    // A backup from an earlier schema gets the same row fixes as a database upgrade, a batch at a time.
    for (const table of from < SCHEMA_VERSION ? tablesWithFixes(from) : []) {
      if (!(RECORD_TABLES as readonly string[]).includes(table)) continue;
      for await (const rows of target.table(table).batches(500)) await target.table(table).bulkPut(upgradeRows(table, rows, from));
    }
    // The bytes are already in the content store: each row describes them, with no Blob to write.
    const createdAt = new Date().toISOString();
    for (let i = 0; i < media.blobRows.length; i += 1000) {
      await target.table('blobs').bulkPut(media.blobRows.slice(i, i + 1000).map((b) => ({ hash: b.hash, size: b.size, type: b.type, createdAt })));
    }
    // Identity, then the v7 upgrade's changes, which are this installation's (as finishRestore).
    const notebook = { ...staged.notebook, epoch: options.newEpoch ? crypto.randomUUID() : staged.notebook.epoch };
    await target.transaction(async (target) => {
      await target.meta.put({ key: 'notebook', value: notebook });
      if (v7) {
        if (v7.choices.length || v7.sources.length) await applyV7(target, v7);
        await target.meta.put({ key: UPGRADE_REPORT, value: upgradeReport(v7) });
      }
    });
  } finally {
    target.derivesSearch = true;
  }

  // Derived indexes are never in a backup: rebuilt from the records (§8.5), a batch at a time.
  await rebuildIndexesInBatches(target);
  await rebuildSearchInBatches(target);

  const problems = await checkIntegrity(target);
  if (problems.length) throw new BackupError('integrity', `The restored notebook failed its integrity check: ${problems[0]!.table} ${problems[0]!.problem}.`);

  return { manifest: finalManifest, counts: { ...staged.counts }, mediaRestored: media.mediaRestored };
}

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(strFromU8(bytes));
  } catch {
    throw new BackupError('malformed-data', 'Part of the backup isn’t readable.');
  }
}

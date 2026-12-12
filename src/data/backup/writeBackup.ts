/**
 * Writes a complete backup as a stream of zip chunks (fflate's streaming Zip).
 * Only one file's bytes are held at a time: data.json, then each blob in turn.
 * Where the chunks go is the caller's choice: a File System Access stream on
 * the desk, or collected into one Blob for a download (src/platform/files.ts).
 *
 * Memory is bounded by the largest single file plus fflate's buffers, not by
 * the backup's total size; real-device figures are recorded in
 * docs/gus/feasibility/BACKUP_STREAMING.md (V-9).
 */

import { strToU8, Zip, ZipDeflate, ZipPassThrough } from 'fflate';
import { sha256Hex } from '../mediaStore';
import { ensureNotebook } from '../records';
import { RECORD_TABLES, SCHEMA_VERSION, type GusDatabase, type MediaRecord } from '../schema';
import { engine } from '../store/engine';
import { BACKUP_FORMAT, BACKUP_FORMAT_VERSION, DATA_FILE, MANIFEST_FILE, mediaPath, type BackupData, type BackupManifest } from './format';

export type ChunkSink = (chunk: Uint8Array) => void | Promise<void>;

export async function writeBackup(db: GusDatabase, sink: ChunkSink, options: { appVersion: string }): Promise<BackupManifest> {
  const { notebook } = await ensureNotebook(db);

  // One consistent snapshot of the canonical records.
  const data: BackupData = await db.transaction(async (db) => {
    const tables: BackupData['tables'] = {};
    for (const name of RECORD_TABLES) tables[name] = await db.table(name).toArray();
    return { notebook, tables };
  });
  const dataBytes = strToU8(JSON.stringify(data));

  // Every blob a record refers to (tombstoned records too: their history travels with them).
  const hashes = [...new Set(((data.tables.mediaRecords ?? []) as MediaRecord[]).map((m) => m.blobHash))].sort();
  const blobs = await db.blobs.bulkGet(hashes);
  const media = blobs.map((row, i) => {
    if (!row) throw new Error(`Blob ${hashes[i]} is missing: run the integrity check before backing up`);
    return { hash: row.hash, size: row.size, type: row.type };
  });

  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    backupFormatVersion: BACKUP_FORMAT_VERSION,
    appVersion: options.appVersion,
    schemaVersion: SCHEMA_VERSION,
    kind: 'complete',
    createdAt: new Date().toISOString(),
    notebookId: notebook.notebookId,
    epoch: notebook.epoch,
    counts: Object.fromEntries(Object.entries(data.tables).map(([name, rows]) => [name, (rows ?? []).length])),
    data: { file: DATA_FILE, sha256: await sha256Hex(dataBytes), size: dataBytes.length },
    media,
    omitted: [],
  };

  // fflate calls back synchronously; chunks are queued and handed to the sink in order.
  const queue: Uint8Array[] = [];
  let failure: Error | null = null;
  const zip = new Zip((error, chunk) => {
    if (error) failure = error;
    else queue.push(chunk);
  });
  const flush = async () => {
    if (failure) throw failure;
    while (queue.length) await sink(queue.shift()!);
  };

  const add = async (name: string, bytes: Uint8Array, compress: boolean) => {
    const entry = compress ? new ZipDeflate(name, { level: 6 }) : new ZipPassThrough(name);
    zip.add(entry);
    entry.push(bytes, true);
    await flush();
  };

  await add(MANIFEST_FILE, strToU8(JSON.stringify(manifest, null, 2)), true);
  await add(DATA_FILE, dataBytes, true);
  // Photos and recordings are already compressed: stored as they are. Each
  // file is fetched on its own (this in-page writer is the reference and for
  // small backups; the app's backups are written by the storage core).
  for (const hash of hashes) await add(mediaPath(hash), await engine().getBlob(hash), false);
  zip.end();
  await flush();
  return manifest;
}

/** Collects a backup into one Blob (for a download, or tests). */
export async function backupToBlob(db: GusDatabase, options: { appVersion: string }): Promise<{ blob: Blob; manifest: BackupManifest }> {
  const parts: Uint8Array[] = [];
  const manifest = await writeBackup(db, (chunk) => void parts.push(chunk), options);
  return { blob: new Blob(parts as BlobPart[], { type: 'application/zip' }), manifest };
}

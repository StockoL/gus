/**
 * The media store (GUS_ARCHITECTURE §8.3, D114). Bytes are stored once, keyed
 * by their SHA-256; a MediaRecord refers to them, so several records can share
 * one blob without losing their own identity, restriction or history.
 *
 * Garbage collection removes a blob only when nothing refers to it. Every
 * table that can refer to a blob registers here (BLOB_REFERENCES); a guard
 * test fails if a table with a blob-hash field isn't registered. Collection
 * must also not run during an import, restore or sync: the app layer holds
 * a Web Lock around it (src/app/media/collectGarbage.ts).
 */

import type { Restriction } from '../domain/restriction/restriction';
import type { MediaOrigin } from '../domain/capture/types';
import { createRecord } from './records';
import { engine, type BlobCheck } from './store/engine';
import { TERMINAL_RUN_STATES, type GusDatabase, type MediaRecord } from './schema';

export class MediaError extends Error {}

/** SHA-256 of the bytes, as lowercase hex. */
export async function sha256Hex(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const digest = await crypto.subtle.digest('SHA-256', data as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** How much of a file the page sends the core at once (F2 W2.7). */
export const PIECE_BYTES = 4 * 1024 * 1024;

/**
 * Sends bytes the page has (a photo just taken, a synthetic file) to the core,
 * a piece at a time: the page reads and sends one piece, never the whole file,
 * and the core hashes and stores it (F2 W2.7). Small files go in one message.
 */
export async function sendBytes(blob: Blob): Promise<{ hash: string; size: number }> {
  if (blob.size <= PIECE_BYTES) return engine().putBlob(new Uint8Array(await blob.arrayBuffer()));
  const token = crypto.randomUUID();
  try {
    for (let offset = 0; offset < blob.size; offset += PIECE_BYTES) {
      await engine().blobPiece(token, offset, new Uint8Array(await blob.slice(offset, offset + PIECE_BYTES).arrayBuffer()));
    }
    return await engine().blobFinish(token);
  } catch (error) {
    await engine()
      .blobAbort(token)
      .catch(() => undefined);
    throw error;
  }
}

/** Records a file the core already stored (`blobs` row only: rows never carry bytes). */
async function recordBlob(db: GusDatabase, stored: { hash: string; size: number }, type: string): Promise<void> {
  await db.transaction(async (db) => {
    if (!(await db.blobs.get(stored.hash))) await db.blobs.add({ hash: stored.hash, size: stored.size, type, createdAt: new Date().toISOString() });
  });
}

/** Stores the bytes once. Returns their hash, size and type. */
export async function putBlob(db: GusDatabase, blob: Blob): Promise<{ hash: string; size: number; type: string }> {
  const stored = await sendBytes(blob);
  await recordBlob(db, stored, blob.type);
  return { hash: stored.hash, size: stored.size, type: blob.type };
}

/** A file's type from its name, for files the core reads from disk. */
export function typeFromName(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  const types: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', gif: 'image/gif', pdf: 'application/pdf', m4a: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', mp4: 'video/mp4', mov: 'video/quicktime', txt: 'text/plain' };
  return types[ext] ?? 'application/octet-stream';
}

/**
 * Adds a file the chef chose on disk: the core reads it itself, streamed and
 * hashed as it's copied into the store (F2 W2.7); no bytes come into the page.
 * `path` must come from the native dialog (purpose `addFile`).
 */
export async function addChosenFile(
  db: GusDatabase,
  path: string,
  options: { restriction?: Restriction; origin?: Extract<MediaOrigin, 'file' | 'import'> } = {},
): Promise<string> {
  const stored = await engine().addFile(path);
  return recordStoredFile(db, stored, { type: typeFromName(path), filename: path.split(/[\\/]/).pop() || null, origin: options.origin ?? 'file', restriction: options.restriction });
}

/**
 * The media record for a file the core has already stored (`addFile`): the
 * blob's row and the record, together. When it was taken isn't known: a
 * file's dates say when it was copied or changed, not when it was captured.
 */
export async function recordStoredFile(
  db: GusDatabase,
  stored: { hash: string; size: number },
  options: { type: string; filename: string | null; origin: Extract<MediaOrigin, 'file' | 'import'>; restriction?: Restriction },
): Promise<string> {
  return db.transaction(async (db) => {
    await recordBlob(db, stored, options.type);
    return createRecord<MediaRecord>(db, 'mediaRecords', {
      blobHash: stored.hash,
      type: options.type,
      size: stored.size,
      restriction: options.restriction ?? 'unknown',
      inherentlyWorkplace: false,
      original: true,
      origin: options.origin,
      filename: options.filename,
      capturedAt: null,
      derivatives: [],
    });
  });
}

/**
 * One file's bytes, for showing or sharing that one photo or recording. The
 * only way media bytes reach the page: rows of `blobs` hold what's known about
 * a file, never the file (F1 correction, media memory).
 */
export async function getBlob(db: GusDatabase, hash: string): Promise<Blob | undefined> {
  const row = await db.blobs.get(hash);
  if (!row) return undefined;
  const bytes = await engine().getBlob(hash);
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: row.type });
}

/** How many files one call to the core checks: small, so other windows' work isn't held up for long. */
const CHECK_BATCH = 64;

/**
 * Each file's presence and size, read from the file system (no bytes), and
 * with `deep` whether its bytes still match their hash: hashed by the core,
 * streamed one file at a time, so memory stays flat whatever the file sizes.
 */
export async function checkBlobFiles(hashes: readonly string[], options: { deep?: boolean } = {}): Promise<Map<string, BlobCheck>> {
  const out = new Map<string, BlobCheck>();
  for (let i = 0; i < hashes.length; i += CHECK_BATCH) {
    for (const check of await engine().checkBlobs(hashes.slice(i, i + CHECK_BATCH), options.deep ?? false)) out.set(check.hash, check);
  }
  return out;
}

export async function hasBlob(db: GusDatabase, hash: string): Promise<boolean> {
  return (await db.blobs.get(hash)) !== undefined;
}

/**
 * Adds a photo, recording or file: the bytes (once) and a record of its own.
 * New media is `unknown` unless the caller knows better; label and sheet
 * photos are always workplace.
 */
export async function addMedia(
  db: GusDatabase,
  blob: Blob,
  options: { restriction?: Restriction; inherentlyWorkplace?: boolean; origin?: MediaOrigin; filename?: string | null; capturedAt?: string | null } = {},
): Promise<string> {
  const stored = await putBlob(db, blob);
  const inherentlyWorkplace = options.inherentlyWorkplace ?? false;
  return createRecord<MediaRecord>(db, 'mediaRecords', {
    blobHash: stored.hash,
    type: stored.type,
    size: stored.size,
    restriction: inherentlyWorkplace ? 'workplace' : (options.restriction ?? 'unknown'),
    inherentlyWorkplace,
    original: true,
    origin: options.origin ?? 'unknown',
    filename: options.filename ?? null,
    capturedAt: options.capturedAt ?? null,
    derivatives: [],
  });
}

/**
 * Everything that can refer to a blob. Tombstoned records still count: a
 * deletion isn't final until every device has seen it. Later slices add
 * derivatives, revisions, drafts, captures, journal entries, legacy records,
 * documents and unacknowledged sync state here.
 */
export const BLOB_REFERENCES: { table: string; field: string; hashes: (db: GusDatabase) => Promise<string[]> }[] = [
  { table: 'mediaRecords', field: 'blobHash', hashes: async (db) => (await db.mediaRecords.toArray()).map((m) => m.blobHash) },
  { table: 'mediaRecords', field: 'derivatives', hashes: async (db) => (await db.mediaRecords.toArray()).flatMap((m) => (m.derivatives ?? []).map((d) => d.blobHash)) },
  // F9 checkpoint 3: a preserved version of a media record (another branch's) keeps its bytes.
  {
    table: 'branchRecords',
    field: 'version.blobHash',
    hashes: async (db) => (await db.branchRecords.toArray()).flatMap((b) => (typeof b.version.blobHash === 'string' ? [b.version.blobHash] : [])),
  },
  {
    table: 'runs',
    field: 'blobHashes',
    hashes: async (db) => (await db.runs.toArray()).filter((r) => !TERMINAL_RUN_STATES.includes(r.state)).flatMap((r) => r.blobHashes),
  },
];

/**
 * Rows that keep a media record inside them, for the storage core's backup and
 * package writer (JSON pointers to the hash): their bytes travel with them.
 */
export const MORE_MEDIA = [{ table: 'branchRecords', pointer: '/version/blobHash' }];

/** Blobs nothing refers to. */
export async function unreferencedBlobs(db: GusDatabase): Promise<string[]> {
  const referenced = new Set((await Promise.all(BLOB_REFERENCES.map((source) => source.hashes(db)))).flat());
  return (await db.blobs.toCollection().primaryKeys()).filter((hash) => !referenced.has(hash));
}

/**
 * Removes blobs nothing refers to, in one transaction over every table that
 * can refer to one, so nothing can start referring to a blob while it's
 * being removed. Refuses while an import or restore run is unfinished.
 */
export async function collectUnreferencedBlobs(db: GusDatabase): Promise<string[]> {
  return db.transaction(async (db) => {
    const unfinished = (await db.runs.toArray()).filter((r) => !TERMINAL_RUN_STATES.includes(r.state));
    if (unfinished.length) throw new MediaError('An import or restore is unfinished; media is kept until it ends.');
    const removable = await unreferencedBlobs(db);
    await db.blobs.bulkDelete(removable);
    return removable;
  });
}

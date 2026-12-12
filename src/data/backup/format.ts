/**
 * Gus backup format, version 1 (GUS_ARCHITECTURE §8.5, D118). Specified in
 * docs/gus/GUS_BACKUP_FORMAT.md; this file is its code form.
 *
 *   manifest.json   versions, kind, counts, data hash, media list (first in the zip)
 *   data.json       canonical records only; derived indexes are rebuilt on restore
 *   media/<hash>    each blob once, named by its SHA-256
 *
 * Three versions are kept apart: the app's, the database schema's and this format's.
 */

import type { NotebookMeta, RecordTableName } from '../schema';

export const BACKUP_FORMAT = 'gus-backup';
export const BACKUP_FORMAT_VERSION = 1;
export const MANIFEST_FILE = 'manifest.json';
export const DATA_FILE = 'data.json';
export const MEDIA_FOLDER = 'media/';

export type BackupKind = 'complete' | 'smaller';

export interface BackupManifest {
  format: typeof BACKUP_FORMAT;
  backupFormatVersion: number;
  appVersion: string;
  schemaVersion: number;
  kind: BackupKind;
  createdAt: string;
  notebookId: string;
  epoch: string;
  /** Rows per table in data.json. */
  counts: Record<string, number>;
  data: { file: typeof DATA_FILE; sha256: string; size: number };
  /** Every blob in media/, by hash. */
  media: { hash: string; size: number; type: string }[];
  /** Smaller backups only: documents left out on purpose, and why. Empty in a complete backup. */
  omitted: { hash: string; reason: string }[];
}

/** The canonical records: every record table by name (schema.ts → RECORD_TABLES). Derived tables are left out. */
export interface BackupData {
  notebook: NotebookMeta;
  tables: Partial<Record<RecordTableName, unknown[]>>;
}

export type BackupProblem =
  | 'not-a-backup'
  | 'missing-manifest'
  | 'unknown-format'
  | 'unsupported-format-version'
  | 'newer-schema'
  | 'missing-data'
  | 'data-hash-mismatch'
  | 'malformed-data'
  | 'count-mismatch'
  | 'media-missing'
  | 'media-hash-mismatch'
  | 'unexpected-file'
  | 'target-not-empty'
  | 'integrity'
  | 'too-large';

export class BackupError extends Error {
  constructor(
    readonly problem: BackupProblem,
    message: string,
  ) {
    super(message);
  }
}

export function mediaPath(hash: string): string {
  return `${MEDIA_FOLDER}${hash}`;
}

/** "gus-backup-2026-12-01.zip", by the local date. */
export function backupFileName(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `gus-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.zip`;
}

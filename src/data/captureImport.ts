/**
 * Importing a folder as captures (F3.5; A-11). Every file becomes one capture
 * with its original kept as it was: plain text is also shown as the capture's
 * words, photos are shown, and anything else is kept unread. Provenance is the
 * file's path inside the folder chosen and when the file last changed; when it
 * was captured isn't known, so it stays unknown (never the import date).
 *
 * Each file is imported whole or not at all: the original's bytes go to the
 * store first, then its media record and capture are written in one
 * transaction. An interruption leaves every finished file complete and
 * identified by its run, and at most some unreferenced bytes, which garbage
 * collection removes. Carrying on skips what this run already imported.
 * Nothing here chooses or lists files: the page does that, through the app.
 */

import { createCapture } from './captures';
import { recordStoredFile, typeFromName } from './mediaStore';
import type { GusDatabase } from './schema';
import { engine } from './store/engine';

/** One file found in the folder chosen. */
export interface FolderFile {
  /** Its full path, as the native listing gave it. */
  path: string;
  /** Its path inside the folder chosen, with `/` between folders. */
  relative: string;
  size: number;
  /** When the file last changed (milliseconds since 1970), or null. */
  modifiedMs: number | null;
}

/** What the chef is importing; kept on this device until it finishes, so it can be carried on. */
export interface ImportRun {
  id: string;
  /** The folder's name, the start of every capture's source path. */
  folder: string;
  startedAt: string;
  total: number;
}

export type ImportedKind = 'text' | 'image' | 'other';

/** The most of a text file shown as a capture's words; the whole file is always kept. */
export const TEXT_LIMIT = 200_000;

const TEXT_EXTENSIONS = new Set(['txt', 'md', 'markdown', 'text']);

export function kindOf(name: string): ImportedKind {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (TEXT_EXTENSIONS.has(ext)) return 'text';
  return typeFromName(name).startsWith('image/') ? 'image' : 'other';
}

/** The source path recorded on a capture: the folder's name, then the file's path inside it. */
export function sourcePathOf(run: ImportRun, file: FolderFile): string {
  return `${run.folder}/${file.relative}`;
}

/** A file's name without its extension: the capture's title. */
export function titleOf(relative: string): string {
  const name = relative.split('/').pop() ?? relative;
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/** The source paths this run has already imported (by the run's index), to carry on after an interruption. */
export async function importedIn(db: GusDatabase, runId: string): Promise<Set<string>> {
  const rows = await db.captures.where('importRunId').equals(runId).toArray();
  return new Set(rows.filter((c) => !c.deletedAt && c.sourcePath).map((c) => c.sourcePath!));
}

/**
 * Imports one file as a capture. Text is decoded as UTF-8 (anything that
 * isn't becomes the replacement character, never an error); a text file that
 * isn't valid text is still kept as its original.
 */
export async function importFile(db: GusDatabase, run: ImportRun, file: FolderFile): Promise<{ captureId: string; kind: ImportedKind }> {
  const kind = kindOf(file.relative);
  const stored = await engine().addFile(file.path);
  let body = '';
  if (kind === 'text') {
    const bytes = await engine().getBlob(stored.hash);
    const text = new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '');
    body = text.length > TEXT_LIMIT ? text.slice(0, TEXT_LIMIT) : text;
  }
  const name = file.relative.split('/').pop() ?? file.relative;
  const type = kind === 'text' ? 'text/plain' : typeFromName(name);
  const captureId = await db.transaction(async (db) => {
    const mediaId = await recordStoredFile(db, stored, { type, filename: name, origin: 'import' });
    return createCapture(db, {
      title: titleOf(file.relative),
      body,
      mediaRecordIds: [mediaId],
      capturedAt: null,
      imported: { runId: run.id, sourcePath: sourcePathOf(run, file), fileModifiedAt: file.modifiedMs === null ? null : new Date(file.modifiedMs).toISOString() },
    });
  });
  return { captureId, kind };
}

export interface ImportProgress {
  done: number;
  total: number;
  counts: Record<ImportedKind, number>;
  /** Already imported by this run before (carrying on). */
  alreadyDone: number;
  failed: { relative: string; reason: string }[];
}

/**
 * Imports the files in order, skipping those this run already imported.
 * `stop` is asked between files; a file being imported is always finished.
 * A file that can't be read is reported and the rest go on.
 */
export async function importFolder(
  db: GusDatabase,
  run: ImportRun,
  files: readonly FolderFile[],
  options: { onProgress?: (p: ImportProgress) => void; stop?: () => boolean } = {},
): Promise<ImportProgress & { stopped: boolean }> {
  const already = await importedIn(db, run.id);
  const progress: ImportProgress = { done: 0, total: files.length, counts: { text: 0, image: 0, other: 0 }, alreadyDone: 0, failed: [] };
  for (const file of files) {
    if (options.stop?.()) return { ...progress, stopped: true };
    if (already.has(sourcePathOf(run, file))) {
      progress.alreadyDone += 1;
    } else {
      try {
        const { kind } = await importFile(db, run, file);
        progress.counts[kind] += 1;
      } catch (e) {
        progress.failed.push({ relative: file.relative, reason: e instanceof Error ? e.message : String(e) });
      }
    }
    progress.done += 1;
    options.onProgress?.({ ...progress, counts: { ...progress.counts } });
  }
  return { ...progress, stopped: false };
}

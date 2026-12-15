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
 * collection removes. Carrying on skips what this run already imported, as
 * long as the file is as it was then (same size, same last-changed time). A
 * file changed since is imported again as a new capture, and said so; the
 * earlier capture is never overwritten (D176). Which folder a run belongs to
 * is the app's business (device-local), never the notebook's.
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

/** What this run has already imported (by the run's index): each source path, with the file's last-changed time and size then. */
export async function importedIn(db: GusDatabase, runId: string): Promise<Map<string, { fileModifiedAt: string | null; size: number | null }[]>> {
  const rows = (await db.captures.where('importRunId').equals(runId).toArray()).filter((c) => !c.deletedAt && c.sourcePath);
  const media = new Map((await db.mediaRecords.bulkGet(rows.map((c) => c.mediaRecordIds[0] ?? ''))).filter(Boolean).map((m) => [m!.id, m!]));
  const out = new Map<string, { fileModifiedAt: string | null; size: number | null }[]>();
  for (const c of rows) {
    const seen = out.get(c.sourcePath!) ?? [];
    seen.push({ fileModifiedAt: c.fileModifiedAt ?? null, size: media.get(c.mediaRecordIds[0] ?? '')?.size ?? null });
    out.set(c.sourcePath!, seen);
  }
  return out;
}

const modifiedIso = (file: FolderFile) => (file.modifiedMs === null ? null : new Date(file.modifiedMs).toISOString());

export interface ImportPlan {
  /** Imported by this run already, and unchanged since. */
  already: FolderFile[];
  /** Imported by this run, but changed since: imported again as new captures. */
  changed: FolderFile[];
  /** Not imported by this run yet. */
  fresh: FolderFile[];
}

/**
 * Sorts the files against what the run already has. A file counts as
 * imported only if its size and last-changed time are those it had then; a
 * change that keeps both isn't seen (nothing reads the files to compare).
 */
export async function planImport(db: GusDatabase, run: ImportRun, files: readonly FolderFile[]): Promise<ImportPlan> {
  const done = await importedIn(db, run.id);
  const plan: ImportPlan = { already: [], changed: [], fresh: [] };
  for (const file of files) {
    const seen = done.get(sourcePathOf(run, file));
    if (!seen) plan.fresh.push(file);
    else if (seen.some((s) => s.fileModifiedAt === modifiedIso(file) && s.size === file.size)) plan.already.push(file);
    else plan.changed.push(file);
  }
  return plan;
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
      imported: { runId: run.id, sourcePath: sourcePathOf(run, file), fileModifiedAt: modifiedIso(file) },
    });
  });
  return { captureId, kind };
}

export interface ImportProgress {
  done: number;
  total: number;
  counts: Record<ImportedKind, number>;
  /** Already imported by this run before (carrying on), and unchanged. */
  alreadyDone: number;
  /** Changed since this run imported them: imported again as new captures. */
  changed: string[];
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
  const plan = await planImport(db, run, files);
  const already = new Set(plan.already);
  const changed = new Set(plan.changed);
  const progress: ImportProgress = { done: 0, total: files.length, counts: { text: 0, image: 0, other: 0 }, alreadyDone: 0, changed: [], failed: [] };
  for (const file of files) {
    if (options.stop?.()) return { ...progress, stopped: true };
    if (already.has(file)) {
      progress.alreadyDone += 1;
    } else {
      try {
        const { kind } = await importFile(db, run, file);
        progress.counts[kind] += 1;
        if (changed.has(file)) progress.changed.push(file.relative);
      } catch (e) {
        progress.failed.push({ relative: file.relative, reason: e instanceof Error ? e.message : String(e) });
      }
    }
    progress.done += 1;
    options.onProgress?.({ ...progress, counts: { ...progress.counts }, changed: [...progress.changed] });
  }
  return { ...progress, stopped: false };
}

/**
 * Folder imports that haven't finished on this device (F3.5; D176), so each
 * can be carried on. A run is tied to its folder by the folder's canonical
 * location, as the operating system names it: two folders with the same name
 * are never taken for each other. The location is kept here only, on this
 * device; the notebook's records carry just the folder's name and the paths
 * inside it. The files themselves are listed again when the chef chooses the
 * folder again (the app may only read a folder chosen in this session).
 */

import type { ImportRun } from '../../data/captureImport';
import { readStored, writeStored } from '../../platform/storage';

const KEY = 'capture.importRuns';

/** A run under way, with where its folder is. */
export interface UnfinishedRun extends ImportRun {
  /** The folder's canonical location (from the native listing). Device-local only. */
  location: string;
}

export function unfinishedRuns(): UnfinishedRun[] {
  return readStored<UnfinishedRun[]>(KEY, []).filter((r) => typeof r.location === 'string' && r.location.length > 0);
}

/** The unfinished run for exactly this folder, if there is one. */
export function runFor(location: string): UnfinishedRun | null {
  return unfinishedRuns().find((r) => r.location === location) ?? null;
}

export function rememberRun(run: UnfinishedRun): void {
  writeStored(KEY, [...unfinishedRuns().filter((r) => r.id !== run.id), run]);
}

export function finishRun(id: string): void {
  writeStored(KEY, unfinishedRuns().filter((r) => r.id !== id));
}

/** The last part of a folder's path: its name, as provenance. */
export function folderName(path: string): string {
  return path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || path;
}

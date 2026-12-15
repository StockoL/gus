/**
 * The folder import under way on this device (F3.5), so an interrupted one
 * can be carried on: which run it is and what it was importing. The files
 * themselves are listed again when the chef chooses the folder again (the
 * app may only read a folder the chef has chosen in this session).
 */

import type { ImportRun } from '../../data/captureImport';
import { readStored, writeStored } from '../../platform/storage';

const KEY = 'capture.importRun';

export function unfinishedRun(): ImportRun | null {
  return readStored<ImportRun | null>(KEY, null);
}

export function rememberRun(run: ImportRun): void {
  writeStored(KEY, run);
}

export function finishRun(): void {
  writeStored(KEY, null);
}

/** The last part of a folder's path: its name, as provenance. */
export function folderName(path: string): string {
  return path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || path;
}

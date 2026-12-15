/**
 * Files the chef keeps. Backups go through the app: it shows the native save
 * or open dialog and answers the chosen path, and the storage core may then
 * use that one path, once (src-tauri/src/files.rs). The page never makes up
 * a path itself. A saved backup isn't proof it can be restored (§8.6):
 * checking re-reads it.
 */

import { invoke } from '@tauri-apps/api/core';

export type FilePurpose = 'saveBackup' | 'openBackup' | 'addFile' | 'importFolder' | 'saveTransfer' | 'openTransfer';

/** Shows the native dialog; the chosen path, or null if the chef cancelled. */
export async function chooseFile(purpose: FilePurpose, suggestedName?: string): Promise<string | null> {
  return invoke<string | null>('choose_file', { purpose, suggestedName: suggestedName ?? null });
}

/** The file name at the end of a path, for messages. */
export function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

/** Hands a Blob to the browser as a download. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser time to start reading it before the URL is released.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** One file in a folder chosen to import from (F3.5). */
export interface ListedFile {
  path: string;
  relative: string;
  size: number;
  modifiedMs: number | null;
}

/**
 * The files in a folder the chef chose with purpose `importFolder`, in name
 * order; hidden and system files and links left out. Names and sizes only.
 * `folder` is its canonical location, which identifies it (two folders can
 * share a name); it stays on this device.
 */
export async function listFolder(path: string): Promise<{ folder: string; entries: ListedFile[]; skipped: number; truncated: boolean }> {
  return invoke('list_folder', { path });
}

/**
 * The working notebook, opened once for the app. Tests open their own databases.
 *
 * F1 (D157, D160): each installation has one notebook, `gus`, in its own data
 * folder; development and test installations have their own identifiers and
 * folders, so they can never open the production notebook (F1_PLAN §5.6).
 */

import { refuseUnverifiedImport, settleImportRuns } from './recovery/unfinishedImport';
import { resumeJobs } from '../data/jobs';
import { settleBackupStaging } from './backup/backup';
import { settleTransfers } from './transfer/handover';
import { ensureNotebook } from '../data/records';
import { GusDatabase, SCHEMA_VERSION } from '../data/schema';
import { StoreError } from '../data/store/engine';

/** The storage core's name for the working notebook (src-tauri/store: NOTEBOOK). */
export const NOTEBOOK_NAME = 'gus';

export const notebook = new GusDatabase(NOTEBOOK_NAME);

/** The unverified import run the chef chose to keep, if they have (H; recovery/unfinishedImport.ts). */
let keepImportRun: string | null = null;
// Before anything is written, the upgrade included: a notebook an interrupted import left unverified is refused.
notebook.beforeWrites = refuseUnverifiedImport(NOTEBOOK_NAME, () => keepImportRun);

/** The notebook was last written by a newer Gus: this build won't use it, so it can't misread it (D136). */
export class NewerNotebookError extends Error {
  constructor(detail: string) {
    super(detail || `This notebook was written by a newer version of Gus; this version understands storage up to ${SCHEMA_VERSION}.`);
    this.name = 'NewerNotebookError';
  }
}

/** Opens a database, turning the storage core's refusal of a newer notebook into `NewerNotebookError`. */
export async function openChecked(db: GusDatabase): Promise<void> {
  try {
    await db.open();
  } catch (e) {
    if (e instanceof StoreError && e.code === 'newer') throw new NewerNotebookError(e.message);
    throw e;
  }
}

/**
 * Opens the notebook and makes sure it has its identity. Call once at start-up.
 * A newer notebook is refused by the storage core before anything is read; an
 * older one is upgraded after a checked copy is made (F1-21). A notebook an
 * earlier build's import switched in and never verified is refused
 * (`UnfinishedImportError`) unless the chef has chosen to keep it (`keepImportRun`).
 */
export async function startNotebook(options: { keepImportRun?: string } = {}): Promise<void> {
  keepImportRun = options.keepImportRun ?? null;
  await openChecked(notebook);
  // Import runs an earlier build left unfinished are ended before anything else writes.
  await settleImportRuns(notebook, keepImportRun);
  await ensureNotebook(notebook);
  // A receipt interrupted before its switch leaves only staging, removed here; captures made while
  // this device was read-only join the notebook once it holds authority again (F9; D178 U-3).
  await settleTransfers(notebook);
  // Likewise for a restore or a backup check interrupted before its switch (F10 stage A).
  await settleBackupStaging();
  // Background jobs left running when the app last stopped carry on (F1-19).
  await resumeJobs(notebook);
}

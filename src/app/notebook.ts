/**
 * The working notebook, opened once for the app. Tests open their own databases.
 *
 * F1 (D157, D160): each installation has one notebook, `gus`, in its own data
 * folder; development and test installations have their own identifiers and
 * folders, so they can never open the production notebook (F1_PLAN §5.6).
 */

import { resumeJobs } from '../data/jobs';
import { recoverImportRuns } from './migration/importMepBackup';
import { ensureNotebook } from '../data/records';
import { GusDatabase, SCHEMA_VERSION } from '../data/schema';
import { StoreError } from '../data/store/engine';

/** The storage core's name for the working notebook (src-tauri/store: NOTEBOOK). */
export const NOTEBOOK_NAME = 'gus';

export const notebook = new GusDatabase(NOTEBOOK_NAME);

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
 * older one is upgraded after a checked copy is made (F1-21).
 */
export async function startNotebook(): Promise<void> {
  await openChecked(notebook);
  // An import interrupted last time is finished or undone before anything else
  // writes (GUS_MIGRATION §8.4; F2 W4 review B1): the core refuses other writes until then.
  await recoverImportRuns(notebook);
  await ensureNotebook(notebook);
  // Background jobs left running when the app last stopped carry on (F1-19).
  await resumeJobs(notebook);
}

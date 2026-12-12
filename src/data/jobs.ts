/**
 * Background jobs (F1_PLAN §5.7). This side decides that a job should run;
 * the storage core carries it out and keeps its progress in the notebook, so
 * a job survives the app closing, being killed or the computer restarting,
 * and resumes on the next start (store/src/jobs.rs). Jobs make no culinary
 * judgement.
 */

import type { GusDatabase } from './schema';
import { engine, type Job } from './store/engine';

export type { Job };

/** Checks every stored file (photos, documents) still matches its fingerprint. */
export async function checkStoredFiles(db: GusDatabase): Promise<Job> {
  await db.open();
  return engine().startJob(db.name, 'verifyMedia');
}

/** Resumes jobs left running when the app last stopped; answers them (call once the notebook is open). */
export async function resumeJobs(db: GusDatabase): Promise<Job[]> {
  await db.open();
  return engine().resumeJobs(db.name);
}

export function readJob(db: GusDatabase, id: string): Promise<Job | null> {
  return engine().job(db.name, id);
}

export function cancelJob(db: GusDatabase, id: string): Promise<void> {
  return engine().cancelJob(db.name, id);
}

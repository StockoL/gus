import { afterEach, describe, expect, it } from 'vitest';
import { addMedia } from './mediaStore';
import { checkStoredFiles, readJob, resumeJobs } from './jobs';
import type { GusDatabase } from './schema';
import { freshDatabase, syntheticImage } from './testing';

let db: GusDatabase;
afterEach(async () => db?.delete());

async function settle(id: string) {
  for (let i = 0; i < 200; i++) {
    const job = await readJob(db, id);
    if (job && job.state !== 'running') return job;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('the job never finished');
}

describe('the stored-file check, as a background job (F1-10)', () => {
  it('checks every file and finds none damaged in a sound notebook', async () => {
    db = await freshDatabase();
    for (let i = 1; i <= 5; i++) await addMedia(db, syntheticImage(i, 2048));
    const job = await checkStoredFiles(db);
    expect(job).toMatchObject({ kind: 'verifyMedia', total: 5 });
    expect(await settle(job.id)).toMatchObject({ state: 'finished', done: 5, result: { damaged: [], missing: [] } });
  });

  it('asking again while one runs answers the same job; nothing is left to resume once it has finished', async () => {
    db = await freshDatabase();
    for (let i = 1; i <= 3; i++) await addMedia(db, syntheticImage(i, 2048));
    const a = await checkStoredFiles(db);
    const b = await checkStoredFiles(db);
    if ((await readJob(db, a.id))?.state === 'running') expect(b.id).toBe(a.id);
    await settle(a.id);
    await settle(b.id);
    expect(await resumeJobs(db)).toEqual([]);
  });
});

/**
 * Test-build tools for device checks (DEVICE_CHECKS.md; not reachable in
 * production builds). Synthetic media only: random bytes with their own type,
 * so they're never mistaken for anything real and can be removed completely.
 */

import { addMedia } from './mediaStore';
import type { GusDatabase } from './schema';

/** The type every synthetic file carries. */
export const SYNTHETIC_TYPE = 'application/x-gus-synthetic';

/** Adds `count` synthetic files of `sizeMb` MB each. Reports progress after each one. */
export async function addSyntheticMedia(db: GusDatabase, count: number, sizeMb: number, onProgress?: (done: number) => void): Promise<void> {
  for (let i = 0; i < count; i++) {
    const bytes = new Uint8Array(Math.round(sizeMb * 1_000_000));
    for (let offset = 0; offset < bytes.length; offset += 65536) crypto.getRandomValues(bytes.subarray(offset, Math.min(offset + 65536, bytes.length)));
    await addMedia(db, new Blob([bytes], { type: SYNTHETIC_TYPE }), { restriction: 'personal' });
    onProgress?.(i + 1);
  }
}

/**
 * Removes every synthetic file and its bytes outright (not by tombstone):
 * they're test data, and the point is to give the space back.
 */
export async function removeSyntheticMedia(db: GusDatabase): Promise<number> {
  return db.transaction(async (db) => {
    const synthetic = await db.mediaRecords.filter((m) => m.type === SYNTHETIC_TYPE).toArray();
    await db.mediaRecords.bulkDelete(synthetic.map((m) => m.id));
    const hashes = [...new Set(synthetic.map((m) => m.blobHash))];
    const stillUsed = new Set((await db.mediaRecords.toArray()).map((m) => m.blobHash));
    await db.blobs.bulkDelete(hashes.filter((h) => !stillUsed.has(h)));
    return synthetic.length;
  });
}

export async function syntheticMediaSummary(db: GusDatabase): Promise<{ count: number; bytes: number }> {
  const synthetic = await db.mediaRecords.filter((m) => m.type === SYNTHETIC_TYPE).toArray();
  return { count: synthetic.length, bytes: synthetic.reduce((sum, m) => sum + m.size, 0) };
}

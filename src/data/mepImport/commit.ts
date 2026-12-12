/**
 * What the import asks of the working notebook before replacing it. The
 * replacing itself is the storage core's recorded switch (F2 W2;
 * importMepBackup.ts): no notebook passes through the page.
 */

import { RECORD_TABLES, type GusDatabase } from '../schema';

/** True when the notebook holds any records at all. */
export async function hasRecords(db: GusDatabase): Promise<boolean> {
  for (const name of RECORD_TABLES) if ((await db.table(name).count()) > 0) return true;
  return (await db.blobs.count()) > 0;
}

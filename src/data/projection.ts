/**
 * Reading a table as field projections (W5 collection scalability, F2_PLAN
 * §0.5): only the fields asked for, cut down in the storage core (as the
 * integrity check reads, F2-6), a page at a time. For lists and pickers that
 * need names and links, never content. Outside transactions (a page is read
 * as it stands); read-only, so safe in live queries.
 */

import type { GusDatabase } from './schema';
import { engine } from './store/engine';

const PAGE = 1000;

/** A table's live rows, with `id` and the fields asked for. */
export async function project<T>(db: GusDatabase, table: string, fields: readonly string[]): Promise<(T & { id: string })[]> {
  const out: (T & { id: string })[] = [];
  let after: string | null = null;
  for (;;) {
    const { rows } = await engine().pageFields(db.name, table, ['id', 'deletedAt', ...fields], after, PAGE);
    for (const r of rows) if (!(r.json as { deletedAt?: string | null }).deletedAt) out.push(r.json as T & { id: string });
    if (rows.length < PAGE) return out;
    after = rows[rows.length - 1]!.key;
  }
}

/**
 * The search index (W6; GUS_ARCHITECTURE §8.4, §9): one entry per searchable
 * record in `searchEntries`, a derived table. The storage core keeps a
 * full-text index of the entries' `~` fields beside it.
 *
 * - **Never authoritative.** Every entry is made from records alone
 *   (domain/search/entries.ts) and can be made again from them at any time.
 *   It's never backed up or transferred (DERIVED_TABLES; F9 C5).
 * - **Current in every commit.** `GusDatabase.beforeCommit` calls
 *   `deriveSearch` with what the transaction wrote, and the entries it writes
 *   go in the same commit: creating, editing, renaming, adopting, archiving,
 *   restoring, deleting and Undo all go through transactions, in this window
 *   or another, so none can leave an entry behind that says otherwise.
 * - **Rebuilt** by `rebuildSearch` after a restore, by the schema 9 and 10 upgrades,
 *   and on demand; a test checks that a rebuild and the commit-by-commit
 *   entries agree.
 *
 * Only type imports from schema.ts: it calls this module.
 */

import { captureEntry, dishEntry, entryId, formulationEntry, ingredientEntry, menuEntry, preparationEntry, productEntry, supplierEntry, type SearchEntry, type SearchKind } from '../domain/search/entries';
import type { TableChanges } from './store/database';
import type { Capture, Dish, Formulation, FormulationRevision, GusDatabase, Ingredient, Menu, Preparation, Product, Supplier } from './schema';

/** The record tables search reads, by the kind of entry each makes. */
export const SEARCHED_TABLES: Readonly<Record<string, SearchKind>> = {
  preparations: 'preparation',
  formulations: 'formulation',
  ingredients: 'ingredient',
  products: 'product',
  suppliers: 'supplier',
  dishes: 'dish',
  menus: 'menu',
  captures: 'capture',
};

/** Tables whose changes can change an entry. Revisions: a formulation says what its adopted revision says. */
export const SEARCH_SOURCES = new Set([...Object.keys(SEARCHED_TABLES), 'formulationRevisions']);

const live = <T extends { deletedAt: string | null }>(row: T | undefined): row is T => Boolean(row && !row.deletedAt);

/** The wording of the types and tags these records use, read by key. */
async function listWords(db: GusDatabase, rows: readonly ({ typeId?: string | null; tagIds?: string[]; deletedAt: string | null } | undefined)[]): Promise<Map<string, string>> {
  const ids = new Set<string>();
  for (const r of rows) {
    if (!live(r)) continue;
    if (r.typeId) ids.add(r.typeId);
    for (const t of r.tagIds ?? []) ids.add(t);
  }
  const values = ids.size ? await db.listValues.bulkGet([...ids]) : [];
  return new Map(values.filter(live).map((v) => [v.id, v.value]));
}

/** The entries for these records (or their removal, when a record is gone or deleted), written in `db`'s transaction. */
async function deriveFor(db: GusDatabase, kind: SearchKind, ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const made: SearchEntry[] = [];
  const gone: string[] = [];
  const each = <T extends { id: string; deletedAt: string | null }>(rows: readonly (T | undefined)[], make: (row: T) => SearchEntry) =>
    rows.forEach((row, i) => (live(row) ? made.push(make(row)) : gone.push(entryId(kind, ids[i]!))));

  switch (kind) {
    case 'preparation': {
      const rows = await db.preparations.bulkGet(ids);
      const words = await listWords(db, rows);
      each(rows, (p: Preparation) => preparationEntry(p, words));
      break;
    }
    case 'formulation': {
      const rows = await db.formulations.bulkGet(ids);
      const ok = rows.filter(live);
      const [revisions, preparations] = await Promise.all([
        db.formulationRevisions.bulkGet(ok.map((f) => f.adoptedRevisionId).filter((r): r is string => Boolean(r))),
        db.preparations.bulkGet([...new Set(ok.map((f) => f.preparationId))]),
      ]);
      const revision = new Map(revisions.filter(live).map((r) => [r.id, r as FormulationRevision]));
      const archived = new Map(preparations.filter((p): p is Preparation => Boolean(p)).map((p) => [p.id, Boolean(p.archivedAt || p.deletedAt)]));
      each(rows, (f: Formulation) => formulationEntry(f, f.adoptedRevisionId ? (revision.get(f.adoptedRevisionId) ?? null) : null, archived.get(f.preparationId) ?? false));
      break;
    }
    case 'ingredient':
      each(await db.ingredients.bulkGet(ids), (i: Ingredient) => ingredientEntry(i));
      break;
    case 'product': {
      const rows = await db.products.bulkGet(ids);
      const ingredients = await db.ingredients.bulkGet([...new Set(rows.filter(live).map((p) => p.ingredientId))]);
      const archived = new Map(ingredients.filter((i): i is Ingredient => Boolean(i)).map((i) => [i.id, Boolean(i.archivedAt || i.deletedAt)]));
      each(rows, (p: Product) => productEntry(p, archived.get(p.ingredientId) ?? false));
      break;
    }
    case 'supplier':
      each(await db.suppliers.bulkGet(ids), (s: Supplier) => supplierEntry(s));
      break;
    case 'dish': {
      const rows = await db.dishes.bulkGet(ids);
      const words = await listWords(db, rows);
      each(rows, (d: Dish) => dishEntry(d, words));
      break;
    }
    case 'menu':
      each(await db.menus.bulkGet(ids), (m: Menu) => menuEntry(m));
      break;
    case 'capture':
      each(await db.captures.bulkGet(ids), (c: Capture) => captureEntry(c));
      break;
  }
  if (made.length) await db.searchEntries.bulkPut(made);
  if (gone.length) await db.searchEntries.bulkDelete(gone);
  return made.length;
}

/**
 * Brings the entries in step with what a transaction wrote, inside it
 * (GusDatabase.beforeCommit). Reads by key, plus two bounded queries when a
 * preparation's or ingredient's archiving changes (its formulations or
 * products are shown archived with it).
 */
export async function deriveSearch(db: GusDatabase, changes: readonly TableChanges[]): Promise<void> {
  const wanted = new Map<SearchKind, Set<string>>();
  const want = (kind: SearchKind, id: string) => {
    let s = wanted.get(kind);
    if (!s) wanted.set(kind, (s = new Set()));
    s.add(id);
  };
  for (const c of changes) {
    if (c.table === 'formulationRevisions') {
      for (const r of await db.formulationRevisions.bulkGet(c.keys)) if (r) want('formulation', r.formulationId);
      continue;
    }
    const kind = SEARCHED_TABLES[c.table];
    if (!kind) continue;
    // A cleared table (tests, rebuilds): its entries go, and what was put after makes them again.
    if (c.cleared) await db.searchEntries.where('kind').equals(kind).delete();
    for (const key of c.keys) want(kind, key);
  }
  // Archiving a preparation or an ingredient shows its formulations or products as archived too.
  const cascade = async (kind: 'preparation' | 'ingredient', table: 'preparations' | 'ingredients', child: SearchKind, children: (id: string) => Promise<string[]>) => {
    const ids = [...(wanted.get(kind) ?? [])];
    if (!ids.length) return;
    const [rows, entries] = await Promise.all([db.table<Preparation | Ingredient>(table).bulkGet(ids), db.searchEntries.bulkGet(ids.map((id) => entryId(kind, id)))]);
    for (const [i, id] of ids.entries()) {
      const row = rows[i];
      const now = Boolean(row && (row.archivedAt || row.deletedAt));
      if (entries[i] && entries[i]!.archived !== now) for (const c of await children(id)) want(child, c);
    }
  };
  await cascade('preparation', 'preparations', 'formulation', (id) => db.formulations.where('preparationId').equals(id).primaryKeys());
  await cascade('ingredient', 'ingredients', 'product', (id) => db.products.where('ingredientId').equals(id).primaryKeys());
  for (const [kind, ids] of wanted) await deriveFor(db, kind, [...ids]);
}

/**
 * Writes every entry from the records, in `db`'s transaction (a rebuild, the
 * schema 9 upgrade): reads every searchable table, which is a rebuild's
 * purpose. Returns how many entries there are.
 */
export async function deriveAllSearch(db: GusDatabase): Promise<number> {
  let n = 0;
  for (const [table, kind] of Object.entries(SEARCHED_TABLES)) {
    const keys = await db.table(table).toCollection().primaryKeys();
    for (let i = 0; i < keys.length; i += 1000) n += await deriveFor(db, kind, keys.slice(i, i + 1000));
  }
  return n;
}

/**
 * The same rebuild for a database nothing else reads or writes (a restore's staging
 * database, before it's switched in), bounded (F2 closure): each searchable table read
 * a batch at a time and its entries written a batch at a time, never one transaction
 * holding every entry. Partly built only while nothing can see it.
 */
export async function rebuildSearchInBatches(db: GusDatabase): Promise<number> {
  await db.searchEntries.clear();
  let n = 0;
  for (const [table, kind] of Object.entries(SEARCHED_TABLES)) {
    for await (const rows of db.table<{ id: string }>(table).batches(1000)) n += await deriveFor(db, kind, rows.map((r) => r.id));
  }
  return n;
}

/** Makes every entry again from the records, in one transaction: never a partly built index. Returns how many. */
export async function rebuildSearch(db: GusDatabase): Promise<number> {
  return db.transaction(async (db) => {
    await db.searchEntries.clear();
    return deriveAllSearch(db);
  });
}

/**
 * Destructive deletion (W5.8; F2-Q6). Offered only when no relationship of any
 * kind remains: no active, archived or historical reference (adopted
 * revisions, earlier revisions, drafts and their kept alternatives, dish
 * lines, menus), no revision or non-blank draft, no provenance that names it,
 * no derivation from it, no photo. Anything else is archived instead.
 *
 * Deletion is a tombstone (F9 C3): the record stays, marked deleted by this
 * change, and travels like any other change. Members deleted with it (a blank
 * draft, a preparation's own blank formulations) are tombstoned in the same
 * transaction. `undoDelete` revives exactly what was deleted.
 *
 * The check is re-run inside the deleting transaction, so a reference made in
 * another window in the meantime refuses the deletion.
 *
 * Reading: the derived "used in" indexes answer most of it by key. Earlier
 * revisions and drafts are not indexed, so they are scanned a page at a time,
 * reading only the fields needed (`pageFields`); in a transaction the scanned
 * tables are watched, so a concurrent change re-runs the check. Deletion is
 * rare and deliberate, so this broad read is the justified one.
 *
 * Tap count (from the record's page): 3 (Delete…, Delete, and Undo if wanted).
 */

import type { FormulationContent } from '../domain/culinary/types';
import { contentReferences } from './culinary';
import { updateIndexesForDish } from './indexes';
import { tombstone, updateRecord } from './records';
import { engine } from './store/engine';
import type { FormulationDraft, GusDatabase, RecordTableName } from './schema';

export type DeletableKind = 'preparations' | 'formulations' | 'ingredients' | 'products' | 'suppliers' | 'dishes' | 'menus';

export class DeletionError extends Error {}

/** What was tombstoned, for undo. */
export interface Deleted {
  rows: { table: RecordTableName; id: string }[];
}

const PAGE = 500;

/** Every row's chosen fields, a page at a time, live rows only. Watched in a transaction. */
async function scan<T>(db: GusDatabase, table: string, fields: readonly string[], fn: (row: T) => boolean | void): Promise<void> {
  await db.table(table).watch();
  let after: string | null = null;
  for (;;) {
    const { rows } = await engine().pageFields(db.name, table, [...fields, 'deletedAt'], after, PAGE);
    for (const r of rows) {
      const row = r.json as T & { deletedAt?: string | null };
      if (!row.deletedAt && fn(row) === true) return;
    }
    if (rows.length < PAGE) return;
    after = rows[rows.length - 1]!.key;
  }
}

const MATCHES = 1000;

/**
 * Live rows that name `id`, found in the storage core by the quoted id in
 * their stored text (W5 collection scalability: a check no longer sends every
 * revision and draft across), each confirmed by `confirm`; watched in a
 * transaction. Should the core return as many as it will in one read, the
 * table is read field by field instead, so nothing is missed. Returns how many
 * confirmed (stopping at the first when `first`).
 */
async function naming<T>(db: GusDatabase, table: string, id: string, fields: readonly string[], confirm: (row: T) => boolean, first = true): Promise<number> {
  await db.table(table).watch();
  // Every confirm compares a plain string field with the id, so a row that names the id holds the
  // quoted id somewhere in its text, however deeply nested. The core stores every row as its own
  // serialisation, which escapes strings exactly as JSON.stringify does, so the needle matches
  // whatever the id contains (deletion.test.ts checks quotes, backslashes and control characters).
  const { rows } = await engine().rowsContaining(db.name, table, JSON.stringify(id), MATCHES);
  if (rows.length < MATCHES) {
    let n = 0;
    for (const r of rows) {
      const row = r.json as T & { deletedAt?: string | null };
      if (!row.deletedAt && confirm(row) && (++n, first)) return n;
    }
    return n;
  }
  let n = 0;
  await scan<T>(db, table, fields, (row) => (confirm(row) && (++n, first)) || undefined);
  return n;
}

type Wanted = { ingredientId?: string; productId?: string; preparationId?: string; formulationIds?: ReadonlySet<string> };

function names(content: FormulationContent, wanted: Wanted): boolean {
  const refs = contentReferences(content);
  return (
    (wanted.ingredientId !== undefined && refs.ingredientIds.includes(wanted.ingredientId)) ||
    (wanted.productId !== undefined && refs.productIds.includes(wanted.productId)) ||
    (wanted.preparationId !== undefined && refs.preparationIds.includes(wanted.preparationId)) ||
    (wanted.formulationIds !== undefined && refs.formulationIds.some((id) => wanted.formulationIds!.has(id)))
  );
}

/** Does any revision, draft or kept alternative name it? Looked for by each id it could be named by. */
async function namedInContent(db: GusDatabase, wanted: Wanted): Promise<boolean> {
  const ids = [wanted.ingredientId, wanted.productId, wanted.preparationId, ...(wanted.formulationIds ?? [])].filter((x): x is string => Boolean(x));
  for (const id of ids) {
    if (await naming<{ content: FormulationContent }>(db, 'formulationRevisions', id, ['content'], (r) => names(r.content, wanted))) return true;
    if (await naming<Pick<FormulationDraft, 'content' | 'alternatives'>>(db, 'formulationDrafts', id, ['content', 'alternatives'], (d) => names(d.content, wanted) || (d.alternatives ?? []).some((a) => names(a.content, wanted)))) return true;
  }
  return false;
}

function isBlank(content: FormulationContent): boolean {
  return content.groups.every((g) => g.lines.length === 0 && !g.name) && content.steps.length === 0 && content.doneWhen.length === 0 && content.storageAndUse.length === 0;
}

/** Why one formulation can't go, apart from references to it (those are checked with its preparation's or its own). */
async function formulationOwnBlockers(db: GusDatabase, formulationId: string): Promise<string[]> {
  const out: string[] = [];
  const f = await db.formulations.get(formulationId);
  if (!f) return out;
  const label = f.name.trim() ? `“${f.name.trim()}”` : 'A formulation';
  if (f.adoptedRevisionId || (await db.formulationRevisions.where('formulationId').equals(formulationId).count()) > 0) out.push(`${label} has recorded revisions.`);
  const draft = await db.formulationDrafts.get(formulationId);
  if (draft && !draft.deletedAt) {
    if (!isBlank(draft.content) || draft.yield) out.push(`${label} has a draft with something in it.`);
    if ((draft.alternatives ?? []).length) out.push(`${label} has another window’s version of its draft.`);
  }
  if (f.sourceRefs.length) out.push(`${label} records where it came from.`);
  if (f.derivedFrom) out.push(`${label} records what it was derived from.`);
  return out;
}

/**
 * Why it can't be deleted, in the chef's words; empty when it can. Read-only.
 */
export async function deletionBlockers(db: GusDatabase, kind: DeletableKind, id: string): Promise<string[]> {
  const row = (await db.table(kind).get(id)) as { deletedAt: string | null } | undefined;
  if (!row || row.deletedAt) return ['It no longer exists.'];
  const out: string[] = [];
  switch (kind) {
    case 'ingredients': {
      const products = (await db.products.where('ingredientId').equals(id).toArray()).filter((p) => !p.deletedAt);
      if (products.length) out.push(`It has ${products.length === 1 ? 'a product' : `${products.length} products`}.`);
      if ((await db.ingredientUses.where('ingredientId').equals(id).count()) > 0) out.push('Formulations or dishes use it.');
      else if (await namedInContent(db, { ingredientId: id })) out.push('An earlier revision or a draft names it.');
      break;
    }
    case 'products': {
      const p = (await db.products.get(id))!;
      if (p.labelPhotoId) out.push('It has a label photo.');
      if (await naming<{ target: { kind: string; productId?: string | null } }>(db, 'dishLines', id, ['target'], (l) => l.target.kind === 'ingredient' && l.target.productId === id)) out.push('A dish line names it.');
      if (await namedInContent(db, { productId: id })) out.push('A formulation, an earlier revision or a draft names it.');
      break;
    }
    case 'suppliers': {
      const has = await naming<{ supplierId: string | null }>(db, 'products', id, ['supplierId'], (p) => p.supplierId === id, false);
      if (has) out.push(`${has === 1 ? 'A product names' : `${has} products name`} it.`);
      break;
    }
    case 'dishes': {
      const d = (await db.dishes.get(id))!;
      if (d.platingPhotoId) out.push('It has a plating photo.');
      const lines = (await db.dishLines.where('dishId').equals(id).toArray()).filter((l) => !l.deletedAt);
      if (lines.length) out.push(`It has ${lines.length === 1 ? 'a line' : `${lines.length} lines`}.`);
      const onMenus = (await db.menuDishes.where('dishId').equals(id).toArray()).filter((m) => !m.deletedAt);
      if (onMenus.length) out.push(`It is on ${onMenus.length === 1 ? 'a menu' : `${onMenus.length} menus`}.`);
      break;
    }
    case 'menus': {
      const dishes = (await db.menuDishes.where('menuId').equals(id).toArray()).filter((m) => !m.deletedAt);
      if (dishes.length) out.push(`It has ${dishes.length === 1 ? 'a dish' : `${dishes.length} dishes`}.`);
      break;
    }
    case 'formulations':
    case 'preparations': {
      const preparationId = kind === 'preparations' ? id : (await db.formulations.get(id))!.preparationId;
      const own = kind === 'preparations' ? (await db.formulations.where('preparationId').equals(id).toArray()).filter((f) => !f.deletedAt) : [(await db.formulations.get(id))!];
      for (const f of own) out.push(...(await formulationOwnBlockers(db, f.id)));
      const ids = new Set(own.map((f) => f.id));
      const uses = await db.preparationUses.where('preparationId').equals(preparationId).toArray();
      if (kind === 'preparations' ? uses.length > 0 : uses.some((u) => u.pinnedFormulationId && ids.has(u.pinnedFormulationId))) out.push('Formulations or dishes use it.');
      else if (await namedInContent(db, kind === 'preparations' ? { preparationId, formulationIds: ids } : { formulationIds: ids })) out.push('An earlier revision or a draft names it.');
      let derived = false;
      let chosen = false;
      for (const fid of ids) {
        derived ||= (await naming<{ derivedFrom: { formulationId: string } | null }>(db, 'formulations', fid, ['derivedFrom'], (f) => Boolean(f.derivedFrom && ids.has(f.derivedFrom.formulationId)))) > 0;
        chosen ||= (await naming<{ formulationId: string }>(db, 'formulationChoices', fid, ['formulationId'], (c) => ids.has(c.formulationId))) > 0;
      }
      if (derived) out.push('Another formulation was derived from it.');
      if (chosen) out.push('It is chosen as the one in force in a kitchen.');
      if (kind === 'preparations') {
        const onDish = await naming<{ target: { kind: string; preparationId?: string } }>(db, 'dishLines', id, ['target'], (l) => l.target.kind === 'preparation' && l.target.preparationId === id);
        if (onDish && !out.includes('Formulations or dishes use it.')) out.push('A dish line names it.');
      }
      break;
    }
  }
  return [...new Set(out)];
}

/** Deletes (tombstones) a record with no relationships, and its blank members. Refused otherwise. */
export async function deleteRecord(db: GusDatabase, kind: DeletableKind, id: string): Promise<Deleted> {
  return db.transaction(async (db) => {
    const blockers = await deletionBlockers(db, kind, id);
    if (blockers.length) throw new DeletionError(blockers[0]!);
    const rows: Deleted['rows'] = [];
    const drop = async (table: RecordTableName, rowId: string) => {
      const current = (await db.table(table).get(rowId)) as { deletedAt: string | null } | undefined;
      if (!current || current.deletedAt) return;
      await tombstone(db, table, rowId);
      rows.push({ table, id: rowId });
    };
    const formulationIds = kind === 'preparations' ? (await db.formulations.where('preparationId').equals(id).toArray()).filter((f) => !f.deletedAt).map((f) => f.id) : kind === 'formulations' ? [id] : [];
    for (const f of formulationIds) {
      await drop('formulationDrafts', f);
      if (kind === 'preparations') await drop('formulations', f);
    }
    await drop(kind, id);
    return { rows };
  });
}

/** Brings back exactly what `deleteRecord` deleted, as new changes in the same histories. */
export async function undoDelete(db: GusDatabase, deleted: Deleted): Promise<void> {
  await db.transaction(async (db) => {
    for (const { table, id } of [...deleted.rows].reverse()) {
      const row = (await db.table(table).get(id)) as { deletedAt: string | null } | undefined;
      if (row?.deletedAt) await updateRecord(db, table, id, {}, { revive: true });
    }
    // A dish line back on its dish is back in "used in".
    const dishIds = new Set<string>();
    for (const { table, id } of deleted.rows) if (table === 'dishLines') dishIds.add((await db.dishLines.get(id))!.dishId);
    for (const dishId of dishIds) await updateIndexesForDish(db, dishId);
  });
}

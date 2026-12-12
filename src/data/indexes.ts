/**
 * Derived indexes (GUS_ARCHITECTURE §8.4): "used in" for ingredients and
 * preparations, built from each formulation's ADOPTED revision and from dish
 * lines. Never the only place information exists, never backed up:
 * `rebuildIndexes` makes them from scratch (after import and restore), and
 * the incremental updates keep them current as formulations and dishes
 * change. A test checks that incremental updates and a rebuild agree.
 */

import type { FormulationRevision, GusDatabase, IngredientUse, PreparationUse } from './schema';

interface Uses {
  ingredientUses: IngredientUse[];
  preparationUses: PreparationUse[];
}

function usesOfRevision(formulationId: string, preparationId: string, revision: FormulationRevision | undefined): Uses {
  const out: Uses = { ingredientUses: [], preparationUses: [] };
  if (!revision) return out;
  for (const group of revision.content.groups) {
    for (const line of group.lines) {
      const t = line.target;
      if (t.kind === 'ingredient') {
        out.ingredientUses.push({ id: `${t.ingredientId}|formulation|${formulationId}`, ingredientId: t.ingredientId, ownerKind: 'formulation', ownerId: formulationId, preparationId });
      } else if (t.kind === 'preparation') {
        out.preparationUses.push({ id: `${t.preparationId}|formulation|${formulationId}`, preparationId: t.preparationId, ownerKind: 'formulation', ownerId: formulationId, usedByPreparationId: preparationId, pinnedFormulationId: t.formulationId });
      }
    }
  }
  return out;
}

async function usesOfFormulation(db: GusDatabase, formulationId: string): Promise<Uses> {
  const formulation = await db.formulations.get(formulationId);
  if (!formulation || formulation.deletedAt || !formulation.adoptedRevisionId) return { ingredientUses: [], preparationUses: [] };
  return usesOfRevision(formulation.id, formulation.preparationId, await db.formulationRevisions.get(formulation.adoptedRevisionId));
}

async function usesOfDish(db: GusDatabase, dishId: string): Promise<Uses> {
  const out: Uses = { ingredientUses: [], preparationUses: [] };
  const dish = await db.dishes.get(dishId);
  if (!dish || dish.deletedAt) return out;
  for (const line of await db.dishLines.where('dishId').equals(dishId).toArray()) {
    if (line.deletedAt) continue;
    const t = line.target;
    if (t.kind === 'ingredient') out.ingredientUses.push({ id: `${t.ingredientId}|dish|${dishId}`, ingredientId: t.ingredientId, ownerKind: 'dish', ownerId: dishId, preparationId: null });
    else out.preparationUses.push({ id: `${t.preparationId}|dish|${dishId}`, preparationId: t.preparationId, ownerKind: 'dish', ownerId: dishId, usedByPreparationId: null, pinnedFormulationId: t.formulationId });
  }
  return out;
}

const dedupe = <T extends { id: string }>(rows: T[]) => [...new Map(rows.map((r) => [r.id, r])).values()];

/** Rebuilds both indexes from the records. */
export async function rebuildIndexes(db: GusDatabase): Promise<void> {
  await db.transaction(async (db) => {
    const all: Uses = { ingredientUses: [], preparationUses: [] };
    for (const f of await db.formulations.toArray()) {
      const u = await usesOfFormulation(db, f.id);
      all.ingredientUses.push(...u.ingredientUses);
      all.preparationUses.push(...u.preparationUses);
    }
    for (const d of await db.dishes.toArray()) {
      const u = await usesOfDish(db, d.id);
      all.ingredientUses.push(...u.ingredientUses);
      all.preparationUses.push(...u.preparationUses);
    }
    await db.ingredientUses.clear();
    await db.preparationUses.clear();
    await db.ingredientUses.bulkAdd(dedupe(all.ingredientUses));
    await db.preparationUses.bulkAdd(dedupe(all.preparationUses));
  });
}

/**
 * The same rebuild for a database nothing else writes to (an import
 * candidate in staging), bounded (F2 W2): formulations and dishes read a
 * batch at a time, each formulation's adopted revision fetched with them, the
 * uses written a batch at a time. Never one transaction holding everything.
 */
export async function rebuildIndexesInBatches(db: GusDatabase): Promise<void> {
  await db.ingredientUses.clear();
  await db.preparationUses.clear();
  const write = async (u: Uses) => {
    if (u.ingredientUses.length) await db.ingredientUses.bulkPut(dedupe(u.ingredientUses));
    if (u.preparationUses.length) await db.preparationUses.bulkPut(dedupe(u.preparationUses));
  };
  for await (const formulations of db.formulations.batches(200)) {
    const live = formulations.filter((f) => !f.deletedAt && f.adoptedRevisionId);
    const revisions = await db.formulationRevisions.bulkGet(live.map((f) => f.adoptedRevisionId!));
    const all: Uses = { ingredientUses: [], preparationUses: [] };
    live.forEach((f, i) => {
      const u = usesOfRevision(f.id, f.preparationId, revisions[i]);
      all.ingredientUses.push(...u.ingredientUses);
      all.preparationUses.push(...u.preparationUses);
    });
    await write(all);
  }
  for await (const dishes of db.dishes.batches(200)) {
    const all: Uses = { ingredientUses: [], preparationUses: [] };
    for (const d of dishes) {
      const u = await usesOfDish(db, d.id);
      all.ingredientUses.push(...u.ingredientUses);
      all.preparationUses.push(...u.preparationUses);
    }
    await write(all);
  }
}

/** Brings the indexes up to date for one formulation (after adoption, archive or deletion). */
export async function updateIndexesForFormulation(db: GusDatabase, formulationId: string): Promise<void> {
  await db.transaction(async (db) => {
    await db.ingredientUses.where('ownerId').equals(formulationId).delete();
    await db.preparationUses.where('ownerId').equals(formulationId).delete();
    const u = await usesOfFormulation(db, formulationId);
    await db.ingredientUses.bulkPut(dedupe(u.ingredientUses));
    await db.preparationUses.bulkPut(dedupe(u.preparationUses));
  });
}

/** Brings the indexes up to date for one dish (after its lines change). */
export async function updateIndexesForDish(db: GusDatabase, dishId: string): Promise<void> {
  await db.transaction(async (db) => {
    await db.ingredientUses.where('ownerId').equals(dishId).delete();
    await db.preparationUses.where('ownerId').equals(dishId).delete();
    const u = await usesOfDish(db, dishId);
    await db.ingredientUses.bulkPut(dedupe(u.ingredientUses));
    await db.preparationUses.bulkPut(dedupe(u.preparationUses));
  });
}

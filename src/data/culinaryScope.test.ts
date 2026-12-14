/**
 * Reading only what a recipe reaches (H, §2): `loadCulinaryDataFor` gives the
 * walk, the formulation in force, allergens and cost exactly as reading every
 * table does, for every formulation, kitchen and revision of the difficult
 * cases and of the native fixtures; and in a transaction it keeps the same
 * whole-table preconditions.
 */
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { restoreBackupFile } from './backup/fileBackup';
import { chooseFormulation, loadCulinaryData, loadCulinaryDataFor } from './culinary';
import { createIngredient } from './culinary';
import { setSetting } from './records';
import { GusDatabase } from './schema';
import { freshDatabase, interleaveBeforeCommit, seedDifficultCases } from './testing';
import { BISTRO, ELSEWHERE, KITCHEN } from '../domain/culinary/difficultCases';
import { dishAllergens, formulationAllergens } from '../domain/allergens/recipeAllergens';
import { dishView } from './library';
import { formulationCost } from '../domain/costing/recipeCost';
import { resolveInForce } from '../domain/formulations/inForce';
import { walkFormulation } from '../domain/formulations/walk';

const opened: GusDatabase[] = [];
let disarm: (() => void) | null = null;
afterEach(async () => {
  disarm?.();
  disarm = null;
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});

/** Every formulation × kitchen × revision: the scoped reading equals the whole one. */
async function expectSameEverywhere(db: GusDatabase): Promise<number> {
  const full = await loadCulinaryData(db);
  const kitchens = (await db.kitchens.toArray()).filter((k) => !k.deletedAt).map((k) => k.id);
  const revisions = (await db.formulationRevisions.toArray()).filter((r) => !r.deletedAt);
  let compared = 0;
  for (const f of full.formulations) {
    for (const kitchenId of [...kitchens, null]) {
      const contexts = kitchenId ? [kitchenId] : [];
      const scoped = await loadCulinaryDataFor(db, { preparationIds: [f.preparationId] }, contexts);
      const where = `${f.id} in ${kitchenId ?? 'no kitchen'}`;
      expect(resolveInForce(f.preparationId, [kitchenId], scoped), where).toEqual(resolveInForce(f.preparationId, [kitchenId], full));
      expect(walkFormulation(f.id, [kitchenId], scoped, { factor: 2 }), where).toEqual(walkFormulation(f.id, [kitchenId], full, { factor: 2 }));
      expect(formulationAllergens(f.id, kitchenId, scoped), where).toEqual(formulationAllergens(f.id, kitchenId, full));
      expect(formulationCost(f.id, kitchenId, scoped), where).toEqual(formulationCost(f.id, kitchenId, full));
      // Any of its revisions, adopted or not, read as history is.
      for (const r of revisions.filter((r) => r.formulationId === f.id)) {
        const withRevision = await loadCulinaryDataFor(db, { preparationIds: [f.preparationId], revisions: [r] }, contexts);
        expect(walkFormulation(f.id, [kitchenId], withRevision, { revisionId: r.id }), `${where}, revision ${r.number}`).toEqual(walkFormulation(f.id, [kitchenId], full, { revisionId: r.id }));
        compared++;
      }
      compared++;
    }
  }
  // Every dish × kitchen: the dish page's allergens, read from what its lines reach.
  for (const dish of (await db.dishes.toArray()).filter((d) => !d.deletedAt)) {
    const lines = (await db.dishLines.where('dishId').equals(dish.id).toArray()).filter((l) => !l.deletedAt);
    for (const kitchenId of [...kitchens, null]) {
      const view = await dishView(db, dish.id, kitchenId);
      expect(view?.allergens, `dish ${dish.id} in ${kitchenId ?? 'its own kitchen'}`).toEqual(dishAllergens(dish, lines, kitchenId ?? dish.kitchenId, full));
      compared++;
    }
  }
  return compared;
}

describe('reading only what a recipe reaches', () => {
  it('gives the same results as reading everything: the difficult cases (cycles, nesting, unresolved, personal practice, a choice)', async () => {
    const db = await freshDatabase();
    opened.push(db);
    await seedDifficultCases(db);
    await chooseFormulation(db, KITCHEN, 'prep-hollandaise', 'f-hollandaise-lemon');
    expect([KITCHEN, BISTRO, ELSEWHERE].length).toBe(3);
    expect(await expectSameEverywhere(db)).toBeGreaterThan(50);
  });

  for (const name of ['library', 'composition', 'states']) {
    it(`gives the same results as reading everything: the ${name} fixture`, async () => {
      const db = new GusDatabase(`gus-staging-scope-${name}-${crypto.randomUUID()}`);
      opened.push(db);
      await db.open();
      await restoreBackupFile(db, join(__dirname, '../../tests/fixtures/notebooks', `${name}.zip`));
      expect(await expectSameEverywhere(db)).toBeGreaterThan(0);
    });
  }

  it('in a transaction, keeps the whole-table preconditions: a change to an unrelated ingredient still makes it decide again', async () => {
    const db = await freshDatabase();
    opened.push(db);
    await seedDifficultCases(db);
    const armed = await interleaveBeforeCommit(db, () => createIngredient(db, 'An unrelated ingredient'));
    disarm = armed.disarm;
    await db.transaction(async (db) => {
      await loadCulinaryDataFor(db, { preparationIds: ['prep-romesco'] }, [KITCHEN]);
      await setSetting(db, 'probe', 1);
    });
    expect(armed.commits()).toBe(2);
  });
});

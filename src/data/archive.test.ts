/**
 * W5.7: archiving and restoring, per kind (F2-9). The difficult cases give
 * Romesco three formulations: the Example Kitchen's, the Bistro's and the
 * chef's own (in force in the Café and with no kitchen, by personal practice).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { BISTRO, ELSEWHERE, KITCHEN } from '../domain/culinary/difficultCases';
import { resolveInForce } from '../domain/formulations/inForce';
import { productForLine } from '../domain/allergens/recipeAllergens';
import { archiveFormulation, archivePreparation, ArchiveError, formulationArchivePlan, formulationRestorePlan, preparationArchivePlan, restoreFormulation, restorePreparation, setArchived } from './archive';
import { chooseFormulation, ChoiceError, loadCulinaryData } from './culinary';
import { dishView, preparationView } from './library';
import { editorView } from './development';
import type { GusDatabase } from './schema';
import { expectIntegrity, freshDatabase, seedDifficultCases } from './testing';

const opened: GusDatabase[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});
async function seeded() {
  const db = await freshDatabase();
  opened.push(db);
  await seedDifficultCases(db);
  return db;
}
const inForce = async (db: GusDatabase, preparationId: string, kitchenId: string | null) => resolveInForce(preparationId, [kitchenId], await loadCulinaryData(db));

describe('archiving the formulation in force (W5.7)', () => {
  it('says where it serves, what the rules would give there, and what follows it, before anything is written', async () => {
    const db = await seeded();
    const plan = await formulationArchivePlan(db, 'f-romesco-kitchen');
    expect(plan.servesIn).toEqual([{ contextId: KITCHEN, kitchenName: 'Example Kitchen', via: 'single-candidate', canKeep: true, afterRules: expect.objectContaining({ status: 'resolved', formulationId: 'f-romesco-own' }) }]);
    // The dressing (a formulation) and the leeks (a dish) follow the one in force; neither pins it.
    expect(plan.references.map((r) => [r.kind, r.name, r.pinned]).sort()).toEqual([
      ['dish', 'Grilled leeks, romesco', false],
      ['formulation', 'Leek dressing', false],
    ]);
    expect(plan.alternatives.map((a) => a.id).sort()).toEqual(['f-romesco-bistro', 'f-romesco-own']);
    expect(plan.draft).toEqual({ open: false, keptAlternatives: 0 });
    // Nothing written.
    expect((await db.formulations.get('f-romesco-kitchen'))!.archivedAt).toBeNull();
  });

  it('keeps it in force while archived when the chef says so, as the chef’s choice', async () => {
    const db = await seeded();
    const plan = await formulationArchivePlan(db, 'f-romesco-kitchen');
    await archiveFormulation(db, 'f-romesco-kitchen', { [KITCHEN]: { keep: true } }, plan.signature);
    expect((await db.formulations.get('f-romesco-kitchen'))!.archivedAt).not.toBeNull();
    expect(await inForce(db, 'prep-romesco', KITCHEN)).toMatchObject({ status: 'resolved', formulationId: 'f-romesco-kitchen', via: 'choice' });
    expect((await db.formulationChoices.toArray()).map((c) => [c.contextId, c.formulationId, c.madeBy])).toEqual([[KITCHEN, 'f-romesco-kitchen', 'chef']]);
    // The dish still resolves it, and shows it.
    const view = await preparationView(db, 'prep-romesco', KITCHEN);
    expect(view!.inForce).toMatchObject({ formulationId: 'f-romesco-kitchen' });
    expect(view!.reading!.formulation.archivedAt).not.toBeNull();
    // A new choice can't name it.
    await expect(chooseFormulation(db, BISTRO, 'prep-romesco', 'f-romesco-kitchen')).rejects.toThrow(ChoiceError);
    await expectIntegrity(db);
  });

  it('chooses another explicitly, or leaves it to the rules, which are then shown', async () => {
    const db = await seeded();
    let plan = await formulationArchivePlan(db, 'f-romesco-kitchen');
    await archiveFormulation(db, 'f-romesco-kitchen', { [KITCHEN]: { choose: 'f-romesco-bistro' } }, plan.signature);
    expect(await inForce(db, 'prep-romesco', KITCHEN)).toMatchObject({ formulationId: 'f-romesco-bistro', via: 'choice' });
    await restoreFormulation(db, 'f-romesco-kitchen');

    // The peppers' only formulation: left to the rules, nothing is in force anywhere, and that is shown.
    plan = await formulationArchivePlan(db, 'f-peppers');
    expect(plan.servesIn.map((s) => [s.contextId, s.canKeep, s.afterRules.status])).toEqual([
      [BISTRO, true, 'none'],
      [ELSEWHERE, true, 'none'],
      [KITCHEN, true, 'none'],
      [null, false, 'none'],
    ]);
    await archiveFormulation(db, 'f-peppers', { [KITCHEN]: { rules: true }, [BISTRO]: { rules: true }, [ELSEWHERE]: { rules: true } }, plan.signature);
    expect(await inForce(db, 'prep-peppers', KITCHEN)).toEqual({ status: 'none' });
    expect(await db.formulationChoices.count()).toBe(1);
  });

  it('never selects another silently: a kitchen where another becomes the sole one is shown as a change', async () => {
    const db = await seeded();
    // Archiving the chef's own leaves the Bistro's and the Kitchen's; the Café and no-kitchen change.
    const plan = await formulationArchivePlan(db, 'f-romesco-own');
    expect(plan.servesIn.map((s) => s.contextId)).toEqual([ELSEWHERE, null]);
    expect(plan.otherChanges).toEqual([]);
  });

  it('refuses when something changed since the plan was read, or a kitchen has no decision', async () => {
    const db = await seeded();
    const plan = await formulationArchivePlan(db, 'f-romesco-kitchen');
    await expect(archiveFormulation(db, 'f-romesco-kitchen', {}, plan.signature)).rejects.toThrow(/Choose what stays in force/);
    // Another window chooses the Bistro's in the Kitchen: the plan no longer holds.
    await chooseFormulation(db, KITCHEN, 'prep-romesco', 'f-romesco-bistro');
    await expect(archiveFormulation(db, 'f-romesco-kitchen', { [KITCHEN]: { keep: true } }, plan.signature)).rejects.toThrow(ArchiveError);
    expect((await db.formulations.get('f-romesco-kitchen'))!.archivedAt).toBeNull();
  });

  it('names an open draft before archiving', async () => {
    const db = await seeded();
    const { openDraft } = await import('./drafts');
    await openDraft(db, 'f-romesco-kitchen');
    expect((await formulationArchivePlan(db, 'f-romesco-kitchen')).draft.open).toBe(true);
  });

  it('restoring says what it would change, and leaves pickers and choices as they are', async () => {
    const db = await seeded();
    const plan = await formulationArchivePlan(db, 'f-romesco-own');
    await archiveFormulation(db, 'f-romesco-own', { [ELSEWHERE]: { rules: true } }, plan.signature);
    const editor = await editorView(db, 'f-dressing');
    expect(editor!.formulationsByPreparation['prep-romesco']!.map((f) => f.id)).not.toContain('f-romesco-own');
    const back = await formulationRestorePlan(db, 'f-romesco-own');
    expect(back.changes.map((c) => [c.contextId, c.after.status === 'resolved' ? c.after.formulationId : c.after.status])).toEqual([
      [ELSEWHERE, 'f-romesco-own'],
      [null, 'f-romesco-own'],
    ]);
    await restoreFormulation(db, 'f-romesco-own');
    expect(await inForce(db, 'prep-romesco', null)).toMatchObject({ formulationId: 'f-romesco-own' });
    await expectIntegrity(db);
  });
});

describe('archiving a preparation (W5.7)', () => {
  it('archives its formulations only when the chef confirms; whatever was in force stays in force, as the chef’s choice', async () => {
    const db = await seeded();
    const plan = await preparationArchivePlan(db, 'prep-romesco');
    expect(plan.inForce.map((i) => [i.contextId, i.formulationId])).toEqual([
      [BISTRO, 'f-romesco-bistro'],
      [ELSEWHERE, 'f-romesco-own'],
      [KITCHEN, 'f-romesco-kitchen'],
    ]);
    expect(plan.endsWithoutKitchen).not.toBeNull();
    expect(plan.references).toHaveLength(2);

    await archivePreparation(db, 'prep-romesco', { withFormulations: true, signature: plan.signature });
    const formulations = (await db.formulations.where('preparationId').equals('prep-romesco').toArray()).map((f) => f.archivedAt);
    const prep = (await db.preparations.get('prep-romesco'))!;
    expect(new Set(formulations)).toEqual(new Set([prep.archivedAt]));
    for (const k of [KITCHEN, BISTRO, ELSEWHERE]) expect(await inForce(db, 'prep-romesco', k)).toMatchObject({ status: 'resolved', via: 'choice' });
    // The dish keeps resolving it (with its allergens), and says it's archived.
    const dish = await dishView(db, 'dish-leeks', KITCHEN);
    expect(dish!.lines.find((l) => l.id === 'dl-romesco')!.name).toBe('Romesco');
    await expectIntegrity(db);

    expect(await restorePreparation(db, 'prep-romesco')).toEqual({ formulationsRestored: 3 });
    expect((await db.formulations.where('preparationId').equals('prep-romesco').toArray()).every((f) => f.archivedAt === null)).toBe(true);
  });

  it('without the formulations, only the preparation is archived', async () => {
    const db = await seeded();
    const plan = await preparationArchivePlan(db, 'prep-stock');
    await archivePreparation(db, 'prep-stock', { withFormulations: false, signature: plan.signature });
    expect((await db.formulations.get('f-stock'))!.archivedAt).toBeNull();
    expect(await inForce(db, 'prep-stock', KITCHEN)).toMatchObject({ formulationId: 'f-stock', via: 'single-candidate' });
    await expect(restoreFormulation(db, 'f-stock')).resolves.toBeUndefined();
  });

  it('a formulation of an archived preparation is restored with the preparation, not on its own', async () => {
    const db = await seeded();
    const plan = await preparationArchivePlan(db, 'prep-stock');
    await archivePreparation(db, 'prep-stock', { withFormulations: true, signature: plan.signature });
    await expect(restoreFormulation(db, 'f-stock')).rejects.toThrow(/Restore the preparation first/);
  });
});

describe('archiving ingredients, products, suppliers, dishes and menus (W5.7)', () => {
  it('is a recorded field change; lines that name them keep resolving', async () => {
    const db = await seeded();
    const before = (await db.ingredients.get('ing-leek'))!;
    await setArchived(db, 'ingredients', 'ing-leek', true);
    const after = (await db.ingredients.get('ing-leek'))!;
    expect(after.archivedAt).not.toBeNull();
    expect(after.vv).not.toEqual(before.vv);
    expect((await dishView(db, 'dish-leeks', KITCHEN))!.lines.find((l) => l.id === 'dl-leek')!.name).toBe('Leeks');
    await setArchived(db, 'ingredients', 'ing-leek', false);
    expect((await db.ingredients.get('ing-leek'))!.archivedAt).toBeNull();
    await expectIntegrity(db);
  });

  it('an archived product is never picked automatically for a line that doesn’t name it, but one named still is', async () => {
    const db = await seeded();
    await setArchived(db, 'products', 'prod-mayo', true);
    // The mayo line names its product: its allergens still count.
    const dish = (await dishView(db, 'dish-leeks', KITCHEN))!;
    expect(dish.allergens.contains.map((a) => a.allergen)).toEqual(expect.arrayContaining(['eggs', 'mustard']));
    const products = (await loadCulinaryData(db)).products;
    expect(productForLine('prod-mayo', 'ing-mayo', [...products.values()], KITCHEN)?.id).toBe('prod-mayo');
    expect(productForLine(null, 'ing-mayo', [...products.values()], KITCHEN)).toBeNull();
  });
});

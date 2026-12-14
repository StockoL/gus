/** W5.8: deletion only when no relationship of any kind remains; a tombstone, with undo (F2-9). */
import { afterEach, describe, expect, it } from 'vitest';
import { createPreparation, deriveFormulation } from './create';
import { KITCHEN } from '../../domain/culinary/difficultCases';
import { addIngredient } from '../../data/culinary';
import { deleteRecord, deletionBlockers, DeletionError, undoDelete } from '../../data/deletion';
import { addDishLine, createDish } from '../../data/dishes';
import { saveDraft } from '../../data/drafts';
import { addMenuDish, createMenu } from '../../data/menus';
import { createProduct, createSupplier } from '../../data/products';
import type { GusDatabase } from '../../data/schema';
import { expectIntegrity, freshDatabase, seedDifficultCases } from '../../data/testing';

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
const product = { kitchenId: KITCHEN, supplierId: null, brand: '', pack: null, contains: [], mayContain: [], checkedOn: null };

describe('deleting (W5.8)', () => {
  it('a new, unused preparation goes with its blank formulation and draft; undo brings all three back', async () => {
    const db = await seeded();
    const { preparationId, formulationId } = await createPreparation(db, { name: 'Mistake', classification: 'unknown', kitchenId: null });
    expect(await deletionBlockers(db, 'preparations', preparationId)).toEqual([]);
    const deleted = await deleteRecord(db, 'preparations', preparationId);
    expect(deleted.rows.map((r) => r.table).sort()).toEqual(['formulationDrafts', 'formulations', 'preparations']);
    // Tombstones, not removals (F9 C3).
    const prep = (await db.preparations.get(preparationId))!;
    expect(prep.deletedAt).not.toBeNull();
    expect(prep.deletedBy).toEqual(prep.dot);
    await expectIntegrity(db);
    await undoDelete(db, deleted);
    expect((await db.preparations.get(preparationId))!.deletedAt).toBeNull();
    expect((await db.formulations.get(formulationId))!.deletedAt).toBeNull();
    expect((await db.formulationDrafts.get(formulationId))!.deletedAt).toBeNull();
    await expectIntegrity(db);
  });

  it('is refused while anything relates to it: revisions, drafts with content, uses, derivation, choices', async () => {
    const db = await seeded();
    expect(await deletionBlockers(db, 'preparations', 'prep-romesco')).toEqual(expect.arrayContaining(['Formulations or dishes use it.']));
    expect((await deletionBlockers(db, 'formulations', 'f-stock')).join(' ')).toMatch(/recorded revisions/);
    const { formulationId } = await createPreparation(db, { name: 'Drafted', classification: 'unknown', kitchenId: null });
    await saveDraft(db, formulationId, { content: { groups: [{ id: 'g', name: null, lines: [] }], steps: [{ id: 's', text: 'Whisk.', parts: [], confirmed: false, cues: [], sourceRefs: [], uncertainties: [] }], doneWhen: [], storageAndUse: [] } });
    expect((await deletionBlockers(db, 'formulations', formulationId)).join(' ')).toMatch(/draft with something in it/);
    // Derived from one: the source can't go while what came from it remains.
    const { formulationId: derived } = await deriveFormulation(db, 'f-stock', { relation: 'adaptation', name: 'Lighter' });
    expect((await deletionBlockers(db, 'formulations', 'f-stock')).join(' ')).toMatch(/derived from it/);
    expect((await deletionBlockers(db, 'formulations', derived)).join(' ')).toMatch(/what it was derived from/);
    await expect(deleteRecord(db, 'formulations', 'f-stock')).rejects.toThrow(DeletionError);
  });

  it('ingredients, products and suppliers only when nothing names them', async () => {
    const db = await seeded();
    expect(await deletionBlockers(db, 'ingredients', 'ing-mayo')).toEqual(expect.arrayContaining(['It has a product.']));
    const supplierId = await createSupplier(db, { name: 'Example Dairy', contact: '', kitchenId: KITCHEN });
    const { id: ingredientId } = await addIngredient(db, 'Crème fraîche');
    const productId = await createProduct(db, ingredientId, { ...product, supplierId });
    expect(await deletionBlockers(db, 'suppliers', supplierId)).toEqual(['A product names it.']);
    const dishId = await createDish(db, { name: 'Tart', classification: 'unknown', kitchenId: null });
    await addDishLine(db, dishId, { kind: 'ingredient', ingredientId, productId });
    expect(await deletionBlockers(db, 'products', productId)).toEqual(['A dish line names it.']);
    expect(await deletionBlockers(db, 'ingredients', ingredientId)).toEqual(expect.arrayContaining(['It has a product.', 'Formulations or dishes use it.']));
    const lone = await addIngredient(db, 'Sorrel');
    const deleted = await deleteRecord(db, 'ingredients', lone.id);
    expect((await db.ingredients.get(lone.id))!.deletedAt).not.toBeNull();
    await undoDelete(db, deleted);
    expect((await db.ingredients.get(lone.id))!.deletedAt).toBeNull();
  });

  it('a dish with lines or on a menu, or a menu with dishes, stays', async () => {
    const db = await seeded();
    const dishId = await createDish(db, { name: 'Soup', classification: 'unknown', kitchenId: null });
    const menuId = await createMenu(db, { name: 'Lunch', classification: 'unknown', kitchenId: null });
    expect(await deletionBlockers(db, 'dishes', dishId)).toEqual([]);
    await addMenuDish(db, menuId, dishId, null);
    expect(await deletionBlockers(db, 'dishes', dishId)).toEqual(['It is on a menu.']);
    expect(await deletionBlockers(db, 'menus', menuId)).toEqual(['It has a dish.']);
    expect(await deletionBlockers(db, 'dishes', 'dish-leeks')).toEqual(['It has 3 lines.']);
  });

  it('an earlier revision that names an ingredient keeps it (not only the adopted one)', async () => {
    const db = await seeded();
    const { id } = await addIngredient(db, 'Tarragon');
    // A revision no longer adopted: not in "used in", still a relationship.
    const r = (await db.formulationRevisions.get('f-stock-r1'))!;
    const { stampNew } = await import('../../data/records');
    const [old] = await stampNew(db, [{ ...r, id: 'f-stock-r0', number: 0, aggregateId: 'f-stock', content: { ...r.content, groups: [{ id: 'g0', name: null, lines: [{ ...r.content.groups[0]!.lines[0]!, id: 'l0', target: { kind: 'ingredient', ingredientId: id, productId: null } }] }] } }] as never);
    await db.formulationRevisions.add(old as never);
    expect(await db.ingredientUses.where('ingredientId').equals(id).count()).toBe(0);
    expect(await deletionBlockers(db, 'ingredients', id)).toEqual(['An earlier revision or a draft names it.']);
  });

  it.each([['ing-plain'], ['ing-é"quoted\\slash'], ['ing-\u0001control']])('finds a reference to %j however its id is escaped in stored text, nested in an earlier revision', async (oddId) => {
    const db = await seeded();
    const { createRecord, stampNew } = await import('../../data/records');
    await createRecord(db, 'ingredients', { id: oddId, name: `Odd ${oddId.length}`, aliases: [], kind: 'basic', allergens: [], density: null, unitWeights: {}, yieldLossPercent: null, archivedAt: null } as never);
    const r = (await db.formulationRevisions.get('f-stock-r1'))!;
    const line = { ...r.content.groups[0]!.lines[0]!, id: 'l-odd', target: { kind: 'ingredient' as const, ingredientId: oddId, productId: null } };
    const [old] = await stampNew(db, [{ ...r, id: 'f-stock-r0', number: 0, aggregateId: 'f-stock', content: { ...r.content, groups: [{ id: 'g0', name: null, lines: [line] }] } }] as never);
    await db.formulationRevisions.add(old as never);
    expect(await deletionBlockers(db, 'ingredients', oddId)).toEqual(['An earlier revision or a draft names it.']);
  });
});

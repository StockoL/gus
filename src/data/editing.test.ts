/** W5.1, W5.3–W5.6: editing each kind of record (F2-9). */
import { afterEach, describe, expect, it } from 'vitest';
import { BISTRO, KITCHEN } from '../domain/culinary/difficultCases';
import { setArchived } from './archive';
import { addIngredient, ChoiceError, updateIngredient, updatePreparation } from './culinary';
import { undoDelete } from './deletion';
import { addDishLine, createDish, DishError, moveDishLine, removeDishLine, setDishRestriction, updateDish, updateDishLine } from './dishes';
import { dishView, ingredientView } from './library';
import { findOrAddListValue, LISTS, listValues } from './lists';
import { addMedia } from './mediaStore';
import { addMenuDish, createMenu, MenuError, moveMenuDish, removeMenuDish, setMenuDishCourse, setMenuRestriction, updateMenu } from './menus';
import { createProduct, createSupplier, ProductError, updateProduct, updateSupplier } from './products';
import { createRecord } from './records';
import type { GusDatabase, MenuSectionAssignment } from './schema';
import { expectIntegrity, freshDatabase, seedDifficultCases, syntheticImage } from './testing';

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

describe('preparations (W5.1)', () => {
  it('renames, other names, type and tags from the editable lists', async () => {
    const db = await seeded();
    const sauce = await findOrAddListValue(db, LISTS.preparationTypes, 'Sauce');
    expect(await findOrAddListValue(db, LISTS.preparationTypes, ' sauces ')).toBe(sauce);
    const tag = await findOrAddListValue(db, LISTS.tags, 'Vegan');
    await updatePreparation(db, 'prep-romesco', { name: 'Romesco sauce', aliases: ['romesco', ' ', 'romesco'], typeId: sauce, tagIds: [tag] });
    expect(await db.preparations.get('prep-romesco')).toMatchObject({ name: 'Romesco sauce', aliases: ['romesco'], typeId: sauce, tagIds: [tag] });
    await expect(updatePreparation(db, 'prep-romesco', { typeId: tag })).rejects.toThrow(/no longer in the list/);
    expect((await listValues(db, LISTS.preparationTypes)).map((v) => v.value)).toEqual(['Sauce']);
    await expectIntegrity(db);
  });
});

describe('ingredients (W5.3)', () => {
  it('edits every field; not recorded stays distinct from none', async () => {
    const db = await seeded();
    const { id } = await addIngredient(db, 'shallot');
    expect((await db.ingredients.get(id))!.allergens).toBeNull();
    await updateIngredient(db, id, { allergens: [] });
    expect((await db.ingredients.get(id))!.allergens).toEqual([]);
    await updateIngredient(db, id, { name: 'Banana shallot', aliases: ['echalion'], allergens: ['sulphites'], density: 0.6, unitWeights: { each: 40 }, yieldLossPercent: 12 });
    expect(await db.ingredients.get(id)).toMatchObject({ name: 'Banana shallot', aliases: ['echalion'], allergens: ['sulphites'], density: 0.6, unitWeights: { each: 40 }, yieldLossPercent: 12 });
    await updateIngredient(db, id, { allergens: null });
    expect((await db.ingredients.get(id))!.allergens).toBeNull();
    await expect(updateIngredient(db, id, { yieldLossPercent: 100 })).rejects.toThrow(ChoiceError);
    await expect(updateIngredient(db, id, { density: 0 })).rejects.toThrow(ChoiceError);
    await expect(updateIngredient(db, id, { name: 'Leek' })).rejects.toThrow(/already called/);
    await expectIntegrity(db);
  });

  it('an archived ingredient is never brought back by adding one with its name', async () => {
    const db = await seeded();
    const { id } = await addIngredient(db, 'Sorrel');
    expect(await addIngredient(db, 'sorrel')).toEqual({ id, existed: true });
    await setArchived(db, 'ingredients', id, true);
    await expect(addIngredient(db, 'Sorrel')).rejects.toThrow(/archived ingredient/);
  });
});

describe('products and suppliers (W5.4)', () => {
  it('a product belongs to its ingredient, names a supplier, and is always workplace (shown with its kitchen)', async () => {
    const db = await seeded();
    const supplierId = await createSupplier(db, { name: 'Example Dairy', contact: '01234 567890', kitchenId: KITCHEN });
    const productId = await createProduct(db, 'ing-cream', { kitchenId: KITCHEN, supplierId, brand: 'Example Farm', pack: { amount: 2, unit: 'l' }, contains: ['milk'], mayContain: [], checkedOn: '2026-12-14' });
    await updateProduct(db, productId, { brand: 'Example Farm Organic', mayContain: ['eggs'] });
    expect(await db.products.get(productId)).toMatchObject({ ingredientId: 'ing-cream', supplierId, brand: 'Example Farm Organic', mayContain: ['eggs'], price: null });
    await updateSupplier(db, supplierId, { name: 'Example Dairy Ltd' });
    expect((await db.suppliers.get(supplierId))!.name).toBe('Example Dairy Ltd');
    // An archived supplier can't be newly named; the one already named stays.
    await setArchived(db, 'suppliers', supplierId, true);
    await expect(updateProduct(db, productId, { brand: 'Still' })).resolves.toBeUndefined();
    const other = await createSupplier(db, { name: 'Example Grocer', contact: '', kitchenId: null });
    await setArchived(db, 'suppliers', other, true);
    await expect(updateProduct(db, productId, { supplierId: other })).rejects.toThrow(ProductError);
    await setArchived(db, 'ingredients', 'ing-leek', true);
    await expect(createProduct(db, 'ing-leek', { kitchenId: KITCHEN, supplierId: null, brand: '', pack: null, contains: [], mayContain: [], checkedOn: null })).rejects.toThrow(/archived/);
    expect((await ingredientView(db, 'ing-cream'))!.products.map((p) => p.id)).toContain(productId);
    await expectIntegrity(db);
  });
});

describe('dishes and dish lines (W5.5)', () => {
  it('creates, edits, moves and removes lines through the rules; lines join the dish’s aggregate', async () => {
    const db = await seeded();
    const dishId = await createDish(db, { name: 'Leeks vinaigrette', classification: 'workplace', kitchenId: KITCHEN });
    const a = await addDishLine(db, dishId, { kind: 'ingredient', ingredientId: 'ing-leek', productId: null }, { state: 'blanched', inPrep: true, quantityText: '2' });
    const b = await addDishLine(db, dishId, { kind: 'preparation', preparationId: 'prep-dressing', formulationId: null }, { quantityText: '30ml' });
    const line = (await db.dishLines.get(a))!;
    expect(line.aggregateId).toBe(dishId);
    expect(line.quantityPerPortion?.value).toMatchObject({ kind: 'exact', amount: 2 });
    // Rule 2: a product of another ingredient is refused; rule 3: a preparation line has no in-prep choice.
    await expect(updateDishLine(db, a, { productId: 'prod-mayo' })).rejects.toThrow(DishError);
    await expect(updateDishLine(db, b, { inPrep: true })).rejects.toThrow(DishError);
    await updateDishLine(db, b, { formulationId: 'f-dressing', state: 'warm' });
    await moveDishLine(db, b, -1);
    expect((await dishView(db, dishId, KITCHEN))!.lines.map((l) => l.id)).toEqual([b, a]);
    // "Used in" follows.
    expect(await db.preparationUses.where('preparationId').equals('prep-dressing').count()).toBe(1);
    const removed = await removeDishLine(db, b);
    expect(await db.preparationUses.where('preparationId').equals('prep-dressing').count()).toBe(0);
    await undoDelete(db, removed);
    expect((await dishView(db, dishId, KITCHEN))!.lines.map((l) => l.id)).toEqual([b, a]);
    expect(await db.preparationUses.where('preparationId').equals('prep-dressing').count()).toBe(1);
    await updateDish(db, dishId, { description: ' Warm ', platingSpec: 'Leeks first' });
    await expectIntegrity(db);
  });

  it('new lines never name something archived; lines that do keep it', async () => {
    const db = await seeded();
    await setArchived(db, 'ingredients', 'ing-leek', true);
    await expect(addDishLine(db, 'dish-leeks', { kind: 'ingredient', ingredientId: 'ing-leek', productId: null })).rejects.toThrow(/archived/);
    // The existing leek line can still be edited.
    await updateDishLine(db, 'dl-leek', { state: 'charred' });
    expect((await db.dishLines.get('dl-leek'))!.state).toBe('charred');
  });

  it('tightening a dish tightens its plating photo; loosening needs the chef’s assertion', async () => {
    const db = await seeded();
    const dishId = await createDish(db, { name: 'Tart', classification: 'personal', kitchenId: null });
    const photo = await addMedia(db, syntheticImage(3), { restriction: 'personal' });
    const { updateRecord } = await import('./records');
    await updateRecord(db, 'dishes', dishId, { platingPhotoId: photo } as never);
    await setDishRestriction(db, dishId, 'workplace', null);
    expect((await db.mediaRecords.get(photo))!.restriction).toBe('workplace');
    await expect(setDishRestriction(db, dishId, 'personal', null)).rejects.toThrow(/recorded choice/);
    await expectIntegrity(db);
  });

  it('removing a line takes its section assignments with it, and undo brings both back (rule 4)', async () => {
    const db = await seeded();
    const menuId = await createMenu(db, { name: 'Dinner', classification: 'workplace', kitchenId: KITCHEN });
    const md = await addMenuDish(db, menuId, 'dish-leeks', null);
    const assignment = await createRecord<MenuSectionAssignment>(db, 'menuSectionAssignments', { menuDishId: md, dishLineId: 'dl-leek', sectionId: 'section-1', aggregateId: menuId });
    const removed = await removeDishLine(db, 'dl-leek');
    expect(removed.assignments).toBe(1);
    expect((await db.menuSectionAssignments.get(assignment))!.deletedAt).not.toBeNull();
    await expectIntegrity(db);
    await undoDelete(db, removed);
    expect((await db.menuSectionAssignments.get(assignment))!.deletedAt).toBeNull();
    await expectIntegrity(db);
  });
});

describe('menus (W5.6)', () => {
  it('name, type, days, courses, membership and order; the menu’s aggregate holds its dishes', async () => {
    const db = await seeded();
    const menuId = await createMenu(db, { name: 'Lunch', classification: 'workplace', kitchenId: KITCHEN });
    const type = await findOrAddListValue(db, LISTS.menuTypes, 'À la carte');
    const starters = await findOrAddListValue(db, LISTS.courses, 'Starters');
    await updateMenu(db, menuId, { name: 'Weekday lunch', typeId: type, days: [5, 1, 1, 2], kitchenId: BISTRO });
    expect(await db.menus.get(menuId)).toMatchObject({ name: 'Weekday lunch', typeId: type, days: [1, 2, 5], kitchenId: BISTRO });
    await expect(updateMenu(db, menuId, { days: [0] })).rejects.toThrow(MenuError);
    const a = await addMenuDish(db, menuId, 'dish-leeks', starters);
    const b = await addMenuDish(db, menuId, 'dish-eggs', starters);
    expect((await db.menuDishes.get(a))!.aggregateId).toBe(menuId);
    await expect(addMenuDish(db, menuId, 'dish-leeks', null)).rejects.toThrow(/already on this menu/);
    await moveMenuDish(db, b, -1);
    const order = (await db.menuDishes.where('menuId').equals(menuId).toArray()).sort((x, y) => x.order - y.order).map((m) => m.id);
    expect(order).toEqual([b, a]);
    await setMenuDishCourse(db, a, null);
    const removed = await removeMenuDish(db, b);
    await undoDelete(db, removed);
    expect((await db.menuDishes.get(b))!.deletedAt).toBeNull();
    await setMenuRestriction(db, menuId, 'workplace', null);
    await expect(setMenuRestriction(db, menuId, 'personal', null)).rejects.toThrow(/recorded choice/);
    // An archived dish can't be newly added; one already on a menu stays, and the menu keeps it when archived.
    await setArchived(db, 'dishes', 'dish-leeks', true);
    await expect(addMenuDish(db, await createMenu(db, { name: 'Other', classification: 'unknown', kitchenId: null }), 'dish-leeks', null)).rejects.toThrow(/archived/);
    await setArchived(db, 'menus', menuId, true);
    expect((await db.menuDishes.where('menuId').equals(menuId).toArray()).filter((m) => !m.deletedAt)).toHaveLength(2);
    await expectIntegrity(db);
  });
});

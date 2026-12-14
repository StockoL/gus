/** W5: the Library's lists, pickers and record views, with archived records (W5.7). */
import { afterEach, describe, expect, it } from 'vitest';
import { KITCHEN } from '../domain/culinary/difficultCases';
import { archiveFormulation, formulationArchivePlan, setArchived } from './archive';
import { comparisonData, draftsWaiting } from './development';
import { openDraft } from './drafts';
import { lineChoices, libraryIndex, menuView, pickable, supplierView } from './library';
import { findOrAddListValue, LISTS } from './lists';
import { addMenuDish, createMenu } from './menus';
import { createProduct, createSupplier } from './products';
import type { GusDatabase } from './schema';
import { freshDatabase, seedDifficultCases } from './testing';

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

describe('Library lists (W5)', () => {
  it('lists all five kinds, archived records included and marked, with their counts', async () => {
    const db = await seeded();
    const supplierId = await createSupplier(db, { name: 'Example Dairy', contact: '', kitchenId: KITCHEN });
    await createProduct(db, 'ing-cream', { kitchenId: KITCHEN, supplierId, brand: 'Example', pack: null, contains: ['milk'], mayContain: [], checkedOn: null });
    const menuId = await createMenu(db, { name: 'Lunch', classification: 'workplace', kitchenId: KITCHEN });
    await addMenuDish(db, menuId, 'dish-leeks', null);
    await setArchived(db, 'ingredients', 'ing-almond', true);
    await setArchived(db, 'dishes', 'dish-eggs', true);

    const index = await libraryIndex(db);
    expect(index.suppliers).toEqual([{ id: supplierId, name: 'Example Dairy', archived: false, products: 1 }]);
    expect(index.menus).toEqual([{ id: menuId, name: 'Lunch', archived: false, dishes: 1 }]);
    expect(index.ingredients.find((i) => i.id === 'ing-almond')).toMatchObject({ archived: true });
    expect(index.dishes.find((d) => d.id === 'dish-eggs')).toMatchObject({ archived: true });
    expect(index.dishes.find((d) => d.id === 'dish-leeks')).toMatchObject({ archived: false, lines: 3 });
    expect(index.preparations.find((p) => p.id === 'prep-romesco')).toMatchObject({ formulations: 3 });
  });

  it('pickers give names and archived flags; deleted records are left out', async () => {
    const db = await seeded();
    await setArchived(db, 'ingredients', 'ing-almond', true);
    const ingredients = await pickable(db, 'ingredients');
    expect(ingredients.find((i) => i.id === 'ing-almond')).toMatchObject({ archived: true });
    expect(ingredients.map((i) => i.name)).toEqual([...ingredients.map((i) => i.name)].sort((a, b) => a.localeCompare(b, 'en-GB', { sensitivity: 'base' })));
    expect(await pickable(db, 'suppliers')).toEqual([]);
  });
});

describe('line choices (W5.5)', () => {
  it('offers an ingredient’s products, archived ones only when already named', async () => {
    const db = await seeded();
    const second = await createProduct(db, 'ing-mayo', { kitchenId: null, supplierId: null, brand: 'Other', pack: null, contains: ['eggs'], mayContain: [], checkedOn: null });
    await setArchived(db, 'products', second, true);
    const plain = await lineChoices(db, { kind: 'ingredient', ingredientId: 'ing-mayo', productId: null });
    expect(plain.map((c) => c.id)).toEqual(['prod-mayo']);
    const named = await lineChoices(db, { kind: 'ingredient', ingredientId: 'ing-mayo', productId: second });
    expect(named.find((c) => c.id === second)).toMatchObject({ archived: true });
  });

  it('offers a preparation’s adopted formulations to pin', async () => {
    const db = await seeded();
    const choices = await lineChoices(db, { kind: 'preparation', preparationId: 'prep-romesco', formulationId: null });
    expect(choices.map((c) => c.id)).toContain('f-romesco-kitchen');
    expect(choices.every((c) => !c.archived)).toBe(true);
  });
});

describe('menu and supplier views (W5.4, W5.6)', () => {
  it('groups a menu’s dishes by course, archived dishes marked', async () => {
    const db = await seeded();
    const starters = await findOrAddListValue(db, LISTS.courses, 'Starters');
    const menuId = await createMenu(db, { name: 'Lunch', classification: 'workplace', kitchenId: KITCHEN });
    await addMenuDish(db, menuId, 'dish-leeks', starters);
    await addMenuDish(db, menuId, 'dish-eggs', null);
    await setArchived(db, 'dishes', 'dish-eggs', true);
    const view = (await menuView(db, menuId))!;
    expect(view.courses.map((c) => [c.name, c.dishes.map((d) => [d.dishId, d.archived])])).toEqual([
      ['Starters', [['dish-leeks', false]]],
      ['No course', [['dish-eggs', true]]],
    ]);
    expect(view.courseChoices.map((c) => c.value)).toEqual(['Starters']);
  });

  it('lists the products that name a supplier', async () => {
    const db = await seeded();
    const supplierId = await createSupplier(db, { name: 'Example Dairy', contact: 'Rep: 01234', kitchenId: null });
    const product = await createProduct(db, 'ing-cream', { kitchenId: KITCHEN, supplierId, brand: 'Double', pack: null, contains: ['milk'], mayContain: [], checkedOn: null });
    const view = (await supplierView(db, supplierId))!;
    expect(view.products).toEqual([{ id: product, brand: 'Double', ingredientId: 'ing-cream', ingredientName: expect.any(String), archived: false }]);
  });
});

describe('comparison (W5.7)', () => {
  it('reads only what the sides name, and marks archived ingredients and formulations', async () => {
    const db = await seeded();
    await setArchived(db, 'ingredients', 'ing-almond', true);
    const plan = await formulationArchivePlan(db, 'f-romesco-own');
    await archiveFormulation(db, 'f-romesco-own', Object.fromEntries(plan.servesIn.flatMap((x) => (x.contextId ? [[x.contextId, { keep: true } as const]] : []))), plan.signature);
    const data = await comparisonData(db, 'f:f-romesco-kitchen', 'f:f-romesco-own');
    expect(data.names['ing-almond']).toMatch(/\(archived\)$/);
    expect(data.names['ing-pepper']).not.toMatch(/archived/);
    expect(Object.keys(data.names)).not.toContain('ing-mayo');
    expect(data.b!.label).toMatch(/\(archived\)/);
    expect(data.options.some((o) => /\(archived\)/.test(o.group))).toBe(true);
  });
});

describe('drafts waiting (W5.7)', () => {
  it('lists drafts not adopted, an archived formulation’s marked rather than hidden', async () => {
    const db = await seeded();
    await openDraft(db, 'f-romesco-own');
    expect((await draftsWaiting(db)).map((d) => d.formulationId)).toContain('f-romesco-own');
    const plan = await formulationArchivePlan(db, 'f-romesco-own');
    await archiveFormulation(db, 'f-romesco-own', Object.fromEntries(plan.servesIn.flatMap((x) => (x.contextId ? [[x.contextId, { keep: true } as const]] : []))), plan.signature);
    const waiting = (await draftsWaiting(db)).find((d) => d.formulationId === 'f-romesco-own');
    expect(waiting?.name).toMatch(/\(archived\)$/);
  });
});

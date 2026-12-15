/**
 * A large native notebook, made efficiently (H, §2). The fixture builder
 * (build.ts) makes every preparation through the app's operations, one at a
 * time, so building N preparations costs N creations, saves and adoptions in
 * an ever larger notebook. That measures the operations (profile.test.ts does,
 * on purpose); it isn't a sensible way to make 5,000 preparations.
 *
 * Here the first preparation goes through the real operations (create, save
 * the draft, adopt, record it as established) and serves as the template; the
 * rest are the same records with their own ids, names and content (made by
 * the same pure readers as build.ts), stamped with this device's change
 * metadata and written a batch at a time. The derived indexes are rebuilt in
 * batches. Nothing is bypassed when the result is checked: `bulkNotebook`
 * runs the deep integrity check and compares every generated record's fields
 * with the template the real operations wrote.
 */
import { adoptDraft } from '../../../src/app/formulations/adopt';
import { createPreparation } from '../../../src/app/formulations/create';
import { updateFormulationAbout } from '../../../src/data/culinary';
import { addDishLine, createDish } from '../../../src/data/dishes';
import { addMenuDish, createMenu } from '../../../src/data/menus';
import { createProduct, createSupplier } from '../../../src/data/products';
import { saveDraft } from '../../../src/data/drafts';
import { rebuildIndexesInBatches } from '../../../src/data/indexes';
import { checkIntegrity } from '../../../src/data/integrity';
import { createRecord, stampNew } from '../../../src/data/records';
import type { GusDatabase, Ingredient, Kitchen, RecordBase } from '../../../src/data/schema';
import type { Known } from '../../../src/domain/formulations/reading';
import { content, yieldOf, type NotebookSpec, type RevisionSpec } from './build';
import { KITCHEN } from './library';

const pad = (n: number, width: number) => String(n).padStart(width, '0');

/**
 * The representative structured notebook (F2_PLAN §0.5; W5): N preparations of
 * 8 lines and 5 steps over a pool of 300 ingredients, every tenth using an
 * earlier one; every fifth with a history of three revisions; every fiftieth
 * archived with its formulation, and every sixtieth ingredient archived. N/5
 * dishes of four lines (two preparations, two ingredients), N/100 menus of 20
 * dishes, 20 suppliers and 100 products.
 */
export function largeSpec(n: number): NotebookSpec & { archivedPreparations: (i: number) => boolean } {
  const ingredients = Array.from({ length: 300 }, (_, i) => ({ name: `Ingredient ${pad(i + 1, 3)}`, allergens: i % 7 === 0 ? null : [], archived: i % 60 === 59 }));
  const preparations = Array.from({ length: n }, (_, i) => {
    const lines = (tweak: number) => Array.from({ length: 8 }, (_, j) => `${50 + ((i + j + tweak) % 20) * 10}g ingredient ${pad(((i * 8 + j) % 300) + 1, 3)}`);
    const withNested = (l: string[]) => (i % 10 === 9 ? [...l, `100ml preparation ${pad(i - 8, 5)}`] : l);
    const steps = Array.from({ length: 5 }, (_, j) => `Step ${j + 1}: combine, then cook at ${140 + j * 10}°C for ${5 + j} min`);
    const history = i % 5 === 4 ? [0, 1, 2] : [0];
    return {
      name: `Preparation ${pad(i + 1, 5)}`,
      formulations: [{ classification: 'workplace' as const, development: 'established' as const, revisions: history.map((t) => ({ yield: '1 l', lines: withNested(lines(t)), steps, note: t ? `Adjusted, round ${t}` : '' })) }],
    };
  });
  const dishCount = Math.ceil(n / 5);
  const dishes = Array.from({ length: dishCount }, (_, i) => ({
    name: `Dish ${pad(i + 1, 5)}`,
    restriction: 'workplace' as const,
    lines: [
      { preparation: `Preparation ${pad(((i * 5) % n) + 1, 5)}` },
      { preparation: `Preparation ${pad(((i * 5 + 2) % n) + 1, 5)}` },
      { ingredient: `Ingredient ${pad((i % 300) + 1, 3)}`, state: 'sliced' },
      { ingredient: `Ingredient ${pad(((i * 3) % 300) + 1, 3)}`, inPrep: true },
    ],
  }));
  const menus = Array.from({ length: Math.ceil(n / 100) }, (_, m) => ({
    name: `Menu ${pad(m + 1, 3)}`,
    days: [1, 2, 3, 4, 5],
    dishes: Array.from({ length: Math.min(20, dishCount) }, (_, k) => ({ name: `Dish ${pad(((m * 20 + k) % dishCount) + 1, 5)}`, price: 1000 + k * 50 })),
  }));
  const suppliers = Array.from({ length: 20 }, (_, i) => ({ name: `Supplier ${pad(i + 1, 2)}` }));
  const products = Array.from({ length: 100 }, (_, i) => ({ ingredient: `Ingredient ${pad(i * 3 + 1, 3)}`, brand: `Brand ${pad(i + 1, 3)}`, supplier: `Supplier ${pad((i % 20) + 1, 2)}` }));
  return { kitchen: KITCHEN, ingredients, preparations, dishes, menus, suppliers, products, archivedPreparations: (i) => i % 50 === 49 };
}

type Row = RecordBase & Record<string, unknown>;
const BASE: readonly string[] = ['id', 'aggregateId', 'createdAt', 'updatedAt', 'deletedAt', 'deletedBy', 'epoch', 'vv', 'dot'];
const fieldsOf = (row: Row) => Object.fromEntries(Object.entries(row).filter(([k]) => !BASE.includes(k)));

/**
 * Makes `spec`'s single-formulation preparations (with their revision
 * histories), and its dishes, menus, suppliers and products, in `db` (an empty
 * notebook). Returns the time each part took, in ms.
 */
export async function bulkNotebook(db: GusDatabase, spec: NotebookSpec & { archivedPreparations?: (i: number) => boolean }, options: { batch?: number } = {}): Promise<{ kitchenId: string; timings: Record<string, number> }> {
  const timings: Record<string, number> = {};
  const timed = async <T>(name: string, work: () => Promise<T>) => {
    const t = performance.now();
    const out = await work();
    timings[name] = Math.round(performance.now() - t);
    return out;
  };
  const batch = options.batch ?? 250;
  const kitchenId = await createRecord<Kitchen>(db, 'kitchens', { name: spec.kitchen, archived: false });
  const ingredients = await timed('ingredients', async () => {
    const at = new Date().toISOString();
    const rows = await stampNew<Ingredient>(db, spec.ingredients.map((i) => ({ id: crypto.randomUUID(), name: i.name, aliases: [], kind: 'basic' as const, allergens: i.allergens, density: null, unitWeights: i.unitWeights ?? {}, yieldLossPercent: null, archivedAt: i.archived ? at : null })));
    await db.ingredients.bulkAdd(rows);
    return rows;
  });
  const named = ingredients.map((i) => ({ id: i.id, name: i.name, aliases: [] as string[] }));
  const preparationIds: string[] = [];
  const knownFor = (r: RevisionSpec): Known => {
    // Only the preparation a line names: the reader matches by name, and names are unique (scanning
    // every earlier preparation for every line would make generation itself quadratic).
    const named2 = r.lines.map((l) => /preparation (\d{5})$/.exec(typeof l === 'string' ? l : l.text)?.[1]).filter((x): x is string => Boolean(x)).map((num) => ({ id: preparationIds[Number(num) - 1]!, name: `Preparation ${num}`, aliases: [] as string[] }));
    return { ingredients: named, preparations: named2 };
  };

  // The template: the first preparation, through the real operations.
  const [first, ...rest] = spec.preparations;
  const template = await timed('template', async () => {
    const f = first!.formulations[0]!;
    const r = f.revisions[0]!;
    const created = await createPreparation(db, { name: first!.name, classification: f.classification, kitchenId });
    preparationIds.push(created.preparationId);
    await saveDraft(db, created.formulationId, { content: content(r, knownFor(r), created.preparationId), yield: yieldOf(r) });
    await adoptDraft(db, created.formulationId, { kind: 'revision', note: '' });
    if (f.development !== undefined) await updateFormulationAbout(db, created.formulationId, { development: f.development });
    const formulation = (await db.formulations.get(created.formulationId))! as unknown as Row;
    return {
      preparation: (await db.preparations.get(created.preparationId))! as unknown as Row,
      formulation,
      revision: (await db.formulationRevisions.get(formulation.adoptedRevisionId as string))! as unknown as Row,
      draft: (await db.formulationDrafts.get(created.formulationId))! as unknown as Row,
    };
  });

  await timed('records', async () => {
    for (let start = 0; start < rest.length; start += batch) {
      const slice = rest.slice(start, start + batch);
      const made = slice.map((p, k) => {
        const preparationId = crypto.randomUUID();
        const formulationId = crypto.randomUUID();
        preparationIds.push(preparationId);
        const at = new Date().toISOString();
        // A history: each later revision follows the one before, the last adopted.
        let parent: string | null = null;
        const revisions = p.formulations[0]!.revisions.map((r, j) => {
          const id = crypto.randomUUID();
          const row = { ...fieldsOf(template.revision), id, formulationId, number: j + 1, parentRevisionId: parent, changeKind: j ? 'revision' : template.revision.changeKind, changeNote: r.note ?? '', content: content(r, knownFor(r), preparationId), yield: yieldOf(r), adoptedAt: at };
          parent = id;
          return row;
        });
        const last = revisions[revisions.length - 1]!;
        const archivedAt = spec.archivedPreparations?.(start + k + 1) ? at : null;
        return {
          preparation: { ...fieldsOf(template.preparation), id: preparationId, name: p.name, archivedAt },
          formulation: { ...fieldsOf(template.formulation), id: formulationId, preparationId, adoptedRevisionId: last.id, archivedAt },
          revisions,
          draft: { ...fieldsOf(template.draft), id: formulationId, formulationId, baseRevisionId: null, content: last.content, yield: last.yield, startedAt: at },
        };
      });
      await db.transaction(async (db) => {
        await db.preparations.bulkAdd(await stampNew(db, made.map((m) => m.preparation) as never));
        await db.formulations.bulkAdd(await stampNew(db, made.map((m) => m.formulation) as never));
        await db.formulationRevisions.bulkAdd(await stampNew(db, made.flatMap((m) => m.revisions) as never));
        // Adoption leaves the draft deleted (a tombstone): so do these, by their own change.
        const drafts = (await stampNew(db, made.map((m) => ({ ...m.draft, aggregateId: m.draft.formulationId })) as never)) as unknown as Row[];
        await db.formulationDrafts.bulkAdd(drafts.map((d) => ({ ...d, deletedAt: d.createdAt, deletedBy: d.dot })) as never);
      });
    }
  });
  const preparationId = new Map(spec.preparations.map((p, i) => [p.name, preparationIds[i]!]));
  const ingredientId = new Map(ingredients.map((i) => [i.name, i.id]));
  const shapes: [string, Row][] = [];

  // Suppliers and products: the first of each through the real operations, the rest shaped like it.
  const supplierId = new Map<string, string>();
  await timed('suppliers', async () => {
    const [firstSupplier, ...otherSuppliers] = spec.suppliers ?? [];
    if (!firstSupplier) return;
    supplierId.set(firstSupplier.name, await createSupplier(db, { name: firstSupplier.name, contact: '', kitchenId }));
    const model = (await db.suppliers.get(supplierId.get(firstSupplier.name)!))! as unknown as Row;
    shapes.push(['suppliers', model]);
    const rows = otherSuppliers.map((sp) => ({ ...fieldsOf(model), id: crypto.randomUUID(), name: sp.name }));
    rows.forEach((r, i) => supplierId.set(otherSuppliers[i]!.name, r.id));
    await db.suppliers.bulkAdd(await stampNew(db, rows as never));
    const [firstProduct, ...otherProducts] = spec.products ?? [];
    if (!firstProduct) return;
    const product = (p: NonNullable<NotebookSpec['products']>[number]) => ({ kitchenId, supplierId: p.supplier ? supplierId.get(p.supplier)! : null, brand: p.brand, pack: null, contains: [], mayContain: [], checkedOn: null });
    const pid = await createProduct(db, ingredientId.get(firstProduct.ingredient)!, product(firstProduct));
    const productModel = (await db.products.get(pid))! as unknown as Row;
    shapes.push(['products', productModel]);
    await db.products.bulkAdd(await stampNew(db, otherProducts.map((p) => ({ ...fieldsOf(productModel), id: crypto.randomUUID(), ingredientId: ingredientId.get(p.ingredient)!, ...product(p) })) as never));
  });

  // Dishes and their lines: the first through the dish module, the rest shaped like it (lines in the dish's aggregate).
  const dishId = new Map<string, string>();
  await timed('dishes', async () => {
    const [firstDish, ...otherDishes] = spec.dishes ?? [];
    if (!firstDish) return;
    const targetOf = (l: NonNullable<NotebookSpec['dishes']>[number]['lines'][number]) =>
      l.preparation ? { kind: 'preparation' as const, preparationId: preparationId.get(l.preparation)!, formulationId: null } : { kind: 'ingredient' as const, ingredientId: ingredientId.get(l.ingredient!)!, productId: null };
    const id = await createDish(db, { name: firstDish.name, classification: firstDish.restriction, kitchenId });
    dishId.set(firstDish.name, id);
    for (const l of firstDish.lines) await addDishLine(db, id, targetOf(l), { state: l.state ?? '', ...(l.ingredient ? { inPrep: l.inPrep ?? false } : {}) });
    const dishModel = (await db.dishes.get(id))! as unknown as Row;
    const lineModel = (await db.dishLines.where('dishId').equals(id).toArray())[0]! as unknown as Row;
    shapes.push(['dishes', dishModel], ['dishLines', lineModel]);
    for (let start = 0; start < otherDishes.length; start += batch) {
      const slice = otherDishes.slice(start, start + batch);
      const dishes = slice.map((d) => ({ ...fieldsOf(dishModel), id: crypto.randomUUID(), name: d.name }));
      dishes.forEach((d, i) => dishId.set(slice[i]!.name, d.id));
      const lines = slice.flatMap((d, i) =>
        d.lines.map((l, order) => ({ ...fieldsOf(lineModel), id: crypto.randomUUID(), aggregateId: dishes[i]!.id, dishId: dishes[i]!.id, target: targetOf(l), state: l.state ?? '', inPrep: l.ingredient ? (l.inPrep ?? false) : null, order })),
      );
      await db.transaction(async (db) => {
        await db.dishes.bulkAdd(await stampNew(db, dishes as never));
        await db.dishLines.bulkAdd(await stampNew(db, lines as never));
      });
    }
  });

  // Menus: the first through the menu module, the rest shaped like it (menu dishes in the menu's aggregate).
  await timed('menus', async () => {
    const [firstMenu, ...otherMenus] = spec.menus ?? [];
    if (!firstMenu) return;
    const id = await createMenu(db, { name: firstMenu.name, classification: 'workplace', kitchenId });
    for (const name of new Set(firstMenu.dishes.map((d) => d.name))) await addMenuDish(db, id, dishId.get(name)!, null);
    const menuModel = (await db.menus.get(id))! as unknown as Row;
    const memberModel = (await db.menuDishes.where('menuId').equals(id).toArray())[0]! as unknown as Row;
    shapes.push(['menus', menuModel], ['menuDishes', memberModel]);
    const menus = otherMenus.map((m) => ({ ...fieldsOf(menuModel), id: crypto.randomUUID(), name: m.name, days: m.days }));
    const members = otherMenus.flatMap((m, i) => [...new Set(m.dishes.map((d) => d.name))].map((name, order) => ({ ...fieldsOf(memberModel), id: crypto.randomUUID(), aggregateId: menus[i]!.id, menuId: menus[i]!.id, dishId: dishId.get(name)!, order, price: m.dishes.find((d) => d.name === name)!.price })));
    await db.transaction(async (db) => {
      await db.menus.bulkAdd(await stampNew(db, menus as never));
      await db.menuDishes.bulkAdd(await stampNew(db, members as never));
    });
  });

  await timed('indexes', () => rebuildIndexesInBatches(db));

  // Checked, not assumed: the deep integrity check, and every record shaped as the real operations shape it.
  await timed('check', async () => {
    const problems = await checkIntegrity(db, { deep: true });
    if (problems.length) throw new Error(`The generated notebook failed its integrity check: ${problems.slice(0, 3).map((p) => `${p.table} ${p.id}: ${p.problem}`).join('; ')}`);
    const shape = (row: Row) => Object.keys(row).sort().join(',');
    for (const [table, model] of [['preparations', template.preparation], ['formulations', template.formulation], ['formulationRevisions', template.revision], ['formulationDrafts', template.draft], ...shapes] as const) {
      const odd = ((await db.table(table).toArray()) as Row[]).find((row) => shape(row) !== shape(model));
      if (odd) throw new Error(`A generated ${table} record isn't shaped as the real operations shape it: ${shape(odd)} ≠ ${shape(model)}`);
    }
  });
  return { kitchenId, timings };
}

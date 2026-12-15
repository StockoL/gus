/**
 * Read-only views for Library reading (S1). Each assembles a page from the
 * records, the walker (src/domain/formulations/walk), the in-force rules and
 * the derived indexes, so every number shown comes from the same code the
 * tests check. Safe inside live queries: nothing here writes.
 */

import { formulationAllergens, dishAllergens, type RecipeAllergens } from '../domain/allergens/recipeAllergens';
import { resolveInForce, type InForce } from '../domain/formulations/inForce';
import { walkFormulation, type FormulationWalk } from '../domain/formulations/walk';
import { resolveScale, type ScaleIntent, type ScaleProblem } from '../domain/scaling/intent';
import type { Weights } from '../domain/scaling/scaling';
import { loadCulinaryDataFor } from './culinary';
import { project } from './projection';
import type { Dish, DishLine, Formulation, FormulationChoice, FormulationRevision, GusDatabase, Ingredient, Kitchen, ListValue, Menu, Product, Source, Supplier } from './schema';

const live = <T extends { deletedAt: string | null }>(rows: T[]) => rows.filter((r) => !r.deletedAt);
// One collator for every sort: localeCompare with a locale builds one per comparison (W5 profile: most of the list's 1 s at 5,000).
const collator = new Intl.Collator('en-GB', { sensitivity: 'base' });
const byName = <T extends { name: string }>(a: T, b: T) => collator.compare(a.name, b.name);

interface IndexItem {
  id: string;
  name: string;
  /** Archived records are listed only when asked for (W5.7), marked. */
  archived: boolean;
}

export interface LibraryIndex {
  preparations: (IndexItem & { formulations: number; type: string | null })[];
  dishes: (IndexItem & { lines: number })[];
  ingredients: (IndexItem & { kind: Ingredient['kind'] })[];
  menus: (IndexItem & { dishes: number })[];
  suppliers: (IndexItem & { products: number })[];
}

/**
 * The Library's lists (W5): preparations, dishes, ingredients, menus and
 * suppliers, archived ones included and marked (the screen shows them only
 * when asked). Collection scalability (F2_PLAN §0.5): each table is read as
 * field projections, not whole rows, and formulations, dish lines, menu dishes
 * and products only for their counts.
 */
export async function libraryIndex(db: GusDatabase): Promise<LibraryIndex> {
  type Named = { name: string; archivedAt: string | null };
  const [preparations, formulations, dishes, dishLines, ingredients, menus, menuDishes, suppliers, products, types] = await Promise.all([
    project<Named & { typeId: string | null }>(db, 'preparations', ['name', 'archivedAt', 'typeId']),
    project<{ preparationId: string; archivedAt: string | null }>(db, 'formulations', ['preparationId', 'archivedAt']),
    project<Named>(db, 'dishes', ['name', 'archivedAt']),
    project<{ dishId: string }>(db, 'dishLines', ['dishId']),
    project<Named & { kind: Ingredient['kind'] }>(db, 'ingredients', ['name', 'archivedAt', 'kind']),
    project<Named>(db, 'menus', ['name', 'archivedAt']),
    project<{ menuId: string }>(db, 'menuDishes', ['menuId']),
    project<Named>(db, 'suppliers', ['name', 'archivedAt']),
    project<{ supplierId: string | null }>(db, 'products', ['supplierId']),
    db.listValues.where('list').equals('preparation-types').toArray(),
  ]);
  const typeName = new Map(live(types).map((v) => [v.id, v.value]));
  const count = <T>(rows: T[], key: (r: T) => string | null) => {
    const m = new Map<string, number>();
    for (const r of rows) {
      const k = key(r);
      if (k) m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  };
  const formulationCounts = count(formulations, (f) => (f.archivedAt ? null : f.preparationId));
  const lineCounts = count(dishLines, (l) => l.dishId);
  const menuCounts = count(menuDishes, (m) => m.menuId);
  const productCounts = count(products, (p) => p.supplierId);
  const item = (r: { id: string } & Named) => ({ id: r.id, name: r.name, archived: Boolean(r.archivedAt) });
  return {
    preparations: preparations.map((p) => ({ ...item(p), formulations: formulationCounts.get(p.id) ?? 0, type: p.typeId ? (typeName.get(p.typeId) ?? null) : null })).sort(byName),
    dishes: dishes.map((d) => ({ ...item(d), lines: lineCounts.get(d.id) ?? 0 })).sort(byName),
    ingredients: ingredients.map((i) => ({ ...item(i), kind: i.kind })).sort(byName),
    menus: menus.map((m) => ({ ...item(m), dishes: menuCounts.get(m.id) ?? 0 })).sort(byName),
    suppliers: suppliers.map((sp) => ({ ...item(sp), products: productCounts.get(sp.id) ?? 0 })).sort(byName),
  };
}

/** A name as references show it: archived records stay resolvable and say so (W5.7). */
export function shownName(name: string, archivedAt: string | null | undefined): string {
  return archivedAt ? `${name} (archived)` : name;
}

/**
 * Names for a picker (W5): id, name and whether archived, read as a
 * projection. Pickers offer archived records only when already chosen.
 */
export async function pickable(db: GusDatabase, table: 'ingredients' | 'preparations' | 'dishes' | 'suppliers' | 'menus'): Promise<IndexItem[]> {
  const rows = await project<{ name: string; archivedAt: string | null }>(db, table, ['name', 'archivedAt']);
  return rows.map((r) => ({ id: r.id, name: r.name, archived: Boolean(r.archivedAt) })).sort(byName);
}

/**
 * What a dish line can name more precisely: an ingredient's products, or a
 * preparation's formulations (to pin one). Archived ones are offered only
 * when already named. Read by index, not whole tables.
 */
export async function lineChoices(db: GusDatabase, target: DishLine['target']): Promise<{ id: string; label: string; archived: boolean }[]> {
  if (target.kind === 'ingredient') {
    const [products, kitchens] = await Promise.all([db.products.where('ingredientId').equals(target.ingredientId).toArray(), db.kitchens.toArray()]);
    const kitchenName = new Map(kitchens.map((k) => [k.id, k.name]));
    return live(products)
      .filter((p) => !p.archivedAt || p.id === target.productId)
      .map((p) => ({ id: p.id, label: [p.brand || 'Unbranded', p.kitchenId ? kitchenName.get(p.kitchenId) : null].filter(Boolean).join(' · '), archived: Boolean(p.archivedAt) }));
  }
  const formulations = live(await db.formulations.where('preparationId').equals(target.preparationId).toArray());
  return formulations
    .filter((f) => f.adoptedRevisionId && (!f.archivedAt || f.id === target.formulationId))
    .map((f) => ({ id: f.id, label: f.name || 'A formulation', archived: Boolean(f.archivedAt) }));
}

export async function kitchensList(db: GusDatabase): Promise<Kitchen[]> {
  return live(await db.kitchens.toArray()).filter((k) => !k.archived).sort(byName);
}

export interface FormulationSummary {
  formulation: Formulation;
  kitchenName: string | null;
  sources: Source[];
  labels: string[];
  revisions: { id: string; number: number; changeKind: FormulationRevision['changeKind']; changeNote: string; adoptedAt: string }[];
}

export interface UsedIn {
  kind: 'formulation' | 'dish';
  id: string;
  name: string;
  preparationId: string | null;
  archived: boolean;
}

/** List values by id, read by key (types, tags, labels, courses): never the whole table. */
async function valuesById(db: GusDatabase, ids: readonly (string | null | undefined)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const rows = wanted.length ? await db.listValues.bulkGet(wanted) : [];
  return new Map(rows.filter((v): v is ListValue => Boolean(v) && !v!.deletedAt).map((v) => [v.id, v.value]));
}

export interface PreparationView {
  preparation: { id: string; name: string; aliases: string[]; type: string | null; typeId: string | null; tags: { id: string; value: string }[]; archivedAt: string | null };
  formulations: FormulationSummary[];
  /** The formulation in force in the current kitchen (or unresolved, with candidates). */
  inForce: InForce;
  /** Who made the choice in force here, when a choice decides it: the chef, or the v7 upgrade (D169). */
  choiceMadeBy: FormulationChoice['madeBy'] | null;
  /** The formulation being read: the one asked for, else the one in force, else the first. */
  reading: FormulationSummary | null;
  revision: FormulationRevision | null;
  isAdoptedRevision: boolean;
  walk: FormulationWalk | null;
  allergens: RecipeAllergens | null;
  usedIn: UsedIn[];
  /** Names for the walker's targets; archived ones say so (W5.7). */
  names: Record<string, string>;
  /** The draft of the formulation being read, if there is one (S2): "Draft not adopted". */
  draft: { updatedAt: string; baseRevisionId: string | null } | null;
  /** The working-quantity intention kept for the formulation being read, and what came of it (F2-S). */
  scale: ScaleView | null;
  /** Recorded weights of the ingredients on the revision's direct lines, for scaling from what the chef has. */
  weights: Record<string, Weights>;
}

/**
 * A kept intention (D174), as applied to the revision being read:
 * - `applied`: the working quantities are at `factor`;
 * - `other-revision`: it was asked of another revision, so the quantities are
 *   shown as written until the chef applies it here (never carried over silently);
 * - `problem`: it can't be worked out on this revision, and why (shown as written).
 */
export type ScaleView =
  | { status: 'applied'; intent: ScaleIntent; factor: number; approximate: boolean }
  | { status: 'other-revision'; intent: ScaleIntent; revisionId: string }
  | { status: 'problem'; intent: ScaleIntent; problem: ScaleProblem };

/** A kept intention: what was asked, of which revision. */
export interface KeptScale {
  intent: ScaleIntent;
  revisionId: string;
}

export async function preparationView(db: GusDatabase, preparationId: string, kitchenId: string | null, options: { formulationId?: string | null; revisionId?: string | null; factor?: number; scaleOf?: (formulationId: string) => KeptScale | null } = {}): Promise<PreparationView | null> {
  const preparation = await db.preparations.get(preparationId);
  if (!preparation || preparation.deletedAt) return null;
  // Only what this preparation reaches, not every table whole (H, §2: the cost no longer grows with the notebook).
  let data = await loadCulinaryDataFor(db, { preparationIds: [preparationId] }, kitchenId ? [kitchenId] : []);
  const own = data.formulations.filter((f) => f.preparationId === preparationId);
  const [kitchens, sources, listValue, revisions, uses] = await Promise.all([
    db.kitchens.toArray(),
    db.sources.bulkGet([...new Set(own.flatMap((f) => f.sourceRefs.map((r) => r.sourceId)))]),
    valuesById(db, [preparation.typeId, ...preparation.tagIds, ...own.flatMap((f) => f.labelIds)]),
    db.formulationRevisions.where('formulationId').anyOf(own.map((f) => f.id)).toArray(),
    db.preparationUses.where('preparationId').equals(preparationId).toArray(),
  ]);
  const kitchenName = new Map(kitchens.map((k) => [k.id, k.name]));
  const sourceById = new Map(sources.filter((s): s is Source => Boolean(s)).map((s) => [s.id, s]));
  const formulations = data.formulations.filter((f) => f.preparationId === preparationId) as Formulation[];
  const summaries: FormulationSummary[] = formulations.map((f) => ({
    formulation: f,
    kitchenName: f.kitchenId ? (kitchenName.get(f.kitchenId) ?? null) : null,
    sources: f.sourceRefs.map((r) => sourceById.get(r.sourceId)).filter((s): s is Source => Boolean(s)),
    labels: f.labelIds.map((id) => listValue.get(id)).filter((v): v is string => Boolean(v)),
    revisions: live(revisions)
      .filter((r) => r.formulationId === f.id)
      .sort((a, b) => b.number - a.number)
      .map((r) => ({ id: r.id, number: r.number, changeKind: r.changeKind, changeNote: r.changeNote, adoptedAt: r.adoptedAt })),
  }));
  const inForce = resolveInForce(preparationId, [kitchenId], data);
  const choice = inForce.status === 'resolved' && inForce.via === 'choice' ? data.choices.find((c) => c.contextId === kitchenId && c.preparationId === preparationId) : undefined;
  const wanted = options.formulationId ?? (inForce.status === 'resolved' ? inForce.formulationId : null);
  const reading = summaries.find((s) => s.formulation.id === wanted) ?? summaries[0] ?? null;
  // Without an adopted revision, the latest is read, marked as not adopted.
  const revisionId = options.revisionId ?? reading?.formulation.adoptedRevisionId ?? reading?.revisions[0]?.id ?? null;
  const revision = revisionId ? (live(revisions).find((r) => r.id === revisionId) ?? null) : null;
  // A revision that isn't adopted (history, or one never adopted) brings what it refers to.
  if (revision && !data.revisions.has(revision.id)) data = await loadCulinaryDataFor(db, { preparationIds: [preparationId], revisions: [revision] }, kitchenId ? [kitchenId] : []);
  // Working quantities (F2-S): the kept intention, resolved only against the revision it was asked of.
  const weights: Record<string, Weights> = {};
  for (const line of revision?.content.groups.flatMap((g) => g.lines) ?? []) {
    const i = line.target.kind === 'ingredient' ? data.ingredients.get(line.target.ingredientId) : undefined;
    if (i) weights[i.id] = { density: i.density, unitWeights: i.unitWeights };
  }
  let factor = options.factor ?? 1;
  let scale: ScaleView | null = null;
  const kept = reading && revision ? (options.scaleOf?.(reading.formulation.id) ?? null) : null;
  if (kept && revision) {
    if (kept.revisionId !== revision.id) scale = { status: 'other-revision', intent: kept.intent, revisionId: kept.revisionId };
    else {
      const result = resolveScale(kept.intent, {
        lines: revision.content.groups.flatMap((g) => g.lines),
        yield: revision.yield,
        weightsOf: (line) => (line.target.kind === 'ingredient' ? (weights[line.target.ingredientId] ?? {}) : {}),
      });
      if (result.ok) {
        factor = result.factor;
        scale = { status: 'applied', intent: kept.intent, factor: result.factor, approximate: result.approximate };
      } else scale = { status: 'problem', intent: kept.intent, problem: result.problem };
    }
  }
  const walk = reading && revision ? walkFormulation(reading.formulation.id, [kitchenId], data, { factor, revisionId: revision.id }) : null;
  const allergens = reading && revision ? formulationAllergens(reading.formulation.id, kitchenId, data, revision.id) : null;

  const names: Record<string, string> = {};
  for (const [id, p] of data.preparations) names[id] = shownName(p.name, p.archivedAt);
  for (const [id, i] of data.ingredients) names[id] = shownName(i.name, i.archivedAt);

  // What uses it: read by key (they're above it, not reached from it).
  const [dishes, owners] = await Promise.all([db.dishes.bulkGet(uses.filter((u) => u.ownerKind === 'dish').map((u) => u.ownerId)), db.formulations.bulkGet(uses.filter((u) => u.ownerKind === 'formulation').map((u) => u.ownerId))]);
  const ownerPreparations = await db.preparations.bulkGet([...new Set(owners.filter(Boolean).map((f) => f!.preparationId))]);
  const usedIn = usesNamed(uses, dishes, owners, ownerPreparations);
  return {
    preparation: {
      id: preparation.id,
      name: preparation.name,
      aliases: preparation.aliases,
      type: preparation.typeId ? (listValue.get(preparation.typeId) ?? null) : null,
      typeId: preparation.typeId,
      tags: preparation.tagIds.flatMap((id) => (listValue.has(id) ? [{ id, value: listValue.get(id)! }] : [])),
      archivedAt: preparation.archivedAt,
    },
    formulations: summaries,
    inForce,
    choiceMadeBy: choice?.madeBy ?? null,
    reading,
    revision,
    isAdoptedRevision: Boolean(revision && reading && revision.id === reading.formulation.adoptedRevisionId),
    walk,
    allergens,
    usedIn,
    names,
    draft: reading ? await draftSummary(db, reading.formulation.id) : null,
    scale,
    weights,
  };
}

export interface DishLineView extends DishLine {
  name: string;
  /** The ingredient or preparation it names is archived (it still resolves, W5.7). */
  archived: boolean;
  /** Ingredient lines: the product named, if any. */
  productName: string | null;
  /** Preparation lines pinned to a formulation: its name. */
  pinnedName: string | null;
}

export interface DishView {
  dish: Dish;
  kitchenName: string | null;
  lines: DishLineView[];
  allergens: RecipeAllergens;
  tags: { id: string; value: string }[];
  /** Menus it is on, archived ones marked (an archived dish stays on its menus). */
  menus: { id: string; name: string; archived: boolean }[];
  /** The plating photo's content hash, for showing it. */
  platingPhotoHash: string | null;
}

export async function dishView(db: GusDatabase, dishId: string, kitchenId: string | null): Promise<DishView | null> {
  const dish = await db.dishes.get(dishId);
  if (!dish || dish.deletedAt) return null;
  const lines = live(await db.dishLines.where('dishId').equals(dishId).toArray()).sort((a, b) => a.order - b.order);
  // Only what the dish's lines reach, not the whole notebook.
  const allergenKitchen = kitchenId ?? dish.kitchenId;
  const data = await loadCulinaryDataFor(
    db,
    {
      preparationIds: lines.flatMap((l) => (l.target.kind === 'preparation' ? [l.target.preparationId] : [])),
      ingredientIds: lines.flatMap((l) => (l.target.kind === 'ingredient' ? [l.target.ingredientId] : [])),
    },
    allergenKitchen ? [allergenKitchen] : [],
  );
  const [kitchen, tags, onMenus, photo, pinned] = await Promise.all([
    dish.kitchenId ? db.kitchens.get(dish.kitchenId) : Promise.resolve(undefined),
    valuesById(db, dish.tagIds),
    db.menuDishes.where('dishId').equals(dishId).toArray(),
    dish.platingPhotoId ? db.mediaRecords.get(dish.platingPhotoId) : Promise.resolve(undefined),
    db.formulations.bulkGet(lines.flatMap((l) => (l.target.kind === 'preparation' && l.target.formulationId ? [l.target.formulationId] : []))),
  ]);
  const menus = await db.menus.bulkGet([...new Set(live(onMenus).map((m) => m.menuId))]);
  const pinnedName = new Map(pinned.filter(Boolean).map((f) => [f!.id, shownName(f!.name || 'A formulation', f!.archivedAt)]));
  const view = (l: DishLine): DishLineView => {
    const t = l.target;
    if (t.kind === 'ingredient') {
      const i = data.ingredients.get(t.ingredientId);
      const product = t.productId ? data.products.find((p) => p.id === t.productId) : undefined;
      return { ...l, name: i?.name ?? 'Missing', archived: Boolean(i?.archivedAt), productName: product ? shownName(product.brand || 'Unbranded', product.archivedAt) : null, pinnedName: null };
    }
    const p = data.preparations.get(t.preparationId);
    return { ...l, name: p?.name ?? 'Missing', archived: Boolean(p?.archivedAt), productName: null, pinnedName: t.formulationId ? (pinnedName.get(t.formulationId) ?? 'A formulation') : null };
  };
  return {
    dish,
    kitchenName: kitchen?.name ?? null,
    lines: lines.map(view),
    allergens: dishAllergens(dish, lines, allergenKitchen, data),
    tags: dish.tagIds.flatMap((id) => (tags.has(id) ? [{ id, value: tags.get(id)! }] : [])),
    menus: menus.filter((m): m is NonNullable<typeof m> => Boolean(m) && !m!.deletedAt).map((m) => ({ id: m.id, name: m.name, archived: Boolean(m.archivedAt) })),
    platingPhotoHash: photo && !photo.deletedAt ? photo.blobHash : null,
  };
}

export interface ProductView extends Product {
  kitchenName: string | null;
  supplierName: string | null;
  supplierArchived: boolean;
}

export interface IngredientView {
  ingredient: Ingredient;
  /** Its products, archived ones included (they stay resolvable where named). */
  products: ProductView[];
  usedIn: UsedIn[];
}

/** The ingredient page: its products and what uses it, read by key (no whole tables). */
export async function ingredientView(db: GusDatabase, ingredientId: string): Promise<IngredientView | null> {
  const ingredient = await db.ingredients.get(ingredientId);
  if (!ingredient || ingredient.deletedAt) return null;
  const [products, kitchens, uses] = await Promise.all([
    db.products.where('ingredientId').equals(ingredientId).toArray(),
    db.kitchens.toArray(),
    db.ingredientUses.where('ingredientId').equals(ingredientId).toArray(),
  ]);
  const [suppliers, dishes, owners] = await Promise.all([
    db.suppliers.bulkGet([...new Set(live(products).flatMap((p) => (p.supplierId ? [p.supplierId] : [])))]),
    db.dishes.bulkGet(uses.filter((u) => u.ownerKind === 'dish').map((u) => u.ownerId)),
    db.formulations.bulkGet(uses.filter((u) => u.ownerKind === 'formulation').map((u) => u.ownerId)),
  ]);
  const ownerPreparations = await db.preparations.bulkGet([...new Set(owners.filter(Boolean).map((f) => f!.preparationId))]);
  const kitchenName = new Map(kitchens.map((k) => [k.id, k.name]));
  const supplierById = new Map(suppliers.filter(Boolean).map((sp) => [sp!.id, sp!]));
  return {
    ingredient,
    products: live(products).map((p) => {
      const sp = p.supplierId ? supplierById.get(p.supplierId) : undefined;
      return { ...p, kitchenName: p.kitchenId ? (kitchenName.get(p.kitchenId) ?? null) : null, supplierName: sp?.name ?? null, supplierArchived: Boolean(sp?.archivedAt) };
    }),
    usedIn: usesNamed(uses, dishes, owners, ownerPreparations),
  };
}

export interface MenuView {
  menu: Menu;
  kitchenName: string | null;
  type: string | null;
  /** Its dishes in order, grouped by course in the order the courses' list gives. */
  courses: { courseId: string | null; name: string; dishes: { menuDishId: string; dishId: string; name: string; archived: boolean; assignments: number }[] }[];
  /** The courses list, for choosing one. */
  courseChoices: { id: string; value: string }[];
  /** Section assignments kept for F5 (read-only). */
  assignments: number;
}

export async function menuView(db: GusDatabase, menuId: string): Promise<MenuView | null> {
  const menu = await db.menus.get(menuId);
  if (!menu || menu.deletedAt) return null;
  const members = live(await db.menuDishes.where('menuId').equals(menuId).toArray()).sort((a, b) => a.order - b.order);
  const [dishes, kitchen, type, courses, assignments] = await Promise.all([
    db.dishes.bulkGet(members.map((m) => m.dishId)),
    menu.kitchenId ? db.kitchens.get(menu.kitchenId) : Promise.resolve(undefined),
    valuesById(db, [menu.typeId]),
    db.listValues.where('list').equals('courses').toArray(),
    members.length ? db.menuSectionAssignments.where('menuDishId').anyOf(members.map((m) => m.id)).toArray() : Promise.resolve([]),
  ]);
  const courseList = live(courses).sort((a, b) => a.order - b.order);
  const assigned = new Map<string, number>();
  for (const a of live(assignments)) assigned.set(a.menuDishId, (assigned.get(a.menuDishId) ?? 0) + 1);
  const groups = new Map<string | null, MenuView['courses'][number]>();
  const order = [...courseList.map((c) => c.id as string | null), null];
  for (const id of order) groups.set(id, { courseId: id, name: id ? courseList.find((c) => c.id === id)!.value : courseList.length ? 'No course' : 'Dishes', dishes: [] });
  members.forEach((m, i) => {
    const d = dishes[i];
    const key = m.courseId && groups.has(m.courseId) ? m.courseId : null;
    groups.get(key)!.dishes.push({ menuDishId: m.id, dishId: m.dishId, name: d?.name ?? 'A dish', archived: Boolean(d?.archivedAt), assignments: assigned.get(m.id) ?? 0 });
  });
  return {
    menu,
    kitchenName: kitchen?.name ?? null,
    type: menu.typeId ? (type.get(menu.typeId) ?? null) : null,
    courses: [...groups.values()].filter((g) => g.dishes.length > 0),
    courseChoices: courseList.filter((c) => !c.hidden).map((c) => ({ id: c.id, value: c.value })),
    assignments: live(assignments).length,
  };
}

export interface SupplierView {
  supplier: Supplier;
  kitchenName: string | null;
  products: { id: string; brand: string; ingredientId: string; ingredientName: string; archived: boolean }[];
}

/** A supplier and the products that name it (products have no supplier index: read as field projections). */
export async function supplierView(db: GusDatabase, supplierId: string): Promise<SupplierView | null> {
  const supplier = await db.suppliers.get(supplierId);
  if (!supplier || supplier.deletedAt) return null;
  const products = (await project<{ supplierId: string | null; ingredientId: string; brand: string; archivedAt: string | null }>(db, 'products', ['supplierId', 'ingredientId', 'brand', 'archivedAt'])).filter((p) => p.supplierId === supplierId);
  const [ingredients, kitchen] = await Promise.all([db.ingredients.bulkGet([...new Set(products.map((p) => p.ingredientId))]), supplier.kitchenId ? db.kitchens.get(supplier.kitchenId) : Promise.resolve(undefined)]);
  const ingredientName = new Map(ingredients.filter(Boolean).map((i) => [i!.id, shownName(i!.name, i!.archivedAt)]));
  return {
    supplier,
    kitchenName: kitchen?.name ?? null,
    products: products.map((p) => ({ id: p.id, brand: p.brand || 'Unbranded', ingredientId: p.ingredientId, ingredientName: ingredientName.get(p.ingredientId) ?? 'An ingredient', archived: Boolean(p.archivedAt) })).sort((a, b) => a.ingredientName.localeCompare(b.ingredientName, 'en-GB')),
  };
}

/** "Used in", named: owners read by key; archived owners marked. */
export function usesNamed(
  uses: readonly { ownerKind: 'formulation' | 'dish'; ownerId: string }[],
  dishes: readonly (Dish | undefined)[],
  owners: readonly (Formulation | undefined)[],
  ownerPreparations: readonly ({ id: string; name: string; archivedAt: string | null } | undefined)[],
): UsedIn[] {
  const dishById = new Map(dishes.filter(Boolean).map((d) => [d!.id, d!]));
  const ownerById = new Map(owners.filter(Boolean).map((f) => [f!.id, f!]));
  const preparationById = new Map(ownerPreparations.filter(Boolean).map((p) => [p!.id, p!]));
  return uses.map((u) => {
    if (u.ownerKind === 'dish') {
      const d = dishById.get(u.ownerId);
      return { kind: 'dish' as const, id: u.ownerId, name: d?.name ?? 'A dish', preparationId: null, archived: Boolean(d?.archivedAt) };
    }
    const f = ownerById.get(u.ownerId);
    const p = f ? preparationById.get(f.preparationId) : undefined;
    return { kind: 'formulation' as const, id: u.ownerId, name: p?.name ?? 'A preparation', preparationId: f?.preparationId ?? null, archived: Boolean(p?.archivedAt || f?.archivedAt) };
  });
}

async function draftSummary(db: GusDatabase, formulationId: string): Promise<PreparationView['draft']> {
  const draft = await db.formulationDrafts.get(formulationId);
  return draft && !draft.deletedAt ? { updatedAt: draft.updatedAt, baseRevisionId: draft.baseRevisionId } : null;
}

/**
 * Read-only views for Library reading (S1). Each assembles a page from the
 * records, the walker (src/domain/formulations/walk), the in-force rules and
 * the derived indexes, so every number shown comes from the same code the
 * tests check. Safe inside live queries: nothing here writes.
 */

import { formulationAllergens, dishAllergens, type RecipeAllergens } from '../domain/allergens/recipeAllergens';
import { resolveInForce, type InForce } from '../domain/formulations/inForce';
import { walkFormulation, type FormulationWalk } from '../domain/formulations/walk';
import { loadCulinaryDataFor } from './culinary';
import type { Dish, DishLine, Formulation, FormulationChoice, FormulationRevision, GusDatabase, Ingredient, Kitchen, ListValue, Product, Source } from './schema';

const live = <T extends { deletedAt: string | null }>(rows: T[]) => rows.filter((r) => !r.deletedAt);
const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, 'en-GB', { sensitivity: 'base' });

export interface LibraryIndex {
  preparations: { id: string; name: string; formulations: number; type: string | null }[];
  dishes: { id: string; name: string; lines: number }[];
  ingredients: { id: string; name: string; kind: Ingredient['kind'] }[];
}

export async function libraryIndex(db: GusDatabase): Promise<LibraryIndex> {
  const [preparations, formulations, dishes, dishLines, ingredients, lists] = await Promise.all([
    db.preparations.toArray(),
    db.formulations.toArray(),
    db.dishes.toArray(),
    db.dishLines.toArray(),
    db.ingredients.toArray(),
    db.listValues.toArray(),
  ]);
  const types = new Map(live(lists).map((v) => [v.id, v.value]));
  const counts = new Map<string, number>();
  for (const f of live(formulations)) if (!f.archivedAt) counts.set(f.preparationId, (counts.get(f.preparationId) ?? 0) + 1);
  const lineCounts = new Map<string, number>();
  for (const l of live(dishLines)) lineCounts.set(l.dishId, (lineCounts.get(l.dishId) ?? 0) + 1);
  return {
    preparations: live(preparations).filter((p) => !p.archivedAt).map((p) => ({ id: p.id, name: p.name, formulations: counts.get(p.id) ?? 0, type: p.typeId ? (types.get(p.typeId) ?? null) : null })).sort(byName),
    dishes: live(dishes).map((d) => ({ id: d.id, name: d.name, lines: lineCounts.get(d.id) ?? 0 })).sort(byName),
    ingredients: live(ingredients).map((i) => ({ id: i.id, name: i.name, kind: i.kind })).sort(byName),
  };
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

export interface PreparationView {
  preparation: { id: string; name: string; aliases: string[]; type: string | null };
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
  usedIn: { kind: 'formulation' | 'dish'; id: string; name: string; preparationId: string | null }[];
  /** Names for the walker's targets. */
  names: Record<string, string>;
  /** The draft of the formulation being read, if there is one (S2): "Draft not adopted". */
  draft: { updatedAt: string; baseRevisionId: string | null } | null;
}

export async function preparationView(db: GusDatabase, preparationId: string, kitchenId: string | null, options: { formulationId?: string | null; revisionId?: string | null; factor?: number } = {}): Promise<PreparationView | null> {
  const preparation = await db.preparations.get(preparationId);
  if (!preparation || preparation.deletedAt) return null;
  // Only what this preparation reaches, not every table whole (H, §2: the cost no longer grows with the notebook).
  let data = await loadCulinaryDataFor(db, { preparationIds: [preparationId] }, kitchenId ? [kitchenId] : []);
  const own = data.formulations.filter((f) => f.preparationId === preparationId);
  const [kitchens, sources, lists, revisions, uses] = await Promise.all([
    db.kitchens.toArray(),
    db.sources.bulkGet([...new Set(own.flatMap((f) => f.sourceRefs.map((r) => r.sourceId)))]),
    db.listValues.toArray(),
    db.formulationRevisions.where('formulationId').anyOf(own.map((f) => f.id)).toArray(),
    db.preparationUses.where('preparationId').equals(preparationId).toArray(),
  ]);
  const kitchenName = new Map(kitchens.map((k) => [k.id, k.name]));
  const sourceById = new Map(sources.filter((s): s is Source => Boolean(s)).map((s) => [s.id, s]));
  const listValue = new Map((lists as ListValue[]).map((v) => [v.id, v.value]));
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
  const walk = reading && revision ? walkFormulation(reading.formulation.id, [kitchenId], data, { factor: options.factor ?? 1, revisionId: revision.id }) : null;
  const allergens = reading && revision ? formulationAllergens(reading.formulation.id, kitchenId, data, revision.id) : null;

  const names: Record<string, string> = {};
  for (const [id, p] of data.preparations) names[id] = p.name;
  for (const [id, i] of data.ingredients) names[id] = i.name;

  // What uses it: read by key (they're above it, not reached from it).
  const [dishes, owners] = await Promise.all([db.dishes.bulkGet(uses.filter((u) => u.ownerKind === 'dish').map((u) => u.ownerId)), db.formulations.bulkGet(uses.filter((u) => u.ownerKind === 'formulation').map((u) => u.ownerId))]);
  const ownerPreparations = await db.preparations.bulkGet([...new Set(owners.filter(Boolean).map((f) => f!.preparationId))]);
  const dishName = new Map(dishes.filter(Boolean).map((d) => [d!.id, d!.name]));
  const ownerById = new Map(owners.filter(Boolean).map((f) => [f!.id, f!]));
  const preparationName = new Map(ownerPreparations.filter(Boolean).map((p) => [p!.id, p!.name]));
  const usedIn = uses.map((u) => {
    if (u.ownerKind === 'dish') return { kind: 'dish' as const, id: u.ownerId, name: dishName.get(u.ownerId) ?? 'A dish', preparationId: null };
    const f = ownerById.get(u.ownerId);
    return { kind: 'formulation' as const, id: u.ownerId, name: (f && preparationName.get(f.preparationId)) ?? 'A preparation', preparationId: f?.preparationId ?? null };
  });
  return {
    preparation: { id: preparation.id, name: preparation.name, aliases: preparation.aliases, type: preparation.typeId ? (listValue.get(preparation.typeId) ?? null) : null },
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
  };
}

export interface DishView {
  dish: Dish;
  kitchenName: string | null;
  lines: (DishLine & { name: string })[];
  allergens: RecipeAllergens;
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
  const kitchen = dish.kitchenId ? await db.kitchens.get(dish.kitchenId) : undefined;
  const name = (l: DishLine) => (l.target.kind === 'ingredient' ? data.ingredients.get(l.target.ingredientId)?.name : data.preparations.get(l.target.preparationId)?.name) ?? 'Missing';
  return { dish, kitchenName: kitchen?.name ?? null, lines: lines.map((l) => ({ ...l, name: name(l) })), allergens: dishAllergens(dish, lines, allergenKitchen, data) };
}

export interface IngredientView {
  ingredient: Ingredient;
  products: (Product & { kitchenName: string | null })[];
  usedIn: { kind: 'formulation' | 'dish'; id: string; name: string; preparationId: string | null }[];
}

export async function ingredientView(db: GusDatabase, ingredientId: string): Promise<IngredientView | null> {
  const ingredient = await db.ingredients.get(ingredientId);
  if (!ingredient || ingredient.deletedAt) return null;
  const [products, kitchens, uses, formulations, preparations, dishes] = await Promise.all([
    db.products.where('ingredientId').equals(ingredientId).toArray(),
    db.kitchens.toArray(),
    db.ingredientUses.where('ingredientId').equals(ingredientId).toArray(),
    db.formulations.toArray(),
    db.preparations.toArray(),
    db.dishes.toArray(),
  ]);
  const kitchenName = new Map(kitchens.map((k) => [k.id, k.name]));
  const prepOf = new Map(formulations.map((f) => [f.id, f.preparationId]));
  const prepName = new Map(preparations.map((p) => [p.id, p.name]));
  const dishName = new Map(dishes.map((d) => [d.id, d.name]));
  return {
    ingredient,
    products: live(products).map((p) => ({ ...p, kitchenName: p.kitchenId ? (kitchenName.get(p.kitchenId) ?? null) : null })),
    usedIn: uses.map((u) =>
      u.ownerKind === 'dish'
        ? { kind: 'dish' as const, id: u.ownerId, name: dishName.get(u.ownerId) ?? 'A dish', preparationId: null }
        : { kind: 'formulation' as const, id: u.ownerId, name: prepName.get(prepOf.get(u.ownerId) ?? '') ?? 'A preparation', preparationId: prepOf.get(u.ownerId) ?? null },
    ),
  };
}

async function draftSummary(db: GusDatabase, formulationId: string): Promise<PreparationView['draft']> {
  const draft = await db.formulationDrafts.get(formulationId);
  return draft && !draft.deletedAt ? { updatedAt: draft.updatedAt, baseRevisionId: draft.baseRevisionId } : null;
}

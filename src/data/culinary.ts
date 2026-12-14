/**
 * The culinary core in the database (S1): loading what the walker reads, and
 * the one write S1's reading screens make, the deliberate choice of the
 * formulation in force ("Use this one in [kitchen]", D100). S2 adds the
 * metadata edits ("About this formulation"); drafts and adoption are in
 * drafts.ts and src/app/formulations.
 */

import { culinaryData, type CulinaryData } from '../domain/formulations/walk';
import { isOperational } from '../domain/formulations/inForce';
import { capitalise, findByName } from '../domain/ingredients/names';
import { isAllergenCode } from '../domain/allergens/allergens';
import { checkListValues, LISTS } from './lists';
import { loosen, type LooseningAssertion, type Restriction } from '../domain/restriction/restriction';
import { createRecord, tombstone, updateRecord } from './records';
import type { Formulation, FormulationChoice, GusDatabase, Ingredient, Preparation, Product } from './schema';
import type { FormulationContent, FormulationRevision as RevisionContent } from '../domain/culinary/types';

const live = <T extends { deletedAt: string | null }>(rows: T[]) => rows.filter((r) => !r.deletedAt);

/** Everything the walker reads, from the live records. Read-only (safe in a live query). */
export async function loadCulinaryData(db: GusDatabase): Promise<CulinaryData> {
  const [preparations, formulations, revisions, choices, ingredients, products] = await Promise.all([
    db.preparations.toArray(),
    db.formulations.toArray(),
    db.formulationRevisions.toArray(),
    db.formulationChoices.toArray(),
    db.ingredients.toArray(),
    db.products.toArray(),
  ]);
  return culinaryData({
    preparations: live(preparations),
    formulations: live(formulations),
    revisions: live(revisions),
    choices: live(choices),
    ingredients: live(ingredients),
    products: live(products),
  });
}

/** The tables `loadCulinaryData` reads whole. */
const CULINARY_TABLES = ['preparations', 'formulations', 'formulationRevisions', 'formulationChoices', 'ingredients', 'products'] as const;

/** What a revision's content refers to: ingredients and products, preparations, pinned formulations. */
export function contentReferences(content: FormulationContent): { ingredientIds: string[]; productIds: string[]; preparationIds: string[]; formulationIds: string[] } {
  const out = { ingredientIds: new Set<string>(), productIds: new Set<string>(), preparationIds: new Set<string>(), formulationIds: new Set<string>() };
  for (const group of content.groups)
    for (const line of group.lines) {
      const t = line.target;
      if (t.kind === 'ingredient') {
        out.ingredientIds.add(t.ingredientId);
        if (t.productId) out.productIds.add(t.productId);
      } else if (t.kind === 'preparation') {
        out.preparationIds.add(t.preparationId);
        if (t.formulationId) out.formulationIds.add(t.formulationId);
      }
    }
  return { ingredientIds: [...out.ingredientIds], productIds: [...out.productIds], preparationIds: [...out.preparationIds], formulationIds: [...out.formulationIds] };
}

/**
 * What the walker reads for the given preparations and revisions, and nothing
 * it can't reach (H, §2): instead of every table whole (`loadCulinaryData`),
 * the records reachable from them, read by key and index. For each preparation
 * reached: the preparation, all its formulations, their adopted revisions and
 * the choices for it in the kitchens given; for each revision: the ingredients
 * and products its lines name, and the preparations and pinned formulations
 * they use, followed until nothing new is reached. Everything the walk, the
 * formulation in force (any of `kitchenIds`), allergens and costing can touch
 * from the roots is there, because they only ever follow those references.
 *
 * In a transaction the whole-table preconditions `loadCulinaryData` records
 * are recorded too (`Table.watch`), so a commit that depended on this is
 * refused on exactly the same concurrent changes as before.
 */
export async function loadCulinaryDataFor(db: GusDatabase, roots: { preparationIds?: readonly string[]; revisions?: readonly RevisionContent[]; ingredientIds?: readonly string[] }, kitchenIds: readonly string[]): Promise<CulinaryData> {
  for (const table of CULINARY_TABLES) await db.table(table).watch();
  const preparations = new Map<string, Preparation>();
  const formulations = new Map<string, Formulation>();
  // Roots may be unsaved (a draft's preview): plain revision content, not records.
  const revisions = new Map<string, RevisionContent>();
  const choices: FormulationChoice[] = [];
  const ingredientIds = new Set<string>();
  const productIds = new Set<string>();
  const ingredients = new Map<string, Ingredient>();
  const products = new Map<string, Product>();

  let pending = new Set(roots.preparationIds ?? []);
  const pinned = new Set<string>();
  const follow = (content: FormulationContent) => {
    const refs = contentReferences(content);
    refs.ingredientIds.forEach((id) => ingredientIds.add(id));
    refs.productIds.forEach((id) => productIds.add(id));
    for (const id of refs.preparationIds) if (!preparations.has(id)) pending.add(id);
    for (const id of refs.formulationIds) if (!formulations.has(id)) pinned.add(id);
  };
  (roots.ingredientIds ?? []).forEach((id) => ingredientIds.add(id));
  for (const r of roots.revisions ?? []) {
    revisions.set(r.id, r);
    follow(r.content);
  }

  while (pending.size || pinned.size) {
    // Pinned formulations bring their own preparation (and so its other formulations).
    for (const f of await db.formulations.bulkGet([...pinned])) if (f && !preparations.has(f.preparationId)) pending.add(f.preparationId);
    pinned.clear();
    const ids = [...pending].filter((id) => !preparations.has(id));
    pending = new Set();
    if (!ids.length) break;
    for (const p of await db.preparations.bulkGet(ids)) if (p && !p.deletedAt) preparations.set(p.id, p);
    // Missing or deleted ones stay out, as `loadCulinaryData` leaves them out: the walk says "missing".
    for (const id of ids) if (!preparations.has(id)) preparations.set(id, undefined as unknown as Preparation);
    const own = live(await db.formulations.where('preparationId').anyOf(ids).toArray());
    own.forEach((f) => formulations.set(f.id, f));
    if (kitchenIds.length) choices.push(...live(await db.formulationChoices.where('[contextId+preparationId]').anyOf(kitchenIds.flatMap((k) => ids.map((p) => [k, p]))).toArray()));
    const wanted = own.map((f) => f.adoptedRevisionId).filter((id): id is string => Boolean(id) && !revisions.has(id!));
    for (const r of await db.formulationRevisions.bulkGet(wanted)) {
      if (!r || r.deletedAt) continue;
      revisions.set(r.id, r);
      follow(r.content);
    }
  }
  for (const i of await db.ingredients.bulkGet([...ingredientIds])) if (i && !i.deletedAt) ingredients.set(i.id, i);
  // Products by the ingredients they're for (the kitchen's only product of an ingredient is used), and those named.
  if (ingredientIds.size) for (const p of live(await db.products.where('ingredientId').anyOf([...ingredientIds]).toArray())) products.set(p.id, p);
  for (const p of await db.products.bulkGet([...productIds].filter((id) => !products.has(id)))) if (p && !p.deletedAt) products.set(p.id, p);

  return culinaryData({
    preparations: [...preparations.values()].filter(Boolean),
    formulations: [...formulations.values()],
    revisions: [...revisions.values()],
    choices,
    ingredients: [...ingredients.values()],
    products: [...products.values()],
  });
}

export class ChoiceError extends Error {}

/**
 * "Use this one in [kitchen]": the chef's explicit choice of the formulation
 * in force for a preparation in a kitchen. One choice per kitchen and
 * preparation; choosing again replaces it as a new change in the same record.
 */
export async function chooseFormulation(db: GusDatabase, kitchenId: string, preparationId: string, formulationId: string): Promise<void> {
  await db.transaction(async (db) => {
    const formulation = await db.formulations.get(formulationId);
    if (!formulation || formulation.deletedAt || formulation.preparationId !== preparationId) throw new ChoiceError('That formulation isn’t one of this preparation’s.');
    // Choosing for operational use needs an adopted revision; reading or developing doesn't (D100, D-2).
    if (!isOperational(formulation)) throw new ChoiceError(formulation.archivedAt ? 'That formulation is archived.' : 'That formulation has no adopted revision yet, so it can’t be used in a kitchen.');
    const existing = (await db.formulationChoices.where('[contextId+preparationId]').equals([kitchenId, preparationId]).toArray()).find((c) => !c.deletedAt);
    const chosenAt = new Date().toISOString();
    if (existing) await updateRecord<FormulationChoice>(db, 'formulationChoices', existing.id, { formulationId, chosenAt, madeBy: 'chef' });
    else await createRecord<FormulationChoice>(db, 'formulationChoices', { contextKind: 'kitchen', contextId: kitchenId, preparationId, formulationId, chosenAt, madeBy: 'chef' });
  });
}

/** Removes the explicit choice, so the rules (or "unresolved") apply again. */
export async function clearFormulationChoice(db: GusDatabase, kitchenId: string, preparationId: string): Promise<void> {
  // Read and cleared in one transaction (F2 W1): the choice cleared is the one there at the commit.
  await db.transaction(async (db) => {
    const existing = (await db.formulationChoices.where('[contextId+preparationId]').equals([kitchenId, preparationId]).toArray()).find((c) => !c.deletedAt);
    if (existing) await tombstone(db, 'formulationChoices', existing.id);
  });
}


/**
 * Records whether a formulation is part of the chef's personal practice (D123):
 * yes, no, or not recorded. Editable metadata: an ordinary record change (its
 * version vector moves, for synchronisation), never a new revision and never a
 * re-adoption. It changes no restriction and grants no disclosure. The editing
 * control arrives with S2's editors.
 */
export async function setPersonalPractice(db: GusDatabase, formulationId: string, value: boolean | null): Promise<void> {
  await db.transaction(async (db) => {
    const formulation = await db.formulations.get(formulationId);
    if (!formulation || formulation.deletedAt) throw new ChoiceError('That formulation no longer exists.');
    if (formulation.personalPractice !== value) await updateRecord<Formulation>(db, 'formulations', formulationId, { personalPractice: value });
  });
}

// ─── S2: editing what's about a formulation (metadata, never a revision) ──

/** The fields "About this formulation" edits directly. Changing them makes no revision (D123). */
export interface FormulationAbout {
  name: string;
  note: string;
  development: Formulation['development'];
  personalPractice: Formulation['personalPractice'];
  kitchenId: string | null;
  labelIds: string[];
  batchLimit: Formulation['batchLimit'];
}

/**
 * Changes a formulation's metadata. Each dimension is independent (§4.2): none
 * of these changes the restriction, and the restriction changes none of them.
 */
export async function updateFormulationAbout(db: GusDatabase, formulationId: string, changes: Partial<FormulationAbout>): Promise<void> {
  await db.transaction(async (db) => {
    const formulation = await db.formulations.get(formulationId);
    if (!formulation || formulation.deletedAt) throw new ChoiceError('That formulation no longer exists.');
    if (changes.kitchenId) {
      const kitchen = await db.kitchens.get(changes.kitchenId);
      if (!kitchen || kitchen.deletedAt) throw new ChoiceError('That kitchen no longer exists.');
    }
    const clean = { ...changes, ...(changes.name !== undefined ? { name: changes.name.trim() } : {}) };
    const changed = Object.entries(clean).some(([key, value]) => JSON.stringify(formulation[key as keyof Formulation]) !== JSON.stringify(value));
    if (changed) await updateRecord<Formulation>(db, 'formulations', formulationId, clean);
  });
}

/**
 * Changes a formulation's disclosure restriction (§7.4, D112, D130). Tightening
 * needs nothing. Loosening needs the chef's recorded assertion, which is stored
 * with the formulation; it grants no ownership, rights or personal practice.
 */
export async function setFormulationRestriction(db: GusDatabase, formulationId: string, requested: Restriction, assertion: LooseningAssertion | null): Promise<void> {
  await db.transaction(async (db) => {
    const formulation = await db.formulations.get(formulationId);
    if (!formulation || formulation.deletedAt) throw new ChoiceError('That formulation no longer exists.');
    if (formulation.restriction === requested) return;
    const result = loosen(formulation.restriction, requested, assertion);
    await updateRecord<Formulation>(db, 'formulations', formulationId, { restriction: result.restriction, restrictionAssertion: result.assertion });
  });
}

/** A preparation's own details (W5.1): name, other names, type and tags. Type and tags are list values. */
export async function updatePreparation(db: GusDatabase, preparationId: string, changes: { name?: string; aliases?: string[]; typeId?: string | null; tagIds?: string[] }): Promise<void> {
  const name = changes.name?.trim();
  if (changes.name !== undefined && !name) throw new ChoiceError('A preparation needs a name.');
  await db.transaction(async (db) => {
    const preparation = await db.preparations.get(preparationId);
    if (!preparation || preparation.deletedAt) throw new ChoiceError('That preparation no longer exists.');
    if (changes.typeId) await checkListValues(db, LISTS.preparationTypes, [changes.typeId]);
    if (changes.tagIds) await checkListValues(db, LISTS.tags, changes.tagIds);
    const next = {
      ...(name ? { name } : {}),
      ...(changes.aliases ? { aliases: cleanNames(changes.aliases) } : {}),
      ...(changes.typeId !== undefined ? { typeId: changes.typeId } : {}),
      ...(changes.tagIds ? { tagIds: [...new Set(changes.tagIds)] } : {}),
    };
    if (Object.entries(next).some(([key, value]) => JSON.stringify(preparation[key as keyof Preparation]) !== JSON.stringify(value))) await updateRecord<Preparation>(db, 'preparations', preparationId, next);
  });
}

const cleanNames = (names: readonly string[]) => [...new Set(names.map((a) => a.trim()).filter(Boolean))];

/**
 * Makes an ingredient record from a name, when the chef asks to ("Add as an
 * ingredient", or New ingredient in the Library). Never done automatically:
 * unresolved text stays unresolved. Returns the existing one when the name
 * already matches one in use; an archived one with that name is never brought
 * back silently (W5.7): the chef is told to restore it.
 */
export async function addIngredient(db: GusDatabase, name: string): Promise<{ id: string; existed: boolean }> {
  const clean = capitalise(name.trim());
  if (!clean) throw new ChoiceError('An ingredient needs a name.');
  return db.transaction(async (db) => {
    const existing = findByName(live(await db.ingredients.toArray()), clean);
    if (existing?.archivedAt) throw new ChoiceError(`“${existing.name}” is an archived ingredient. Restore it from the Library to use it again.`);
    if (existing) return { id: existing.id, existed: true };
    const id = await createRecord<Ingredient>(db, 'ingredients', { name: clean, aliases: [], kind: 'basic', allergens: null, density: null, unitWeights: {}, yieldLossPercent: null, archivedAt: null });
    return { id, existed: false };
  });
}

/** `addIngredient`, for callers that only need the id. */
export async function createIngredient(db: GusDatabase, name: string): Promise<string> {
  return (await addIngredient(db, name)).id;
}

export type IngredientFields = Pick<Ingredient, 'name' | 'aliases' | 'kind' | 'allergens' | 'density' | 'unitWeights' | 'yieldLossPercent'>;

/**
 * Changes an ingredient's details (W5.3). Allergens: null is "not recorded",
 * [] is "none of the 14" (DECISION 70), and the two are never confused.
 * Density in g per ml, unit weights in grams, yield loss as a percentage below 100.
 */
export async function updateIngredient(db: GusDatabase, ingredientId: string, changes: Partial<IngredientFields>): Promise<void> {
  const next: Partial<IngredientFields> = { ...changes };
  if (changes.name !== undefined) {
    next.name = capitalise(changes.name.trim());
    if (!next.name) throw new ChoiceError('An ingredient needs a name.');
  }
  if (changes.aliases) next.aliases = cleanNames(changes.aliases);
  if (changes.allergens) {
    if (changes.allergens.some((a) => !isAllergenCode(a))) throw new ChoiceError('That isn’t one of the 14 allergens.');
    next.allergens = [...new Set(changes.allergens)];
  }
  if (changes.density !== undefined && changes.density !== null && !(changes.density > 0)) throw new ChoiceError('Density must be more than 0 g per ml.');
  if (changes.unitWeights && Object.entries(changes.unitWeights).some(([unit, grams]) => !unit.trim() || !(grams! > 0))) throw new ChoiceError('Each unit needs a name and a weight of more than 0 g.');
  if (changes.yieldLossPercent !== undefined && changes.yieldLossPercent !== null && !(changes.yieldLossPercent >= 0 && changes.yieldLossPercent < 100)) throw new ChoiceError('What’s lost in preparation must be from 0 to under 100%.');
  await db.transaction(async (db) => {
    const ingredient = await db.ingredients.get(ingredientId);
    if (!ingredient || ingredient.deletedAt) throw new ChoiceError('That ingredient no longer exists.');
    if (next.name && next.name !== ingredient.name) {
      const clash = findByName(live(await db.ingredients.toArray()).filter((i) => i.id !== ingredientId), next.name);
      if (clash) throw new ChoiceError(`Another ingredient is already called “${clash.name}”${clash.archivedAt ? ' (archived)' : ''}.`);
    }
    const changed = Object.entries(next).some(([key, value]) => JSON.stringify(ingredient[key as keyof Ingredient]) !== JSON.stringify(value));
    if (changed) await updateRecord<Ingredient>(db, 'ingredients', ingredientId, next);
  });
}
